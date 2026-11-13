import { describe, expect, it } from "vitest";
import {
  deriveStreamSeed,
  initialRngState,
  nextBelow,
  nextUint32,
  sampleWithoutReplacement,
} from "../src/domain/rng.js";

describe("versioned random stream", () => {
  it("matches a fixed Mulberry32 golden sequence", () => {
    let state = initialRngState(12345);
    const values: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const step = nextUint32(state);
      state = step.state;
      values.push(step.value);
    }
    expect(values).toEqual([4207900869, 1317490944, 2079646450, 3513001552, 2187978186]);
  });

  it("derives independent stable streams from labels", () => {
    expect(deriveStreamSeed(42, "board")).toBe(deriveStreamSeed(42, "board"));
    expect(deriveStreamSeed(42, "board")).not.toBe(deriveStreamSeed(42, "auto"));
    expect(deriveStreamSeed(42, "hint")).not.toBe(deriveStreamSeed(42, "auto"));
  });

  it("samples distinct sorted candidates deterministically", () => {
    const candidates = Array.from({ length: 40 }, (_, i) => i);
    const first = sampleWithoutReplacement(candidates, 10, 99);
    const second = sampleWithoutReplacement(candidates, 10, 99);
    expect(first.values).toEqual(second.values);
    expect(new Set(first.values).size).toBe(10);
  });

  it("rejects an invalid integer bound", () => {
    expect(() => nextBelow(1, 0)).toThrow(RangeError);
    expect(() => nextBelow(1, -2)).toThrow(RangeError);
  });
});
