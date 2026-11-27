import type { PlayerSnapshot } from "../domain/game.js";
import { cellIndex, createGrid, neighborsOf } from "../domain/grid.js";

/**
 * Finds revealed clues that make `index` an obvious mine using public information only.
 *
 * A clue of value N supports the guard when its closed, unflagged neighbours (including `index`)
 * already need every remaining mine: N - flaggedNeighbours === closedUnflaggedNeighbours. This is a
 * single-cell count check, not a CSP deduction, and flags are trusted only as the player's marks.
 */
export function findObviousMineGuard(
  snapshot: PlayerSnapshot,
  index: number,
): readonly number[] {
  const grid = createGrid(snapshot.width, snapshot.height);
  if (!Number.isInteger(index) || index < 0 || index >= grid.count) return [];

  const revealed = new Map<number, number>(
    snapshot.revealed.map((tile) => [tile.index, tile.adjacent]),
  );
  const flags = new Set<number>(snapshot.flags);
  if (revealed.has(index) || flags.has(index)) return [];

  const supporting: number[] = [];
  for (const neighbor of neighborsOf(grid, cellIndex(index))) {
    const adjacent = revealed.get(neighbor);
    if (adjacent === undefined || adjacent === 0) continue;
    const around = neighborsOf(grid, cellIndex(neighbor));
    const flagCount = around.filter((aroundIndex) => flags.has(aroundIndex)).length;
    const closedCount = around.filter(
      (aroundIndex) => !revealed.has(aroundIndex) && !flags.has(aroundIndex),
    ).length;
    if (flagCount < adjacent && adjacent - flagCount === closedCount) {
      supporting.push(neighbor);
    }
  }
  return supporting;
}
