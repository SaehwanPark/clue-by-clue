import {
  BUDGET_VERSION,
  DEFAULT_SOLVER_BUDGET,
  SOLVER_VERSION,
  SolverInputError,
  type Constraint,
  type ConstraintProblem,
  type ExtractionResult,
  type SolveDiagnostics,
  type SolveResult,
  type SolverBudget,
  type SolverInput,
} from "./types.js";
import { extractProblem } from "./extract.js";

export function solve(input: SolverInput, budget: SolverBudget = DEFAULT_SOLVER_BUDGET): SolveResult {
  const extracted: ExtractionResult = extractProblem(input);
  if (extracted.kind === "inconsistent") {
    return inconsistentResult(emptyMeter(budget));
  }
  return solveProblem(extracted.problem, budget);
}

export function solveProblem(
  problem: ConstraintProblem,
  budget: SolverBudget = DEFAULT_SOLVER_BUDGET,
): SolveResult {
  const meter = emptyMeter(budget);
  const normalized = normalizeProblem(problem);
  if (normalized.kind === "inconsistent") {
    return inconsistentResult(meter);
  }
  const propagation = propagate(normalized.problem);
  if (propagation.kind === "inconsistent") {
    return inconsistentResult(meter);
  }
  const { problem: reduced, fixedSafe, fixedMines, unknown } = propagation;
  if (unknown.length === 0) {
    return completeResult(fixedSafe, fixedMines, meter);
  }

  const split = splitComponents(unknown, reduced.constraints);
  const remainingMines = reduced.totalMines - fixedMines.length;
  const components: EnumeratedComponent[] = [];
  for (const component of split.components) {
    const enumerated = enumerateComponent(component, remainingMines, meter, budget);
    if (enumerated === null) {
      return incompleteResult(fixedSafe, fixedMines, meter);
    }
    if (enumerated.possibleKs.size === 0) {
      return inconsistentResult(meter);
    }
    components.push(enumerated);
  }

  const joined = joinComponents(
    components,
    split.outsideVars,
    remainingMines,
    meter,
    budget,
  );
  if (joined === "aborted") {
    return incompleteResult(fixedSafe, fixedMines, meter);
  }
  if (joined === "inconsistent") {
    return inconsistentResult(meter);
  }

  const safe = new Set<number>(fixedSafe);
  const mines = new Set<number>(fixedMines);
  for (const index of joined.safe) safe.add(index);
  for (const index of joined.mines) mines.add(index);
  return completeResult([...safe], [...mines], meter);
}

interface NormalizedProblem {
  readonly cellCount: number;
  readonly totalMines: number;
  readonly closed: readonly number[];
  readonly constraints: readonly Constraint[];
}

type Normalization =
  | { readonly kind: "ok"; readonly problem: NormalizedProblem }
  | { readonly kind: "inconsistent" };

function normalizeProblem(problem: ConstraintProblem): Normalization {
  if (!Number.isInteger(problem.cellCount) || problem.cellCount <= 0) {
    throw new SolverInputError("cellCount must be a positive integer");
  }
  if (!Number.isInteger(problem.totalMines) || problem.totalMines < 0) {
    throw new SolverInputError("totalMines must be a non-negative integer");
  }
  const closedSet = new Set<number>();
  for (const index of problem.closed) {
    if (!Number.isInteger(index) || index < 0 || index >= problem.cellCount) {
      throw new SolverInputError("closed cell index is outside the board");
    }
    if (closedSet.has(index)) throw new SolverInputError("closed cells must be unique");
    closedSet.add(index);
  }
  if (problem.totalMines > closedSet.size) return { kind: "inconsistent" };

  const byKey = new Map<string, Constraint>();
  for (const constraint of problem.constraints) {
    if (!Number.isInteger(constraint.sum) || constraint.sum < 0) {
      throw new SolverInputError("constraint sum must be a non-negative integer");
    }
    const unique = new Set<number>();
    for (const variable of constraint.vars) {
      if (!closedSet.has(variable)) {
        throw new SolverInputError("constraint references a non-closed cell");
      }
      if (unique.has(variable)) throw new SolverInputError("constraint variables must be unique");
      unique.add(variable);
    }
    if (constraint.sum > unique.size) return { kind: "inconsistent" };
    const vars = [...unique].sort((a, b) => a - b);
    const key = vars.join(",");
    const existing = byKey.get(key);
    if (existing !== undefined) {
      if (existing.sum !== constraint.sum) return { kind: "inconsistent" };
      continue;
    }
    byKey.set(key, { vars, sum: constraint.sum });
  }
  const constraints = [...byKey.values()].sort((a, b) => {
    const aFirst = a.vars[0] ?? -1;
    const bFirst = b.vars[0] ?? -1;
    if (aFirst !== bFirst) return aFirst - bFirst;
    return a.vars.length - b.vars.length;
  });
  const closed = [...closedSet].sort((a, b) => a - b);
  return {
    kind: "ok",
    problem: {
      cellCount: problem.cellCount,
      totalMines: problem.totalMines,
      closed,
      constraints,
    },
  };
}

