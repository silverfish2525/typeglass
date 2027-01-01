// oxlint-disable import/no-nodejs-modules, node/no-sync, node/no-top-level-await, vitest/require-hook -- The installed consumer test builds, packs and runs the real compiler.
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import Path from "node:path";

import { API } from "tsrs/async";
import { afterAll, describe, expect, it } from "vite-plus/test";

import { draw } from "../src/draw";
import { readModel } from "../src/read";
import { createRandomDrawingCases } from "./random-drawings";
import { positionOfExport } from "./real-api";

interface DrawnClass {
  readonly kind: string;
  readonly subpath: string;
  readonly expression: (name: string) => string;
}

const drawnClasses: readonly DrawnClass[] = [
  { kind: "Stack", subpath: "stack", expression: (name) => `${name}.of(1, 2, "three")` },
  { kind: "Queue", subpath: "queue", expression: (name) => `${name}.of(1, 2, 3)` },
  { kind: "Heap", subpath: "heap", expression: (name) => `${name}.of(3, 1, 5)` },
  {
    kind: "Graph",
    subpath: "graph",
    expression: (name) => `${name}.from({ home: ["shop"], shop: ["pay", "home"], pay: [] })`,
  },
  {
    kind: "Matrix",
    subpath: "matrix",
    expression: (name) => `${name}.of([[4, 5], [10, 11]]).multiply(${name}.of([[1, 2], [3, 4]]))`,
  },
  { kind: "List", subpath: "list", expression: (name) => `${name}.of("a", "b", "c")` },
  { kind: "OrderedSet", subpath: "ordered-set", expression: (name) => `${name}.of(3, 1, 2)` },
  {
    kind: "TypedMap",
    subpath: "typed-map",
    expression: (name) => `${name}.of({ name: "Ada", age: 36 })`,
  },
  {
    kind: "Trie",
    subpath: "trie",
    expression: (name) => `${name}.of("car", "cart", "cat", "dog")`,
  },
  { kind: "Bits", subpath: "bits", expression: (name) => `${name}.of(0, 3, 31)` },
  { kind: "MutableStack", subpath: "mutable-stack", expression: (name) => `new ${name}<number>()` },
  { kind: "MutableQueue", subpath: "mutable-queue", expression: (name) => `new ${name}<number>()` },
];

const ownExports = ["ownStack", "ownMatrix", "ownTypedMap", "otherStack"] as const;

const namespaceExports = drawnClasses.map((item) => `namespace${item.kind}`);
const subpathExports = drawnClasses.map((item) => `subpath${item.kind}`);
const sourceExports = drawnClasses.map((item) => `source${item.kind}`);

interface InstalledConsumer {
  readonly directory: string;
  readonly fileName: string;
  readonly source: string;
}

interface InstalledSetup {
  readonly repositoryRoot: string;
  readonly scratchDirectory: string;
  readonly storePackage: string;
  readonly real: InstalledConsumer;
  readonly linked: InstalledConsumer;
}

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

type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

const writeJson = (filePath: string, value: JsonValue): void => {
  writeFileSync(filePath, `${JSON.stringify(value, undefined, 2)}\n`);
};

const ownSource = [
  'import { Stack as OtherStack } from "other-package";',
  "",
  "class Stack<T> {",
  "  public readonly value: T;",
  "  public constructor(value: T) {",
  "    this.value = value;",
  "  }",
  "}",
  "",
  "class Matrix {",
  "  public readonly rows: number;",
  "  public constructor(rows: number) {",
  "    this.rows = rows;",
  "  }",
  "}",
  "",
  "class TypedMap<Fields extends object> {",
  "  public readonly fields: Fields;",
  "  public constructor(fields: Fields) {",
  "    this.fields = fields;",
  "  }",
  "}",
  "",
  "export const ownStack = new Stack(1);",
  "export const ownMatrix = new Matrix(2);",
  "export const ownTypedMap = new TypedMap({ a: 1 });",
  "export const otherStack = new OtherStack(1);",
].join("\n");

