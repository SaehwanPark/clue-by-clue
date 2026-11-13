# Target 2 — Exact CSP and oracle

## Scope

- Public-snapshot constraint extraction with normalized constraints and propagation.
- Connected-component exact enumeration under fixed DFS/DP budgets.
- Global prefix/suffix join over total mine count and unconstrained outside cells.
- Discriminated `complete | incomplete | inconsistent` results.
- Independent brute-force oracle for small boards.
- Section 4.3 cross-component regression.

## Exit criteria

- Deduced safe/mine sets equal exhaustive public-placement results on small fixtures.
- Incomplete results are propagation-only and remain a sound subset of the oracle.
- The global-count example proves exactly `b` as a mine and `a`, `c`, outside as safe.
- Budget zero/abort and inconsistent constraints are distinguished from a logical stall.
