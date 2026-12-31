// oxlint-disable import/no-nodejs-modules, node/no-sync, node/no-top-level-await, node/no-process-env, vitest/require-hook -- The editor smoke test is a standalone Node script.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import Path from "node:path";

import {
  downloadAndUnzipVSCode,
  resolveCliArgsFromVSCodeExecutablePath,
  runTests,
} from "@vscode/test-electron";

const extensionDirectory = Path.resolve(import.meta.dirname, "../..");
const repositoryRoot = Path.resolve(extensionDirectory, "..");
const sampleSourcePath = Path.join(extensionDirectory, "sample", "demo.ts");
const suitePath = Path.join(extensionDirectory, "node_modules", ".editor-tests", "suite.mjs");
const cachePath = Path.join(extensionDirectory, "node_modules", ".vscode-test");
const scratchRoot = process.platform === "win32" ? tmpdir() : "/tmp";
const scratchDirectory = mkdtempSync(Path.join(scratchRoot, "tg-"));
const userDataDirectory = Path.join(scratchDirectory, "u");
const extensionsDirectory = Path.join(scratchDirectory, "e");
const workspaceDirectory = Path.join(scratchDirectory, "workspace");
const samplePath = Path.join(workspaceDirectory, "demo.ts");

const run = (command: string, args: readonly string[], cwd: string): string => {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "pipe"],
  });

  if (result.error !== undefined) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed: ${result.stderr}`);
  }

  return result.stdout;
};

const installSample = (): void => {
  const packDirectory = Path.join(scratchDirectory, "pack");
  const packageDirectory = Path.join(workspaceDirectory, "node_modules", "typeglass");

  run("vp", ["pack", "-F", "typeglass"], repositoryRoot);
  mkdirSync(packDirectory, { recursive: true });

  const packOutput = run(
    "npm",
    ["pack", "--ignore-scripts", "--pack-destination", packDirectory],
    repositoryRoot
  );

  const tarballName = packOutput.trim().split("\n").at(-1)?.trim() ?? "";

  if (!tarballName.endsWith(".tgz")) {
    throw new Error(`npm pack did not return a tarball: ${packOutput}`);
  }

  mkdirSync(packageDirectory, { recursive: true });
  run(
    "tar",
    ["-xzf", Path.join(packDirectory, tarballName), "-C", packageDirectory, "--strip-components=1"],
    scratchDirectory
  );

  const source = readFileSync(sampleSourcePath, "utf-8");

  if (!source.includes('from "../../src/index"')) {
    throw new Error("The sample no longer imports the source package");
  }

  writeFileSync(samplePath, source.replace('from "../../src/index"', 'from "typeglass"'));
  writeFileSync(
    Path.join(workspaceDirectory, "package.json"),
    `${JSON.stringify({ name: "editor-sample", private: true, type: "module" })}\n`
  );
  writeFileSync(
    Path.join(workspaceDirectory, "tsconfig.json"),
    `${JSON.stringify({ compilerOptions: { module: "nodenext", target: "esnext", strict: true }, files: ["demo.ts"] })}\n`
  );
};

mkdirSync(Path.join(userDataDirectory, "User"), { recursive: true });

mkdirSync(extensionsDirectory, { recursive: true });

installSample();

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
      workspaceDirectory,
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
