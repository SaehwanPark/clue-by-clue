---
name: offline-single-file-release
description: Use when building, packaging, or verifying the offline dist/minesweeper.html artifact, its inlined Worker, file:// behavior, or browser smoke tests.
---

# Offline Single-File Release

## When to use

- Changing `scripts/build.mjs`, HTML/CSS inlining, or Worker bundling.
- Preparing a release artifact or changing browser verification.
- Investigating `file://` storage, Blob Worker, import/export, or layout behavior.

## Required inputs

- Passing typecheck and unit tests.
- Built `dist/minesweeper.html`.
- Target browser availability and a clean network-disabled browser profile.

## Invariants

1. The artifact runs from `file://` with no Node, server, Internet, CDN, external font, runtime import, or service worker.
2. Solver source is bundled into the Worker source and the Worker source is embedded in the HTML. Do not rely on fetching a separate Worker file.
3. If Worker startup is blocked, the game remains playable and assistance is explicitly unavailable; never silently run a synchronous full search on the UI thread.
4. Inline all app JavaScript, Worker source, and CSS.
5. Distribution behavior must not depend on `localStorage`; fall back to in-memory records and offer JSON export.
6. JSON import is data-only: no HTML insertion and no overwrite of the user's previous file.

## Workflow

1. Confirm each target is complete (`npm run typecheck && npm test`).
2. Run `npm run build`; assert the output is one HTML file with no external URLs or module imports.
3. Serve nothing: load `dist/minesweeper.html` via `file://` in a fresh browser context.
4. Verify board input, at least one Worker-backed hint (or record the explicit unavailability if Worker init fails), hint invalidation after a board change, and JSON export/import round-trip.
5. Verify Chromium and Firefox where available. Record browser versions and any unverified browser in `docs/VERIFICATION.md`.
6. Check large-board scrolling, keyboard focus visibility, and touch flag mode.
7. Update `CHANGELOG.md` and the README verification commands.

## Expected output

- `dist/minesweeper.html` committed and reproducible from the lockfile.
- `docs/VERIFICATION.md` with commands, browser/version results, and residual limitations.
- No network requests and no console errors under the offline smoke test.
