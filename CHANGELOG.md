# Changelog

All notable changes are recorded here. The format follows Keep a Changelog and the project uses
semantic versioning for rules, metrics, generator, and solver contracts.

## [Unreleased]

### Added

- Initial repository guidance, canonical documents, and delivery workflow.
- Deterministic versioned board generation, iterative reveal/expansion, flags, chords, timers,
  counters, and a keyboard/touch-capable playable board.
- Contract tests for RNG goldens, board generation, expansion, chord loss priority, and public
  projections.
- Exact CSP solver with normalized constraint extraction, fixed-point propagation, connected
  components, DFS pruning, prefix/suffix global mine-count joining, and explicit budgets.
- Independent small-board brute-force oracle, spec 4.3 cross-component regression, and partial
  result soundness tests.
