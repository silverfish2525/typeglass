// oxlint-disable import/no-nodejs-modules, node/no-sync, node/no-top-level-await, vitest/require-hook -- This script runs after packaging and reads the archive that people install.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import Path from "node:path";

import { PackageManager, listFiles } from "@vscode/vsce";

import manifest from "../package.json" with { type: "json" };

const directory = Path.resolve(import.meta.dirname, "..");
const packed = await listFiles({ cwd: directory, packageManager: PackageManager.None });
const chunks = readdirSync(Path.join(directory, "dist")).map((file) => `dist/${file}`);
const notices = readFileSync(Path.join(directory, "THIRD_PARTY_NOTICES.txt"), "utf-8");

assert.ok(chunks.includes(Path.normalize(manifest.main)), "the main file is built");

for (const file of [...chunks, "THIRD_PARTY_NOTICES.txt", "README.md", "CHANGELOG.md", "LICENSE"]) {
  assert.ok(packed.includes(file), `${file} is packed`);
}

for (const file of packed) {
  assert.doesNotMatch(file, /\.map$|\.ts$|^tests\//u, `${file} must not be packed`);
}

// The license plugin lists what the bundler really used. These two arrive in different ways.
for (const name of ["tsrs", "vscode-jsonrpc"]) {
  assert.match(notices, new RegExp(`^typeglass-hover includes code from ${name} `, "mu"));
}

const nodeImports = new Map<string, Set<string>>();
const importPattern = /import\s*(?<clause>[^;]*?)\s*from\s*["'](?<specifier>node:[^"']+)["']/gu;
const sideEffectPattern = /import\s*["'](?<specifier>node:[^"']+)["']/gu;

const namesFor = (specifier: string): Set<string> => {
  const existing = nodeImports.get(specifier);

  if (existing !== undefined) {
    return existing;
  }

  const names = new Set<string>();

  nodeImports.set(specifier, names);

  return names;
};

const addNamedImports = (names: Set<string>, clause: string): void => {
  const braceMatch = /\{(?<names>[^}]*)\}/u.exec(clause);
  const importedNames = braceMatch?.groups?.["names"];

  if (importedNames === undefined) {
    return;
  }

  for (const part of importedNames.split(",")) {
    const imported = part
      .trim()
      .split(/\s+as\s+/u)[0]
      ?.replaceAll(/^["']|["']$/gu, "");

    if (imported !== undefined && imported.length > 0) {
      names.add(imported);
    }
  }
};

const collectImports = (text: string): void => {
  for (const match of text.matchAll(importPattern)) {
    const clause = match.groups?.["clause"];
    const specifier = match.groups?.["specifier"];

    if (clause === undefined || specifier === undefined) {
      continue;
    }

    const names = namesFor(specifier);

    addNamedImports(names, clause);

    const defaultPart = clause
      .replace(/\{[^}]*\}/u, "")
      .replace(/\*\s+as\s+\w+/u, "")
      .replaceAll(",", "")
      .trim();

    if (defaultPart.length > 0) {
      names.add("default");
    }
  }

  for (const match of text.matchAll(sideEffectPattern)) {
    const specifier = match.groups?.["specifier"];

    if (specifier !== undefined) {
      namesFor(specifier);
    }
  }
};

for (const file of chunks.filter((name) => name.endsWith(".js"))) {
  collectImports(readFileSync(Path.join(directory, file), "utf-8"));
}

const bunVersion = spawnSync("bun", ["--version"], { encoding: "utf-8" });

if (bunVersion.error !== undefined || bunVersion.status !== 0) {
  process.stdout.write("bun is not installed; skipped the node: import check\n");
} else {
  const checks = [...nodeImports].map(([specifier, names]) => ({
    specifier,
    names: [...names],
  }));

  const script = `
const checks = ${JSON.stringify(checks)};
const missing = [];
for (const check of checks) {
  let loaded;
  try {
    loaded = await import(check.specifier);
  } catch (error) {
    missing.push(check.specifier + ": " + String(error));
    continue;
  }
  for (const name of check.names) {
    if (!(name in loaded)) {
      missing.push(check.specifier + " " + name);
    }
  }
}
if (missing.length > 0) {
  console.log(missing.join("\\n"));
  process.exit(1);
}
`;

  const result = spawnSync("bun", ["-e", script], { encoding: "utf-8" });

  assert.equal(
    result.status,
    0,
    `Bun is missing bundled node: imports:\n${result.stdout}${result.stderr}`
  );
}
