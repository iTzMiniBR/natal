import { useCallback, useEffect, useRef } from "react";

const TRACKS = [
  `${import.meta.env.BASE_URL}music/its-snowtime.mp3`,
  `${import.meta.env.BASE_URL}music/christmas-festive-fun-loop.mp3`,
];
const RADIO_TRACK = `${import.meta.env.BASE_URL}music/jingle-bell-brazzilian.mp3`;

/** Very low master volume: cozy background presence only. */
const MASTER_VOLUME = 0.09;
/** Radio track is the focus when switched on. */
const RADIO_VOLUME = 0.28;
/** Crossfade window at the end of each track (seconds). */
const CROSSFADE = 4.5;
/** Normalized volume change per second (1 = full track fade in ~3.8s). */
const FADE_RATE = 1 / 3.8;
/** Snappier fade for the radio track (1 = ~1.1s). */
const RADIO_FADE_RATE = 1 / 1.1;
const TICK_MS = 50;

const SANTA_BELLS_TRACK = `${import.meta.env.BASE_URL}music/sleigh-bells.mp3`;
const SANTA_HOHO_TRACK = `${import.meta.env.BASE_URL}music/ho-ho-ho.mp3`;
const SANTA_BELLS_VOLUME = 0.24;
const SANTA_HOHO_VOLUME = 0.6;
/** Fade window at each end of the bells loop so the seam never clicks. */
const SANTA_BELLS_SEAM = 1.2;
/** Ambient + radio dip while Santa flies by so the bells read clearly. */
const SANTA_DUCK = 0.42;
const SANTA_BELLS_FADE_RATE = 1 / 1.1;

/**
 * Ambient Christmas tracks in an endless, gentle crossfaded loop at a
 * whisper-quiet volume. The radio can be toggled on: it fades the ambient
 * loop out, loops its own track, and on toggle-off fades back to ambient.
 */
