import type { PlayerSnapshot } from "../domain/game.js";
import { cellIndex, createGrid, neighborsOf } from "../domain/grid.js";

export interface HintExplanation {
  readonly index: number;
  readonly width: number;
  readonly totalMines: number;
  readonly outcome: "complete" | "incomplete";
  readonly relatedClues: readonly {
    readonly index: number;
    readonly adjacent: number;
  }[];
}

/** Build a player-facing explanation using public clues only. */
export function buildHintExplanation(
  snapshot: PlayerSnapshot,
  index: number,
  outcome: HintExplanation["outcome"],
): HintExplanation {
  const grid = createGrid(snapshot.width, snapshot.height);
  const adjacent = new Set<number>(neighborsOf(grid, cellIndex(index)));
  return {
    index,
    width: snapshot.width,
    totalMines: snapshot.mines,
    outcome,
    relatedClues: snapshot.revealed.filter((clue) => adjacent.has(clue.index)),
  };
}
