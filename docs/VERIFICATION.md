# Verification

## v0.5.0 release verification

- `package.json`, `package-lock.json`, `CHANGELOG.md`, and `SPEC.md` identify `v0.5.0`. A new
  installation starts in English; selecting Korean persists across reloads.
- `README.md` is the concise English landing page with an optional `README.ko.md`. Basic rules are
  documented in English and Korean, and the README screenshots show ordinary play and the obvious-
  mine guard.
- `npm run typecheck`, `npm test` (15 files, 136 tests), `npm run build` (2,576,647-byte single
  HTML), and `npm run test:browser` (24 tests) pass. Browser verification used Playwright 1.65.0 /
  Chrome for Testing 158.0.8127.18 with the generated artifact opened through `file://`. The offline
  smoke test observed no external requests, page errors, or console errors. Firefox is not
  configured in Playwright and was not tested.
- Artifact SHA-256: `36eea89b48a774f6aecc2f4c85dbb6224d7c03d2a8eb5eaf0e264dc17992c0b2`.

## Issue #29 obvious-mine misclick guard

- The pure guard tests cover unflagged and partially flagged single-clue proofs, multiple supporting
  clues, ambiguous clues, satisfied/over-flagged clues, already-open/flagged targets, zero clues, and
  invalid indexes. The browser tests open the built artifact through `file://` and verify soft block,
  unchanged input totals and running timer, clue/target highlights, the second-click escape hatch,
  right-click and flag-mode behavior, the disabled setting, persisted preference, keyboard input,
  and clearing the pending highlight on another tile.
- `npm run typecheck`, `npm test` (15 files, 136 tests), `npm run build` (2,576,647-byte single
  HTML), and `npm run test:browser` (24 tests) pass. Browser verification used Playwright 1.65.0 /
  Google Chrome for Testing 158.0.8127.18. The offline smoke test observed no external requests,
  page errors, or console errors. Firefox is not configured in Playwright and was not tested.
- Artifact SHA-256: `e54c27a2f254aab3479a5c5230db8849ed519e9255d6f4b9dc2c1ff87cc43c31`.

## v0.4.0 release verification

- `package.json`, `package-lock.json`, `CHANGELOG.md`, and `SPEC.md` identify `v0.4.0`.
- `npm run typecheck`, `npm test` (14 files, 127 tests), `npm run build` (2,569,961-byte single
  HTML), and `npm run test:browser` (18 tests) pass. The artifact opens from `file://`; Playwright
  1.65.0 / Chromium 158.0.8127.18 observed no external requests, page errors, or console errors.
- Browser coverage includes Worker-backed hints, stale-hint cancellation, board interaction, mobile
  scrolling, and top-five score selection for all three metrics. An offline touch-enabled Chromium
  check confirmed keyboard focus has a visible 3 px outline and tapping a tile in flag mode marks
  it. Firefox is not configured in Playwright and was not tested.
- The portable victory-record JSON import/export workflow remains deferred by the product spec, so
  no JSON round-trip was part of this release verification.
- Artifact SHA-256: `ed47852bce783c7c5e0decd79cf87ed215b8750e374b967ffcccd2b86687b5ee`.

## Checks

- `npm run typecheck` — pass.
- `npm test` — pass (14 files, 127 tests).
- `npm run benchmark:solver` — pass; 144 deterministic snapshots measured (see the issue #6
  results below).
- `npm run build` — pass; generated `dist/minesweeper.html` (2,569,961 bytes). No external URLs,
  script/style references, or imports were found in the artifact.
- `npm run test:browser` — pass (18 Playwright smoke tests) against the generated artifact opened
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
hint-only untimed victory, hiding efficiency after a loss, non-counted chord misclicks, responsive
panel wrapping at six viewport widths without splitting metric/value groups, distinct colors for
numbers 1–8, sound playback/toggle behavior, Ogg background-music playback and its separate toggle,
stable sounds for flag, reveal, loss, and victory with native playback, a congratulatory victory
dialog with run statistics, a non-covering deduced-hint explanation with highlighted clues,
English-default/Korean UI and saved language preference, top-five metric-specific high-score views,
no external requests, and no page or console errors.

## Issue #26 top-five high scores

- Each board configuration retains separate rescue/no-rescue tracks. The view sorts each selected
  track by time, 3BV, or efficiency, then displays at most five entries. The existing stored limits
  (50 per track, 500 total) and saved records are unchanged.
- The offline browser regression seeds seven records in each track, confirms five entries remain
  visible, and checks the top-five membership after selecting all three metrics.
- `npm run typecheck`, `npm test` (14 files, 127 tests), `npm run build` (2,569,961-byte single
  HTML), and `npm run test:browser` (18 tests) pass. Browser verification used Playwright 1.65.0 /
  Chromium 158.0.8127.18 against `file://`; the smoke test observed no external requests, page
  errors, or console errors. Firefox is not configured in Playwright and was not tested.

