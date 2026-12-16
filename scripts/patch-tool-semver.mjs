import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// GHSA-rfgr-cjwv-66j6 also affects semver code bundled in these build tools.
// Review updated archives and retire each entry once its own parser is fixed.
const modules = fileURLToPath(new URL("../node_modules/", import.meta.url));
const hash = data => createHash("sha256").update(data).digest("hex");
const specifier = "semver/internal/trim-comparator-whitespace.js";
const scanner = join(modules, specifier);
if (realpathSync(scanner) !== scanner ||
    hash(readFileSync(scanner)) !== "828e567bc845d9d26a04f66fc442b48be3b2d8e27161733fae15325cd7ea428b") {
  throw new Error("Expected the verified semver 7.8.6 comparator scanner.");
}

// Relative file, original digest, patched digest. Omitted dev tools need no patch.
const bundles = [
  ["jiti/dist/babel.cjs",
   "7524da681abe1c54c34391bf09c9d9266784f42e713a9d94b0c6509d85e9b892",
   "34f16f4cd1e864b2b233ded10a17ad708b88b47c02e5ddac58a25183bbf808d0"],
];

const changes = [];
for (const [path, before, after] of bundles) {
  const file = join(modules, path);
  const pkg = path.split("/").slice(0, path.startsWith("@") ? 2 : 1);
  if (!existsSync(join(modules, ...pkg))) continue;
  if (realpathSync(file) !== file || createRequire(file).resolve(specifier) !== scanner) {
    throw new Error(`Unexpected installation path or semver dependency for ${path}`);
  }
  const source = readFileSync(file, "utf8");
  const digest = hash(source);
  if (digest === after) continue;
  if (digest !== before) throw new Error(`Review the bundled semver code in ${path}`);

  // Preserve the shebang, strict mode and line numbers. Use the same scanner
  // as the upstream fixes for semver 6.3.2 and 7.8.6.
  const binding = path.endsWith(".mjs")
    ? `import __trimSemverComparator from "${specifier}";`
    : `const __trimSemverComparator = require("${specifier}");`;
  const updated = source
    .replace(/^((?:#![^\n]*\n)?(?:["']use strict["'];)?)/, prefix => prefix + binding)
    .replace(/\b(range2?|e)\.replace\([\w$]+\[[\w$]+\.COMPARATORTRIM\],\s*(?:comparatorTrimReplace|"\$1\$2\$3")\)/, "__trimSemverComparator($1)");
  if (hash(updated) !== after) throw new Error(`Unexpected semver patch output for ${path}`);
  changes.push([file, updated]);
}

// Validate every artifact before writing. Replace files without touching other
// links to a cached inode, preserving executable permissions on CLI entry points.
for (const [file, updated] of changes) {
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, updated, { flag: "wx", mode: statSync(file).mode & 0o777 });
  renameSync(temp, file);
}
