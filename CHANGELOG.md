# Changelog

All notable changes are recorded here. The format follows Keep a Changelog and the project uses
semantic versioning for rules, metrics, generator, and solver contracts.

## [Unreleased]

### Added

- Initial repository guidance, canonical documents, and delivery workflow.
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
