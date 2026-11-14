# Product Specification

Version 1.0. This file records the canonical product contract. The implementation detail and
acceptance matrix live in `docs/minesweeper-implementation-spec.md`.

## Release and versioning

The initial release is `v0.1.0`. Small fixes increment the patch by `0.0.1` (for example,
`v0.1.1`); substantial changes to the game experience increment the minor by `0.1.0` (for example,
`v0.2.0`); a major release or compatibility change uses `1.0.0`. Keep the package version,
changelog, Git tag, and GitHub release aligned.

## Outcome

Ship `dist/minesweeper.html`: a single offline HTML file containing the app, styles, and the
solver Worker source. It must be usable by double-clicking from `file://` without Node, a server,
or network access.

## MVP

- Rectangular 8-neighbour Minesweeper with beginner, intermediate, expert, and validated custom
  boards.
- Classic first-click-safe generation and deterministic auto-start generation.
- Automatic start with a proven-safe target count and click limit.
- One hint control with two outcomes: `deduced` (from public information) and `rescue`
  (uniformly chosen from true safe eligible tiles only after a complete solve finds no proof).
- Post-game baseline analysis of logical rounds and per-safe-cell diagnostics.
- Local high-score tracks for timed human victories, grouped by board dimensions, mine count, and
  start mode (including auto-start K/A), with rescue-assisted wins ranked separately; saved in
  `localStorage` when available.
- Victory records in memory and `localStorage`, JSON export/import with atomic validation, and
  replay from the same seed/start descriptor.
- Full keyboard, right-click flag, and touch flag-mode interaction.

## Issue #6 decisions in v0.1.0

- High-score views filter by exact board dimensions, mine count, and start mode; auto-start tracks also distinguish K/A settings. Wins using rescue hints have a separate ranking from wins without rescue; elapsed-time comparisons do not claim that different board settings are normalized.
- Automatic start is not a no-guess guarantee. A no-guess generator remains deferred until generation cost and bounded stop behavior are measured.
- `npm run benchmark:solver` measures exact-solver completion and eligible partial proofs on fixed-seed expert and 1,200-cell board snapshots. Results and sampling limits are recorded in `docs/VERIFICATION.md`; no solver budget change was warranted by this sample.

## Active target — GitHub issue #8 feedback

`v0.1.1` is a patch release that fixes the following without changing game rules:

- High-score loading accepts every finite non-negative `elapsedMs` value, including the fractional
  milliseconds produced by `performance.now()`. A single stored fractional score must not invalidate
  the whole score document.
- The development dependency graph uses one esbuild version compatible with Vite, so a clean
  `npm ci` installs without extra flags and `npm run build` regenerates `dist/minesweeper.html`.
  CI runs the same sequence from installation to the single-file build.
- Narrow screens keep a readable minimum cell size of 24 CSS px. Larger boards scroll inside the
  board region instead of shrinking cells below that floor.
- Flag mode is disabled outside active play, including before a classic board has received its
  first reveal. This matches the existing rule that flags and hints are unavailable before that
  reveal, and avoids a control that says flag mode is on while taps still open cells.
- The release scope below states which specification items ship in `v0.1.1` and which are deferred.
  The canonical specification remains the target contract.

### Release scope and deferred MVP items

The shipped `v0.1.1` artifact contains the local high-score list ranked by elapsed time and hint
usage, together with the board, auto-start, hint, and Worker behavior already delivered in
`v0.1.0`. The following MVP specification items are explicitly not connected yet:

- 3BV, remaining 3BV, efficiency, and 3BV/s metrics.
- Post-game baseline logical analysis and per-cell diagnostics.
- Portable victory-record JSON import/export.
- Replay from the same seed and start descriptor.

Planned order:

- `v0.2.0` — replay the same board and handoff state, then portable victory-record JSON
  import/export. Replay reproduces the board and start state; it never reruns auto-start search.
  Work starts by separating score UI and game-progress orchestration from `ui/app.ts`.
- A later feature release — 3BV/efficiency and post-game logical analysis, after replay and
  portable records establish the record and version contracts they depend on.

## Non-goals

Servers, accounts, leaderboards, online sharing, guess-free generation, probability display,
proof explanations for every move, full action replay, and silent overwrite of arbitrary files.

## Hard rules

- A wrong "proven safe" result is worse than a delayed or missing hint.
- Hidden mine truth never enters the in-play view model, accessibility labels, or solver request.
- A pending result is discarded unless `gameId`, `boardRevision`, and `requestId` still match.
- Timers use a monotonic clock; UTC wall time is only the record completion timestamp.
- Replays reproduce the board and handoff state; they never rerun auto-start search.
- Efficiency and 3BV/s are shown only for unassisted human wins and remain separated by start
  mode.
