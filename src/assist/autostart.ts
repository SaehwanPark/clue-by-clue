import type { BoardTruth } from "../domain/board.js";
import {
  applyAutoClick,
  beginAutoPlay,
  type Game,
  type PlayerSnapshot,
  type StartReport,
  toPlayerSnapshot,
} from "../domain/game.js";
import { type CellIndex, type Coord, toCoord } from "../domain/grid.js";
import { countRevealed } from "../domain/open.js";
import { deriveStreamSeed, initialRngState, nextBelow, type RngState } from "../domain/rng.js";
import type { SolveResult } from "../solver/types.js";
import { eligibleCandidates } from "./candidates.js";

export interface AutoStartDeps {
  /**
   * The callback receives only a public snapshot and request identity. It deliberately cannot
   * access board truth through the Game object.
   */
  readonly solve: (
    snapshot: PlayerSnapshot,
    identity: AutoStartIdentity,
  ) => Promise<SolveResult>;
  readonly now: () => number;
  readonly isCancelled?: () => boolean;
  readonly onProgress?: (game: Game) => void;
}

export interface AutoStartIdentity {
  readonly gameId: string;
  readonly revision: number;
}

export interface AutoStartResult {
  readonly game: Game;
  readonly report: StartReport | null;
  readonly error: string | null;
}

/**
 * Applies automatic reveals on an already fixed board. The solver only receives public
 * snapshots; truth is read here solely to choose a uniformly safe auto click and to apply the
 * normal reveal engine.
 */
export async function runAutoStart(game: Game, deps: AutoStartDeps): Promise<AutoStartResult> {
  if (game.status.kind !== "preparingAutoStart" || game.truth === null) {
    return { game, report: game.autoStart, error: null };
  }
  if (game.config.startMode !== "auto") {
    return { game, report: null, error: "자동 시작 설정이 없는 게임입니다." };
  }
  const settings = game.config.autoStart;
  let current = game;
  const clicks: Coord[] = [];
  let rngState: RngState = initialRngState(deriveStreamSeed(current.seed, "auto"));

  for (;;) {
    if (deps.isCancelled?.() === true) return { game: current, report: null, error: null };
    if (current.status.kind !== "preparingAutoStart" || current.truth === null) {
      return { game: current, report: current.autoStart, error: null };
    }
    const picked = chooseAutoSafeCell(current.truth, current.revealed, current.flags, rngState);
    if (picked === null) {
      return { game: current, report: null, error: "자동 클릭 후보 안전 칸을 찾지 못했습니다." };
    }
    rngState = picked.rngState;
    const coord = toCoord(current.truth.grid, picked.index);
    current = applyAutoClick(current, coord);
    clicks.push(coord);
    deps.onProgress?.(current);

    if (current.status.kind === "autoCleared") {
      const report: StartReport = {
        autoClicks: clicks,
        openedByAuto: countRevealed(current.revealed),
        goalK: settings.targetSafeCount,
        clickLimit: settings.clickLimit,
        halt: { kind: "autoCleared" },
        handoffSafeCandidates: null,
        analysisComplete: false,
      };
      return { game: { ...current, autoStart: report }, report, error: null };
    }

    const snapshot = toPlayerSnapshot(current);
    const eligible = eligibleCandidates(snapshot);
    let solve: SolveResult;
    try {
      solve = await deps.solve(snapshot, {
        gameId: current.gameId,
        revision: current.revision,
      });
    } catch {
      if (deps.isCancelled?.() === true) return { game: current, report: null, error: null };
      return handoffUnavailable(current, clicks, settings, "자동 시작 분석을 완료하지 못했습니다.", deps.now());
    }
    if (deps.isCancelled?.() === true) return { game: current, report: null, error: null };
    if (solve.outcome === "inconsistent") {
      return {
        game: current,
        report: null,
        error: "자동 시작 분석 결과가 일관되지 않습니다. 새 게임을 시작해 주세요.",
      };
    }

    const eligibleSet = new Set(eligible);
    const proven = [...new Set(solve.safe)].filter((index) => eligibleSet.has(index));
    const analysisComplete = solve.outcome === "complete";

    if (proven.length >= settings.targetSafeCount) {
      const report: StartReport = {
        autoClicks: clicks,
        openedByAuto: countRevealed(current.revealed),
        goalK: settings.targetSafeCount,
        clickLimit: settings.clickLimit,
        halt: {
          kind: "targetReached",
          provenSafeCandidates: proven.length,
          analysisComplete,
        },
        handoffSafeCandidates: proven.length,
        analysisComplete,
      };
      return { game: beginAutoPlay(current, report, deps.now()), report, error: null };
    }

    if (clicks.length >= settings.clickLimit) {
      const report: StartReport = {
        autoClicks: clicks,
        openedByAuto: countRevealed(current.revealed),
        goalK: settings.targetSafeCount,
        clickLimit: settings.clickLimit,
        halt: {
          kind: "clickLimit",
          provenSafeCandidates: proven.length,
          analysisComplete,
        },
        handoffSafeCandidates: proven.length,
        analysisComplete,
      };
      return { game: beginAutoPlay(current, report, deps.now()), report, error: null };
    }
  }
}

export interface AutoSafePick {
  readonly index: CellIndex;
  readonly rngState: RngState;
}

/**
 * Selects uniformly among all currently closed safe cells, not only cells near the last reveal.
 */
export function chooseAutoSafeCell(
  truth: BoardTruth,
  revealed: Uint8Array,
  flags: Uint8Array,
  rngState: RngState,
): AutoSafePick | null {
  const candidates: CellIndex[] = [];
  for (let index = 0; index < truth.grid.count; index += 1) {
    if (truth.mines[index] === 1) continue;
    if (revealed[index] === 1 || flags[index] === 1) continue;
    candidates.push(index as CellIndex);
  }
  if (candidates.length === 0) return null;
  const draw = nextBelow(rngState, candidates.length);
  const index = candidates[draw.value];
  if (index === undefined) throw new Error("auto click pick exceeded its candidate list");
  return { index, rngState: draw.state };
}

function handoffUnavailable(
  game: Game,
  clicks: readonly Coord[],
  settings: { readonly targetSafeCount: number; readonly clickLimit: number },
  error: string,
  now: number,
): AutoStartResult {
  const report: StartReport = {
    autoClicks: clicks,
    openedByAuto: countRevealed(game.revealed),
    goalK: settings.targetSafeCount,
    clickLimit: settings.clickLimit,
    halt: { kind: "analysisUnavailable" },
    handoffSafeCandidates: null,
    analysisComplete: false,
  };
  return { game: beginAutoPlay(game, report, now), report, error };
}
