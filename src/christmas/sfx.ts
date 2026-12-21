/**
 * Synthesized sound design for the diorama (no external audio assets).
 *
 * Everything is built from a small Web Audio palette: FM bells with inharmonic
 * partials, filtered noise with moving bands, detuned sub layers and a shared
 * algorithmic reverb fed through a gentle master compressor. Sounds are layered
 * and slightly panned so they read like a small foley set, not bare beeps.
 *
 * The context is created lazily inside a user gesture so autoplay policies are
 * respected. Ambience beds (wind, hearth, glass shimmer, cosmic pad) follow the
 * active scene and duck in/out with slow gain targets.
 */

export type SfxName =
  | "ui"
  | "pop"
  | "back"
  | "open"
  | "close"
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
  | "firework"
  | "skyEnter"
  | "skyExit"
  | "planet"
  | "myth"
  | "wish"
  | "supernova"
  | "zoom";

type SfxOptions = {
  /** 0..3 click index for the star's rising notes. */
  step?: number;
};

/** Ambience bed matching each scenario. */
export type AmbienceMode = "yard" | "cabin" | "globe" | "leo" | "sky";

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let reverbIn: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

const clampPan = (v: number) => Math.max(-1, Math.min(1, v));

function buildImpulse(ctx: AudioContext): AudioBuffer {
  const seconds = 2.7;
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    const preDelay = Math.floor(ctx.sampleRate * 0.014);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      // One-pole lowpass darkens the tail so the reverb sits behind the sound.
      lp += (Math.random() * 2 - 1 - lp) * 0.22;
      const env = Math.pow(1 - t, 2.6) * Math.exp(-t * 1.4);
      const pre = i < preDelay ? i / preDelay : 1;
      data[i] = lp * env * pre * 0.85;
    }
  }
  return buf;
}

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
    master.gain.value = 0.82;

    // Gentle glue: keeps layered bursts from clipping while leaving transients.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 20;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;

    master.connect(comp);
    comp.connect(ctx.destination);

    // Shared reverb send: algorithmic stereo impulse, darkened and quiet.
    const revIn = ctx.createGain();
    revIn.gain.value = 1;
    const convolver = ctx.createConvolver();
    convolver.buffer = buildImpulse(ctx);
    const revTone = ctx.createBiquadFilter();
    revTone.type = "lowpass";
    revTone.frequency.value = 4600;
    const revOut = ctx.createGain();
    revOut.gain.value = 0.5;
    revIn.connect(convolver);
    convolver.connect(revTone);
    revTone.connect(revOut);
    revOut.connect(comp);

    audioCtx = ctx;
    masterGain = master;
    reverbIn = revIn;
    noiseBuffer = null;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return { ctx, master };
  } catch {
    return null;
  }
}

function makeNoise(ctx: AudioContext, seconds = 1): AudioBuffer {
  if (seconds <= 1 && noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  if (seconds <= 1) noiseBuffer = buffer;
  return buffer;
}

/** Connects a finished voice to the dry bus, optional panner, and reverb send. */
function route(
  ctx: AudioContext,
  node: AudioNode,
  dest: AudioNode,
  pan = 0,
  send = 0,
) {
  let tail: AudioNode = node;
  if (pan !== 0 && typeof ctx.createStereoPanner === "function") {
    const panner = ctx.createStereoPanner();
    panner.pan.value = clampPan(pan);
    tail.connect(panner);
    tail = panner;
  }
  tail.connect(dest);
  if (send > 0 && reverbIn && reverbIn.context === ctx) {
    const s = ctx.createGain();
    s.gain.value = send;
    tail.connect(s);
    s.connect(reverbIn);
  }
}

type ToneOpts = {
  freq: number;
  endFreq?: number;
  type?: OscillatorType;
  start?: number;
  dur: number;
  gain: number;
  attack?: number;
  pan?: number;
  send?: number;
  /** Time (s from note start) where the decay begins; defaults to the attack. */
  hold?: number;
};

function tone(ctx: AudioContext, dest: AudioNode, o: ToneOpts) {
  if (o.gain <= 0) return;
  const t0 = ctx.currentTime + (o.start ?? 0);
  const osc = ctx.createOscillator();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(Math.max(1, o.freq), t0);
  if (o.endFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.endFreq), t0 + o.dur);
  }
  const g = ctx.createGain();
  const attack = Math.min(o.attack ?? 0.005, o.dur * 0.6);
  const hold = Math.min(o.hold ?? attack, o.dur * 0.92);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), t0 + attack);
  if (hold > attack) g.gain.setValueAtTime(Math.max(0.0002, o.gain), t0 + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  osc.connect(g);
  route(ctx, g, dest, o.pan ?? 0, o.send ?? 0);
  osc.start(t0);
  osc.stop(t0 + o.dur + 0.05);
}

type NoiseOpts = {
  start?: number;
  dur: number;
  gain: number;
  freq: number;
  endFreq?: number;
  q?: number;
  type?: BiquadFilterType;
  attack?: number;
  pan?: number;
  send?: number;
};

function noise(ctx: AudioContext, dest: AudioNode, o: NoiseOpts) {
  if (o.gain <= 0) return;
  const t0 = ctx.currentTime + (o.start ?? 0);
  const src = ctx.createBufferSource();
  src.buffer = makeNoise(ctx, 1);
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = o.type ?? "bandpass";
  filter.Q.value = o.q ?? 1;
  filter.frequency.setValueAtTime(Math.max(20, o.freq), t0);
  if (o.endFreq) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.endFreq), t0 + o.dur);
  }
  const g = ctx.createGain();
  const attack = Math.min(o.attack ?? 0.01, o.dur * 0.4);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  src.connect(filter);
  filter.connect(g);
  route(ctx, g, dest, o.pan ?? 0, o.send ?? 0);
  src.start(t0);
  src.stop(t0 + o.dur + 0.06);
}

