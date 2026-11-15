import {
  type BoardTruth,
  generateBoard,
  isMine,
} from "./board.js";
import {
  type CellIndex,
  type Coord,
  type Grid,
  neighborsOf,
  toCoord,
  toIndex,
} from "./grid.js";
import { allSafeRevealed, countRevealed, revealCells } from "./open.js";

export const RULES_VERSION = "rules-v1" as const;

export interface AutoStartSettings {
  readonly targetSafeCount: number;
  readonly clickLimit: number;
}

export type GameConfig =
  | {
      readonly width: number;
      readonly height: number;
      readonly mines: number;
      readonly startMode: "classic";
      readonly autoStart: null;
    }
  | {
      readonly width: number;
      readonly height: number;
      readonly mines: number;
      readonly startMode: "auto";
      readonly autoStart: AutoStartSettings;
    };

export type AutoStartHalt =
  | {
      readonly kind: "targetReached";
      readonly provenSafeCandidates: number;
      readonly analysisComplete: boolean;
    }
  | {
      readonly kind: "clickLimit";
      readonly provenSafeCandidates: number;
      readonly analysisComplete: boolean;
    }
  | { readonly kind: "autoCleared" }
  | { readonly kind: "analysisUnavailable" };

export interface StartReport {
  readonly autoClicks: readonly Coord[];
  readonly openedByAuto: number;
  readonly goalK: number;
  readonly clickLimit: number;
  readonly halt: AutoStartHalt;
  readonly handoffSafeCandidates: number | null;
  readonly analysisComplete: boolean;
}

export type GameStatus =
  | { readonly kind: "awaitingFirstReveal" }
  | { readonly kind: "preparingAutoStart" }
  | { readonly kind: "playing" }
  | { readonly kind: "won" }
  | { readonly kind: "lost"; readonly exploded: readonly CellIndex[] }
  | { readonly kind: "autoCleared" };

export interface InputCounters {
  readonly total: number;
  readonly valid: number;
  readonly wasted: number;
}

export interface HintCounters {
  readonly deduced: number;
  readonly rescue: number;
}

export interface SnapshotTile {
  readonly index: CellIndex;
  readonly adjacent: number;
}

export interface PlayerSnapshot {
  readonly width: number;
  readonly height: number;
  readonly mines: number;
  readonly revealed: readonly SnapshotTile[];
  readonly flags: readonly CellIndex[];
  readonly firstRevealDone: boolean;
}

export interface Game {
  readonly gameId: string;
  readonly revision: number;
  readonly config: GameConfig;
  readonly seed: number;
  readonly truth: BoardTruth | null;
  readonly status: GameStatus;
  readonly revealed: Uint8Array;
  readonly flags: Uint8Array;
  readonly firstReveal: Coord | null;
  readonly requiredFirstReveal: Coord | null;
  readonly startedAt: number | null;
  readonly endedAt: number | null;
  readonly inputs: InputCounters;
  readonly hints: HintCounters;
  readonly autoStart: StartReport | null;
  readonly baseline: PlayerSnapshot | null;
  readonly replayOf: string | null;
  /** When non-null, the game is paused and board input is ignored. */
  readonly pausedAt: number | null;
  /** Total time already spent in completed pause periods. */
  readonly pausedMs: number;
}

export interface CreateGameParams {
  readonly gameId: string;
  readonly seed: number;
  readonly config: GameConfig;
  readonly requiredFirstReveal?: Coord | null;
  readonly replayOf?: string | null;
}

export interface PublicCell {
  readonly index: CellIndex;
  readonly state: "closed" | "flagged" | "open";
  readonly adjacent: number | null;
}

export type MineReviewKind = "correctFlag" | "exploded" | "undiscovered" | "wrongFlag";

export interface MineReviewCell {
  readonly index: CellIndex;
  readonly kind: MineReviewKind;
}

export interface GameView {
  readonly gameId: string;
  readonly revision: number;
  readonly width: number;
  readonly height: number;
  readonly mines: number;
  readonly statusKind: GameStatus["kind"];
  readonly cells: readonly PublicCell[];
  readonly requiredFirstReveal: Coord | null;
  readonly autoStart: StartReport | null;
  readonly replayOf: string | null;
  readonly endedMines: readonly CellIndex[];
  readonly inputs: InputCounters;
  readonly hints: HintCounters;
  readonly startedAt: number | null;
  readonly endedAt: number | null;
  readonly pausedAt: number | null;
  /** Mine review is empty while the game is still running. */
  readonly mineReview: readonly MineReviewCell[];
}

