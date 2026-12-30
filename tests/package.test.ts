// oxlint-disable import/no-nodejs-modules, node/no-sync -- Built package and bundle checks use Node APIs.
import { spawnSync } from "node:child_process";
import * as FileSystem from "node:fs";
import * as OperatingSystem from "node:os";
import Path from "node:path";
import { gzipSync } from "node:zlib";

import { describe, expect, it } from "vite-plus/test";

const root = process.cwd();

const bundleWorker = `
import fs from "node:fs";
import path from "node:path";
const request = JSON.parse(fs.readFileSync(0, "utf8"));
const root = process.cwd();
let rolldown;
for (const packageName of fs.readdirSync(path.join(root, "node_modules/.pnpm"))) {
  if (!packageName.startsWith("rolldown@") && !packageName.startsWith("@voidzero-dev+vite-plus-core@")) continue;
  for (const file of ["node_modules/rolldown/dist/index.mjs", "node_modules/@voidzero-dev/vite-plus-core/dist/rolldown/index.mjs"]) {
    try {
      const loaded = await import(path.join(root, "node_modules/.pnpm", packageName, file));
      if (typeof loaded.rolldown === "function") {
        rolldown = loaded.rolldown;
        break;
      }
    } catch {}
    if (rolldown !== undefined) break;
  }
  if (rolldown !== undefined) break;
}
if (rolldown === undefined) throw new Error("Could not find Rolldown in node_modules/.pnpm");
const build = await rolldown({ input: request.input, platform: request.platform, logLevel: "silent" });
const generated = await build.generate({ format: "es", minify: true });
process.stdout.write(generated.output[0].code);
`;

const bundle = (input: string, platform: "node" | "browser"): string => {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", bundleWorker], {
    cwd: root,
    encoding: "utf-8",
    input: JSON.stringify({ input, platform }),
  });

  expect([result.status, result.stderr]).toStrictEqual([0, ""]);

  return result.stdout;
};

const withPackageEntry = <Result>(source: string, check: (entry: string) => Result): Result => {
  const temporary = FileSystem.mkdtempSync(
    Path.join(OperatingSystem.tmpdir(), "typeglass-package-")
  );

  try {
    const modules = Path.join(temporary, "node_modules");

    FileSystem.mkdirSync(modules, { recursive: true });
    FileSystem.symlinkSync(root, Path.join(modules, "typeglass"), "dir");

    const entry = Path.join(temporary, "entry.js");

    FileSystem.writeFileSync(entry, source, "utf-8");

    return check(entry);
  } finally {
    FileSystem.rmSync(temporary, { recursive: true, force: true });
  }
};

const runNode = (source: string): string => {
  const result = spawnSync(process.execPath, ["-e", source], {
    cwd: root,
    encoding: "utf-8",
  });

  expect([result.status, result.stderr]).toStrictEqual([0, ""]);

  return result.stdout.trim();
};

describe("built package", () => {
  it("prints through the node entry point", () => {
    expect(
      runNode(
        'import("node:util").then(async ({ inspect }) => { const { Stack } = await import("typeglass"); console.log(inspect(Stack.of(1, 2))); })'
      )
    ).toBe("Stack(2) [ 1, 2 ]");
  });

  it("prints subpath imports after typeglass/inspect", () => {
    expect(
      runNode(
        '(async () => { const { inspect } = await import("node:util"); const { Stack } = await import("typeglass/stack"); console.log(inspect(Stack.of(1, 2))); await import("typeglass/inspect"); console.log(inspect(Stack.of(1, 2))); })()'
      )
    ).toBe("Stack {}\nStack(2) [ 1, 2 ]");
  });

  it("keeps the Matrix class identical across entry points", () => {
    expect(
      runNode(
        '(async () => { const { Matrix } = await import("typeglass"); const { Matrix: Standalone } = await import("typeglass/matrix"); process.stdout.write(String(Matrix === Standalone)); })()'
      )
    ).toBe("true");
  });

  it("adds nothing to browser and node bundles", () => {
    const lines = withPackageEntry(
      'import { Stack } from "typeglass"; globalThis.bundleTarget = Stack;',
      (entry) => {
        const nodeCode = bundle(entry, "node");
        const browserCode = bundle(entry, "browser");

        return [
          `node:${String(gzipSync(nodeCode, { level: 9 }).length)}:${String(nodeCode.includes("inspect.custom"))}`,
          `browser:${String(gzipSync(browserCode, { level: 9 }).length)}:${String(browserCode.includes("inspect.custom"))}`,
        ];
      }
    );

    expect(lines).toStrictEqual(["node:809:false", "browser:803:false"]);
  });

  it("keeps the parallel worker message listener in bundles", () => {
    const marker = "Parallel worker received a part before its shared data";
    const listener = /(?:addEventListener|\.on)\([^)]*message/u;

    const lines = withPackageEntry('import "typeglass/parallel-worker";', (entry) => {
      const directCode = bundle(Path.join(root, "dist/parallel-worker.js"), "node");
      const importCode = bundle(entry, "node");

      return [
        `entry:${String(directCode.includes(marker))}:${String(listener.test(directCode))}`,
        `import:${String(importCode.includes(marker))}:${String(listener.test(importCode))}`,
      ];
    });

    expect(lines).toStrictEqual(["entry:true:true", "import:true:true"]);
  });
});
