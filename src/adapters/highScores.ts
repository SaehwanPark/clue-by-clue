export const HIGH_SCORE_STORAGE_KEY = "shp-minesweeper.high-scores.v1";
export const HIGH_SCORE_LIMIT = 50;
export const HIGH_SCORE_STORAGE_LIMIT = 500;

export interface AutoStartScoreSettings {
  readonly targetSafeCount: number;
  readonly clickLimit: number;
}

export interface HighScoreBoardConfig {
  readonly width: number;
  readonly height: number;
  readonly mines: number;
  readonly startMode: "auto" | "classic";
  readonly autoStartSettings?: AutoStartScoreSettings | null;
}

export function highScoreConfigKey(config: HighScoreBoardConfig): string {
  const autoStartSettings = config.startMode !== "auto" || config.autoStartSettings === null
    ? null
    : config.autoStartSettings === undefined
      ? "unknown"
      : [config.autoStartSettings.targetSafeCount, config.autoStartSettings.clickLimit];
  return JSON.stringify([
    config.width,
    config.height,
    config.mines,
    config.startMode,
    autoStartSettings,
  ]);
}

export interface HighScore {
  readonly wonAt: string;
  /** Fractional milliseconds are valid: the value comes from a monotonic clock. */
  readonly elapsedMs: number;
  readonly width: number;
  readonly height: number;
  readonly mines: number;
  readonly startMode: "auto" | "classic";
  /** Missing on scores saved before auto-start settings were recorded. */
  readonly autoStartSettings?: AutoStartScoreSettings | null;
  readonly autoClicks: number;
  readonly deducedHints: number;
  readonly rescueHints: number;
  /** Added in v0.2.0. Older records remain loadable with these fields absent. */
  readonly threeBV?: number;
  readonly remainingThreeBV?: number;
  /** Player board inputs used as the efficiency denominator. */
  readonly inputs?: number;
}

export type HighScoreSort = "time" | "threeBV" | "efficiency";

/**
 * Efficiency is 3BV per player input. Auto-start wins use the remaining 3BV at handoff, matching
 * the specification's separation of standard and automatic-start efficiency. Any applied hint
 * (deduced or rescue) disqualifies the win from efficiency, so hint-assisted wins report `null`
 * instead of competing on a metric they did not earn.
 */
export function scoreEfficiency(score: HighScore): number | null {
  if (score.deducedHints > 0 || score.rescueHints > 0) return null;
  const numerator =
    score.startMode === "auto" ? score.remainingThreeBV ?? score.threeBV : score.threeBV;
  if (numerator === undefined || score.inputs === undefined || score.inputs <= 0) return null;
  return numerator / score.inputs;
}

export function sortHighScores(scores: readonly HighScore[], sort: HighScoreSort): HighScore[] {
  return [...scores].sort((left, right) => {
    if (sort === "threeBV") {
      return (
        (right.threeBV ?? -1) - (left.threeBV ?? -1) ||
        left.elapsedMs - right.elapsedMs ||
        left.wonAt.localeCompare(right.wonAt)
      );
    }
    if (sort === "efficiency") {
      const leftEfficiency = scoreEfficiency(left);
      const rightEfficiency = scoreEfficiency(right);
      return (
        (rightEfficiency ?? Number.NEGATIVE_INFINITY) -
          (leftEfficiency ?? Number.NEGATIVE_INFINITY) ||
        left.elapsedMs - right.elapsedMs ||
        left.wonAt.localeCompare(right.wonAt)
      );
    }
    return left.elapsedMs - right.elapsedMs || left.wonAt.localeCompare(right.wonAt);
  });
}

export type HighScoreStorage = Pick<Storage, "getItem" | "setItem">;

export interface HighScoreLoadResult {
  readonly scores: readonly HighScore[];
  readonly available: boolean;
}

export function loadHighScores(storage: HighScoreStorage | null): HighScoreLoadResult {
  if (storage === null) return { scores: [], available: false };

  let raw: string | null;
  try {
    raw = storage.getItem(HIGH_SCORE_STORAGE_KEY);
  } catch {
    return { scores: [], available: false };
  }
  if (raw === null) return { scores: [], available: true };

  try {
    const value: unknown = JSON.parse(raw);
    if (!isScoreDocument(value)) return { scores: [], available: true };
    return { scores: rankHighScores(value.scores), available: true };
  } catch {
    return { scores: [], available: true };
  }
}

