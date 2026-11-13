export const HIGH_SCORE_STORAGE_KEY = "shp-minesweeper.high-scores.v1";
export const HIGH_SCORE_LIMIT = 50;

export interface HighScore {
  readonly wonAt: string;
  readonly elapsedMs: number;
  readonly width: number;
  readonly height: number;
  readonly mines: number;
  readonly startMode: "auto" | "classic";
  readonly autoClicks: number;
  readonly deducedHints: number;
  readonly rescueHints: number;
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
  return [...scores]
    .sort((left, right) => left.elapsedMs - right.elapsedMs || left.wonAt.localeCompare(right.wonAt))
    .slice(0, HIGH_SCORE_LIMIT);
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
    isNonNegativeInteger(score.elapsedMs) &&
    isPositiveInteger(score.width) &&
    score.width <= 40 &&
    isPositiveInteger(score.height) &&
    score.height <= 40 &&
    score.width * score.height <= 1200 &&
    isPositiveInteger(score.mines) &&
    score.mines < score.width * score.height &&
    (score.startMode === "auto" || score.startMode === "classic") &&
    isNonNegativeInteger(score.autoClicks) &&
    isNonNegativeInteger(score.deducedHints) &&
    isNonNegativeInteger(score.rescueHints)
  );
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === "number" && value > 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === "number" && value >= 0;
}
