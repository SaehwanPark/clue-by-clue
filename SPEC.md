# Product Specification

Version 1.0. This file records the canonical product contract. The implementation detail and
acceptance matrix live in `docs/minesweeper-implementation-spec.md`.

## Release and versioning

The initial release is `v0.1.0`. Small fixes increment the patch by `0.0.1` (for example,
`v0.1.1`); substantial changes to the game experience increment the minor by `0.1.0` (for example,
`v0.3.0`); a major release or compatibility change uses `1.0.0`. Keep the package version,
changelog, Git tag, and GitHub release aligned.

## Unreleased — GitHub issue #32

- Hint notices use plain player language in Korean and English. Internal solver and Worker terms
  are not shown; technical failure details go to the browser console only.
- Every enhanced-hint click applies at least one hint, even if the board already has a usable clue.
  The batch then stops only when revealed numbers alone show a new move: one clue proves an
  unflagged tile is a mine because its closed neighbours equal its number, and a clue next to that
  mine is fully satisfied by such single-clue mines while another closed, unflagged neighbour
  remains. Flags never trigger the stop, and the notice points to the mine-proving clue.
- The 16-hint cap is removed. Each applied hint reveals at least one tile, so a batch ends by the
  last safe tile at the latest; board input, pause, turning the option off, or a hint failure still
  stop it.
- In enhanced mode, if no tile next to the open area can be opened, hints also consider the other
  closed, unflagged tiles: proven-safe tiles first (before any truth access), then a truly safe tile
  as a rescue only after a complete solve. An unfinished search still never rescues.

## Released v0.5.0 — English-first onboarding and GitHub issue #29

- A clean install starts in English. A language choice saved in the browser is honored on later
  launches; Korean remains available from the language selector.
- `README.md` is the concise English entry point, with `README.ko.md` for Korean readers. Basic
  Minesweeper rules are in separate English and Korean guides, and the README includes screenshots
  and repository badges.
- The default-on obvious-mine guard blocks the first normal left-click on a closed, unflagged tile
  only when one adjacent revealed clue makes every remaining closed, unflagged neighbour a mine.
  Detection reads `PlayerSnapshot` only, uses no CSP/Worker deduction, and does not change the game,
  timer, revision, or input counters.
- A second click on that same tile with the same game and board revision reveals it normally. Other
  board actions, hint requests, pause, new game, or disabling the guard clear the pending target and
  its clue highlights. The locally persisted toggle can be changed during a game.

## Released v0.3.3 — background music loop smoothing

- Each soundtrack phase uses two synchronized voices. The partner starts 900 ms before the active
  voice ends and crossfades with it, removing the audible seam between loop repetitions.
- Progress-phase changes, pause/resume, and the independent music toggle reuse the same fade-in and
  fade-out envelopes.

## Released v0.4.0 — GitHub issues #24 and #26

- An optional, default-off setting repeats normal hints until a revealed clue's adjacent flag count
  matches its number and an unflagged closed neighbour remains. The flag pattern is only a UI
  stopping cue; it is not solver evidence.
- Each click applies at most 16 hints. The batch stops on completion, an unavailable/error result,
  a board change, pause, or when the option is turned off.
- The high-score dialog shows at most five records in each rescue/no-rescue track, sorted by the
  selected time, 3BV, or efficiency metric. The display limit does not change stored score retention.

## Released v0.3.2 — GitHub issue #21

- A chord attempt on an open number is a non-counted misclick when the adjacent flag count does not
  match the number or no closed, unflagged neighbours remain. Guidance is shown, but the attempt
  adds no input or wasted count and does not start the timer.
- The Korean tagline is “답답함을 줄여서 더 재미있어진 지뢰찾기”.
- Three CC0 background-music loops by Juhani Junkala are embedded in the single HTML artifact.
  The soundtrack starts calm and moves through steady and intense progress bands as the player
  opens safe tiles after handoff. It fades out while paused or finished, and a separate
  `배경 음악` / `Music` toggle controls it independently of effect cues.

## Released v0.3.1 — GitHub issue #18