export function useBackgroundMusic() {
  const setterRef = useRef<(on: boolean) => void>(() => {});
  /** 0..1 bass pulse of the radio track, read every frame by the scene. */
  const pulseRef = useRef(0);
  /** Called when Santa's sleigh starts/ends its pass across the sky. */
  const santaSetterRef = useRef<(passing: boolean) => void>(() => {});

  useEffect(() => {
    if (typeof window === "undefined") return;

    const tracks = TRACKS.map((src) => {
      const el = new Audio(src);
      el.preload = "auto";
      el.loop = false;
      el.volume = 0;
      return { el, vol: 0, target: 0 };
    });

    // Secondary tracks are only fetched when their interaction happens, so
    // phone startup pays for the ambient loop alone.
    const radioEl = new Audio(RADIO_TRACK);
    radioEl.preload = "none";
    radioEl.loop = true;
    radioEl.volume = 0;

    const bellsEl = new Audio(SANTA_BELLS_TRACK);
    bellsEl.preload = "none";
    bellsEl.loop = true;
    bellsEl.volume = 0;

    const hoHoEl = new Audio(SANTA_HOHO_TRACK);
    hoHoEl.preload = "none";
    hoHoEl.loop = false;
    hoHoEl.volume = 0;

    let radioOn = false;
    let radioVol = 0;
    let radioTarget = 0;
    let santaPassing = false;
    let bellsVol = 0;
    let bellsTarget = 0;
    let hoHoTimeout = 0;

    // Web Audio analyser (created lazily on the radio click gesture) so the
    // camera zoom can pulse with the actual bass of the music.
    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let freqData: Uint8Array | null = null;
    let rafPulse = 0;
    let smoothPulse = 0;

    const ensureAnalyser = () => {
      if (audioCtx) {
        if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
        return;
      }
      try {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        audioCtx = new Ctor();
        const source = audioCtx.createMediaElementSource(radioEl);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.5;
        freqData = new Uint8Array(analyser.frequencyBinCount);
        source.connect(analyser);
        analyser.connect(audioCtx.destination);
        audioCtx.resume().catch(() => {});
      } catch {
        audioCtx = null;
        analyser = null;
        freqData = null;
      }
    };

    const pulseFrame = () => {
      rafPulse = 0;
      if (disposed || !radioOn) {
        smoothPulse = 0;
        pulseRef.current = 0;
        return;
      }
      rafPulse = requestAnimationFrame(pulseFrame);
      let beat = 0;
      if (analyser && freqData) {
        analyser.getByteFrequencyData(
          freqData as Parameters<AnalyserNode["getByteFrequencyData"]>[0],
        );
        // Kick/bass region: a few lowest bins carry the dance rhythm.
        const bins = Math.min(8, freqData.length);
        let sum = 0;
        for (let i = 1; i < bins; i++) sum += freqData[i];
        const level = sum / Math.max(1, (bins - 1) * 255);
        beat = Math.max(0, Math.min(1, (level - 0.42) / 0.42));
      } else {
        // Fallback if Web Audio is unavailable: synthetic ~2 Hz pulse.
        const p = 0.5 + 0.5 * Math.sin(radioEl.currentTime * Math.PI * 2 * 2.05);
        beat = p * p;
      }
      if (beat > smoothPulse) smoothPulse += (beat - smoothPulse) * 0.65;
      else smoothPulse += (beat - smoothPulse) * 0.14;
      pulseRef.current = smoothPulse;
    };

    const smoothSeam = (x: number) => {
      const k = Math.max(0, Math.min(1, x));
      return 0.5 - 0.5 * Math.cos(Math.PI * k);
    };

    const updateBellsVolume = () => {
      // Soft swell + gentle dip to near-silence at both ends of the loop so
      // the restart sounds like a breathing ring instead of an abrupt cut.
      const dur = bellsEl.duration;
      let seam = 1;
      if (Number.isFinite(dur) && dur > 0) {
        const t = bellsEl.currentTime;
        seam =
          smoothSeam(t / SANTA_BELLS_SEAM) *
          smoothSeam((dur - t) / SANTA_BELLS_SEAM);
      }
      const swell = 0.78 + 0.22 * Math.sin(bellsEl.currentTime * 1.6);
      bellsEl.volume =
        Math.max(0, Math.min(1, bellsVol)) * SANTA_BELLS_VOLUME * seam * swell;
    };

    const applyVolumes = () => {
      const duck = santaPassing ? SANTA_DUCK : 1;
      for (const tr of tracks) {
        tr.el.volume = Math.max(0, Math.min(1, tr.vol)) * MASTER_VOLUME * duck;
      }
      radioEl.volume = Math.max(0, Math.min(1, radioVol)) * RADIO_VOLUME * duck;
      updateBellsVolume();
    };

    const setSantaPassing = (passing: boolean) => {
      if (disposed || passing === santaPassing) return;
      santaPassing = passing;
      if (passing) {
        if (bellsEl.preload === "none") {
          bellsEl.preload = "auto";
          bellsEl.load();
        }
        bellsVol = 0;
        bellsTarget = 1;
        bellsEl.currentTime = 0;
        bellsEl.volume = 0;
        bellsEl.play().catch(() => {});
        applyVolumes();
        window.clearTimeout(hoHoTimeout);
        hoHoTimeout = window.setTimeout(() => {
          if (disposed || !santaPassing) return;
          if (hoHoEl.preload === "none") {
            hoHoEl.preload = "auto";
            hoHoEl.load();
          }
          hoHoEl.currentTime = 0;
          hoHoEl.volume = SANTA_HOHO_VOLUME;
          hoHoEl.play().catch(() => {});
        }, 350);
      } else {
        bellsTarget = 0;
        window.clearTimeout(hoHoTimeout);
        applyVolumes();
      }
    };
    santaSetterRef.current = setSantaPassing;

    let active = 0;
    let fadingOut = -1;
    let started = false;
    let disposed = false;

    const startCrossfade = () => {
      if (fadingOut !== -1 || radioOn) return;
      const cur = active;
      const nxt = 1 - cur;
      const incoming = tracks[nxt];
      incoming.el.currentTime = 0;
      incoming.vol = 0;
      incoming.target = 1;
      tracks[cur].target = 0;
      fadingOut = cur;
      active = nxt;
      incoming.el.play().catch(() => {});
    };

    // Preload durations for accurate crossfade scheduling.
    for (const tr of tracks) {
      tr.el.load();
    }

    const onTimeUpdate = (idx: number) => () => {
      if (!started || disposed || radioOn || idx !== active || fadingOut !== -1) return;
      const el = tracks[idx].el;
      if (!el.duration || !Number.isFinite(el.duration)) return;
      if (el.duration - el.currentTime <= CROSSFADE + 0.15) {
        startCrossfade();
      }
    };
    const onEnded = (idx: number) => () => {
      if (!started || disposed || radioOn || idx !== active || fadingOut !== -1) return;
      startCrossfade();
    };
    tracks.forEach((tr, i) => {
      tr.el.addEventListener("timeupdate", onTimeUpdate(i));
      tr.el.addEventListener("ended", onEnded(i));
    });

    const begin = () => {
      if (started || disposed || document.hidden) return;
      const tr = tracks[active];
      tr.el
        .play()
        .then(() => {
          if (disposed) {
            tr.el.pause();
            return;
          }
          if (!started) {
            started = true;
            if (!radioOn) tracks[active].target = 1;
          }
        })
        .catch(() => {
          // Blocked by autoplay policy; a user gesture will retry.
        });
    };

    const setRadio = (on: boolean) => {
      if (disposed || on === radioOn) return;
      radioOn = on;

      if (on) {
        // Ambient loop fades out smoothly; radio takes over.
        for (const tr of tracks) tr.target = 0;
        ensureAnalyser();
        if (radioEl.preload === "none") {
          radioEl.preload = "auto";
          radioEl.load();
        }
        if (!rafPulse) rafPulse = requestAnimationFrame(pulseFrame);
        radioEl.currentTime = 0;
        radioVol = 0;
        radioEl.volume = 0;
        radioEl.play().catch(() => {
          if (!radioOn || disposed) return;
          // Could not start radio: restore ambient loop instead of silence.
          radioOn = false;
          radioTarget = 0;
          radioVol = 0;
          radioEl.volume = 0;
          if (started) {
            tracks[active].target = 1;
            tracks[active].el.play().catch(() => {});
          }
        });
        radioTarget = 1;
      } else {
        // Radio fades out; ambient loop fades back in.
        radioTarget = 0;
        if (!started) {
          begin();
          return;
        }
        const cur = tracks[active];
        for (let i = 0; i < tracks.length; i++) {
          if (i === active) continue;
          tracks[i].target = 0;
          tracks[i].el.pause();
          tracks[i].el.currentTime = 0;
        }
        fadingOut = -1;
        cur.target = 1;
        cur.el.play().catch(() => {});
      }
    };
    setterRef.current = setRadio;

    let pausedForVisibility: HTMLAudioElement[] = [];
    const musicElements = [...tracks.map((track) => track.el), radioEl];
    const onVisibilityChange = () => {
      if (document.hidden) {
        pausedForVisibility = musicElements.filter((element) => !element.paused);
        pausedForVisibility.forEach((element) => element.pause());
        if (rafPulse) {
          cancelAnimationFrame(rafPulse);
          rafPulse = 0;
        }
        pulseRef.current = 0;
        if (audioCtx?.state === "running") {
          audioCtx.suspend().catch((error) => {
            console.warn("Could not suspend background audio while the page is hidden.", error);
          });
        }
        return;
      }

      if (pausedForVisibility.length === 0) {
        if (!started && !radioOn) begin();
        return;
      }

      const resumeElements = pausedForVisibility;
      pausedForVisibility = [];
      const resumePlayback = () => {
        if (disposed || document.hidden) return;
        for (const element of resumeElements) {
          const track = tracks.find((candidate) => candidate.el === element);
          const shouldResume =
            element === radioEl
              ? radioOn
              : Boolean(track && !radioOn && (track.vol > 0.0001 || track.target > 0.0001));
          if (!shouldResume) continue;
          element.play().catch((error) => {
            console.warn("Could not resume background music after the page became visible.", error);
          });
        }
        if (radioOn && !rafPulse) rafPulse = requestAnimationFrame(pulseFrame);
      };

      if (audioCtx?.state === "suspended") {
        audioCtx.resume().then(resumePlayback).catch((error) => {
          console.warn("Could not resume the radio audio context.", error);
        });
      } else {
        resumePlayback();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    if (!document.hidden) begin();

    const gestureEvents = ["pointerdown", "touchstart", "keydown", "click"] as const;
    for (const evt of gestureEvents) {
      window.addEventListener(evt, begin, { passive: true });
    }

    const timer = window.setInterval(() => {
      if (disposed) return;
      const bgStep = FADE_RATE * (TICK_MS / 1000);
      const radioStep = RADIO_FADE_RATE * (TICK_MS / 1000);
      const bellsStep = SANTA_BELLS_FADE_RATE * (TICK_MS / 1000);
      let changed = false;

      for (const tr of tracks) {
        if (tr.vol < tr.target) {
          tr.vol = Math.min(tr.target, tr.vol + bgStep);
          changed = true;
        } else if (tr.vol > tr.target) {
          tr.vol = Math.max(tr.target, tr.vol - bgStep);
          changed = true;
        }
      }
      if (radioVol < radioTarget) {
        radioVol = Math.min(radioTarget, radioVol + radioStep);
        changed = true;
      } else if (radioVol > radioTarget) {
        radioVol = Math.max(radioTarget, radioVol - radioStep);
        changed = true;
      }
      if (bellsVol < bellsTarget) {
        bellsVol = Math.min(bellsTarget, bellsVol + bellsStep);
        changed = true;
      } else if (bellsVol > bellsTarget) {
        bellsVol = Math.max(bellsTarget, bellsVol - bellsStep);
        changed = true;
      }
      if (changed) applyVolumes();
      else if (santaPassing || bellsVol > 0.0001) updateBellsVolume();

      // Bells finished fading out: stop and rewind for the next pass.
      if (bellsVol <= 0.0001 && bellsTarget === 0 && !bellsEl.paused) {
        bellsEl.pause();
        bellsEl.currentTime = 0;
      }

      if (fadingOut !== -1 && tracks[fadingOut].vol <= 0.0001) {
        tracks[fadingOut].el.pause();
        tracks[fadingOut].el.currentTime = 0;
        fadingOut = -1;
      }

      // Ambient fully faded while radio plays: pause its active track.
      if (radioOn && started) {
        const cur = tracks[active];
        if (cur.vol <= 0.0001 && !cur.el.paused) cur.el.pause();
      }

      // Radio fully faded out: stop and rewind so next click starts fresh.
      if (!radioOn && radioTarget === 0 && radioVol <= 0.0001 && !radioEl.paused) {
        radioEl.pause();
        radioEl.currentTime = 0;
      }

      // Safety net: if a track ended without timeupdate scheduling the fade.
      if (started && !radioOn && fadingOut === -1) {
        const el = tracks[active].el;
        if (el.ended) {
          el.currentTime = 0;
          el.play().catch(() => {});
        }
      }
    }, TICK_MS);

    return () => {
      disposed = true;
      pulseRef.current = 0;
      setterRef.current = () => {};
      santaSetterRef.current = () => {};
      document.removeEventListener("visibilitychange", onVisibilityChange);
      cancelAnimationFrame(rafPulse);
      window.clearInterval(timer);
      window.clearTimeout(hoHoTimeout);
      if (audioCtx) {
        audioCtx.close().catch(() => {});
        audioCtx = null;
      }
      for (const evt of gestureEvents) {
        window.removeEventListener(evt, begin);
      }
      tracks.forEach((tr, i) => {
        tr.el.removeEventListener("timeupdate", onTimeUpdate(i));
        tr.el.removeEventListener("ended", onEnded(i));
        tr.el.pause();
        tr.el.removeAttribute("src");
        tr.el.load();
      });
      radioEl.pause();
      radioEl.removeAttribute("src");
      radioEl.load();
      bellsEl.pause();
      bellsEl.removeAttribute("src");
      bellsEl.load();
      hoHoEl.pause();
      hoHoEl.removeAttribute("src");
      hoHoEl.load();
    };
  }, []);

  const setRadioPlaying = useCallback((on: boolean) => {
    setterRef.current(on);
  }, []);

  const setSantaPassing = useCallback((passing: boolean) => {
    santaSetterRef.current(passing);
  }, []);

  const getRadioPulse = useCallback(() => pulseRef.current, []);

  return { setRadioPlaying, getRadioPulse, setSantaPassing };
}
