import { defineConfig } from "@playwright/test";

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
  testDir: "./browser-tests",
  fullyParallel: false,
  reporter: "list",
  use: {
    browserName: "chromium",
    headless: true,
    ...(executablePath === undefined ? {} : { launchOptions: { executablePath } }),
  },
});
