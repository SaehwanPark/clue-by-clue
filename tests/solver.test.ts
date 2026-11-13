import { describe, expect, it } from "vitest";
import { cellIndex, createGrid, neighborsOf } from "../src/domain/grid.js";
import type { PlayerSnapshot } from "../src/domain/game.js";
import { extractProblem } from "../src/solver/extract.js";
import { solve, solveProblem } from "../src/solver/solver.js";
import { solverInputFromSnapshot } from "../src/solver/snapshot.js";
import {
  SolverInputError,
  type ConstraintProblem,
  type SolverInput,
} from "../src/solver/types.js";

describe("constraint extraction and propagation", () => {
  it("marks a zero constraint safe and a full constraint mine", () => {
    const zero = solveProblem({
      cellCount: 2,
      totalMines: 1,
      closed: [0, 1],
      constraints: [{ vars: [0], sum: 0 }],
    });
    expect(zero.outcome).toBe("complete");
    expect(zero.safe).toEqual([0]);
    expect(zero.mines).toEqual([1]);

    const full = solveProblem({
      cellCount: 2,
      totalMines: 1,
      closed: [0, 1],
      constraints: [{ vars: [0], sum: 1 }],
    });
    expect(full.mines).toEqual([0]);
    expect(full.safe).toEqual([1]);
  });

  it("uses only the total mine count when no local constraint exists", () => {
    const allSafe = solveProblem({
      cellCount: 3,
      totalMines: 0,
      closed: [0, 1, 2],
      constraints: [],
    });
    expect(allSafe.safe).toEqual([0, 1, 2]);
    expect(allSafe.mines).toEqual([]);

    const middle = solveProblem({
      cellCount: 3,
      totalMines: 1,
      closed: [0, 1, 2],
      constraints: [],
    });
    expect(middle.outcome).toBe("complete");
    expect(middle.safe).toEqual([]);
    expect(middle.mines).toEqual([]);
  });

  it("propagates a global count through a non-local component", () => {
    const result = solveProblem({
      cellCount: 4,
      totalMines: 1,
      closed: [0, 1, 2, 3],
      constraints: [{ vars: [0, 1], sum: 1 }],
    });
    expect(result.safe).toEqual([2, 3]);
    expect(result.mines).toEqual([]);
  });

  it("treats duplicate normalized constraints as one and detects a conflicting duplicate", () => {
    const ok = solveProblem({
      cellCount: 2,
      totalMines: 1,
      closed: [0, 1],
      constraints: [
        { vars: [0, 1], sum: 1 },
        { vars: [1, 0], sum: 1 },
      ],
    });
    expect(ok.outcome).toBe("complete");

    const conflict = solveProblem({
      cellCount: 2,
      totalMines: 1,
      closed: [0, 1],
      constraints: [
        { vars: [0, 1], sum: 1 },
        { vars: [0, 1], sum: 0 },
      ],
    });
    expect(conflict.outcome).toBe("inconsistent");
  });

  it("rejects malformed solver input instead of coercing it", () => {
    expect(() =>
      solve({
        width: 2,
        height: 2,
        totalMines: 1,
        revealedNumbers: [{ index: 9, adjacent: 0 }],
      }),
    ).toThrow(SolverInputError);
    expect(() =>
      solve({
        width: 2,
        height: 2,
        totalMines: 1,
        revealedNumbers: [],
      }),
    ).not.toThrow();
  });
});

describe("global join (spec 4.3)", () => {
  it("forces b as a mine and a, c, and the outside cell safe", () => {
    const problem: ConstraintProblem = {
      cellCount: 6,
      totalMines: 2,
      closed: [0, 1, 2, 3, 4, 5],
      constraints: [
        { vars: [0, 1], sum: 1 },
        { vars: [1, 2], sum: 1 },
        { vars: [3, 4], sum: 1 },
      ],
    };
    const result = solveProblem(problem);
    expect(result.outcome).toBe("complete");
    expect(result.safe).toEqual([0, 2, 5]);
    expect(result.mines).toEqual([1]);
  });

  it("does not force a local component when the global total permits two configurations", () => {
    const problem: ConstraintProblem = {
      cellCount: 4,
      totalMines: 2,
      closed: [0, 1, 2, 3],
      constraints: [{ vars: [0, 1], sum: 1 }],
    };
    const result = solveProblem(problem);
    expect(result.outcome).toBe("complete");
    expect(result.safe).toEqual([]);
    expect(result.mines).toEqual([]);
  });

  it("reports inconsistency when no global placement satisfies both components", () => {
    const result = solveProblem({
      cellCount: 4,
      totalMines: 1,
      closed: [0, 1, 2, 3],
      constraints: [
        { vars: [0, 1], sum: 1 },
        { vars: [2, 3], sum: 1 },
      ],
    });
    expect(result.outcome).toBe("inconsistent");
  });
});

