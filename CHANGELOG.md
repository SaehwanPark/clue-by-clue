# Changelog

All notable changes are recorded here. The format follows Keep a Changelog and the project uses
semantic versioning for rules, metrics, generator, and solver contracts.

## [0.1.0] - 2026-11-14

### Added

- Initial repository guidance, canonical documents, and delivery workflow.
- A reproducible exact-solver benchmark covering seeded expert and 1,200-cell custom-board snapshots, with completion, hint-proof availability, and DFS/DP work counts.
- Timer starts on the first human board input, not during automatic start or a pre-move hint; wins
  without a timed human move are not ranked as zero-second scores.
- Default settings now select expert difficulty with safe-target K 10 and auto-click limit A 20.
- Responsive board-cell scaling to reduce horizontal scrolling and moving settings/instructions below
  the board so the game can use the available width; plus a device-local top-20 victory list with
  board and assistance details and a memory-only fallback when storage is blocked.
- Deterministic versioned board generation, iterative reveal/expansion, flags, chords, timers,
  counters, and a keyboard/touch-capable playable board.
- Contract tests for RNG goldens, board generation, expansion, chord loss priority, and public
  projections.
- Exact CSP solver with normalized constraint extraction, fixed-point propagation, connected
  components, DFS pruning, prefix/suffix global mine-count joining, and explicit budgets.
- Independent small-board brute-force oracle, spec 4.3 cross-component regression, and partial
  result soundness tests.
- Default-on auto start with K/A controls, uniformly sampled safe clicks outside the last reveal,
  target-before-limit priority, explicit `analysisUnavailable` handoff, and no record on auto clear.
- Deduced-first hints with rescue only after a complete proof-free solve, truth-free inference,
  zero-chain reveals, independent hint RNG consumption, and applied-only counters.
- Inline Blob-backed solver Worker with validated `gameId + boardRevision + requestId` protocol,
  duplicate-request suppression, stale-result rejection, and abort/terminate handling.
- Hint/auto-start tests for candidate adjacency, incomplete no-rescue, uneven rescue selection,
  disconnected auto sampling, Worker failure handoff, cancellation, and protocol validation.
- Added a `file://` Playwright smoke test for auto-start, Worker hints, stale-hint cancellation,
  hidden-truth isolation, and external-request absence; Chromium passed, Firefox was unavailable.

### Changed

- Local high scores are now selected by matching board dimensions, mine count, and start mode (including auto-start K/A). Rescue-assisted victories have a separate ranking from wins without rescue; storage is bounded to 50 scores per comparison track and 500 total. Legacy automatic-start records without K/A remain loadable under an unknown-settings track.
- The settings panel explicitly states that automatic start does not guarantee a no-guess board. No-guess generation remains deferred until its search costs and stop behavior can be bounded.