interface Propagated {
  readonly kind: "ok";
  readonly problem: NormalizedProblem;
  readonly state: Int8Array;
  readonly fixedSafe: readonly number[];
  readonly fixedMines: readonly number[];
  readonly unknown: readonly number[];
}

type Propagation =
  | { readonly kind: "ok" }
  | { readonly kind: "inconsistent" };

function propagate(problem: NormalizedProblem): Propagated | { readonly kind: "inconsistent" } {
  const state = new Int8Array(problem.cellCount);
  state.fill(-1);
  for (const index of problem.closed) state[index] = -1;

  const assign = (index: number, value: 0 | 1): Propagation => {
    if (state[index] === -1) {
      state[index] = value;
      return { kind: "ok" };
    }
    return state[index] === value ? { kind: "ok" } : { kind: "inconsistent" };
  };

  let changed = true;
  while (changed) {
    changed = false;

    let fixedMines = 0;
    const unknownClosed: number[] = [];
    for (const index of problem.closed) {
      if (state[index] === 1) fixedMines += 1;
      else if (state[index] === -1) unknownClosed.push(index);
    }
    const remainingMines = problem.totalMines - fixedMines;
    if (remainingMines < 0 || remainingMines > unknownClosed.length) {
      return { kind: "inconsistent" };
    }
    if (unknownClosed.length > 0 && remainingMines === 0) {
      for (const index of unknownClosed) {
        if (state[index] === -1) {
          state[index] = 0;
          changed = true;
        }
      }
    } else if (unknownClosed.length > 0 && remainingMines === unknownClosed.length) {
      for (const index of unknownClosed) {
        if (state[index] === -1) {
          state[index] = 1;
          changed = true;
        }
      }
    }

    for (const constraint of problem.constraints) {
      let fixedOnes = 0;
      const unknownVars: number[] = [];
      for (const variable of constraint.vars) {
        if (state[variable] === 1) fixedOnes += 1;
        else if (state[variable] === -1) unknownVars.push(variable);
      }
      const target = constraint.sum - fixedOnes;
      if (target < 0 || target > unknownVars.length) {
        return { kind: "inconsistent" };
      }
      if (unknownVars.length === 0) continue;
      if (target === 0) {
        for (const variable of unknownVars) {
          if (state[variable] === 0) continue;
          const result = assign(variable, 0);
          if (result.kind === "inconsistent") return result;
          changed = true;
        }
      } else if (target === unknownVars.length) {
        for (const variable of unknownVars) {
          if (state[variable] === 1) continue;
          const result = assign(variable, 1);
          if (result.kind === "inconsistent") return result;
          changed = true;
        }
      }
    }
  }

  const reducedByKey = new Map<string, Constraint>();
  for (const constraint of problem.constraints) {
    const unknownVars: number[] = [];
    let fixedOnes = 0;
    for (const variable of constraint.vars) {
      if (state[variable] === 1) fixedOnes += 1;
      else if (state[variable] === -1) unknownVars.push(variable);
    }
    const target = constraint.sum - fixedOnes;
    if (target < 0 || target > unknownVars.length) return { kind: "inconsistent" };
    if (unknownVars.length === 0) {
      if (target !== 0) return { kind: "inconsistent" };
      continue;
    }
    const key = unknownVars.join(",");
    const existing = reducedByKey.get(key);
    if (existing !== undefined) {
      if (existing.sum !== target) return { kind: "inconsistent" };
      continue;
    }
    reducedByKey.set(key, { vars: unknownVars, sum: target });
  }

  const fixedSafe: number[] = [];
  const fixedMines: number[] = [];
  const unknown: number[] = [];
  for (const index of problem.closed) {
    if (state[index] === 0) fixedSafe.push(index);
    else if (state[index] === 1) fixedMines.push(index);
    else unknown.push(index);
  }
  return {
    kind: "ok",
    problem: {
      cellCount: problem.cellCount,
      totalMines: problem.totalMines,
      closed: problem.closed,
      constraints: [...reducedByKey.values()],
    },
    state,
    fixedSafe,
    fixedMines,
    unknown,
  };
}

