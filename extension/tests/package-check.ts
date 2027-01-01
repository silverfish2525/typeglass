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

const bunVersion = spawnSync("bun", ["--version"], { encoding: "utf-8" });

if (bunVersion.error !== undefined || bunVersion.status !== 0) {
  process.stdout.write("bun is not installed; skipped the node: import check\n");
} else {
  const modules = chunks.filter((file) => file.endsWith(".js")).map((file) => `./${file}`);

  const script = `
import { plugin } from "bun";

plugin({
  name: "vscode-stub",
  setup(build) {
    build.module("vscode", () => ({ exports: { extensions: {} }, loader: "object" }));
  },
});

for (const file of ${JSON.stringify(modules)}) {
  await import(file);
}
`;

  const result = spawnSync("bun", ["-e", script], { cwd: directory, encoding: "utf-8" });

  assert.equal(
    result.status,
    0,
    `Bun could not load the bundled chunks:\n${result.stdout}${result.stderr}`
  );
}
