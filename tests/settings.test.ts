import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  PRESETS,
  boardFor,
  validateDimensions,
  validateSettings,
  type UserSettings,
} from "../src/settings.js";

const BASE: UserSettings = {
  ...DEFAULT_SETTINGS,
  difficulty: "custom",
  autoStartEnabled: false,
};

describe("board settings validation", () => {
  it("resolves all presets with their exact contracts", () => {
    expect(PRESETS.beginner).toMatchObject({ width: 9, height: 9, mines: 10 });
    expect(PRESETS.intermediate).toMatchObject({ width: 16, height: 16, mines: 40 });
    expect(PRESETS.expert).toMatchObject({ width: 30, height: 16, mines: 99 });
  });

  it("accepts the minimum and maximum custom boards", () => {
    for (const [width, height] of [
      [2, 2],
      [40, 30],
      [30, 40],
    ]) {
      const validation = validateSettings({
        ...BASE,
        customWidth: width ?? 2,
        customHeight: height ?? 2,
        customMines: 1,
      });
      expect(validation.ok).toBe(true);
    }
  });

  it("rejects invalid dimensions and boards over 1200 cells", () => {
    expect(validateDimensions(1, 10)).toMatch(/가로/);
    expect(validateDimensions(10, 41)).toMatch(/세로/);
    expect(validateDimensions(40, 40)).toMatch(/1,200/);
  });

  it("rejects mine counts outside 1..cellCount-1", () => {
    expect(validateSettings({ ...BASE, customWidth: 5, customHeight: 5, customMines: 0 }).ok).toBe(false);
    expect(validateSettings({ ...BASE, customWidth: 5, customHeight: 5, customMines: 25 }).ok).toBe(false);
    expect(validateSettings({ ...BASE, customWidth: 5, customHeight: 5, customMines: 24 }).ok).toBe(true);
  });

  it("rejects auto-start tuning outside 1..20", () => {
    expect(validateSettings({ ...BASE, targetSafeCount: 0 }).ok).toBe(false);
    expect(validateSettings({ ...BASE, targetSafeCount: 21 }).ok).toBe(false);
    expect(validateSettings({ ...BASE, clickLimit: 0 }).ok).toBe(false);
    expect(validateSettings({ ...BASE, clickLimit: 21 }).ok).toBe(false);
  });

  it("keeps the current board descriptor independent from preset changes", () => {
    const intermediate = boardFor({ ...BASE, difficulty: "intermediate" });
    const changed = boardFor({ ...BASE, difficulty: "expert" });
    expect(intermediate).toMatchObject({ width: 16, height: 16, mines: 40 });
    expect(changed).toMatchObject({ width: 30, height: 16, mines: 99 });
  });
});
