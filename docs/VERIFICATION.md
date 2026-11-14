# Verification

## Checks

- `npm run typecheck` — pass.
- `npm test` — pass (11 files, 101 tests).
- `npm run benchmark:solver` — pass; 144 deterministic snapshots measured (see the issue #6
  results below).
- `npm run build` — pass; generated `dist/minesweeper.html` (131,811 bytes). No external URLs,
  script/style references, or imports were found in the artifact.
- `npm run test:browser` — pass (5 Playwright smoke tests) against the generated artifact opened
  directly from `file://` with the Playwright-managed Chromium build.
- Clean install — `npm ci` without flags passed in a fresh directory with npm 11.21.2 and npm
  12.2.2. `npm ls esbuild` resolves one 0.28.2 used by both the root build and Vite.

The browser smoke tests check automatic-start handoff, first-human-input timer behavior and
requested defaults, full-width desktop gameplay with settings and instructions below it, the
24 CSS px minimum cell size and internal board scrolling at a 390 px viewport, inlined
Worker-backed hints, cancellation of a pending hint when board input changes the revision, hidden
mine-truth isolation, a local score after a timed human victory, board-configuration filtering and
separate rescue/no-rescue score tracks, reload persistence, flag mode disabled before the classic
first reveal, a multi-input victory with fractional elapsed time surviving reload, exclusion of a
hint-only untimed victory, no external requests, and no page or console errors.

## Issue #8 verification

- High-score loading accepts finite non-negative fractional `elapsedMs` values. Unit tests cover an
  integer and a fractional score in one document, a fractional save/load round trip, and rejection
  of negative or non-numeric values.
- The browser regression wins a 3×3 / 1 board after the center reveal plus flag and unflag inputs,
  forces fractional `performance.now()` timestamps, verifies the stored `elapsedMs` is fractional,
  reloads the `file://` artifact, and finds the score again in its classic track. Before the fix the
  integer-only validator rejected the whole document and the track was empty.
- Mobile verification at 390×844 keeps the first cell at least 24 CSS px with a font of at least
  12 px, reports `board-scroll.scrollWidth > clientWidth`, and confirms the document itself does not
  overflow horizontally.
- Flag mode is disabled before the first reveal in a classic game, resets to off when a new game
  starts, and becomes enabled once the game is in the `playing` state.
- `npm ci` and `npm run build` were rerun after updating the lockfile. GitHub Actions run
  `43535932359` on PR #9 passed the workflow sequence on Node 24: `npm ci` without flags,
  typecheck, 101 tests, build, and artifact upload.
- 3BV/efficiency, post-game logical analysis, portable victory-record JSON import/export, and replay
  from the same start descriptor are not implemented in `v0.1.1`. Their planned order is recorded in
  `SPEC.md`; `v0.2.0` targets replay and portable records first.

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

- Playwright 1.65.0, Node.js 26.5.0, npm 12.2.2.
- Headless Chromium revision 1254, Chrome for Testing 158.0.8127.18, on macOS arm64.
- Firefox was not installed, so cross-browser behavior is not verified here.
- Portable victory-record JSON import/export and replay are not implemented in `v0.1.1`, so their
  round-trip behavior is not verified.