## Issue #32 friendly hint notices and actionable enhanced hints

- Unit tests cover the flag-independent stop (new single-clue mine plus a freed safe tile), its
  rejection of flag-only matches, already-flagged mines, and missing open targets, and a seeded
  property test that every reported mine/safe pair matches board truth even with wrong flags.
  Hint-policy tests cover distant proven tiles before any truth read (including after an
  incomplete search), distant rescue only after nearby rescue is impossible, and no rescue after an
  incomplete search.
- A local simulation of the enhanced loop with the real solver (40 seeds each for beginner,
  intermediate, and expert, without player moves) showed 4 of about 10,800 batches needing 17–25
  hints, which the old 16-hint cap would have cut short. The one batch where every tile next to
  the open area was a mine now continues through the distant fallback. The only remaining stops
  were 2 expert batches whose search hit its limit with no proven tile; those stay explicit by
  design.
- The offline browser regression enables enhanced hints twice in a row and checks that each click
  opens more tiles and ends with the “your turn” notice.
- `npm run typecheck`, `npm test` (15 files, 141 tests), `npm run build` (2,577,397-byte single
  HTML), and `npm run test:browser` (24 tests, Chromium) pass.

## Issue #24 enhanced hints

- Unit tests cover the stopping cue when a clue has exactly as many adjacent flags as its number
  and at least one closed unflagged neighbour remains. They also check fewer flags, excess flags,
  and no remaining closed neighbour.
- The offline browser regression uses a deterministic 16×16 / 40 board, confirms the labeled
  default-off toggle and its help-text relationship, then verifies one enhanced-hint activation
  starts multiple Worker-backed hint requests from the generated `file://` artifact.
- `npm run typecheck`, `npm test` (14 files, 127 tests), `npm run build` (2,569,821-byte single
  HTML), and `npm run test:browser` (17 tests) pass. Browser verification used Playwright 1.65.0 /
  Chromium 158.0.8127.18. Firefox is not configured in Playwright and was not tested.

## v0.3.3 background-music loop crossfade

- Each phase alternates two voices with the same loop. The browser regression forces the active
  voice near its end, then confirms a partner voice starts, advances, and becomes audible while the
  old voice fades out. This removes the native media-loop seam instead of masking it with a gap.
- Phase changes, pause/resume, and the music toggle share the 1,400 ms phase envelope; loop
  handoffs use a 900 ms crossfade. The browser regression toggles music off after a loop handoff and
  confirms every voice reaches silence or pause.
- `package.json`, `package-lock.json`, `CHANGELOG.md`, and the release specs identify version
  `v0.3.3`; the release artifact is checked in as `dist/minesweeper.html`.
- `npm run build` produced 2,562,448 bytes. `npm run test:browser` passed 16/16 on
  Chromium 158.0.8127.18; Firefox remains untested because it is not configured in Playwright.

## v0.3.2 issue #21 verification

- An open-number click with a mismatched adjacent flag count or no closed neighbours returns the
  same game object. Unit tests assert unchanged inputs and `startedAt`; the browser regression wins
  a 3×3 / 1 board after a misclick and checks `입력1 (유효 1 / 낭비 0)` in the result.
- The tagline checks use “답답함을 줄여서 더 재미있어진 지뢰찾기” and its English counterpart.
- The browser smoke test records Ogg media playback separately from WAV effect cues, confirms a
  user gesture starts the soundtrack, verifies native Chromium decoding/playback (`readyState`
  4, advancing time, no media error), and checks that `배경 음악` fades it out independently.
  Phase thresholds and handoff-relative progress are covered by unit tests. Music fades out while
  paused, after a win/loss, and while disabled; it never runs before a user gesture.
- The artifact grew from 444,682 bytes to 2,560,404 bytes because the three Ogg loops are embedded.
  The browser test still observes no external network requests.
- `package.json`, `package-lock.json`, `CHANGELOG.md`, and the release specs identify version
  `v0.3.2`; the release artifact is checked in as `dist/minesweeper.html`.
- Browser verification used Playwright 1.65.0 / Chromium 158.0.8127.18. Firefox is not configured
  in the Playwright project and was not tested.

## Issue #16/#18 sound verification

- Issue #18 replaces the previous action cues with Kenney UI Audio's `switch13` (flag) and `click1`
  (reveal). The original Ogg files are retained; the embedded WAVs play at 33,075 Hz, 75% of the
  44,100 Hz source rate (about five semitones lower). Loss and victory cues remain unchanged.
- The browser regression opens the built artifact through `file://`, verifies flag/reveal map to the
  selected samples at the lower WAV sample rate, checks the loss cue remains at 44,100 Hz, and
  verifies all four event sounds play natively.