const installedSource = (): string => {
  const namespaceImports = drawnClasses
    .map((item) => `import * as Module${item.kind} from "typeglass/${item.subpath}";`)
    .join("\n");

  const subpathImports = drawnClasses
    .map(
      (item) => `import { ${item.kind} as Subpath${item.kind} } from "typeglass/${item.subpath}";`
    )
    .join("\n");

  const namespaceExportsSource = drawnClasses
    .map(
      (item) =>
        `export const namespace${item.kind} = ${item.expression(`Module${item.kind}.${item.kind}`)};`
    )
    .join("\n");

  const subpathExportsSource = drawnClasses
    .map((item) => `export const subpath${item.kind} = ${item.expression(`Subpath${item.kind}`)};`)
    .join("\n");

  return [
    namespaceImports,
    subpathImports,
    ownSource,
    "",
    namespaceExportsSource,
    subpathExportsSource,
    "",
  ].join("\n");
};

const sourceFile = (): string => {
  const imports = drawnClasses.map((item) => {
    if (item.kind === "TypedMap" || item.kind === "Matrix") {
      return `import { ${item.kind} } from "../../src/entries/${item.subpath}";`;
    }

    const directory = item.kind.startsWith("Mutable") ? "mutable" : "persistent";
    const module = item.subpath.replace(/^mutable-/u, "");

    return `import { ${item.kind} } from "../../src/${directory}/${module}";`;
  });

  const exports = drawnClasses
    .map((item) => `export const source${item.kind} = ${item.expression(item.kind)};`)
    .join("\n");

  return [...imports, "", exports, ""].join("\n");
};

const writeConsumer = (
  directory: string,
  storePackage: string,
  source: string,
  linkPackage: boolean
): InstalledConsumer => {
  const nodeModules = Path.join(directory, "node_modules");
  const installed = Path.join(nodeModules, "typeglass");

  mkdirSync(nodeModules, { recursive: true });

  if (linkPackage) {
    symlinkSync(storePackage, installed, process.platform === "win32" ? "junction" : "dir");
  } else {
    cpSync(storePackage, installed, { recursive: true });
  }

  const otherPackage = Path.join(nodeModules, "other-package");

  mkdirSync(otherPackage, { recursive: true });
  writeJson(Path.join(otherPackage, "package.json"), {
    name: "other-package",
    version: "1.0.0",
    type: "module",
    exports: {
      ".": {
        types: "./index.d.ts",
        default: "./index.js",
      },
    },
  });
  writeFileSync(
    Path.join(otherPackage, "index.d.ts"),
    "export declare class Stack<T> {\n  readonly value: T;\n  constructor(value: T);\n}\n"
  );
  writeFileSync(
    Path.join(otherPackage, "index.js"),
    "export class Stack {\n  constructor(value) {\n    this.value = value;\n  }\n}\n"
  );

  writeJson(Path.join(directory, "package.json"), {
    name: "consumer",
    private: true,
    type: "module",
  });
  writeJson(Path.join(directory, "tsconfig.json"), {
    compilerOptions: { module: "nodenext", target: "esnext", strict: true },
    files: ["consumer.ts"],
  });

  const fileName = Path.join(directory, "consumer.ts");

  writeFileSync(fileName, source);

  return { directory, fileName, source };
};

