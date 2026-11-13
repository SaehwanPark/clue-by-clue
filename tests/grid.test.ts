import { describe, expect, it } from "vitest";
import { createGrid, type CellIndex, toCoord, toIndex } from "../src/domain/grid.js";

describe("grid geometry", () => {
  it("gives corners three neighbours and the centre eight without wrapping", () => {
    const grid = createGrid(3, 3);
    const neighbours = (row: number, col: number) =>
      grid.neighbors[toIndex(grid, { row, col })] ?? [];
    expect(neighbours(0, 0)).toHaveLength(3);
    expect(neighbours(0, 1)).toHaveLength(5);
    expect(neighbours(1, 1)).toHaveLength(8);
    expect([...neighbours(0, 0)].sort((a, b) => a - b)).toEqual([1, 3, 4]);
  });

  it("round-trips row-major coordinates", () => {
    const grid = createGrid(5, 4);
    const index = toIndex(grid, { row: 3, col: 2 });
    expect(index).toBe(17);
    expect(toCoord(grid, index)).toEqual({ row: 3, col: 2 });
  });

  it("rejects coordinates outside a rectangular grid", () => {
    const grid = createGrid(5, 4);
    expect(() => toIndex(grid, { row: 4, col: 0 })).toThrow(RangeError);
    expect(() => toIndex(grid, { row: 0, col: 5 })).toThrow(RangeError);
    expect(() => toCoord(grid, 99 as CellIndex)).toThrow(RangeError);
  });
});