- `package.json`, `package-lock.json`, `CHANGELOG.md`, and the release specs identify version
  `v0.3.1`; the release artifact is checked in as `dist/minesweeper.html`.

## v0.3.1 responsive copy and wrapping

- The browser test confirms the requested Korean tagline and its English counterpart.
- A seeded high-score entry exercises `3BV 179, 잔여 171` at viewport widths 320, 390, 560, 700,
  1,024, and 1,280 px. Korean and English label/value pairs remain on one line, the panel wraps
  elsewhere, and neither the dialog nor document overflows horizontally.
- Browser verification used Playwright 1.65.0 / Chromium 158.0.8127.18. Firefox is not configured
  in the Playwright project and was not tested.
- A deterministic 9×9 / 10 board fixture has total 3BV greater than the two inputs used before
  losing. The browser test confirms the failed run shows no efficiency label instead of a misleading
  percentage, while timed victories continue to show their calculated efficiency.

## Issue #12 verification

- Efficiency calculations and high-score sorting retain values for deduced- and rescue-assisted wins.
  The browser test wins a timed 2×2 / 3 board in English and checks `100.0%` in the result and
  stored high-score row; a zero-input hint-only victory remains unrecorded.
- The English-language browser test checks the Korean clean-install default, translated controls,
  settings, an English validation error and cell accessibility label, result/high-score strings,
  and language persistence after reloading the `file://` page.
- A deterministic 5×5 / 5 board verifies a deduced-hint explanation uses public clues and total mine
  count, distinguishes a complete solve, highlights the selected tile and adjacent clues, remains
  below the board, and translates when the language changes while it is open.
- Browser coverage reads computed styles for number classes 1–8 and confirms eight distinct colors.
  This exposed and fixed a specificity bug where `.cell.open` overrode the number-color rules.
- The control regression stubs playback to count sounds and verify mute behavior. Native Chromium
  tests confirm all four CC0 WAV cues play and each event always selects its fixed, distinct source;
  the mapping regression also checks a success dialog includes the current game's statistics.
  Kenney Interface and Sci-Fi Sounds provenance/license notes are in `src/assets/README.md`.
- `npm run typecheck`, `npm test` (13 files, 119 tests), `npm run build` (445,387-byte single HTML),
  and `npm run test:browser` (12 tests) pass. Playwright 1.65.0 / Chromium 158.0.8127.18 on Node
  26.13.1 and npm 12.2.2; Firefox is unavailable in this environment.

## Issue #10 verification

- Unit tests cover hand-checked 3BV cases: an all-number board, a single zero region, two separated
  zero regions with isolated numbers, remaining 3BV after a zero expansion, and a fully opened
  board. Efficiency tests cover the total-3BV classic path, the remaining-3BV auto-start path, zero
  denominators, and missing legacy fields. The original v0.2.0 rule withheld efficiency from hinted
  wins; issue #12 supersedes that rule and verifies efficiency remains available when metrics exist.
- High-score tests cover optional 3BV/remaining-3BV/input persistence, rejection of invalid metric
  values, and time/3BV/efficiency sorting without mutating the stored fallback order.
- Game tests cover pause freezing elapsed time, ignoring reveal and flag input while paused,
  excluding completed pause intervals after resume, refusing to pause a finished game, and the four
  post-game mine-review categories.
- Browser regressions verify the Clue by Clue page title and heading, total 3BV after board
  generation, `—` before the classic first reveal, a frozen timer while paused, an overlay at least
  as large as the board, the board hidden from assistive tech while paused and restored on resume,
  resumed play, the undiscovered-mine result summary, and high-score sorting by 3BV and efficiency.
- `npm run typecheck`, `npm test` (115 tests), `npm run build`, and `npm run test:browser` (8 tests)
  pass locally on the generated `file://` artifact.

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
- `npm ci` and `npm run build` were rerun after updating the lockfile. The GitHub Actions CI runs
  on PR #9 passed the workflow sequence on Node 24: `npm ci` without flags, typecheck, 101 tests,
  build, and artifact upload.
- Post-game logical analysis, portable victory-record JSON import/export, and replay from the same
  start descriptor are not implemented. Their planned order is recorded in `SPEC.md`; `v0.2.0`
  added the issue #10 metrics, high-score sorting, mine review, and pause features.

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

- Playwright 1.65.0, Node.js 26.13.1, npm 12.2.2.
- Headless Chromium revision 1254, Chrome for Testing 158.0.8127.18, on macOS arm64.
- Firefox was not installed, so cross-browser behavior is not verified here.
- Portable victory-record JSON import/export and replay are not implemented in `v0.2.0`, so their
  round-trip behavior is not verified.
