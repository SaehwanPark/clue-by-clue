import type { SolveResult } from "../solver/types.js";
import {
  isCurrentResponse,
  parseWorkerResponse,
  WORKER_PROTOCOL_VERSION,
  type SolveWorkerRequest,
} from "./workerProtocol.js";

export interface SolveCallRequest {
  readonly gameId: string;
  readonly boardRevision: number;
  readonly requestId: string;
  readonly input: SolveWorkerRequest["input"];
}

export type SolveCallResult =
  | { readonly kind: "ok"; readonly result: SolveResult }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "aborted" };

export interface SolverClient {
  readonly sourceAvailable: boolean;
  solve(request: SolveCallRequest, signal?: AbortSignal): Promise<SolveCallResult>;
  dispose(): void;
}

const REQUEST_TIMEOUT_MS = 15_000;

export function createSolverClient(workerSource: string): SolverClient {
  const sourceAvailable = workerSource.trim().length > 0 && typeof Worker !== "undefined";
  let url: string | null = null;
  if (sourceAvailable) {
    try {
      const blob = new Blob([workerSource], { type: "text/javascript" });
      url = URL.createObjectURL(blob);
    } catch {
      url = null;
    }
  }

  return {
    sourceAvailable: sourceAvailable && url !== null,
    solve(request, signal): Promise<SolveCallResult> {
      if (url === null) {
        return Promise.resolve({
          kind: "error",
          message: "이 브라우저에서는 인라인 Worker를 시작할 수 없습니다.",
        });
      }
      if (signal?.aborted === true) return Promise.resolve({ kind: "aborted" });
      const workerUrl = url;
      return new Promise<SolveCallResult>((resolve) => {
        let worker: Worker;
        try {
          worker = new Worker(workerUrl);
        } catch (error) {
          resolve({
            kind: "error",
            message: error instanceof Error ? error.message : "Worker를 시작할 수 없습니다.",
          });
          return;
        }
        let settled = false;
        let timer: ReturnType<typeof setTimeout> | null = null;
        const finish = (result: SolveCallResult): void => {
          if (settled) return;
          settled = true;
          if (timer !== null) clearTimeout(timer);
          signal?.removeEventListener("abort", onAbort);
          worker.terminate();
          resolve(result);
        };
        const onAbort = (): void => {
          finish({ kind: "aborted" });
        };
        signal?.addEventListener("abort", onAbort, { once: true });
        worker.onmessage = (event: MessageEvent<unknown>): void => {
          const response = parseWorkerResponse(event.data, request.input.width * request.input.height);
          if (response === null) {
            finish({ kind: "error", message: "Worker 응답 형식이 올바르지 않습니다." });
            return;
          }
          if (!isCurrentResponse(response, request.gameId, request.boardRevision, request.requestId)) {
            finish({ kind: "error", message: "Worker 응답 식별자가 요청과 다릅니다." });
            return;
          }
          if (response.type === "solveError") {
            finish({ kind: "error", message: response.message });
            return;
          }
          finish({ kind: "ok", result: response.result });
        };
        worker.onerror = (event: ErrorEvent): void => {
          finish({
            kind: "error",
            message: event.message.length > 0 ? event.message : "Worker 실행 중 오류가 발생했습니다.",
          });
        };
        timer = setTimeout(() => {
          finish({ kind: "error", message: "힌트 계산 시간이 초과되었습니다." });
        }, REQUEST_TIMEOUT_MS);
        const message: SolveWorkerRequest = {
          type: "solve",
          protocolVersion: WORKER_PROTOCOL_VERSION,
          gameId: request.gameId,
          boardRevision: request.boardRevision,
          requestId: request.requestId,
          input: request.input,
        };
        try {
          worker.postMessage(message);
        } catch (error) {
          finish({
            kind: "error",
            message: error instanceof Error ? error.message : "Worker 요청을 보내지 못했습니다.",
          });
        }
      });
    },
    dispose(): void {
      if (url !== null) {
        URL.revokeObjectURL(url);
        url = null;
      }
    },
  };
}
