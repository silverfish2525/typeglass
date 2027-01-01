// oxlint-disable import/no-nodejs-modules, node/no-sync, oxc/no-async-await, no-bitwise -- Built package and bundle checks use Node and compiler APIs.
import { spawnSync } from "node:child_process";
import * as FileSystem from "node:fs";
import * as OperatingSystem from "node:os";
import Path from "node:path";
import { pathToFileURL } from "node:url";

import * as ts from "typescript-6.0";
import { describe, expect, it } from "vite-plus/test";

import manifest from "../package.json" with { type: "json" };
import { bundleVirtual } from "../tools/bundler";
import { packageExports } from "../tools/package-exports";

const root = process.cwd();

const withPackageRoot = async <Result>(
  check: (packageRoot: string) => Promise<Result>
): Promise<Result> => {
  const temporary = FileSystem.mkdtempSync(
    Path.join(OperatingSystem.tmpdir(), "typeglass-package-")
  );

  try {
    const modules = Path.join(temporary, "node_modules");

    FileSystem.mkdirSync(modules, { recursive: true });
    FileSystem.symlinkSync(root, Path.join(modules, "typeglass"), "dir");

    return await check(temporary);
  } finally {
    FileSystem.rmSync(temporary, { recursive: true, force: true });
  }
};

const runNode = (source: string): string => {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: root,
    encoding: "utf-8",
  });

  expect([result.status, result.stderr]).toStrictEqual([0, ""]);

  return result.stdout.trim();
};

const generatedEntries = (): string => {
  const keys = Object.keys(manifest.exports)
    .filter((key) => key !== "./package.json")
    .toSorted((left, right) => (left < right ? -1 : 1));

  return [
    '// Generated from package.json "exports" by tests/package.test.ts.',
    "// oxlint-disable oxc/no-barrel-file, anti-slop/require-readable-spacing -- A list of every public entry. A bare import would not report an entry without types.",
    ...keys
      .map((key) => JSON.stringify(`typeglass/${key.slice(2)}`))
      .map((specifier) => `export type * as ${specifier} from ${specifier};`),
    "",
  ].join("\n");
};

interface ExportEntry {
  readonly name: string;
  readonly js: string;
  readonly dts: string;
}

const exportEntries = (): readonly ExportEntry[] =>
  packageExports().map(({ key, target }) => {
    const js = Path.join(root, target);

    return { dts: js.replace(/\.js$/u, ".d.ts"), js, name: key };
  });

const declaredValues = (
  program: ts.Program,
  checker: ts.TypeChecker,
  file: string
): readonly string[] => {
  const source = program.getSourceFile(file);

  if (source === undefined) {
    throw new Error(`Missing declaration ${file}`);
  }

  const symbol = checker.getSymbolAtLocation(source);

  if (symbol === undefined) {
    throw new Error(`No module symbol for ${file}`);
  }

  const values: string[] = [];

  for (const exported of checker.getExportsOfModule(symbol)) {
    const target =
      exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;

    if ((target.flags & ts.SymbolFlags.Value) !== 0) {
      values.push(exported.name);
    }
  }

  return values.toSorted((left, right) => (left < right ? -1 : 1));
};

const moduleExportMismatches = async (): Promise<string[]> => {
  const entries = exportEntries();

  const program = ts.createProgram({
    rootNames: entries.map((entry) => entry.dts),
    options: {
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      noEmit: true,
      skipLibCheck: true,
      target: ts.ScriptTarget.ESNext,
      types: [],
    },
  });

  const checker = program.getTypeChecker();
  const mismatches: string[] = [];

  await Promise.all(
    entries.map(async (entry) => {
      const loaded: unknown = await import(pathToFileURL(entry.js).href);

      if (typeof loaded !== "object" || loaded === null) {
        mismatches.push(`${entry.name}: module is not an object`);

        return;
      }

      const runtime = Object.keys(loaded).toSorted((left, right) => (left < right ? -1 : 1));
      const declared = declaredValues(program, checker, entry.dts);

      if (runtime.join(",") !== declared.join(",")) {
        mismatches.push(
          `${entry.name}: runtime ${runtime.join(",")} / declarations ${declared.join(",")}`
        );
      }
    })
  );

  return mismatches;
};

