---
name: minesweeper-csp-solver
description: Use when changing the exact CSP solver, hint policy, oracle comparisons, auto-start goal checks, or analysis rounds in this repository.
---

# Minesweeper CSP Solver

## When to use

- Adding or changing constraint extraction, propagation, component enumeration, global mine-count joining, budgets, or solver results.
- Changing how hints choose deduced or rescue tiles.
- Changing baseline analysis rounds or per-cell diagnostics.

## Required inputs

- The public snapshot shape from `src/domain` (never `BoardTruth`).
- The current solver version, DFS/DP budgets, and result discrimination contract.
- A failing regression test or an oracle comparison that demonstrates the gap.

## Invariants

1. Flags are untrusted candidate-area markers. Keep flagged closed cells in the CSP variables, and do not subtract flags from numbers or the global mine count.
2. "Proven safe" means safe under every placement consistent with public numbers and the total mine count, including cross-component joins and unconstrained outside cells.
3. A budget stop, cancellation, or Worker error is `incomplete`/`error`, never `stalled` and never a proof.
4. If any component enumeration is incomplete, return only propagation-proven cells as confident results.
5. `inconsistent` means no valid placement exists. It does not mean "no safe tile".
6. Rescue may read truth only after an exact, complete solve found no proven safe tile in the eligible set. Never use truth in the deduction path.
7. Solver enumeration order is fixed. Evaluation must not consume gameplay RNG streams.

## Workflow

1. Reproduce the contract violation with a small fixture first.
2. Prefer the `docs/minesweeper-implementation-spec.md` section 4.3 example when global joining is involved.
3. Implement extraction/propagation, exact component search, and prefix/suffix global joining without skipping the total-mine constraint.
4. Add both a focused test and, for structural changes, an independent small-board oracle comparison. The oracle must enumerate placements from public constraints only.
5. Run `npm test -- solver` and the full `npm test`.
6. Update `ARCHITECTURE.md` when result shapes, budgets, or versions change.

## Expected output

- Exact solver result with explicit `complete`/`incomplete`/`inconsistent` discrimination.
- Tests covering proof soundness, partial-result subset behavior, and the global-count regression.
- A short note on budget/version changes and measured behavior when performance tuning changes.
