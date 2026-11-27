import {
  applyHintReveal,
  createGame,
  elapsedMs,
  isFinished,
  isPaused,
  pauseGame,
  primaryAction,
  resumeGame,
  revealTile,
  toGameView,
  toPlayerSnapshot,
  toggleFlag,
  type Game,
  type GameConfig,
  type MineReviewKind,
  type StartReport,
} from "../domain/game.js";
import type { Coord } from "../domain/grid.js";
import { countRevealed } from "../domain/open.js";
import { deriveStreamSeed, initialRngState, type RngState } from "../domain/rng.js";
import { createSolverClient } from "../adapters/workerClient.js";
import {
  highScoreConfigKey,
  loadHighScores,
  rankHighScores,
  saveHighScores,
  scoreEfficiency,
  sortHighScores,
  type HighScore,
  type HighScoreBoardConfig,
  type HighScoreSort,
  type HighScoreStorage,
} from "../adapters/highScores.js";
import { remainingThreeBV, totalThreeBV } from "../metrics/threeBV.js";
import { decideHint, type HintDecision, type HintUnavailableReason } from "../assist/hint.js";
import { eligibleCandidates, hasObviousSafeNeighbor } from "../assist/candidates.js";
import { findObviousMineGuard } from "../assist/mineGuard.js";
import { runAutoStart } from "../assist/autostart.js";
import { solverInputFromSnapshot } from "../solver/snapshot.js";
import type { SolveResult } from "../solver/types.js";
import { buildHintExplanation, type HintExplanation } from "./hintExplanation.js";
import {
  DEFAULT_SETTINGS,
  PRESETS,
  describeConfig,
  validateSettings,
  type Difficulty,
  type UserSettings,
} from "../settings.js";
import { createGameId, createSeed, monotonicNow, utcNowIso } from "../app/effects.js";
import { TileSound, type TileSoundCue } from "./tileSound.js";
import { BackgroundMusic } from "./backgroundMusic.js";
import { activeMusicPhase } from "./musicPhase.js";
import { translate, type Language, type MessageId } from "./i18n.js";

type Tone = "neutral" | "success" | "warning" | "error";

const HIGH_SCORE_DISPLAY_LIMIT = 5;

interface Notice {
  readonly text: string;
  readonly tone: Tone;
}

interface PendingHint {
  readonly id: string;
  readonly controller: AbortController;
}

interface PendingMineGuard {
  readonly index: number;
  readonly gameId: string;
  readonly revision: number;
}

const SOLVER_WORKER_SOURCE =
  typeof __SOLVER_WORKER_SOURCE__ === "string" ? __SOLVER_WORKER_SOURCE__ : "";
const MAX_CELL_SIZE = 30;
const MIN_CELL_SIZE = 24;
// Keep each activation bounded on large boards; another click can continue the next batch.
const MAX_ENHANCED_HINT_STEPS = 16;

export class MinesweeperApp {
  private language: Language = "ko";
  private settings: UserSettings = { ...DEFAULT_SETTINGS };
  private game: Game;
  private focusedIndex = 0;
  private flagMode = false;
  private notice: Notice | null = null;
  private timer: number | null = null;
  private hintRngState: RngState = 0;
  private hintRequest: PendingHint | null = null;
  private autoRequest: AbortController | null = null;
  private autoStartPending = false;
  private autoStartClicks = 0;
  private readonly tileSound = new TileSound();
  private readonly backgroundMusic = new BackgroundMusic();
  private soundEnabled = true;
  private musicEnabled = true;
  private hintedIndex: number | null = null;
  private hintRelatedIndices: ReadonlySet<number> = new Set();
  private hintExplanation: HintExplanation | null = null;
  private mineGuardEnabled = loadMineGuardPreference();
  private pendingMineGuard: PendingMineGuard | null = null;
  private mineGuardRelatedIndices: ReadonlySet<number> = new Set();
  private requestSequence = 0;
  private readonly solver = createSolverClient(SOLVER_WORKER_SOURCE);
  private readonly root: HTMLElement;
  private readonly board: HTMLElement;
  private readonly boardScroll: HTMLElement;
  private readonly timerValue: HTMLElement;
  private readonly remainingValue: HTMLElement;
  private readonly threeBVValue: HTMLElement;
  private readonly statusValue: HTMLElement;
  private readonly statusLine: HTMLElement;
  private readonly autoReport: HTMLElement;
  private readonly gameMeta: HTMLElement;
  private readonly result: HTMLElement;
  private readonly resultTitle: HTMLElement;
  private readonly resultStats: HTMLElement;
  private readonly victoryDialog: HTMLDialogElement;
  private readonly victoryStats: HTMLElement;
  private shownVictoryGameId: string | null = null;
  private readonly highScoreDialog: HTMLDialogElement;
  private readonly highScoreConfigSelect: HTMLSelectElement;
  private readonly highScoreSortSelect: HTMLSelectElement;
  private readonly noRescueHighScoreList: HTMLOListElement;
  private readonly rescueHighScoreList: HTMLOListElement;
  private readonly highScoreStorageStatus: HTMLElement;
  private readonly highScoreStorage: HighScoreStorage | null;
  private highScores: HighScore[] = [];
  private highScoreStorageAvailable = true;
  private readonly boardResizeObserver: ResizeObserver;
  private readonly hintButton: HTMLButtonElement;
  private readonly soundButton: HTMLButtonElement;
  private readonly musicButton: HTMLButtonElement;
  private readonly languageSelect: HTMLSelectElement;
  private readonly hintExplanationPanel: HTMLElement;
  private readonly hintExplanationSummary: HTMLElement;
  private readonly hintExplanationClues: HTMLElement;
  private readonly flagButton: HTMLButtonElement;
  private readonly pauseButton: HTMLButtonElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly autoStartToggle: HTMLInputElement;
  private readonly enhancedHintToggle: HTMLInputElement;
  private readonly mineGuardToggle: HTMLInputElement;
  private readonly targetSafeInput: HTMLInputElement;
  private readonly clickLimitInput: HTMLInputElement;
  private cellButtons: HTMLButtonElement[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
    this.language = loadLanguagePreference();
    this.root.innerHTML = LAYOUT;
    this.board = mustQuery<HTMLElement>(this.root, "#board");
    this.boardScroll = mustQuery<HTMLElement>(this.root, "#board-scroll");
    this.boardResizeObserver = new ResizeObserver(() => this.scaleBoard());
    this.highScoreStorage = getLocalStorage();
    const storedScores = loadHighScores(this.highScoreStorage);
    this.highScores = [...storedScores.scores];
    this.highScoreStorageAvailable = storedScores.available;
    this.highScoreDialog = mustQuery<HTMLDialogElement>(this.root, "#high-scores-dialog");
    this.highScoreConfigSelect = mustQuery<HTMLSelectElement>(this.root, "#high-score-config");
    this.highScoreSortSelect = mustQuery<HTMLSelectElement>(this.root, "#high-score-sort");
    this.noRescueHighScoreList = mustQuery<HTMLOListElement>(this.root, "#no-rescue-high-score-list");
    this.rescueHighScoreList = mustQuery<HTMLOListElement>(this.root, "#rescue-high-score-list");
    this.highScoreStorageStatus = mustQuery(this.root, "#high-score-storage-status");
    this.timerValue = mustQuery(this.root, "#timer-value");
    this.remainingValue = mustQuery(this.root, "#remaining-value");
    this.threeBVValue = mustQuery(this.root, "#threebv-value");
    this.statusValue = mustQuery(this.root, "#status-value");
    this.statusLine = mustQuery(this.root, "#status-line");
    this.autoReport = mustQuery(this.root, "#auto-start-report");
    this.gameMeta = mustQuery(this.root, "#game-meta");
    this.result = mustQuery(this.root, "#result");
    this.resultTitle = mustQuery(this.root, "#result-title");
    this.resultStats = mustQuery(this.root, "#result-stats");
    this.victoryDialog = mustQuery<HTMLDialogElement>(this.root, "#victory-dialog");
    this.victoryStats = mustQuery(this.root, "#victory-stats");
    this.hintButton = mustQuery(this.root, "#hint-button");
    this.soundButton = mustQuery(this.root, "#sound-button");
    this.musicButton = mustQuery(this.root, "#music-button");
    this.languageSelect = mustQuery(this.root, "#language-select");
    this.hintExplanationPanel = mustQuery(this.root, "#hint-explanation");
    this.hintExplanationSummary = mustQuery(this.root, "#hint-explanation-summary");
    this.hintExplanationClues = mustQuery(this.root, "#hint-explanation-clues");
    this.flagButton = mustQuery(this.root, "#flag-button");
    this.pauseButton = mustQuery(this.root, "#pause-button");
    this.pauseOverlay = mustQuery(this.root, "#board-pause");
    this.autoStartToggle = mustQuery(this.root, "#auto-start-enabled");
    this.enhancedHintToggle = mustQuery(this.root, "#enhanced-hint-enabled");
    this.mineGuardToggle = mustQuery(this.root, "#mine-guard-enabled");
    this.mineGuardToggle.checked = this.mineGuardEnabled;
    this.targetSafeInput = mustQuery(this.root, "#target-safe-count");
    this.clickLimitInput = mustQuery(this.root, "#click-limit");

    this.syncSettingsForm();
    this.game = this.makeGame(this.defaultConfig());
    this.bindControls();
    this.applyStaticTranslations();
    this.buildBoard();
    this.boardResizeObserver.observe(this.boardScroll);
    this.render();
    this.bindLifecycle();
    this.beginAutoStart();
  }

