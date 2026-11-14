import { describe, expect, it } from "vitest";
import { remainingThreeBV, totalThreeBV } from "../src/metrics/threeBV.js";
import { revealCells } from "../src/domain/open.js";
import { cellIndex } from "../src/domain/grid.js";
import { boardFromMines } from "./helpers.js";

describe("3BV metrics", () => {
  it("counts every safe number as its own action when there is no zero region", () => {
    const truth = boardFromMines(3, 3, [4]);
    expect(totalThreeBV(truth)).toBe(8);
  });

  it("counts one action for the single connected zero region of a corner-mine board", () => {
    const truth = boardFromMines(3, 3, [8]);
    expect(totalThreeBV(truth)).toBe(1);
  });

  it("counts zero regions plus safe numbers that touch no zero", () => {
    // Two separated zero cells at 3 and 12. Numbers 0,1,4,11,14,15 touch no zero, so the total is
    // two regions plus six isolated numbers.
    const truth = boardFromMines(4, 4, [5, 10]);
    expect(totalThreeBV(truth)).toBe(8);
  });

  it("drops a closed zero region and the numbers its expansion would reveal", () => {
    const truth = boardFromMines(4, 4, [5, 10]);
    const outcome = revealCells(
      truth,
      {
        revealed: new Uint8Array(truth.grid.count),
        flags: new Uint8Array(truth.grid.count),
      },
      [cellIndex(3)],
    );

    // Opening zero 3 also opens 2,6,7. The other zero at 12 and the six numbers that touch no
    // closed zero remain: 0,1,4,11,14,15.
    expect(remainingThreeBV(truth, outcome.revealed)).toBe(7);
  });

  it("has no remaining actions when every safe cell is open", () => {
    const truth = boardFromMines(3, 3, [8]);
    const outcome = revealCells(
      truth,
      {
        revealed: new Uint8Array(truth.grid.count),
        flags: new Uint8Array(truth.grid.count),
      },
      [cellIndex(0)],
    );
    expect(remainingThreeBV(truth, outcome.revealed)).toBe(0);
  });
});
