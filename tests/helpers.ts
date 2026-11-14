import { computeAdjacentCounts, GENERATOR_VERSION, type BoardTruth } from "../src/domain/board.js";
import { createGrid, type CellIndex } from "../src/domain/grid.js";
import { type Game, type GameConfig, RULES_VERSION } from "../src/domain/game.js";

export function boardFromMines(
  width: number,
  height: number,
  mineIndexes: readonly number[],
): BoardTruth {
  const grid = createGrid(width, height);
  const mines = new Uint8Array(grid.count);
  for (const index of mineIndexes) mines[index] = 1;
  return {
    grid,
    mines,
    adjacent: computeAdjacentCounts(grid, mines),
    mineCount: mineIndexes.length,
    seed: 1,
    generatorVersion: GENERATOR_VERSION,
    generationMode: "auto",
    firstReveal: null,
  };
}

export const AUTO_CONFIG: GameConfig = {
  width: 2,
  height: 2,
  mines: 1,
  startMode: "auto",
  autoStart: { targetSafeCount: 2, clickLimit: 5 },
};

export function playingGame(
  truth: BoardTruth,
  revealedIndexes: readonly number[] = [],
  flagIndexes: readonly number[] = [],
  overrides: Partial<Game> = {},
): Game {
  const revealed = new Uint8Array(truth.grid.count);
  for (const index of revealedIndexes) revealed[index] = 1;
  const flags = new Uint8Array(truth.grid.count);
  for (const index of flagIndexes) flags[index] = 1;
  const config: GameConfig = {
    width: truth.grid.width,
    height: truth.grid.height,
    mines: truth.mineCount,
    startMode: "auto",
    autoStart: { targetSafeCount: 2, clickLimit: 5 },
  };
  return {
    gameId: "test-game",
    revision: 0,
    config,
    seed: truth.seed,
    truth,
    status: { kind: "playing" },
    revealed,
    flags,
    firstReveal: { row: 0, col: 0 },
    requiredFirstReveal: null,
    startedAt: 0,
    endedAt: null,
    inputs: { total: 0, valid: 0, wasted: 0 },
    hints: { deduced: 0, rescue: 0 },
    autoStart: null,
    baseline: null,
    replayOf: null,
    pausedAt: null,
    pausedMs: 0,
    ...overrides,
  };
}

export function coord(index: number, width: number): { row: number; col: number } {
  return { row: Math.floor(index / width), col: index % width };
}

export function index(row: number, col: number, width: number): CellIndex {
  return (row * width + col) as CellIndex;
}

export const VERSION_MARKERS = { RULES_VERSION };