interface SplitComponents {
  readonly components: readonly Component[];
  readonly outsideVars: readonly number[];
}

interface Component {
  readonly vars: readonly number[];
  readonly constraints: readonly Constraint[];
}

function splitComponents(
  unknown: readonly number[],
  constraints: readonly Constraint[],
): SplitComponents {
  const varConstraints = new Map<number, number[]>();
  for (let constraintIndex = 0; constraintIndex < constraints.length; constraintIndex += 1) {
    const constraint = constraints[constraintIndex];
    if (constraint === undefined) continue;
    for (const variable of constraint.vars) {
      const existing = varConstraints.get(variable);
      if (existing === undefined) varConstraints.set(variable, [constraintIndex]);
      else existing.push(constraintIndex);
    }
  }

  const visited = new Set<number>();
  const components: Component[] = [];
  const outsideVars: number[] = [];
  for (const variable of unknown) {
    if (!varConstraints.has(variable)) {
      outsideVars.push(variable);
      continue;
    }
    if (visited.has(variable)) continue;
    const componentVars: number[] = [];
    const constraintIds = new Set<number>();
    const stack = [variable];
    visited.add(variable);
    while (stack.length > 0) {
      const current = stack.pop();
      if (current === undefined) continue;
      componentVars.push(current);
      const ids = varConstraints.get(current);
      if (ids === undefined) continue;
      for (const id of ids) {
        constraintIds.add(id);
        const constraint = constraints[id];
        if (constraint === undefined) continue;
        for (const next of constraint.vars) {
          if (!visited.has(next)) {
            visited.add(next);
            stack.push(next);
          }
        }
      }
    }
    componentVars.sort((a, b) => a - b);
    const componentConstraints = [...constraintIds]
      .sort((a, b) => a - b)
      .map((id) => constraints[id])
      .filter((constraint): constraint is Constraint => constraint !== undefined);
    components.push({ vars: componentVars, constraints: componentConstraints });
  }
  return { components, outsideVars };
}

interface Support {
  readonly zero: Set<number>;
  readonly one: Set<number>;
}

interface EnumeratedComponent {
  readonly vars: readonly number[];
  readonly possibleKs: ReadonlySet<number>;
  readonly supports: readonly Support[];
}

interface Meter {
  dfsNodes: number;
  dpIterations: number;
  readonly maxDfsNodes: number;
  readonly maxDpIterations: number;
  aborted: boolean;
}

function emptyMeter(budget: SolverBudget): Meter {
  if (!Number.isInteger(budget.maxDfsNodes) || budget.maxDfsNodes < 0) {
    throw new SolverInputError("maxDfsNodes must be a non-negative integer");
  }
  if (!Number.isInteger(budget.maxDpIterations) || budget.maxDpIterations < 0) {
    throw new SolverInputError("maxDpIterations must be a non-negative integer");
  }
  return {
    dfsNodes: 0,
    dpIterations: 0,
    maxDfsNodes: budget.maxDfsNodes,
    maxDpIterations: budget.maxDpIterations,
    aborted: false,
  };
}

function spendDfs(meter: Meter, budget: SolverBudget): boolean {
  meter.dfsNodes += 1;
  if (meter.dfsNodes > budget.maxDfsNodes) {
    meter.aborted = true;
    return false;
  }
  return true;
}

function spendDp(meter: Meter, budget: SolverBudget): boolean {
  meter.dpIterations += 1;
  if (meter.dpIterations > budget.maxDpIterations) {
    meter.aborted = true;
    return false;
  }
  return true;
}

