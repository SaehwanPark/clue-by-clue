import { describe, expect, it } from "vitest";
import {
  HIGH_SCORE_LIMIT,
  HIGH_SCORE_STORAGE_KEY,
  HIGH_SCORE_STORAGE_LIMIT,
  loadHighScores,
  rankHighScores,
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
    autoStartSettings: { targetSafeCount: 10, clickLimit: 20 },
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

  it("loads fractional elapsed times together with integer scores", () => {
    const integer = highScore(3000, "2026-01-01T00:00:00.000Z");
    const fractional = {
      ...highScore(372.70000000000005, "2026-01-02T00:00:00.000Z"),
      width: 9,
      height: 9,
      mines: 10,
    };
    const stored = memoryStorage(JSON.stringify({ schemaVersion: 1, scores: [integer, fractional] }));

    expect(loadHighScores(stored.storage)).toEqual({
      available: true,
      scores: [fractional, integer],
    });
  });

  it("keeps fractional elapsed times through a save and load round trip", () => {
    const stored = memoryStorage();
    const fractional = highScore(372.70000000000005, "2026-01-02T00:00:00.000Z");

    expect(saveHighScores(stored.storage, [fractional])).toBe(true);
    expect(loadHighScores(stored.storage)).toEqual({
      available: true,
      scores: [fractional],
    });
  });

  it("still rejects negative or non-finite elapsed times", () => {
    const negative = { ...highScore(1, "2026-01-01T00:00:00.000Z"), elapsedMs: -0.5 };
    const nonFinite = { ...highScore(1, "2026-01-01T00:00:00.000Z"), elapsedMs: null };

    expect(
      loadHighScores(memoryStorage(JSON.stringify({ schemaVersion: 1, scores: [negative] })).storage),
    ).toEqual({ available: true, scores: [] });
    expect(
      loadHighScores(memoryStorage(JSON.stringify({ schemaVersion: 1, scores: [nonFinite] })).storage),
    ).toEqual({ available: true, scores: [] });
  });

  it("keeps rescue-assisted wins and each board configuration in separate ranking tracks", () => {
    const noRescue = Array.from({ length: HIGH_SCORE_LIMIT + 5 }, (_, index) =>
      highScore(100 + index, new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString()),
    );
    const rescue = noRescue.map((score) => ({ ...score, elapsedMs: score.elapsedMs + 1000, rescueHints: 1 }));
    const otherBoard = { ...highScore(20, "2026-01-01T00:01:00.000Z"), width: 9, height: 9, mines: 10 };
    const ranked = rankHighScores([...noRescue, ...rescue, otherBoard]);
    const standardTrack = ranked.filter((score) => score.width === 30 && score.rescueHints === 0);
    const rescueTrack = ranked.filter((score) => score.width === 30 && score.rescueHints > 0);

    expect(standardTrack).toHaveLength(HIGH_SCORE_LIMIT);
    expect(standardTrack[0]?.elapsedMs).toBe(100);
    expect(rescueTrack).toHaveLength(HIGH_SCORE_LIMIT);
    expect(rescueTrack[0]?.elapsedMs).toBe(1100);
    expect(ranked).toContainEqual(otherBoard);
  });

  it("keeps auto-start settings in separate comparison tracks", () => {
    const defaultStart = highScore(9000, "2026-01-01T00:00:00.000Z");
    const differentGoal = {
      ...defaultStart,
      autoStartSettings: { targetSafeCount: 5, clickLimit: 20 },
    };

    expect(rankHighScores([defaultStart, differentGoal])).toHaveLength(2);
  });

  it("bounds total storage while distributing retained places across comparison tracks", () => {
    const configurations = Array.from({ length: HIGH_SCORE_STORAGE_LIMIT + 1 }, (_, index) => ({
      ...highScore(100 + index, new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString()),
      width: 2 + (index % 39),
      height: 2 + Math.floor(index / 39),
      mines: 1,
    }));

    const ranked = rankHighScores(configurations);
    expect(ranked).toHaveLength(HIGH_SCORE_STORAGE_LIMIT);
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

  it("keeps older records with unknown auto-start settings loadable", () => {
    const { autoStartSettings, ...legacyScore } = highScore(3000, "2026-01-01T00:00:00.000Z");
    const stored = memoryStorage(JSON.stringify({ schemaVersion: 1, scores: [legacyScore] }));

    expect(autoStartSettings).toEqual({ targetSafeCount: 10, clickLimit: 20 });

    expect(loadHighScores(stored.storage)).toEqual({
      available: true,
      scores: [legacyScore],
    });
    expect(rankHighScores([legacyScore, highScore(2500, "2026-01-02T00:00:00.000Z")])).toHaveLength(2);
  });

  it("rejects out-of-range auto-start settings in stored scores", () => {
    const invalid = {
      ...highScore(3000, "2026-01-01T00:00:00.000Z"),
      autoStartSettings: { targetSafeCount: 21, clickLimit: 20 },
    };
    const stored = memoryStorage(JSON.stringify({ schemaVersion: 1, scores: [invalid] }));

    expect(loadHighScores(stored.storage)).toEqual({ available: true, scores: [] });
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