  private t(id: MessageId, values: Readonly<Record<string, string | number>> = {}): string {
    return translate(this.language, id, values);
  }

  private applyStaticTranslations(): void {
    this.languageSelect.value = this.language;
    document.documentElement.lang = this.language;
    document.title = this.t("page.title");
    for (const element of this.root.querySelectorAll<HTMLElement>("[data-i18n]")) {
      const id = element.dataset.i18n as MessageId | undefined;
      if (id !== undefined) element.textContent = this.t(id);
    }
    for (const element of this.root.querySelectorAll<HTMLElement>("[data-i18n-aria-label]")) {
      const id = element.dataset.i18nAriaLabel as MessageId | undefined;
      if (id !== undefined) element.setAttribute("aria-label", this.t(id));
    }
  }

  private setLanguage(language: Language): void {
    if (this.language === language) return;
    this.language = language;
    this.notice = null;
    saveLanguagePreference(language);
    this.applyStaticTranslations();
    this.render();
    if (this.highScoreDialog.open) this.renderHighScores();
  }

  private defaultConfig(): GameConfig {
    const validation = validateSettings(this.settings, this.language);
    if (!validation.ok) {
      throw new Error(`invalid default settings: ${validation.message}`);
    }
    return validation.config;
  }

  private makeGame(config: GameConfig): Game {
    const seed = createSeed();
    this.hintRngState = initialRngState(deriveStreamSeed(seed, "hint"));
    return createGame({
      gameId: createGameId(),
      seed,
      config,
    });
  }

  private syncSettingsForm(): void {
    this.autoStartToggle.checked = this.settings.autoStartEnabled;
    this.targetSafeInput.value = String(this.settings.targetSafeCount);
    this.clickLimitInput.value = String(this.settings.clickLimit);
  }

