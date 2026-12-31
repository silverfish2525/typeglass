// oxlint-disable import/no-nodejs-modules, node/no-sync, oxc/no-async-await, promise/avoid-new, vitest/no-conditional-in-test, no-template-curly-in-string -- Tool mutation tests copy scripts into temporary projects and measure bundles.
import { spawnSync } from "node:child_process";
import * as FileSystem from "node:fs";
import Path from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { bundleVirtual } from "../tools/bundler";

const root = process.cwd();
const sourcePath = Path.join(root, "tools", "type-assignability.ts");

interface ToolRun {
  readonly observed: string;
  readonly status: number | null;
  readonly stdout: string;
  readonly views: string;
}

const runAssignability = (mutate: (source: string) => string): ToolRun => {
  FileSystem.mkdirSync(Path.join(root, ".vp"), { recursive: true });
  const directory = FileSystem.mkdtempSync(Path.join(root, ".vp", "tool-test-"));

  try {
    for (const name of FileSystem.readdirSync(root)) {
      if (name.startsWith("tsconfig") && name.endsWith(".json")) {
        FileSystem.copyFileSync(Path.join(root, name), Path.join(directory, name));
      }
    }

    FileSystem.symlinkSync(Path.join(root, "dist"), Path.join(directory, "dist"), "dir");
    FileSystem.mkdirSync(Path.join(directory, "tools"));
    FileSystem.copyFileSync(
      Path.join(root, "tools", "compiler.ts"),
      Path.join(directory, "tools", "compiler.ts")
    );

    const source = FileSystem.readFileSync(sourcePath, "utf-8");
    const changed = mutate(source);

    if (changed === source) {
      throw new Error("mutation did not change the tool");
    }

    FileSystem.writeFileSync(
      Path.join(directory, "tools", "type-assignability.ts"),
      changed,
      "utf-8"
    );

    const result = spawnSync(
      Path.join(root, "node_modules", ".bin", "vpx"),
      ["tools/type-assignability.ts", "8", "1"],
      {
        cwd: directory,
        encoding: "utf-8",
        maxBuffer: 64 * 1024 * 1024,
      }
    );

    if (result.error !== undefined) {
      throw result.error;
    }

    const outputDirectory = Path.join(directory, ".vp", "type-assignability", "1");

    const readOutput = (name: string): string => {
      const path = Path.join(outputDirectory, name);

      return FileSystem.existsSync(path) ? FileSystem.readFileSync(path, "utf-8") : "";
    };

    return {
      observed: readOutput("observed.ts"),
      status: result.status,
      stdout: result.stdout,
      views: readOutput("views.ts"),
    };
  } finally {
    FileSystem.rmSync(directory, { force: true, recursive: true });
  }
};

const annotateQuery = (source: string, target: "first" | "last", branded: boolean): string => {
  let changed = source;

  if (!branded) {
    const pool = '  "brandBigInt(-1n)",\n  "brandBigInt(2n)",';

    expect(changed).toContain(pool);

    changed = changed.replace(pool, '  "-3n",\n  "3n",');
  }

  const marker =
    'FileSystem.writeFileSync(`${directory}/observed.ts`, `${observedLines.join("\\n")}\\n`);';

  expect(changed).toContain(marker);

  const targetName = target === "first" ? '"v0"' : "`v${String(observationIndex - 1)}`";

  const annotation = [
    `const targetName = ${targetName};`,
    "for (let index = 0; index < observedLines.length; index += 1) {",
    '  const line = observedLines[index] ?? "";',
    "  if (line.startsWith(`export const ${targetName} = `)) {",
    '    observedLines[index] = line.replace(" = ", ": never = ");',
    "  }",
    "}",
    "",
  ].join("\n");

  return changed.replace(marker, `${annotation}${marker}`);
};

const checkQueryDiagnostic = (target: "first" | "last"): number => {
  let checked = 0;

  for (const branded of [false, true]) {
    const run = runAssignability((source) => annotateQuery(source, target, branded));
    const annotated = run.observed.split("\n").filter((line) => line.includes(": never = "));
    const line = annotated[0] ?? "";

    const expression = /^export const v\d+: never = (?<expression>.*);$/u.exec(line)?.groups?.[
      "expression"
    ];

    expect(annotated).toHaveLength(1);

    if (expression === undefined) {
      throw new Error(`Could not read the annotated query from ${line}`);
    }

    expect(run.observed.includes("function brandBigInt(")).toBe(branded);
    expect(run.status).toBe(1);

    const queryHoles = run.stdout
      .split("\n")
      .filter((output) => output.startsWith("  hole [query] "));

    expect(queryHoles).toHaveLength(1);
    expect(queryHoles[0]).toContain(`::  ${expression}  ::`);
    expect(run.stdout).not.toContain("unexpected diagnostic");

    checked += 1;
  }

  return checked;
};

describe("type assignability tool diagnostics", () => {
  it("maps the first query diagnostic with and without branded bigint helpers", () => {
    expect(checkQueryDiagnostic("first")).toBe(2);
  });

  it("maps the last query diagnostic with and without branded bigint helpers", () => {
    expect(checkQueryDiagnostic("last")).toBe(2);
  });
});

describe("type assignability tool views", () => {
  it("fails when a weakened intersection target is accepted", () => {
    const run = runAssignability((source) => {
      const narrow = '  "const mutableNarrow = [1, 2] as const;",';
      const target = "`${item.wideType} & { readonly extra: 1 }`";

      expect(source).toContain(narrow);
      expect(source).toContain(target);

      return source
        .replace(narrow, `${narrow}\n  "declare const unrelated: object;",`)
        .replace(target, "`typeof unrelated & { readonly extra: 1 }`");
    });

    expect(run.status).toBe(1);
    expect(run.stdout).toContain("missing rejection");
    expect(run.stdout).toContain("MutableStack intersection");
    expect(run.stdout).not.toContain("unexpected diagnostic");
  });

  it("fails when an allowed intersection control is refused", () => {
    const run = runAssignability((source) => {
      const control = "typeof ${base} & { readonly extra: 1 } = withExtra(${base})";

      expect(source).toContain(control);

      return source.replace(control, "typeof ${base} & { readonly extra: 2 } = withExtra(${base})");
    });

    expect(run.status).toBe(1);
    expect(run.stdout).toContain("allowed control was refused");
    expect(run.stdout).toContain("MutableStack intersection control");
  });
});

describe("bundler byte counts", () => {
  it("counts minified bytes in UTF-8 with an ASCII control", async () => {
    const ascii = await bundleVirtual('export const text = "plain";');
    const multibyte = await bundleVirtual('export const text = "🙂漢";');

    expect(ascii.minBytes).toBe(Buffer.byteLength(ascii.code, "utf-8"));
    expect(ascii.minBytes).toBe(ascii.code.length);
    expect(multibyte.code).toContain("🙂漢");
    expect(multibyte.minBytes).toBe(Buffer.byteLength(multibyte.code, "utf-8"));
    expect(multibyte.minBytes).toBeGreaterThan(multibyte.code.length);
  });
});
