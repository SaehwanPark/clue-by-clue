import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { generateBoard } from "../src/domain/board.js";
import { totalThreeBV } from "../src/metrics/threeBV.js";
import { translate } from "../src/ui/i18n.js";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (window.location.hash === "#english-default") return;
    try {
      if (window.localStorage.getItem("clue-by-clue.language.v1") === null) {
        window.localStorage.setItem("clue-by-clue.language.v1", "ko");
      }
    } catch {
      // The browser tests below exercise Korean UI unless they opt into the clean-install default.
    }
  });
});

function embeddedWavSampleRate(source: string | undefined): number {
  if (source === undefined || !source.startsWith("data:audio/wav;base64,")) {
    throw new Error("expected an embedded WAV data URL");
  }
  return Buffer.from(source.slice("data:audio/wav;base64,".length), "base64").readUInt32LE(24);
}

function embeddedWavDataUrl(assetPath: string): string {
  return `data:audio/wav;base64,${readFileSync(resolve(assetPath)).toString("base64")}`;
}

async function startGuardGame(page: Page): Promise<void> {
  const seed = (() => {
    for (let candidate = 0; candidate < 10_000; candidate += 1) {
      const board = generateBoard({
        mode: "classic",
        width: 3,
        height: 3,
        mines: 7,
        firstReveal: { row: 0, col: 0 },
      }, candidate);
      if (board.mines[8] === 0) return candidate;
    }
    throw new Error("could not find a deterministic obvious-mine board seed");
  })();
  await page.addInitScript((knownSeed) => {
    Object.defineProperty(window.crypto, "getRandomValues", {
      configurable: true,
      value(values: Uint32Array) {
        values[0] = knownSeed;
        return values;
      },
    });
  }, seed);
  await page.addInitScript(() => {
    const soundState = window as Window & { __tileSoundPlayCount?: number };
    soundState.__tileSoundPlayCount = 0;
    HTMLMediaElement.prototype.play = function () {
      soundState.__tileSoundPlayCount = (soundState.__tileSoundPlayCount ?? 0) + 1;
      return Promise.resolve();
    };
  });
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("3");
  await page.locator("#custom-height").fill("3");
  await page.locator("#custom-mines").fill("7");
  await page.locator("#auto-start-enabled").uncheck();
  await page.locator("#new-game").click();
  await expect(page.locator("#status-value")).toHaveText("첫 공개 대기");
  await page.locator(".cell").nth(0).click();
  await expect(page.locator("#status-value")).toHaveText("진행 중");
  await expect(page.locator(".cell").nth(0)).toHaveClass(/n3/);
}

