import { useCallback, useEffect, useRef } from "react";

const assetUrl = (path: string) => `${import.meta.env.BASE_URL}${path}`;
const TRACKS = [
  assetUrl("music/its-snowtime.mp3"),
  assetUrl("music/christmas-festive-fun-loop.mp3"),
];
const RADIO_TRACK = assetUrl("music/jingle-bell-brazzilian.mp3");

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

const SANTA_BELLS_TRACK = assetUrl("music/sleigh-bells.mp3");
const SANTA_HOHO_TRACK = assetUrl("music/ho-ho-ho.mp3");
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

    const radioEl = new Audio(RADIO_TRACK);
    radioEl.preload = "auto";
    radioEl.loop = true;
    radioEl.volume = 0;
    radioEl.load();

    const bellsEl = new Audio(SANTA_BELLS_TRACK);
    bellsEl.preload = "auto";
    bellsEl.loop = true;
    bellsEl.volume = 0;
    bellsEl.load();

    const hoHoEl = new Audio(SANTA_HOHO_TRACK);
    hoHoEl.preload = "auto";
    hoHoEl.loop = false;
    hoHoEl.volume = 0;
    hoHoEl.load();

    let radioOn = false;
    let radioVol = 0;
    let radioTarget = 0;
    let pageHidden = false;
    let resumeMusicOnForeground = false;
    let resumeOnGesture = false;
    let resumeAttemptPending = false;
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
      if (disposed || !radioOn || pageHidden || document.visibilityState === "hidden") return;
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
      rafPulse = requestAnimationFrame(pulseFrame);
    };
    const startPulseLoop = () => {
      if (
        !disposed &&
        radioOn &&
        !pageHidden &&
        document.visibilityState !== "hidden" &&
        !rafPulse
      ) {
        rafPulse = requestAnimationFrame(pulseFrame);
      }
    };
    const stopPulseLoop = () => {
      if (rafPulse) cancelAnimationFrame(rafPulse);
      rafPulse = 0;
      smoothPulse = 0;
      pulseRef.current = 0;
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
        bellsVol = 0;
        bellsTarget = 1;
        bellsEl.currentTime = 0;
        bellsEl.volume = 0;
        if (!pageHidden && document.visibilityState !== "hidden") {
          bellsEl.play().catch(() => {});
        }
        applyVolumes();
        window.clearTimeout(hoHoTimeout);
        hoHoTimeout = window.setTimeout(() => {
          if (disposed || !santaPassing || pageHidden || document.visibilityState === "hidden") return;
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

    const currentMusic = () => (radioOn ? radioEl : tracks[active].el);
    const pauseForBackground = () => {
      if (pageHidden) return;
      pageHidden = true;
      resumeMusicOnForeground = started || radioOn || !currentMusic().paused;
      for (const tr of tracks) tr.el.pause();
      radioEl.pause();
      bellsEl.pause();
      hoHoEl.pause();
      stopPulseLoop();
    };
    const resumeCurrentMusic = () => {
      if (
        disposed ||
        pageHidden ||
        document.visibilityState === "hidden" ||
        resumeAttemptPending
      ) {
        return;
      }
      const current = currentMusic();
      if (radioOn) ensureAnalyser();
      resumeAttemptPending = true;
      current
        .play()
        .then(() => {
          resumeAttemptPending = false;
          resumeOnGesture = false;
          if (!radioOn && !started) {
            started = true;
            tracks[active].target = 1;
          }
          if (radioOn) startPulseLoop();
        })
        .catch((error: unknown) => {
          resumeAttemptPending = false;
          if (disposed) return;
          resumeOnGesture = true;
          if (
            error instanceof DOMException &&
            (error.name === "NotAllowedError" || error.name === "AbortError")
          ) {
            return;
          }
          console.warn("Não foi possível retomar a música:", error);
        });
    };
    const resumeFromBackground = () => {
      if (!pageHidden || document.visibilityState === "hidden") return;
      pageHidden = false;
      if (!resumeMusicOnForeground) return;
      resumeMusicOnForeground = false;
      resumeCurrentMusic();
    };

    const startCrossfade = () => {
      if (
        fadingOut !== -1 ||
        radioOn ||
        pageHidden ||
        document.visibilityState === "hidden"
      ) {
        return;
      }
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
      if (disposed || pageHidden || document.visibilityState === "hidden") return;
      if (resumeOnGesture) {
        resumeCurrentMusic();
        return;
      }
      if (started) {
        return;
      }
      if (radioOn) {
        resumeCurrentMusic();
        return;
      }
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
        startPulseLoop();
        radioEl.currentTime = 0;
        radioVol = 0;
        radioEl.volume = 0;
        if (!pageHidden && document.visibilityState !== "hidden") {
          radioEl.play().catch(() => {
            if (!radioOn || disposed) return;
            // Could not start radio: restore ambient loop instead of silence.
            radioOn = false;
            stopPulseLoop();
            radioTarget = 0;
            radioVol = 0;
            radioEl.volume = 0;
            if (started) {
              tracks[active].target = 1;
              tracks[active].el.play().catch(() => {});
            }
          });
        } else {
          resumeMusicOnForeground = true;
        }
        radioTarget = 1;
      } else {
        // Radio fades out; ambient loop fades back in.
        stopPulseLoop();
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

    begin();

    const gestureEvents = ["pointerdown", "touchstart", "keydown", "click"] as const;
    for (const evt of gestureEvents) {
      window.addEventListener(evt, begin, { passive: true });
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        pauseForBackground();
      } else if (pageHidden) {
        const shouldResume = resumeMusicOnForeground;
        resumeFromBackground();
        if (!shouldResume && !started && !radioOn) begin();
      } else {
        if (!started) {
          if (radioOn) resumeCurrentMusic();
          else begin();
        } else if (currentMusic().paused) {
          resumeCurrentMusic();
        }
      }
    };
    const onPageHide = () => pauseForBackground();
    const onPageShow = () => {
      if (pageHidden) {
        const shouldResume = resumeMusicOnForeground;
        resumeFromBackground();
        if (!shouldResume && !started && !radioOn) begin();
      } else if (!started) {
        if (radioOn) resumeCurrentMusic();
        else begin();
      } else if (currentMusic().paused) {
        resumeCurrentMusic();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);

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
      if (
        started &&
        !radioOn &&
        fadingOut === -1 &&
        !pageHidden &&
        document.visibilityState !== "hidden"
      ) {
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
      if (rafPulse) cancelAnimationFrame(rafPulse);
      window.clearInterval(timer);
      window.clearTimeout(hoHoTimeout);
      if (audioCtx) {
        audioCtx.close().catch(() => {});
        audioCtx = null;
      }
      for (const evt of gestureEvents) {
        window.removeEventListener(evt, begin);
      }
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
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
