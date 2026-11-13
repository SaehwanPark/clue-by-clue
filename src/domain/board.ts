import { type CellIndex, type Coord, type Grid, createGrid, neighborsOf, toIndex } from "./grid.js";
import { deriveStreamSeed, sampleWithoutReplacement } from "./rng.js";

export const GENERATOR_VERSION = "board-v1" as const;

export interface BoardTruth {
  readonly grid: Grid;
  readonly mines: Uint8Array;
  readonly adjacent: Uint8Array;
  readonly mineCount: number;
  readonly seed: number;
  readonly generatorVersion: typeof GENERATOR_VERSION;
  readonly generationMode: "classic" | "auto";
  readonly firstReveal: Coord | null;
}

export type BoardRequest =
  | {
      readonly mode: "classic";
      readonly width: number;
      readonly height: number;
      readonly mines: number;
      readonly firstReveal: Coord;
    }
  | {
      readonly mode: "auto";
      readonly width: number;
      readonly height: number;
      readonly mines: number;
    };

export function generateBoard(request: BoardRequest, seed: number): BoardTruth {
  const grid = createGrid(request.width, request.height);
  assertMineCount(request.mines, grid.count);
  const firstIndex = request.mode === "classic" ? toIndex(grid, request.firstReveal) : null;
  const candidates: CellIndex[] = [];
  for (let index = 0; index < grid.count; index += 1) {
    if (firstIndex !== null && index === firstIndex) continue;
    candidates.push(index as CellIndex);
  }
  const sampled = sampleWithoutReplacement(
    candidates,
    request.mines,
    deriveStreamSeed(seed, "board"),
  );
  const mines = new Uint8Array(grid.count);
  for (const index of sampled.values) {
    mines[index] = 1;
  }
  const adjacent = computeAdjacentCounts(grid, mines);
  if (firstIndex !== null && mines[firstIndex] === 1) {
    throw new Error("classic board generation placed a mine under the first reveal");
  }
  return {
    grid,
    mines,
    adjacent,
    mineCount: request.mines,
    seed,
    generatorVersion: GENERATOR_VERSION,
    generationMode: request.mode,
    firstReveal: request.mode === "classic" ? request.firstReveal : null,
  };
}

export function assertMineCount(mines: number, cellCount: number): void {
  if (!Number.isInteger(mines) || mines < 1 || mines >= cellCount) {
    throw new RangeError("mine count must be an integer between 1 and cellCount - 1");
  }
}

/**
 * Adjacent counts are computed from the hidden layout. They are public only for revealed cells;
 * callers must not project this array wholesale into a player snapshot.
 */
export function computeAdjacentCounts(grid: Grid, mines: Uint8Array): Uint8Array {
  const adjacent = new Uint8Array(grid.count);
  for (let index = 0; index < grid.count; index += 1) {
    if (mines[index] !== 1) continue;
    for (const neighbor of neighborsOf(grid, index as CellIndex)) {
      adjacent[neighbor] = (adjacent[neighbor] ?? 0) + 1;
    }
  }
  return adjacent;
}

export function isMine(truth: BoardTruth, index: CellIndex): boolean {
  return truth.mines[index] === 1;
}