test("offline artifact runs auto-start and Worker-backed hints without leaking truth", async ({ page }) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const externalRequests: string[] = [];
  const workerUrls: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("request", (request) => {
    const protocol = new URL(request.url()).protocol;
    if (protocol !== "file:" && protocol !== "blob:") externalRequests.push(request.url());
  });
  page.on("worker", (worker) => workerUrls.push(worker.url()));
  await page.addInitScript(() => {
    const soundState = window as Window & {
      __tileSoundPlayCount?: number;
      __musicPlayCount?: number;
    };
    soundState.__tileSoundPlayCount = 0;
    soundState.__musicPlayCount = 0;
    HTMLMediaElement.prototype.play = function () {
      if (this.src.startsWith("data:application/ogg")) {
        soundState.__musicPlayCount = (soundState.__musicPlayCount ?? 0) + 1;
      } else {
        soundState.__tileSoundPlayCount = (soundState.__tileSoundPlayCount ?? 0) + 1;
      }
      return Promise.resolve();
    };
  });

  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  const report = page.locator("#auto-start-report");
  await expect(report).toContainText("자동 시작:", { timeout: 30_000 });
  await expect(page.locator("#hint-button")).toBeEnabled();
  await page.setViewportSize({ width: 1280, height: 900 });
  const gameBounds = await page.locator(".board-panel").evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return { width: bounds.width, bottom: bounds.bottom };
  });
  const settingsTop = await page.locator('[aria-label="새 판 설정"]').evaluate(
    (element) => element.getBoundingClientRect().top,
  );
  const instructionsTop = await page.locator('[aria-label="힌트와 조작"]').evaluate(
    (element) => element.getBoundingClientRect().top,
  );
  const cellWidth = await page.locator(".cell").first().evaluate(
    (element) => element.getBoundingClientRect().width,
  );
  expect(gameBounds.width).toBeGreaterThan(900);
  expect(settingsTop).toBeGreaterThanOrEqual(gameBounds.bottom);
  expect(instructionsTop).toBeGreaterThanOrEqual(gameBounds.bottom);
  expect(cellWidth).toBeGreaterThan(28);
  await expect(page.locator("#difficulty")).toHaveValue("expert");
  await expect(page.locator("#target-safe-count")).toHaveValue("10");
  await expect(page.locator("#click-limit")).toHaveValue("20");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() =>
    page.locator(".cell").first().evaluate((element) => element.getBoundingClientRect().width),
  ).toBeGreaterThanOrEqual(24);
  const mobileLayout = await page.locator("#board-scroll").evaluate((element) => {
    const cell = element.querySelector<HTMLElement>(".cell");
    return {
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      cellFont: cell === null ? 0 : Number.parseFloat(getComputedStyle(cell).fontSize),
    };
  });
  expect(mobileLayout.scrollWidth).toBeGreaterThan(mobileLayout.clientWidth);
  expect(mobileLayout.documentWidth).toBeLessThanOrEqual(mobileLayout.viewportWidth);
  expect(mobileLayout.cellFont).toBeGreaterThanOrEqual(12);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(250);
  await expect(page.locator("#timer-value")).toHaveText("00:00.0");
  await expect.poll(() => workerUrls.length).toBeGreaterThan(0);
  await expect(page.locator('.cell.closed[aria-label*="지뢰"]')).toHaveCount(0);
  await expect(page.locator(".cell.mine")).toHaveCount(0);

  // Hints do not start the timer before the player makes a board move. The random expert board
  // may exhaust the solver budget, so wait for the request to settle without requiring a proof.
  await page.locator("#hint-button").click();
  await expect.poll(async () => {
    const button = page.locator("#hint-button");
    return (await button.isEnabled()) && (await button.textContent()) === "힌트";
  }, { timeout: 30_000 }).toBe(true);
  await expect(page.locator("#timer-value")).toHaveText("00:00.0");
  await expect.poll(() =>
    page.evaluate(() => (window as Window & { __musicPlayCount?: number }).__musicPlayCount ?? 0),
  ).toBeGreaterThan(0);
  await expect(page.locator("#music-button")).toHaveText("배경 음악: 켬");
  await page.locator("#music-button").click();
  await expect(page.locator("#music-button")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#music-button")).toHaveText("배경 음악: 끔");

  // Switch to a tiny classic board so the remaining Worker race and reveal checks are deterministic.
  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("3");
  await page.locator("#custom-height").fill("3");
  await page.locator("#custom-mines").fill("1");
  await page.locator("#auto-start-enabled").uncheck();
  await page.locator("#new-game").click();
  await expect(page.locator("#status-value")).toHaveText("첫 공개 대기");
  const soundsBeforeReveal = await page.evaluate(() => (window as Window & { __tileSoundPlayCount?: number }).__tileSoundPlayCount ?? 0);
  await page.locator(".cell").nth(4).click();
  await expect(page.locator("#status-value")).toHaveText("진행 중");
  expect(await page.evaluate(() => (window as Window & { __tileSoundPlayCount?: number }).__tileSoundPlayCount)).toBe(soundsBeforeReveal + 1);
  await page.locator("#sound-button").click();
  await expect(page.locator("#sound-button")).toHaveAttribute("aria-pressed", "false");
  await page.locator(".cell.closed").first().click({ button: "right" });
  expect(await page.evaluate(() => (window as Window & { __tileSoundPlayCount?: number }).__tileSoundPlayCount)).toBe(soundsBeforeReveal + 1);
  await page.locator(".cell.flagged").first().click({ button: "right" });
  await expect(page.locator(".cell.flagged")).toHaveCount(0);

  // Start a hint and change the board in the same task. The late Worker response must not apply.
  await page.evaluate(() => {
    const hint = document.querySelector<HTMLButtonElement>("#hint-button");
    const cell = document.querySelector<HTMLButtonElement>(".cell.closed");
    if (hint === null || cell === null) throw new Error("expected a playable board and hint button");
    hint.click();
    cell.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }));
  });
  await expect(page.locator("#status-line")).toContainText("취소");
  await expect(page.locator(".cell.flagged")).toHaveCount(1);
  await expect(page.locator(".hinted")).toHaveCount(0);
  await expect.poll(() => page.locator("#timer-value").textContent()).not.toBe("00:00.0");

  await page.locator(".cell.flagged").first().click({ button: "right" });
  await expect(page.locator(".cell.flagged")).toHaveCount(0);
  await page.locator("#hint-button").click();
  await expect(page.locator("#status-line")).toContainText(/추론 힌트:|구제 힌트:/, {
    timeout: 30_000,
  });
  await expect(page.locator(".hinted")).toHaveCount(1);

  expect(workerUrls.length).toBeGreaterThan(1);
  expect(workerUrls.every((url) => url.startsWith("blob:"))).toBe(true);
  expect(externalRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("does not count a chord misclick as a wasted input", async ({ page }) => {
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });

  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("3");
  await page.locator("#custom-height").fill("3");
  await page.locator("#custom-mines").fill("1");
  await page.locator("#auto-start-enabled").uncheck();
  await page.locator("#new-game").click();
  await expect(page.locator("#status-value")).toHaveText("첫 공개 대기");

  // The centre of a 3x3 board holding one mine is safe and shows a 1. Clicking it again with no
  // matching flag is a chord misclick, not a wasted board input.
  await page.locator(".cell").nth(4).click();
  await expect(page.locator("#status-value")).toHaveText("진행 중");
  await page.locator(".cell").nth(4).click();
  await expect(page.locator("#status-line")).toContainText("조작 미스");

  for (let attempt = 0; attempt < 12; attempt += 1) {
    if ((await page.locator("#result-title").textContent()) === "승리") break;
    await expect(page.locator("#hint-button")).toBeEnabled();
    await page.locator("#hint-button").click();
    await expect.poll(async () => {
      const title = await page.locator("#result-title").textContent();
      const button = page.locator("#hint-button");
      return title === "승리" || ((await button.isEnabled()) && (await button.textContent()) === "힌트");
    }).toBe(true);
  }
  await expect(page.locator("#result-title")).toHaveText("승리");
  await expect(page.locator("#result-stats")).toContainText(/입력1 \(유효\s1 \/ 낭비\s0\)/);
});

test("keeps mobile cells readable and enables flag mode only during play", async ({ page }) => {
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() =>
    page.locator(".cell").first().evaluate((element) => element.getBoundingClientRect().width),
  ).toBeGreaterThanOrEqual(24);
  const mobileLayout = await page.locator("#board-scroll").evaluate((element) => {
    const cell = element.querySelector<HTMLElement>(".cell");
    return {
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      cellFont: cell === null ? 0 : Number.parseFloat(getComputedStyle(cell).fontSize),
    };
  });
  expect(mobileLayout.scrollWidth).toBeGreaterThan(mobileLayout.clientWidth);
  expect(mobileLayout.documentWidth).toBeLessThanOrEqual(mobileLayout.viewportWidth);
  expect(mobileLayout.cellFont).toBeGreaterThanOrEqual(12);

  // The auto-start handoff leaves the board playable, so flag mode is available.
  await expect(page.locator("#flag-button")).toBeEnabled();
  await page.locator("#flag-button").click();
  await expect(page.locator("#flag-button")).toHaveAttribute("aria-pressed", "true");

  // A new classic game has no first reveal yet: flag mode must be off and disabled.
  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("3");
  await page.locator("#custom-height").fill("3");
  await page.locator("#custom-mines").fill("1");
  await page.locator("#auto-start-enabled").uncheck();
  await page.locator("#new-game").click();
  await expect(page.locator("#status-value")).toHaveText("첫 공개 대기");
  await expect(page.locator("#flag-button")).toBeDisabled();
  await expect(page.locator("#flag-button")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#flag-button")).toHaveText("깃발 모드: 끔");

  // The first reveal opens play; only then may the flag-mode control be used.
  await page.locator(".cell").nth(4).click();
  await expect(page.locator("#status-value")).toHaveText("진행 중");
  await expect(page.locator("#flag-button")).toBeEnabled();
  await expect(page.locator("#flag-button")).toHaveAttribute("aria-pressed", "false");
});