type BellOpts = {
  freq: number;
  endFreq?: number;
  start?: number;
  dur: number;
  gain: number;
  ratio?: number;
  index?: number;
  attack?: number;
  pan?: number;
  send?: number;
  /** Mix of the octave partial that gives a glassy ring. */
  octave?: number;
};

/**
 * FM bell: a sine carrier with a decaying modulator index, plus an octave
 * partial for the glassy sparkle. Warmer and less "beep" than a plain sine.
 */
function bell(ctx: AudioContext, dest: AudioNode, o: BellOpts) {
  if (o.gain <= 0) return;
  const t0 = ctx.currentTime + (o.start ?? 0);
  const attack = Math.min(o.attack ?? 0.004, o.dur * 0.5);
  const glideEnd = o.endFreq ? Math.max(1, o.endFreq) : 0;
  const carrier = ctx.createOscillator();
  carrier.type = "sine";
  carrier.frequency.setValueAtTime(Math.max(1, o.freq), t0);
  if (glideEnd) carrier.frequency.exponentialRampToValueAtTime(glideEnd, t0 + o.dur * 0.72);

  const mod = ctx.createOscillator();
  mod.type = "sine";
  const ratio = o.ratio ?? 2.01;
  mod.frequency.setValueAtTime(Math.max(1, o.freq * ratio), t0);
  if (glideEnd) mod.frequency.exponentialRampToValueAtTime(Math.max(1, glideEnd * ratio), t0 + o.dur * 0.72);
  const modDepth = ctx.createGain();
  const idx = Math.max(0.05, o.index ?? 1.35) * o.freq;
  modDepth.gain.setValueAtTime(idx, t0);
  modDepth.gain.exponentialRampToValueAtTime(Math.max(0.01, idx * 0.035), t0 + o.dur * 0.8);
  mod.connect(modDepth);
  modDepth.connect(carrier.frequency);

  const body = ctx.createGain();
  body.gain.setValueAtTime(0.0001, t0);
  body.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), t0 + attack);
  body.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  carrier.connect(body);
  route(ctx, body, dest, o.pan ?? 0, o.send ?? 0);

  mod.start(t0);
  carrier.start(t0);
  mod.stop(t0 + o.dur + 0.05);
  carrier.stop(t0 + o.dur + 0.05);

  const oct = o.octave ?? 0.16;
  if (oct > 0) {
    const partial = ctx.createOscillator();
    partial.type = "sine";
    partial.frequency.setValueAtTime(Math.max(1, o.freq * 2.004), t0);
    if (glideEnd) partial.frequency.exponentialRampToValueAtTime(Math.max(1, glideEnd * 2.004), t0 + o.dur * 0.72);
    const pg = ctx.createGain();
    const pDur = o.dur * 0.62;
    pg.gain.setValueAtTime(0.0001, t0);
    pg.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain * oct), t0 + attack);
    pg.gain.exponentialRampToValueAtTime(0.0001, t0 + pDur);
    partial.connect(pg);
    route(ctx, pg, dest, o.pan ?? 0, o.send ?? 0);
    partial.start(t0);
    partial.stop(t0 + pDur + 0.04);
  }
}

const STAR_NOTES = [523.25, 659.25, 783.99, 1046.5];
const MOON_NOTES = [392, 466.16, 587.33, 698.46, 880];

// ---------------------------------------------------------------- SFX

function playUi(ctx: AudioContext, dest: AudioNode) {
  bell(ctx, dest, { freq: 880, dur: 0.16, gain: 0.055, index: 1.1, send: 0.2, pan: -0.05 });
  tone(ctx, dest, { freq: 520, endFreq: 600, dur: 0.05, gain: 0.04, type: "triangle", send: 0.08 });
  noise(ctx, dest, { dur: 0.022, gain: 0.026, freq: 3000, q: 1.2, send: 0.08, pan: 0.08 });
}

function playPop(ctx: AudioContext, dest: AudioNode) {
  tone(ctx, dest, { freq: 420, endFreq: 740, dur: 0.09, gain: 0.14, send: 0.1 });
  bell(ctx, dest, { freq: 990, start: 0.01, dur: 0.2, gain: 0.032, index: 0.9, send: 0.24 });
  noise(ctx, dest, {
    dur: 0.05,
    gain: 0.05,
    freq: 1900,
    endFreq: 900,
    q: 1.1,
    pan: 0.05,
    send: 0.08,
  });
}

function playBack(ctx: AudioContext, dest: AudioNode) {
  noise(ctx, dest, {
    dur: 0.045,
    gain: 0.042,
    freq: 1150,
    endFreq: 720,
    q: 1.5,
    send: 0.12,
  });
  bell(ctx, dest, { freq: 659.25, start: 0.02, dur: 0.36, gain: 0.042, index: 1.2, send: 0.28, pan: -0.08 });
  bell(ctx, dest, { freq: 523.25, start: 0.1, dur: 0.42, gain: 0.036, index: 1.1, send: 0.3, pan: 0.08 });
}

function playOpen(ctx: AudioContext, dest: AudioNode) {
  // Paper sliding out of a sleeve, then a small warm ping.
  noise(ctx, dest, {
    dur: 0.28,
    gain: 0.04,
    freq: 720,
    endFreq: 2800,
    q: 0.8,
    attack: 0.05,
    send: 0.16,
    pan: -0.1,
  });
  noise(ctx, dest, {
    start: 0.08,
    dur: 0.14,
    gain: 0.02,
    freq: 3400,
    endFreq: 4600,
    q: 1.4,
    send: 0.2,
    pan: 0.12,
  });
  bell(ctx, dest, { freq: 1046.5, start: 0.1, dur: 0.5, gain: 0.036, index: 1.3, send: 0.32 });
  bell(ctx, dest, { freq: 1567.98, start: 0.2, dur: 0.55, gain: 0.024, index: 1.1, send: 0.32, pan: 0.1 });
}

