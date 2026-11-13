import { describe, expect, it } from "vitest";
import { eligibleCandidates } from "../src/assist/candidates.js";
import { generateBoard } from "../src/domain/board.js";
import { cellIndex } from "../src/domain/grid.js";
import { revealCells } from "../src/domain/open.js";
import { deriveStreamSeed, sampleWithoutReplacement } from "../src/domain/rng.js";
import type { PlayerSnapshot } from "../src/domain/game.js";
import { solve } from "../src/solver/solver.js";
import { solverInputFromSnapshot } from "../src/solver/snapshot.js";
import type { SolverInput } from "../src/solver/types.js";

const CORPUS = [
  { name: "expert 30x16 / 99", width: 30, height: 16, mines: 99 },
  { name: "custom 40x30 / 240", width: 40, height: 30, mines: 240 },
  { name: "custom 40x30 / 360", width: 40, height: 30, mines: 360 },
] as const;
const ACTION_CHECKPOINTS = [1, 3, 10, 25] as const;
const BOARD_SEEDS = 12;

interface Sample {
  readonly input: SolverInput;
  readonly eligible: readonly number[];
}

interface BenchmarkRow {
  readonly board: string;
  readonly samples: number;
  readonly complete: number;
  readonly incomplete: number;
  readonly incompleteWithoutEligibleProof: number;
  readonly maxDfsNodes: number;
  readonly maxDpIterations: number;
  readonly medianDfsNodes: number;
  readonly medianDpIterations: number;
}

describe("exact solver representative-board benchmark", () => {
  it("reports deterministic completion and work-budget use", () => {
    const rows: BenchmarkRow[] = [];
    for (const boardCase of CORPUS) {
      const samples = collectSamples(boardCase);
      let complete = 0;
      let incomplete = 0;
      let incompleteWithoutEligibleProof = 0;
      const dfsNodes: number[] = [];
      const dpIterations: number[] = [];

      for (const sample of samples) {
        expect(sample.eligible.length).toBeGreaterThan(0);
        const result = solve(sample.input);
        expect(result.outcome).not.toBe("inconsistent");
        if (result.outcome === "complete") complete += 1;
        else {
          incomplete += 1;
          if (!sample.eligible.some((index) => result.safe.includes(index))) {
            incompleteWithoutEligibleProof += 1;
          }
        }
        dfsNodes.push(result.diagnostics.dfsNodes);
        dpIterations.push(result.diagnostics.dpIterations);
      }

      rows.push({
        board: boardCase.name,
        samples: samples.length,
        complete,
        incomplete,
        incompleteWithoutEligibleProof,
        maxDfsNodes: Math.max(...dfsNodes),
        maxDpIterations: Math.max(...dpIterations),
        medianDfsNodes: median(dfsNodes),
        medianDpIterations: median(dpIterations),
      });
    }

    expect(rows).toHaveLength(CORPUS.length);
    expect(rows.every((row) => row.samples === BOARD_SEEDS * ACTION_CHECKPOINTS.length)).toBe(true);
    console.info("SOLVER_BENCHMARK " + JSON.stringify(rows));
  });
});

function collectSamples(
  boardCase: (typeof CORPUS)[number],
): Sample[] {
  const samples: Sample[] = [];
  const firstIndex = Math.floor(boardCase.height / 2) * boardCase.width + Math.floor(boardCase.width / 2);

  for (let seed = 1; seed <= BOARD_SEEDS; seed += 1) {
    const boardSeed = seed + CORPUS.indexOf(boardCase) * 10_000;
    const truth = generateBoard(
      {
        mode: "classic",
        width: boardCase.width,
        height: boardCase.height,
        mines: boardCase.mines,
        firstReveal: {
          row: Math.floor(firstIndex / boardCase.width),
          col: firstIndex % boardCase.width,
        },
      },
      boardSeed,
    );
    const safeCells = Array.from({ length: truth.grid.count }, (_, index) => index).filter(
      (index) => truth.mines[index] !== 1,
    );
    const safeOrder = sampleWithoutReplacement(
      safeCells,
      safeCells.length,
      deriveStreamSeed(boardSeed, "benchmark-clicks"),
    ).values;
    const revealed = new Uint8Array(truth.grid.count);
    let actionCount = 1;
    let nextSafe = 0;

    revealed.set(
      revealCells(truth, { revealed, flags: new Uint8Array(truth.grid.count) }, [cellIndex(firstIndex)])
        .revealed,
    );
    captureIfDue();

    for (const targetActionCount of ACTION_CHECKPOINTS.slice(1)) {
      while (actionCount < targetActionCount) {
        let target: number | undefined;
        while (nextSafe < safeOrder.length && target === undefined) {
          const candidate = safeOrder[nextSafe];
          nextSafe += 1;
          if (candidate !== undefined && revealed[candidate] !== 1) target = candidate;
        }
        if (target === undefined) break;
        revealed.set(
          revealCells(
            truth,
            { revealed, flags: new Uint8Array(truth.grid.count) },
            [cellIndex(target)],
          ).revealed,
        );
        actionCount += 1;
      }
      captureIfDue();
    }

    function captureIfDue(): void {
      const snapshot: PlayerSnapshot = {
        width: boardCase.width,
        height: boardCase.height,
        mines: boardCase.mines,
        revealed: Array.from(revealed, (isOpen, index) =>
          isOpen === 1 ? { index: cellIndex(index), adjacent: truth.adjacent[index] ?? 0 } : null,
        ).filter((tile) => tile !== null),
        flags: [],
        firstRevealDone: true,
      };
      samples.push({
        input: solverInputFromSnapshot(snapshot),
        eligible: eligibleCandidates(snapshot),
      });
    }
  }
  return samples;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const lower = sorted[middle - 1];
  const upper = sorted[middle];
  if (upper === undefined) return 0;
  return sorted.length % 2 === 0 && lower !== undefined
    ? Math.floor((lower + upper) / 2)
    : upper;
}
