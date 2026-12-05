# Changelog

All notable changes are recorded here. The format follows Keep a Changelog and the project uses
semantic versioning for rules, metrics, generator, and solver contracts.

## [Unreleased]

### Changed

- Hint notices now use plain player language in Korean and English instead of solver terms, and
  raw Worker error details are no longer shown to players (issue #32).
- Enhanced hints now open at least one tile on every click and stop only when revealed numbers
  alone let the player confirm a new mine and then open a tile. The old flag-count stopping cue,
  which could stop on wrong or missing flags or without opening anything, and the 16-hint cap are
  removed.

### Fixed

- Enhanced hints no longer dead-end when every closed tile next to the open area is a mine; they
  fall back to proven-safe, then truly safe, tiles elsewhere on the board.

## [0.5.0] - 2026-11-27

### Added

- Added the default-on obvious-mine misclick guard from issue #29. A first left-click on a closed,
  unflagged tile is blocked when one adjacent revealed clue proves it is a mine; the player can
  right-click to flag it or click it again to reveal it. The check uses only public clues and flags,
  leaves game state and input counters unchanged when blocking, and does not run the CSP solver.
  The toggle is saved locally, and the target tile plus supporting clue are highlighted.

### Changed

- New installations now start in English, while a previously selected language remains saved.
- Replaced the long Korean-only README with a concise English README and optional Korean version.
  Moved basic rules to separate English and Korean guides and added screenshots and repository
  badges.

## [0.4.0] - 2026-11-23

### Added

- Added the optional enhanced-hint mode from issue #24. It applies up to 16 normal hints per click
  and stops when a revealed clue has a matching adjacent flag count and at least one closed
  neighbour. The mode is off by default; the flag-count condition is a stopping cue, not a solver
  proof.

### Changed

- High-score views now show the top five records per rescue/no-rescue track according to the
  selected time, 3BV, or efficiency sort (issue #26). The stored score history is unchanged.

## [0.3.3] - 2026-11-15

### Fixed

- Background-music loops no longer expose the media-loop seam. Each phase now alternates two
  voices with the same loop, starting the next pass before the current one ends and crossfading
  over 900 ms.
- Phase changes, pause/resume, and the music toggle use the same fade envelopes, so the soundtrack
  enters and leaves smoothly instead of switching abruptly.

## [0.3.2] - 2026-11-15

### Added

- Added an embedded CC0 background soundtrack by Juhani Junkala. The music starts calmly, moves
  through three progress phases as safe tiles are opened, fades out on pause or game end, and has
  its own `배경 음악` / `Music` toggle separate from effect sounds.

### Changed

- Replaced the Korean tagline with “답답함을 줄여서 더 재미있어진 지뢰찾기” and updated the English
  counterpart.
- Clicking an open number whose adjacent flags do not match its value, or that has no closed
  neighbours left, is now a non-counted misclick: the game explains it without adding a wasted
  input or starting the timer.

## [0.3.1] - 2026-11-15

### Changed

- Replaced tile-reveal and flag-toggle sounds with Kenney UI Audio's `click1` and `switch13` CC0
  samples, lowered to 75% sample rate for less fatiguing repeated playback.
- Replaced the tagline with “더이상의 운빨컵 지뢰찾기는 그만!” and applied consistent responsive
  wrapping: Korean text breaks at word boundaries, while label/value pairs stay together.

### Fixed

- Efficiency is now shown only for timed wins with available metrics; failed games no longer display
  whole-board 3BV divided by a few inputs as a misleading percentage.

## [0.3.0] - 2026-11-14

### Added

- Added a Korean-default language selector with a remembered English option. Game controls, settings,
  status and accessibility text, hints, results, and high-score views follow the selected language.
- Added fixed, event-specific CC0 sound cues for flagging, tile reveals, mine explosions, and
  victories. The samples are embedded in the single-file build and controlled by the sound toggle.
- Added a congratulatory victory dialog with statistics for the completed game.
- Added a non-modal explanation panel for deduced hints. It distinguishes complete enumeration from
  propagation proofs, lists nearby public clues, highlights related cells, and stays below the board.

### Changed

- Lowered the flag and tile-reveal cues to 75% of their original sample rate (about five semitones),
  making these repeated sounds less fatiguing; loss and victory cues are unchanged.
- Efficiency now displays the correct 3BV-per-input percentage for timed human wins even when
  deduced or rescue hints were used; hint counts remain visible beside the score.

### Fixed

- Normalized embedded WAV data URLs to `audio/wav`; Chromium rejected the esbuild-generated
  `audio/wave` MIME type, so tile clicks were silent despite the toggle being on.
- Corrected CSS specificity so each open number 1–8 displays its distinct color instead of the
  generic open-cell text color.
- Corrected the high-score/result efficiency display for hint-assisted wins so available metrics no
  longer appear as `Efficiency —` solely because a hint was applied.

## [0.2.0] - 2026-11-14

### Added

- Applied the product title **Clue by Clue** to the page title and main heading.
- Added total 3BV to the game metrics and recorded total and remaining 3BV with timed wins.
- Added efficiency (`3BV / player inputs`) to high scores. Automatic-start wins use the remaining
  3BV at handoff as the numerator.
- Added high-score view sorting by elapsed time, 3BV, or efficiency without mixing board, start, or
  rescue tracks.
- Added post-game mine review that separates correctly flagged mines, exploded mines, undiscovered
  mines, and wrong flags on safe cells. The result panel shows counts and the board uses distinct
  styles for each category.
- Added an explicit pause for active games. It freezes the monotonic timer, ignores board input,
  disables hints, hides the board from assistive tech, and covers the entire board with an opaque
  overlay so the position cannot be studied while the clock is stopped.
- Efficiency is withheld from wins that applied a deduced or rescue hint, and such wins cannot rank
  on the efficiency sort, matching the metric contract.
- Added unit coverage for 3BV, remaining 3BV, pause elapsed time, mine review, efficiency, and
  high-score sorting, plus browser regressions for the title, 3BV display, pause coverage, mine
  review, and sorting.

### Changed

- Updated `SPEC.md`, the implementation specification, README, and verification notes for the
  `v0.2.0` feature release. Portable victory records, replay, and post-game baseline analysis
  remain deferred.

## [0.1.1] - 2026-11-14

### Fixed

- Local high-score documents now accept finite non-negative fractional `elapsedMs` values produced
  by the monotonic clock. A single fractional win no longer invalidates the whole score list on
  reload. Counters remain integer-only.
- Updated esbuild to 0.28.x so the root dependency and Vite's requirement resolve to one version.
  A clean `npm ci` now works without legacy-peer-deps or other flags, and a GitHub Actions job runs
  `npm ci`, typecheck, tests, and the single-file build.
- Narrow viewports keep board cells at least 24 CSS px and scroll the board region horizontally
  instead of shrinking cells and numbers to unreadable sizes.
- Flag mode is disabled outside active play, is reset when a new game starts, and cannot be enabled
  before the classic first reveal.
- Added a browser regression that saves a multi-input victory with a fractional elapsed time and
  verifies it survives a reload.

### Changed

- Recorded the shipped `v0.1.1` scope and deferred MVP items in `SPEC.md` and the implementation
  specification. Replay and portable victory records are planned for `v0.2.0`; 3BV/efficiency and
  post-game logical analysis follow a later feature release.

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