function playClose(ctx: AudioContext, dest: AudioNode) {
  noise(ctx, dest, {
    dur: 0.26,
    gain: 0.04,
    freq: 2600,
    endFreq: 620,
    q: 0.9,
    attack: 0.03,
    send: 0.16,
    pan: 0.08,
  });
  tone(ctx, dest, { start: 0.04, freq: 392, endFreq: 329.63, dur: 0.2, gain: 0.04, type: "triangle", send: 0.15 });
  noise(ctx, dest, {
    start: 0.14,
    dur: 0.1,
    gain: 0.032,
    freq: 420,
    endFreq: 240,
    q: 0.8,
    type: "lowpass",
    send: 0.1,
  });
}

function playStar(ctx: AudioContext, dest: AudioNode, step: number) {
  const i = Math.max(0, Math.min(3, Math.floor(step)));
  const f = STAR_NOTES[i];
  const vol = 0.105 + i * 0.012;
  bell(ctx, dest, {
    freq: f,
    dur: 0.78 + i * 0.07,
    gain: vol,
    index: 1.5 + i * 0.25,
    ratio: 2.0,
    send: 0.34,
    octave: 0.2,
    pan: -0.06 + i * 0.04,
  });
  tone(ctx, dest, { freq: f * 0.5, dur: 0.3, gain: vol * 0.4, type: "sine", send: 0.12 });
  noise(ctx, dest, {
    dur: 0.24,
    gain: 0.02 + i * 0.004,
    freq: 4200 + i * 420,
    endFreq: 6400 + i * 460,
    q: 2.0,
    attack: 0.04,
    send: 0.3,
    pan: 0.1,
  });
}

function playStarBurst(ctx: AudioContext, dest: AudioNode) {
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
  notes.forEach((f, i) => {
    bell(ctx, dest, {
      start: i * 0.07,
      freq: f,
      dur: 0.9 - i * 0.05,
      gain: 0.08 - i * 0.006,
      index: 1.7,
      send: 0.4,
      pan: -0.28 + i * 0.11,
    });
  });
  tone(ctx, dest, { freq: 130.81, dur: 0.9, gain: 0.06, type: "sine", attack: 0.05, hold: 0.25, send: 0.18 });
  tone(ctx, dest, { freq: 261.63, dur: 0.55, gain: 0.04, type: "triangle", attack: 0.03, send: 0.2 });
  // Rising shimmer that opens with the burst.
  noise(ctx, dest, {
    dur: 0.85,
    gain: 0.065,
    freq: 800,
    endFreq: 7000,
    q: 0.8,
    attack: 0.08,
    send: 0.38,
  });
  for (let i = 0; i < 4; i++) {
    noise(ctx, dest, {
      start: 0.16 + i * 0.11,
      dur: 0.2,
      gain: 0.026 - i * 0.004,
      freq: 5200 + i * 600,
      q: 2.2,
      send: 0.35,
      pan: i % 2 === 0 ? 0.25 : -0.25,
    });
  }
}

function playMail(ctx: AudioContext, dest: AudioNode) {
  // Two paper swipes, then a pair of soft bells like a letter being opened.
  noise(ctx, dest, {
    dur: 0.22,
    gain: 0.07,
    freq: 950,
    endFreq: 620,
    q: 0.8,
    send: 0.14,
    pan: -0.1,
  });
  noise(ctx, dest, {
    start: 0.12,
    dur: 0.2,
    gain: 0.042,
    freq: 1400,
    endFreq: 2500,
    q: 0.9,
    send: 0.16,
    pan: 0.12,
  });
  bell(ctx, dest, { start: 0.1, freq: 1174.66, dur: 0.8, gain: 0.05, index: 1.3, send: 0.34, pan: -0.08 });
  bell(ctx, dest, { start: 0.21, freq: 1567.98, dur: 0.82, gain: 0.038, index: 1.2, send: 0.34, pan: 0.08 });
}

function playMailbox(ctx: AudioContext, dest: AudioNode) {
  playPop(ctx, dest);
  // Metal latch click, hinged lid, then a little celebratory chime.
  noise(ctx, dest, { start: 0.01, dur: 0.05, gain: 0.045, freq: 2400, q: 2.2, send: 0.15 });
  noise(ctx, dest, {
    start: 0.05,
    dur: 0.46,
    gain: 0.075,
    freq: 700,
    endFreq: 3400,
    q: 0.85,
    attack: 0.04,
    send: 0.2,
    pan: 0.08,
  });
  tone(ctx, dest, { start: 0.06, freq: 480, endFreq: 1400, dur: 0.36, gain: 0.045, type: "sine", send: 0.15 });
  bell(ctx, dest, { start: 0.12, freq: 1046.5, dur: 0.55, gain: 0.06, index: 1.4, send: 0.36 });
  bell(ctx, dest, { start: 0.24, freq: 1567.98, dur: 0.6, gain: 0.042, index: 1.3, send: 0.36, pan: 0.1 });
}

function playLetterClose(ctx: AudioContext, dest: AudioNode) {
  noise(ctx, dest, {
    dur: 0.16,
    gain: 0.05,
    freq: 1100,
    endFreq: 1750,
    q: 0.9,
    send: 0.14,
    pan: 0.06,
  });
  noise(ctx, dest, {
    start: 0.02,
    dur: 0.1,
    gain: 0.034,
    freq: 460,
    endFreq: 220,
    q: 0.8,
    type: "lowpass",
    send: 0.1,
  });
  bell(ctx, dest, { freq: 783.99, dur: 0.4, gain: 0.042, index: 1.2, send: 0.28 });
  bell(ctx, dest, { start: 0.08, freq: 587.33, dur: 0.42, gain: 0.035, index: 1.1, send: 0.28, pan: 0.08 });
}

