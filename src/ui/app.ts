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
import { eligibleCandidates } from "../assist/candidates.js";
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
import { TileSound } from "./tileSound.js";

type Tone = "neutral" | "success" | "warning" | "error";

interface Notice {
  readonly text: string;
  readonly tone: Tone;
}

interface PendingHint {
  readonly id: string;
  readonly controller: AbortController;
}

const SOLVER_WORKER_SOURCE =
  typeof __SOLVER_WORKER_SOURCE__ === "string" ? __SOLVER_WORKER_SOURCE__ : "";
const MAX_CELL_SIZE = 30;
const MIN_CELL_SIZE = 24;

export class MinesweeperApp {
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
  private soundEnabled = true;
  private hintedIndex: number | null = null;
  private hintRelatedIndices: ReadonlySet<number> = new Set();
  private hintExplanation: HintExplanation | null = null;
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
  private readonly hintExplanationPanel: HTMLElement;
  private readonly hintExplanationSummary: HTMLElement;
  private readonly hintExplanationClues: HTMLElement;
  private readonly flagButton: HTMLButtonElement;
  private readonly pauseButton: HTMLButtonElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly autoStartToggle: HTMLInputElement;
  private readonly targetSafeInput: HTMLInputElement;
  private readonly clickLimitInput: HTMLInputElement;
  private cellButtons: HTMLButtonElement[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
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
    this.hintButton = mustQuery(this.root, "#hint-button");
    this.soundButton = mustQuery(this.root, "#sound-button");
    this.hintExplanationPanel = mustQuery(this.root, "#hint-explanation");
    this.hintExplanationSummary = mustQuery(this.root, "#hint-explanation-summary");
    this.hintExplanationClues = mustQuery(this.root, "#hint-explanation-clues");
    this.flagButton = mustQuery(this.root, "#flag-button");
    this.pauseButton = mustQuery(this.root, "#pause-button");
    this.pauseOverlay = mustQuery(this.root, "#board-pause");
    this.autoStartToggle = mustQuery(this.root, "#auto-start-enabled");
    this.targetSafeInput = mustQuery(this.root, "#target-safe-count");
    this.clickLimitInput = mustQuery(this.root, "#click-limit");

    this.syncSettingsForm();
    this.game = this.makeGame(this.defaultConfig());
    this.bindControls();
    this.buildBoard();
    this.boardResizeObserver.observe(this.boardScroll);
    this.render();
    this.bindLifecycle();
    this.beginAutoStart();
  }