export function createGame(params: CreateGameParams): Game {
  const { config, seed } = params;
  const base = {
    gameId: params.gameId,
    revision: 0,
    config,
    seed,
    firstReveal: null,
    requiredFirstReveal: params.requiredFirstReveal ?? null,
    startedAt: null,
    endedAt: null,
    inputs: { total: 0, valid: 0, wasted: 0 },
    hints: { deduced: 0, rescue: 0 },
    autoStart: null,
    baseline: null,
    replayOf: params.replayOf ?? null,
    pausedAt: null,
    pausedMs: 0,
  } as const;

  if (config.startMode === "classic") {
    return {
      ...base,
      truth: null,
      status: { kind: "awaitingFirstReveal" },
      revealed: new Uint8Array(config.width * config.height),
      flags: new Uint8Array(config.width * config.height),
    };
  }

  const truth = generateBoard(
    { mode: "auto", width: config.width, height: config.height, mines: config.mines },
    seed,
  );
  return {
    ...base,
    truth,
    status: { kind: "preparingAutoStart" },
    revealed: new Uint8Array(truth.grid.count),
    flags: new Uint8Array(truth.grid.count),
  };
}

export function elapsedMs(game: Game, now: number): number {
  if (game.startedAt === null) return 0;
  // A paused clock freezes at pausedAt and excludes every completed pause interval.
  const end = game.endedAt ?? game.pausedAt ?? now;
  return Math.max(0, end - game.startedAt - game.pausedMs);
}

export function isPaused(game: Game): boolean {
  return game.pausedAt !== null;
}

export function pauseGame(game: Game, now: number): Game {
  if (game.status.kind !== "playing" || game.pausedAt !== null) return game;
  return { ...game, pausedAt: now };
}

export function resumeGame(game: Game, now: number): Game {
  if (game.status.kind !== "playing" || game.pausedAt === null) return game;
  return {
    ...game,
    pausedAt: null,
    pausedMs: game.pausedMs + Math.max(0, now - game.pausedAt),
  };
}

export function isFinished(game: Game): boolean {
  return (
    game.status.kind === "won" ||
    game.status.kind === "lost" ||
    game.status.kind === "autoCleared"
  );
}

export function toPlayerSnapshot(game: Game): PlayerSnapshot {
  const truth = game.truth;
  if (truth === null) {
    return {
      width: game.config.width,
      height: game.config.height,
      mines: game.config.mines,
      revealed: [],
      flags: [],
      firstRevealDone: false,
    };
  }
  const revealed: SnapshotTile[] = [];
  for (let index = 0; index < truth.grid.count; index += 1) {
    if (game.revealed[index] === 1) {
      revealed.push({
        index: index as CellIndex,
        adjacent: truth.adjacent[index] ?? 0,
      });
    }
  }
  const flags = flaggedIndexes(game.flags);
  return {
    width: game.config.width,
    height: game.config.height,
    mines: game.config.mines,
    revealed,
    flags,
    firstRevealDone: game.status.kind !== "awaitingFirstReveal",
  };
}

export function toGameView(game: Game): GameView {
  const truth = game.truth;
  const cells: PublicCell[] = [];
  for (let index = 0; index < game.config.width * game.config.height; index += 1) {
    const cell = index as CellIndex;
    if (game.revealed[index] === 1) {
      cells.push({
        index: cell,
        state: "open",
        adjacent: truth === null ? null : (truth.adjacent[index] ?? 0),
      });
    } else if (game.flags[index] === 1) {
      cells.push({ index: cell, state: "flagged", adjacent: null });
    } else {
      cells.push({ index: cell, state: "closed", adjacent: null });
    }
  }
  const ended = isFinished(game);
  return {
    gameId: game.gameId,
    revision: game.revision,
    width: game.config.width,
    height: game.config.height,
    mines: game.config.mines,
    statusKind: game.status.kind,
    cells,
    requiredFirstReveal: game.requiredFirstReveal,
    autoStart: game.autoStart,
    replayOf: game.replayOf,
    endedMines: ended && truth !== null ? mineIndexes(truth) : [],
    inputs: game.inputs,
    hints: game.hints,
    startedAt: game.startedAt,
    endedAt: game.endedAt,
    pausedAt: game.pausedAt,
    mineReview: ended ? mineReviewCells(game) : [],
  };
}

/**
 * Post-game mine review. Correct flags, the mine(s) that caused a loss, and mines left
 * unrevealed are distinct so the result view never treats every mine as the same outcome.
 * Wrong flags on safe cells are included for the same review.
 */