function playRadio(ctx: AudioContext, dest: AudioNode, on: boolean) {
  // Mechanical knob click + static sweep sold as a little vintage radio.
  tone(ctx, dest, { freq: 190, dur: 0.035, gain: 0.055, type: "square", send: 0.06 });
  noise(ctx, dest, { dur: 0.03, gain: 0.045, freq: 2300, q: 1.6, send: 0.08 });
  if (on) {
    noise(ctx, dest, {
      start: 0.03,
      dur: 0.24,
      gain: 0.045,
      freq: 1900,
      endFreq: 2700,
      q: 0.7,
      send: 0.1,
    });
    bell(ctx, dest, { start: 0.07, freq: 392, dur: 0.45, gain: 0.055, index: 1.1, send: 0.24, pan: -0.12 });
    bell(ctx, dest, { start: 0.16, freq: 587.33, dur: 0.45, gain: 0.05, index: 1.1, send: 0.26, pan: 0.12 });
    bell(ctx, dest, { start: 0.25, freq: 783.99, dur: 0.48, gain: 0.04, index: 1.15, send: 0.28 });
  } else {
    noise(ctx, dest, {
      start: 0.03,
      dur: 0.2,
      gain: 0.05,
      freq: 1900,
      endFreq: 380,
      q: 0.7,
      send: 0.1,
    });
    tone(ctx, dest, { start: 0.04, freq: 493.88, endFreq: 246.94, dur: 0.24, gain: 0.075, type: "triangle", send: 0.16 });
    tone(ctx, dest, { start: 0.16, freq: 120, endFreq: 70, dur: 0.16, gain: 0.06, type: "sine", send: 0.08 });
  }
}

function playSelect(ctx: AudioContext, dest: AudioNode) {
  bell(ctx, dest, { freq: 880, dur: 0.55, gain: 0.06, index: 1.4, send: 0.36, pan: -0.06 });
  bell(ctx, dest, { start: 0.065, freq: 1318.51, dur: 0.6, gain: 0.042, index: 1.2, send: 0.36, pan: 0.08 });
  noise(ctx, dest, {
    dur: 0.24,
    gain: 0.02,
    freq: 5600,
    endFreq: 7600,
    q: 2,
    attack: 0.04,
    send: 0.32,
  });
}

function playReturn(ctx: AudioContext, dest: AudioNode) {
  noise(ctx, dest, {
    dur: 0.75,
    gain: 0.06,
    freq: 420,
    endFreq: 2600,
    q: 0.85,
    attack: 0.12,
    send: 0.3,
  });
  bell(ctx, dest, { start: 0.04, freq: 1046.5, dur: 0.5, gain: 0.045, index: 1.2, send: 0.34, pan: -0.1 });
  bell(ctx, dest, { start: 0.16, freq: 783.99, dur: 0.52, gain: 0.042, index: 1.15, send: 0.34 });
  bell(ctx, dest, { start: 0.28, freq: 523.25, dur: 0.56, gain: 0.04, index: 1.1, send: 0.34, pan: 0.1 });
  tone(ctx, dest, { start: 0.12, freq: 196, endFreq: 130.81, dur: 0.6, gain: 0.04, type: "triangle", send: 0.2 });
}

function playCabinEnter(ctx: AudioContext, dest: AudioNode) {
  // Cold gust outside the door, a wooden hinge, then a warm indoor chime.
  noise(ctx, dest, {
    dur: 0.65,
    gain: 0.07,
    freq: 480,
    endFreq: 150,
    q: 0.75,
    type: "lowpass",
    attack: 0.08,
    send: 0.2,
    pan: -0.1,
  });
  noise(ctx, dest, {
    start: 0.04,
    dur: 0.36,
    gain: 0.045,
    freq: 470,
    endFreq: 230,
    q: 3.2,
    attack: 0.04,
    send: 0.14,
    pan: 0.12,
  });
  tone(ctx, dest, { freq: 148, endFreq: 98, dur: 0.44, gain: 0.045, type: "triangle", attack: 0.03, send: 0.12 });
  bell(ctx, dest, { start: 0.26, freq: 523.25, dur: 0.62, gain: 0.038, index: 1.1, send: 0.3, pan: -0.08 });
  bell(ctx, dest, { start: 0.35, freq: 659.25, dur: 0.64, gain: 0.033, index: 1.1, send: 0.3, pan: 0.06 });
  bell(ctx, dest, { start: 0.44, freq: 783.99, dur: 0.68, gain: 0.028, index: 1.1, send: 0.32, pan: 0.1 });
}

function playCabinExit(ctx: AudioContext, dest: AudioNode) {
  noise(ctx, dest, {
    dur: 0.52,
    gain: 0.065,
    freq: 360,
    endFreq: 130,
    q: 0.8,
    type: "lowpass",
    attack: 0.04,
    send: 0.16,
  });
  noise(ctx, dest, {
    start: 0.05,
    dur: 0.32,
    gain: 0.038,
    freq: 520,
    endFreq: 260,
    q: 2.8,
    attack: 0.04,
    send: 0.12,
    pan: -0.1,
  });
  tone(ctx, dest, { freq: 196, endFreq: 130.81, dur: 0.4, gain: 0.04, type: "triangle", attack: 0.02, send: 0.1 });
  bell(ctx, dest, { start: 0.16, freq: 783.99, dur: 0.44, gain: 0.034, index: 1.1, send: 0.28, pan: 0.08 });
  bell(ctx, dest, { start: 0.27, freq: 659.25, dur: 0.46, gain: 0.031, index: 1.05, send: 0.28 });
  bell(ctx, dest, { start: 0.38, freq: 523.25, dur: 0.5, gain: 0.028, index: 1.05, send: 0.3, pan: -0.08 });
}

function playGlobeEnter(ctx: AudioContext, dest: AudioNode) {
  // Approaching glass: airy swell, low warm bed, then crystal notes.
  noise(ctx, dest, {
    dur: 1.0,
    gain: 0.04,
    freq: 700,
    endFreq: 3400,
    q: 1.4,
    type: "bandpass",
    attack: 0.18,
    send: 0.36,
    pan: -0.08,
  });
  tone(ctx, dest, { freq: 174.61, endFreq: 261.63, dur: 0.75, gain: 0.04, type: "sine", attack: 0.1, send: 0.18 });
  bell(ctx, dest, { start: 0.28, freq: 1046.5, dur: 0.62, gain: 0.04, index: 1.35, send: 0.42, pan: -0.14 });
  bell(ctx, dest, { start: 0.4, freq: 1318.51, dur: 0.64, gain: 0.036, index: 1.3, send: 0.42, pan: 0.04 });
  bell(ctx, dest, { start: 0.54, freq: 1567.98, dur: 0.68, gain: 0.03, index: 1.3, send: 0.42, pan: 0.14 });
}

