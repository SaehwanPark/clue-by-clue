import { describe, expect, it } from "vitest";
import {
  HIGH_SCORE_LIMIT,
  HIGH_SCORE_STORAGE_KEY,
  loadHighScores,
  saveHighScores,
  type HighScore,
  type HighScoreStorage,
} from "../src/adapters/highScores.js";

function highScore(elapsedMs: number, wonAt: string): HighScore {
  return {
    wonAt,
    elapsedMs,
    width: 30,
    height: 16,
    mines: 99,
    startMode: "auto",
    autoClicks: 3,
    deducedHints: 0,
    rescueHints: 0,
  };
}

function memoryStorage(initial: string | null = null): {
  readonly storage: HighScoreStorage;
  read: () => string | null;
} {
  let value = initial;
  return {
    storage: {
      getItem: (key) => (key === HIGH_SCORE_STORAGE_KEY ? value : null),
      setItem: (key, next) => {
        if (key === HIGH_SCORE_STORAGE_KEY) value = next;
      },
    },
    read: () => value,
  };
}

describe("local high scores", () => {
  it("loads only valid versioned scores and ranks fastest first", () => {
    const stored = memoryStorage(
      JSON.stringify({
        schemaVersion: 1,
        scores: [highScore(5000, "2026-01-02T00:00:00.000Z"), highScore(3000, "2026-01-01T00:00:00.000Z")],
      }),
    );

    expect(loadHighScores(stored.storage)).toEqual({
      available: true,
      scores: [highScore(3000, "2026-01-01T00:00:00.000Z"), highScore(5000, "2026-01-02T00:00:00.000Z")],
    });
  });

  it("saves a bounded, ranked list and loads it back", () => {
    const stored = memoryStorage();
    const scores = Array.from({ length: HIGH_SCORE_LIMIT + 1 }, (_, index) =>
      highScore(HIGH_SCORE_LIMIT + 1 - index, new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString()),
    );

    expect(saveHighScores(stored.storage, scores)).toBe(true);
    const loaded = loadHighScores(stored.storage);
    expect(loaded.available).toBe(true);
    expect(loaded.scores).toHaveLength(HIGH_SCORE_LIMIT);
    expect(loaded.scores[0]?.elapsedMs).toBe(1);
  });

  it("ignores unsupported or malformed stored data without failing", () => {
    expect(loadHighScores(memoryStorage('{"schemaVersion":2,"scores":[]}').storage)).toEqual({
      available: true,
      scores: [],
    });
    expect(loadHighScores(memoryStorage("not-json").storage)).toEqual({
      available: true,
      scores: [],
    });
  });

  it("falls back cleanly when browser storage is unavailable", () => {
    const brokenStorage: HighScoreStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };

    expect(loadHighScores(brokenStorage)).toEqual({ available: false, scores: [] });
    expect(saveHighScores(brokenStorage, [highScore(1, "2026-01-01T00:00:00.000Z")])).toBe(false);
    expect(loadHighScores(null)).toEqual({ available: false, scores: [] });
  });
});
