import { solve } from "../solver/solver.js";
import { DEFAULT_SOLVER_BUDGET } from "../solver/types.js";
import {
  WORKER_PROTOCOL_VERSION,
  parseWorkerRequest,
  type SolveWorkerResponse,
} from "./workerProtocol.js";

interface WorkerScope {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage(message: unknown): void;
}

const scope = globalThis as unknown as WorkerScope;

scope.onmessage = (event: MessageEvent<unknown>): void => {
  const request = parseWorkerRequest(event.data);
  if (request === null) return;
  try {
    const result = solve(request.input, DEFAULT_SOLVER_BUDGET);
    const response: SolveWorkerResponse = {
      type: "solveResult",
      protocolVersion: WORKER_PROTOCOL_VERSION,
      gameId: request.gameId,
      boardRevision: request.boardRevision,
      requestId: request.requestId,
      result,
    };
    scope.postMessage(response);
  } catch (error) {
    const response: SolveWorkerResponse = {
      type: "solveError",
      protocolVersion: WORKER_PROTOCOL_VERSION,
      gameId: request.gameId,
      boardRevision: request.boardRevision,
      requestId: request.requestId,
      message: error instanceof Error ? error.message : "solver failed",
    };
    scope.postMessage(response);
  }
};