test("persists a multi-input win with fractional elapsed time across reload", async ({ page }) => {
  // Chromium timestamps are fractional. Force a fractional sequence so this regression still
  // exercises the old integer-only validator on platforms with a coarser clock.
  await page.addInitScript(() => {
    let tick = 0;
    Object.defineProperty(performance, "now", {
      configurable: true,
      value: () => {
        tick += 1;
        return 1_000.37 + tick * 123.4567;
      },
    });
  });
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });

  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("3");
  await page.locator("#custom-height").fill("3");
  await page.locator("#custom-mines").fill("1");
  await page.locator("#auto-start-enabled").uncheck();
  await page.locator("#new-game").click();
  await expect(page.locator("#status-value")).toHaveText("첫 공개 대기");

  // The center of a 3x3 board with one mine is always safe and always has one adjacent mine, so
  // the first reveal cannot finish the game. Two flag inputs then make this a real multi-input win.
  await page.locator(".cell").nth(4).click();
  await expect(page.locator("#status-value")).toHaveText("진행 중");
  await page.locator(".cell.closed").first().click({ button: "right" });
  await expect(page.locator(".cell.flagged")).toHaveCount(1);
  await page.locator(".cell.flagged").first().click({ button: "right" });
  await expect(page.locator(".cell.flagged")).toHaveCount(0);

  for (let attempt = 0; attempt < 12; attempt += 1) {
    if ((await page.locator("#result-title").textContent()) === "승리") break;
    await expect(page.locator("#hint-button")).toBeEnabled();
    await page.locator("#hint-button").click();
    await expect.poll(async () => {
      const title = await page.locator("#result-title").textContent();
      const button = page.locator("#hint-button");
      return title === "승리" || ((await button.isEnabled()) && (await button.textContent()) === "힌트");
    }).toBe(true);
  }
  await expect(page.locator("#result-title")).toHaveText("승리");
  await expect(page.locator("#result-stats")).toContainText("효율");
  await expect(page.locator("#result-stats")).not.toContainText("효율 —");
  await expect.poll(() => page.locator("#timer-value").textContent()).not.toBe("00:00.0");

  await page.locator("#victory-high-scores").click();
  const storageStatus = await page.locator("#high-score-storage-status").textContent();
  expect(storageStatus).toContain("보드 크기");
  await page.locator("#high-scores-close").click();

  const stored = await page.evaluate(() => {
    const raw = localStorage.getItem("shp-minesweeper.high-scores.v1");
    return raw === null ? null : JSON.parse(raw);
  });
  expect(stored).not.toBeNull();
  const scores = (stored as { scores: Array<{ elapsedMs: number; width: number }> }).scores;
  expect(scores).toHaveLength(1);
  expect(scores[0]?.width).toBe(3);
  expect(scores[0]?.elapsedMs).toBeGreaterThan(0);
  expect(Number.isInteger(scores[0]?.elapsedMs)).toBe(false);

  await page.reload();
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });
  await page.locator("#high-scores-button").click();
  await expect(page.locator("#high-scores-dialog")).toBeVisible();
  const persistedScore = page.locator("#no-rescue-high-score-list li, #rescue-high-score-list li").filter({
    hasText: "3×3 · 지뢰 1 · 클래식",
  });
  await expect(persistedScore).toHaveCount(1);
  await expect(persistedScore).toContainText(/효율\s+\d+\.\d+%/);
});

test("shows local high scores after a human victory", async ({ page }) => {
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });

  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("2");
  await page.locator("#custom-height").fill("2");
  await page.locator("#custom-mines").fill("3");
  await page.locator("#auto-start-enabled").uncheck();
  await page.locator("#new-game").click();
  await page.locator(".cell").first().click();
  await expect(page.locator("#result-title")).toHaveText("승리");
  await expect(page.locator("#victory-dialog")).toBeVisible();
  await expect(page.locator("#victory-stats")).toContainText("시간");

  await page.locator("#victory-high-scores").click();
  await expect(page.locator("#high-scores-dialog")).toBeVisible();
  await expect(page.locator("#no-rescue-high-score-list li")).toHaveCount(1);
  await expect(page.locator("#no-rescue-high-score-list li").first()).toContainText("2×2 · 지뢰 3 · 클래식");
  await expect(page.locator("#no-rescue-high-score-list li").first()).toContainText("힌트 추론 0 / 구제 0");
  await expect(page.locator("#rescue-high-score-list li").first()).toContainText("구제 힌트를 사용해 이긴 기록이 없습니다.");
  await expect(page.locator("#high-score-config option")).toContainText("2×2 · 지뢰 3 · 클래식");

  const storageStatus = await page.locator("#high-score-storage-status").textContent();
  if (storageStatus?.startsWith("보드 크기")) {
    await page.reload();
    await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });
    await page.locator("#high-scores-button").click();
    await expect(page.locator("#no-rescue-high-score-list li")).toHaveCount(1);
    await expect(page.locator("#no-rescue-high-score-list li").first()).toContainText("2×2 · 지뢰 3 · 클래식");
  }
});

test("uses the Clue by Clue title and shows 3BV for generated boards", async ({ page }) => {
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page).toHaveTitle(/Clue by Clue/);
  await expect(page.locator("h1")).toHaveText("Clue by Clue");
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });
  await expect(page.locator("#threebv-value")).toHaveText(/^[1-9]\d*$/);
  const numberColors = await page.evaluate(() => {
    const colors: string[] = [];
    for (let number = 1; number <= 8; number += 1) {
      const cell = document.createElement("button");
      cell.className = `cell open n${number}`;
      document.body.append(cell);
      colors.push(getComputedStyle(cell).color);
      cell.remove();
    }
    return colors;
  });
  expect(new Set(numberColors).size).toBe(8);

  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("3");
  await page.locator("#custom-height").fill("3");
  await page.locator("#custom-mines").fill("1");
  await page.locator("#auto-start-enabled").uncheck();
  await page.locator("#new-game").click();
  await expect(page.locator("#status-value")).toHaveText("첫 공개 대기");
  await expect(page.locator("#threebv-value")).toHaveText("—");

  await page.locator(".cell").nth(4).click();
  await expect(page.locator("#status-value")).toHaveText("진행 중");
  await expect(page.locator("#threebv-value")).toHaveText(/^[1-9]\d*$/);
});