function enumerateComponent(
  component: Component,
  remainingMines: number,
  meter: Meter,
  budget: SolverBudget,
): EnumeratedComponent | null {
  const vars = component.vars;
  const varToLocal = new Map<number, number>();
  for (let index = 0; index < vars.length; index += 1) {
    const variable = vars[index];
    if (variable !== undefined) varToLocal.set(variable, index);
  }
  const constraintVars: number[][] = [];
  const constraintSums: number[] = [];
  const varConstraintIds: number[][] = Array.from({ length: vars.length }, () => []);
  for (const constraint of component.constraints) {
    const locals: number[] = [];
    for (const variable of constraint.vars) {
      const local = varToLocal.get(variable);
      if (local === undefined) continue;
      locals.push(local);
    }
    locals.sort((a, b) => a - b);
    const constraintIndex = constraintVars.length;
    constraintVars.push(locals);
    constraintSums.push(constraint.sum);
    for (const local of locals) {
      const list = varConstraintIds[local];
      if (list !== undefined) list.push(constraintIndex);
    }
  }

  const values = new Int8Array(vars.length);
  values.fill(-1);
  const assignedMines = new Uint32Array(constraintVars.length);
  const unassigned = new Uint32Array(constraintVars.length);
  for (let index = 0; index < constraintVars.length; index += 1) {
    unassigned[index] = constraintVars[index]?.length ?? 0;
  }
  const possibleKs = new Set<number>();
  const supports: Support[] = vars.map(() => ({ zero: new Set<number>(), one: new Set<number>() }));

  const visit = (index: number, currentMines: number): void => {
    if (meter.aborted) return;
    if (!spendDfs(meter, budget)) return;
    if (index === vars.length) {
      possibleKs.add(currentMines);
      for (let variable = 0; variable < vars.length; variable += 1) {
        const support = supports[variable];
        if (support === undefined) continue;
        if (values[variable] === 1) support.one.add(currentMines);
        else support.zero.add(currentMines);
      }
      return;
    }
    const constraintIds = varConstraintIds[index] ?? [];
    for (const candidate of [0, 1] as const) {
      if (meter.aborted) return;
      if (candidate === 1 && currentMines + 1 > remainingMines) continue;
      let valid = true;
      for (const constraintId of constraintIds) {
        const target = constraintSums[constraintId] ?? 0;
        const nextAssigned =
          (assignedMines[constraintId] ?? 0) + (candidate === 1 ? 1 : 0);
        const nextUnassigned = (unassigned[constraintId] ?? 0) - 1;
        if (nextAssigned > target || nextAssigned + nextUnassigned < target) {
          valid = false;
        }
      }
      if (valid) {
        values[index] = candidate;
        for (const constraintId of constraintIds) {
          unassigned[constraintId] = (unassigned[constraintId] ?? 0) - 1;
          if (candidate === 1) {
            assignedMines[constraintId] = (assignedMines[constraintId] ?? 0) + 1;
          }
        }
        visit(index + 1, currentMines + (candidate === 1 ? 1 : 0));
        for (const constraintId of constraintIds) {
          unassigned[constraintId] = (unassigned[constraintId] ?? 0) + 1;
          if (candidate === 1) {
            assignedMines[constraintId] = (assignedMines[constraintId] ?? 0) - 1;
          }
        }
        values[index] = -1;
      }
      if (meter.aborted) return;
    }
  };

  visit(0, 0);
  if (meter.aborted) return null;
  return { vars, possibleKs, supports };
}

interface JoinResult {
  readonly safe: readonly number[];
  readonly mines: readonly number[];
}

