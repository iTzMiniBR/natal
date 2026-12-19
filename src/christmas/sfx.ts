/**
 * Tiny Web Audio synth for interaction sounds (no external assets).
 * Every call is fire-and-forget; the context is created lazily inside a user
 * gesture so autoplay policies are respected.
 */

export type SfxName =
  | "ui"
  | "pop"
  | "star"
  | "starBurst"
  | "mail"
  | "mailbox"
  | "letterClose"
  | "radioOn"
  | "radioOff"
  | "select"
  | "return"
  | "cabinEnter"
  | "cabinExit"
  | "globeEnter"
  | "globeExit"
  | "globeShake"
  | "moon"
  | "firework";

type SfxOptions = {
  /** 0..3 click index for the star's rising notes. */
  step?: number;
};

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

function getAudio(): { ctx: AudioContext; master: GainNode } | null {
  if (typeof window === "undefined") return null;
  try {
    if (audioCtx && masterGain) {
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      return { ctx: audioCtx, master: masterGain };
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = 0.85;
    master.connect(ctx.destination);
    audioCtx = ctx;
    masterGain = master;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return { ctx, master };
  } catch {
    return null;
  }
}

function getNoise(ctx: AudioContext) {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const len = Math.floor(ctx.sampleRate * 1);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffer = buffer;
  return buffer;
}

type ToneOpts = {
  freq: number;
  endFreq?: number;
  type?: OscillatorType;
  start?: number;
  dur: number;
  gain: number;
  attack?: number;
};

function tone(ctx: AudioContext, dest: AudioNode, o: ToneOpts) {
  const t0 = ctx.currentTime + (o.start ?? 0);
  const osc = ctx.createOscillator();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.freq, t0);
  if (o.endFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.endFreq), t0 + o.dur);
  }
  const g = ctx.createGain();
  const attack = Math.min(o.attack ?? 0.005, o.dur * 0.6);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  osc.connect(g);
  g.connect(dest);
  osc.start(t0);
  osc.stop(t0 + o.dur + 0.04);
}

type NoiseOpts = {
  start?: number;
  dur: number;
  gain: number;
  freq: number;
  endFreq?: number;
  q?: number;
  type?: BiquadFilterType;
};

function noise(ctx: AudioContext, dest: AudioNode, o: NoiseOpts) {
  const t0 = ctx.currentTime + (o.start ?? 0);
  const src = ctx.createBufferSource();
  const buffer = getNoise(ctx);
  src.buffer = buffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = o.type ?? "bandpass";
  filter.Q.value = o.q ?? 1;
  filter.frequency.setValueAtTime(o.freq, t0);
  if (o.endFreq) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.endFreq), t0 + o.dur);
  }
  const g = ctx.createGain();
  const attack = Math.min(0.01, o.dur * 0.4);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(dest);
  src.start(t0);
  src.stop(t0 + o.dur + 0.05);
}

const STAR_NOTES = [523.25, 659.25, 783.99, 1046.5];
const CHIME_C = 1046.5;

function playPop(ctx: AudioContext, dest: AudioNode) {
  tone(ctx, dest, { freq: 430, endFreq: 780, dur: 0.1, gain: 0.16, type: "sine" });
  tone(ctx, dest, { freq: 880, endFreq: 1180, dur: 0.06, gain: 0.06, type: "triangle" });
  noise(ctx, dest, { dur: 0.025, gain: 0.055, freq: 2400, q: 1.2 });
}

function playUi(ctx: AudioContext, dest: AudioNode) {
  tone(ctx, dest, { freq: 620, endFreq: 780, dur: 0.055, gain: 0.09, type: "triangle" });
  noise(ctx, dest, { dur: 0.02, gain: 0.035, freq: 3200, q: 1.4 });
}

function playStar(ctx: AudioContext, dest: AudioNode, step: number) {
  const i = Math.max(0, Math.min(3, Math.floor(step)));
  const f = STAR_NOTES[i];
  const vol = 0.15 + i * 0.025;
  tone(ctx, dest, { freq: f * 0.5, endFreq: f, dur: 0.13, gain: vol * 0.5, type: "sine" });
  tone(ctx, dest, { freq: f, dur: 0.4, gain: vol, type: "sine" });
  tone(ctx, dest, { freq: f * 2, dur: 0.28, gain: vol * 0.42, type: "sine" });
  tone(ctx, dest, { freq: f * 3.01, dur: 0.17, gain: vol * 0.16, type: "triangle" });
  noise(ctx, dest, {
    dur: 0.2,
    gain: 0.035 + i * 0.012,
    freq: 3800 + i * 600,
    endFreq: 6000 + i * 500,
    q: 2.2,
  });
}

