import type { BoardTruth } from "./board.js";
import { type CellIndex, neighborsOf } from "./grid.js";

export interface RevealState {
  readonly revealed: Uint8Array;
  readonly flags: Uint8Array;
}

export interface RevealOutcome {
  readonly revealed: Uint8Array;
  readonly opened: readonly CellIndex[];
  readonly exploded: readonly CellIndex[];
}

/**
 * Shared reveal and zero-expansion engine for player reveals, chords, hints, auto-start, and
 * analysis. The explicit queue avoids recursion limits; flags block both opening and traversal.
 */
export function revealCells(
  truth: BoardTruth,
  state: RevealState,
  starts: readonly CellIndex[],
): RevealOutcome {
  const revealed = state.revealed.slice();
  const opened: CellIndex[] = [];
  const exploded: CellIndex[] = [];
  const queue: CellIndex[] = [];

  for (const start of starts) {
    visit(start);
  }

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const index = queue[cursor];
    if (index === undefined) continue;
    if (truth.adjacent[index] !== 0) continue;
    for (const neighbor of neighborsOf(truth.grid, index)) {
      visit(neighbor);
    }
  }

  return { revealed, opened, exploded };

  function visit(index: CellIndex): void {
    if (state.flags[index] === 1) return;
    if (revealed[index] === 1) return;
    if (truth.mines[index] === 1) {
      if (!exploded.includes(index)) exploded.push(index);
      return;
    }
    revealed[index] = 1;
    opened.push(index);
    if (truth.adjacent[index] === 0) queue.push(index);
  }
}

export function countRevealed(revealed: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < revealed.length; i += 1) {
    if (revealed[i] === 1) count += 1;
  }
  return count;
}

export function allSafeRevealed(truth: BoardTruth, revealed: Uint8Array): boolean {
  for (let index = 0; index < truth.grid.count; index += 1) {
    if (truth.mines[index] !== 1 && revealed[index] !== 1) return false;
  }
  return true;
}
