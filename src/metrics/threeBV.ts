import type { BoardTruth } from "../domain/board.js";
import { type CellIndex, neighborsOf } from "../domain/grid.js";

/**
 * Total 3BV is the minimum number of opening actions needed when the mine layout is known:
 * one per connected zero region plus one per safe numbered cell that touches no zero.
 *
 * This is a board metric, not a guess-free guarantee or a logical-difficulty score.
 */
export function totalThreeBV(truth: BoardTruth): number {
  const grid = truth.grid;
  const visited = new Uint8Array(grid.count);
  let regions = 0;

  for (let index = 0; index < grid.count; index += 1) {
    if (truth.mines[index] === 1 || truth.adjacent[index] !== 0 || visited[index] === 1) continue;
    regions += 1;
    markZeroRegion(truth, index as CellIndex, visited);
  }

  let isolatedNumbers = 0;
  for (let index = 0; index < grid.count; index += 1) {
    if (truth.mines[index] === 1 || truth.adjacent[index] === 0) continue;
    if (!touchesZero(truth, index as CellIndex)) isolatedNumbers += 1;
  }

  return regions + isolatedNumbers;
}

/**
 * Remaining 3BV at a handoff snapshot. Zero expansion is complete at the handoff, so each
 * unrevealed zero region is either fully closed or fully open. Opening a closed zero region also
 * reveals its boundary numbers, so those numbers do not add extra actions.
 */
export function remainingThreeBV(truth: BoardTruth, revealed: Uint8Array): number {
  const grid = truth.grid;
  const visited = new Uint8Array(grid.count);
  let regions = 0;

  for (let index = 0; index < grid.count; index += 1) {
    if (
      truth.mines[index] === 1 ||
      truth.adjacent[index] !== 0 ||
      revealed[index] === 1 ||
      visited[index] === 1
    ) {
      continue;
    }
    regions += 1;
    markClosedZeroRegion(truth, revealed, index as CellIndex, visited);
  }

  let isolatedNumbers = 0;
  for (let index = 0; index < grid.count; index += 1) {
    if (truth.mines[index] === 1 || truth.adjacent[index] === 0 || revealed[index] === 1) {
      continue;
    }
    if (!touchesClosedZero(truth, revealed, index as CellIndex)) isolatedNumbers += 1;
  }

  return regions + isolatedNumbers;
}

function markZeroRegion(truth: BoardTruth, start: CellIndex, visited: Uint8Array): void {
  const stack: CellIndex[] = [start];
  while (stack.length > 0) {
    const index = stack.pop();
    if (index === undefined || visited[index] === 1) continue;
    visited[index] = 1;
    for (const neighbor of neighborsOf(truth.grid, index)) {
      if (
        truth.mines[neighbor] === 0 &&
        truth.adjacent[neighbor] === 0 &&
        visited[neighbor] === 0
      ) {
        stack.push(neighbor);
      }
    }
  }
}

function markClosedZeroRegion(
  truth: BoardTruth,
  revealed: Uint8Array,
  start: CellIndex,
  visited: Uint8Array,
): void {
  const stack: CellIndex[] = [start];
  while (stack.length > 0) {
    const index = stack.pop();
    if (index === undefined || visited[index] === 1) continue;
    visited[index] = 1;
    for (const neighbor of neighborsOf(truth.grid, index)) {
      if (
        truth.mines[neighbor] === 0 &&
        truth.adjacent[neighbor] === 0 &&
        revealed[neighbor] === 0 &&
        visited[neighbor] === 0
      ) {
        stack.push(neighbor);
      }
    }
  }
}

function touchesZero(truth: BoardTruth, index: CellIndex): boolean {
  // A mine's adjacent count is stored as 0, so mine cells must be excluded when looking for a
  // real zero cell.
  return neighborsOf(truth.grid, index).some(
    (neighbor) => truth.mines[neighbor] === 0 && truth.adjacent[neighbor] === 0,
  );
}

function touchesClosedZero(truth: BoardTruth, revealed: Uint8Array, index: CellIndex): boolean {
  return neighborsOf(truth.grid, index).some(
    (neighbor) =>
      truth.mines[neighbor] === 0 &&
      truth.adjacent[neighbor] === 0 &&
      revealed[neighbor] === 0,
  );
}
