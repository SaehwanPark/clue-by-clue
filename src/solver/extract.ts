import { cellIndex, createGrid, neighborsOf } from "../domain/grid.js";
import {
  SolverInputError,
  type Constraint,
  type ExtractionResult,
  type SolverInput,
} from "./types.js";

export function extractProblem(input: SolverInput): ExtractionResult {
  validateShape(input);
  const cellCount = input.width * input.height;
  const revealed = new Uint8Array(cellCount);
  const seen = new Set<number>();
  for (const tile of input.revealedNumbers) {
    if (seen.has(tile.index)) {
      throw new SolverInputError("revealed cell indexes must be unique");
    }
    seen.add(tile.index);
    if (!Number.isInteger(tile.adjacent) || tile.adjacent < 0 || tile.adjacent > 8) {
      throw new SolverInputError("revealed adjacent count must be an integer in 0..8");
    }
    revealed[tile.index] = 1;
  }

  const closed: number[] = [];
  for (let index = 0; index < cellCount; index += 1) {
    if (revealed[index] !== 1) closed.push(index);
  }
  if (input.totalMines > closed.length) {
    return { kind: "inconsistent" };
  }

  const grid = createGrid(input.width, input.height);
  const normalized = new Map<string, Constraint>();
  for (const tile of input.revealedNumbers) {
    const vars: number[] = [];
    for (const neighbor of neighborsOf(grid, cellIndex(tile.index))) {
      if (revealed[neighbor] !== 1) vars.push(neighbor);
    }
    vars.sort((a, b) => a - b);
    if (tile.adjacent > vars.length) {
      return { kind: "inconsistent" };
    }
    if (vars.length === 0) {
      if (tile.adjacent !== 0) return { kind: "inconsistent" };
      continue;
    }
    const key = vars.join(",");
    const existing = normalized.get(key);
    if (existing !== undefined) {
      if (existing.sum !== tile.adjacent) return { kind: "inconsistent" };
      continue;
    }
    normalized.set(key, { vars, sum: tile.adjacent });
  }

  const constraints = [...normalized.values()].sort(compareConstraints);
  return {
    kind: "ok",
    problem: {
      cellCount,
      totalMines: input.totalMines,
      closed,
      constraints,
    },
  };
}

function validateShape(input: SolverInput): void {
  if (!Number.isInteger(input.width) || input.width <= 0) {
    throw new SolverInputError("width must be a positive integer");
  }
  if (!Number.isInteger(input.height) || input.height <= 0) {
    throw new SolverInputError("height must be a positive integer");
  }
  const cellCount = input.width * input.height;
  if (!Number.isInteger(input.totalMines) || input.totalMines < 0 || input.totalMines > cellCount) {
    throw new SolverInputError("totalMines must be an integer within the board");
  }
  if (!Array.isArray(input.revealedNumbers)) {
    throw new SolverInputError("revealedNumbers must be an array");
  }
  for (const tile of input.revealedNumbers) {
    if (!Number.isInteger(tile.index) || tile.index < 0 || tile.index >= cellCount) {
      throw new SolverInputError("revealed cell index is outside the board");
    }
  }
}

function compareConstraints(a: Constraint, b: Constraint): number {
  const aFirst = a.vars[0] ?? -1;
  const bFirst = b.vars[0] ?? -1;
  if (aFirst !== bFirst) return aFirst - bFirst;
  if (a.vars.length !== b.vars.length) return a.vars.length - b.vars.length;
  return a.sum - b.sum;
}