  private bindControls(): void {
    mustQuery<HTMLButtonElement>(this.root, "#new-game").addEventListener("click", () => {
      this.startNewGameFromControls();
    });
    mustQuery<HTMLButtonElement>(this.root, "#new-game-result").addEventListener("click", () => {
      this.startNewGameFromControls();
    });
    mustQuery<HTMLButtonElement>(this.root, "#high-scores-button").addEventListener("click", () => {
      this.showHighScores();
    });
    mustQuery<HTMLButtonElement>(this.root, "#high-scores-result").addEventListener("click", () => {
      this.showHighScores();
    });
    mustQuery<HTMLButtonElement>(this.root, "#high-scores-close").addEventListener("click", () => {
      this.highScoreDialog.close();
    });
    mustQuery<HTMLButtonElement>(this.root, "#victory-close").addEventListener("click", () => {
      this.victoryDialog.close();
    });
    mustQuery<HTMLButtonElement>(this.root, "#victory-new-game").addEventListener("click", () => {
      this.victoryDialog.close();
      this.startNewGameFromControls();
    });
    mustQuery<HTMLButtonElement>(this.root, "#victory-high-scores").addEventListener("click", () => {
      this.victoryDialog.close();
      this.showHighScores();
    });
    this.victoryDialog.addEventListener("click", (event) => {
      if (event.target === this.victoryDialog) this.victoryDialog.close();
    });
    this.highScoreConfigSelect.addEventListener("change", () => this.renderHighScores());
    this.highScoreSortSelect.addEventListener("change", () => this.renderHighScores());
    this.languageSelect.addEventListener("change", () => {
      const value = this.languageSelect.value;
      if (value === "ko" || value === "en") this.setLanguage(value);
    });
    this.pauseButton.addEventListener("click", () => this.togglePause());
    this.enhancedHintToggle.addEventListener("change", () => this.renderInfo());
    this.mineGuardToggle.addEventListener("change", () => {
      this.mineGuardEnabled = this.mineGuardToggle.checked;
      saveMineGuardPreference(this.mineGuardEnabled);
      // Turning the guard off must also dismiss any pending confirmation/highlight.
      this.clearMineGuard();
      this.updateBoard();
    });
    this.flagButton.addEventListener("click", () => {
      if (this.game.status.kind !== "playing") return;
      this.clearMineGuard();
      this.setFlagMode(!this.flagMode);
      this.updateBoard();
      this.setNotice(
        this.t(this.flagMode ? "notice.touchFlag" : "notice.touchReveal"),
        "neutral",
      );
    });
    mustQuery<HTMLSelectElement>(this.root, "#difficulty").addEventListener("change", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLSelectElement)) return;
      this.syncCustomVisibility(target.value as Difficulty);
      this.setNotice(this.t("notice.settingsNextGame"), "neutral");
    });
    for (const input of this.root.querySelectorAll<HTMLInputElement>(
      "#custom-width, #custom-height, #custom-mines, #auto-start-enabled, #target-safe-count, #click-limit",
    )) {
      input.addEventListener("change", () => {
        this.setNotice(this.t("notice.settingsNextGame"), "neutral");
      });
    }
    this.board.addEventListener("click", (event) => {
      const index = this.cellIndexFromEvent(event);
      if (index === null) return;
      this.handlePrimary(index);
    });
    this.board.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      const index = this.cellIndexFromEvent(event);
      if (index === null) return;
      this.handleFlag(index);
    });
    this.board.addEventListener("keydown", (event) => {
      this.handleBoardKey(event);
    });
    this.board.addEventListener("focusin", (event) => {
      const button = event.target;
      if (!(button instanceof HTMLButtonElement) || !button.classList.contains("cell")) return;
      const index = Number(button.dataset.index);
      if (Number.isInteger(index) && index >= 0 && index < this.cellButtons.length) {
        this.focusedIndex = index;
        this.updateTabStops();
      }
    });
    this.hintButton.addEventListener("click", () => {
      void this.handleHint();
    });
    this.soundButton.addEventListener("click", () => {
      this.soundEnabled = !this.soundEnabled;
      this.tileSound.setEnabled(this.soundEnabled);
      this.soundButton.textContent = this.t(this.soundEnabled ? "button.soundOn" : "button.soundOff");
      this.soundButton.setAttribute("aria-pressed", String(this.soundEnabled));
    });
    this.musicButton.addEventListener("click", () => {
      this.musicEnabled = !this.musicEnabled;
      this.backgroundMusic.setEnabled(this.musicEnabled);
      this.musicButton.textContent = this.t(this.musicEnabled ? "button.musicOn" : "button.musicOff");
      this.musicButton.setAttribute("aria-pressed", String(this.musicEnabled));
    });
    const unlockMusic = (): void => this.backgroundMusic.unlock();
    window.addEventListener("pointerdown", unlockMusic, { capture: true, once: true });
    window.addEventListener("keydown", unlockMusic, { capture: true, once: true });
    mustQuery<HTMLButtonElement>(this.root, "#hint-explanation-close").addEventListener("click", () => {
      this.hintExplanation = null;
      this.hintRelatedIndices = new Set();
      this.updateBoard();
      this.renderHintExplanation();
    });
  }

  private startNewGameFromControls(): void {
    const difficulty = mustQuery<HTMLSelectElement>(this.root, "#difficulty").value as Difficulty;
    const candidate: UserSettings = {
      ...this.settings,
      difficulty,
      customWidth: readInteger(this.root, "#custom-width"),
      customHeight: readInteger(this.root, "#custom-height"),
      customMines: readInteger(this.root, "#custom-mines"),
      autoStartEnabled: this.autoStartToggle.checked,
      targetSafeCount: readInteger(this.root, "#target-safe-count"),
      clickLimit: readInteger(this.root, "#click-limit"),
    };
    const validation = validateSettings(candidate, this.language);
    if (!validation.ok) {
      this.setNotice(validation.message, "error");
      return;
    }
    this.cancelAutoStart();
    this.cancelHintRequest();
    this.stopTimer();
    this.clearMineGuard();
    this.settings = validation.settings;
    this.game = this.makeGame(validation.config);
    this.focusedIndex = 0;
    this.notice = null;
    this.autoStartClicks = 0;
    this.hintedIndex = null;
    this.hintRelatedIndices = new Set();
    this.hintExplanation = null;
    this.setFlagMode(false);
    this.buildBoard();
    this.render();
    this.beginAutoStart();
  }

  private syncCustomVisibility(difficulty: Difficulty): void {
    const fields = mustQuery<HTMLElement>(this.root, "#custom-fields");
    fields.hidden = difficulty !== "custom";
    if (difficulty === "custom") return;
    const preset = PRESETS[difficulty];
    const width = mustQuery<HTMLInputElement>(this.root, "#custom-width");
    const height = mustQuery<HTMLInputElement>(this.root, "#custom-height");
    const mines = mustQuery<HTMLInputElement>(this.root, "#custom-mines");
    width.value = String(preset.width);
    height.value = String(preset.height);
    mines.value = String(preset.mines);
  }

  private buildBoard(): void {
    this.board.textContent = "";
    const width = this.game.config.width;
    const height = this.game.config.height;
    this.board.style.setProperty("--cols", String(width));
    this.scaleBoard();
    this.board.setAttribute("aria-rowcount", String(height));
    this.board.setAttribute("aria-colcount", String(width));
    const buttons: HTMLButtonElement[] = [];
    for (let index = 0; index < width * height; index += 1) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cell closed";
      button.dataset.index = String(index);
      button.setAttribute("role", "gridcell");
      button.setAttribute("aria-rowindex", String(Math.floor(index / width) + 1));
      button.setAttribute("aria-colindex", String((index % width) + 1));
      button.tabIndex = index === 0 ? 0 : -1;
      buttons.push(button);
    }
    this.board.replaceChildren(...buttons);
    this.cellButtons = buttons;
    this.updateBoard();
  }

  private scaleBoard(): void {
    const columns = this.game.config.width;
    const available = this.boardScroll.clientWidth - 12;
    if (available <= 0) return;

    let gap = 3;
    let cell = (available - (columns - 1) * gap) / columns;
    if (cell < MIN_CELL_SIZE) {
      gap = 2;
      cell = (available - (columns - 1) * gap) / columns;
    }
    if (cell < MIN_CELL_SIZE) {
      gap = 1;
      cell = (available - (columns - 1) * gap) / columns;
    }
    // Never shrink below a readable touch target. The board region scrolls instead.
    cell = Math.max(MIN_CELL_SIZE, Math.min(MAX_CELL_SIZE, cell));
    this.board.style.setProperty("--cell", `${cell}px`);
    this.board.style.setProperty("--cell-gap", `${gap}px`);
    this.board.style.setProperty("--cell-font", `${Math.max(11, cell * 0.55)}px`);
  }

  private updateBoard(): void {
    const view = toGameView(this.game);
    const ended = isFinished(this.game);
    const paused = isPaused(this.game);
    const preparing = this.game.status.kind === "preparingAutoStart";
    const review = new Map<number, MineReviewKind>(
      view.mineReview.map((cell) => [cell.index, cell.kind]),
    );
    for (const cell of view.cells) {
      const button = this.cellButtons[cell.index];
      if (button === undefined) continue;
      const row = Math.floor(cell.index / view.width) + 1;
      const col = (cell.index % view.width) + 1;
      const reviewKind = review.get(cell.index);
      let className = "cell";
      let text = "";
      let label = this.t("cell.rowCol", { row, col });
      if (reviewKind === "correctFlag") {
        className += " flagged mine-correct";
        text = "⚑";
        label += this.t("cell.correctFlag");
      } else if (reviewKind === "exploded") {
        className += " open mine exploded";
        text = "✹";
        label += this.t("cell.exploded");
      } else if (reviewKind === "undiscovered") {
        className += " open mine undiscovered";
        text = "✹";
        label += this.t("cell.undiscovered");
      } else if (reviewKind === "wrongFlag") {
        className += " flagged wrong-flag";
        text = "⚑";
        label += this.t("cell.wrongFlag");
      } else if (cell.state === "open") {
        className += " open";
        const adjacent = cell.adjacent ?? 0;
        if (adjacent > 0) {
          className += ` n${adjacent}`;
          text = String(adjacent);
          label += this.t("cell.openNumber", { count: adjacent });
        } else {
          text = "";
          label += this.t("cell.openEmpty");
        }
      } else if (cell.state === "flagged") {
        className += " flagged";
        text = "⚑";
        label += this.t("cell.flag");
        if (this.game.status.kind === "awaitingFirstReveal") {
          label += this.t("cell.noFlagYet");
        }
      } else {
        className += " closed";
        text = "";
        label += this.t("cell.closed");
      }
      if (this.hintedIndex === cell.index) className += " hinted";
      if (this.hintRelatedIndices.has(cell.index)) className += " hint-related";
      if (this.pendingMineGuard?.index === cell.index) className += " mine-guard-target";
      if (this.mineGuardRelatedIndices.has(cell.index)) className += " mine-guard-related";
      button.className = className;
      button.textContent = text;
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-disabled", String(ended || preparing || paused));
      button.tabIndex = cell.index === this.focusedIndex ? 0 : -1;
    }
    this.pauseOverlay.hidden = !paused;
    this.pauseOverlay.setAttribute("aria-hidden", String(!paused));
    // The overlay hides the board visually, but the cells would still expose their open/flagged
    // state through the accessibility tree. Making the board inert keeps pause from being a way to
    // read the position with a screen reader while the clock is stopped.
    this.board.inert = paused;
    this.board.setAttribute("aria-hidden", String(paused));
  }

  private togglePause(): void {
    if (this.game.status.kind !== "playing") return;
    this.clearMineGuard();
    if (isPaused(this.game)) {
      this.game = resumeGame(this.game, monotonicNow());
      this.setNotice(this.t("notice.pausedResume"), "neutral");
    } else {
      this.cancelHintRequest();
      this.game = pauseGame(this.game, monotonicNow());
      this.setNotice(this.t("notice.paused"), "neutral");
    }
    this.syncTimer();
    this.updateBoard();
    this.renderInfo();
  }

  private handlePrimary(index: number): void {
    if (isPaused(this.game)) {
      this.setNotice(this.t("notice.pausedInput"), "warning");
      return;
    }
    if (this.game.status.kind === "preparingAutoStart") {
      this.setNotice(this.t("notice.autoPreparing"), "neutral");
      return;
    }
    if (isFinished(this.game)) return;
    if (this.game.status.kind === "awaitingFirstReveal") {
      this.clearMineGuard();
      const before = this.game;
      const next = revealTile(before, this.coordFromIndex(index), monotonicNow());
      this.commitBoardInput(before, next, this.t("notice.firstRevealOnly"), "reveal");
      return;
    }
    const before = this.game;
    if (this.shouldGuardMineClick(before, index)) {
      const pending = this.pendingMineGuard;
      const samePendingClick = pending !== null
        && pending.gameId === before.gameId
        && pending.revision === before.revision
        && pending.index === index;
      if (samePendingClick) {
        // The second click on the same guarded tile is the explicit escape hatch.
        this.clearMineGuard();
      } else {
        const supporting = findObviousMineGuard(toPlayerSnapshot(before), index);
        if (supporting.length > 0) {
          this.blockObviousMineClick(index, supporting);
          return;
        }
        this.clearMineGuard();
      }
    } else {
      this.clearMineGuard();
    }
    const coord = this.coordFromIndex(index);
    const next = this.flagMode
      ? toggleFlag(before, coord, monotonicNow())
      : primaryAction(before, coord, monotonicNow());
    const openNumber = !this.flagMode
      && before.truth !== null
      && before.revealed[index] === 1;
    this.commitBoardInput(
      before,
      next,
      this.flagMode
        ? this.t("notice.openFlag")
        : this.t("notice.wastedInput"),
      this.flagMode ? "flag" : "reveal",
      openNumber ? this.t("notice.chordMisclick") : undefined,
    );
  }

  private handleFlag(index: number): void {
    if (isPaused(this.game)) {
      this.setNotice(this.t("notice.pausedInput"), "warning");
      return;
    }
    if (this.game.status.kind === "preparingAutoStart") {
      this.setNotice(this.t("notice.autoPreparing"), "neutral");
      return;
    }
    if (isFinished(this.game)) return;
    if (this.game.status.kind !== "playing") {
      this.setNotice(this.t("notice.classicNoFlag"), "warning");
      return;
    }
    this.clearMineGuard();
    const before = this.game;
    const next = toggleFlag(before, this.coordFromIndex(index), monotonicNow());
    this.commitBoardInput(before, next, this.t("notice.openFlag"), "flag");
  }

  private shouldGuardMineClick(game: Game, index: number): boolean {
    if (!this.mineGuardEnabled || this.flagMode || game.status.kind !== "playing") return false;
    if (this.pendingMineGuard !== null && (
      this.pendingMineGuard.gameId !== game.gameId ||
      this.pendingMineGuard.revision !== game.revision
    )) {
      this.clearMineGuard();
    }
    const snapshot = toPlayerSnapshot(game);
    return Number.isInteger(index) && index >= 0 && index < game.config.width * game.config.height
      && !snapshot.revealed.some((tile) => tile.index === index)
      && !snapshot.flags.some((flag) => flag === index);
  }

  private blockObviousMineClick(index: number, supportingClues: readonly number[]): void {
    this.pendingMineGuard = {
      index,
      gameId: this.game.gameId,
      revision: this.game.revision,
    };
    this.mineGuardRelatedIndices = new Set(supportingClues);
    this.tileSound.play("guard");
    this.updateBoard();
    this.setNotice(this.t("notice.mineGuard", {
      row: Math.floor(index / this.game.config.width) + 1,
      col: index % this.game.config.width + 1,
    }), "warning");
  }

  private clearMineGuard(): void {
    this.pendingMineGuard = null;
    this.mineGuardRelatedIndices = new Set();
  }

  private commitBoardInput(
    before: Game,
    next: Game,
    wasteMessage: string,
    actionCue: Extract<TileSoundCue, "flag" | "reveal">,
    misclickMessage?: string,
  ): void {
    const changed =
      next.revision !== before.revision || next.status.kind !== before.status.kind;
    const cancelledHint = changed && this.hintRequest !== null;
    if (changed) {
      this.cancelHintRequest();
      this.hintedIndex = null;
      this.hintRelatedIndices = new Set();
      this.hintExplanation = null;
    }
    this.applyGame(next, actionCue);
    if (!changed) {
      // A chord that cannot run changes no counters; report it as a misclick instead of waste.
      const noInput = next.inputs.total === before.inputs.total;
      if (misclickMessage !== undefined && noInput) {
        this.setNotice(misclickMessage, "neutral");
      } else {
        this.setNotice(wasteMessage, "warning");
      }
    } else if (cancelledHint && this.game.status.kind === "playing") {
      this.setNotice(this.t("notice.hintCancelled"), "neutral");
    }
  }

  private applyGame(
    next: Game,
    actionCue?: Extract<TileSoundCue, "flag" | "reveal">,
  ): void {
    const previousStatus = this.game.status.kind;
    const previousRevision = this.game.revision;
    this.game = next;
    this.syncTimer();
    if (previousStatus !== "won" && next.status.kind === "won") {
      this.tileSound.play("victory");
      this.recordHighScore(next);
    } else if (previousStatus !== "lost" && next.status.kind === "lost") {
      this.tileSound.play("loss");
    } else if (actionCue !== undefined && previousRevision !== next.revision) {
      this.tileSound.play(actionCue);
    }
    this.notice = null;
    this.updateBoard();
    this.renderInfo();
    if (previousStatus !== next.status.kind) {
      if (next.status.kind === "won") {
        this.setNotice(this.t("notice.win"), "success");
      } else if (next.status.kind === "lost") {
        this.setNotice(this.t("notice.loss"), "error");
      } else if (next.status.kind === "autoCleared") {
        this.setNotice(this.t("notice.statusAutoCleared"), "warning");
      }
    }
  }

  private handleBoardKey(event: KeyboardEvent): void {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement) || !target.classList.contains("cell")) return;
    const index = Number(target.dataset.index);
    if (!Number.isInteger(index) || index < 0 || index >= this.cellButtons.length) return;
    const width = this.game.config.width;
    const height = this.game.config.height;
    const row = Math.floor(index / width);
    const col = index % width;
    let nextRow = row;
    let nextCol = col;
    switch (event.key) {
      case "ArrowUp":
        nextRow = Math.max(0, row - 1);
        break;
      case "ArrowDown":
        nextRow = Math.min(height - 1, row + 1);
        break;
      case "ArrowLeft":
        nextCol = Math.max(0, col - 1);
        break;
      case "ArrowRight":
        nextCol = Math.min(width - 1, col + 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (event.repeat) return;
        this.handlePrimary(index);
        return;
      case "f":
      case "F":
        event.preventDefault();
        if (event.repeat) return;
        this.handleFlag(index);
        return;
      default:
        return;
    }
    event.preventDefault();
    const next = nextRow * width + nextCol;
    if (next !== index) this.focusCell(next);
  }

  private focusCell(index: number): void {
    this.focusedIndex = index;
    this.updateTabStops();
    const button = this.cellButtons[index];
    button?.focus();
  }

  private updateTabStops(): void {
    for (let index = 0; index < this.cellButtons.length; index += 1) {
      const button = this.cellButtons[index];
      if (button !== undefined) {
        button.tabIndex = index === this.focusedIndex ? 0 : -1;
      }
    }
  }

  private render(): void {
    this.updateBoard();
    this.renderInfo();
  }

  private renderInfo(): void {
    const config = this.game.config;
    this.gameMeta.textContent = describeConfig(config, this.language);
    this.timerValue.textContent = formatElapsed(elapsedMs(this.game, monotonicNow()));
    const flagCount = this.game.flags.reduce((total, value) => total + value, 0);
    this.remainingValue.textContent = String(config.mines - flagCount);
    const threeBV = this.game.truth === null ? null : totalThreeBV(this.game.truth);
    this.threeBVValue.textContent = threeBV === null ? "—" : String(threeBV);
    this.threeBVValue.title = threeBV === null
      ? this.t("threeBV.classicTitle")
      : this.t("threeBV.description");
    const paused = isPaused(this.game);
    this.statusValue.textContent = this.autoStartPending
      ? this.t("status.autoPreparing")
      : paused
        ? this.t("status.paused")
        : statusLabel(this.game, this.language);
    const playing = this.game.status.kind === "playing";
    const hintPending = this.hintRequest !== null;
    this.hintButton.disabled = !playing || hintPending || paused;
    this.hintButton.textContent = hintPending ? this.t("button.hintPending") : this.t("button.hint");
    if ((!playing || paused) && this.flagMode) this.setFlagMode(false);
    this.flagButton.disabled = !playing || paused;
    this.flagButton.title = paused
      ? this.t("pause.flagTitle")
      : playing
        ? this.t("pause.flagActiveTitle")
        : this.t("pause.flagUnavailableTitle");
    this.pauseButton.disabled = !playing || this.autoStartPending;
    this.pauseButton.textContent = this.t(paused ? "button.resume" : "button.pause");
    this.pauseButton.setAttribute("aria-pressed", String(paused));
    this.pauseButton.title = paused
      ? this.t("pause.resumeTitle")
      : this.t("pause.pauseTitle");
    this.hintButton.title = hintPending
      ? this.t("hint.pendingTitle")
      : this.game.status.kind !== "playing"
        ? this.t("hint.unavailableTitle")
        : this.solver.sourceAvailable
          ? this.t("hint.proofTitle")
          : this.t("hint.workerUnavailableTitle");
    this.soundButton.textContent = this.t(this.soundEnabled ? "button.soundOn" : "button.soundOff");
    this.musicButton.textContent = this.t(this.musicEnabled ? "button.musicOn" : "button.musicOff");
    this.syncMusic();
    this.renderNotice();
    this.renderAutoStartReport();
    this.renderHintExplanation();
    this.renderResult();
  }

  private syncMusic(): void {
    this.backgroundMusic.setPhase(activeMusicPhase(this.game));
  }

  private renderNotice(): void {
    const text = this.notice?.text ?? guidanceFor(this.game, this.language);
    const tone = this.notice?.tone ?? "neutral";
    if (this.statusLine.dataset.tone !== tone) this.statusLine.dataset.tone = tone;
    if (this.statusLine.textContent !== text) this.statusLine.textContent = text;
  }

  private setNotice(text: string, tone: Tone): void {
    this.notice = { text, tone };
    this.renderNotice();
  }

  private setFlagMode(enabled: boolean): void {
    this.flagMode = enabled;
    this.flagButton.setAttribute("aria-pressed", String(enabled));
    this.flagButton.textContent = this.t(enabled ? "button.flagOn" : "button.flagOff");
  }

  private renderAutoStartReport(): void {
    if (this.autoStartPending) {
      this.autoReport.hidden = false;
      this.autoReport.dataset.tone = "neutral";
      const text = this.t("auto.progress", {
        clicks: this.autoStartClicks,
        opened: countRevealed(this.game.revealed),
      });
      if (this.autoReport.textContent !== text) this.autoReport.textContent = text;
      return;
    }
    const report = this.game.autoStart;
    if (report === null) {
      this.autoReport.hidden = true;
      if (this.autoReport.textContent !== "") this.autoReport.textContent = "";
      return;
    }
    this.autoReport.hidden = false;
    this.autoReport.dataset.tone = report.halt.kind === "analysisUnavailable" ? "warning" : "neutral";
    const text = describeStartReport(report, this.language);
    if (this.autoReport.textContent !== text) this.autoReport.textContent = text;
  }

  private renderHintExplanation(): void {
    const explanation = this.hintExplanation;
    this.hintExplanationPanel.hidden = explanation === null;
    if (explanation === null) return;

    const row = Math.floor(explanation.index / explanation.width) + 1;
    const col = (explanation.index % explanation.width) + 1;
    this.hintExplanationSummary.textContent = explanation.outcome === "complete"
      ? this.t("hint.explainComplete", { row, col })
      : this.t("hint.explainIncomplete", { row, col });

    const clues = explanation.relatedClues.map((clue) =>
      this.t("hint.clue", {
        row: Math.floor(clue.index / explanation.width) + 1,
        col: (clue.index % explanation.width) + 1,
        count: clue.adjacent,
      }),
    );
    const context = clues.length === 0
      ? this.t("hint.noNearbyClues")
      : this.t("hint.nearbyClues", { clues: clues.join(" · ") });
    this.hintExplanationClues.textContent = this.t("hint.totalMines", {
      count: explanation.totalMines,
      context,
    });
  }

  private renderResult(): void {
    if (!isFinished(this.game)) {
      this.result.hidden = true;
      return;
    }
    this.result.hidden = false;
    if (this.game.status.kind === "won") {
      this.resultTitle.textContent = this.t("result.win");
    } else if (this.game.status.kind === "lost") {
      this.resultTitle.textContent = this.t("result.loss");
    } else {
      this.resultTitle.textContent = this.t("result.autoCleared");
    }
    const items: Array<[string, string]> = [];
    if (this.game.status.kind === "autoCleared") {
      items.push([this.t("result.label.autoStart"), this.t("result.autoStart")]);
      items.push([this.t("result.label.record"), this.t("result.notRecorded")]);
    } else {
      items.push([this.t("result.label.time"), formatElapsed(elapsedMs(this.game, monotonicNow()))]);
      items.push([
        this.t("result.label.inputs"),
        this.t("result.inputs", {
          total: this.game.inputs.total,
          valid: this.game.inputs.valid,
          wasted: this.game.inputs.wasted,
        }),
      ]);
      items.push([
        this.t("result.label.hints"),
        this.t("result.hints", { deduced: this.game.hints.deduced, rescue: this.game.hints.rescue }),
      ]);
      const threeBV = this.threeBVTotal();
      if (threeBV !== null) {
        const remaining = this.startRemainingThreeBV();
        items.push([
          this.t("result.label.threeBV"),
          this.game.config.startMode === "auto" && remaining !== null
            ? this.t("result.threeBV", { total: threeBV, remaining })
            : String(threeBV),
        ]);
        if (this.game.status.kind === "won") {
          const efficiency = this.efficiencyOf(this.game.inputs.total);
          if (efficiency !== null) {
            items.push([this.t("result.efficiency"), formatEfficiency(efficiency)]);
          }
        }
      }
      if (this.game.status.kind === "won" && this.game.startedAt === null) {
        items.push([this.t("result.label.record"), this.t("result.untimed")]);
      }
    }
    const mineReview = this.mineReviewSummary();
    if (mineReview !== null) items.push([this.t("result.label.mineReview"), mineReview]);
    items.push([
      this.t("result.label.board"),
      this.t("result.board", {
        width: this.game.config.width,
        height: this.game.config.height,
        mines: this.game.config.mines,
        mineLabel: this.game.config.mines === 1 ? "mine" : "mines",
      }),
    ]);
    this.renderStats(this.resultStats, items);
    if (this.game.status.kind === "won") {
      this.renderStats(this.victoryStats, items);
      if (this.shownVictoryGameId !== this.game.gameId) {
        this.shownVictoryGameId = this.game.gameId;
        this.victoryDialog.showModal();
      }
    }
  }

  private renderStats(target: HTMLElement, items: readonly (readonly [string, string])[]): void {
    target.replaceChildren(
      ...items.map(([label, value]) => {
        const wrapper = document.createElement("div");
        wrapper.className = "stat";
        const dt = document.createElement("dt");
        dt.textContent = label;
        const dd = document.createElement("dd");
        dd.textContent = value;
        wrapper.append(dt, dd);
        return wrapper;
      }),
    );
  }

  private threeBVTotal(): number | null {
    return this.game.truth === null ? null : totalThreeBV(this.game.truth);
  }

  private startRemainingThreeBV(): number | null {
    const truth = this.game.truth;
    const baseline = this.game.baseline;
    if (truth === null || baseline === null) return null;
    const revealed = new Uint8Array(truth.grid.count);
    for (const tile of baseline.revealed) revealed[tile.index] = 1;
    return remainingThreeBV(truth, revealed);
  }

  private efficiencyOf(inputs: number): number | null {
    if (inputs <= 0) return null;
    const numerator =
      this.game.config.startMode === "auto" ? this.startRemainingThreeBV() : this.threeBVTotal();
    return numerator === null ? null : numerator / inputs;
  }

  private mineReviewSummary(): string | null {
    const review = toGameView(this.game).mineReview;
    if (review.length === 0 && !isFinished(this.game)) return null;
    const count = (kind: MineReviewKind): number =>
      review.filter((cell) => cell.kind === kind).length;
    const parts = [
      this.t("mineReview.correct", { count: count("correctFlag") }),
      this.t("mineReview.exploded", { count: count("exploded") }),
      this.t("mineReview.undiscovered", { count: count("undiscovered") }),
    ];
    const wrongFlags = count("wrongFlag");
    if (wrongFlags > 0) parts.push(this.t("mineReview.wrong", { count: wrongFlags }));
    return parts.join(" · ");
  }

  private recordHighScore(game: Game): void {
    if (game.startedAt === null) return;
    const remainingThreeBV = this.startRemainingThreeBV();
    const score: HighScore = {
      wonAt: utcNowIso(),
      elapsedMs: elapsedMs(game, monotonicNow()),
      width: game.config.width,
      height: game.config.height,
      mines: game.config.mines,
      startMode: game.config.startMode,
      autoStartSettings: game.config.autoStart,
      autoClicks: game.autoStart?.autoClicks.length ?? 0,
      deducedHints: game.hints.deduced,
      rescueHints: game.hints.rescue,
      ...(game.truth === null ? {} : { threeBV: totalThreeBV(game.truth) }),
      ...(remainingThreeBV === null ? {} : { remainingThreeBV }),
      inputs: game.inputs.total,
    };
    this.highScores = rankHighScores([...this.highScores, score]);
    if (this.highScoreStorageAvailable) {
      this.highScoreStorageAvailable = saveHighScores(this.highScoreStorage, this.highScores);
    }
  }

  private showHighScores(): void {
    this.renderHighScores();
    if (!this.highScoreDialog.open) this.highScoreDialog.showModal();
  }

  private renderHighScores(): void {
    this.highScoreStorageStatus.textContent = this.t(
      this.highScoreStorageAvailable ? "highScores.storageAvailable" : "highScores.storageUnavailable",
    );

    const configurations = new Map<string, HighScoreBoardConfig>();
    for (const score of this.highScores) {
      configurations.set(highScoreConfigKey(score), {
        width: score.width,
        height: score.height,
        mines: score.mines,
        startMode: score.startMode,
        ...(score.autoStartSettings === undefined
          ? {}
          : { autoStartSettings: score.autoStartSettings }),
      });
    }
    const currentConfig: HighScoreBoardConfig = {
      width: this.game.config.width,
      height: this.game.config.height,
      mines: this.game.config.mines,
      startMode: this.game.config.startMode,
      autoStartSettings: this.game.config.autoStart,
    };
    configurations.set(highScoreConfigKey(currentConfig), currentConfig);

    const previousConfig = this.highScoreConfigSelect.value;
    const options = [...configurations.entries()].sort((left, right) => {
      const leftConfig = left[1];
      const rightConfig = right[1];
      return leftConfig.width - rightConfig.width ||
        leftConfig.height - rightConfig.height ||
        leftConfig.mines - rightConfig.mines ||
        leftConfig.startMode.localeCompare(rightConfig.startMode) ||
        (leftConfig.autoStartSettings?.targetSafeCount ?? 0) -
          (rightConfig.autoStartSettings?.targetSafeCount ?? 0) ||
        (leftConfig.autoStartSettings?.clickLimit ?? 0) -
          (rightConfig.autoStartSettings?.clickLimit ?? 0);
    });
    this.highScoreConfigSelect.replaceChildren(
      ...options.map(([key, config]) => {
        const option = document.createElement("option");
        option.value = key;
        const mode = config.startMode === "auto"
          ? this.t("mode.auto", {
              target: config.autoStartSettings?.targetSafeCount ?? "?",
              limit: config.autoStartSettings?.clickLimit ?? "?",
            })
          : this.t("mode.classic");
        option.textContent = this.t("score.config", {
          width: config.width,
          height: config.height,
          mines: config.mines,
          mineLabel: config.mines === 1 ? "mine" : "mines",
          mode,
        });
        return option;
      }),
    );
    const currentKey = highScoreConfigKey(currentConfig);
    const hasCurrentScores = this.highScores.some((score) => highScoreConfigKey(score) === currentKey);
    const mostRecentScoreKey = this.highScores[0] === undefined
      ? currentKey
      : highScoreConfigKey(this.highScores[0]);
    this.highScoreConfigSelect.value = options.some(([key]) => key === previousConfig)
      ? previousConfig
      : hasCurrentScores ? currentKey : mostRecentScoreKey;

    const selectedScores = this.highScores.filter(
      (score) => highScoreConfigKey(score) === this.highScoreConfigSelect.value,
    );
    const sort = this.highScoreSortSelect.value as HighScoreSort;
    this.renderHighScoreTrack(
      this.noRescueHighScoreList,
      sortHighScores(selectedScores.filter((score) => score.rescueHints === 0), sort).slice(
        0,
        HIGH_SCORE_DISPLAY_LIMIT,
      ),
      this.t("highScores.emptyNoRescue"),
      sort,
    );
    this.renderHighScoreTrack(
      this.rescueHighScoreList,
      sortHighScores(selectedScores.filter((score) => score.rescueHints > 0), sort).slice(
        0,
        HIGH_SCORE_DISPLAY_LIMIT,
      ),
      this.t("highScores.emptyRescue"),
      sort,
    );
  }

  private renderHighScoreTrack(
    list: HTMLOListElement,
    scores: readonly HighScore[],
    emptyMessage: string,
    sort: HighScoreSort,
  ): void {
    if (scores.length === 0) {
      const empty = document.createElement("li");
      empty.textContent = emptyMessage;
      list.replaceChildren(empty);
      return;
    }

    list.replaceChildren(
      ...scores.map((score, index) => {
        const item = document.createElement("li");
        const heading = document.createElement("strong");
        heading.textContent = `${index + 1}. ${scoreHeading(score, sort, this.language)}`;
        const details = document.createElement("span");
        const mode = score.startMode === "auto"
          ? this.t("mode.auto", {
              target: score.autoStartSettings?.targetSafeCount ?? "?",
              limit: score.autoStartSettings?.clickLimit ?? "?",
            })
          : this.t("mode.classic");
        const efficiency = scoreEfficiency(score);
        const threeBV = score.threeBV === undefined
          ? this.t("score.threeBV")
          : score.startMode === "auto" && score.remainingThreeBV !== undefined
            ? this.t("score.threeBVRemaining", {
                total: score.threeBV,
                remaining: score.remainingThreeBV,
              })
            : this.t("score.threeBVTotal", { total: score.threeBV });
        details.textContent = this.t("score.details", {
          config: this.t("score.config", {
            width: score.width,
            height: score.height,
            mines: score.mines,
            mineLabel: score.mines === 1 ? "mine" : "mines",
            mode,
          }),
          threeBV,
          efficiency: efficiency === null ? "—" : formatEfficiency(efficiency),
          inputs: score.inputs ?? "—",
          clicks: score.autoClicks,
          deduced: score.deducedHints,
          rescue: score.rescueHints,
        });
        const date = document.createElement("time");
        date.dateTime = score.wonAt;
        date.textContent = new Date(score.wonAt).toLocaleString(this.language === "ko" ? "ko-KR" : "en-US");
        item.append(heading, details, date);
        return item;
      }),
    );
  }

  private beginAutoStart(): void {
    if (this.game.status.kind !== "preparingAutoStart") return;
    const started = this.game;
    const controller = new AbortController();
    this.autoRequest = controller;
    this.autoStartPending = true;
    this.autoStartClicks = 0;
    this.renderInfo();

    void runAutoStart(started, {
      solve: async (snapshot, identity) => {
        const result = await this.solver.solve(
          {
            gameId: identity.gameId,
            boardRevision: identity.revision,
            requestId: this.nextRequestId("auto"),
            input: solverInputFromSnapshot(snapshot),
          },
          controller.signal,
        );
        if (result.kind === "ok") return result.result;
        throw new Error(
          result.kind === "error" ? result.message : this.t("auto.workerCancelled"),
        );
      },
      isCancelled: () => controller.signal.aborted || this.game.gameId !== started.gameId,
      onProgress: (progress) => {
        if (controller.signal.aborted || this.game.gameId !== started.gameId) return;
        this.game = progress;
        this.autoStartClicks += 1;
        this.updateBoard();
        this.renderInfo();
      },
    })
      .then((result) => {
        if (this.autoRequest !== controller || controller.signal.aborted) return;
        this.autoRequest = null;
        this.autoStartPending = false;
        if (this.game.gameId !== started.gameId) return;
        if (result.report === null) {
          this.setNotice(
            result.error ?? this.t("auto.failed"),
            "error",
          );
          this.renderInfo();
          return;
        }
        this.applyGame(result.game);
        this.announceAutoStart(result.report, result.error);
      })
      .catch((error: unknown) => {
        if (this.autoRequest !== controller) return;
        this.autoRequest = null;
        this.autoStartPending = false;
        if (controller.signal.aborted) return;
        this.setNotice(
          error instanceof Error ? error.message : this.t("auto.error"),
          "error",
        );
        this.renderInfo();
      });
  }

  private announceAutoStart(report: StartReport, error: string | null): void {
    const clicks = report.autoClicks.length;
    const opened = report.openedByAuto;
    switch (report.halt.kind) {
      case "targetReached":
        this.setNotice(
          this.t("notice.autoTarget", {
            safe: report.halt.provenSafeCandidates,
            clicks,
            opened,
            partial: report.halt.analysisComplete ? "" : this.t("auto.partial"),
          }),
          "success",
        );
        return;
      case "clickLimit":
        this.setNotice(
          this.t("notice.autoClickLimit", {
            limit: report.clickLimit,
            safe: report.halt.provenSafeCandidates,
            completion: report.halt.analysisComplete
              ? this.t("auto.searchComplete")
              : this.t("auto.searchUnverified"),
            clicks,
            opened,
          }),
          "warning",
        );
        return;
      case "autoCleared":
        this.setNotice(
          this.t("notice.autoFinished", { clicks }),
          "warning",
        );
        return;
      case "analysisUnavailable":
        this.setNotice(
          this.t("notice.autoUnavailable", {
            error: error ?? this.t("auto.analysisFailed"),
            clicks,
            opened,
          }),
          "warning",
        );
        return;
    }
  }

  private async handleHint(): Promise<void> {
    if (this.hintRequest !== null) return;
    this.clearMineGuard();
    this.updateBoard();
    if (this.game.status.kind === "awaitingFirstReveal") {
      this.setNotice(this.t("hint.classicFirst"), "warning");
      return;
    }
    if (this.game.status.kind !== "playing") {
      this.setNotice(this.t("hint.gameUnavailable"), "warning");
      return;
    }
    const enhanced = this.enhancedHintToggle.checked;
    if (enhanced && hasObviousSafeNeighbor(toPlayerSnapshot(this.game))) {
      this.setNotice(this.t("hint.enhancedAlreadyReady"), "neutral");
      return;
    }
    const controller = new AbortController();
    let appliedHints = 0;
    try {
      while (this.game.status.kind === "playing") {
        if (controller.signal.aborted) return;
        const started = this.game;
        const snapshot = toPlayerSnapshot(started);
        const eligible = eligibleCandidates(snapshot);
        if (eligible.length === 0) {
          this.showHintUnavailable("noEligibleTile");
          return;
        }

        const identity = this.nextRequestId("hint");
        this.hintRequest = { id: identity, controller };
        this.renderInfo();

        let solve: SolveResult | null = null;
        let failure: string | null = null;
        try {
          const result = await this.solver.solve(
            {
              gameId: started.gameId,
              boardRevision: started.revision,
              requestId: identity,
              input: solverInputFromSnapshot(snapshot),
            },
            controller.signal,
          );
          if (result.kind === "ok") {
            solve = result.result;
          } else if (result.kind === "error") {
            failure = result.message;
          }
        } catch (error) {
          failure = error instanceof Error ? error.message : this.t("hint.analysisError");
        }

        if (this.hintRequest?.id !== identity) return;
        if (
          this.game.gameId !== started.gameId ||
          this.game.revision !== started.revision ||
          this.game.status.kind !== "playing"
        ) {
          return;
        }
        if (solve === null) {
          if (enhanced && appliedHints > 0) {
            this.setNotice(
              this.t("hint.enhancedAnalysisError", {
                detail: failure ?? this.t("hint.analysisError"),
              }),
              "warning",
            );
          } else {
            this.showHintUnavailable("analysisError", failure ?? undefined);
          }
          return;
        }

        // Revalidate against the current game. Wasted inputs can update counters without changing
        // the board revision, so applying to the request-start object would erase those counters.
        const current = this.game;
        const decision = decideHint({
          eligible,
          solve,
          rngState: this.hintRngState,
          isActuallySafe: (index) => {
            const truth = current.truth;
            return truth !== null && truth.mines[index] !== 1;
          },
        });
        if (
          enhanced && appliedHints > 0 &&
          decision.kind === "unavailable"
        ) {
          if (decision.reason === "noSafeEligibleTile") {
            this.setNotice(this.t("hint.enhancedNoSafe"), "neutral");
            return;
          }
          if (decision.reason === "incomplete") {
            this.setNotice(this.t("hint.enhancedIncomplete"), "warning");
            return;
          }
          this.setNotice(
            this.t("hint.enhancedAnalysisError", { detail: this.t("hint.analysisError") }),
            "warning",
          );
          return;
        }
        if (enhanced && appliedHints > 0 && decision.kind === "inconsistent") {
          this.setNotice(this.t("hint.enhancedInconsistent"), "error");
          return;
        }
        if (!this.applyHintDecision(current, decision, solve)) return;

        appliedHints += 1;
        if (!enhanced || this.game.status.kind !== "playing") return;
        if (!this.enhancedHintToggle.checked) return;
        if (hasObviousSafeNeighbor(toPlayerSnapshot(this.game))) {
          this.setNotice(this.t("hint.enhancedReady"), "success");
          return;
        }
        if (appliedHints >= MAX_ENHANCED_HINT_STEPS) {
          this.setNotice(
            this.t("hint.enhancedLimit", { count: MAX_ENHANCED_HINT_STEPS }),
            "neutral",
          );
          return;
        }
      }
    } finally {
      if (this.hintRequest?.controller === controller) {
        this.hintRequest = null;
        this.renderInfo();
      }
    }
  }

  private applyHintDecision(current: Game, decision: HintDecision, solve: SolveResult): boolean {
    if (decision.kind === "unavailable") {
      this.showHintUnavailable(decision.reason);
      return false;
    }
    if (decision.kind === "inconsistent") {
      this.setNotice(
        this.t("hint.inconsistent"),
        "error",
      );
      this.renderInfo();
      return false;
    }

    const beforeOpened = countRevealed(current.revealed);
    const next = applyHintReveal(
      current,
      this.coordFromIndex(decision.index),
      monotonicNow(),
      decision.kind,
    );
    if (next === current) {
      this.setNotice(
        this.t("hint.internalSafety"),
        "error",
      );
      this.renderInfo();
      return false;
    }

    this.hintRngState = decision.rngState;
    this.hintedIndex = decision.index;
    if (decision.kind === "deduced") {
      const snapshot = toPlayerSnapshot(current);
      const outcome = solve.outcome === "incomplete" ? "incomplete" : "complete";
      this.hintExplanation = buildHintExplanation(snapshot, decision.index, outcome);
      this.hintRelatedIndices = new Set([
        decision.index,
        ...this.hintExplanation.relatedClues.map((clue) => clue.index),
      ]);
    } else {
      this.hintExplanation = null;
      this.hintRelatedIndices = new Set();
    }
    const row = Math.floor(decision.index / current.config.width) + 1;
    const col = (decision.index % current.config.width) + 1;
    const opened = countRevealed(next.revealed) - beforeOpened;
    const cascade = opened > 1 ? this.t("hint.cascade", { count: opened }) : "";
    this.applyGame(next, "reveal");
    const message = decision.kind === "deduced"
      ? this.t("hint.deduced", { row, col, cascade })
      : this.t("hint.rescue", { row, col, cascade });
    if (next.status.kind === "won") {
      this.setNotice(`${message}${this.t("hint.winSuffix")}`, "success");
    } else {
      this.setNotice(message, decision.kind === "deduced" ? "success" : "warning");
    }
    return true;
  }

  private showHintUnavailable(reason: HintUnavailableReason, detail?: string): void {
    const messages: Record<HintUnavailableReason, string> = {
      noEligibleTile: this.t("hint.noEligible"),
      noSafeEligibleTile: this.t("hint.noSafe"),
      incomplete: this.t("hint.incomplete"),
      analysisError: detail === undefined
        ? this.t("hint.analysisUnavailable")
        : this.t("hint.analysisUnavailableDetail", { detail }),
    };
    this.setNotice(messages[reason], reason === "incomplete" || reason === "analysisError" ? "warning" : "neutral");
    this.renderInfo();
  }

  private nextRequestId(kind: "hint" | "auto"): string {
    this.requestSequence += 1;
    return `${kind}-${this.game.gameId}-${String(this.requestSequence)}`;
  }

  private cancelHintRequest(): void {
    if (this.hintRequest === null) return;
    this.hintRequest.controller.abort();
    this.hintRequest = null;
  }

  private cancelAutoStart(): void {
    if (this.autoRequest !== null) {
      this.autoRequest.abort();
      this.autoRequest = null;
    }
    this.autoStartPending = false;
  }

  private coordFromIndex(index: number): Coord {
    const width = this.game.config.width;
    return { row: Math.floor(index / width), col: index % width };
  }

  private cellIndexFromEvent(event: Event): number | null {
    const target = event.target;
    if (!(target instanceof Element)) return null;
    const button = target.closest<HTMLButtonElement>("button.cell");
    if (button === null || !this.board.contains(button)) return null;
    const index = Number(button.dataset.index);
    if (!Number.isInteger(index) || index < 0 || index >= this.cellButtons.length) {
      return null;
    }
    return index;
  }

  private syncTimer(): void {
    const running =
      this.game.startedAt !== null && !isFinished(this.game) && !isPaused(this.game);
    if (running && this.timer === null) {
      this.timer = window.setInterval(() => {
        this.renderInfo();
      }, 100);
    } else if (!running && this.timer !== null) {
      this.stopTimer();
    }
  }

  private stopTimer(): void {
    if (this.timer === null) return;
    window.clearInterval(this.timer);
    this.timer = null;
  }

  private bindLifecycle(): void {
    window.addEventListener("beforeunload", () => {
      this.stopTimer();
      this.boardResizeObserver.disconnect();
      this.cancelAutoStart();
      this.cancelHintRequest();
      this.solver.dispose();
      this.backgroundMusic.dispose();
    });
  }
}

