export function createSeed(): number {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  const seed = values[0];
  if (seed === undefined) throw new Error("crypto.getRandomValues returned no seed");
  return seed;
}

export function createGameId(): string {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const values = new Uint32Array(4);
  crypto.getRandomValues(values);
  return Array.from(values, (value) => value.toString(16).padStart(8, "0")).join("");
}

export function monotonicNow(): number {
  return performance.now();
}

export function utcNowIso(): string {
  return new Date().toISOString();
}