function playStarBurst(ctx: AudioContext, dest: AudioNode) {
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
  notes.forEach((f, i) => {
    tone(ctx, dest, {
      start: i * 0.075,
      freq: f,
      dur: 0.55,
      gain: 0.165 - i * 0.012,
      type: "sine",
    });
    tone(ctx, dest, {
      start: i * 0.075,
      freq: f * 2,
      dur: 0.32,
      gain: 0.055,
      type: "triangle",
    });
  });
  tone(ctx, dest, { freq: 261.63, dur: 0.45, gain: 0.16, type: "sine", attack: 0.03 });
  noise(ctx, dest, {
    dur: 0.75,
    gain: 0.12,
    freq: 900,
    endFreq: 6500,
    q: 0.8,
    type: "bandpass",
  });
  noise(ctx, dest, { start: 0.05, dur: 0.5, gain: 0.05, freq: 6200, q: 1.4 });
}

function playMail(ctx: AudioContext, dest: AudioNode) {
  noise(ctx, dest, { dur: 0.2, gain: 0.12, freq: 1900, endFreq: 850, q: 0.9 });
  noise(ctx, dest, { start: 0.12, dur: 0.16, gain: 0.07, freq: 1100, endFreq: 2400, q: 0.8 });
  tone(ctx, dest, { start: 0.1, freq: 1174.66, dur: 0.45, gain: 0.11, type: "sine" });
  tone(ctx, dest, { start: 0.2, freq: 1567.98, dur: 0.5, gain: 0.085, type: "sine" });
}

function playMailbox(ctx: AudioContext, dest: AudioNode) {
  playPop(ctx, dest);
  noise(ctx, dest, {
    start: 0.03,
    dur: 0.5,
    gain: 0.1,
    freq: 700,
    endFreq: 3600,
    q: 0.8,
    type: "bandpass",
  });
  tone(ctx, dest, { start: 0.05, freq: 500, endFreq: 1500, dur: 0.38, gain: 0.055, type: "sine" });
  tone(ctx, dest, { start: 0.08, freq: CHIME_C, dur: 0.42, gain: 0.13, type: "sine" });
  tone(ctx, dest, { start: 0.17, freq: 1567.98, dur: 0.45, gain: 0.095, type: "sine" });
}

function playLetterClose(ctx: AudioContext, dest: AudioNode) {
  noise(ctx, dest, { dur: 0.16, gain: 0.085, freq: 950, endFreq: 1700, q: 0.9 });
  tone(ctx, dest, { freq: 783.99, dur: 0.24, gain: 0.085, type: "sine" });
  tone(ctx, dest, { start: 0.08, freq: 587.33, dur: 0.28, gain: 0.075, type: "sine" });
}

function playRadio(ctx: AudioContext, dest: AudioNode, on: boolean) {
  if (on) {
    tone(ctx, dest, { freq: 210, dur: 0.03, gain: 0.07, type: "square" });
    noise(ctx, dest, { start: 0.02, dur: 0.2, gain: 0.055, freq: 2600, endFreq: 1500, q: 0.7 });
    tone(ctx, dest, { start: 0.06, freq: 392, dur: 0.32, gain: 0.13, type: "triangle" });
    tone(ctx, dest, { start: 0.14, freq: 587.33, dur: 0.34, gain: 0.11, type: "triangle" });
    tone(ctx, dest, { start: 0.22, freq: 783.99, dur: 0.38, gain: 0.09, type: "sine" });
  } else {
    tone(ctx, dest, { freq: 170, dur: 0.035, gain: 0.07, type: "square" });
    noise(ctx, dest, { start: 0.02, dur: 0.18, gain: 0.06, freq: 1800, endFreq: 420, q: 0.7 });
    tone(ctx, dest, { start: 0.04, freq: 493.88, endFreq: 246.94, dur: 0.22, gain: 0.11, type: "triangle" });
  }
}

function playSelect(ctx: AudioContext, dest: AudioNode) {
  tone(ctx, dest, { freq: 880, dur: 0.42, gain: 0.13, type: "sine" });
  tone(ctx, dest, { start: 0.07, freq: 1318.51, dur: 0.46, gain: 0.1, type: "sine" });
  tone(ctx, dest, { start: 0.07, freq: 2637.02, dur: 0.22, gain: 0.03, type: "triangle" });
  noise(ctx, dest, { dur: 0.22, gain: 0.03, freq: 5600, endFreq: 7200, q: 2 });
}

