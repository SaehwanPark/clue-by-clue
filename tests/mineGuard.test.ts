import { describe, expect, it } from "vitest";
import type { PlayerSnapshot } from "../src/domain/game.js";
import { cellIndex, createGrid, neighborsOf } from "../src/domain/grid.js";
import { findObviousMineGuard } from "../src/assist/mineGuard.js";

const TARGET = 12;
const CLUE = 6;
const GRID = createGrid(5, 5);

function snapshotForClue(
  adjacent: number,
  flags: readonly number[] = [],
  extraClosed: readonly number[] = [],
  options: { readonly targetOpen?: boolean; readonly targetFlagged?: boolean } = {},
): PlayerSnapshot {
  const closed = new Set([TARGET, ...extraClosed]);
  const flagged = new Set(flags);
  const revealed = neighborsOf(GRID, cellIndex(CLUE))
    .filter((index) => index !== TARGET && !closed.has(index) && !flagged.has(index))
    .map((index) => ({ index, adjacent: 0 }));
  revealed.push({ index: cellIndex(CLUE), adjacent });
  if (options.targetOpen) revealed.push({ index: cellIndex(TARGET), adjacent: 1 });
  return {
    width: GRID.width,
    height: GRID.height,
    mines: 8,
    revealed,
    flags: (options.targetFlagged ? [...flags, TARGET] : flags).map(cellIndex),
    firstRevealDone: true,
  };
}

function multipleSupportingCluesSnapshot(): PlayerSnapshot {
  const clueIndices = [6, 7];
  const clueSet = new Set(clueIndices);
  const adjacent = new Set(
    clueIndices.flatMap((index) => neighborsOf(GRID, cellIndex(index))),
  );
  const revealed = clueIndices.map((index) => ({ index: cellIndex(index), adjacent: 1 }));
  for (const index of adjacent) {
    if (index !== TARGET && !clueSet.has(index)) revealed.push({ index, adjacent: 0 });
  }
  return {
    width: GRID.width,
    height: GRID.height,
    mines: 8,
    revealed,
    flags: [],
    firstRevealDone: true,
  };
}

describe("obvious-mine click guard", () => {
  it("detects an unflagged mine when a 1 touches one closed tile", () => {
    expect(findObviousMineGuard(snapshotForClue(1), TARGET)).toEqual([CLUE]);
  });

  it("detects all closed mines when a 3 touches three closed tiles", () => {
    expect(findObviousMineGuard(snapshotForClue(3, [], [10, 11]), TARGET)).toEqual([CLUE]);
  });

  it("detects the remaining mine with one flag and one closed tile", () => {
    expect(findObviousMineGuard(snapshotForClue(2, [11]), TARGET)).toEqual([CLUE]);
  });

  it("detects the remaining mine with two flags and one closed tile", () => {
    expect(findObviousMineGuard(snapshotForClue(3, [10, 11]), TARGET)).toEqual([CLUE]);
  });

  it("returns every supporting clue in deterministic order", () => {
    expect(findObviousMineGuard(multipleSupportingCluesSnapshot(), TARGET)).toEqual([6, 7]);
  });

  it("does not trigger when more closed tiles remain than the clue requires", () => {
    expect(findObviousMineGuard(snapshotForClue(2, [], [10, 11]), TARGET)).toEqual([]);
  });

  it("does not trigger when the clue is already satisfied or over-flagged", () => {
    expect(findObviousMineGuard(snapshotForClue(1, [11]), TARGET)).toEqual([]);
    expect(findObviousMineGuard(snapshotForClue(2, [10, 11, 5]), TARGET)).toEqual([]);
  });

  it("does not trigger when the target is already open or flagged", () => {
    expect(findObviousMineGuard(snapshotForClue(1, [], [], { targetOpen: true }), TARGET)).toEqual([]);
    expect(findObviousMineGuard(snapshotForClue(1, [], [], { targetFlagged: true }), TARGET)).toEqual([]);
  });

  it("ignores adjacent zero clues and invalid indexes", () => {
    expect(findObviousMineGuard(snapshotForClue(0), TARGET)).toEqual([]);
    expect(findObviousMineGuard(snapshotForClue(1), -1)).toEqual([]);
    expect(findObviousMineGuard(snapshotForClue(1), GRID.count)).toEqual([]);
  });
});
