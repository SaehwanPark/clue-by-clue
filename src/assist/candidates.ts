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

/** Closed, unflagged cells outside the hint candidate area, in row-major order. */
export function distantCandidates(snapshot: PlayerSnapshot): readonly number[] {
  if (!snapshot.firstRevealDone) return [];
  const nearby = new Set(eligibleCandidates(snapshot));
  const revealed = new Set<number>(snapshot.revealed.map((tile) => tile.index));
  const flags = new Set<number>(snapshot.flags);
  const distant: number[] = [];
  for (let index = 0; index < snapshot.width * snapshot.height; index += 1) {
    if (!revealed.has(index) && !flags.has(index) && !nearby.has(index)) distant.push(index);
  }
  return distant;
}

export interface ActionableClue {
  /** Unflagged closed tile that `mineClue` alone proves is a mine. */
  readonly mine: number;
  readonly mineClue: number;
  /** Clue next to `mine` whose number is fully used by single-clue mines, leaving `safe` open. */
  readonly safeClue: number;
  readonly safe: number;
}

/**
 * Finds a two-step single-clue move for ending an enhanced hint batch: one clue proves a new
 * (unflagged) mine because its closed neighbours equal its number, and a clue next to that mine is
 * then satisfied by such mines while another closed, unflagged neighbour remains. Only revealed
 * numbers are used, so wrong or missing flags cannot produce a false stop.
 */
export function findActionableClue(snapshot: PlayerSnapshot): ActionableClue | null {
  const grid = createGrid(snapshot.width, snapshot.height);
  const revealed = new Map(snapshot.revealed.map((tile) => [tile.index, tile.adjacent]));
  const flags = new Set<number>(snapshot.flags);
  const closedAround = (index: number): readonly number[] =>
    neighborsOf(grid, cellIndex(index)).filter((neighbor) => !revealed.has(neighbor));

  const mineClueOf = new Map<number, number>();
  for (const [index, adjacent] of revealed) {
    if (adjacent === null || adjacent === 0) continue;
    const closed = closedAround(index);
    if (closed.length !== adjacent) continue;
    for (const neighbor of closed) {
      if (!mineClueOf.has(neighbor)) mineClueOf.set(neighbor, index);
    }
  }

  for (const [index, adjacent] of revealed) {
    if (adjacent === null || adjacent === 0) continue;
    const closed = closedAround(index);
    const mines = closed.filter((neighbor) => mineClueOf.has(neighbor));
    if (mines.length !== adjacent) continue;
    const mine = mines.find((neighbor) => !flags.has(neighbor));
    const safe = closed.find((neighbor) => !mineClueOf.has(neighbor) && !flags.has(neighbor));
    if (mine === undefined || safe === undefined) continue;
    const mineClue = mineClueOf.get(mine);
    if (mineClue === undefined) continue;
    return { mine, mineClue, safeClue: index, safe };
  }
  return null;
}
