import { nextBelow, type RngState } from "../domain/rng.js";
import type { SolveResult } from "../solver/types.js";

export type HintUnavailableReason =
  | "noEligibleTile"
  | "noSafeEligibleTile"
  | "incomplete"
  | "analysisError";

export type HintDecision =
  | {
      readonly kind: "deduced" | "rescue";
      readonly index: number;
      readonly rngState: RngState;
    }
  | {
      readonly kind: "unavailable";
      readonly reason: HintUnavailableReason;
      readonly rngState: RngState;
    }
  | {
      readonly kind: "inconsistent";
      readonly rngState: RngState;
    };

export interface HintDecisionInput {
  readonly eligible: readonly number[];
  readonly solve: SolveResult;
  readonly rngState: RngState;
  /**
   * Called only after a complete solve found no eligible proof. Must not be used in the
   * deduction path.
   */
  readonly isActuallySafe: (index: number) => boolean;
  /**
   * Closed, unflagged tiles outside `eligible`. Each stage tries them only after `eligible`:
   * proven-safe tiles before any truth read, then truly safe tiles after a complete solve.
   */
  readonly fallback?: readonly number[];
}

export function decideHint(input: HintDecisionInput): HintDecision {
  const { eligible, solve, rngState } = input;
  const fallback = input.fallback ?? [];
  if (eligible.length === 0 && fallback.length === 0) {
    return { kind: "unavailable", reason: "noEligibleTile", rngState };
  }
  if (solve.outcome === "inconsistent") {
    return { kind: "inconsistent", rngState };
  }

  const safe = new Set(solve.safe);
  for (const area of [eligible, fallback]) {
    const proven = area.filter((index) => safe.has(index));
    if (proven.length > 0) {
      const picked = pickUniform(proven, rngState);
      return { kind: "deduced", index: picked.value, rngState: picked.state };
    }
  }

  if (solve.outcome === "incomplete") {
    return { kind: "unavailable", reason: "incomplete", rngState };
  }

  for (const area of [eligible, fallback]) {
    const rescue = area.filter((index) => input.isActuallySafe(index));
    if (rescue.length > 0) {
      const picked = pickUniform(rescue, rngState);
      return { kind: "rescue", index: picked.value, rngState: picked.state };
    }
  }
  return {
    kind: "unavailable",
    reason: eligible.length === 0 ? "noEligibleTile" : "noSafeEligibleTile",
    rngState,
  };
}

function pickUniform(values: readonly number[], rngState: RngState): {
  readonly value: number;
  readonly state: RngState;
} {
  const draw = nextBelow(rngState, values.length);
  const value = values[draw.value];
  if (value === undefined) {
    throw new Error("uniform hint pick exceeded its candidate list");
  }
  return { value, state: draw.state };
}
