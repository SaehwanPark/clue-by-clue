import type { Game } from "../domain/game.js";
import { countRevealed } from "../domain/open.js";

export type MusicPhase = "calm" | "steady" | "intense";

/**
 * Three progress bands keep the soundtrack calm at the start and build energy as the board
 * empties. The handoff snapshot is the zero point so auto-start does not skip the calm phase.
 */
export function musicPhaseForProgress(progress: number): MusicPhase {
  const clamped = Math.min(1, Math.max(0, progress));
  if (clamped < 1 / 3) return "calm";
  if (clamped < 2 / 3) return "steady";
  return "intense";
}

export function activeMusicPhase(game: Game): MusicPhase | null {
  if (game.pausedAt !== null) return null;
  switch (game.status.kind) {
    case "won":
    case "lost":
    case "autoCleared":
      return null;
    case "awaitingFirstReveal":
    case "preparingAutoStart":
      return "calm";
    case "playing":
      break;
  }

  const safeTotal = game.config.width * game.config.height - game.config.mines;
  if (safeTotal <= 0) return "calm";
  const baselineOpened = Math.min(
    safeTotal,
    game.baseline === null ? 0 : game.baseline.revealed.length,
  );
  const opened = Math.min(safeTotal, countRevealed(game.revealed));
  const playable = safeTotal - baselineOpened;
  if (playable <= 0) return "intense";
  return musicPhaseForProgress((opened - baselineOpened) / playable);
}