const prepare = (): InstalledSetup => {
  const repositoryRoot = Path.resolve(import.meta.dirname, "../..");
  const scratchDirectory = mkdtempSync(Path.join(tmpdir(), "typeglass-consumer-"));

  try {
    if (!existsSync(Path.join(repositoryRoot, "dist", "stack.d.ts"))) {
      run("vp", ["pack", "-F", "typeglass"], repositoryRoot);
    }

    const packDirectory = Path.join(scratchDirectory, "pack");

    mkdirSync(packDirectory);

    const packOutput = run(
      "npm",
      ["pack", "--ignore-scripts", "--pack-destination", packDirectory],
      repositoryRoot
    );

    const tarballName = packOutput.trim().split("\n").at(-1)?.trim() ?? "";

    if (!tarballName.endsWith(".tgz")) {
      throw new Error(`npm pack did not return a tarball: ${packOutput}`);
    }

    const storePackage = Path.join(scratchDirectory, "store", "typeglass");

    mkdirSync(storePackage, { recursive: true });
    run(
      "tar",
      ["-xzf", Path.join(packDirectory, tarballName), "-C", storePackage, "--strip-components=1"],
      scratchDirectory
    );

    const source = installedSource();
    const real = writeConsumer(Path.join(scratchDirectory, "real"), storePackage, source, false);
    const linked = writeConsumer(Path.join(scratchDirectory, "linked"), storePackage, source, true);

    return { repositoryRoot, scratchDirectory, storePackage, real, linked };
  } catch (error) {
    rmSync(scratchDirectory, { recursive: true, force: true });
    throw error;
  }
};

const drawingsFrom = async (
  cwd: string,
  fileName: string,
  source: string,
  names: readonly string[]
): Promise<Map<string, string | null>> => {
  const api = new API({ cwd });
  const snapshot = await api.createSnapshot({ openFiles: [fileName] });

  try {
    const project = await snapshot.getDefaultProjectForFile(fileName);

    if (project === undefined) {
      throw new Error(`Missing project for ${fileName}`);
    }

    const { signal } = new AbortController();
    const drawings = new Map<string, string | null>();

    for (const name of names) {
      const type = await project.checker.getTypeAtPosition(
        fileName,
        positionOfExport(source, name)
      );

      if (type === undefined) {
        throw new Error(`Missing type for ${name} in ${fileName}`);
      }

      const model = await readModel(type, project, signal);

      drawings.set(name, model === null ? null : draw(model));
    }

    return drawings;
  } finally {
    await snapshot.dispose();
    await api.close();
  }
};

const verifyCases = (
  cases: readonly {
    readonly expression: string;
    readonly check: (drawing: string) => string | null;
  }[],
  names: readonly string[],
  drawings: ReadonlyMap<string, string | null>
): string[] => {
  const problems: string[] = [];

  for (const [index, item] of cases.entries()) {
    const name = names[index];
    const drawing = name === undefined ? null : (drawings.get(name) ?? null);

    if (drawing === null || drawing.length === 0) {
      problems.push(`No drawing for ${item.expression}`);
      continue;
    }

    const problem = item.check(drawing);

    if (problem !== null) {
      problems.push(`${item.expression}\n${drawing}\n${problem}`);
    }
  }

  return problems;
};

const setup = prepare();

const randomCases = [
  ...Map.groupBy(
    createRandomDrawingCases(),
    ({ expression }) => /[A-Z]\w+/u.exec(expression)?.[0] ?? expression
  ),
];

