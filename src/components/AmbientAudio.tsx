import { useEffect, useRef } from "react";

const TRACK_URL = `${import.meta.env.BASE_URL}jingle-bell.mp3`;
const TRACK_VOLUME = 0.65;

interface AmbientAudioProps {
  onChange?: (active: boolean) => void;
}

const AmbientAudio = ({ onChange }: AmbientAudioProps) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    let cancelled = false;
    let fadeInterval: number | null = null;
    let startRequest: Promise<boolean> | null = null;
    const gestures: (keyof WindowEventMap)[] = ["pointerdown", "keydown", "touchstart"];

    const removeGestureListeners = () => {
      gestures.forEach((name) => window.removeEventListener(name, startOnGesture));
    };

    const fadeIn = () => {
      if (fadeInterval !== null) window.clearInterval(fadeInterval);
      const started = performance.now();
      fadeInterval = window.setInterval(() => {
        const progress = Math.min(1, (performance.now() - started) / 1200);
        audio.volume = TRACK_VOLUME * progress;
        if (progress === 1 && fadeInterval !== null) {
          window.clearInterval(fadeInterval);
          fadeInterval = null;
        }
      }, 40);
    };

    const startTrack = (): Promise<boolean> => {
      if (startRequest) return startRequest;
      startRequest = audio
        .play()
        .then(() => {
          if (cancelled) return false;
          fadeIn();
          onChange?.(true);
          removeGestureListeners();
          return true;
        })
        .catch(() => {
          if (!cancelled) onChange?.(false);
          return false;
        })
        .finally(() => {
          startRequest = null;
        });
      return startRequest;
    };

    function startOnGesture() {
      void startTrack();
    }

    const onAudioError = () => {
      console.error("Could not load the Natal soundtrack.", audio.error);
      onChange?.(false);
    };

    audio.volume = 0;
    audio.muted = false;
    audio.addEventListener("error", onAudioError);
    gestures.forEach((name) => window.addEventListener(name, startOnGesture));
    void startTrack();

    return () => {
      cancelled = true;
      removeGestureListeners();
      audio.removeEventListener("error", onAudioError);
      if (fadeInterval !== null) window.clearInterval(fadeInterval);
      audio.pause();
      onChange?.(false);
    };
  }, [onChange]);

  return <audio className="hidden" loop preload="auto" ref={audioRef} src={TRACK_URL} />;
};

export default AmbientAudio;
