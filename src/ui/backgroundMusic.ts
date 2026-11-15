import calmSource from "../assets/juhani-title-screen.ogg";
import steadySource from "../assets/juhani-level-1.ogg";
import intenseSource from "../assets/juhani-level-3.ogg";
import type { MusicPhase } from "./musicPhase.js";

const PHASES: readonly MusicPhase[] = ["calm", "steady", "intense"];
const MASTER_VOLUME = 0.14;
const PHASE_FADE_MS = 1400;
const LOOP_FADE_MS = 900;
const TICK_MS = 40;

interface Voice {
  readonly audio: HTMLAudioElement;
  /** Fade level for entering/leaving the current music phase. */
  phaseLevel: number;
  /** Fade level for one loop pass; a partner voice takes over at the boundary. */
  loopLevel: number;
  loopTarget: number;
}

interface Channel {
  readonly voices: readonly [Voice, Voice];
  active: 0 | 1;
}

/**
 * Looping HTMLAudioElements crossfade between the progress phases. Every phase owns two voices
 * with the same loop: shortly before the active voice ends, its partner starts from the top and
 * the two crossfade, so repeats do not expose the native loop seam. Phase changes and mute/pause
 * use the same volume envelopes.
 *
 * Playback starts from a user gesture (see `unlock`) so it respects browser autoplay policy.
 */
export class BackgroundMusic {
  private readonly channels: Readonly<Record<MusicPhase, Channel>> | null;
  private enabled = true;
  private unlocked = false;
  private phase: MusicPhase | null = null;
  private fadeTimer: number | null = null;

  constructor() {
    if (typeof Audio === "undefined") {
      this.channels = null;
      return;
    }
    this.channels = {
      calm: this.createChannel(calmSource),
      steady: this.createChannel(steadySource),
      intense: this.createChannel(intenseSource),
    };
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.startActiveVoice();
  }

  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    this.startActiveVoice();
  }

  setPhase(phase: MusicPhase | null): void {
    if (this.phase === phase) return;
    this.phase = phase;
    if (phase !== null) this.resetChannel(this.channels?.[phase]);
    this.startActiveVoice();
  }

  dispose(): void {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    if (this.channels === null) return;
    for (const phase of PHASES) {
      for (const voice of this.channels[phase].voices) voice.audio.pause();
    }
  }

  private createChannel(source: string): Channel {
    return {
      voices: [this.createVoice(source), this.createVoice(source)],
      active: 0,
    };
  }

  private createVoice(source: string): Voice {
    const audio = new Audio(source);
    audio.loop = false;
    audio.preload = "auto";
    audio.volume = 0;
    return { audio, phaseLevel: 0, loopLevel: 0, loopTarget: 0 };
  }

  private desiredPhase(): MusicPhase | null {
    return this.enabled && this.unlocked ? this.phase : null;
  }

  private startActiveVoice(): void {
    this.startFade();
    const phase = this.desiredPhase();
    if (phase === null || this.channels === null) return;
    const channel = this.channels[phase];
    const voice = channel.voices[channel.active];
    voice.loopTarget = 1;
    if (voice.audio.paused) {
      voice.audio.volume = Math.max(voice.audio.volume, 0.001);
      void voice.audio.play().catch(() => {
        // Autoplay policy or device settings can reject playback; gameplay remains unaffected.
      });
    }
  }

  private resetChannel(channel: Channel | undefined): void {
    if (channel === undefined) return;
    for (const voice of channel.voices) {
      voice.audio.pause();
      rewind(voice.audio);
      voice.phaseLevel = 0;
      voice.loopLevel = 0;
      voice.loopTarget = 0;
      voice.audio.volume = 0;
    }
    channel.active = 0;
  }

  private startFade(): void {
    if (this.fadeTimer !== null) return;
    this.fadeTimer = window.setInterval(() => this.tick(), TICK_MS);
  }

  private tick(): void {
    if (this.channels === null) return;
    const desired = this.desiredPhase();
    let moving = false;

    for (const phase of PHASES) {
      const channel = this.channels[phase];
      const isDesired = phase === desired;
      for (const voice of channel.voices) {
        if (!isDesired) voice.loopTarget = 0;
        const phaseStep = TICK_MS / PHASE_FADE_MS;
        const loopStep = TICK_MS / LOOP_FADE_MS;
        voice.phaseLevel = approach(voice.phaseLevel, isDesired ? 1 : 0, phaseStep);
        voice.loopLevel = approach(voice.loopLevel, voice.loopTarget, loopStep);
        if (voice.phaseLevel !== (isDesired ? 1 : 0)) moving = true;
        if (voice.loopLevel !== voice.loopTarget) moving = true;
        voice.audio.volume = Math.max(
          0,
          Math.min(1, MASTER_VOLUME * voice.phaseLevel * voice.loopLevel),
        );
        if (
          voice.audio.volume === 0
          && voice.phaseLevel === 0
          && voice.loopLevel === 0
          && !voice.audio.paused
        ) {
          voice.audio.pause();
        }
      }
      if (isDesired) this.advanceLoop(phase, channel);
    }

    if (!moving && desired === null && this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  private advanceLoop(phase: MusicPhase, channel: Channel): void {
    if (this.phase !== phase) return;
    const active = channel.voices[channel.active];
    const audio = active.audio;
    if (audio.paused || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const remaining = audio.duration - audio.currentTime;
    if (remaining > LOOP_FADE_MS / 1000) return;

    const nextIndex = channel.active === 0 ? 1 : 0;
    const next = channel.voices[nextIndex];
    active.loopTarget = 0;
    next.audio.pause();
    rewind(next.audio);
    next.loopLevel = 0;
    next.loopTarget = 1;
    channel.active = nextIndex;
    void next.audio.play().catch(() => {
      // If a loop partner cannot start, the current voice simply ends until the next state change.
    });
  }
}

function approach(current: number, target: number, step: number): number {
  if (Math.abs(target - current) <= step) return target;
  return current + Math.sign(target - current) * step;
}

function rewind(audio: HTMLAudioElement): void {
  try {
    audio.currentTime = 0;
  } catch {
    // An element without loaded metadata starts at zero anyway.
  }
}
