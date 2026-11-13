export const SOLVER_VERSION = "csp-v1" as const;
export const BUDGET_VERSION = "dfs200k-dp2m-v1" as const;

export interface SolverBudget {
  readonly maxDfsNodes: number;
  readonly maxDpIterations: number;
}

export const DEFAULT_SOLVER_BUDGET: SolverBudget = {
  maxDfsNodes: 200_000,
  maxDpIterations: 2_000_000,
};

export interface SolverInput {
  readonly width: number;
  readonly height: number;
  readonly totalMines: number;
  readonly revealedNumbers: readonly {
    readonly index: number;
    readonly adjacent: number;
  }[];
}

export interface Constraint {
  readonly vars: readonly number[];
  readonly sum: number;
}

export interface ConstraintProblem {
  readonly cellCount: number;
  readonly totalMines: number;
  readonly closed: readonly number[];
  readonly constraints: readonly Constraint[];
}

export interface SolveDiagnostics {
  readonly solverVersion: typeof SOLVER_VERSION;
  readonly budgetVersion: typeof BUDGET_VERSION;
  readonly dfsNodes: number;
  readonly dpIterations: number;
  readonly maxDfsNodes: number;
  readonly maxDpIterations: number;
}

export type SolveOutcome = "complete" | "incomplete" | "inconsistent";

export interface SolveResult {
  readonly outcome: SolveOutcome;
  readonly safe: readonly number[];
  readonly mines: readonly number[];
  readonly diagnostics: SolveDiagnostics;
}

export type ExtractionResult =
  | { readonly kind: "ok"; readonly problem: ConstraintProblem }
  | { readonly kind: "inconsistent" };

export class SolverInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SolverInputError";
  }
}
