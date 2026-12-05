import { describe, expect, it } from "vitest";
import { eligibleCandidates, findActionableClue } from "../src/assist/candidates.js";
import { decideHint } from "../src/assist/hint.js";
import { chooseAutoSafeCell, runAutoStart } from "../src/assist/autostart.js";
import { boardFromMines, playingGame } from "./helpers.js";
import {
  createGame,
  revealTile,
  toPlayerSnapshot,
  type Game,
  type GameConfig,
  type PlayerSnapshot,
} from "../src/domain/game.js";
import { cellIndex } from "../src/domain/grid.js";
import { initialRngState, nextBelow } from "../src/domain/rng.js";
import { countRevealed } from "../src/domain/open.js";
import {
  BUDGET_VERSION,
  DEFAULT_SOLVER_BUDGET,
  SOLVER_VERSION,
  type SolveOutcome,
  type SolveResult,
} from "../src/solver/types.js";

function solveResult(
  outcome: SolveOutcome,
  safe: readonly number[] = [],
  mines: readonly number[] = [],
): SolveResult {
  return {
    outcome,
    safe,
    mines,
    diagnostics: {
      solverVersion: SOLVER_VERSION,
      budgetVersion: BUDGET_VERSION,
      dfsNodes: 0,
      dpIterations: 0,
      maxDfsNodes: DEFAULT_SOLVER_BUDGET.maxDfsNodes,
      maxDpIterations: DEFAULT_SOLVER_BUDGET.maxDpIterations,
    },
  };
}

function autoPreparingGame(truthSeed: number, width = 5, height = 5): Game {
  const config: GameConfig = {
    width,
    height,
    mines: 1,
    startMode: "auto",
    autoStart: { targetSafeCount: 2, clickLimit: 5 },
  };
  return createGame({ gameId: `auto-${truthSeed}`, seed: truthSeed, config });
}

describe("eligible hint candidates", () => {
  it("uses open and flagged neighbors, excludes flagged cells, and keeps row-major order", () => {
    const truth = boardFromMines(3, 3, [8]);
    const game: Game = {
      ...autoPreparingGame(1, 3, 3),
      truth,
      status: { kind: "playing" },
      revealed: Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 0, 0]),
      flags: Uint8Array.from([0, 1, 0, 0, 0, 0, 0, 0, 0]),
    };
    expect(eligibleCandidates(toPlayerSnapshot(game))).toEqual([2, 3, 4, 5]);
  });

  it("is empty before the classic first reveal", () => {
    const game = createGame({
      gameId: "classic",
      seed: 1,
      config: { width: 3, height: 3, mines: 1, startMode: "classic", autoStart: null },
    });
    expect(eligibleCandidates(toPlayerSnapshot(game))).toEqual([]);
  });
});

describe("enhanced hint stopping clue", () => {
  // One-row strips: [1][?][1][?] makes tile 1 an obvious mine and then tile 3 safe.
  function strip(
    width: number,
    clues: readonly (readonly [number, number])[],
    flags: readonly number[] = [],
  ): PlayerSnapshot {
    return {
      width,
      height: 1,
      mines: 1,
      revealed: clues.map(([index, adjacent]) => ({ index: cellIndex(index), adjacent })),
      flags: flags.map(cellIndex),
      firstRevealDone: true,
    };
  }

  it("stops when public numbers prove a new mine that then frees a safe tile", () => {
    expect(findActionableClue(strip(4, [[0, 1], [2, 1]]))).toEqual({
      mine: 1,
      mineClue: 0,
      safeClue: 2,
      safe: 3,
    });
  });

  it("does not stop on a flag-count match that the numbers alone do not support", () => {
    expect(findActionableClue(strip(4, [[2, 1]], [1]))).toBeNull();
    expect(findActionableClue(strip(4, [[2, 1]], [3]))).toBeNull();
  });

  it("requires the proven mine to be new rather than already flagged", () => {
    expect(findActionableClue(strip(4, [[0, 1], [2, 1]], [1]))).toBeNull();
  });

  it("requires an unflagged closed tile left to open", () => {
    expect(findActionableClue(strip(3, [[0, 1], [2, 1]]))).toBeNull();
    expect(findActionableClue(strip(4, [[0, 1], [2, 1]], [3]))).toBeNull();
  });

  it("only points at true mines and true safe tiles, whatever the flags", () => {
    let found = 0;
    for (let seed = 0; seed < 40; seed += 1) {
      const truth = boardFromMines(
        9,
        9,
        Array.from({ length: 81 }, (_, index) => index).filter(
          (index) => (index * 37 + seed * 11) % 8 === 0,
        ),
      );
      let rng = initialRngState(seed);
      const wrongFlags: number[] = [];
      for (let index = 0; index < truth.grid.count && wrongFlags.length < 3; index += 1) {
        if (truth.mines[index] === 0 && (index + seed) % 13 === 0) wrongFlags.push(index);
      }
      let game = playingGame(truth, [], wrongFlags);
      for (let step = 0; step < 30 && game.status.kind === "playing"; step += 1) {
        const closedSafe: number[] = [];
        for (let index = 0; index < truth.grid.count; index += 1) {
          if (truth.mines[index] === 0 && game.revealed[index] === 0 && game.flags[index] === 0) {
            closedSafe.push(index);
          }
        }
        if (closedSafe.length === 0) break;
        const draw = nextBelow(rng, closedSafe.length);
        rng = draw.state;
        const target = closedSafe[draw.value] ?? 0;
        game = revealTile(game, { row: Math.floor(target / 9), col: target % 9 }, 0);
        const actionable = findActionableClue(toPlayerSnapshot(game));
        if (actionable === null) continue;
        found += 1;
        expect(truth.mines[actionable.mine]).toBe(1);
        expect(truth.mines[actionable.safe]).toBe(0);
        expect(game.flags[actionable.mine]).toBe(0);
        expect(game.revealed[actionable.safe]).toBe(0);
      }
    }
    expect(found).toBeGreaterThan(0);
  });
});