function playGlobeExit(ctx: AudioContext, dest: AudioNode) {
  noise(ctx, dest, {
    dur: 0.85,
    gain: 0.036,
    freq: 3100,
    endFreq: 520,
    q: 1.3,
    type: "bandpass",
    attack: 0.06,
    send: 0.3,
    pan: 0.08,
  });
  bell(ctx, dest, { start: 0.06, freq: 1567.98, endFreq: 783.99, dur: 0.5, gain: 0.036, index: 1.3, send: 0.4, pan: 0.12 });
  bell(ctx, dest, { start: 0.2, freq: 1318.51, endFreq: 659.25, dur: 0.54, gain: 0.032, index: 1.25, send: 0.4, pan: -0.08 });
  tone(ctx, dest, { freq: 196, endFreq: 130.81, dur: 0.5, gain: 0.03, type: "triangle", attack: 0.04, send: 0.15 });
}

function playGlobeShake(ctx: AudioContext, dest: AudioNode) {
  // Water slosh, glass rattle, glitter scatter, distant chimes.
  noise(ctx, dest, {
    dur: 0.44,
    gain: 0.04,
    freq: 560,
    endFreq: 160,
    q: 0.85,
    type: "lowpass",
    attack: 0.03,
    send: 0.16,
  });
  tone(ctx, dest, { freq: 132, endFreq: 104, dur: 0.36, gain: 0.032, type: "triangle", attack: 0.02, send: 0.08 });
  noise(ctx, dest, {
    start: 0.04,
    dur: 0.7,
    gain: 0.045,
    freq: 2500,
    endFreq: 7600,
    q: 1.6,
    type: "bandpass",
    attack: 0.06,
    send: 0.42,
  });
  for (let i = 0; i < 7; i++) {
    noise(ctx, dest, {
      start: 0.08 + i * 0.07 + Math.random() * 0.03,
      dur: 0.045 + Math.random() * 0.04,
      gain: 0.018 + Math.random() * 0.014,
      freq: 3600 + Math.random() * 4200,
      q: 2.2,
      send: 0.35,
      pan: -0.3 + Math.random() * 0.6,
    });
  }
  const chimes = [2093.0, 2637.02, 3135.96, 2349.32, 3520.0];
  chimes.forEach((f, i) => {
    bell(ctx, dest, {
      start: 0.08 + i * 0.115,
      freq: f,
      dur: 0.44 + i * 0.02,
      gain: 0.017 + (i === 0 ? 0.007 : 0),
      index: 1.5,
      send: 0.45,
      pan: i % 2 === 0 ? -0.18 : 0.18,
      octave: 0.1,
    });
  });
  bell(ctx, dest, { start: 0.5, freq: 1046.5, dur: 0.55, gain: 0.022, index: 1.2, send: 0.42 });
  bell(ctx, dest, { start: 0.64, freq: 1567.98, dur: 0.52, gain: 0.017, index: 1.2, send: 0.42, pan: 0.1 });
}

function playMoon(ctx: AudioContext, dest: AudioNode, step: number) {
  const i = Math.max(0, Math.min(MOON_NOTES.length - 1, Math.floor(step)));
  const f = MOON_NOTES[i];
  bell(ctx, dest, {
    freq: f,
    dur: 1.35,
    gain: 0.055 + i * 0.004,
    index: 1.2,
    ratio: 1.5,
    attack: 0.06,
    send: 0.45,
    octave: 0.14,
  });
  tone(ctx, dest, { freq: f * 0.5, dur: 1.15, gain: 0.048, type: "sine", attack: 0.14, hold: 0.35, send: 0.25 });
  noise(ctx, dest, {
    dur: 0.78,
    gain: 0.02 + i * 0.0035,
    freq: 2200 + i * 300,
    endFreq: 5600 + i * 420,
    q: 1.7,
    attack: 0.16,
    send: 0.38,
    pan: 0.08,
  });
}

function playFirework(ctx: AudioContext, dest: AudioNode) {
  // Launch fizz, deep shell thump, scattered embers with a little tail.
  noise(ctx, dest, {
    dur: 0.45,
    gain: 0.03,
    freq: 1300,
    endFreq: 4600,
    q: 1.6,
    attack: 0.08,
    send: 0.18,
    pan: -0.1,
  });
  tone(ctx, dest, { start: 0.15, freq: 185, endFreq: 44, dur: 0.62, gain: 0.125, send: 0.22 });
  noise(ctx, dest, {
    start: 0.15,
    dur: 0.6,
    gain: 0.1,
    freq: 620,
    endFreq: 85,
    q: 0.7,
    type: "lowpass",
    send: 0.26,
  });
  for (let i = 0; i < 9; i++) {
    noise(ctx, dest, {
      start: 0.4 + i * 0.07 + Math.random() * 0.025,
      dur: 0.09,
      gain: Math.max(0.012, 0.05 - i * 0.004),
      freq: 3000 + i * 240 + Math.random() * 500,
      q: 2.3,
      send: 0.3,
      pan: -0.3 + (i / 8) * 0.6,
    });
  }
}