describe("budgets and incompleteness", () => {
  it("returns propagation proofs with an incomplete verdict at zero DFS budget", () => {
    const problem: ConstraintProblem = {
      cellCount: 10,
      totalMines: 1,
      closed: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      constraints: [
        { vars: [0], sum: 0 },
        { vars: [1, 2, 3, 4, 5, 6, 7, 8, 9], sum: 1 },
      ],
    };
    const result = solveProblem(problem, { maxDfsNodes: 0, maxDpIterations: 0 });
    expect(result.outcome).toBe("incomplete");
    expect(result.safe).toEqual([0]);
    expect(result.mines).toEqual([]);
    expect(result.diagnostics.dfsNodes).toBeGreaterThan(0);
  });

  it("reports an incomplete solve when the DP budget is exhausted", () => {
    const components = Array.from({ length: 30 }, (_, i) => ({
      vars: [i * 2, i * 2 + 1],
      sum: 1,
    }));
    const result = solveProblem(
      {
        cellCount: 60,
        totalMines: 15,
        closed: Array.from({ length: 60 }, (_, i) => i),
        constraints: components,
      },
      { maxDfsNodes: 200_000, maxDpIterations: 0 },
    );
    expect(result.outcome).toBe("incomplete");
    expect(result.diagnostics.dpIterations).toBeGreaterThan(0);
  });

  it("reports the configured budget in diagnostics", () => {
    const result = solveProblem(
      {
        cellCount: 1,
        totalMines: 1,
        closed: [0],
        constraints: [],
      },
      { maxDfsNodes: 7, maxDpIterations: 11 },
    );
    expect(result.diagnostics.maxDfsNodes).toBe(7);
    expect(result.diagnostics.maxDpIterations).toBe(11);
    expect(result.diagnostics.solverVersion).toBe("csp-v1");
  });
});

describe("snapshot boundary", () => {
  it("drops flag positions before constructing solver input", () => {
    const snapshot: PlayerSnapshot = {
      width: 4,
      height: 4,
      mines: 3,
      revealed: [{ index: cellIndex(5), adjacent: 1 }],
      flags: [cellIndex(0), cellIndex(1)],
      firstRevealDone: true,
    };
    const input = solverInputFromSnapshot(snapshot);
    expect(input).toEqual({
      width: 4,
      height: 4,
      totalMines: 3,
      revealedNumbers: [{ index: 5, adjacent: 1 }],
    });
    expect("flags" in input).toBe(false);
  });

  it("extracts one normalized CSP from the public snapshot", () => {
    const extracted = extractProblem({
      width: 3,
      height: 3,
      totalMines: 1,
      revealedNumbers: [{ index: 4, adjacent: 1 }],
    });
    expect(extracted.kind).toBe("ok");
    if (extracted.kind !== "ok") return;
    expect(extracted.problem.closed).toEqual([0, 1, 2, 3, 5, 6, 7, 8]);
    expect(extracted.problem.constraints).toEqual([
      { vars: [0, 1, 2, 3, 5, 6, 7, 8], sum: 1 },
    ]);
  });
});