export function mineReviewCells(game: Game): readonly MineReviewCell[] {
  const truth = game.truth;
  if (truth === null || !isFinished(game)) return [];
  const exploded =
    game.status.kind === "lost" ? new Set<number>(game.status.exploded) : new Set<number>();
  const review: MineReviewCell[] = [];
  for (let index = 0; index < truth.grid.count; index += 1) {
    const cell = index as CellIndex;
    if (truth.mines[index] === 1) {
      if (game.flags[index] === 1) {
        review.push({ index: cell, kind: "correctFlag" });
      } else if (exploded.has(index)) {
        review.push({ index: cell, kind: "exploded" });
      } else {
        review.push({ index: cell, kind: "undiscovered" });
      }
    } else if (game.flags[index] === 1) {
      review.push({ index: cell, kind: "wrongFlag" });
    }
  }
  return review;
}

export function revealTile(game: Game, coord: Coord, now: number): Game {
  if (game.pausedAt !== null) return game;
  if (game.status.kind === "awaitingFirstReveal") {
    return firstReveal(game, coord, now);
  }
  if (game.status.kind !== "playing" || game.truth === null) return game;

  const index = toIndex(game.truth.grid, coord);
  const counted = countInput(game, now);
  if (game.flags[index] === 1 || game.revealed[index] === 1) {
    return wasteInput(counted);
  }
  return openWithInput(counted, [index], now);
}

export function toggleFlag(game: Game, coord: Coord, now: number): Game {
  if (game.pausedAt !== null) return game;
  if (game.status.kind !== "playing" || game.truth === null) return game;
  const index = toIndex(game.truth.grid, coord);
  const counted = countInput(game, now);
  if (game.revealed[index] === 1) {
    return wasteInput(counted);
  }
  const flags = game.flags.slice();
  flags[index] = flags[index] === 1 ? 0 : 1;
  return {
    ...counted,
    flags,
    revision: counted.revision + 1,
    inputs: validInput(counted),
  };
}

export function chordTile(game: Game, coord: Coord, now: number): Game {
  if (game.pausedAt !== null) return game;
  if (game.status.kind !== "playing" || game.truth === null) return game;
  const truth = game.truth;
  const index = toIndex(truth.grid, coord);
  if (game.revealed[index] !== 1) {
    return wasteInput(countInput(game, now));
  }
  const adjacent = truth.adjacent[index] ?? 0;
  const neighbors = neighborsOf(truth.grid, index);
  let flagCount = 0;
  const candidates: CellIndex[] = [];
  for (const neighbor of neighbors) {
    if (game.flags[neighbor] === 1) {
      flagCount += 1;
    } else if (game.revealed[neighbor] !== 1) {
      candidates.push(neighbor);
    }
  }
  // Clicking an open number whose flags do not match, or that has nothing left to open, is a
  // misclick rather than a wasted board input. It must not start the timer or change counters.
  if (flagCount !== adjacent || candidates.length === 0) {
    return game;
  }

  const counted = countInput(game, now);
  // Validate the entire chord before opening anything. Loss wins over a simultaneous victory,
  // regardless of candidate iteration order.
  const exploded = candidates.filter((candidate) => isMine(truth, candidate));
  if (exploded.length > 0) {
    return {
      ...counted,
      revision: counted.revision + 1,
      inputs: validInput(counted),
      status: { kind: "lost", exploded },
      endedAt: now,
    };
  }

  const outcome = revealCells(truth, game, candidates);
  const next: Game = {
    ...counted,
    revision: counted.revision + 1,
    inputs: validInput(counted),
    revealed: outcome.revealed,
  };
  return finishIfWon(next, now);
}

export function applyAutoClick(game: Game, coord: Coord): Game {
  if (game.status.kind !== "preparingAutoStart" || game.truth === null) {
    throw new Error("auto click is only valid while preparing the auto start");
  }
  const index = toIndex(game.truth.grid, coord);
  if (game.revealed[index] === 1 || game.flags[index] === 1) {
    throw new Error("auto click must target a closed, unflagged cell");
  }
  if (isMine(game.truth, index)) {
    throw new Error("auto start attempted to open a mine");
  }
  const outcome = revealCells(game.truth, game, [index]);
  if (outcome.opened.length === 0) {
    throw new Error("auto click must reveal at least one cell");
  }
  const revealed = outcome.revealed;
  const next: Game = {
    ...game,
    revision: game.revision + 1,
    revealed,
  };
  if (allSafeRevealed(game.truth, revealed)) {
    return { ...next, status: { kind: "autoCleared" } };
  }
  return next;
}

export function beginAutoPlay(game: Game, report: StartReport): Game {
  if (game.status.kind !== "preparingAutoStart" || game.truth === null) {
    throw new Error("auto handoff requires a prepared auto board");
  }
  const baseline = toPlayerSnapshot(game);
  return {
    ...game,
    status: { kind: "playing" },
    autoStart: report,
    baseline,
  };
}