export function saveHighScores(storage: HighScoreStorage | null, scores: readonly HighScore[]): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(
      HIGH_SCORE_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, scores: rankHighScores(scores) }),
    );
    return true;
  } catch {
    return false;
  }
}

export function rankHighScores(scores: readonly HighScore[]): HighScore[] {
  const tracks = new Map<string, HighScore[]>();
  for (const score of scores) {
    const key = `${highScoreConfigKey(score)}:${score.rescueHints > 0 ? "rescue" : "no-rescue"}`;
    const track = tracks.get(key) ?? [];
    track.push(score);
    tracks.set(key, track);
  }

  const rankedTracks = [...tracks.entries()]
    .map(([key, track]) => ({
      key,
      scores: track
        .sort((left, right) => left.elapsedMs - right.elapsedMs || left.wonAt.localeCompare(right.wonAt))
        .slice(0, HIGH_SCORE_LIMIT),
    }))
    .sort((left, right) => {
      const leftNewest = newestWin(left.scores);
      const rightNewest = newestWin(right.scores);
      return rightNewest - leftNewest || left.key.localeCompare(right.key);
    });

  const ranked: HighScore[] = [];
  for (let rank = 0; rank < HIGH_SCORE_LIMIT && ranked.length < HIGH_SCORE_STORAGE_LIMIT; rank += 1) {
    for (const track of rankedTracks) {
      const score = track.scores[rank];
      if (score !== undefined) ranked.push(score);
      if (ranked.length === HIGH_SCORE_STORAGE_LIMIT) break;
    }
  }
  return ranked;
}

function newestWin(scores: readonly HighScore[]): number {
  return scores.reduce((latest, score) => Math.max(latest, Date.parse(score.wonAt)), Number.NEGATIVE_INFINITY);
}

function isScoreDocument(value: unknown): value is { readonly scores: readonly HighScore[] } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const document = value as Record<string, unknown>;
  return document.schemaVersion === 1 && Array.isArray(document.scores) && document.scores.every(isHighScore);
}

function isHighScore(value: unknown): value is HighScore {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const score = value as Record<string, unknown>;
  return (
    typeof score.wonAt === "string" &&
    Number.isFinite(Date.parse(score.wonAt)) &&
    isNonNegativeFinite(score.elapsedMs) &&
    isPositiveInteger(score.width) &&
    score.width <= 40 &&
    isPositiveInteger(score.height) &&
    score.height <= 40 &&
    score.width * score.height <= 1200 &&
    isPositiveInteger(score.mines) &&
    score.mines < score.width * score.height &&
    (score.startMode === "auto" || score.startMode === "classic") &&
    isValidAutoStartSettings(score) &&
    isNonNegativeInteger(score.autoClicks) &&
    isNonNegativeInteger(score.deducedHints) &&
    isNonNegativeInteger(score.rescueHints) &&
    isOptionalNonNegativeInteger(score.threeBV) &&
    isOptionalNonNegativeInteger(score.remainingThreeBV) &&
    isOptionalNonNegativeInteger(score.inputs)
  );
}

function isOptionalNonNegativeInteger(value: unknown): boolean {
  return value === undefined || isNonNegativeInteger(value);
}

function isValidAutoStartSettings(score: Record<string, unknown>): boolean {
  if (!("autoStartSettings" in score)) return true;
  if (score.autoStartSettings === null) return true;
  if (score.startMode !== "auto" || typeof score.autoStartSettings !== "object") return false;
  const settings = score.autoStartSettings as Record<string, unknown>;
  return (
    isPositiveInteger(settings.targetSafeCount) &&
    settings.targetSafeCount <= 20 &&
    isPositiveInteger(settings.clickLimit) &&
    settings.clickLimit <= 20
  );
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === "number" && value > 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === "number" && value >= 0;
}

// The monotonic clock produces fractional milliseconds. Stored scores must accept them so one
// fractional win cannot make the whole document fail validation after a reload.
function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