test("pauses the clock and fully covers the board until resumed", async ({ page }) => {
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });

  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("3");
  await page.locator("#custom-height").fill("3");
  await page.locator("#custom-mines").fill("1");
  await page.locator("#auto-start-enabled").uncheck();
  await page.locator("#new-game").click();
  await page.locator(".cell").nth(4).click();
  await expect(page.locator("#status-value")).toHaveText("진행 중");
  await expect.poll(() => page.locator("#timer-value").textContent()).not.toBe("00:00.0");

  await page.locator("#pause-button").click();
  await expect(page.locator("#status-value")).toHaveText("일시정지");
  await expect(page.locator("#pause-button")).toHaveText("계속하기");
  await expect(page.locator("#board-pause")).toBeVisible();
  await expect(page.locator(".cell").first()).toHaveAttribute("aria-disabled", "true");

  const coverage = await page.evaluate(() => {
    const board = document.querySelector<HTMLElement>("#board");
    const overlay = document.querySelector<HTMLElement>("#board-pause");
    if (board === null || overlay === null) throw new Error("missing board or pause overlay");
    const boardBox = board.getBoundingClientRect();
    const overlayBox = overlay.getBoundingClientRect();
    return {
      width: overlayBox.width >= boardBox.width,
      height: overlayBox.height >= boardBox.height,
    };
  });
  expect(coverage).toEqual({ width: true, height: true });
  // Pausing must also hide the board from assistive tech, or the position could be read while
  // the clock is stopped.
  await expect(page.locator("#board")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("#board")).toHaveAttribute("inert", "");

  const frozen = await page.locator("#timer-value").textContent();
  await page.waitForTimeout(450);
  await expect(page.locator("#timer-value")).toHaveText(frozen ?? "");

  await page.locator("#pause-button").click();
  await expect(page.locator("#status-value")).toHaveText("진행 중");
  await expect(page.locator("#board-pause")).toBeHidden();
  await expect(page.locator("#board")).not.toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("#board")).not.toHaveAttribute("inert", "");
  await expect.poll(() => page.locator("#timer-value").textContent()).not.toBe(frozen);
});

test("does not show efficiency after a loss", async ({ page }) => {
  const seed = 12_345;
  const width = 9;
  const height = 9;
  const mines = 10;
  const firstReveal = { row: 4, col: 4 };
  const truth = generateBoard(
    { mode: "classic", width, height, mines, firstReveal },
    seed,
  );
  const mineIndex = truth.mines.findIndex((isMine) => isMine === 1);
  const totalBV = totalThreeBV(truth);
  expect(totalBV / 2).toBeGreaterThan(1);
  expect(mineIndex).toBeGreaterThanOrEqual(0);

  await page.addInitScript((fixedSeed: number) => {
    Object.defineProperty(window.crypto, "getRandomValues", {
      configurable: true,
      value(values: Uint32Array) {
        values[0] = fixedSeed;
        return values;
      },
    });
  }, seed);
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });
  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill(String(width));
  await page.locator("#custom-height").fill(String(height));
  await page.locator("#custom-mines").fill(String(mines));
  await page.locator("#auto-start-enabled").uncheck();
  await page.locator("#new-game").click();
  await page.locator(".cell").nth(firstReveal.row * width + firstReveal.col).click();
  await expect(page.locator("#status-value")).toHaveText("진행 중");
  await page.locator(".cell").nth(mineIndex).click();
  await expect(page.locator("#status-value")).toHaveText("패배");
  await expect(page.locator("#result-stats")).toContainText("입력2 (유효 2 / 낭비 0)");
  await expect(page.locator("#result-stats")).not.toContainText("효율");
});

test("summarizes undiscovered mines and sorts high scores by 3BV and efficiency", async ({ page }) => {
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });

  // A 2x2 board with three mines has one safe cell, so the first reveal wins immediately and the
  // three unrevealed mines are all reported as undiscovered.
  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("2");
  await page.locator("#custom-height").fill("2");
  await page.locator("#custom-mines").fill("3");
  await page.locator("#auto-start-enabled").uncheck();
  await page.locator("#new-game").click();
  await page.locator(".cell").first().click();
  await expect(page.locator("#result-title")).toHaveText("승리");
  await expect(page.locator("#result-stats")).toContainText("맞게 표시 0 · 실패 0 · 미발견 3");
  await expect(page.locator("#victory-dialog")).toBeVisible();
  await expect(page.locator("#victory-stats")).toContainText("100.0%");

  await page.locator("#victory-high-scores").click();
  const score = page.locator("#no-rescue-high-score-list li").first();
  await expect(score).toContainText("3BV 1");
  await expect(score).toContainText("효율 100.0%");

  await page.locator("#high-score-sort").selectOption("threeBV");
  await expect(score.locator("strong")).toHaveText("1. 1 3BV");
  await page.locator("#high-score-sort").selectOption("efficiency");
  await expect(score.locator("strong")).toHaveText("1. 효율 100.0%");
});

test("shows the top five scores per track using the selected metric", async ({ page }) => {
  const scores = [0, 1].flatMap((track) =>
    Array.from({ length: 7 }, (_, index) => {
      const rank = index + 1;
      return {
        wonAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
        elapsedMs: rank * 1000,
        width: 30,
        height: 16,
        mines: 99,
        startMode: "auto",
        autoStartSettings: { targetSafeCount: 10, clickLimit: 20 },
        autoClicks: 1,
        deducedHints: rank,
        rescueHints: track,
        threeBV: rank * 10,
        remainingThreeBV: (8 - rank) * 10,
        inputs: 1,
      };
    }),
  );
  await page.addInitScript((storedScores) => {
    localStorage.setItem(
      "shp-minesweeper.high-scores.v1",
      JSON.stringify({ schemaVersion: 1, scores: storedScores }),
    );
  }, scores);
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });
  await page.locator("#high-scores-button").click();

  const noRescueList = page.locator("#no-rescue-high-score-list");
  const rescueList = page.locator("#rescue-high-score-list");
  const expectVisibleRanks = async (expected: number[]) => {
    for (const list of [noRescueList, rescueList]) {
      await expect(list.locator("li")).toHaveCount(5);
      const rows = await list.locator("li span").allTextContents();
      expect(rows.map((row) => Number(row.match(/힌트 추론\s+(\d+)/u)?.[1]))).toEqual(expected);
    }
  };

  await expectVisibleRanks([1, 2, 3, 4, 5]);
  await page.locator("#high-score-sort").selectOption("threeBV");
  await expectVisibleRanks([7, 6, 5, 4, 3]);
  await page.locator("#high-score-sort").selectOption("efficiency");
  await expectVisibleRanks([1, 2, 3, 4, 5]);
});

