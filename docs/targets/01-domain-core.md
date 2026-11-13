# Target 1 — Domain and basic play

## Scope

- TypeScript/esbuild/vitest project skeleton.
- Validated grid geometry, deterministic versioned generation, iterative 0 expansion.
- Pure game transitions for reveal, flag, chord, win/loss, timers and counters.
- Minimal playable DOM surface with mouse, keyboard, and touch flag mode.
- Contract tests for boards, expansion, chords, and state transitions.

## Exit criteria

- Beginner/intermediate/expert/custom boards playable.
- First classic reveal is safe; chords are one transactional transition with loss priority.
- `npm run typecheck && npm test` passes.
- A build preview exists for the next target.