function joinComponents(
  components: readonly EnumeratedComponent[],
  outsideVars: readonly number[],
  remainingMines: number,
  meter: Meter,
  budget: SolverBudget,
): JoinResult | "aborted" | "inconsistent" {
  const outsideCount = outsideVars.length;
  if (components.length === 0) {
    if (remainingMines > outsideCount) return "inconsistent";
    if (remainingMines === 0) return { safe: outsideVars, mines: [] };
    if (remainingMines === outsideCount) return { safe: [], mines: outsideVars };
    return { safe: [], mines: [] };
  }

  const prefix: Array<Set<number>> = [new Set([0])];
  for (const component of components) {
    const previous = prefix[prefix.length - 1];
    if (previous === undefined) return "inconsistent";
    const next = new Set<number>();
    for (const base of previous) {
      for (const componentMines of component.possibleKs) {
        if (!spendDp(meter, budget)) return "aborted";
        const total = base + componentMines;
        if (total <= remainingMines) next.add(total);
      }
    }
    if (next.size === 0) return "inconsistent";
    prefix.push(next);
  }

  const suffix: Array<Set<number>> = Array.from({ length: components.length + 1 }, () => new Set());
  const lastSuffix = suffix[components.length];
  if (lastSuffix === undefined) return "inconsistent";
  lastSuffix.add(0);
  for (let index = components.length - 1; index >= 0; index -= 1) {
    const component = components[index];
    const rest = suffix[index + 1];
    const next = suffix[index];
    if (component === undefined || rest === undefined || next === undefined) {
      return "inconsistent";
    }
    for (const componentMines of component.possibleKs) {
      for (const restMines of rest) {
        if (!spendDp(meter, budget)) return "aborted";
        const total = componentMines + restMines;
        if (total <= remainingMines) next.add(total);
      }
    }
    if (next.size === 0) return "inconsistent";
  }

  const totalSums = prefix[components.length];
  if (totalSums === undefined) return "inconsistent";
  const outsideValues = new Set<number>();
  for (const sum of totalSums) {
    const outside = remainingMines - sum;
    if (outside >= 0 && outside <= outsideCount) outsideValues.add(outside);
  }
  if (outsideValues.size === 0) return "inconsistent";

  const safe: number[] = [];
  const mines: number[] = [];
  for (let componentIndex = 0; componentIndex < components.length; componentIndex += 1) {
    const component = components[componentIndex];
    const left = prefix[componentIndex];
    const right = suffix[componentIndex + 1];
    if (component === undefined || left === undefined || right === undefined) {
      return "inconsistent";
    }
    const feasibleKs = new Set<number>();
    for (const componentMines of component.possibleKs) {
      let feasible = false;
      for (const leftMines of left) {
        for (const rightMines of right) {
          if (!spendDp(meter, budget)) return "aborted";
          const outside = remainingMines - componentMines - leftMines - rightMines;
          if (outside >= 0 && outside <= outsideCount) {
            feasible = true;
            break;
          }
        }
        if (feasible) break;
      }
      if (feasible) feasibleKs.add(componentMines);
    }
    if (feasibleKs.size === 0) return "inconsistent";

    for (let variableIndex = 0; variableIndex < component.vars.length; variableIndex += 1) {
      const variable = component.vars[variableIndex];
      const support = component.supports[variableIndex];
      if (variable === undefined || support === undefined) return "inconsistent";
      let canBeMine = false;
      let canBeSafe = false;
      for (const k of feasibleKs) {
        if (support.one.has(k)) canBeMine = true;
        if (support.zero.has(k)) canBeSafe = true;
        if (canBeMine && canBeSafe) break;
      }
      if (!canBeMine && !canBeSafe) return "inconsistent";
      if (!canBeMine) safe.push(variable);
      else if (!canBeSafe) mines.push(variable);
    }
  }

  if (outsideCount > 0 && outsideValues.size === 1) {
    const outside = outsideValues.values().next().value;
    if (outside === 0) safe.push(...outsideVars);
    else if (outside === outsideCount) mines.push(...outsideVars);
  }

  return { safe, mines };
}

function completeResult(
  safe: readonly number[],
  mines: readonly number[],
  meter: Meter,
): SolveResult {
  return {
    outcome: "complete",
    safe: [...safe].sort((a, b) => a - b),
    mines: [...mines].sort((a, b) => a - b),
    diagnostics: diagnostics(meter),
  };
}

function incompleteResult(
  safe: readonly number[],
  mines: readonly number[],
  meter: Meter,
): SolveResult {
  return {
    outcome: "incomplete",
    safe: [...safe].sort((a, b) => a - b),
    mines: [...mines].sort((a, b) => a - b),
    diagnostics: diagnostics(meter),
  };
}

function inconsistentResult(meter: Meter): SolveResult {
  return {
    outcome: "inconsistent",
    safe: [],
    mines: [],
    diagnostics: diagnostics(meter),
  };
}

function diagnostics(meter: Meter): SolveDiagnostics {
  return {
    solverVersion: SOLVER_VERSION,
    budgetVersion: BUDGET_VERSION,
    dfsNodes: meter.dfsNodes,
    dpIterations: meter.dpIterations,
    maxDfsNodes: meter.maxDfsNodes,
    maxDpIterations: meter.maxDpIterations,
  };
}
