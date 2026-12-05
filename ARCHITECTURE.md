# Architecture

## Dependency direction

```text
domain (grid, board, game, open)
  ^                 ^
  |                 |
solver            metrics
  ^                 ^
assist ----> app/controller ----> adapters/worker, storage
                                  ui/dom
```

- `domain` is pure. It owns validated geometry, deterministic generation, public snapshots, the
  shared reveal/expansion engine, flags, chords, and game state transitions.
- `solver` consumes only a public snapshot. It never imports board truth, game seeds, DOM,
  storage, Worker globals, or wall-clock APIs.
- `assist` computes hint eligibility, the distant fallback area for enhanced hints, auto-start stop
  policies, the flag-independent two-step single-clue move (`findActionableClue`) used to stop
  enhanced hint batches, and the single-clue obvious-mine check used by the misclick guard. The guard consumes only `PlayerSnapshot` data and never invokes the CSP solver; its
  supporting clue is a sufficient local count proof, while absence of a clue is not proof of safety.
  Truth access is limited to auto safe selection, rescue selection, initial reveal, and post-game
  analysis.
- `metrics` owns 3BV, remaining 3BV, counters, baseline analysis, and victory record projection.
  `metrics/threeBV` counts connected zero regions and safe numbers that touch no zero; it consumes
  board truth only through the domain board type and never exposes hidden positions to the UI.
- `app` coordinates pure transitions with effects: monotonic time, seed/PRNG streams, storage,
  Worker requests, and stale-result checks.
- `adapters` and `ui` own browser and DOM boundaries. Inputs crossing those boundaries are
  parsed from `unknown`; `adapters/highScores` validates the versioned local score document and
  treats browser storage failure as an explicit in-memory fallback. The UI owns English-default
  Korean/English localization, fixed CC0 sound cues per action/outcome, a handoff-relative three-phase CC0
  soundtrack with two-voice loop crossfades and an independent mute control, victory statistics
  dialogs, a default-off enhanced-hint toggle, a default-on obvious-mine guard toggle with
  revision-bound confirmation state, and deduced-hint explanations derived only from public clues.

## State model

`Game.status` is a discriminated union: `awaitingFirstReveal`, `preparingAutoStart`, `playing`,
`won`, `lost`, `autoCleared`. Truth exists only after a board is fixed. Public snapshots are
constructed from revealed tiles, flags, and total mine count. `startedAt` remains null through
automatic preparation and handoff; the first human board input starts the monotonic timer.
Automated reveals and hints do not start it. `pausedAt` and `pausedMs` freeze elapsed time and
reject board input while paused; the UI covers the whole board instead of leaving the position
visible.

The shared `revealCells` engine is iterative, marks visited tiles, never opens or passes through
flags, and is used by player reveals, chords, auto-start, hints, and analysis.

## Determinism and versions

- `GENERATOR_VERSION` fixes sorted row-major sampling with a versioned Mulberry32 stream and
  unbiased rejection sampling.
- Board, auto-click, and hint streams derive independently from one seed.
- Solver budgets, solver version, rules version, and metrics version are stored with records.
- Auto-start handoff snapshots and click sequences are persisted so replay does not depend on a
  newer solver or Worker speed.

## Solver

Constraints come from revealed numbers over all closed tiles. Flags do not reduce variables or
the global mine budget. Extraction normalizes constraints and propagates fixed values. Remaining
constraints split into connected components; each component is exhaustively enumerated under
fixed budgets. Prefix/suffix reachable-sum DP joins components with the remaining total mine
count and unconstrained outside cells. Only cells without support for value 1 across all valid
global placements are safe; only cells without support for value 0 are mines.

An incomplete component search returns propagation proofs only. The result is marked
`incomplete`, never `stalled`. The baseline analysis stops on incomplete search instead of
converting it into a logical dead end.

## Worker protocol

Requests carry `gameId`, `boardRevision`, `requestId`, and a public solver input with no flags,
truth, or seed. Responses carry the three identifiers plus solver and budget version markers. The
main thread parses responses from `unknown`, validates indexes against the board size, rechecks all
three identifiers plus the current state before applying a hint, and terminates superseded
requests. Invalidated requests are abandoned; their RNG and hint counters are not consumed. Workers
are recreated per request for isolation, and Worker failure is explicit.

## Offline build

`scripts/build.mjs` bundles the Worker entry to an IIFE string, injects it into the app bundle,
embeds the CC0 WAV samples and Ogg music loops as data URLs, and inlines app JavaScript and CSS into
one HTML file. No external URLs, fonts, runtime imports, or service workers are permitted in the
artifact.
