import type { PlayerSnapshot } from "../domain/game.js";
import type { SolverInput } from "./types.js";

/**
 * Converts the public game projection into solver input. Flags are deliberately dropped:
 * lowering them into the CSP would assume they are correct, which the hint contract forbids.
 */
export function solverInputFromSnapshot(snapshot: PlayerSnapshot): SolverInput {
  return {
    width: snapshot.width,
    height: snapshot.height,
    totalMines: snapshot.mines,
    revealedNumbers: snapshot.revealed.map((tile) => ({
      index: tile.index,
      adjacent: tile.adjacent,
    })),
  };
}