const undocumentedExports = (): readonly string[] => {
  const docs = FileSystem.readFileSync(Path.join(root, "docs/api.md"), "utf-8");
  const entries = exportEntries();

  const program = ts.createProgram({
    options: {
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      noEmit: true,
      skipLibCheck: true,
      target: ts.ScriptTarget.ESNext,
      types: [],
    },
    rootNames: entries.map((entry) => entry.dts),
  });

  const checker = program.getTypeChecker();
  const missing: string[] = [];

  for (const entry of entries) {
    const source = program.getSourceFile(entry.dts);

    if (source === undefined) {
      throw new Error(`Missing declaration ${entry.dts}`);
    }

    const symbol = checker.getSymbolAtLocation(source);

    if (symbol === undefined) {
      throw new Error(`No module symbol for ${entry.dts}`);
    }

    for (const exported of checker.getExportsOfModule(symbol)) {
      if (!docs.includes(exported.name)) {
        missing.push(`${entry.name}: ${exported.name}`);
      }
    }
  }

  return missing.toSorted();
};

const publishedClasses = async (entry: ExportEntry) => {
  const loaded: unknown = await import(pathToFileURL(entry.js).href);

  if (typeof loaded !== "object" || loaded === null) {
    throw new Error(`Invalid module ${entry.name}`);
  }

  const hook = Symbol.for("nodejs.util.inspect.custom");
  const classes: { name: string; registered: boolean }[] = [];

  for (const [name, value] of Object.entries(loaded)) {
    if (
      typeof value === "function" &&
      Function.prototype.toString.call(value).startsWith("class ")
    ) {
      const prototype: unknown = Object.getOwnPropertyDescriptor(value, "prototype")?.value;
      const registered = typeof prototype === "object" && prototype !== null && hook in prototype;

      classes.push({ name, registered });
    }
  }

  return classes;
};

describe("built package", () => {
  it("matches each public module's runtime exports to its declarations", async () => {
    await expect(moduleExportMismatches()).resolves.toStrictEqual([]);
  });

  it("documents every public declaration name", () => {
    expect(undocumentedExports()).toStrictEqual([]);
  });

  it("lists every public export in the compiler version check", () => {
    const actual = FileSystem.readFileSync(
      Path.join(root, "tests/typescript-versions/entries.ts"),
      "utf-8"
    );

    expect(actual).toBe(generatedEntries());
  });

  it("rejects the package root", () => {
    expect(Object.hasOwn(manifest.exports, ".")).toBe(false);

    expect(
      runNode(`
        import assert from "node:assert/strict";
        await assert.rejects(import("typeglass"));
      `)
    ).toBe("");
  });

  it("prints subpath imports after typeglass/inspect", () => {
    expect(
      runNode(`
        import assert from "node:assert/strict";
        import { inspect } from "node:util";
        import { Stack } from "typeglass/stack";

        const stack = Stack.of(1, 2);
        const hook = Symbol.for("nodejs.util.inspect.custom");
        assert.equal(hook in stack, false);
        await import("typeglass/inspect");
        assert.equal(hook in stack, true);
        assert.equal(inspect(stack), "Stack(2) " + inspect([1, 2]));
      `)
    ).toBe("");
  });

  it("installs inspection for every published structure", async () => {
    await import("../dist/inspect.js");

    const modules = await Promise.all(exportEntries().map(publishedClasses));
    const classes = modules.flat();
    const unregistered = classes.filter((item) => !item.registered).map((item) => item.name);

    expect(classes.map((item) => item.name)).toContain("Stack");
    expect(unregistered).toStrictEqual([]);
  });

  it("adds nothing to browser and node bundles", async () => {
    const envs = await withPackageRoot(async (packageRoot) => {
      const results = await Promise.all(
        (["node", "browser"] as const).map(async (platform) => {
          const result = await bundleVirtual(
            'import { Stack } from "typeglass/stack"; globalThis.bundleTarget = Stack;',
            { platform, root: packageRoot }
          );

          return {
            hasInspectCustom: result.code.includes("inspect.custom"),
            modules: result.modules,
            platform,
          };
        })
      );

      return results;
    });

    for (const env of envs) {
      expect(env.hasInspectCustom).toBe(false);
      expect(env.modules).toContain("stack");

      for (const unwanted of ["inspect", "node", "mutable-stack"]) {
        expect(env.modules).not.toContain(unwanted);
      }
    }
  });

  it("keeps the parallel worker message listener in bundles", async () => {
    const marker = "Parallel worker received a part before its shared data";
    const listener = /\[["'\u0060]message["'\u0060],|(?:addEventListener|\.on)\([^)]*message/u;

    const imported = await withPackageRoot(
      async (packageRoot) =>
        await bundleVirtual('import "typeglass/parallel-worker";', { root: packageRoot })
    );

    const direct = await bundleVirtual(
      `import ${JSON.stringify(Path.join(root, "dist/parallel-worker.js"))};`,
      { root }
    );

    for (const result of [direct, imported]) {
      expect(result.code).toContain(marker);
      expect(listener.test(result.code)).toBe(true);
    }
  });
});