function playReturn(ctx: AudioContext, dest: AudioNode) {
  noise(ctx, dest, {
    dur: 0.65,
    gain: 0.085,
    freq: 650,
    endFreq: 3200,
    q: 0.8,
    type: "bandpass",
  });
  tone(ctx, dest, { start: 0.05, freq: 783.99, dur: 0.35, gain: 0.09, type: "sine" });
  tone(ctx, dest, { start: 0.15, freq: 1046.5, dur: 0.38, gain: 0.09, type: "sine" });
  tone(ctx, dest, { start: 0.25, freq: 1318.51, dur: 0.42, gain: 0.075, type: "sine" });
}

function playCabinEnter(ctx: AudioContext, dest: AudioNode) {
  // Cold air and a wooden hinge, then a small warm welcome chime.
  noise(ctx, dest, { dur: 0.55, gain: 0.08, freq: 520, endFreq: 180, q: 0.7, type: "lowpass" });
  tone(ctx, dest, { freq: 148, endFreq: 96, dur: 0.42, gain: 0.055, type: "triangle", attack: 0.03 });
  noise(ctx, dest, { start: 0.08, dur: 0.2, gain: 0.045, freq: 2400, endFreq: 1400, q: 1.1 });
  tone(ctx, dest, { start: 0.24, freq: 523.25, dur: 0.5, gain: 0.09, type: "sine" });
  tone(ctx, dest, { start: 0.33, freq: 659.25, dur: 0.52, gain: 0.075, type: "sine" });
  tone(ctx, dest, { start: 0.42, freq: 783.99, dur: 0.56, gain: 0.06, type: "sine" });
}

function playCabinExit(ctx: AudioContext, dest: AudioNode) {
  // Hinge closes, hearth sound recedes, soft low goodbye.
  noise(ctx, dest, { dur: 0.5, gain: 0.075, freq: 380, endFreq: 120, q: 0.8, type: "lowpass" });
  tone(ctx, dest, { freq: 196, endFreq: 130.81, dur: 0.36, gain: 0.05, type: "triangle", attack: 0.02 });
  tone(ctx, dest, { start: 0.2, freq: 392, dur: 0.42, gain: 0.065, type: "sine" });
  tone(ctx, dest, { start: 0.3, freq: 523.25, dur: 0.44, gain: 0.05, type: "sine" });
}

function playGlobeEnter(ctx: AudioContext, dest: AudioNode) {
  // Approaching the glass: a soft airy swell, then three tiny crystal notes.
  noise(ctx, dest, {
    dur: 0.9,
    gain: 0.045,
    freq: 740,
    endFreq: 3200,
    q: 1.25,
    type: "bandpass",
  });
  tone(ctx, dest, { freq: 174.61, endFreq: 261.63, dur: 0.7, gain: 0.045, type: "sine", attack: 0.09 });
  tone(ctx, dest, { start: 0.28, freq: 1046.5, dur: 0.55, gain: 0.055, type: "sine" });
  tone(ctx, dest, { start: 0.39, freq: 1318.51, dur: 0.58, gain: 0.042, type: "sine" });
  tone(ctx, dest, { start: 0.53, freq: 1567.98, dur: 0.62, gain: 0.03, type: "sine" });
}

function playGlobeExit(ctx: AudioContext, dest: AudioNode) {
  noise(ctx, dest, {
    dur: 0.75,
    gain: 0.038,
    freq: 2600,
    endFreq: 520,
    q: 1.15,
    type: "bandpass",
  });
  tone(ctx, dest, { start: 0.06, freq: 1318.51, endFreq: 783.99, dur: 0.5, gain: 0.045, type: "sine" });
  tone(ctx, dest, { start: 0.2, freq: 659.25, endFreq: 392, dur: 0.56, gain: 0.038, type: "sine" });
  tone(ctx, dest, { freq: 196, endFreq: 130.81, dur: 0.5, gain: 0.03, type: "triangle", attack: 0.04 });
}

