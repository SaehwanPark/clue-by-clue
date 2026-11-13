# Target 3 — Auto start, hints, and Worker races

## Scope

- Disjoint board/auto/hint RNG streams and uniformly chosen safe auto clicks.
- Auto-start handoff loop with target/limit priority, expansion checks, and explicit
  `analysisUnavailable` handoff.
- Eligible-hint area (unflagged closed cells adjacent to open or flagged cells).
- Deduced-first hint selection with rescue only after a complete solve, plus zero-chain reveal.
- Inline classic Worker solver protocol with `gameId + boardRevision + requestId` validation.
- Request cancellation/recreation, duplicate-click suppression, and stale-result rejection.
- UI controls for auto-start K/A, hint progress/result, and start report.

## Exit criteria

- Auto start never opens a mine, never rerolls the board, and does not create records on auto clear.
- A complete solve with no eligible proof triggers rescue; incomplete/error never rescues.
- flags never reduce CSP variables or the global mine budget, and inference never queries truth.
- Stale results consume neither hint RNG nor counters and cannot change the board.
- At least one `file://` Chromium run computes a Worker hint successfully.
