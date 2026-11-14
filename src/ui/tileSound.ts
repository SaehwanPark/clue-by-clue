import click002 from "../assets/kenney-click-002.wav";
import click003 from "../assets/kenney-click-003.wav";
import click004 from "../assets/kenney-click-004.wav";

const CLICK_SOURCES = [click002, click003, click004].map(normalizeWavDataUrl);

function normalizeWavDataUrl(source: string): string {
  // esbuild emits audio/wave, which Chromium rejects for WAV data URLs.
  return source.startsWith("data:audio/wave;")
    ? source.replace("data:audio/wave;", "data:audio/wav;")
    : source;
}

/** Small, rotating CC0 clicks; each input restarts one short sample to avoid sound pileup. */
export class TileSound {
  private readonly sounds: HTMLAudioElement[];
  private nextSound = 0;
  private enabled = true;

  constructor() {
    this.sounds = typeof Audio === "undefined"
      ? []
      : CLICK_SOURCES.map((source) => {
          const audio = new Audio(source);
          audio.preload = "auto";
          audio.volume = 0.18;
          return audio;
        });
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  play(): void {
    if (!this.enabled || this.sounds.length === 0) return;
    const sound = this.sounds[this.nextSound];
    if (sound === undefined) return;
    this.nextSound = (this.nextSound + 1) % this.sounds.length;
    sound.currentTime = 0;
    void sound.play().catch(() => {
      // Playback can be disabled by browser policy or device settings; gameplay remains unaffected.
    });
  }
}
