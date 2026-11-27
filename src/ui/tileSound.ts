import confirmation004 from "../assets/kenney-confirmation-004.wav";
import explosionCrunch001 from "../assets/kenney-explosion-crunch-001.wav";
import click1Low from "../assets/kenney-ui-click1-low.wav";
import switch13Low from "../assets/kenney-ui-switch13-low.wav";

export type TileSoundCue = "flag" | "reveal" | "guard" | "loss" | "victory";

type SoundSources = Readonly<Record<TileSoundCue, string>>;
type SoundVolumes = Readonly<Record<TileSoundCue, number>>;

const SOUND_SOURCES: SoundSources = {
  flag: switch13Low,
  reveal: click1Low,
  // Reuse the soft switch sample for the non-explosive guard cue at a lower volume.
  guard: switch13Low,
  loss: explosionCrunch001,
  victory: confirmation004,
};

const SOUND_VOLUMES: SoundVolumes = {
  flag: 0.2,
  reveal: 0.2,
  guard: 0.12,
  loss: 0.32,
  victory: 0.22,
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
          flag: loadSound(SOUND_SOURCES.flag, SOUND_VOLUMES.flag),
          reveal: loadSound(SOUND_SOURCES.reveal, SOUND_VOLUMES.reveal),
          guard: loadSound(SOUND_SOURCES.guard, SOUND_VOLUMES.guard),
          loss: loadSound(SOUND_SOURCES.loss, SOUND_VOLUMES.loss),
          victory: loadSound(SOUND_SOURCES.victory, SOUND_VOLUMES.victory),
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