  private defaultConfig(): GameConfig {
    const validation = validateSettings(this.settings);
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
    this.highScoreConfigSelect.addEventListener("change", () => this.renderHighScores());
    this.highScoreSortSelect.addEventListener("change", () => this.renderHighScores());
    this.pauseButton.addEventListener("click", () => this.togglePause());
    this.flagButton.addEventListener("click", () => {
      if (this.game.status.kind !== "playing") return;
      this.setFlagMode(!this.flagMode);
      this.setNotice(
        this.flagMode ? "터치/클릭이 깃발을 토글합니다." : "터치/클릭이 칸을 엽니다.",
        "neutral",
      );
    });
    mustQuery<HTMLSelectElement>(this.root, "#difficulty").addEventListener("change", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLSelectElement)) return;
      this.syncCustomVisibility(target.value as Difficulty);
      this.setNotice("설정 변경은 다음 판부터 적용됩니다.", "neutral");
    });
    for (const input of this.root.querySelectorAll<HTMLInputElement>(
      "#custom-width, #custom-height, #custom-mines, #auto-start-enabled, #target-safe-count, #click-limit",
    )) {
      input.addEventListener("change", () => {
        this.setNotice("설정 변경은 다음 판부터 적용됩니다.", "neutral");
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
      this.soundButton.textContent = this.soundEnabled ? "효과음: 켬" : "효과음: 끔";
      this.soundButton.setAttribute("aria-pressed", String(this.soundEnabled));
    });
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
    const validation = validateSettings(candidate);
    if (!validation.ok) {
      this.setNotice(validation.message, "error");
      return;
    }
    this.cancelAutoStart();
    this.cancelHintRequest();
    this.stopTimer();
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
      let label = `행 ${row}, 열 ${col}`;
      if (reviewKind === "correctFlag") {
        className += " flagged mine-correct";
        text = "⚑";
        label += ", 지뢰로 맞게 표시한 칸";
      } else if (reviewKind === "exploded") {
        className += " open mine exploded";
        text = "✹";
        label += ", 실패한 지뢰, 폭발함";
      } else if (reviewKind === "undiscovered") {
        className += " open mine undiscovered";
        text = "✹";
        label += ", 미발견 지뢰";
      } else if (reviewKind === "wrongFlag") {
        className += " flagged wrong-flag";
        text = "⚑";
        label += ", 잘못 표시한 깃발";
      } else if (cell.state === "open") {
        className += " open";
        const adjacent = cell.adjacent ?? 0;
        if (adjacent > 0) {
          className += ` n${adjacent}`;
          text = String(adjacent);
          label += `, 열림, ${adjacent} 인접 지뢰`;
        } else {
          text = "";
          label += ", 열림, 빈 칸";
        }
      } else if (cell.state === "flagged") {
        className += " flagged";
        text = "⚑";
        label += ", 깃발";
        if (this.game.status.kind === "awaitingFirstReveal") {
          label += " (첫 공개 전에는 사용할 수 없음)";
        }
      } else {
        className += " closed";
        text = "";
        label += ", 닫힌 칸";
      }
      if (this.hintedIndex === cell.index) className += " hinted";
      if (this.hintRelatedIndices.has(cell.index)) className += " hint-related";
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
    if (isPaused(this.game)) {
      this.game = resumeGame(this.game, monotonicNow());
      this.setNotice("일시정지를 해제했습니다. 타이머와 판이 이어집니다.", "neutral");
    } else {
      this.cancelHintRequest();
      this.game = pauseGame(this.game, monotonicNow());
      this.setNotice("일시정지했습니다. 보드는 완전히 가려지고 타이머도 멈춥니다.", "neutral");
    }
    this.syncTimer();
    this.updateBoard();
    this.renderInfo();
  }

  private handlePrimary(index: number): void {
    if (isPaused(this.game)) {
      this.setNotice("일시정지 중에는 보드를 조작할 수 없습니다.", "warning");
      return;
    }
    if (this.game.status.kind === "preparingAutoStart") {
      this.setNotice("자동 시작을 준비하는 중입니다. 잠시 기다려 주세요.", "neutral");
      return;
    }
    if (isFinished(this.game)) return;
    if (this.game.status.kind === "awaitingFirstReveal") {
      const before = this.game;
      const next = revealTile(before, this.coordFromIndex(index), monotonicNow());
      this.commitBoardInput(before, next, "첫 공개는 지정된 칸에서만 가능합니다.");
      return;
    }
    const before = this.game;
    const coord = this.coordFromIndex(index);
    const next = this.flagMode
      ? toggleFlag(before, coord, monotonicNow())
      : primaryAction(before, coord, monotonicNow());
    this.commitBoardInput(
      before,
      next,
      this.flagMode
        ? "열린 칸에는 깃발을 놓을 수 없습니다."
        : "열린 칸이거나 깃발이라 이 입력은 낭비로 기록됩니다.",
    );
  }

  private handleFlag(index: number): void {
    if (isPaused(this.game)) {
      this.setNotice("일시정지 중에는 보드를 조작할 수 없습니다.", "warning");
      return;
    }
    if (this.game.status.kind === "preparingAutoStart") {
      this.setNotice("자동 시작을 준비하는 중입니다. 잠시 기다려 주세요.", "neutral");
      return;
    }
    if (isFinished(this.game)) return;
    if (this.game.status.kind !== "playing") {
      this.setNotice("클래식 첫 공개 전에는 깃발을 사용할 수 없습니다.", "warning");
      return;
    }
    const before = this.game;
    const next = toggleFlag(before, this.coordFromIndex(index), monotonicNow());
    this.commitBoardInput(before, next, "열린 칸에는 깃발을 놓을 수 없습니다.");
  }

  private commitBoardInput(before: Game, next: Game, wasteMessage: string): void {
    const changed =
      next.revision !== before.revision || next.status.kind !== before.status.kind;
    const cancelledHint = changed && this.hintRequest !== null;
    if (changed) {
      this.tileSound.play();
      this.cancelHintRequest();
      this.hintedIndex = null;
      this.hintRelatedIndices = new Set();
      this.hintExplanation = null;
    }
    this.applyGame(next);
    if (!changed) {
      this.setNotice(wasteMessage, "warning");
    } else if (cancelledHint && this.game.status.kind === "playing") {
      this.setNotice("보드 입력으로 진행 중인 힌트 요청을 취소했습니다.", "neutral");
    }
  }

  private applyGame(next: Game): void {
    const previousStatus = this.game.status.kind;
    this.game = next;
    this.syncTimer();
    if (previousStatus !== "won" && next.status.kind === "won") this.recordHighScore(next);
    this.notice = null;
    this.updateBoard();
    this.renderInfo();
    if (previousStatus !== next.status.kind) {
      if (next.status.kind === "won") {
        this.setNotice("모든 안전 칸을 열었습니다. 승리!", "success");
      } else if (next.status.kind === "lost") {
        this.setNotice("지뢰를 열었습니다. 패배.", "error");
      } else if (next.status.kind === "autoCleared") {
        this.setNotice("자동 시작이 모든 안전 칸을 열었습니다. 기록되지 않는 판입니다.", "warning");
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
    this.gameMeta.textContent = describeConfig(config);
    this.timerValue.textContent = formatElapsed(elapsedMs(this.game, monotonicNow()));
    const flagCount = this.game.flags.reduce((total, value) => total + value, 0);
    this.remainingValue.textContent = String(config.mines - flagCount);
    const threeBV = this.game.truth === null ? null : totalThreeBV(this.game.truth);
    this.threeBVValue.textContent = threeBV === null ? "—" : String(threeBV);
    this.threeBVValue.title =
      threeBV === null
        ? "클래식 보드는 첫 공개 뒤에 3BV가 정해집니다."
        : "배치를 아는 상태에서 필요한 최소 공개 작업량(3BV)입니다.";
    const paused = isPaused(this.game);
    this.statusValue.textContent = this.autoStartPending
      ? "자동 시작 준비"
      : paused
        ? "일시정지"
        : statusLabel(this.game);
    const playing = this.game.status.kind === "playing";
    const hintPending = this.hintRequest !== null;
    this.hintButton.disabled = !playing || hintPending || paused;
    this.hintButton.textContent = hintPending ? "힌트 계산 중…" : "힌트";
    if ((!playing || paused) && this.flagMode) this.setFlagMode(false);
    this.flagButton.disabled = !playing || paused;
    this.flagButton.title = paused
      ? "일시정지를 해제한 뒤 사용할 수 있습니다."
      : playing
        ? "보드 입력이 깃발을 토글하도록 전환합니다."
        : "진행 중인 판에서만 깃발 모드를 사용할 수 있습니다.";
    this.pauseButton.disabled = !playing || this.autoStartPending;
    this.pauseButton.textContent = paused ? "계속하기" : "일시정지";
    this.pauseButton.setAttribute("aria-pressed", String(paused));
    this.pauseButton.title = paused
      ? "타이머와 보드 조작을 다시 시작합니다."
      : "보드를 완전히 가리고 타이머를 멈춥니다.";
    this.hintButton.title = hintPending
      ? "현재 판의 힌트를 계산하고 있습니다."
      : this.game.status.kind !== "playing"
        ? "진행 중인 판에서만 힌트를 사용할 수 있습니다."
        : this.solver.sourceAvailable
          ? "공개 정보로 확정 안전 칸을 찾습니다."
          : "이 브라우저에서는 Worker 힌트를 사용할 수 없습니다.";
    this.renderNotice();
    this.renderAutoStartReport();
    this.renderHintExplanation();
    this.renderResult();
  }

  private renderNotice(): void {
    const text = this.notice?.text ?? guidanceFor(this.game);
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
    this.flagButton.textContent = enabled ? "깃발 모드: 켬" : "깃발 모드: 끔";
  }

  private renderAutoStartReport(): void {
    if (this.autoStartPending) {
      this.autoReport.hidden = false;
      this.autoReport.dataset.tone = "neutral";
      const text = `자동 시작 분석 중 · 자동 클릭 ${this.autoStartClicks}회 · 열린 칸 ${countRevealed(this.game.revealed)}`;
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
    const text = describeStartReport(report);
    if (this.autoReport.textContent !== text) this.autoReport.textContent = text;
  }

  private renderHintExplanation(): void {
    const explanation = this.hintExplanation;
    this.hintExplanationPanel.hidden = explanation === null;
    if (explanation === null) return;

    const row = Math.floor(explanation.index / explanation.width) + 1;
    const col = (explanation.index % explanation.width) + 1;
    this.hintExplanationSummary.textContent = explanation.outcome === "complete"
      ? `행 ${row}, 열 ${col}은(는) 공개된 모든 숫자와 전체 지뢰 수에 맞는 어떤 배치에서도 지뢰가 될 수 없었습니다.`
      : `행 ${row}, 열 ${col}은(는) 공개 정보의 제약 전파만으로 안전이 증명되었습니다. 탐색이 미완료여도 미완료 결과 자체를 증거로 사용하지 않았습니다.`;

    const clues = explanation.relatedClues.map((clue) =>
      `행 ${Math.floor(clue.index / explanation.width) + 1}, 열 ${(clue.index % explanation.width) + 1}: ${clue.adjacent}`,
    );
    const context = clues.length === 0
      ? "바로 인접한 공개 숫자는 없습니다. 다른 공개 숫자들과 전체 지뢰 수가 함께 이 결론을 뒷받침합니다."
      : `바로 인접한 공개 숫자(주변 정보): ${clues.join(" · ")}. 다른 공개 숫자와 전체 지뢰 수도 함께 검토했습니다.`;
    this.hintExplanationClues.textContent = `전체 지뢰 수: ${explanation.totalMines}개. ${context} 깃발은 정답이라고 가정하지 않습니다.`;
  }

  private renderResult(): void {
    if (!isFinished(this.game)) {
      this.result.hidden = true;
      return;
    }
    this.result.hidden = false;
    if (this.game.status.kind === "won") {
      this.resultTitle.textContent = "승리";
    } else if (this.game.status.kind === "lost") {
      this.resultTitle.textContent = "패배";
    } else {
      this.resultTitle.textContent = "자동 완주";
    }
    const items: Array<[string, string]> = [];
    if (this.game.status.kind === "autoCleared") {
      items.push(["자동 시작", "모든 안전 칸을 자동으로 열었습니다."]);
      items.push(["기록", "저장하지 않음"]);
    } else {
      items.push(["시간", formatElapsed(elapsedMs(this.game, monotonicNow()))]);
      items.push([
        "입력",
        `${this.game.inputs.total} (유효 ${this.game.inputs.valid} / 낭비 ${this.game.inputs.wasted})`,
      ]);
      items.push(["힌트", `추론 ${this.game.hints.deduced} / 구제 ${this.game.hints.rescue}`]);
      const threeBV = this.threeBVTotal();
      if (threeBV !== null) {
        const remaining = this.startRemainingThreeBV();
        items.push([
          "3BV",
          this.game.config.startMode === "auto" && remaining !== null
            ? `전체 ${threeBV} · 잔여 ${remaining}`
            : String(threeBV),
        ]);
        const efficiency = this.efficiencyOf(this.game.inputs.total);
        items.push(["효율", efficiency === null ? "—" : formatEfficiency(efficiency)]);
      }
      if (this.game.status.kind === "won" && this.game.startedAt === null) {
        items.push(["기록", "첫 사람 보드 입력 없이 끝난 판은 저장하지 않음"]);
      }
    }
    const mineReview = this.mineReviewSummary();
    if (mineReview !== null) items.push(["지뢰 검토", mineReview]);
    items.push([
      "보드",
      `${this.game.config.width}×${this.game.config.height}, 지뢰 ${this.game.config.mines}`,
    ]);
    this.resultStats.replaceChildren(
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
      `맞게 표시 ${count("correctFlag")}`,
      `실패 ${count("exploded")}`,
      `미발견 ${count("undiscovered")}`,
    ];
    const wrongFlags = count("wrongFlag");
    if (wrongFlags > 0) parts.push(`잘못된 깃발 ${wrongFlags}`);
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
    this.highScoreStorageStatus.textContent = this.highScoreStorageAvailable
      ? "보드 크기·지뢰 수·시작 방식(K/A 포함)별 비교입니다. 추론 힌트는 구제 없는 순위에 포함하고, 구제 사용은 따로 봅니다."
      : "브라우저 저장소를 사용할 수 없습니다. 기록은 이 페이지가 열려 있는 동안에만 유지됩니다.";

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
          ? `자동 시작 K ${config.autoStartSettings?.targetSafeCount ?? "?"} / A ${config.autoStartSettings?.clickLimit ?? "?"}`
          : "클래식";
        option.textContent = `${config.width}×${config.height} · 지뢰 ${config.mines} · ${mode}`;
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
      sortHighScores(selectedScores.filter((score) => score.rescueHints === 0), sort).slice(0, 20),
      "이 설정에서 구제 힌트 없이 이긴 기록이 없습니다.",
      sort,
    );
    this.renderHighScoreTrack(
      this.rescueHighScoreList,
      sortHighScores(selectedScores.filter((score) => score.rescueHints > 0), sort).slice(0, 20),
      "이 설정에서 구제 힌트를 사용해 이긴 기록이 없습니다.",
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
        heading.textContent = `${index + 1}. ${scoreHeading(score, sort)}`;
        const details = document.createElement("span");
        const mode = score.startMode === "auto"
          ? `자동 시작 K ${score.autoStartSettings?.targetSafeCount ?? "?"} / A ${score.autoStartSettings?.clickLimit ?? "?"}`
          : "클래식";
        const efficiency = scoreEfficiency(score);
        const threeBV = score.threeBV === undefined
          ? "3BV —"
          : score.startMode === "auto" && score.remainingThreeBV !== undefined
            ? `3BV ${score.threeBV} (잔여 ${score.remainingThreeBV})`
            : `3BV ${score.threeBV}`;
        details.textContent = `${score.width}×${score.height} · 지뢰 ${score.mines} · ${mode} · ` +
          `${threeBV} · 효율 ${efficiency === null ? "—" : formatEfficiency(efficiency)} · ` +
          `입력 ${score.inputs ?? "—"} · 자동 클릭 ${score.autoClicks}회 · ` +
          `힌트 추론 ${score.deducedHints} / 구제 ${score.rescueHints}`;
        const date = document.createElement("time");
        date.dateTime = score.wonAt;
        date.textContent = new Date(score.wonAt).toLocaleString();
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
          result.kind === "error" ? result.message : "자동 시작 분석 요청이 취소되었습니다.",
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
            result.error ?? "자동 시작을 시작하지 못했습니다. 새 게임을 시작해 주세요.",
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
          error instanceof Error ? error.message : "자동 시작 중 오류가 발생했습니다.",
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
          `자동 시작 완료: 확정 안전 후보 ${report.halt.provenSafeCandidates}개를 확인했습니다. ` +
            `자동 클릭 ${clicks}회 · 열린 칸 ${opened}. 이제 직접 플레이하세요.` +
            (report.halt.analysisComplete ? "" : " (탐색 일부 완료)"),
          "success",
        );
        return;
      case "clickLimit":
        this.setNotice(
          `자동 클릭 상한 ${report.clickLimit}회에 도달했습니다. ` +
            `확인된 안전 후보 ${report.halt.provenSafeCandidates}개. ` +
            (report.halt.analysisComplete ? "탐색 완결." : "탐색 미완료로 목표 미확인.") +
            ` 자동 클릭 ${clicks}회 · 열린 칸 ${opened}.`,
          "warning",
        );
        return;
      case "autoCleared":
        this.setNotice(
          `자동 시작이 모든 안전 칸을 열었습니다(자동 클릭 ${clicks}회). 승리 기록은 만들지 않습니다.`,
          "warning",
        );
        return;
      case "analysisUnavailable":
        this.setNotice(
          `${error ?? "자동 시작 분석을 완료하지 못했습니다."} ` +
            `한 칸 이상 열렸으므로 현재 판을 인계합니다. 자동 클릭 ${clicks}회 · 열린 칸 ${opened}.`,
          "warning",
        );
        return;
    }
  }

  private async handleHint(): Promise<void> {
    if (this.hintRequest !== null) return;
    if (this.game.status.kind === "awaitingFirstReveal") {
      this.setNotice("클래식 첫 공개 전에는 힌트를 사용할 수 없습니다.", "warning");
      return;
    }
    if (this.game.status.kind !== "playing") {
      this.setNotice("진행 중인 판에서만 힌트를 사용할 수 있습니다.", "warning");
      return;
    }
    const started = this.game;
    const snapshot = toPlayerSnapshot(started);
    const eligible = eligibleCandidates(snapshot);
    if (eligible.length === 0) {
      this.showHintUnavailable("noEligibleTile");
      return;
    }

    const controller = new AbortController();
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
      failure = error instanceof Error ? error.message : "힌트 분석 중 오류가 발생했습니다.";
    }

    if (this.hintRequest?.id !== identity) return;
    this.hintRequest = null;
    if (
      this.game.gameId !== started.gameId ||
      this.game.revision !== started.revision ||
      this.game.status.kind !== "playing"
    ) {
      this.renderInfo();
      return;
    }
    if (solve === null) {
      this.showHintUnavailable("analysisError", failure ?? undefined);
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
    this.applyHintDecision(current, decision, solve);
  }

  private applyHintDecision(current: Game, decision: HintDecision, solve: SolveResult): void {
    if (decision.kind === "unavailable") {
      this.showHintUnavailable(decision.reason);
      return;
    }
    if (decision.kind === "inconsistent") {
      this.setNotice(
        "분석 결과가 공개 숫자와 일치하지 않습니다. 보드를 변경하지 않았습니다.",
        "error",
      );
      this.renderInfo();
      return;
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
        "힌트 공개를 취소했습니다: 내부 안전성 검사에 실패했습니다. 보드는 변경되지 않았습니다.",
        "error",
      );
      this.renderInfo();
      return;
    }

    this.tileSound.play();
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
    const cascade = opened > 1 ? `, 연쇄 ${opened}칸` : "";
    this.applyGame(next);
    const message =
      decision.kind === "deduced"
        ? `추론 힌트: 공개 정보로 안전을 증명한 칸을 열었습니다. (행 ${row}, 열 ${col}${cascade})`
        : `구제 힌트: 이 주변에서 확정 안전 칸을 찾을 수 없어 안전 칸을 공개했습니다. (행 ${row}, 열 ${col}${cascade})`;
    if (next.status.kind === "won") {
      this.setNotice(`${message} 모든 안전 칸을 열었습니다. 승리!`, "success");
    } else {
      this.setNotice(message, decision.kind === "deduced" ? "success" : "warning");
    }
  }

  private showHintUnavailable(reason: HintUnavailableReason, detail?: string): void {
    const messages: Record<HintUnavailableReason, string> = {
      noEligibleTile:
        "힌트 후보가 없습니다. 열린 칸이나 깃발에 인접한 닫힌 칸이 있어야 합니다.",
      noSafeEligibleTile:
        "지금은 힌트로 열 수 있는 칸을 찾지 못했습니다. 보드는 변경되지 않았습니다.",
      incomplete:
        "탐색 한도에 도달해 안전을 확정하지 못했습니다. 구제 힌트는 사용하지 않았습니다.",
      analysisError:
        detail === undefined
          ? "힌트 분석을 완료하지 못했습니다. 보드는 변경되지 않았습니다."
          : `힌트 분석을 완료하지 못했습니다: ${detail} 보드는 변경되지 않았습니다.`,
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
    });
  }
}

