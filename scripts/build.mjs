import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const buildDir = resolve(root, "build");
const distDir = resolve(root, "dist");

await mkdir(buildDir, { recursive: true });
await mkdir(distDir, { recursive: true });

await build({
  entryPoints: [resolve(root, "src/ui/app.ts")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
  outfile: resolve(buildDir, "app.js"),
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
