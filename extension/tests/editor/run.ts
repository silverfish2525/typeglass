// oxlint-disable import/no-nodejs-modules, node/no-sync, node/no-top-level-await, node/no-process-env, vitest/require-hook -- The editor smoke test is a standalone Node script.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import Path from "node:path";

import {
  downloadAndUnzipVSCode,
  resolveCliArgsFromVSCodeExecutablePath,
  runTests,
} from "@vscode/test-electron";

const extensionDirectory = Path.resolve(import.meta.dirname, "../..");
const sampleDirectory = Path.join(extensionDirectory, "sample");
const samplePath = Path.join(sampleDirectory, "demo.ts");
const suitePath = Path.join(extensionDirectory, "node_modules", ".editor-tests", "suite.mjs");
const cachePath = Path.join(extensionDirectory, "node_modules", ".vscode-test");
const scratchRoot = process.platform === "win32" ? tmpdir() : "/tmp";
const scratchDirectory = mkdtempSync(Path.join(scratchRoot, "tg-"));
const userDataDirectory = Path.join(scratchDirectory, "u");
const extensionsDirectory = Path.join(scratchDirectory, "e");

mkdirSync(Path.join(userDataDirectory, "User"), { recursive: true });

mkdirSync(extensionsDirectory, { recursive: true });

writeFileSync(
  Path.join(userDataDirectory, "User", "settings.json"),
  JSON.stringify({ "js/ts.experimental.useTsgo": true })
);

try {
  const vscodeExecutablePath = await downloadAndUnzipVSCode({ cachePath });

  const [cli, ...cliArgs] = resolveCliArgsFromVSCodeExecutablePath(vscodeExecutablePath, {
    reuseMachineInstall: true,
  });

  if (cli === undefined) {
    throw new Error("Missing VS Code CLI path");
  }

  const install = spawnSync(
    cli,
    [
      ...cliArgs,
      "--install-extension",
      "TypeScriptTeam.native-preview",
      "--force",
      `--extensions-dir=${extensionsDirectory}`,
      `--user-data-dir=${userDataDirectory}`,
    ],
    { encoding: "utf-8", stdio: "inherit" }
  );

  if (install.status !== 0) {
    throw new Error(
      `Could not install the TypeScript 7 extension: ${install.error?.message ?? String(install.status)}`
    );
  }

  delete process.env["ELECTRON_RUN_AS_NODE"];

  const exitCode = await runTests({
    vscodeExecutablePath,
    extensionDevelopmentPath: extensionDirectory,
    extensionTestsPath: suitePath,
    extensionTestsEnv: { TYPEGLASS_SAMPLE: samplePath },
    launchArgs: [
      sampleDirectory,
      `--user-data-dir=${userDataDirectory}`,
      `--extensions-dir=${extensionsDirectory}`,
      "--disable-workspace-trust",
    ],
  });

  if (exitCode !== 0) {
    throw new Error(`Editor smoke test failed with exit code ${exitCode}`);
  }
} finally {
  rmSync(scratchDirectory, { recursive: true, force: true });
}