describe("hint decision policy", () => {
  const safeTruth = () => (index: number): boolean => index !== 2;

  it("prefers a proven safe candidate and never queries truth on the deduction path", () => {
    const decision = decideHint({
      eligible: [0, 1, 2],
      solve: solveResult("complete", [1, 2], [0]),
      rngState: initialRngState(7),
      isActuallySafe: () => {
        throw new Error("truth must not be read for a deduced hint");
      },
    });
    expect(decision.kind).toBe("deduced");
    if (decision.kind !== "deduced") return;
    expect([1, 2]).toContain(decision.index);
    const expected = nextBelow(initialRngState(7), 2);
    expect(decision.index).toBe([1, 2][expected.value]);
    expect(decision.rngState).toBe(expected.state);
  });

  it("uses proven candidates from an incomplete search without rescuing", () => {
    const decision = decideHint({
      eligible: [0, 1, 2],
      solve: solveResult("incomplete", [2]),
      rngState: initialRngState(3),
      isActuallySafe: () => {
        throw new Error("truth must not be read while a proof exists");
      },
    });
    expect(decision).toMatchObject({ kind: "deduced", index: 2 });
  });

  it("rescues only after a complete solve with no eligible proof", () => {
    const decision = decideHint({
      eligible: [0, 1, 2],
      solve: solveResult("complete"),
      rngState: initialRngState(11),
      isActuallySafe: safeTruth(),
    });
    expect(decision.kind).toBe("rescue");
    if (decision.kind !== "rescue") return;
    expect([0, 1]).toContain(decision.index);
    expect(decision.index).not.toBe(2);
  });

  it("never rescues after an incomplete solve and does not consume the RNG", () => {
    const state = initialRngState(99);
    const decision = decideHint({
      eligible: [0, 1, 2],
      solve: solveResult("incomplete"),
      rngState: state,
      isActuallySafe: () => {
        throw new Error("incomplete searches must not read truth");
      },
    });
    expect(decision).toEqual({ kind: "unavailable", reason: "incomplete", rngState: state });
  });

  it("reports no safe eligible tile after a complete solve without consuming the RNG", () => {
    const state = initialRngState(5);
    const decision = decideHint({
      eligible: [0, 1, 2],
      solve: solveResult("complete"),
      rngState: state,
      isActuallySafe: () => false,
    });
    expect(decision).toEqual({ kind: "unavailable", reason: "noSafeEligibleTile", rngState: state });
  });

  it("handles empty candidate areas and inconsistent constraints without truth access", () => {
    const state = initialRngState(1);
    expect(
      decideHint({
        eligible: [],
        solve: solveResult("complete", [0]),
        rngState: state,
        isActuallySafe: () => {
          throw new Error("no truth for empty candidate areas");
        },
      }),
    ).toEqual({ kind: "unavailable", reason: "noEligibleTile", rngState: state });
    expect(
      decideHint({
        eligible: [0],
        solve: solveResult("inconsistent"),
        rngState: state,
        isActuallySafe: () => {
          throw new Error("no truth for inconsistent constraints");
        },
      }),
    ).toEqual({ kind: "inconsistent", rngState: state });
  });

  it("uses a distant proven tile before reading truth, even after an incomplete search", () => {
    for (const outcome of ["complete", "incomplete"] as const) {
      const decision = decideHint({
        eligible: [0, 1],
        fallback: [5, 6],
        solve: solveResult(outcome, [6]),
        rngState: initialRngState(4),
        isActuallySafe: () => {
          throw new Error("truth must not be read while a distant proof exists");
        },
      });
      expect(decision).toMatchObject({ kind: "deduced", index: 6 });
    }
  });

  it("rescues from distant tiles only when no nearby tile is truly safe", () => {
    const nearbySafe = decideHint({
      eligible: [0, 1],
      fallback: [5],
      solve: solveResult("complete"),
      rngState: initialRngState(2),
      isActuallySafe: (index) => index !== 0,
    });
    expect(nearbySafe).toMatchObject({ kind: "rescue", index: 1 });

    const onlyDistant = decideHint({
      eligible: [0, 1],
      fallback: [5],
      solve: solveResult("complete"),
      rngState: initialRngState(2),
      isActuallySafe: (index) => index === 5,
    });
    expect(onlyDistant).toMatchObject({ kind: "rescue", index: 5 });

    const emptyArea = decideHint({
      eligible: [],
      fallback: [5],
      solve: solveResult("complete"),
      rngState: initialRngState(2),
      isActuallySafe: () => true,
    });
    expect(emptyArea).toMatchObject({ kind: "rescue", index: 5 });
  });

  it("does not rescue distant tiles after an incomplete search", () => {
    const state = initialRngState(8);
    const decision = decideHint({
      eligible: [0],
      fallback: [5],
      solve: solveResult("incomplete"),
      rngState: state,
      isActuallySafe: () => {
        throw new Error("incomplete searches must not read truth");
      },
    });
    expect(decision).toEqual({ kind: "unavailable", reason: "incomplete", rngState: state });
  });

  it("selects uniformly across an uneven safe rescue set", () => {
    const counts = [0, 0, 0];
    for (let seed = 0; seed < 1000; seed += 1) {
      const decision = decideHint({
        eligible: [0, 1, 2],
        solve: solveResult("complete"),
        rngState: initialRngState(seed),
        isActuallySafe: () => true,
      });
      expect(decision.kind).toBe("rescue");
      if (decision.kind !== "rescue") continue;
      counts[decision.index] = (counts[decision.index] ?? 0) + 1;
    }
    for (const count of counts) {
      expect(count).toBeGreaterThan(250);
      expect(count).toBeLessThan(420);
    }
  });
});

