export type CellIndex = number & { readonly __cellIndex: unique symbol };

export interface Coord {
  readonly row: number;
  readonly col: number;
}

export interface Grid {
  readonly width: number;
  readonly height: number;
  readonly count: number;
  readonly neighbors: readonly (readonly CellIndex[])[];
}

export interface BoardSize {
  readonly width: number;
  readonly height: number;
}

export function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer`);
  }
}

export function createGrid(width: number, height: number): Grid {
  assertPositiveInteger(width, "width");
  assertPositiveInteger(height, "height");
  const count = width * height;
  const neighbors: CellIndex[][] = [];
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      const adjacent: CellIndex[] = [];
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          if (dr === 0 && dc === 0) continue;
          const nextRow = row + dr;
          const nextCol = col + dc;
          if (nextRow < 0 || nextRow >= height) continue;
          if (nextCol < 0 || nextCol >= width) continue;
          adjacent.push(cellIndex(nextRow * width + nextCol));
        }
      }
      neighbors.push(adjacent);
    }
  }
  return { width, height, count, neighbors };
}

export function cellIndex(value: number): CellIndex {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError("cell index must be a non-negative integer");
  }
  return value as CellIndex;
}

export function toCoord(grid: Grid, index: CellIndex): Coord {
  if (index < 0 || index >= grid.count) {
    throw new RangeError("cell index is outside the grid");
  }
  return { row: Math.floor(index / grid.width), col: index % grid.width };
}

export function toIndex(grid: Grid, coord: Coord): CellIndex {
  if (
    !Number.isInteger(coord.row) ||
    !Number.isInteger(coord.col) ||
    coord.row < 0 ||
    coord.row >= grid.height ||
    coord.col < 0 ||
    coord.col >= grid.width
  ) {
    throw new RangeError("coordinate is outside the grid");
  }
  return cellIndex(coord.row * grid.width + coord.col);
}

export function neighborsOf(grid: Grid, index: CellIndex): readonly CellIndex[] {
  const adjacent = grid.neighbors[index];
  if (adjacent === undefined) {
    throw new RangeError("cell index is outside the grid");
  }
  return adjacent;
}
