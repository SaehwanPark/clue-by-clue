# Verification

## Checks

- `npm run typecheck` — pass.
- `npm test` — pass (10 files, 92 tests).
- `npm run build` — pass; generated `dist/minesweeper.html` (124,191 bytes).
- `npm run test:browser` — pass (3 Playwright smoke tests) against the generated artifact opened
  directly from `file://` when using the available Chromium binary override below.

The browser smoke tests check automatic-start handoff, first-human-input timer behavior and
requested defaults, full-width desktop gameplay with settings and instructions below it, responsive
expert-board fit at a narrow viewport, inlined Worker-backed hints,
cancellation of a pending hint when board input changes the revision, hidden mine-truth isolation,
a local score after a timed human victory, exclusion of a hint-only untimed victory, no external
requests, and no page or console errors.

## Browser environment

- Playwright 1.65.0, Node.js 22.22.2.
- Headless Chromium revision 1248, Chrome for Testing 156.0.8078.4.
- The local Playwright install expected Chromium revision 1254, which was not present. The available
  revision 1248 was selected explicitly with:

  ```sh
  PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/home/saehwan/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome \
    npm run test:browser
  ```

  On a clean development machine, install the browser expected by the lockfile with
  `npx playwright install chromium`, then run `npm run test:browser` without the override.
- Firefox was not installed, so cross-browser behavior is not verified here.
- JSON record export/import round-trip is not part of this target and is not yet available in this
  branch; verify it when record import/export is implemented.
