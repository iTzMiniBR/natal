/**
 * Olaf's voice line. Unlike the synthesized cues in sfx.ts this is a recorded
 * clip, so it plays through a plain audio element: it starts on the very click
 * that triggers it and a second click simply restarts it from the top.
 */
let voice: HTMLAudioElement | null = null;

function getVoice() {
  if (voice) return voice;
  if (typeof Audio === "undefined") return null;
  voice = new Audio(`${import.meta.env.BASE_URL}audio/olaf.wav`);
  voice.preload = "auto";
  voice.volume = 0.9;
  return voice;
}

/** Starts buffering the clip with the scene so the first tap is instant. */
export function primeOlafVoice() {
  getVoice();
}

export function playOlafVoice() {
  const el = getVoice();
  if (!el) return;
  try {
    el.currentTime = 0;
    void el.play().catch(() => {});
  } catch {
    // Sound is cosmetic: never break the click if playback is blocked.
  }
}
