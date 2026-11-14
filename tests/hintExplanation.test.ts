import { describe, expect, it } from "vitest";
import { cellIndex } from "../src/domain/grid.js";
import { buildHintExplanation } from "../src/ui/hintExplanation.js";

const snapshot = {
  width: 3,
  height: 3,
  mines: 2,
  revealed: [
    { index: cellIndex(1), adjacent: 1 },
    { index: cellIndex(0), adjacent: 0 },
    { index: cellIndex(8), adjacent: 2 },
  ],
  flags: [],
  firstRevealDone: true,
};

describe("deduced hint explanations", () => {
  it("lists only revealed clue cells adjacent to the selected tile", () => {
    expect(buildHintExplanation(snapshot, 4, "complete")).toEqual({
      index: 4,
      width: 3,
      totalMines: 2,
      outcome: "complete",
      relatedClues: [
        { index: 1, adjacent: 1 },
        { index: 0, adjacent: 0 },
        { index: 8, adjacent: 2 },
      ],
    });
  });

  it("keeps the target outside the revealed-clue list and preserves incomplete proof status", () => {
    const explanation = buildHintExplanation(
      { ...snapshot, revealed: [{ index: cellIndex(0), adjacent: 1 }] },
      1,
      "incomplete",
    );

    expect(explanation).toEqual({
      index: 1,
      width: 3,
      totalMines: 2,
      outcome: "incomplete",
      relatedClues: [{ index: 0, adjacent: 1 }],
    });
  });

  it("allows a globally proved tile to have no directly adjacent revealed clue", () => {
    const explanation = buildHintExplanation(
      { ...snapshot, revealed: [{ index: cellIndex(8), adjacent: 1 }] },
      0,
      "complete",
    );

    expect(explanation.relatedClues).toEqual([]);
  });
});
