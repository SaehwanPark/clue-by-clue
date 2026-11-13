import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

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
    page.locator("#board-scroll").evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
  await page.waitForTimeout(250);
  await expect(page.locator("#timer-value")).toHaveText("00:00.0");
  await expect.poll(() => workerUrls.length).toBeGreaterThan(0);
  await expect(page.locator('.cell.closed[aria-label*="지뢰"]')).toHaveCount(0);
  await expect(page.locator(".cell.mine")).toHaveCount(0);

  // Hints do not start the timer before the player makes a board move.
  await page.locator("#hint-button").click();
  await expect(page.locator("#status-line")).toContainText(/추론 힌트:|구제 힌트:/, {
    timeout: 30_000,
  });
  await expect(page.locator("#timer-value")).toHaveText("00:00.0");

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

  await page.locator("#high-scores-button").click();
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

  await page.locator("#high-scores-button").click();
  await expect(page.locator("#no-rescue-high-score-list li")).toContainText("이 설정에서 구제 힌트 없이 이긴 기록이 없습니다.");
  await expect(page.locator("#rescue-high-score-list li")).toContainText("이 설정에서 구제 힌트를 사용해 이긴 기록이 없습니다.");
});