test("preserves grouped values while panels wrap at responsive widths", async ({ page }) => {
  expect(translate("ko", "result.threeBV", { total: 179, remaining: 171 })).toBe(
    "전체\u00a0179, 잔여\u00a0171",
  );
  expect(translate("en", "result.threeBV", { total: 179, remaining: 171 })).toBe(
    "total\u00a0179, remaining\u00a0171",
  );

  await page.addInitScript(() => {
    localStorage.setItem("shp-minesweeper.high-scores.v1", JSON.stringify({
      schemaVersion: 1,
      scores: [{
        wonAt: "2026-11-15T00:00:00.000Z",
        elapsedMs: 5_000,
        width: 30,
        height: 16,
        mines: 99,
        startMode: "auto",
        autoStartSettings: { targetSafeCount: 10, clickLimit: 20 },
        autoClicks: 10,
        deducedHints: 1,
        rescueHints: 0,
        threeBV: 179,
        remainingThreeBV: 171,
        inputs: 100,
      }],
    }));
  });
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page.locator(".hero p")).toHaveText("답답함을 줄여서 더 재미있어진 지뢰찾기");
  await page.locator("#high-scores-button").click();

  const details = page.locator("#no-rescue-high-score-list li span").first();
  await expect(details).toContainText("3BV");
  const states = [];
  for (const width of [320, 390, 560, 700, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    states.push(await details.evaluate((element) => {
      const node = element.firstChild;
      if (!(node instanceof Text)) throw new Error("expected score details text");
      const text = node.textContent;
      const fragmentCount = (fragment: string): number => {
        const start = text.indexOf(fragment);
        if (start < 0) return 0;
        const range = document.createRange();
        range.setStart(node, start);
        range.setEnd(node, start + fragment.length);
        return range.getClientRects().length;
      };
      const all = document.createRange();
      all.selectNodeContents(element);
      const dialog = document.querySelector<HTMLDialogElement>("#high-scores-dialog");
      if (dialog === null) throw new Error("missing high scores dialog");
      return {
        lineCount: all.getClientRects().length,
        valueGroups: [fragmentCount("3BV\u00a0179,"), fragmentCount("잔여\u00a0171")],
        pageOverflows: document.documentElement.scrollWidth > window.innerWidth,
        dialogOverflows: dialog.scrollWidth > dialog.clientWidth + 1,
        wordBreak: getComputedStyle(document.querySelector(".app-shell")!).wordBreak,
      };
    }));
  }

  expect(states[0]?.lineCount).toBeGreaterThan(states.at(-1)?.lineCount ?? 0);
  expect(states.every((state) =>
    state.valueGroups.every((count) => count === 1) &&
    !state.pageOverflows &&
    !state.dialogOverflows &&
    state.wordBreak === "keep-all",
  )).toBe(true);

  await page.locator("#high-scores-close").click();
  await page.locator("#language-select").selectOption("en");
  await page.locator("#high-scores-button").click();
  expect(await details.textContent()).toContain("3BV\u00a0179, remaining\u00a0171");
  await page.setViewportSize({ width: 320, height: 900 });
  const englishGroups = await details.evaluate((element) => {
    const node = element.firstChild;
    if (!(node instanceof Text)) throw new Error("expected score details text");
    const text = node.textContent ?? "";
    return ["3BV\u00a0179,", "remaining\u00a0171"].map((fragment) => {
      const start = text.indexOf(fragment);
      if (start < 0) return 0;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + fragment.length);
      return range.getClientRects().length;
    });
  });
  expect(englishGroups).toEqual([1, 1]);
});

