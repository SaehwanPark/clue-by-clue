# shp-minesweeper

Offline single-file Minesweeper with deterministic auto start, exact-CSP hints, post-game
analysis, and portable victory records.

Implementation is in progress. The product contract is in
`docs/minesweeper-implementation-spec.md`; the canonical summary is in `SPEC.md`.

## Development checks

```sh
npm ci
npm run typecheck && npm test
npm run build
npm run test:browser
```

The browser smoke test opens `dist/minesweeper.html` directly with `file://`. Install Playwright's
Chromium with `npx playwright install chromium` when it is not already available. To use a local
Chromium binary, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`; see `docs/VERIFICATION.md`.