describe("installed package consumer", () => {
  // oxlint-disable-next-line vitest/no-hooks -- The packed consumer is shared by the assertions.
  afterAll(() => {
    rmSync(setup.scratchDirectory, { recursive: true, force: true });
  });

  it("reads and draws every class from the packed subpaths, including symlinks", async () => {
    const sourcePath = Path.join(
      setup.repositoryRoot,
      ".vp",
      "extension-tests",
      "installed-source.ts"
    );

    mkdirSync(Path.dirname(sourcePath), { recursive: true });
    writeFileSync(sourcePath, sourceFile());

    let sourceDrawings = new Map<string, string | null>();

    try {
      sourceDrawings = await drawingsFrom(
        setup.repositoryRoot,
        sourcePath,
        sourceFile(),
        sourceExports
      );
    } finally {
      rmSync(sourcePath, { force: true });
    }

    const names = [...namespaceExports, ...subpathExports, ...ownExports];

    for (const consumer of [setup.real, setup.linked]) {
      const drawings = await drawingsFrom(
        consumer.directory,
        consumer.fileName,
        consumer.source,
        names
      );

      for (const drawnClass of drawnClasses) {
        const expected = sourceDrawings.get(`source${drawnClass.kind}`);

        expect(expected).not.toBeNull();
        expect(drawings.get(`namespace${drawnClass.kind}`)).toBe(expected);
        expect(drawings.get(`subpath${drawnClass.kind}`)).toBe(expected);
      }

      for (const name of ownExports) {
        expect(drawings.get(name)).toBeNull();
      }
    }
  });

  it("draws open objects and open maps or graphs truthfully from the installed package", async () => {
    const consumerDirectory = Path.join(setup.scratchDirectory, "open-shapes");

    const source = [
      'import { Graph } from "typeglass/graph";',
      'import { TypedMap } from "typeglass/typed-map";',
      'const objectValue: object = { name: "Ada" };',
      "const emptyValue: {} = {};",
      'const user = { name: "Ada" };',
      'const userConst = { name: "Ada" } as const;',
      'const pages = { home: ["shop"] as const, shop: [] as const };',
      'const pagesConst = { home: ["shop"], shop: [] } as const;',
      "export const objectMap = TypedMap.of(objectValue);",
      "export const emptyMap = TypedMap.of(emptyValue);",
      "export const literalEmptyMap = TypedMap.of({});",
      "export const variableMap = TypedMap.of(user);",
      "export const constMap = TypedMap.of(userConst);",
      "export const emptyGraph = Graph.from({});",
      "export const emptyValueGraph = Graph.from(emptyValue);",
      "export const variableGraph = Graph.from(pages);",
      "export const constGraph = Graph.from(pagesConst);",
      "",
    ].join("\n");

    const consumer = writeConsumer(consumerDirectory, setup.storePackage, source, false);

    const expected: readonly (readonly [string, string])[] = [
      ["objectMap", "TypedMap, holds unknown under unknown keys:"],
      ["emptyMap", "TypedMap, holds unknown under unknown keys:"],
      ["literalEmptyMap", "TypedMap, holds unknown under unknown keys:"],
      ["variableMap", ["TypedMap:", "  name │ string", "  … maybe more"].join("\n")],
      ["constMap", ["TypedMap:", '  name │ "Ada"'].join("\n")],
      ["emptyGraph", "Graph, holds unknown:"],
      ["emptyValueGraph", "Graph, holds unknown:"],
      ["variableGraph", ["Graph:", "  home → shop", "  shop", "  … maybe more"].join("\n")],
      ["constGraph", ["Graph:", "  home → shop", "  shop"].join("\n")],
    ];

    const drawings = await drawingsFrom(
      consumer.directory,
      consumer.fileName,
      consumer.source,
      expected.map(([name]) => name)
    );

    expect([...drawings.entries()]).toStrictEqual([...expected]);
  });

  it.each(randomCases)(
    "matches 200 random drawings of %s with the real contents",
    async (kind, cases) => {
      const consumerDirectory = Path.join(setup.scratchDirectory, `random-${kind}`);

      const source = [
        'import { Bits } from "typeglass/bits";',
        'import { Graph } from "typeglass/graph";',
        'import { Heap } from "typeglass/heap";',
        'import { List } from "typeglass/list";',
        'import { Matrix } from "typeglass/matrix";',
        'import { MutableQueue } from "typeglass/mutable-queue";',
        'import { MutableStack } from "typeglass/mutable-stack";',
        'import { OrderedSet } from "typeglass/ordered-set";',
        'import { Queue } from "typeglass/queue";',
        'import { Stack } from "typeglass/stack";',
        'import { Trie } from "typeglass/trie";',
        'import { TypedMap } from "typeglass/typed-map";',
        'import { compareNumbers, reverseOrder } from "typeglass/comparator";',
        ...cases.map((item, index) => `export const case${index} = ${item.expression};`),
        "",
      ].join("\n");

      const consumer = writeConsumer(consumerDirectory, setup.storePackage, source, false);
      const names = cases.map((_item, index) => `case${index}`);

      const drawings = await drawingsFrom(
        consumer.directory,
        consumer.fileName,
        consumer.source,
        names
      );

      expect(verifyCases(cases, names, drawings)).toStrictEqual([]);
    }
  );
});
