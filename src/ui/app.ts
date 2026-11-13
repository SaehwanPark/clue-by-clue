import {
  createGame,
  elapsedMs,
  isFinished,
  primaryAction,
  revealTile,
  toGameView,
  toggleFlag,
  type Game,
  type GameConfig,
} from "../domain/game.js";
import type { Coord } from "../domain/grid.js";
import {
  DEFAULT_SETTINGS,
  PRESETS,
  describeConfig,
  validateSettings,
  type Difficulty,
  type UserSettings,
} from "../settings.js";
import { createGameId, createSeed, monotonicNow } from "../app/effects.js";

type Tone = "neutral" | "success" | "warning" | "error";

interface Notice {
  readonly text: string;
  readonly tone: Tone;
}

export class MinesweeperApp {
  private settings: UserSettings = { ...DEFAULT_SETTINGS, autoStartEnabled: false };
  private game: Game;
  private focusedIndex = 0;
  private flagMode = false;
  private notice: Notice | null = null;
  private timer: number | null = null;
  private readonly root: HTMLElement;
  private readonly board: HTMLElement;
  private readonly timerValue: HTMLElement;
  private readonly remainingValue: HTMLElement;
  private readonly statusValue: HTMLElement;
  private readonly statusLine: HTMLElement;
  private readonly gameMeta: HTMLElement;
  private readonly result: HTMLElement;
  private readonly resultTitle: HTMLElement;
  private readonly resultStats: HTMLElement;
  private readonly hintButton: HTMLButtonElement;
  private readonly flagButton: HTMLButtonElement;
  private cellButtons: HTMLButtonElement[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
    this.root.innerHTML = LAYOUT;
    this.board = mustQuery<HTMLElement>(this.root, "#board");
    this.timerValue = mustQuery(this.root, "#timer-value");
    this.remainingValue = mustQuery(this.root, "#remaining-value");
    this.statusValue = mustQuery(this.root, "#status-value");
    this.statusLine = mustQuery(this.root, "#status-line");
    this.gameMeta = mustQuery(this.root, "#game-meta");
    this.result = mustQuery(this.root, "#result");
    this.resultTitle = mustQuery(this.root, "#result-title");
    this.resultStats = mustQuery(this.root, "#result-stats");
    this.hintButton = mustQuery(this.root, "#hint-button");
    this.flagButton = mustQuery(this.root, "#flag-button");

    this.game = this.makeGame(this.defaultConfig());
    this.bindControls();
    this.buildBoard();
    this.render();
    this.startTimer();
  }

  private defaultConfig(): GameConfig {
    const validation = validateSettings(this.settings);
    if (!validation.ok) {
      throw new Error(`invalid default settings: ${validation.message}`);
    }
    return validation.config;
  }

  private makeGame(config: GameConfig): Game {
    return createGame({
      gameId: createGameId(),
      seed: createSeed(),
      config,
    });
  }

  private bindControls(): void {
    mustQuery<HTMLButtonElement>(this.root, "#new-game").addEventListener("click", () => {
      this.startNewGameFromControls();
    });
    mustQuery<HTMLButtonElement>(this.root, "#new-game-result").addEventListener("click", () => {
      this.startNewGameFromControls();
    });
    this.flagButton.addEventListener("click", () => {
      this.flagMode = !this.flagMode;
      this.flagButton.setAttribute("aria-pressed", String(this.flagMode));
      this.flagButton.textContent = this.flagMode ? "깃발 모드: 켬" : "깃발 모드: 끔";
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
      "#custom-width, #custom-height, #custom-mines",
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
      this.setNotice("힌트 엔진은 다음 타깃에서 연결됩니다.", "neutral");
    });
  }