const LAYOUT = `
  <div class="app-shell">
    <header class="hero">
      <div>
        <h1>Clue by Clue</h1>
        <p data-i18n="app.tagline">오프라인 단일 파일 지뢰찾기. 자동 시작과 정확 CSP 힌트를 사용할 수 있습니다.</p>
      </div>
      <div class="header-controls">
        <label for="language-select"><span data-i18n="language.label">언어</span>
          <select id="language-select" aria-label="언어" data-i18n-aria-label="language.label">
            <option value="ko" data-i18n="language.korean">한국어</option>
            <option value="en">English</option>
          </select>
        </label>
      </div>
    </header>
    <div class="layout">
      <section class="panel board-panel" aria-label="게임" data-i18n-aria-label="board.game">
        <div class="toolbar">
          <button type="button" class="button primary" id="new-game" data-i18n="button.newGame">새 게임</button>
          <button type="button" class="button" id="hint-button" disabled data-i18n="button.hint">힌트</button>
          <button type="button" class="button" id="flag-button" aria-pressed="false" data-i18n="button.flagOff">깃발 모드: 끔</button>
          <button type="button" class="button" id="pause-button" aria-pressed="false" disabled data-i18n="button.pause">일시정지</button>
          <button type="button" class="button" id="sound-button" aria-pressed="true" data-i18n="button.soundOn">효과음: 켬</button>
          <button type="button" class="button" id="music-button" aria-pressed="true" data-i18n="button.musicOn">배경 음악: 켬</button>
          <button type="button" class="button" id="high-scores-button" data-i18n="button.highScores">최고 기록</button>
          <span class="hint-text" id="game-meta"></span>
        </div>
        <div class="metric-strip">
          <div class="metric"><span class="label" data-i18n="metric.time">시간</span><span class="value" id="timer-value">00:00.0</span></div>
          <div class="metric"><span class="label" data-i18n="metric.remaining">남은 지뢰(추정)</span><span class="value" id="remaining-value">0</span></div>
          <div class="metric"><span class="label" data-i18n="metric.threeBV">3BV</span><span class="value" id="threebv-value">—</span></div>
          <div class="metric"><span class="label" data-i18n="metric.status">상태</span><span class="value" id="status-value">대기</span></div>
        </div>
        <p class="status-text" id="status-line" role="status" aria-live="polite"></p>
        <p class="auto-report" id="auto-start-report" role="status" aria-live="polite" hidden></p>
        <div class="board-scroll" id="board-scroll">
          <div class="board-stage">
            <div class="board" id="board" role="grid" aria-label="지뢰찾기 보드" data-i18n-aria-label="board.grid"></div>
            <div class="board-pause" id="board-pause" aria-hidden="true" hidden>
              <strong data-i18n="pause.title">일시정지</strong>
              <span data-i18n="pause.body">보드를 가렸습니다. 계속하기를 누르면 타이머와 판이 이어집니다.</span>
            </div>
          </div>
        </div>
        <p class="legend" data-i18n="legend">좌클릭: 열기/코드 · 우클릭 또는 F: 깃발 · 방향키: 이동 · Enter/Space: 열기/코드</p>
        <section class="hint-explanation" id="hint-explanation" aria-labelledby="hint-explanation-title" aria-live="polite" hidden>
          <div class="dialog-heading">
            <h3 id="hint-explanation-title" data-i18n="hintExplanation.title">이 칸은 왜 안전한가요?</h3>
            <button type="button" class="button" id="hint-explanation-close" data-i18n="button.close">닫기</button>
          </div>
          <p id="hint-explanation-summary"></p>
          <p id="hint-explanation-clues"></p>
        </section>
        <div class="result" id="result" hidden aria-live="polite">
          <h2 id="result-title"></h2>
          <dl class="result-grid" id="result-stats"></dl>
          <div class="toolbar">
            <button type="button" class="button primary" id="new-game-result" data-i18n="button.newGame">새 게임</button>
            <button type="button" class="button" id="high-scores-result" data-i18n="button.highScoresView">최고 기록 보기</button>
          </div>
        </div>
        <dialog id="victory-dialog" class="high-score-dialog victory-dialog" aria-labelledby="victory-title">
          <div class="high-score-content">
            <div class="dialog-heading">
              <h2 id="victory-title" data-i18n="victory.title">🎉 축하합니다!</h2>
              <button type="button" class="button" id="victory-close" data-i18n="button.close">닫기</button>
            </div>
            <p class="victory-message" data-i18n="victory.message">이번 플레이 통계입니다.</p>
            <dl class="result-grid" id="victory-stats"></dl>
            <div class="toolbar">
              <button type="button" class="button primary" id="victory-new-game" data-i18n="button.newGame">새 게임</button>
              <button type="button" class="button" id="victory-high-scores" data-i18n="button.highScoresView">최고 기록 보기</button>
            </div>
          </div>
        </dialog>
      </section>
      <aside class="side">
        <section class="panel section" aria-label="새 판 설정" data-i18n-aria-label="settings.title">
          <h2 id="settings-title" data-i18n="settings.title">새 판 설정</h2>
          <div class="field">
            <label for="difficulty" data-i18n="settings.difficulty">난이도</label>
            <select id="difficulty">
              <option value="beginner" data-i18n="settings.beginner">초급 · 9×9 / 10</option>
              <option value="intermediate" data-i18n="settings.intermediate">중급 · 16×16 / 40</option>
              <option value="expert" selected data-i18n="settings.expert">고급 · 30×16 / 99</option>
              <option value="custom" data-i18n="settings.custom">사용자 정의</option>
            </select>
          </div>
          <div id="custom-fields" class="custom-fields" hidden>
            <div class="inline-fields">
              <div class="field"><label for="custom-width" data-i18n="settings.width">가로 (2–40)</label><input id="custom-width" type="number" min="2" max="40" step="1" value="30" /></div>
              <div class="field"><label for="custom-height" data-i18n="settings.height">세로 (2–40)</label><input id="custom-height" type="number" min="2" max="40" step="1" value="16" /></div>
            </div>
            <div class="field"><label for="custom-mines" data-i18n="settings.mines">지뢰 수</label><input id="custom-mines" type="number" min="1" step="1" value="99" /></div>
          </div>
          <div class="field checkbox-field">
            <label><input id="auto-start-enabled" type="checkbox" checked /> <span data-i18n="settings.autoStart">자동 시작 사용</span></label>
          </div>
          <div class="inline-fields">
            <div class="field"><label for="target-safe-count" data-i18n="settings.targetSafe">목표 안전 K</label><input id="target-safe-count" type="number" min="1" max="20" step="1" value="10" /></div>
            <div class="field"><label for="click-limit" data-i18n="settings.clickLimit">자동 클릭 상한 A</label><input id="click-limit" type="number" min="1" max="20" step="1" value="20" /></div>
          </div>
          <p class="hint-text" data-i18n="settings.note">설정 변경은 다음 판부터 적용됩니다. 사용자 정의는 최대 1,200칸입니다. 자동 시작은 추측 없는 판을 보장하지 않습니다.</p>
        </section>
        <section class="panel section" aria-label="힌트와 조작" data-i18n-aria-label="instructions.title">
          <h2 data-i18n="instructions.title">힌트와 조작</h2>
          <p class="hint-text" data-i18n="instructions.hints">힌트는 열린 칸이나 깃발에 인접한 닫힌 칸 중 공개 숫자로 안전이 증명된 칸을 먼저 엽니다. 확정할 수 없을 때만 완전한 분석 뒤 실제 안전 칸을 구제로 엽니다.</p>
          <p class="hint-text" data-i18n="instructions.mouse">우클릭으로 깃발을 꽂고, 열린 숫자를 다시 누르면 주변을 한 번에 엽니다(코드). 잘못 꽂은 깃발로 코드를 쓰면 패배합니다.</p>
          <p class="hint-text" data-i18n="instructions.touch">터치 기기에서는 ‘깃발 모드’를 켜고 칸을 눌러 깃발을 토글합니다.</p>
          <div class="field checkbox-field">
            <label><input id="enhanced-hint-enabled" type="checkbox" aria-describedby="enhanced-hint-help" /> <span data-i18n="settings.enhancedHint">강화 힌트 반복</span></label>
          </div>
          <p class="hint-text" id="enhanced-hint-help" data-i18n="instructions.enhancedHintHelp">켜면 힌트를 누를 때 숫자와 깃발 수가 맞고 닫힌 칸이 남은 단서를 만날 때까지 반복합니다. 한 번에 최대 16회이며, 깃발이 맞다는 보증은 아닙니다.</p>
          <div class="field checkbox-field">
            <label><input id="mine-guard-enabled" type="checkbox" aria-describedby="mine-guard-help" /> <span data-i18n="settings.mineGuard">지뢰 오클릭 방지</span></label>
          </div>
          <p class="hint-text" id="mine-guard-help" data-i18n="instructions.mineGuardHelp">공개된 숫자로 지뢰임이 분명한 칸은 첫 좌클릭을 막습니다. 우클릭해 깃발을 놓거나 같은 칸을 다시 눌러 열 수 있습니다.</p>
        </section>
      </aside>
    </div>
    <dialog class="high-score-dialog" id="high-scores-dialog" aria-labelledby="high-scores-title">
      <div class="high-score-content">
        <div class="dialog-heading">
          <h2 id="high-scores-title" data-i18n="highScores.title">최고 기록</h2>
          <button type="button" class="button" id="high-scores-close" data-i18n="button.close">닫기</button>
        </div>
        <p class="hint-text" id="high-score-storage-status"></p>
        <div class="inline-fields high-score-filter">
          <div class="field">
            <label for="high-score-config" data-i18n="highScores.configLabel">비교할 보드 설정</label>
            <select id="high-score-config"></select>
          </div>
          <div class="field">
            <label for="high-score-sort" data-i18n="highScores.sortLabel">정렬 기준</label>
            <select id="high-score-sort">
              <option value="time" data-i18n="highScores.sortTime">시간 (빠른 순)</option>
              <option value="threeBV" data-i18n="highScores.sortThreeBV">3BV (높은 순)</option>
              <option value="efficiency" data-i18n="highScores.sortEfficiency">효율 (높은 순)</option>
            </select>
          </div>
        </div>
        <div class="high-score-tracks">
          <section class="high-score-track" aria-labelledby="no-rescue-high-scores-title">
            <h3 id="no-rescue-high-scores-title" data-i18n="highScores.noRescueTitle">구제 힌트 없이 (추론 힌트 허용)</h3>
            <ol class="high-score-list" id="no-rescue-high-score-list"></ol>
          </section>
          <section class="high-score-track" aria-labelledby="rescue-high-scores-title">
            <h3 id="rescue-high-scores-title" data-i18n="highScores.rescueTitle">구제 힌트 사용</h3>
            <ol class="high-score-list" id="rescue-high-score-list"></ol>
          </section>
        </div>
      </div>
    </dialog>
  </div>
`;