describe("automatic start", () => {
  function autoGame(targetSafeCount: number, clickLimit: number): Game {
    const config: GameConfig = {
      width: 9,
      height: 9,
      mines: 10,
      startMode: "auto",
      autoStart: { targetSafeCount, clickLimit },
    };
    return createGame({ gameId: "auto-target", seed: 1, config });
  }

  it("never opens a mine, never replaces the board, and stops when all safe cells open", async () => {
    for (let seed = 0; seed < 12; seed += 1) {
      const game = autoPreparingGame(seed, 6, 6);
      const truth = game.truth;
      expect(truth).not.toBeNull();
      if (truth === null) return;
      const result = await runAutoStart(game, {
        solve: () => Promise.resolve(solveResult("complete")),
      });
      expect(result.error).toBeNull();
      expect(result.report?.halt.kind).toBe("autoCleared");
      expect(result.game.status.kind).toBe("autoCleared");
      expect(result.game.truth).toBe(truth);
      expect(result.game.startedAt).toBeNull();
      for (let index = 0; index < truth.grid.count; index += 1) {
        if (result.game.revealed[index] !== 1) continue;
        expect(truth.mines[index]).toBe(0);
      }
      expect(countRevealed(result.game.revealed)).toBe(truth.grid.count - truth.mineCount);
    }
  });

  it("gives target evidence priority over the click limit", async () => {
    const game = autoGame(1, 1);
    const result = await runAutoStart(game, {
      solve: (snapshot) => {
        const truth = game.truth;
        if (truth === null) throw new Error("missing truth in test setup");
        const safe = eligibleCandidates(snapshot).filter((index) => truth.mines[index] === 0);
        return Promise.resolve(solveResult("complete", safe.slice(0, 1)));
      },
    });
    expect(result.report?.halt).toMatchObject({
      kind: "targetReached",
      provenSafeCandidates: 1,
      analysisComplete: true,
    });
    expect(result.game.status.kind).toBe("playing");
    expect(result.game.autoStart?.halt.kind).toBe("targetReached");
    expect(result.game.autoStart?.autoClicks).toHaveLength(1);
    expect(result.game.startedAt).toBeNull();
    expect(result.game.truth).toBe(game.truth);
  });

  it("counts partial-search proofs toward the target but marks analysis incomplete", async () => {
    const game = autoGame(1, 1);
    const result = await runAutoStart(game, {
      solve: (snapshot) => {
        const truth = game.truth;
        if (truth === null) throw new Error("missing truth in test setup");
        const safe = eligibleCandidates(snapshot).filter((index) => truth.mines[index] === 0);
        return Promise.resolve(solveResult("incomplete", safe.slice(0, 1)));
      },
    });
    expect(result.report?.halt).toMatchObject({
      kind: "targetReached",
      analysisComplete: false,
    });
    expect(result.game.status.kind).toBe("playing");
  });

  it("stops at the click limit without rerolling when the target is unconfirmed", async () => {
    const game = autoGame(20, 2);
    const result = await runAutoStart(game, {
      solve: () => Promise.resolve(solveResult("complete")),
    });
    expect(result.report?.halt).toMatchObject({
      kind: "clickLimit",
      provenSafeCandidates: 0,
      analysisComplete: true,
    });
    expect(result.game.autoStart?.autoClicks).toHaveLength(2);
    expect(result.game.status.kind).toBe("playing");
    expect(result.game.truth).toBe(game.truth);
    expect(result.game.startedAt).toBeNull();
  });

  it("does not hand off when the solver reports inconsistent constraints", async () => {
    const game = autoGame(20, 2);
    const result = await runAutoStart(game, {
      solve: () => Promise.resolve(solveResult("inconsistent")),
    });
    expect(result.error).toMatch(/일관/);
    expect(result.report).toBeNull();
    expect(result.game.status.kind).toBe("preparingAutoStart");
    expect(result.game.autoStart).toBeNull();
    expect(result.game.truth).toBe(game.truth);
  });

  it("hands off with analysisUnavailable when the Worker fails after a safe click", async () => {
    const game = autoGame(20, 2);
    const result = await runAutoStart(game, {
      solve: () => Promise.reject(new Error("worker unavailable")),
    });
    expect(result.error).toMatch(/자동 시작 분석/);
    expect(result.report).toMatchObject({
      halt: { kind: "analysisUnavailable" },
      handoffSafeCandidates: null,
      analysisComplete: false,
    });
    expect(result.report?.autoClicks).toHaveLength(1);
    expect(result.game.status.kind).toBe("playing");
    expect(result.game.startedAt).toBeNull();
    expect(result.game.autoStart).toBe(result.report);
  });

  it("applies no click when cancelled before the first auto click", async () => {
    const game = autoGame(20, 2);
    const result = await runAutoStart(game, {
      solve: () => Promise.resolve(solveResult("complete")),
      isCancelled: () => true,
    });
    expect(result.game).toBe(game);
    expect(result.report).toBeNull();
    expect(result.error).toBeNull();
    expect(countRevealed(result.game.revealed)).toBe(0);
  });

  it("does not hand off after cancellation while a solve is pending", async () => {
    const game = autoGame(20, 2);
    let cancelled = false;
    const result = await runAutoStart(game, {
      solve: () => {
        cancelled = true;
        return Promise.resolve(solveResult("complete"));
      },
      isCancelled: () => cancelled,
    });
    expect(cancelled).toBe(true);
    expect(result.game.status.kind).toBe("preparingAutoStart");
    expect(result.game.autoStart).toBeNull();
    expect(result.report).toBeNull();
    expect(result.game.revision).toBe(1);
  });

  it("reproduces the same auto click sequence from the same seed and board", async () => {
    const runOnce = async (): Promise<readonly string[]> => {
      const game = autoGame(20, 5);
      const result = await runAutoStart(game, {
        solve: () => Promise.resolve(solveResult("complete")),
      });
      return (result.report?.autoClicks ?? []).map((click) => `${click.row},${click.col}`);
    };
    expect(await runOnce()).toEqual(await runOnce());
  });

  it("samples safe auto clicks from all closed cells rather than only around the last reveal", () => {
    const truth = boardFromMines(7, 7, [48]);
    const revealed = new Uint8Array(truth.grid.count);
    revealed[0] = 1;
    const flags = new Uint8Array(truth.grid.count);
    flags[1] = 1;
    const near = new Set([0, 1, 7, 8]);
    let disconnectedPicks = 0;
    for (let seed = 0; seed < 40; seed += 1) {
      const pick = chooseAutoSafeCell(truth, revealed, flags, initialRngState(seed));
      expect(pick).not.toBeNull();
      if (pick === null) continue;
      expect(truth.mines[pick.index]).toBe(0);
      expect(pick.index).not.toBe(1);
      expect(pick.index).not.toBe(0);
      if (!near.has(pick.index)) disconnectedPicks += 1;
    }
    expect(disconnectedPicks).toBeGreaterThan(0);
  });
});