const LAYOUT = `
  <div class="app-shell">
    <header class="hero">
      <div>
        <h1>Clue by Clue</h1>
        <p>오프라인 단일 파일 지뢰찾기. 자동 시작과 정확 CSP 힌트를 사용할 수 있습니다.</p>
      </div>
    </header>
    <div class="layout">
      <section class="panel board-panel" aria-label="게임">
        <div class="toolbar">
          <button type="button" class="button primary" id="new-game">새 게임</button>
          <button type="button" class="button" id="hint-button" disabled>힌트</button>
          <button type="button" class="button" id="flag-button" aria-pressed="false">깃발 모드: 끔</button>
          <button type="button" class="button" id="pause-button" aria-pressed="false" disabled>일시정지</button>
          <button type="button" class="button" id="sound-button" aria-pressed="true">효과음: 켬</button>
          <button type="button" class="button" id="high-scores-button">최고 기록</button>
          <span class="hint-text" id="game-meta"></span>
        </div>
        <div class="metric-strip">
          <div class="metric"><span class="label">시간</span><span class="value" id="timer-value">00:00.0</span></div>
          <div class="metric"><span class="label">남은 지뢰(추정)</span><span class="value" id="remaining-value">0</span></div>
          <div class="metric"><span class="label">3BV</span><span class="value" id="threebv-value">—</span></div>
          <div class="metric"><span class="label">상태</span><span class="value" id="status-value">대기</span></div>
        </div>
        <p class="status-text" id="status-line" role="status" aria-live="polite"></p>
        <p class="auto-report" id="auto-start-report" role="status" aria-live="polite" hidden></p>
        <div class="board-scroll" id="board-scroll">
          <div class="board-stage">
            <div class="board" id="board" role="grid" aria-label="지뢰찾기 보드"></div>
            <div class="board-pause" id="board-pause" aria-hidden="true" hidden>
              <strong>일시정지</strong>
              <span>보드를 가렸습니다. 계속하기를 누르면 타이머와 판이 이어집니다.</span>
            </div>
          </div>
        </div>
        <p class="legend">좌클릭: 열기/코드 · 우클릭 또는 F: 깃발 · 방향키: 이동 · Enter/Space: 열기/코드</p>
        <section class="hint-explanation" id="hint-explanation" aria-labelledby="hint-explanation-title" aria-live="polite" hidden>
          <div class="dialog-heading">
            <h3 id="hint-explanation-title">이 칸은 왜 안전한가요?</h3>
            <button type="button" class="button" id="hint-explanation-close">닫기</button>
          </div>
          <p id="hint-explanation-summary"></p>
          <p id="hint-explanation-clues"></p>
        </section>
        <div class="result" id="result" hidden aria-live="polite">
          <h2 id="result-title"></h2>
          <dl class="result-grid" id="result-stats"></dl>
          <div class="toolbar">
            <button type="button" class="button primary" id="new-game-result">새 게임</button>
            <button type="button" class="button" id="high-scores-result">최고 기록 보기</button>
          </div>
        </div>
      </section>
      <aside class="side">
        <section class="panel section" aria-label="새 판 설정">
          <h2>새 판 설정</h2>
          <div class="field">
            <label for="difficulty">난이도</label>
            <select id="difficulty">
              <option value="beginner">초급 · 9×9 / 10</option>
              <option value="intermediate">중급 · 16×16 / 40</option>
              <option value="expert" selected>고급 · 30×16 / 99</option>
              <option value="custom">사용자 정의</option>
            </select>
          </div>
          <div id="custom-fields" class="custom-fields" hidden>
            <div class="inline-fields">
              <div class="field"><label for="custom-width">가로 (2–40)</label><input id="custom-width" type="number" min="2" max="40" step="1" value="30" /></div>
              <div class="field"><label for="custom-height">세로 (2–40)</label><input id="custom-height" type="number" min="2" max="40" step="1" value="16" /></div>
            </div>
            <div class="field"><label for="custom-mines">지뢰 수</label><input id="custom-mines" type="number" min="1" step="1" value="99" /></div>
          </div>
          <div class="field checkbox-field">
            <label><input id="auto-start-enabled" type="checkbox" checked /> 자동 시작 사용</label>
          </div>
          <div class="inline-fields">
            <div class="field"><label for="target-safe-count">목표 안전 K</label><input id="target-safe-count" type="number" min="1" max="20" step="1" value="10" /></div>
            <div class="field"><label for="click-limit">자동 클릭 상한 A</label><input id="click-limit" type="number" min="1" max="20" step="1" value="20" /></div>
          </div>
          <p class="hint-text">설정 변경은 다음 판부터 적용됩니다. 사용자 정의는 최대 1,200칸입니다. 자동 시작은 추측 없는 판을 보장하지 않습니다.</p>
        </section>
        <section class="panel section" aria-label="힌트와 조작">
          <h2>힌트와 조작</h2>
          <p class="hint-text">힌트는 열린 칸이나 깃발에 인접한 닫힌 칸 중 공개 숫자로 안전이 증명된 칸을 먼저 엽니다. 확정할 수 없을 때만 완전한 분석 뒤 실제 안전 칸을 구제로 엽니다.</p>
          <p class="hint-text">우클릭으로 깃발을 꽂고, 열린 숫자를 다시 누르면 주변을 한 번에 엽니다(코드). 잘못 꽂은 깃발로 코드를 쓰면 패배합니다.</p>
          <p class="hint-text">터치 기기에서는 ‘깃발 모드’를 켜고 칸을 눌러 깃발을 토글합니다.</p>
        </section>
      </aside>
    </div>
    <dialog class="high-score-dialog" id="high-scores-dialog" aria-labelledby="high-scores-title">
      <div class="high-score-content">
        <div class="dialog-heading">
          <h2 id="high-scores-title">최고 기록</h2>
          <button type="button" class="button" id="high-scores-close">닫기</button>
        </div>
        <p class="hint-text" id="high-score-storage-status"></p>
        <div class="inline-fields high-score-filter">
          <div class="field">
            <label for="high-score-config">비교할 보드 설정</label>
            <select id="high-score-config"></select>
          </div>
          <div class="field">
            <label for="high-score-sort">정렬 기준</label>
            <select id="high-score-sort">
              <option value="time">시간 (빠른 순)</option>
              <option value="threeBV">3BV (높은 순)</option>
              <option value="efficiency">효율 (높은 순)</option>
            </select>
          </div>
        </div>
        <div class="high-score-tracks">
          <section class="high-score-track" aria-labelledby="no-rescue-high-scores-title">
            <h3 id="no-rescue-high-scores-title">구제 힌트 없이 (추론 힌트 허용)</h3>
            <ol class="high-score-list" id="no-rescue-high-score-list"></ol>
          </section>
          <section class="high-score-track" aria-labelledby="rescue-high-scores-title">
            <h3 id="rescue-high-scores-title">구제 힌트 사용</h3>
            <ol class="high-score-list" id="rescue-high-score-list"></ol>
          </section>
        </div>
      </div>
    </dialog>
  </div>
`;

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

