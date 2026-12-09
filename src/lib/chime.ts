/**
 * Tap chime. A tiny, cheerful 8-bit bell: two square blips a fifth apart, the
 * second one held a little longer so it reads as a "ding" instead of a click.
 *
 * The context is created lazily inside the first call, which is always a real
 * user gesture (a tap on the tree), so nothing fights the autoplay policy.
 */

// C major pentatonic, two octaves up: every consecutive tap walks one step up
// the scale, so repeated taps turn into a little run instead of the same beep
const NOTE_STEPS = [1046.5, 1174.66, 1318.51, 1396.91, 1567.98, 1760, 2093];

let ctx: AudioContext | null = null;
let bus: AudioNode | null = null;
let step = 0;

const ensureAudio = () => {
  if (!ctx) {
    ctx = new AudioContext();
    // the lowpass keeps a square wave from turning into a buzz on phone speakers
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 5200;
    const master = ctx.createGain();
    master.gain.value = 0.16;
    tone.connect(master);
    master.connect(ctx.destination);
    bus = tone;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return { ac: ctx, dest: bus as AudioNode };
};

/** one 8-bit bell strike, shaped as a fast attack and an exponential tail */
const strike = (
  ac: AudioContext,
  dest: AudioNode,
  freq: number,
  at: number,
  level: number,
  decay: number,
) => {
  const osc = ac.createOscillator();
  osc.type = "square";
  osc.frequency.setValueAtTime(freq, at);
  const env = ac.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(level, at + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  osc.connect(env);
  env.connect(dest);
  osc.start(at);
  osc.stop(at + decay + 0.03);
};

export const playTapChime = () => {
  const { ac, dest } = ensureAudio();
  const base = NOTE_STEPS[step % NOTE_STEPS.length];
  step = (step + 1) % NOTE_STEPS.length;

  const now = ac.currentTime + 0.006;
  strike(ac, dest, base, now, 0.5, 0.13);
  strike(ac, dest, base * 1.5, now + 0.08, 0.42, 0.3);
  strike(ac, dest, base * 2, now + 0.08, 0.1, 0.2);
};