test("defaults to English and remembers the selected language", async ({ page }) => {
  await page.goto(`${pathToFileURL(resolve("dist/minesweeper.html")).href}#english-default`);
  await expect(page.locator("#auto-start-report")).toContainText("Auto-start:", { timeout: 30_000 });
  await expect(page.locator("#language-select")).toHaveValue("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle("Clue by Clue · Offline Minesweeper");
  await expect(page.locator("#new-game")).toHaveText("New game");
  await expect(page.locator(".hero p")).toHaveText("Less frustration, more fun in Minesweeper.");
  await expect(page.locator("#hint-button")).toHaveText("Hint");
  await expect(page.locator("#settings-title")).toHaveText("New game settings");
  await expect(page.getByLabel("Prevent mine misclicks")).toBeChecked();
  await expect(page.locator("#mine-guard-help")).toHaveText(
    "The first left-click on a tile shown as a mine by revealed clues is blocked. Right-click to flag it, or click the same tile again to open it.",
  );
  await expect(page.locator("#difficulty option[value=beginner]")).toHaveText("Beginner · 9×9 / 10");
  await expect(page.locator("#board")).toHaveAttribute("aria-label", "Minesweeper board");

  await page.locator("#language-select").selectOption("ko");
  await expect(page.locator("html")).toHaveAttribute("lang", "ko");
  await expect(page.locator("#new-game")).toHaveText("새 게임");
  await expect(page.locator(".hero p")).toHaveText("답답함을 줄여서 더 재미있어진 지뢰찾기");
  await page.reload();
  await expect(page.locator("#language-select")).toHaveValue("ko");
  await expect(page.locator("#new-game")).toHaveText("새 게임");
  await page.locator("#language-select").selectOption("en");
  await expect(page.locator("#new-game")).toHaveText("New game");

  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("1");
  await page.locator("#new-game").click();
  await expect(page.locator("#status-line")).toContainText("Width must be an integer from 2 to 40.");
  await page.locator("#custom-width").fill("2");
  await page.locator("#custom-height").fill("2");
  await page.locator("#custom-mines").fill("3");
  await page.locator("#auto-start-enabled").uncheck();
  await page.locator("#new-game").click();
  await page.locator(".cell").first().click();
  await expect(page.locator("#result-title")).toHaveText("Victory");
  await expect(page.locator("#victory-dialog")).toBeVisible();
  await expect(page.locator("#victory-title")).toHaveText("🎉 Congratulations!");
  await expect(page.locator("#victory-stats")).toContainText("Efficiency");
  await expect(page.locator("#victory-stats")).toContainText("100.0%");
  await expect(page.locator(".cell").first()).toHaveAttribute("aria-label", /Row 1, column 1, open/);
  await expect(page.locator("#result-stats")).toContainText("Efficiency");
  await expect(page.locator("#result-stats")).toContainText("100.0%");
  await page.locator("#victory-high-scores").click();
  await expect(page.locator("#high-scores-title")).toHaveText("High scores");
  await expect(page.locator("#high-score-sort option[value=efficiency]")).toHaveText("Efficiency (highest first)");
  await expect(page.locator("#no-rescue-high-score-list li").first()).toContainText("2×2 · 3 mines · Classic");
  await expect(page.locator("#no-rescue-high-score-list li").first()).toContainText("efficiency 100.0%");

  await page.reload();
  await expect(page.locator("#auto-start-report")).toContainText("Auto-start:", { timeout: 30_000 });
  await expect(page.locator("#language-select")).toHaveValue("en");
  await expect(page.locator("#new-game")).toHaveText("New game");
  const visibleText = await page.locator("#app").innerText();
  expect(visibleText.replace("한국어", "")).not.toMatch(/[가-힣]/u);
});

test("plays embedded Ogg background music natively and fades it on toggle", async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as Window & { __musicTracks?: HTMLAudioElement[] };
    state.__musicTracks = [];
    const original = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.src.startsWith("data:application/ogg")) state.__musicTracks?.push(this);
      return original.call(this);
    };
  });
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });
  await page.locator("#new-game").click();

  await expect.poll(() => page.evaluate(() => {
    const tracks = (window as Window & { __musicTracks?: HTMLAudioElement[] }).__musicTracks ?? [];
    return tracks.some((track) => track.readyState >= 2 && !track.paused && track.volume > 0);
  })).toBe(true);
  const track = await page.evaluate(() => {
    const first = (window as Window & { __musicTracks?: HTMLAudioElement[] }).__musicTracks?.[0];
    return first === undefined
      ? null
      : { duration: first.duration, currentTime: first.currentTime, error: first.error?.message ?? null };
  });
  expect(track).not.toBeNull();
  expect(track?.duration).toBeGreaterThan(10);
  expect(track?.error).toBeNull();

  // Force the active voice near the end. A partner voice must start and crossfade instead of
  // exposing the native media-loop seam.
  await page.evaluate(() => {
    const first = (window as Window & { __musicTracks?: HTMLAudioElement[] }).__musicTracks?.[0];
    if (first !== undefined) first.currentTime = first.duration - 0.4;
  });
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __musicTracks?: HTMLAudioElement[] }).__musicTracks?.length ?? 0,
  )).toBeGreaterThanOrEqual(2);
  await expect.poll(() => page.evaluate(() => {
    const tracks = (window as Window & { __musicTracks?: HTMLAudioElement[] }).__musicTracks ?? [];
    const partner = tracks[tracks.length - 1];
    return partner !== undefined && !partner.paused && partner.volume > 0 && partner.currentTime > 0;
  })).toBe(true);

  await page.locator("#music-button").click();
  await expect(page.locator("#music-button")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => page.evaluate(() => {
    const tracks = (window as Window & { __musicTracks?: HTMLAudioElement[] }).__musicTracks ?? [];
    return tracks.every((audio) => audio.paused || audio.volume === 0);
  })).toBe(true);
});

test("plays embedded WAV samples with a browser-supported data URL MIME type", async ({ page }) => {
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });
  await page.evaluate(() => {
    const debug = window as Window & { __tileAudioResult?: string; __tileAudioSource?: string };
    const nativePlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      debug.__tileAudioSource = this.currentSrc || this.src;
      return nativePlay.call(this).then(
        () => { debug.__tileAudioResult = "played"; },
        (error: unknown) => {
          debug.__tileAudioResult = error instanceof Error ? error.name : String(error);
          throw error;
        },
      );
    };
  });

  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("2");
  await page.locator("#custom-height").fill("2");
  await page.locator("#custom-mines").fill("3");
  await page.locator("#auto-start-enabled").uncheck();
  await page.locator("#new-game").click();
  await page.locator(".cell").first().click();
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __tileAudioResult?: string }).__tileAudioResult,
  )).toBe("played");
  const source = await page.evaluate(() =>
    (window as Window & { __tileAudioSource?: string }).__tileAudioSource,
  );
  expect(source).toMatch(/^data:audio\/wav;base64,/);
});

