import type { PlayerSnapshot } from "../domain/game.js";
import { cellIndex, createGrid, neighborsOf } from "../domain/grid.js";

/**
 * Hint candidates: unflagged closed cells adjacent (8-way) to an open cell or a flagged cell.
 * Flags shape the candidate area only; they are not treated as correct mine information.
 */
export function eligibleCandidates(snapshot: PlayerSnapshot): readonly number[] {
  if (!snapshot.firstRevealDone) return [];
  const grid = createGrid(snapshot.width, snapshot.height);
  const revealed = new Set<number>();
  for (const tile of snapshot.revealed) revealed.add(tile.index);
  const flags = new Set<number>(snapshot.flags);
  const candidates: number[] = [];
  for (let index = 0; index < grid.count; index += 1) {
    if (revealed.has(index) || flags.has(index)) continue;
    const adjacent = neighborsOf(grid, cellIndex(index));
    if (adjacent.some((neighbor) => revealed.has(neighbor) || flags.has(neighbor))) {
      candidates.push(index);
    }
  }
  return candidates;
}

/**
 * Detects a familiar flag-count clue pattern for ending an enhanced hint batch. It is only a UI
 * stopping cue; the flags remain untrusted and this does not prove that the closed neighbours are
 * safe.
 */
export function hasObviousSafeNeighbor(snapshot: PlayerSnapshot): boolean {
  const grid = createGrid(snapshot.width, snapshot.height);
  const revealed = new Map(snapshot.revealed.map((tile) => [tile.index, tile.adjacent]));
  const flags = new Set<number>(snapshot.flags);

  for (const [index, adjacent] of revealed) {
    if (adjacent === null) continue;
    const neighbors = neighborsOf(grid, cellIndex(index));
    const adjacentFlags = neighbors.filter((neighbor) => flags.has(neighbor)).length;
    if (adjacentFlags !== adjacent) continue;
    if (neighbors.some((neighbor) => !revealed.has(neighbor) && !flags.has(neighbor))) {
      return true;
    }
  }
  return false;
}
