# Repository Agents Guide

Keep this file short and repo-wide. Detailed playbooks live in `.agents/skills/` and `docs/`.

## What

- Offline, single-file Minesweeper with deterministic boards, automatic start, exact-CSP hints, post-game analysis, and portable victory records.
- Canonical product contract: `docs/minesweeper-implementation-spec.md`.
- Architecture and version contracts: `ARCHITECTURE.md`, `SPEC.md`, `CHANGELOG.md`.
- Main boundaries: `src/domain`, `src/solver`, `src/assist`, `src/metrics`, `src/app`, `src/adapters`, `src/ui`.
- Distribution artifact: `dist/minesweeper.html`, opened directly from `file://` with no server or network.

## Why

- A wrong "proven safe" hint is worse than no hint. Solver confidence, budgets, and incompleteness must stay explicit.
- Boards and records must be reproducible from versioned seeds and descriptors.
- Player-facing snapshots must never contain hidden mine truth during play.

## How

- Install: `npm ci`
- Check: `npm run typecheck && npm test`
- Build: `npm run build` (writes `dist/minesweeper.html`)
- Browser verification: `npm run test:browser`
- Domain and solver code stay independent of DOM, storage, wall clock, and Worker APIs.
- Do not add CDN assets, external fonts, runtime imports, service workers, or a build-time server dependency.
- Use the repo skills in `.agents/skills/` for solver changes and release/browser verification.
- Update `CHANGELOG.md` and the relevant canonical docs before merging a completed target.
- Except for very simple changes or tiny fix, use this workflow: For each implementation target (define each target smartly), open WIP PR early, commit/push as making progress, add necessary comments to PR thrad. Merge into main when done (but before merging update project canonical documents carefully), removing temporary branches.