test("maps tile actions and outcomes to stable, distinct sounds", async ({ page }) => {
  await page.addInitScript(() => {
    const seeds = [12_345, 0, 1];
    let seedIndex = 0;
    Object.defineProperty(window.crypto, "getRandomValues", {
      configurable: true,
      value(values: Uint32Array) {
        values[0] = seeds[seedIndex] ?? 1;
        seedIndex += 1;
        return values;
      },
    });
    const soundState = window as Window & {
      __playedSoundSources?: string[];
      __playbackStatuses?: string[];
    };
    soundState.__playedSoundSources = [];
    soundState.__playbackStatuses = [];
    const nativePlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const sources = soundState.__playedSoundSources ?? [];
      const statuses = soundState.__playbackStatuses ?? [];
      soundState.__playedSoundSources = sources;
      soundState.__playbackStatuses = statuses;
      const index = sources.push(this.src) - 1;
      return nativePlay.call(this).then(
        () => { statuses[index] = "played"; },
        (error: unknown) => {
          statuses[index] = error instanceof Error ? error.name : String(error);
          throw error;
        },
      );
    };
  });
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });
  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("2");
  await page.locator("#custom-height").fill("2");
  await page.locator("#custom-mines").fill("2");
  await page.locator("#auto-start-enabled").uncheck();

  let revealCue: string | undefined;
  let flagCue: string | undefined;
  let lossCue: string | undefined;
  let victoryCue: string | undefined;
  for (let attempt = 0; attempt < 3 && (lossCue === undefined || victoryCue === undefined); attempt += 1) {
    await page.locator("#new-game").click();
    const sourceCount = await page.evaluate(() =>
      (window as Window & { __playedSoundSources?: string[] }).__playedSoundSources?.length ?? 0,
    );
    await page.locator(".cell").first().click();
    await expect(page.locator("#status-value")).toHaveText("진행 중");
    await page.locator(".cell.closed").first().click({ button: "right" });
    await page.locator(".cell.flagged").first().click({ button: "right" });
    await page.locator(".cell.closed").first().click();
    const status = await page.locator("#status-value").textContent();
    const cues = await page.evaluate((start) =>
      (window as Window & { __playedSoundSources?: string[] }).__playedSoundSources?.slice(start) ?? [],
      sourceCount,
    );
    expect(cues).toHaveLength(4);
    await expect.poll(() => page.evaluate((start) =>
      (window as Window & { __playbackStatuses?: string[] }).__playbackStatuses?.slice(start).length ?? 0,
      sourceCount,
    )).toBe(4);
    const playbackStatuses = await page.evaluate((start) =>
      (window as Window & { __playbackStatuses?: string[] }).__playbackStatuses?.slice(start) ?? [],
      sourceCount,
    );
    expect(playbackStatuses).toEqual(["played", "played", "played", "played"]);
    revealCue ??= cues[0];
    flagCue ??= cues[1];
    expect(cues[1]).toBe(cues[2]);
    expect(cues[0]).toBe(revealCue);
    expect(cues[1]).toBe(flagCue);
    if (status === "패배") lossCue ??= cues[3];
    if (status === "승리") {
      await expect(page.locator("#victory-dialog")).toBeVisible();
      victoryCue ??= cues[3];
      await page.locator("#victory-close").click();
    }
    expect(cues[3]).toBe(status === "패배" ? lossCue : victoryCue);
  }

  expect(lossCue).toBeDefined();
  expect(victoryCue).toBeDefined();
  expect(new Set([revealCue, flagCue, lossCue, victoryCue]).size).toBe(4);
  expect(revealCue).toBe(embeddedWavDataUrl("src/assets/kenney-ui-click1-low.wav"));
  expect(flagCue).toBe(embeddedWavDataUrl("src/assets/kenney-ui-switch13-low.wav"));
  // The frequent action cues play at 75% of their 44.1 kHz source rate, lowering pitch by about five semitones.
  expect(embeddedWavSampleRate(revealCue)).toBe(33_075);
  expect(embeddedWavSampleRate(flagCue)).toBe(33_075);
  expect(embeddedWavSampleRate(lossCue)).toBe(44_100);
});

test("explains deduced hints below the board without covering the cells", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window.crypto, "getRandomValues", {
      configurable: true,
      value(values: Uint32Array) {
        values[0] = 8;
        return values;
      },
    });
  });
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("5");
  await page.locator("#custom-height").fill("5");
  await page.locator("#custom-mines").fill("5");
  await page.locator("#target-safe-count").fill("1");
  await page.locator("#click-limit").fill("1");
  await page.locator("#new-game").click();
  await expect(page.locator("#auto-start-report")).toContainText("확정 안전 후보 3개", { timeout: 30_000 });
  await page.locator("#hint-button").click();
  await expect(page.locator("#status-line")).toContainText("추론 힌트:", { timeout: 30_000 });
  await expect(page.locator("#hint-explanation")).toBeVisible();
  await expect(page.locator("#hint-explanation-summary")).toContainText("공개된 모든 숫자");
  await expect(page.locator("#hint-explanation-clues")).toContainText("전체 지뢰 수: 5개");
  await page.locator("#language-select").selectOption("en");
  await expect(page.locator("#hint-explanation-summary")).toContainText("No board that satisfies all revealed numbers");
  await expect(page.locator("#hint-explanation-clues")).toContainText("Total mines: 5");
  await expect(page.locator(".cell.hinted")).toHaveCount(1);
  expect(await page.locator(".cell.hint-related").count()).toBeGreaterThanOrEqual(1);

  const bounds = await page.evaluate(() => {
    const board = document.querySelector<HTMLElement>("#board");
    const explanation = document.querySelector<HTMLElement>("#hint-explanation");
    if (board === null || explanation === null) throw new Error("missing board or explanation");
    return {
      boardBottom: board.getBoundingClientRect().bottom,
      explanationTop: explanation.getBoundingClientRect().top,
    };
  });
  expect(bounds.explanationTop).toBeGreaterThanOrEqual(bounds.boardBottom);
});

test("enhanced hints repeat through the offline Worker and expose a labeled toggle", async ({ page }) => {
  const workerUrls: string[] = [];
  page.on("worker", (worker) => workerUrls.push(worker.url()));
  await page.addInitScript(() => {
    Object.defineProperty(window.crypto, "getRandomValues", {
      configurable: true,
      value(values: Uint32Array) {
        values[0] = 8;
        return values;
      },
    });
  });
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("16");
  await page.locator("#custom-height").fill("16");
  await page.locator("#custom-mines").fill("40");
  await page.locator("#target-safe-count").fill("1");
  await page.locator("#click-limit").fill("1");
  await page.locator("#new-game").click();
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });
  await expect(page.locator("#hint-button")).toBeEnabled();

  const toggle = page.getByLabel("강화 힌트 반복");
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toHaveAttribute("aria-describedby", "enhanced-hint-help");
  await toggle.check();
  const workersBefore = workerUrls.length;
  const hintButton = page.locator("#hint-button");
  const openCells = page.locator("#board .cell.open");
  // Each activation must open at least one tile, including one made right after a stop.
  for (let activation = 0; activation < 2; activation += 1) {
    const openedBefore = await openCells.count();
    await hintButton.click();
    await expect.poll(async () => {
      const resultTitle = await page.locator("#result-title").textContent();
      return (await hintButton.isEnabled()) || resultTitle !== "";
    }, { timeout: 30_000 }).toBe(true);
    if ((await page.locator("#result-title").textContent()) !== "") break;
    expect(await openCells.count()).toBeGreaterThan(openedBefore);
    await expect(page.locator("#status-line")).toContainText("이제 직접 해 보세요!");
  }
  await expect(toggle).toBeChecked();
  expect(workerUrls.length - workersBefore).toBeGreaterThan(1);
});

