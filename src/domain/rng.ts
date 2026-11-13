/**
 * Versioned deterministic random stream.
 *
 * Mulberry32 is intentionally small and specified here: the board generator and record replay
 * contract depend on its exact output, so changing the algorithm requires a new version marker.
 */
export const RNG_VERSION = "mulberry32-v1" as const;

export type RngState = number;

export interface Uint32Step {
  readonly state: RngState;
  readonly value: number;
}

export interface IntStep {
  readonly state: RngState;
  readonly value: number;
}

export function initialRngState(seed: number): RngState {
  return seed >>> 0;
}

export function nextUint32(state: RngState): Uint32Step {
  const nextState = (state + 0x6d2b79f5) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { state: nextState, value: (t ^ (t >>> 14)) >>> 0 };
}

/**
 * Uniform integer in [0, bound). Rejection avoids modulo bias without floating-point scaling.
 */
export function nextBelow(state: RngState, bound: number): IntStep {
  if (!Number.isInteger(bound) || bound <= 0) {
    throw new RangeError("bound must be a positive integer");
  }
  const limit = Math.floor(0x1_0000_0000 / bound) * bound;
  let current = state;
  for (;;) {
    const step = nextUint32(current);
    current = step.state;
    if (step.value < limit) {
      return { state: current, value: step.value % bound };
    }
  }
}

export function deriveStreamSeed(baseSeed: number, label: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < label.length; i += 1) {
    hash = Math.imul(hash ^ label.charCodeAt(i), 0x01000193) >>> 0;
  }
  return mix32((baseSeed ^ hash) >>> 0);
}

function mix32(value: number): number {
  let mixed = value >>> 0;
  mixed ^= mixed >>> 16;
  mixed = Math.imul(mixed, 0x7feb352d) >>> 0;
  mixed ^= mixed >>> 15;
  mixed = Math.imul(mixed, 0x846ca68b) >>> 0;
  mixed ^= mixed >>> 16;
  return mixed >>> 0;
}

/**
 * Partial Fisher-Yates over a sorted candidate list. Returns the chosen prefix without
 * replacement using unbiased index draws.
 */
export function sampleWithoutReplacement<T>(
  candidates: readonly T[],
  count: number,
  seed: number,
): { readonly seed: number; readonly values: readonly T[] } {
  if (!Number.isInteger(count) || count < 0 || count > candidates.length) {
    throw new RangeError("sample count must fit within the candidate list");
  }
  const pool = candidates.slice();
  let state = initialRngState(seed);
  const values: T[] = [];
  for (let i = 0; i < count; i += 1) {
    const draw = nextBelow(state, pool.length - i);
    state = draw.state;
    const pick = i + draw.value;
    const chosen = pool[pick];
    const displaced = pool[i];
    if (chosen === undefined || displaced === undefined) {
      throw new Error("partial Fisher-Yates pool invariant violated");
    }
    pool[pick] = displaced;
    pool[i] = chosen;
    values.push(chosen);
  }
  return { seed: state, values };
}
