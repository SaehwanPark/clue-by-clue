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
}

export function decideHint(input: HintDecisionInput): HintDecision {
  const { eligible, solve, rngState } = input;
  if (eligible.length === 0) {
    return { kind: "unavailable", reason: "noEligibleTile", rngState };
  }
  if (solve.outcome === "inconsistent") {
    return { kind: "inconsistent", rngState };
  }

  const safe = new Set(solve.safe);
  const proven = eligible.filter((index) => safe.has(index));
  if (proven.length > 0) {
    const picked = pickUniform(proven, rngState);
    return { kind: "deduced", index: picked.value, rngState: picked.state };
  }

  if (solve.outcome === "incomplete") {
    return { kind: "unavailable", reason: "incomplete", rngState };
  }

  const rescue = eligible.filter((index) => input.isActuallySafe(index));
  if (rescue.length === 0) {
    return { kind: "unavailable", reason: "noSafeEligibleTile", rngState };
  }
  const picked = pickUniform(rescue, rngState);
  return { kind: "rescue", index: picked.value, rngState: picked.state };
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
