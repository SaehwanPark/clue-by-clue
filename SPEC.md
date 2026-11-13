# Product Specification

Version 1.0. This file records the canonical product contract. The implementation detail and
acceptance matrix live in `docs/minesweeper-implementation-spec.md`.

## Release and versioning

The current target release is `v0.1.0`. Use `0.0.1` increments for small fixes, `0.1.0`
increments for substantial changes to the game experience, and `1.0.0` for the first major
release or a later major change. Keep the package version, changelog, Git tag, and GitHub release
aligned.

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
- A local high-score list for human victories with a started timer, ordered by elapsed time and
  saved in `localStorage` when available; board settings and assistance are shown with each score.
- Victory records in memory and `localStorage`, JSON export/import with atomic validation, and
  replay from the same seed/start descriptor.
- Full keyboard, right-click flag, and touch flag-mode interaction.

## Active target — GitHub issue #6 feedback

- Keep rescue-assisted victories out of the same comparison track as victories without rescue.
- Compare elapsed times only within identical board dimensions, mine count, and start mode; do not introduce 3BV/s as a substitute in this release.
- Measure exact-solver completion and work-budget use on reproducible expert and 1,200-cell board snapshots. Tune the solver only if those measurements show a concrete user-facing problem.
- Keep automatic start explicitly distinct from a no-guess guarantee; defer no-guess generation until its search cost and generation contract can be bounded.
- Verify score migration/validation, app tests, offline artifact, and browser behavior before release.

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
