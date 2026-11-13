# Verification

## Checks

- `npm run typecheck` — pass.
- `npm test` — pass (11 files, 98 tests).
- `npm run benchmark:solver` — pass; 144 deterministic snapshots measured (see the issue #6
  results below).
- `npm run build` — pass; generated `dist/minesweeper.html` (130,875 bytes). No external URLs,
  script/style references, or imports were found in the artifact.
- `npm run test:browser` — pass (3 Playwright smoke tests) against the generated artifact opened
  directly from `file://` when using the available Chromium binary override below.

The browser smoke tests check automatic-start handoff, first-human-input timer behavior and
requested defaults, full-width desktop gameplay with settings and instructions below it, responsive
expert-board fit at a narrow viewport, inlined Worker-backed hints,
cancellation of a pending hint when board input changes the revision, hidden mine-truth isolation,
a local score after a timed human victory, board-configuration filtering and separate rescue/no-rescue
score tracks, reload persistence, exclusion of a hint-only untimed victory, no external requests,
and no page or console errors.

## Issue #6 solver benchmark

Run `npm run benchmark:solver` to reproduce the seeded work-count sample. With solver `csp-v1`
and budget `dfs200k-dp2m-v1`, each board configuration contributed 48 snapshots: 12 generated
board seeds, sampled after 1, 3, 10, and 25 manually selected safe clicks. The shared reveal
engine applies zero expansion; solver input contains only the resulting public revealed numbers.
The benchmark uses board truth only to construct valid boards and choose safe benchmark clicks.
These are deterministic stress samples, not a random-player completion-rate estimate.

| Board | Snapshots | Complete | Incomplete | Incomplete with no eligible proven-safe hint | Median / max DFS nodes | Median / max DP iterations |
|---|---:|---:|---:|---:|---:|---:|
| Expert 30×16 / 99 | 48 | 44 (91.7%) | 4 (8.3%) | 0 | 460 / 200,001 | 14 / 286 |
| Custom 40×30 / 240 | 48 | 47 (97.9%) | 1 (2.1%) | 0 | 556 / 200,001 | 19 / 489 |
| Custom 40×30 / 360 | 48 | 48 (100%) | 0 | 0 | 864 / 140,303 | 30 / 468 |

Every measured snapshot had an eligible hint candidate. All incomplete results in this corpus still
contained at least one proven-safe eligible hint, so the observed rate of solver-budget exhaustion
causing a hint refusal was 0/144. The expert corpus does show that some snapshots reach the DFS
limit; its `200,001` diagnostic count includes the first rejected work attempt after the configured
200,000-node budget. Expand the corpus before treating these rates as representative of live play.
No budget or solver strategy change was made from this limited sample.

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
- Portable victory-record JSON import/export is not implemented in `v0.1.0`, so its round-trip
  behavior is not verified.