describe("exhaustive oracle on small boards", () => {
  it("matches independent public-placement enumeration for many snapshots", () => {
    let checked = 0;
    for (let trial = 0; trial < 120; trial += 1) {
      const width = 4;
      const height = 4;
      const totalMines = 3 + (trial % 3);
      const mines = new Set<number>();
      let cursor = (trial * 7 + 3) % 16;
      while (mines.size < totalMines) {
        mines.add(cursor);
        cursor = (cursor * 5 + 1) % 16;
        if (mines.size === 16) break;
      }
      const safeIndexes = Array.from({ length: 16 }, (_, index) => index).filter(
        (index) => !mines.has(index),
      );
      const revealCount = 1 + (trial % 7);
      const revealed: number[] = [];
      for (let i = 0; i < revealCount; i += 1) {
        const index = safeIndexes[(trial * 11 + i * 3) % safeIndexes.length];
        if (index !== undefined && !revealed.includes(index)) revealed.push(index);
      }
      const input: SolverInput = {
        width,
        height,
        totalMines,
        revealedNumbers: revealed.map((index) => ({
          index,
          adjacent: adjacentMineCount(width, height, mines, index),
        })),
      };
      const exact = bruteForce(input);
      const result = solve(input);
      expect(result.outcome).toBe("complete");
      expect([...result.safe].sort((a, b) => a - b)).toEqual([...exact.safe].sort((a, b) => a - b));
      expect([...result.mines].sort((a, b) => a - b)).toEqual([...exact.mines].sort((a, b) => a - b));
      checked += 1;
    }
    expect(checked).toBe(120);
  });

  it("keeps partial results a subset of the oracle", () => {
    const input: SolverInput = {
      width: 4,
      height: 4,
      totalMines: 3,
      revealedNumbers: [{ index: 0, adjacent: 1 }],
    };
    const oracle = bruteForce(input);
    const partial = solve(input, { maxDfsNodes: 0, maxDpIterations: 0 });
    expect(partial.outcome).toBe("incomplete");
    expect(partial.safe.every((cell) => oracle.safe.has(cell))).toBe(true);
    expect(partial.mines.every((cell) => oracle.mines.has(cell))).toBe(true);
  });
});

function adjacentMineCount(
  width: number,
  height: number,
  mines: ReadonlySet<number>,
  index: number,
): number {
  const grid = createGrid(width, height);
  let count = 0;
  for (const neighbor of neighborsOf(grid, cellIndex(index))) {
    if (mines.has(neighbor)) count += 1;
  }
  return count;
}

function bruteForce(input: SolverInput): {
  readonly safe: Set<number>;
  readonly mines: Set<number>;
  readonly placements: number;
} {
  const cellCount = input.width * input.height;
  const revealed = new Set(input.revealedNumbers.map((tile) => tile.index));
  const closed = Array.from({ length: cellCount }, (_, index) => index).filter(
    (index) => !revealed.has(index),
  );
  const everSafe = new Set<number>();
  const everMine = new Set<number>();
  let placements = 0;
  const chosen = new Set<number>();

  const visit = (start: number): void => {
    if (chosen.size === input.totalMines) {
      if (isPlacementValid()) {
        placements += 1;
        for (const index of closed) {
          if (chosen.has(index)) everMine.add(index);
          else everSafe.add(index);
        }
      }
      return;
    }
    const remaining = input.totalMines - chosen.size;
    if (closed.length - start < remaining) return;
    for (let index = start; index < closed.length; index += 1) {
      const cell = closed[index];
      if (cell === undefined) continue;
      chosen.add(cell);
      visit(index + 1);
      chosen.delete(cell);
    }
  };

  const isPlacementValid = (): boolean => {
    for (const tile of input.revealedNumbers) {
      let adjacent = 0;
      for (let candidate = 0; candidate < cellCount; candidate += 1) {
        if (!chosen.has(candidate)) continue;
        if (distance(input.width, input.height, tile.index, candidate) === 1) {
          adjacent += 1;
        }
      }
      if (adjacent !== tile.adjacent) return false;
    }
    return true;
  };

  if (input.totalMines <= closed.length) visit(0);
  const safe = new Set(closed.filter((index) => !everMine.has(index)));
  const mines = new Set(closed.filter((index) => !everSafe.has(index)));
  return { safe, mines, placements };
}

function distance(width: number, height: number, a: number, b: number): number {
  const rowA = Math.floor(a / width);
  const colA = a % width;
  const rowB = Math.floor(b / width);
  const colB = b % width;
  if (rowA < 0 || rowA >= height || rowB < 0 || rowB >= height) return 2;
  return Math.max(Math.abs(rowA - rowB), Math.abs(colA - colB));
}

