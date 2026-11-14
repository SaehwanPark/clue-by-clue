import { assertMineCount } from "./domain/board.js";
import type { GameConfig } from "./domain/game.js";

export type Difficulty = "beginner" | "intermediate" | "expert" | "custom";
type Language = "ko" | "en";

export interface BoardPreset {
  readonly label: string;
  readonly width: number;
  readonly height: number;
  readonly mines: number;
}

export const PRESETS: Readonly<Record<Exclude<Difficulty, "custom">, BoardPreset>> = {
  beginner: { label: "초급", width: 9, height: 9, mines: 10 },
  intermediate: { label: "중급", width: 16, height: 16, mines: 40 },
  expert: { label: "고급", width: 30, height: 16, mines: 99 },
};

export const DEFAULT_DIFFICULTY: Difficulty = "expert";

export interface UserSettings {
  readonly difficulty: Difficulty;
  readonly customWidth: number;
  readonly customHeight: number;
  readonly customMines: number;
  readonly autoStartEnabled: boolean;
  readonly targetSafeCount: number;
  readonly clickLimit: number;
}

export const DEFAULT_SETTINGS: UserSettings = {
  difficulty: DEFAULT_DIFFICULTY,
  customWidth: 30,
  customHeight: 16,
  customMines: 99,
  autoStartEnabled: true,
  targetSafeCount: 10,
  clickLimit: 20,
};

export type SettingsValidation =
  | { readonly ok: true; readonly settings: UserSettings; readonly config: GameConfig }
  | { readonly ok: false; readonly message: string };

export function validateSettings(settings: UserSettings, language: Language = "ko"): SettingsValidation {
  const board = boardFor(settings);
  const dimensionError = validateDimensions(board.width, board.height, language);
  if (dimensionError !== null) return { ok: false, message: dimensionError };
  try {
    assertMineCount(board.mines, board.width * board.height);
  } catch {
    return {
      ok: false,
      message: language === "ko"
        ? `지뢰 수는 1 이상 ${board.width * board.height - 1} 이하여야 합니다.`
        : `Mines must be between 1 and ${board.width * board.height - 1}.`,
    };
  }
  if (settings.autoStartEnabled) {
    if (!Number.isInteger(settings.targetSafeCount) || settings.targetSafeCount < 1 || settings.targetSafeCount > 20) {
      return {
        ok: false,
        message: language === "ko"
          ? "목표 확정 안전 칸 수 K는 1–20의 정수여야 합니다."
          : "Safe target K must be an integer from 1 to 20.",
      };
    }
    if (!Number.isInteger(settings.clickLimit) || settings.clickLimit < 1 || settings.clickLimit > 20) {
      return {
        ok: false,
        message: language === "ko"
          ? "자동 클릭 상한 A는 1–20의 정수여야 합니다."
          : "Auto-click limit A must be an integer from 1 to 20.",
      };
    }
  }
  const config: GameConfig = settings.autoStartEnabled
    ? {
        width: board.width,
        height: board.height,
        mines: board.mines,
        startMode: "auto",
        autoStart: {
          targetSafeCount: settings.targetSafeCount,
          clickLimit: settings.clickLimit,
        },
      }
    : {
        width: board.width,
        height: board.height,
        mines: board.mines,
        startMode: "classic",
        autoStart: null,
      };
  return { ok: true, settings, config };
}

export function boardFor(settings: UserSettings): BoardPreset {
  if (settings.difficulty === "custom") {
    return {
      label: "사용자 정의",
      width: settings.customWidth,
      height: settings.customHeight,
      mines: settings.customMines,
    };
  }
  return PRESETS[settings.difficulty];
}

export function validateDimensions(width: number, height: number, language: Language = "ko"): string | null {
  if (!Number.isInteger(width) || width < 2 || width > 40) {
    return language === "ko" ? "가로는 2–40의 정수여야 합니다." : "Width must be an integer from 2 to 40.";
  }
  if (!Number.isInteger(height) || height < 2 || height > 40) {
    return language === "ko" ? "세로는 2–40의 정수여야 합니다." : "Height must be an integer from 2 to 40.";
  }
  if (width * height > 1200) {
    return language === "ko" ? "보드는 최대 1,200칸이어야 합니다." : "A board can have at most 1,200 cells.";
  }
  return null;
}

export function describeConfig(config: GameConfig, language: Language = "ko"): string {
  if (language === "en") {
    const start = config.startMode === "auto"
      ? `Auto-start · K ${config.autoStart.targetSafeCount} / A ${config.autoStart.clickLimit}`
      : "Classic";
    const mineLabel = config.mines === 1 ? "mine" : "mines";
    return `${config.width}×${config.height} / ${config.mines} ${mineLabel} · ${start}`;
  }
  const start = config.startMode === "auto"
    ? `자동 시작 · K ${config.autoStart.targetSafeCount} / A ${config.autoStart.clickLimit}`
    : "클래식";
  return `${config.width}×${config.height} / 지뢰 ${config.mines} · ${start}`;
}