function playGlobeShake(ctx: AudioContext, dest: AudioNode) {
  // Glass moving in the hand, glitter scattering, then a few distant bells.
  noise(ctx, dest, {
    dur: 0.42,
    gain: 0.045,
    freq: 520,
    endFreq: 150,
    q: 0.8,
    type: "lowpass",
  });
  tone(ctx, dest, { freq: 132, endFreq: 104, dur: 0.34, gain: 0.035, type: "triangle", attack: 0.02 });
  noise(ctx, dest, {
    start: 0.05,
    dur: 0.65,
    gain: 0.05,
    freq: 2600,
    endFreq: 7800,
    q: 1.6,
    type: "bandpass",
  });
  noise(ctx, dest, {
    start: 0.18,
    dur: 0.55,
    gain: 0.03,
    freq: 5400,
    q: 2.2,
    type: "bandpass",
  });

  const chimes = [2093.0, 2637.02, 3135.96, 2793.83, 3520.0];
  chimes.forEach((freq, i) => {
    tone(ctx, dest, {
      start: 0.1 + i * 0.115,
      freq,
      dur: 0.34 + i * 0.02,
      gain: 0.024 + (i === 0 ? 0.012 : 0),
      type: "sine",
    });
  });
  tone(ctx, dest, { start: 0.22, freq: 1046.5, dur: 0.42, gain: 0.027, type: "sine" });
  tone(ctx, dest, { start: 0.5, freq: 1567.98, dur: 0.4, gain: 0.018, type: "sine" });
}

const MOON_NOTES = [392, 466.16, 587.33, 698.46, 880];

function playMoon(ctx: AudioContext, dest: AudioNode, step: number) {
  // A growing disc: low air swell, a warm note that climbs at every tap and a
  // shimmer of cold starlight on top. Always soft, never sustained.
  const i = Math.max(0, Math.min(MOON_NOTES.length - 1, Math.floor(step)));
  const f = MOON_NOTES[i];
  tone(ctx, dest, { freq: f * 0.5, dur: 1.05, gain: 0.062, type: "sine", attack: 0.16 });
  tone(ctx, dest, { freq: f, dur: 0.72, gain: 0.05, type: "sine", attack: 0.05 });
  tone(ctx, dest, { start: 0.07, freq: f * 2, dur: 0.5, gain: 0.022, type: "triangle", attack: 0.04 });
  tone(ctx, dest, { start: 0.12, freq: f * 3.01, dur: 0.32, gain: 0.009, type: "sine" });
  noise(ctx, dest, {
    dur: 0.62,
    gain: 0.022 + i * 0.004,
    freq: 2100 + i * 320,
    endFreq: 5200 + i * 420,
    q: 1.7,
  });
}

function playFirework(ctx: AudioContext, dest: AudioNode) {
  // Launch fizz, low boom, then a crackle of falling embers.
  noise(ctx, dest, { dur: 0.45, gain: 0.032, freq: 1400, endFreq: 4200, q: 1.6 });
  tone(ctx, dest, { start: 0.16, freq: 190, endFreq: 48, dur: 0.55, gain: 0.15, type: "sine", attack: 0.008 });
  noise(ctx, dest, { start: 0.16, dur: 0.55, gain: 0.12, freq: 300, endFreq: 90, q: 0.7, type: "lowpass" });
  for (let i = 0; i < 6; i++) {
    noise(ctx, dest, {
      start: 0.42 + i * 0.075,
      dur: 0.09,
      gain: 0.05 - i * 0.005,
      freq: 3200 + i * 260,
      q: 2.4,
    });
  }
}

export function playSfx(name: SfxName, options: SfxOptions = {}) {
  const audio = getAudio();
  if (!audio) return;
  const { ctx, master } = audio;
  try {
    switch (name) {
      case "ui":
        playUi(ctx, master);
        break;
      case "pop":
        playPop(ctx, master);
        break;
      case "star":
        playStar(ctx, master, options.step ?? 0);
        break;
      case "starBurst":
        playStarBurst(ctx, master);
        break;
      case "mail":
        playMail(ctx, master);
        break;
      case "mailbox":
        playMailbox(ctx, master);
        break;
      case "letterClose":
        playLetterClose(ctx, master);
        break;
      case "radioOn":
        playRadio(ctx, master, true);
        break;
      case "radioOff":
        playRadio(ctx, master, false);
        break;
      case "select":
        playSelect(ctx, master);
        break;
      case "return":
        playReturn(ctx, master);
        break;
      case "cabinEnter":
        playCabinEnter(ctx, master);
        break;
      case "cabinExit":
        playCabinExit(ctx, master);
        break;
      case "globeEnter":
        playGlobeEnter(ctx, master);
        break;
      case "globeExit":
        playGlobeExit(ctx, master);
        break;
      case "globeShake":
        playGlobeShake(ctx, master);
        break;
      case "moon":
        playMoon(ctx, master, options.step ?? 0);
        break;
      case "firework":
        playFirework(ctx, master);
        break;
    }
  } catch {
    // Audio is purely cosmetic; never break interaction if Web Audio fails.
  }
}
