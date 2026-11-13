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
  await expect(page.locator("#difficulty")).toHaveValue("expert");
  await expect(page.locator("#target-safe-count")).toHaveValue("10");
  await expect(page.locator("#click-limit")).toHaveValue("20");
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
