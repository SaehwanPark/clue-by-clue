import { describe, expect, it } from "vitest";
import {
  createSolverClient,
} from "../src/adapters/workerClient.js";
import {
  WORKER_PROTOCOL_VERSION,
  isCurrentResponse,
  parseWorkerRequest,
  parseWorkerResponse,
} from "../src/adapters/workerProtocol.js";
import {
  BUDGET_VERSION,
  DEFAULT_SOLVER_BUDGET,
  SOLVER_VERSION,
} from "../src/solver/types.js";

const INPUT = {
  width: 3,
  height: 3,
  totalMines: 2,
  revealedNumbers: [{ index: 0, adjacent: 0 }],
};

const RESULT = {
  outcome: "complete",
  safe: [1, 2],
  mines: [8],
  diagnostics: {
    solverVersion: SOLVER_VERSION,
    budgetVersion: BUDGET_VERSION,
    dfsNodes: 10,
    dpIterations: 20,
    maxDfsNodes: DEFAULT_SOLVER_BUDGET.maxDfsNodes,
    maxDpIterations: DEFAULT_SOLVER_BUDGET.maxDpIterations,
  },
};

function response(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    type: "solveResult",
    protocolVersion: WORKER_PROTOCOL_VERSION,
    gameId: "game-1",
    boardRevision: 7,
    requestId: "request-1",
    result: RESULT,
    ...overrides,
  };
}

describe("solver Worker protocol", () => {
  it("parses and normalizes a valid solve request", () => {
    const parsed = parseWorkerRequest({
      type: "solve",
      protocolVersion: WORKER_PROTOCOL_VERSION,
      gameId: "game-1",
      boardRevision: 3,
      requestId: "request-1",
      input: INPUT,
    });
    expect(parsed).toEqual({
      type: "solve",
      protocolVersion: WORKER_PROTOCOL_VERSION,
      gameId: "game-1",
      boardRevision: 3,
      requestId: "request-1",
      input: INPUT,
    });
  });

  it("rejects malformed requests from the unknown boundary", () => {
    const valid = {
      type: "solve",
      protocolVersion: WORKER_PROTOCOL_VERSION,
      gameId: "game-1",
      boardRevision: 3,
      requestId: "request-1",
      input: INPUT,
    };
    expect(parseWorkerRequest({ ...valid, protocolVersion: 2 })).toBeNull();
    expect(parseWorkerRequest({ ...valid, gameId: "" })).toBeNull();
    expect(parseWorkerRequest({ ...valid, boardRevision: -1 })).toBeNull();
    expect(parseWorkerRequest({ ...valid, input: { ...INPUT, width: 0 } })).toBeNull();
    expect(parseWorkerRequest({ ...valid, input: { ...INPUT, totalMines: 10 } })).toBeNull();
    expect(
      parseWorkerRequest({ ...valid, input: { ...INPUT, revealedNumbers: [{ index: 9, adjacent: 0 }] } }),
    ).toBeNull();
    expect(
      parseWorkerRequest({ ...valid, input: { ...INPUT, revealedNumbers: [{ index: 0, adjacent: 9 }] } }),
    ).toBeNull();
  });

  it("parses a valid result and rejects out-of-board indexes", () => {
    expect(parseWorkerResponse(response(), 9)).not.toBeNull();
    expect(
      parseWorkerResponse(
        response({
          result: { ...RESULT, safe: [9] },
        }),
        9,
      ),
    ).toBeNull();
    expect(
      parseWorkerResponse(
        response({
          result: { ...RESULT, mines: [99] },
        }),
        9,
      ),
    ).toBeNull();
  });

  it("rejects duplicate or overlapping safe and mine indexes", () => {
    expect(
      parseWorkerResponse(
        response({ result: { ...RESULT, safe: [1, 1] } }),
        9,
      ),
    ).toBeNull();
    expect(
      parseWorkerResponse(
        response({ result: { ...RESULT, mines: [8, 8] } }),
        9,
      ),
    ).toBeNull();
    expect(
      parseWorkerResponse(
        response({ result: { ...RESULT, safe: [1, 8] } }),
        9,
      ),
    ).toBeNull();
  });

  it("rejects missing or unknown version markers and malformed result shapes", () => {
    expect(parseWorkerResponse(response({ protocolVersion: 99 }), 9)).toBeNull();
    expect(parseWorkerResponse(response({ gameId: "" }), 9)).toBeNull();
    expect(parseWorkerResponse(response({ requestId: null }), 9)).toBeNull();
    expect(
      parseWorkerResponse(
        response({
          result: { ...RESULT, diagnostics: { ...RESULT.diagnostics, solverVersion: "csp-v2" } },
        }),
        9,
      ),
    ).toBeNull();
    expect(
      parseWorkerResponse(
        response({
          result: { ...RESULT, diagnostics: { ...RESULT.diagnostics, budgetVersion: "other" } },
        }),
        9,
      ),
    ).toBeNull();
    expect(parseWorkerResponse(response({ result: { ...RESULT, outcome: "maybe" } }), 9)).toBeNull();
    expect(parseWorkerResponse(response({ result: { ...RESULT, safe: "1,2" } }), 9)).toBeNull();
  });

  it("parses solve errors with the same identifiers", () => {
    const parsed = parseWorkerResponse(
      response({ type: "solveError", message: "budget exhausted", result: undefined }),
      9,
    );
    expect(parsed).toMatchObject({
      type: "solveError",
      gameId: "game-1",
      boardRevision: 7,
      requestId: "request-1",
      message: "budget exhausted",
    });
  });

  it("requires game, revision, and request identity to all match", () => {
    const parsed = parseWorkerResponse(response(), 9);
    expect(parsed).not.toBeNull();
    if (parsed === null) return;
    expect(isCurrentResponse(parsed, "game-1", 7, "request-1")).toBe(true);
    expect(isCurrentResponse(parsed, "game-2", 7, "request-1")).toBe(false);
    expect(isCurrentResponse(parsed, "game-1", 8, "request-1")).toBe(false);
    expect(isCurrentResponse(parsed, "game-1", 7, "request-2")).toBe(false);
  });
});

describe("solver client fallback", () => {
  it("reports an explicit unavailable state when no Worker can be created", async () => {
    const client = createSolverClient("");
    expect(client.sourceAvailable).toBe(false);
    const result = await client.solve({
      gameId: "game-1",
      boardRevision: 0,
      requestId: "request-1",
      input: INPUT,
    });
    expect(result.kind).toBe("error");
    client.dispose();
  });
});