- Efficiency is a completion metric: show it only for timed human wins with a valid 3BV numerator
  and input denominator. Do not display it after a loss, where whole-board 3BV divided by the
  player's partial inputs would misrepresent the failed run.
- Tile reveal and flag marking use Kenney UI Audio's `click1` and `switch13` CC0 samples, replacing
  the previous action cues. Both are lowered to 75% of their source sample rate for repeated play.
- The Korean tagline is “더이상의 운빨컵 지뢰찾기는 그만!” Localized panels preserve label/value pairs
  during wrapping and break Korean text at word boundaries.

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

## Released v0.2.0 — GitHub issue #10

`v0.2.0` adds the following game-experience features without changing reveal, flag, chord, hint, or
auto-start rules:

- The product title is **Clue by Clue** in the page title and main heading.
- Total 3BV is computed when a board exists and is shown in the metric strip. Classic boards show
  `—` until the first reveal generates the board. Remaining 3BV at handoff is also recorded.
- Timed wins store total 3BV, remaining 3BV, and player input count. Efficiency is `3BV / inputs`
  for classic wins and `remaining 3BV / inputs` for automatic-start wins.
- The high-score dialog can sort each comparison track by elapsed time, 3BV, or efficiency without
  mixing different board settings or rescue/no-rescue tracks.
- The post-game result distinguishes correctly flagged mines, exploded mines, undiscovered mines,
  and wrong flags on safe cells.
- An explicit pause freezes the monotonic timer, ignores board input, and covers the entire board
  with an opaque overlay so pause cannot be used to study the position. Paused intervals are
  excluded from elapsed time and are not counted as player inputs.

## Released v0.3.0 — GitHub issues #12, #15, and #16

`v0.3.0` packages the post-`v0.2.0` gameplay polish and sound updates without changing board rules,
hint proofs, or record formats:

- Korean is the clean-install default; an English option updates all player-facing controls, status,
  hints, accessibility labels, and high-score views. The selected language is remembered locally.
- Flagging, revealing, mine-loss, and victory events each use a fixed, mood-appropriate CC0 sound
  embedded in the offline artifact. Flag and reveal cues are lowered by five semitones; sound can
  be turned off in-game. Number tiles 1–8 have distinct colors in addition to their labels.
- A deduced hint opens a non-modal explanation below the board. It explains whether the proof came
  from a complete solve or constraint propagation, shows adjacent revealed clues, and highlights
  the selected tile and those clues without covering the board.
- Efficiency percentages are calculated for every timed human win with available metrics using
  `3BV / inputs` (auto-start uses remaining 3BV at handoff). Input and hint counts remain visible
  beside the result so assistance context is explicit.

### Victory summary

A human win opens a congratulatory modal with the current game's elapsed time, inputs, hints, 3BV,
efficiency when defined, mine review, and board configuration. The same results remain available in
the page's post-game summary after the modal closes. The success sound and modal occur once per game.

### Deferred MVP items

The following MVP specification items are still not connected:

- Post-game baseline logical analysis and per-cell diagnostics.
- Portable victory-record JSON import/export.
- Replay from the same seed and start descriptor.

Planned order: portable victory records and replay in a later feature release, followed by
post-game baseline analysis. Replay reproduces the board and start state; it never reruns auto-start
search.

## Non-goals

Servers, accounts, leaderboards, online sharing, guess-free generation, probability display,
proof explanations for every move beyond the deduced-hint explanation above, full action replay, and
silent overwrite of arbitrary files.

## Hard rules

- A wrong "proven safe" result is worse than a delayed or missing hint.
- Hidden mine truth never enters the in-play view model, accessibility labels, or solver request.
- A pending result is discarded unless `gameId`, `boardRevision`, and `requestId` still match.
- Timers use a monotonic clock; UTC wall time is only the record completion timestamp.
- Replays reproduce the board and handoff state; they never rerun auto-start search.
- Efficiency is shown for timed human wins when its 3BV numerator and input denominator are
  available; it uses the total 3BV for classic and remaining 3BV at handoff for auto-start. Hint
  counts stay visible with the percentage, and start modes are not mixed. Losses do not show
  efficiency.