const LANGUAGE_STORAGE_KEY = "clue-by-clue.language.v1";
const MINE_GUARD_STORAGE_KEY = "clue-by-clue.mine-guard.v1";

function loadLanguagePreference(): Language {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === "en" ? "en" : "ko";
  } catch {
    return "ko";
  }
}

function saveLanguagePreference(language: Language): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // The language choice is a convenience; keep the current page usable without storage.
  }
}

function loadMineGuardPreference(): boolean {
  try {
    return window.localStorage.getItem(MINE_GUARD_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

function saveMineGuardPreference(enabled: boolean): void {
  try {
    window.localStorage.setItem(MINE_GUARD_STORAGE_KEY, String(enabled));
  } catch {
    // The guard preference is a convenience; keep the current page usable without storage.
  }
}

function getLocalStorage(): HighScoreStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function mustQuery<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (element === null) throw new Error(`missing UI element: ${selector}`);
  return element;
}

function readInteger(root: ParentNode, selector: string): number {
  const input = mustQuery<HTMLInputElement>(root, selector);
  return Number(input.value);
}

function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, ms) / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds - minutes * 60;
  return `${String(minutes).padStart(2, "0")}:${seconds.toFixed(1).padStart(4, "0")}`;
}

function formatEfficiency(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

function scoreHeading(score: HighScore, sort: HighScoreSort, language: Language): string {
  if (sort === "threeBV") {
    return translate(language, "score.headingThreeBV", { value: score.threeBV ?? "—" });
  }
  if (sort === "efficiency") {
    const efficiency = scoreEfficiency(score);
    return translate(language, "score.headingEfficiency", {
      value: efficiency === null ? "—" : formatEfficiency(efficiency),
    });
  }
  return formatElapsed(score.elapsedMs);
}

function describeStartReport(report: StartReport, language: Language): string {
  const clicks = translate(language, "auto.clicks", {
    clicks: report.autoClicks.length,
    opened: report.openedByAuto,
  });
  switch (report.halt.kind) {
    case "targetReached":
      return translate(language, "auto.report.target", {
        safe: report.halt.provenSafeCandidates,
        clicks,
        partial: report.halt.analysisComplete ? "" : translate(language, "auto.partial"),
      });
    case "clickLimit":
      return translate(language, "auto.report.limit", {
        safe: report.halt.provenSafeCandidates,
        clicks,
        partial: report.halt.analysisComplete
          ? ""
          : translate(language, "auto.goalUnverified"),
      });
    case "autoCleared":
      return translate(language, "auto.report.cleared", { clicks });
    case "analysisUnavailable":
      return translate(language, "auto.report.unavailable", { clicks });
  }
}

function statusLabel(game: Game, language: Language): string {
  switch (game.status.kind) {
    case "awaitingFirstReveal":
      return translate(language, "status.awaitingFirst");
    case "preparingAutoStart":
      return translate(language, "status.autoPreparing");
    case "playing":
      return translate(language, "status.playing");
    case "won":
      return translate(language, "status.won");
    case "lost":
      return translate(language, "status.lost");
    case "autoCleared":
      return translate(language, "status.autoCleared");
  }
}

function guidanceFor(game: Game, language: Language): string {
  switch (game.status.kind) {
    case "awaitingFirstReveal":
      return translate(language, "hint.classicFirst");
    case "preparingAutoStart":
      return translate(language, "guidance.preparing");
    case "playing":
      return translate(language, "guidance.playing");
    case "won":
      return translate(language, "guidance.won");
    case "lost":
      return translate(language, "guidance.lost");
    case "autoCleared":
      return translate(language, "guidance.cleared");
  }
}

export function mountMinesweeper(root: HTMLElement): MinesweeperApp {
  return new MinesweeperApp(root);
}

const root = document.getElementById("app");
if (root !== null) {
  mountMinesweeper(root);
}
