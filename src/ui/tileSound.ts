import confirmation004 from "../assets/kenney-confirmation-004.wav";
import explosionCrunch001 from "../assets/kenney-explosion-crunch-001.wav";
import open001Low from "../assets/kenney-open-001-low.wav";
import toggle001Low from "../assets/kenney-toggle-001-low.wav";

export type TileSoundCue = "flag" | "reveal" | "loss" | "victory";

type SoundSources = Readonly<Record<TileSoundCue, string>>;

const SOUND_SOURCES: SoundSources = {
  flag: toggle001Low,
  reveal: open001Low,
  loss: explosionCrunch001,
  victory: confirmation004,
};

function normalizeWavDataUrl(source: string): string {
  // esbuild emits audio/wave, which Chromium rejects for WAV data URLs.
  return source.startsWith("data:audio/wave;")
    ? source.replace("data:audio/wave;", "data:audio/wav;")
    : source;
}

function loadSound(source: string, volume: number): HTMLAudioElement {
  const audio = new Audio(normalizeWavDataUrl(source));
  audio.preload = "auto";
  audio.volume = volume;
  return audio;
}

/** A stable, action-specific sample for flags, reveals, losses, and victories. */
export class TileSound {
  private readonly sounds: Readonly<Record<TileSoundCue, HTMLAudioElement>> | null;
  private enabled = true;

  constructor() {
    this.sounds = typeof Audio === "undefined"
      ? null
      : {
          flag: loadSound(SOUND_SOURCES.flag, 0.2),
          reveal: loadSound(SOUND_SOURCES.reveal, 0.2),
          loss: loadSound(SOUND_SOURCES.loss, 0.32),
          victory: loadSound(SOUND_SOURCES.victory, 0.22),
        };
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  play(cue: TileSoundCue): void {
    if (!this.enabled || this.sounds === null) return;
    const sound = this.sounds[cue];
    sound.currentTime = 0;
    void sound.play().catch(() => {
      // Playback can be disabled by browser policy or device settings; gameplay remains unaffected.
    });
  }
}