function scoreHeading(score: HighScore, sort: HighScoreSort): string {
  if (sort === "threeBV") return `${score.threeBV ?? "—"} 3BV`;
  if (sort === "efficiency") {
    const efficiency = scoreEfficiency(score);
    return `효율 ${efficiency === null ? "—" : formatEfficiency(efficiency)}`;
  }
  return formatElapsed(score.elapsedMs);
}

function describeStartReport(report: StartReport): string {
  const clicks = `자동 클릭 ${report.autoClicks.length}회 · 열린 칸 ${report.openedByAuto}`;
  switch (report.halt.kind) {
    case "targetReached":
      return `자동 시작: 목표 도달 · 확정 안전 후보 ${report.halt.provenSafeCandidates}개 · ${clicks}${report.halt.analysisComplete ? "" : " · 탐색 일부 완료"}`;
    case "clickLimit":
      return `자동 시작: 클릭 상한 · 확정 안전 후보 ${report.halt.provenSafeCandidates}개 · ${clicks}${report.halt.analysisComplete ? "" : " · 탐색 미완료(목표 미확인)"}`;
    case "autoCleared":
      return `자동 시작: 모든 안전 칸 자동 공개 · ${clicks} · 기록 없음`;
    case "analysisUnavailable":
      return `자동 시작: 분석 불가 · ${clicks}`;
  }
}

