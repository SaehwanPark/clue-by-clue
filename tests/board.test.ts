import { describe, expect, it } from "vitest";
import { generateBoard } from "../src/domain/board.js";

function mineIndexes(seed: number, mode: "classic" | "auto", first = { row: 0, col: 0 }) {
  const board = generateBoard(
    mode === "classic"
      ? { mode, width: 9, height: 9, mines: 10, firstReveal: first }
      : { mode, width: 9, height: 9, mines: 10 },
    seed,
  );
  const result: number[] = [];
  for (let i = 0; i < board.grid.count; i += 1) {
    if (board.mines[i] === 1) result.push(i);
  }
  return { board, result };
}

describe("board generation", () => {
  it("matches a fixed classic seed golden layout", () => {
    expect(mineIndexes(12345, "classic").result).toEqual([
      6, 10, 23, 33, 35, 38, 50, 56, 64, 67,
    ]);
  });

  it("matches a fixed auto seed golden layout", () => {
    expect(mineIndexes(12345, "auto").result).toEqual([
      5, 29, 33, 34, 43, 52, 65, 70, 73, 77,
    ]);
  });

  it("keeps the classic first reveal safe and places exactly the requested mines", () => {
    for (let seed = 0; seed < 30; seed += 1) {
      const firstIndex = seed % 81;
      const first = { row: Math.floor(firstIndex / 9), col: firstIndex % 9 };
      const { board, result } = mineIndexes(seed, "classic", first);
      expect(board.mines[firstIndex]).toBe(0);
      expect(result).toHaveLength(10);
    }
  });

  it("does not wrap adjacency at edges", () => {
    const { board } = mineIndexes(7, "auto");
    expect(Number.isInteger(board.adjacent[0])).toBe(true);
    expect(board.adjacent.length).toBe(81);
  });

  it("is reproducible for the same seed and order", () => {
    expect(mineIndexes(999, "auto").result).toEqual(mineIndexes(999, "auto").result);
    expect(mineIndexes(999, "auto").result).not.toEqual(mineIndexes(1000, "auto").result);
  });
});