function playSkyEnter(ctx: AudioContext, dest: AudioNode) {
  // Wind opens up, optics settle with a click, stars welcome with a swell.
  noise(ctx, dest, {
    dur: 1.05,
    gain: 0.06,
    freq: 360,
    endFreq: 1600,
    q: 0.8,
    attack: 0.16,
    send: 0.3,
    pan: -0.12,
  });
  noise(ctx, dest, { start: 0.02, dur: 0.05, gain: 0.05, freq: 2600, q: 2.4, send: 0.18 });
  bell(ctx, dest, { start: 0.12, freq: 523.25, dur: 1.3, gain: 0.036, index: 1.2, send: 0.5, pan: -0.12 });
  bell(ctx, dest, { start: 0.2, freq: 783.99, dur: 1.35, gain: 0.03, index: 1.2, send: 0.5, pan: 0.12 });
  tone(ctx, dest, { start: 0.06, freq: 130.81, dur: 1.1, gain: 0.04, type: "sine", attack: 0.2, hold: 0.4, send: 0.2 });
}

function playSkyExit(ctx: AudioContext, dest: AudioNode) {
  noise(ctx, dest, {
    dur: 0.95,
    gain: 0.05,
    freq: 1700,
    endFreq: 360,
    q: 0.85,
    attack: 0.08,
    send: 0.24,
    pan: 0.1,
  });
  bell(ctx, dest, { freq: 783.99, dur: 0.8, gain: 0.032, index: 1.15, send: 0.35, pan: 0.08 });
  bell(ctx, dest, { start: 0.1, freq: 523.25, dur: 0.85, gain: 0.028, index: 1.1, send: 0.35, pan: -0.08 });
  tone(ctx, dest, { start: 0.1, freq: 130.81, endFreq: 98, dur: 0.7, gain: 0.028, type: "sine", send: 0.16 });
}

function playPlanet(ctx: AudioContext, dest: AudioNode) {
  // Telescope slews with a soft air sweep then locks with two bell notes.
  noise(ctx, dest, {
    dur: 0.4,
    gain: 0.034,
    freq: 520,
    endFreq: 2100,
    q: 1.5,
    attack: 0.08,
    send: 0.26,
    pan: -0.12,
  });
  bell(ctx, dest, { start: 0.1, freq: 880, dur: 0.62, gain: 0.046, index: 1.4, send: 0.38, pan: -0.08 });
  bell(ctx, dest, { start: 0.2, freq: 1318.51, dur: 0.68, gain: 0.036, index: 1.3, send: 0.38, pan: 0.1 });
  tone(ctx, dest, { start: 0.08, freq: 220, endFreq: 146.83, dur: 0.45, gain: 0.028, type: "sine", send: 0.18 });
  noise(ctx, dest, { start: 0.16, dur: 0.05, gain: 0.028, freq: 3000, q: 2, send: 0.18 });
}

function playMyth(ctx: AudioContext, dest: AudioNode) {
  // Constellation unlocked: soft open chord with air and twinkles.
  const notes = [523.25, 783.99, 1174.66];
  notes.forEach((f, i) => {
    bell(ctx, dest, {
      start: i * 0.07,
      freq: f,
      dur: 1.25 - i * 0.05,
      gain: 0.044 - i * 0.005,
      index: 1.3,
      ratio: 2.0,
      send: 0.48,
      pan: -0.18 + i * 0.18,
    });
  });
  noise(ctx, dest, {
    dur: 0.85,
    gain: 0.016,
    freq: 4200,
    endFreq: 6400,
    q: 1.5,
    attack: 0.16,
    send: 0.45,
  });
  for (let i = 0; i < 3; i++) {
    noise(ctx, dest, {
      start: 0.14 + i * 0.12,
      dur: 0.12,
      gain: 0.018,
      freq: 5200 + i * 700,
      q: 2.4,
      send: 0.4,
      pan: i % 2 === 0 ? 0.22 : -0.22,
    });
  }
}

function playWish(ctx: AudioContext, dest: AudioNode) {
  // Catching a shooting star: rising bell glissando over a shimmer.
  const notes = [783.99, 987.77, 1174.66, 1567.98, 1975.53];
  notes.forEach((f, i) => {
    bell(ctx, dest, {
      start: 0.02 + i * 0.07,
      freq: f,
      dur: 0.95,
      gain: 0.042 - i * 0.004,
      index: 1.6,
      send: 0.48,
      pan: -0.24 + i * 0.12,
    });
  });
  noise(ctx, dest, {
    dur: 0.9,
    gain: 0.036,
    freq: 2400,
    endFreq: 7400,
    q: 1.3,
    attack: 0.1,
    send: 0.45,
  });
  tone(ctx, dest, { freq: 130.81, dur: 1.0, gain: 0.036, type: "sine", attack: 0.08, hold: 0.2, send: 0.2 });
}

function playSupernova(ctx: AudioContext, dest: AudioNode) {
  // Riser into a huge soft-edged blast, then stardust rain.
  tone(ctx, dest, { freq: 28, endFreq: 86, dur: 0.75, gain: 0.09, type: "sine", attack: 0.35, send: 0.2 });
  noise(ctx, dest, {
    dur: 0.75,
    gain: 0.045,
    freq: 300,
    endFreq: 2200,
    q: 1.2,
    attack: 0.3,
    send: 0.3,
    pan: -0.15,
  });
  tone(ctx, dest, { start: 0.72, freq: 72, endFreq: 26, dur: 1.9, gain: 0.2, attack: 0.006, send: 0.28 });
  noise(ctx, dest, {
    start: 0.72,
    dur: 1.7,
    gain: 0.15,
    freq: 1200,
    endFreq: 90,
    q: 0.8,
    type: "lowpass",
    attack: 0.01,
    send: 0.32,
  });
  noise(ctx, dest, {
    start: 0.74,
    dur: 0.65,
    gain: 0.07,
    freq: 2600,
    endFreq: 420,
    q: 1.1,
    attack: 0.02,
    send: 0.32,
    pan: 0.18,
  });
  const sparkles = [1567.98, 2093.0, 2637.02, 3135.96, 2349.32];
  sparkles.forEach((f, i) => {
    bell(ctx, dest, {
      start: 0.78 + i * 0.055,
      freq: f,
      dur: 1.5 - i * 0.1,
      gain: 0.028 - i * 0.003,
      index: 1.8,
      send: 0.55,
      pan: i % 2 === 0 ? -0.3 : 0.3,
    });
  });
  for (let i = 0; i < 12; i++) {
    noise(ctx, dest, {
      start: 1.15 + i * 0.085 + Math.random() * 0.03,
      dur: 0.11,
      gain: Math.max(0.01, 0.04 - i * 0.0025),
      freq: 2600 + Math.random() * 3600,
      q: 2.2,
      send: 0.38,
      pan: -0.35 + Math.random() * 0.7,
    });
  }
}

