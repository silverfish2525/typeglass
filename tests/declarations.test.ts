// oxlint-disable import/no-nodejs-modules, node/no-sync -- The consumer declaration check runs compiler binaries.
import { spawnSync } from "node:child_process";
import * as FileSystem from "node:fs";
import * as OperatingSystem from "node:os";
import Path from "node:path";

import { describe, expect, it } from "vite-plus/test";

const root = process.cwd();

const compileConsumer = (directory: string, command: string, args: readonly string[]): void => {
  const result = spawnSync(command, args, { cwd: directory, encoding: "utf-8" });

  expect([result.status, result.stdout.trim(), result.stderr.trim()]).toStrictEqual([0, "", ""]);
};

describe("consumer declaration emit", () => {
  it("exports inferred results with both compilers against the built package", () => {
    const temporary = FileSystem.mkdtempSync(
      Path.join(OperatingSystem.tmpdir(), "typeglass-declarations-")
    );

    try {
      const modules = Path.join(temporary, "node_modules");

      FileSystem.mkdirSync(modules, { recursive: true });
      FileSystem.symlinkSync(root, Path.join(modules, "typeglass"), "dir");
      FileSystem.copyFileSync(
        Path.join(root, "tests/fixtures/declarations/consumer.ts"),
        Path.join(temporary, "consumer.ts")
      );
      const config = Path.join(temporary, "tsconfig.json");

      FileSystem.writeFileSync(
        config,
        JSON.stringify({
          compilerOptions: {
            declaration: true,
            emitDeclarationOnly: true,
            exactOptionalPropertyTypes: true,
            lib: ["ESNext"],
            module: "NodeNext",
            moduleResolution: "NodeNext",
            noUncheckedIndexedAccess: true,
            outDir: "out",
            skipLibCheck: false,
            strict: true,
            target: "ESNext",
            types: [],
          },
          include: ["consumer.ts"],
        })
      );

      compileConsumer(temporary, Path.join(root, "node_modules/.bin/tsrs"), [
        "-p",
        "tsconfig.json",
      ]);

      expect(FileSystem.existsSync(Path.join(temporary, "out/consumer.d.ts"))).toBe(true);

      FileSystem.rmSync(Path.join(temporary, "out"), { recursive: true, force: true });
      compileConsumer(temporary, process.execPath, [
        Path.join(root, "node_modules/typescript-6.0/bin/tsc"),
        "-p",
        "tsconfig.json",
      ]);

      expect(FileSystem.existsSync(Path.join(temporary, "out/consumer.d.ts"))).toBe(true);
    } finally {
      FileSystem.rmSync(temporary, { recursive: true, force: true });
    }
  });
});