test("does not record a hint-only victory without a timed player move", async ({ page }) => {
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });

  await page.locator("#difficulty").selectOption("custom");
  await page.locator("#custom-width").fill("2");
  await page.locator("#custom-height").fill("2");
  await page.locator("#custom-mines").fill("1");
  await page.locator("#target-safe-count").fill("20");
  await page.locator("#click-limit").fill("1");
  await page.locator("#new-game").click();
  await expect(page.locator("#auto-start-report")).toContainText("자동 시작:", { timeout: 30_000 });

  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.locator("#hint-button").click();
    await expect.poll(async () => {
      const title = await page.locator("#result-title").textContent();
      const button = page.locator("#hint-button");
      return title === "승리" || (await button.isEnabled() && (await button.textContent()) === "힌트");
    }).toBe(true);
    if ((await page.locator("#result-title").textContent()) === "승리") break;
  }
  await expect(page.locator("#result-title")).toHaveText("승리");
  await expect(page.locator("#timer-value")).toHaveText("00:00.0");
  await expect(page.locator("#result-stats")).toContainText("첫 사람 보드 입력 없이 끝난 판은 저장하지 않음");

  await page.locator("#victory-high-scores").click();
  await expect(page.locator("#no-rescue-high-score-list li")).toContainText("이 설정에서 구제 힌트 없이 이긴 기록이 없습니다.");
  await expect(page.locator("#rescue-high-score-list li")).toContainText("이 설정에서 구제 힌트를 사용해 이긴 기록이 없습니다.");
});

test("obvious-mine guard blocks once, then allows the same tile to open", async ({ page }) => {
  await startGuardGame(page);
  const toggle = page.locator("#mine-guard-enabled");
  await expect(toggle).toBeChecked();
  await expect(toggle).toHaveAttribute("aria-describedby", "mine-guard-help");

  const playCountBeforeGuard = await page.evaluate(() =>
    (window as Window & { __tileSoundPlayCount?: number }).__tileSoundPlayCount ?? 0,
  );
  await page.waitForTimeout(1_100);
  const elapsedBeforeGuard = Number((await page.locator("#timer-value").textContent())?.split(":")[1]);
  expect(elapsedBeforeGuard).toBeGreaterThanOrEqual(1);
  const target = page.locator(".cell").nth(1);
  await target.click();
  await expect(target).toHaveClass(/mine-guard-target/);
  await expect(target).toHaveClass(/closed/);
  await expect(page.locator(".cell").nth(0)).toHaveClass(/mine-guard-related/);
  await expect(page.locator("#status-value")).toHaveText("진행 중");
  await expect(page.locator("#status-line")).toContainText("지뢰로 확정되는 칸");
  await page.waitForTimeout(250);
  const elapsedAfterGuard = Number((await page.locator("#timer-value").textContent())?.split(":")[1]);
  expect(elapsedAfterGuard).toBeGreaterThan(elapsedBeforeGuard);
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __tileSoundPlayCount?: number }).__tileSoundPlayCount ?? 0,
  )).toBe(playCountBeforeGuard + 1);

  await target.click();
  await expect(page.locator("#status-value")).toHaveText("패배");
  await expect(page.locator("#result")).toContainText("입력2 (유효 2 / 낭비 0)");
});

test("flagging a guarded tile clears its pending highlight", async ({ page }) => {
  await startGuardGame(page);
  const target = page.locator(".cell").nth(1);
  await target.click();
  await expect(target).toHaveClass(/mine-guard-target/);

  await target.click({ button: "right" });
  await expect(target).toHaveClass(/flagged/);
  await expect(target).not.toHaveClass(/mine-guard-target/);
  await expect(page.locator(".cell").nth(0)).not.toHaveClass(/mine-guard-related/);
  await expect(page.locator("#status-value")).toHaveText("진행 중");
});

test("disabling the guard allows the first click to reveal an obvious mine", async ({ page }) => {
  await startGuardGame(page);
  await page.locator("#mine-guard-enabled").uncheck();
  await expect(page.locator("#mine-guard-enabled")).not.toBeChecked();
  await page.locator(".cell").nth(1).click();
  await expect(page.locator("#status-value")).toHaveText("패배");
  await expect(page.locator("#result")).toContainText("입력2 (유효 2 / 낭비 0)");
});

test("flag mode marks an obvious mine without invoking the reveal guard", async ({ page }) => {
  await startGuardGame(page);
  await page.locator("#flag-button").click();
  const target = page.locator(".cell").nth(1);
  await target.click();
  await expect(target).toHaveClass(/flagged/);
  await expect(target).not.toHaveClass(/mine-guard-target/);
  await expect(page.locator("#status-value")).toHaveText("진행 중");
});

test("mine-guard preference persists and keyboard reveal follows the guard", async ({ page }) => {
  await page.goto(pathToFileURL(resolve("dist/minesweeper.html")).href);
  const toggle = page.locator("#mine-guard-enabled");
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await page.reload();
  await expect(page.locator("#mine-guard-enabled")).not.toBeChecked();

  await startGuardGame(page);
  await page.locator("#mine-guard-enabled").check();
  const target = page.locator(".cell").nth(1);
  await target.focus();
  await page.keyboard.press("Enter");
  await expect(target).toHaveClass(/mine-guard-target/);
  await expect(page.locator("#status-value")).toHaveText("진행 중");
});

test("clicking a different tile clears the guard and proceeds normally", async ({ page }) => {
  await startGuardGame(page);
  const target = page.locator(".cell").nth(1);
  await target.click();
  await expect(target).toHaveClass(/mine-guard-target/);

  await page.locator(".cell").nth(8).click();
  await expect(page.locator("#status-value")).toHaveText("승리");
  await expect(target).not.toHaveClass(/mine-guard-target/);
  await expect(page.locator(".cell").nth(0)).not.toHaveClass(/mine-guard-related/);
});
