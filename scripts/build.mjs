import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const buildDir = resolve(root, "build");
const distDir = resolve(root, "dist");

await mkdir(buildDir, { recursive: true });
await mkdir(distDir, { recursive: true });

// Bundle the solver Worker first so its complete IIFE source can be inlined into the app.
// A Blob-backed classic Worker keeps the distribution usable from file:// without fetches.
const workerBuild = await build({
  entryPoints: [resolve(root, "src/adapters/solverWorker.ts")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
  outfile: resolve(buildDir, "solver-worker.js"),
  write: false,
  legalComments: "none",
  logLevel: "silent",
});
const workerFile = workerBuild.outputFiles?.[0];
if (workerFile === undefined) {
  throw new Error("esbuild did not produce a solver Worker bundle");
}

await build({
  entryPoints: [resolve(root, "src/ui/app.ts")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
  outfile: resolve(buildDir, "app.js"),
  define: {
    __SOLVER_WORKER_SOURCE__: JSON.stringify(workerFile.text),
  },
  loader: { ".wav": "dataurl", ".ogg": "dataurl" },
  legalComments: "none",
  logLevel: "silent",
});

const [template, css, app] = await Promise.all([
  readFile(resolve(root, "src/ui/index.html"), "utf8"),
  readFile(resolve(root, "src/ui/styles.css"), "utf8"),
  readFile(resolve(buildDir, "app.js"), "utf8"),
]);

const html = template
  .replace("/*__CSS__*/", () => css)
  .replace("/*__APP__*/", () => app);
await writeFile(resolve(distDir, "minesweeper.html"), html, "utf8");
console.log(`built dist/minesweeper.html (${Buffer.byteLength(html)} bytes)`);
