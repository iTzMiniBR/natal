import { useEffect, useRef, useCallback } from "react";

/**
 * Sound bed, unmuted on load. The song is the music, so the generated layer
 * stays unpitched on purpose: any pad chord or arpeggio would be written in
 * some key, and playing it over a track whose key nobody can hear twice would
 * do nothing but clash. What is left is air and snow shimmer, which sits under
 * any song, plus the track itself, faded in low.
 *
 * Browsers block sound that no gesture started. So: play right away, and if it
 * is refused, start it silent and lift the mute on the first touch or key press
 * - the visitor gets music without ever looking for a button.
 */

const TRACK_URL = `${import.meta.env.BASE_URL}jingle-bell.mp3`;
const TRACK_VOLUME = 0.32;

/** few seconds of noise, reused by every texture instead of reallocating */
const makeNoise = (ctx: AudioContext, seconds: number) => {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * seconds));
  const buffer = ctx.createBuffer(1, length, rate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    // a touch of smoothing: pure white noise hisses, this reads as air
    const white = Math.random() * 2 - 1;
    last = last * 0.72 + white * 0.28;
    data[i] = last;
  }
  return buffer;
};

interface AmbientAudioProps {
  /** true while the song is actually audible: drives the boombox in the scene */
  onChange?: (active: boolean) => void;
}

const AmbientAudio = ({ onChange }: AmbientAudioProps) => {
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioFadeRef = useRef<number | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const noiseRef = useRef<AudioBuffer | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const sparkleTimerRef = useRef<number | null>(null);

  const stopSparkles = useCallback(() => {
    if (sparkleTimerRef.current !== null) {
      window.clearTimeout(sparkleTimerRef.current);
      sparkleTimerRef.current = null;
    }
  }, []);

  // the <audio> element has no ramp, so its volume is stepped by hand
  const fadeTrack = useCallback((to: number, ms: number) => {
    const el = audioRef.current;
    if (!el) return;
    if (audioFadeRef.current !== null) window.clearInterval(audioFadeRef.current);

    const from = el.volume;
    const started = performance.now();
    audioFadeRef.current = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - started) / ms);
      el.volume = Math.max(0, Math.min(1, from + (to - from) * t));
      if (t >= 1) {
        if (audioFadeRef.current !== null) window.clearInterval(audioFadeRef.current);
        audioFadeRef.current = null;
      }
    }, 40);
  }, []);

  const buildBed = useCallback(() => {
    const ctx = new AudioContext();
    void ctx.resume();

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    const noise = makeNoise(ctx, 3);
    noiseRef.current = noise;
    masterRef.current = master;

    // a wide, breathing band of air behind the song
    const air = ctx.createBufferSource();
    air.buffer = noise;
    air.loop = true;

    const airFilter = ctx.createBiquadFilter();
    airFilter.type = "bandpass";
    airFilter.frequency.value = 520;
    airFilter.Q.value = 0.7;

    const airGain = ctx.createGain();
    airGain.gain.value = 0.05;

    air.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(master);
    air.start();

    // slow sweep, so the air opens and closes instead of sitting still
    const breath = ctx.createOscillator();
    breath.frequency.value = 0.05;
    const breathDepth = ctx.createGain();
    breathDepth.gain.value = 260;
    breath.connect(breathDepth);
    breathDepth.connect(airFilter.frequency);
    breath.start();

    ctxRef.current = ctx;
  }, []);

  const sparkle = useCallback(() => {
    const ctx = ctxRef.current;
    const noise = noiseRef.current;
    const master = masterRef.current;
    if (!ctx || !noise || !master) return;

    const at = ctx.currentTime + 0.02;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;

    const high = ctx.createBiquadFilter();
    high.type = "highpass";
    high.frequency.value = 3800;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(0.05, at + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 0.24);

    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.4 - 0.7;

    src.connect(high);
    high.connect(env);
    env.connect(pan);
    pan.connect(master);
    src.start(at);
    src.stop(at + 0.28);

    sparkleTimerRef.current = window.setTimeout(sparkle, 900 + Math.random() * 1900);
  }, []);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    let cancelled = false;
    const gestures: (keyof WindowEventMap)[] = ["pointerdown", "keydown", "touchstart"];

    const startBed = () => {
      if (!ctxRef.current) buildBed();
      const ctx = ctxRef.current;
      const master = masterRef.current;
      if (ctx && master) {
        const now = ctx.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(master.gain.value, now);
        master.gain.linearRampToValueAtTime(1, now + 2);
      }
      stopSparkles();
      sparkleTimerRef.current = window.setTimeout(sparkle, 700);
    };

    const unlock = () => {
      if (cancelled) return;
      el.muted = false;
      fadeTrack(TRACK_VOLUME, 900);
      startBed();
      onChangeRef.current?.(true);
      gestures.forEach((name) => window.removeEventListener(name, unlock));
    };

    el.volume = 0;
    el.muted = false;
    el.play()
      .then(() => {
        if (cancelled) return;
        fadeTrack(TRACK_VOLUME, 2000);
        startBed();
        onChangeRef.current?.(true);
      })
      .catch(() => {
        if (cancelled) return;
        // refused: keep it running silently, then lift the mute on first touch
        el.muted = true;
        onChangeRef.current?.(false);
        void el.play().catch(() => {});
        gestures.forEach((name) => window.addEventListener(name, unlock));
      });

    return () => {
      cancelled = true;
      onChangeRef.current?.(false);
      gestures.forEach((name) => window.removeEventListener(name, unlock));
      stopSparkles();
      if (audioFadeRef.current !== null) window.clearInterval(audioFadeRef.current);
      void el.pause();
      void ctxRef.current?.close();
      ctxRef.current = null;
    };
  }, [buildBed, fadeTrack, sparkle, stopSparkles]);

  return <audio className="hidden" loop preload="auto" ref={audioRef} src={TRACK_URL} />;
};

export default AmbientAudio;