export function applyHintReveal(
  game: Game,
  coord: Coord,
  now: number,
  kind: "deduced" | "rescue",
): Game {
  if (game.pausedAt !== null) return game;
  if (game.status.kind !== "playing" || game.truth === null) return game;
  const truth = game.truth;
  const index = toIndex(truth.grid, coord);
  if (game.revealed[index] === 1 || game.flags[index] === 1) {
    return game;
  }
  if (isMine(truth, index)) {
    // The orchestrator validates deduced candidates against truth before this call. Reaching
    // here is an internal invariant failure and must not mutate the board or consume a counter.
    return game;
  }
  const outcome = revealCells(truth, game, [index]);
  if (outcome.opened.length === 0) return game;
  const next: Game = {
    ...game,
    revision: game.revision + 1,
    revealed: outcome.revealed,
    hints:
      kind === "deduced"
        ? { ...game.hints, deduced: game.hints.deduced + 1 }
        : { ...game.hints, rescue: game.hints.rescue + 1 },
  };
  return finishIfWon(next, now);
}

export function primaryAction(game: Game, coord: Coord, now: number): Game {
  if (game.status.kind === "playing" && game.truth !== null) {
    const index = toIndex(game.truth.grid, coord);
    if (game.revealed[index] === 1) return chordTile(game, coord, now);
  }
  return revealTile(game, coord, now);
}

export function flaggedIndexes(flags: Uint8Array): readonly CellIndex[] {
  const result: CellIndex[] = [];
  for (let index = 0; index < flags.length; index += 1) {
    if (flags[index] === 1) result.push(index as CellIndex);
  }
  return result;
}

export function mineIndexes(truth: BoardTruth): readonly CellIndex[] {
  const result: CellIndex[] = [];
  for (let index = 0; index < truth.grid.count; index += 1) {
    if (truth.mines[index] === 1) result.push(index as CellIndex);
  }
  return result;
}

function firstReveal(game: Game, coord: Coord, now: number): Game {
  if (game.config.startMode !== "classic" || game.truth !== null) {
    throw new Error("classic first reveal requires an ungenerated board");
  }
  if (game.requiredFirstReveal !== null && !sameCoord(game.requiredFirstReveal, coord)) {
    return game;
  }
  const truth = generateBoard(
    {
      mode: "classic",
      width: game.config.width,
      height: game.config.height,
      mines: game.config.mines,
      firstReveal: coord,
    },
    game.seed,
  );
  const index = toIndex(truth.grid, coord);
  const counted: Game = {
    ...game,
    truth,
    status: { kind: "playing" },
    firstReveal: coord,
    startedAt: now,
    inputs: {
      total: game.inputs.total + 1,
      valid: game.inputs.valid,
      wasted: game.inputs.wasted,
    },
  };
  return openWithInput(counted, [index], now);
}

function openWithInput(game: Game, starts: readonly CellIndex[], now: number): Game {
  const truth = game.truth;
  if (truth === null) return game;
  const outcome = revealCells(truth, game, starts);
  if (outcome.exploded.length > 0) {
    return {
      ...game,
      revision: game.revision + 1,
      inputs: validInput(game),
      status: { kind: "lost", exploded: outcome.exploded },
      endedAt: now,
    };
  }
  if (outcome.opened.length === 0) {
    return game;
  }
  const next: Game = {
    ...game,
    revision: game.revision + 1,
    inputs: validInput(game),
    revealed: outcome.revealed,
  };
  const withBaseline: Game =
    next.baseline === null && next.autoStart === null
      ? { ...next, baseline: toPlayerSnapshot(next) }
      : next;
  return finishIfWon(withBaseline, now);
}

function finishIfWon(game: Game, now: number): Game {
  if (game.truth === null) return game;
  if (!allSafeRevealed(game.truth, game.revealed)) return game;
  return { ...game, status: { kind: "won" }, endedAt: now };
}

function countInput(game: Game, now: number): Game {
  return {
    ...game,
    startedAt: game.startedAt ?? now,
    inputs: {
      total: game.inputs.total + 1,
      valid: game.inputs.valid,
      wasted: game.inputs.wasted,
    },
  };
}

function wasteInput(game: Game): Game {
  return {
    ...game,
    inputs: { ...game.inputs, wasted: game.inputs.wasted + 1 },
  };
}

function validInput(game: Game): InputCounters {
  return { ...game.inputs, valid: game.inputs.valid + 1 };
}

function sameCoord(a: Coord, b: Coord): boolean {
  return a.row === b.row && a.col === b.col;
}

export function openedCount(game: Game): number {
  return countRevealed(game.revealed);
}

export function gridOf(game: Game): Grid | null {
  return game.truth === null ? null : game.truth.grid;
}

export function coordAt(game: Game, index: CellIndex): Coord {
  const grid = gridOf(game);
  if (grid === null) throw new Error("board is not generated");
  return toCoord(grid, index);
}