function playZoom(ctx: AudioContext, dest: AudioNode) {
  // Tiny focal-ring tick; quiet enough to fire often while zooming.
  bell(ctx, dest, { freq: 1760, dur: 0.1, gain: 0.012, index: 1.0, send: 0.15, octave: 0.05 });
  noise(ctx, dest, { dur: 0.025, gain: 0.013, freq: 3600, q: 1.8, send: 0.12 });
}

// ---------------------------------------------------------------- Ambience

type AmbienceTarget = {
  wind: number;
  windFreq: number;
  fire: number;
  glass: number;
  cosmic: number;
};

const AMBIENCE_TARGETS: Record<AmbienceMode, AmbienceTarget> = {
  yard: { wind: 0.055, windFreq: 560, fire: 0, glass: 0, cosmic: 0.008 },
  cabin: { wind: 0.018, windFreq: 300, fire: 0.07, glass: 0, cosmic: 0.01 },
  globe: { wind: 0.014, windFreq: 420, fire: 0, glass: 0.045, cosmic: 0.012 },
  leo: { wind: 0.024, windFreq: 560, fire: 0, glass: 0, cosmic: 0.046 },
  sky: { wind: 0.04, windFreq: 620, fire: 0, glass: 0, cosmic: 0.022 },
};

type AmbienceNodes = {
  mode: AmbienceMode | null;
  windOut: GainNode;
  windFilter: BiquadFilterNode;
  fireOut: GainNode;
  glassOut: GainNode;
  cosmicOut: GainNode;
  sources: AudioScheduledSourceNode[];
  crackleTimer: number;
};

let ambience: AmbienceNodes | null = null;
let ambienceStarted = false;

function startAmbienceNodes(ctx: AudioContext, master: AudioNode): AmbienceNodes {
  const sources: AudioScheduledSourceNode[] = [];
  const noise = makeNoise(ctx, 3);

  // Wind: looped noise through a wandering bandpass with a slow LFO on level.
  const windSrc = ctx.createBufferSource();
  windSrc.buffer = noise;
  windSrc.loop = true;
  const windFilter = ctx.createBiquadFilter();
  windFilter.type = "bandpass";
  windFilter.frequency.value = 560;
  windFilter.Q.value = 1.1;
  const windTone = ctx.createBiquadFilter();
  windTone.type = "lowpass";
  windTone.frequency.value = 1100;
  windTone.Q.value = 0.5;
  const windVca = ctx.createGain();
  windVca.gain.value = 0.78;
  const windOut = ctx.createGain();
  windOut.gain.value = 0.0001;
  windSrc.connect(windFilter);
  windFilter.connect(windTone);
  windTone.connect(windVca);
  windVca.connect(windOut);
  windOut.connect(master);
  windSrc.start();
  sources.push(windSrc);

  const lfoFreq = ctx.createOscillator();
  lfoFreq.frequency.value = 0.07;
  const lfoFreqDepth = ctx.createGain();
  lfoFreqDepth.gain.value = 150;
  lfoFreq.connect(lfoFreqDepth);
  lfoFreqDepth.connect(windFilter.frequency);
  lfoFreq.start();
  sources.push(lfoFreq);

  const lfoAmp = ctx.createOscillator();
  lfoAmp.frequency.value = 0.11;
  const lfoAmpDepth = ctx.createGain();
  lfoAmpDepth.gain.value = 0.2;
  lfoAmp.connect(lfoAmpDepth);
  lfoAmpDepth.connect(windVca.gain);
  lfoAmp.start();
  sources.push(lfoAmp);

  // Hearth: low rumble loop; crackles are scheduled in the cabin only.
  const fireSrc = ctx.createBufferSource();
  fireSrc.buffer = noise;
  fireSrc.loop = true;
  const fireLp = ctx.createBiquadFilter();
  fireLp.type = "lowpass";
  fireLp.frequency.value = 480;
  const fireHum = ctx.createGain();
  fireHum.gain.value = 0.55;
  const fireOut = ctx.createGain();
  fireOut.gain.value = 0.0001;
  fireSrc.connect(fireLp);
  fireLp.connect(fireHum);
  fireHum.connect(fireOut);
  fireOut.connect(master);
  fireSrc.start();
  sources.push(fireSrc);

  // Glass shimmer: crystal sines under slow individual tremolos + airy hiss.
  const glassOut = ctx.createGain();
  glassOut.gain.value = 0.0001;
  glassOut.connect(master);
  const glassVca = ctx.createGain();
  glassVca.gain.value = 0.75;
  glassVca.connect(glassOut);
  const glassLfo = ctx.createOscillator();
  glassLfo.frequency.value = 0.13;
  const glassLfoDepth = ctx.createGain();
  glassLfoDepth.gain.value = 0.24;
  glassLfo.connect(glassLfoDepth);
  glassLfoDepth.connect(glassVca.gain);
  glassLfo.start();
  sources.push(glassLfo);

  const glassNotes: Array<[number, number, number]> = [
    [1567.98, 0.3, 0.09],
    [2093.0, 0.24, 0.06],
    [2637.02, 0.16, 0.11],
  ];
  for (const [freq, level, trem] of glassNotes) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = level;
    const tLfo = ctx.createOscillator();
    tLfo.frequency.value = trem;
    const tDepth = ctx.createGain();
    tDepth.gain.value = level * 0.55;
    tLfo.connect(tDepth);
    tDepth.connect(g.gain);
    osc.connect(g);
    g.connect(glassVca);
    osc.start();
    tLfo.start();
    sources.push(osc, tLfo);
  }
  // Cosmic pad: warm detuned chord under a slow breathing filter envelope.
  const cosmicOut = ctx.createGain();
  cosmicOut.gain.value = 0.0001;
  cosmicOut.connect(master);
  const cosmicLp = ctx.createBiquadFilter();
  cosmicLp.type = "lowpass";
  cosmicLp.frequency.value = 520;
  cosmicLp.Q.value = 0.6;
  const cosmicVca = ctx.createGain();
  cosmicVca.gain.value = 0.8;
  cosmicLp.connect(cosmicVca);
  cosmicVca.connect(cosmicOut);
  const cosmicLfo = ctx.createOscillator();
  cosmicLfo.frequency.value = 0.05;
  const cosmicLfoDepth = ctx.createGain();
  cosmicLfoDepth.gain.value = 0.22;
  cosmicLfo.connect(cosmicLfoDepth);
  cosmicLfoDepth.connect(cosmicVca.gain);
  cosmicLfo.start();
  sources.push(cosmicLfo);

  const cosmicChord: Array<[number, OscillatorType, number, number]> = [
    [130.81, "triangle", 0.3, -4],
    [130.81, "sine", 0.22, 5],
    [196.0, "triangle", 0.24, -3],
    [196.0, "sine", 0.16, 6],
    [164.81, "sine", 0.1, 2],
    [246.94, "sine", 0.07, -2],
  ];
  for (const [freq, type, level, cents] of cosmicChord) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    osc.detune.value = cents;
    const g = ctx.createGain();
    g.gain.value = level;
    osc.connect(g);
    g.connect(cosmicLp);
    osc.start();
    sources.push(osc);
  }
  return {
    mode: null,
    windOut,
    windFilter,
    fireOut,
    glassOut,
    cosmicOut,
    sources,
    crackleTimer: 0,
  };
}

