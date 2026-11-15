import calmSource from "../assets/juhani-title-screen.ogg";
import steadySource from "../assets/juhani-level-1.ogg";
import intenseSource from "../assets/juhani-level-3.ogg";
import type { MusicPhase } from "./musicPhase.js";

const PHASES: readonly MusicPhase[] = ["calm", "steady", "intense"];
const MASTER_VOLUME = 0.14;
const FADE_MS = 1400;
const TICK_MS = 40;

/**
 * Two or three looping HTMLAudioElements crossfade between the progress phases. Playback starts
 * from a user gesture (see `unlock`) so it respects browser autoplay policy, and a disabled or
 * finished game fades to silence without touching the effect cues.
 */
export class BackgroundMusic {
  private readonly tracks: Readonly<Record<MusicPhase, HTMLAudioElement>> | null;
  private readonly targets: Record<MusicPhase, number> = { calm: 0, steady: 0, intense: 0 };
  private enabled = true;
  private unlocked = false;
  private phase: MusicPhase | null = null;
  private fadeTimer: number | null = null;

  constructor() {
    if (typeof Audio === "undefined") {
      this.tracks = null;
      return;
    }
    this.tracks = {
      calm: this.load(calmSource),
      steady: this.load(steadySource),
      intense: this.load(intenseSource),
    };
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.applyTargets();
  }

  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    this.applyTargets();
  }

  setPhase(phase: MusicPhase | null): void {
    if (this.phase === phase) return;
    const previous = this.phase;
    this.phase = phase;
    if (phase !== null && phase !== previous && this.tracks !== null) {
      this.tracks[phase].currentTime = 0;
    }
    this.applyTargets();
  }

  dispose(): void {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    if (this.tracks === null) return;
    for (const phase of PHASES) this.tracks[phase].pause();
  }

  private load(source: string): HTMLAudioElement {
    const audio = new Audio(source);
    audio.loop = true;
    audio.preload = "auto";
    audio.volume = 0;
    return audio;
  }

  private applyTargets(): void {
    if (this.tracks === null) return;
    const active = this.enabled && this.unlocked ? this.phase : null;
    for (const phase of PHASES) {
      const audio = this.tracks[phase];
      const target = phase === active ? MASTER_VOLUME : 0;
      this.targets[phase] = target;
      if (target > 0 && audio.paused) {
        audio.volume = Math.max(audio.volume, 0.001);
        void audio.play().catch(() => {
          // Autoplay policy or device settings can reject playback; gameplay remains unaffected.
        });
      }
    }
    this.startFade();
  }

  private startFade(): void {
    if (this.fadeTimer !== null) return;
    this.fadeTimer = window.setInterval(() => this.tick(), TICK_MS);
  }

  private tick(): void {
    if (this.tracks === null) return;
    const step = TICK_MS / FADE_MS;
    let moving = false;
    for (const phase of PHASES) {
      const audio = this.tracks[phase];
      const target = this.targets[phase];
      const delta = target - audio.volume;
      if (Math.abs(delta) <= step) {
        audio.volume = target;
      } else {
        audio.volume = Math.max(0, Math.min(1, audio.volume + Math.sign(delta) * step));
        moving = true;
      }
      if (target === 0 && audio.volume === 0 && !audio.paused) {
        audio.pause();
      }
    }
    if (!moving && this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }
}
