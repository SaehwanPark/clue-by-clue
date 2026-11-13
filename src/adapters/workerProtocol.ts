import {
  BUDGET_VERSION,
  SOLVER_VERSION,
  type SolveDiagnostics,
  type SolveResult,
  type SolverInput,
} from "../solver/types.js";

export const WORKER_PROTOCOL_VERSION = 1 as const;

export interface SolveWorkerRequest {
  readonly type: "solve";
  readonly protocolVersion: typeof WORKER_PROTOCOL_VERSION;
  readonly gameId: string;
  readonly boardRevision: number;
  readonly requestId: string;
  readonly input: SolverInput;
}

export type SolveWorkerResponse =
  | {
      readonly type: "solveResult";
      readonly protocolVersion: typeof WORKER_PROTOCOL_VERSION;
      readonly gameId: string;
      readonly boardRevision: number;
      readonly requestId: string;
      readonly result: SolveResult;
    }
  | {
      readonly type: "solveError";
      readonly protocolVersion: typeof WORKER_PROTOCOL_VERSION;
      readonly gameId: string;
      readonly boardRevision: number;
      readonly requestId: string;
      readonly message: string;
    };

export function parseWorkerRequest(value: unknown): SolveWorkerRequest | null {
  if (!isRecord(value)) return null;
  if (value.type !== "solve" || value.protocolVersion !== WORKER_PROTOCOL_VERSION) return null;
  const gameId = stringField(value, "gameId");
  const requestId = stringField(value, "requestId");
  if (gameId === null || requestId === null) return null;
  const boardRevision = nonNegativeInteger(value, "boardRevision");
  if (boardRevision === null) return null;
  const input = parseSolverInput(value.input);
  if (input === null) return null;
  return {
    type: "solve",
    protocolVersion: WORKER_PROTOCOL_VERSION,
    gameId,
    boardRevision,
    requestId,
    input,
  };
}

export function parseWorkerResponse(value: unknown, cellCount: number): SolveWorkerResponse | null {
  if (!Number.isInteger(cellCount) || cellCount <= 0) return null;
  if (!isRecord(value)) return null;
  if (value.protocolVersion !== WORKER_PROTOCOL_VERSION) return null;
  const gameId = stringField(value, "gameId");
  const requestId = stringField(value, "requestId");
  if (gameId === null || requestId === null) return null;
  const boardRevision = nonNegativeInteger(value, "boardRevision");
  if (boardRevision === null) return null;
  if (value.type === "solveError") {
    const message = stringField(value, "message");
    if (message === null) return null;
    return {
      type: "solveError",
      protocolVersion: WORKER_PROTOCOL_VERSION,
      gameId,
      boardRevision,
      requestId,
      message,
    };
  }
  if (value.type !== "solveResult") return null;
  const result = parseSolveResult(value.result, cellCount);
  if (result === null) return null;
  return {
    type: "solveResult",
    protocolVersion: WORKER_PROTOCOL_VERSION,
    gameId,
    boardRevision,
    requestId,
    result,
  };
}

export function isCurrentResponse(
  response: SolveWorkerResponse,
  gameId: string,
  boardRevision: number,
  requestId: string,
): boolean {
  return (
    response.gameId === gameId &&
    response.boardRevision === boardRevision &&
    response.requestId === requestId
  );
}

function parseSolverInput(value: unknown): SolverInput | null {
  if (!isRecord(value)) return null;
  const width = positiveInteger(value, "width");
  const height = positiveInteger(value, "height");
  const totalMines = nonNegativeInteger(value, "totalMines");
  if (width === null || height === null || totalMines === null) return null;
  if (totalMines > width * height) return null;
  if (!Array.isArray(value.revealedNumbers)) return null;
  if (value.revealedNumbers.length > width * height) return null;
  const revealedNumbers: Array<{ index: number; adjacent: number }> = [];
  for (const item of value.revealedNumbers) {
    if (!isRecord(item)) return null;
    const index = nonNegativeInteger(item, "index");
    const adjacent = nonNegativeInteger(item, "adjacent");
    if (index === null || adjacent === null || index >= width * height || adjacent > 8) {
      return null;
    }
    revealedNumbers.push({ index, adjacent });
  }
  return { width, height, totalMines, revealedNumbers };
}

function parseSolveResult(value: unknown, cellCount: number): SolveResult | null {
  if (!isRecord(value)) return null;
  const outcome = value.outcome;
  if (outcome !== "complete" && outcome !== "incomplete" && outcome !== "inconsistent") {
    return null;
  }
  const safe = parseIndexArray(value.safe, cellCount);
  const mines = parseIndexArray(value.mines, cellCount);
  const diagnostics = parseDiagnostics(value.diagnostics);
  if (safe === null || mines === null || diagnostics === null) return null;
  if (new Set(safe).size !== safe.length || new Set(mines).size !== mines.length) return null;
  const safeSet = new Set(safe);
  if (mines.some((index) => safeSet.has(index))) return null;
  return { outcome, safe, mines, diagnostics };
}

function parseDiagnostics(value: unknown): SolveDiagnostics | null {
  if (!isRecord(value)) return null;
  const solverVersion = stringField(value, "solverVersion");
  const budgetVersion = stringField(value, "budgetVersion");
  const dfsNodes = nonNegativeInteger(value, "dfsNodes");
  const dpIterations = nonNegativeInteger(value, "dpIterations");
  const maxDfsNodes = nonNegativeInteger(value, "maxDfsNodes");
  const maxDpIterations = nonNegativeInteger(value, "maxDpIterations");
  if (
    solverVersion !== SOLVER_VERSION ||
    budgetVersion !== BUDGET_VERSION ||
    dfsNodes === null ||
    dpIterations === null ||
    maxDfsNodes === null ||
    maxDpIterations === null
  ) {
    return null;
  }
  return {
    solverVersion,
    budgetVersion,
    dfsNodes,
    dpIterations,
    maxDfsNodes,
    maxDpIterations,
  };
}

function parseIndexArray(value: unknown, cellCount: number): readonly number[] | null {
  if (!Array.isArray(value)) return null;
  const result: number[] = [];
  for (const item of value) {
    if (typeof item !== "number" || !Number.isInteger(item) || item < 0 || item >= cellCount) {
      return null;
    }
    result.push(item);
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function positiveInteger(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

function nonNegativeInteger(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}