function scheduleCrackles(nodes: AmbienceNodes) {
  if (nodes.crackleTimer) {
    window.clearInterval(nodes.crackleTimer);
    nodes.crackleTimer = 0;
  }
  nodes.crackleTimer = window.setInterval(() => {
    const ctx = audioCtx;
    const a = ambience;
    if (!ctx || !a || ctx.state !== "running") return;
    if (a.fireOut.gain.value < 0.012) return;
    if (Math.random() < 0.38) return;
    const pops = Math.random() < 0.3 ? 2 : 1;
    for (let p = 0; p < pops; p++) {
      const start = Math.random() * 0.16;
      const gain = 0.022 + Math.random() * 0.04;
      noise(ctx, a.fireOut, {
        start,
        dur: 0.016 + Math.random() * 0.05,
        gain,
        freq: 700 + Math.random() * 2500,
        q: 1.6 + Math.random() * 2,
        type: "bandpass",
      });
      if (Math.random() < 0.15) {
        tone(ctx, a.fireOut, {
          start,
          freq: 92,
          endFreq: 52,
          dur: 0.13,
          gain: 0.035,
          type: "sine",
        });
      }
    }
  }, 230);
}

/** Starts (or resumes) the ambience system. Call from a user gesture. */
export function beginAmbience(mode: AmbienceMode): void {
  const audio = getAudio();
  if (!audio) return;
  if (!ambience) ambience = startAmbienceNodes(audio.ctx, audio.master);
  ambienceStarted = true;
  setAmbience(mode);
}

/** Cross-fades the ambience beds towards the given scene. */
export function setAmbience(mode: AmbienceMode): void {
  const ctx = audioCtx;
  const a = ambience;
  if (!a || !ctx) return;
  if (a.mode === mode) return;
  a.mode = mode;
  const target = AMBIENCE_TARGETS[mode];
  const t = ctx.currentTime;
  const smooth = 0.9;
  a.windOut.gain.setTargetAtTime(Math.max(0.0001, target.wind), t, smooth);
  a.windFilter.frequency.setTargetAtTime(target.windFreq, t, 1.4);
  a.fireOut.gain.setTargetAtTime(Math.max(0.0001, target.fire), t, smooth);
  a.glassOut.gain.setTargetAtTime(Math.max(0.0001, target.glass), t, smooth);
  a.cosmicOut.gain.setTargetAtTime(Math.max(0.0001, target.cosmic), t, 1.2);
  if (mode === "cabin") {
    scheduleCrackles(a);
  } else if (a.crackleTimer) {
    window.clearInterval(a.crackleTimer);
    a.crackleTimer = 0;
  }
}

/** Tears down all ambience nodes (used when the scene disposes). */
export function stopAmbience(): void {
  const a = ambience;
  if (!a) {
    ambienceStarted = false;
    return;
  }
  if (a.crackleTimer) window.clearInterval(a.crackleTimer);
  for (const src of a.sources) {
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
    try {
      src.disconnect();
    } catch {
      /* ignore */
    }
  }
  for (const g of [a.windOut, a.fireOut, a.glassOut, a.cosmicOut]) {
    try {
      g.disconnect();
    } catch {
      /* ignore */
    }
  }
  ambience = null;
  ambienceStarted = false;
}

export function isAmbienceStarted() {
  return ambienceStarted;
}

// ---------------------------------------------------------------- Entry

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
      case "back":
        playBack(ctx, master);
        break;
      case "open":
        playOpen(ctx, master);
        break;
      case "close":
        playClose(ctx, master);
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
      case "skyEnter":
        playSkyEnter(ctx, master);
        break;
      case "skyExit":
        playSkyExit(ctx, master);
        break;
      case "planet":
        playPlanet(ctx, master);
        break;
      case "myth":
        playMyth(ctx, master);
        break;
      case "wish":
        playWish(ctx, master);
        break;
      case "supernova":
        playSupernova(ctx, master);
        break;
      case "zoom":
        playZoom(ctx, master);
        break;
    }
  } catch {
    // Audio is purely cosmetic; never break interaction if Web Audio fails.
  }
}