function statusLabel(game: Game): string {
  switch (game.status.kind) {
    case "awaitingFirstReveal":
      return "첫 공개 대기";
    case "preparingAutoStart":
      return "자동 시작 준비";
    case "playing":
      return "진행 중";
    case "won":
      return "승리";
    case "lost":
      return "패배";
    case "autoCleared":
      return "자동 완주";
  }
}

function guidanceFor(game: Game): string {
  switch (game.status.kind) {
    case "awaitingFirstReveal":
      return "클래식 모드입니다. 아무 닫힌 칸이나 열면 그 칸이 안전한 보드가 생성됩니다. 첫 공개 전에는 깃발 모드와 힌트를 사용할 수 없습니다.";
    case "preparingAutoStart":
      return "고정된 보드에서 자동 공개를 준비하고 있습니다.";
    case "playing":
      return "진행 중입니다. 열린 숫자와 남은 지뢰 추정치를 참고하세요.";
    case "won":
      return "승리했습니다. 새 게임을 시작하거나 기록을 확인하세요.";
    case "lost":
      return "지뢰를 열었습니다. 새 게임을 시작하세요.";
    case "autoCleared":
      return "자동 시작이 모든 안전 칸을 열었습니다. 새 게임을 시작하거나 자동 시작을 끄세요.";
  }
}

export function mountMinesweeper(root: HTMLElement): MinesweeperApp {
  return new MinesweeperApp(root);
}

const root = document.getElementById("app");
if (root !== null) {
  mountMinesweeper(root);
}
