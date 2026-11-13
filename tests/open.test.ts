import { describe, expect, it } from "vitest";
import { cellIndex } from "../src/domain/grid.js";
import { revealCells } from "../src/domain/open.js";
import { boardFromMines } from "./helpers.js";

describe("shared reveal engine", () => {
  it("expands an empty region to its boundary numbers without passing flags", () => {
    // 5x3 layout with a far-away mine, and a flag blocking one zero cell.
    const truth = boardFromMines(5, 3, [14]);
    const flags = new Uint8Array(15);
    flags[1] = 1;
    const revealed = new Uint8Array(15);
    const outcome = revealCells(truth, { revealed, flags }, [cellIndex(0)]);
    expect(outcome.exploded).toHaveLength(0);
    expect(outcome.revealed[0]).toBe(1);
    expect(outcome.revealed[1]).toBe(0);
    expect(outcome.revealed[2]).toBe(1);
    expect(outcome.revealed[3]).toBe(1);
    expect(outcome.opened).not.toContain(1);
    expect(truth.adjacent[0]).toBe(0);
  });

  it("opens only the clicked number when no zero expansion applies", () => {
    const truth = boardFromMines(3, 3, [0]);
    const outcome = revealCells(
      truth,
      { revealed: new Uint8Array(9), flags: new Uint8Array(9) },
      [cellIndex(4)],
    );
    expect(outcome.opened).toEqual([4]);
    expect(outcome.revealed[4]).toBe(1);
  });

  it("reports a mine hit without marking it revealed", () => {
    const truth = boardFromMines(2, 2, [3]);
    const outcome = revealCells(
      truth,
      { revealed: new Uint8Array(4), flags: new Uint8Array(4) },
      [cellIndex(3)],
    );
    expect(outcome.exploded).toEqual([3]);
    expect(outcome.revealed[3]).toBe(0);
  });

  it("handles a large empty board iteratively", () => {
    const truth = boardFromMines(40, 30, [1199]);
    const outcome = revealCells(
      truth,
      { revealed: new Uint8Array(1200), flags: new Uint8Array(1200) },
      [cellIndex(0)],
    );
    expect(outcome.opened.length).toBeGreaterThan(1100);
  });
});
