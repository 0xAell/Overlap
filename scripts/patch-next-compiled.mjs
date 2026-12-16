import { createHash } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, sep } from "node:path";

// Next ships these packages as standalone bundles outside npm's override graph.
// Review the upstream copies on every Next upgrade and remove fixed entries.
const require = createRequire(import.meta.url);
const dependencies = require("../package.json").dependencies;
const modules = join(import.meta.dirname, "../node_modules") + sep;
if (require("next/package.json").version !== "16.4.6") {
  throw new Error("Review Next's bundled dependencies before changing the Next version.");
}

const bundles = {
  "cross-spawn": "d491d28d390ba0da47cdf9b376f4adf1f1e1bec32ca2c201cbc2bfd6ea3119ce",
  semver: "06aae39c6ddd702bd80a5e1e6bdaf954f515fe00e29293fd4484970a5c839423",
  terser: "918cc1d2fafec623ab25d4e265bbb306e6ce8bb2dd9d1b71f616f8514bc59197",
  ws: "af354cb13a11abe910cdbcb70943cb450b01b24f322026ae3f88d428d148395d",
};

const replacements = [];
for (const [name, digest] of Object.entries(bundles)) {
  const entry = require.resolve(`next/dist/compiled/${name}`);
  if (!entry.startsWith(modules)) {
    throw new Error(`Refusing to patch a shared or external Next installation: ${entry}`);
  }
  const fromBundle = createRequire(entry);
  const expected = dependencies[name];
  if (fromBundle.resolve(name) !== require.resolve(name) ||
      fromBundle(`${name}/package.json`).version !== expected) {
    throw new Error(`Next must resolve the project's ${name}@${expected}.`);
  }
  const source = readFileSync(entry);
  const forwarder = `module.exports = require("${name}");\n`;
  if (source.toString() === forwarder) continue;
  if (createHash("sha256").update(source).digest("hex") !== digest) {
    throw new Error(`Unexpected Next bundle for ${name}. Review its contents before patching.`);
  }
  replacements.push({ entry, forwarder });
}

// Validate all inputs first. Replacing each file avoids mutating shared hard links.
for (const { entry, forwarder } of replacements) {
  const temp = `${entry}.${process.pid}.tmp`;
  writeFileSync(temp, forwarder, { flag: "wx" });
  renameSync(temp, entry);
}

await import("./patch-tool-semver.mjs");