  private startNewGameFromControls(): void {
    const difficulty = mustQuery<HTMLSelectElement>(this.root, "#difficulty").value as Difficulty;
    const customWidth = readInteger(this.root, "#custom-width");
    const customHeight = readInteger(this.root, "#custom-height");
    const customMines = readInteger(this.root, "#custom-mines");
    const candidate: UserSettings = {
      ...this.settings,
      difficulty,
      customWidth,
      customHeight,
      customMines,
      autoStartEnabled: false,
    };
    const validation = validateSettings(candidate);
    if (!validation.ok) {
      this.setNotice(validation.message, "error");
      return;
    }
    this.settings = validation.settings;
    this.game = this.makeGame(validation.config);
    this.focusedIndex = 0;
    this.notice = null;
    this.buildBoard();
    this.render();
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

  private updateBoard(): void {
    const view = toGameView(this.game);
    const ended = isFinished(this.game);
    const exploded =
      this.game.status.kind === "lost" ? new Set(this.game.status.exploded) : new Set<number>();
    const mineSet = new Set(view.endedMines);
    for (const cell of view.cells) {
      const button = this.cellButtons[cell.index];
      if (button === undefined) continue;
      const row = Math.floor(cell.index / view.width) + 1;
      const col = (cell.index % view.width) + 1;
      const isMine = ended && mineSet.has(cell.index);
      const isExploded = exploded.has(cell.index);
      let className = "cell";
      let text = "";
      let label = `행 ${row}, 열 ${col}`;
      if (isMine) {
        className += isExploded ? " open mine exploded" : " open mine lost";
        text = "✹";
        label += isExploded ? ", 열린 지뢰" : ", 지뢰";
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
      button.className = className;
      button.textContent = text;
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-disabled", String(ended));
      button.tabIndex = cell.index === this.focusedIndex ? 0 : -1;
    }
  }

  private handlePrimary(index: number): void {
    if (isFinished(this.game)) return;
    const coord = this.coordFromIndex(index);
    if (this.game.status.kind === "awaitingFirstReveal") {
      const next = revealTile(this.game, coord, monotonicNow());
      this.applyGame(next);
      return;
    }
    if (this.flagMode) {
      this.applyGame(toggleFlag(this.game, coord));
      return;
    }
    const before = this.game;
    const next = primaryAction(this.game, coord, monotonicNow());
    this.applyGame(next);
    if (next === before) {
      this.setNotice("열린 칸이거나 깃발이라 이 입력은 낭비로 기록됩니다.", "warning");
    }
  }

  private handleFlag(index: number): void {
    if (isFinished(this.game)) return;
    if (this.game.status.kind !== "playing") {
      this.setNotice("클래식 첫 공개 전에는 깃발을 사용할 수 없습니다.", "warning");
      return;
    }
    this.applyGame(toggleFlag(this.game, this.coordFromIndex(index)));
  }

  private applyGame(next: Game): void {
    const previousStatus = this.game.status.kind;
    this.game = next;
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
    this.statusValue.textContent = statusLabel(this.game);
    this.hintButton.disabled = true;
    this.hintButton.title = "힌트 엔진은 다음 타깃에서 연결됩니다.";
    this.renderNotice();
    this.renderResult();
  }

  private renderNotice(): void {
    if (this.notice === null) {
      this.statusLine.dataset.tone = "neutral";
      this.statusLine.textContent = guidanceFor(this.game);
      return;
    }
    this.statusLine.dataset.tone = this.notice.tone;
    this.statusLine.textContent = this.notice.text;
  }

  private setNotice(text: string, tone: Tone): void {
    this.notice = { text, tone };
    this.renderNotice();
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
    const items: Array<[string, string]> = [
      ["시간", formatElapsed(elapsedMs(this.game, monotonicNow()))],
      ["입력", `${this.game.inputs.total} (유효 ${this.game.inputs.valid} / 낭비 ${this.game.inputs.wasted})`],
      ["힌트", `추론 ${this.game.hints.deduced} / 구제 ${this.game.hints.rescue}`],
      ["보드", `${this.game.config.width}×${this.game.config.height}, 지뢰 ${this.game.config.mines}`],
    ];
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

  private startTimer(): void {
    this.timer = window.setInterval(() => {
      this.renderInfo();
    }, 100);
    window.addEventListener("beforeunload", () => {
      if (this.timer !== null) window.clearInterval(this.timer);
    });
  }
}

const LAYOUT = `
  <div class="app-shell">
    <header class="hero">
      <div>
        <h1>지뢰찾기</h1>
        <p>오프라인 단일 파일 지뢰찾기. 첫 클릭은 안전하고, 시간은 단조 시계로 측정됩니다.</p>
      </div>
    </header>
    <div class="layout">
      <section class="panel board-panel" aria-label="게임">
        <div class="toolbar">
          <button type="button" class="button primary" id="new-game">새 게임</button>
          <button type="button" class="button" id="hint-button" disabled>힌트</button>
          <button type="button" class="button" id="flag-button" aria-pressed="false">깃발 모드: 끔</button>
          <span class="hint-text" id="game-meta"></span>
        </div>
        <div class="metric-strip">
          <div class="metric"><span class="label">시간</span><span class="value" id="timer-value">00:00.0</span></div>
          <div class="metric"><span class="label">남은 지뢰(추정)</span><span class="value" id="remaining-value">0</span></div>
          <div class="metric"><span class="label">상태</span><span class="value" id="status-value">대기</span></div>
        </div>
        <p class="status-text" id="status-line" role="status" aria-live="polite"></p>
        <div class="board-scroll">
          <div class="board" id="board" role="grid" aria-label="지뢰찾기 보드"></div>
        </div>
        <p class="legend">좌클릭: 열기/코드 · 우클릭 또는 F: 깃발 · 방향키: 이동 · Enter/Space: 열기/코드</p>
        <div class="result" id="result" hidden aria-live="polite">
          <h2 id="result-title"></h2>
          <dl class="result-grid" id="result-stats"></dl>
          <div class="toolbar">
            <button type="button" class="button primary" id="new-game-result">새 게임</button>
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
              <option value="intermediate" selected>중급 · 16×16 / 40</option>
              <option value="expert">고급 · 30×16 / 99</option>
              <option value="custom">사용자 정의</option>
            </select>
          </div>
          <div id="custom-fields" class="custom-fields" hidden>
            <div class="inline-fields">
              <div class="field"><label for="custom-width">가로 (2–40)</label><input id="custom-width" type="number" min="2" max="40" step="1" value="16" /></div>
              <div class="field"><label for="custom-height">세로 (2–40)</label><input id="custom-height" type="number" min="2" max="40" step="1" value="16" /></div>
            </div>
            <div class="field"><label for="custom-mines">지뢰 수</label><input id="custom-mines" type="number" min="1" step="1" value="40" /></div>
          </div>
          <p class="hint-text">설정 변경은 다음 판부터 적용됩니다. 사용자 정의는 최대 1,200칸입니다.</p>
        </section>
        <section class="panel section" aria-label="조작 안내">
          <h2>조작</h2>
          <p class="hint-text">우클릭으로 깃발을 꽂고, 열린 숫자를 다시 누르면 주변을 한 번에 엽니다(코드). 잘못 꽂은 깃발로 코드를 쓰면 패배합니다.</p>
          <p class="hint-text">터치 기기에서는 ‘깃발 모드’를 켜고 칸을 눌러 깃발을 토글합니다.</p>
        </section>
      </aside>
    </div>
  </div>
`;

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
      return "클래식 모드입니다. 아무 닫힌 칸이나 열면 그 칸이 안전한 보드가 생성됩니다.";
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
