import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Path from "node:path";

import type { Type } from "tsrs/async";
import { afterAll, describe, expect, it } from "vite-plus/test";

import { Matrix } from "../../src/index";
import type { Matrix as MatrixType } from "../../src/index";
import { Budget, readModel } from "../src/read";
import {
  fixturePath,
  fixtureText,
  positionOfDeclaredExport,
  positionOfExport,
  startRealProject,
} from "./real-api";

// oxlint-disable-next-line node/no-top-level-await -- The test module starts the shared TypeScript API.
const { api, snapshot, project } = await startRealProject();
const { checker } = project;
const { signal } = new AbortController();

const typeAt = async (position: number, name: string): Promise<Type> => {
  const type = await checker.getTypeAtPosition(fixturePath, position);

  if (type === undefined) {
    throw new Error(`Missing type for ${name}`);
  }

  return type;
};

const typeFor = (name: string): Promise<Type> => typeAt(positionOfExport(fixtureText, name), name);

const buildRandomMatrixComparison = async (): Promise<{
  readonly actual: (readonly (readonly string[])[])[];
  readonly expected: string[][][];
}> => {
  let state = 123_456_789;

  const next = (): number => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;

    return state / 4_294_967_296;
  };

  const randomInt = (minimum: number, maximum: number): number =>
    minimum + Math.floor(next() * (maximum - minimum + 1));

  const randomRows = (rowCount: number, columnCount: number): number[][] =>
    Array.from({ length: rowCount }, () =>
      Array.from({ length: columnCount }, () => randomInt(-5, 5))
    );

  const lines: string[] = ['import { Matrix } from "../../src/index";'];
  const expected: string[][][] = [];
  // The formatter and the linter run at the same time, so this file stays out of their sight.
  const generatedPath = Path.resolve(".vp/extension-tests/generated-matrix.ts");
  mkdirSync(Path.dirname(generatedPath), { recursive: true });

  for (let index = 0; index < 200; index += 1) {
    let rowCount = randomInt(1, 3);
    let columnCount = randomInt(1, 3);
    const initialRows = randomRows(rowCount, columnCount);
    let expression = `Matrix.of(${JSON.stringify(initialRows)})`;
    let runtime: MatrixType = Matrix.of(initialRows);
    const operationCount = randomInt(1, 3);

    for (let step = 0; step < operationCount; step += 1) {
      const operation = randomInt(0, 2);

      if (operation === 0) {
        expression = `${expression}.transpose()`;
        runtime = runtime.transpose();
        const previousColumnCount = columnCount;
        columnCount = rowCount;
        rowCount = previousColumnCount;
      } else if (operation === 1) {
        const otherRows = randomRows(rowCount, columnCount);
        expression = `${expression}.add(Matrix.of(${JSON.stringify(otherRows)}))`;
        runtime = runtime.add(Matrix.of(otherRows));
      } else {
        const nextColumnCount = randomInt(1, 3);
        const otherRows = randomRows(columnCount, nextColumnCount);
        expression = `${expression}.multiply(Matrix.of(${JSON.stringify(otherRows)}))`;
        runtime = runtime.multiply(Matrix.of(otherRows));
        columnCount = nextColumnCount;
      }
    }

    lines.push(`export const case${index} = ${expression};`);
    expected.push(
      Array.from({ length: rowCount }, (_rowValue, row) =>
        Array.from({ length: columnCount }, (_columnValue, column) =>
          String(runtime.tryGet(row, column) ?? Number.NaN)
        )
      )
    );
  }

  writeFileSync(generatedPath, `${lines.join("\n")}\n`);
  const generatedSource = readFileSync(generatedPath, "utf-8");
  const generatedSnapshot = await api.createSnapshot({ openFiles: [generatedPath] });

  try {
    const generatedProject = await generatedSnapshot.getDefaultProjectForFile(generatedPath);

    if (generatedProject === undefined) {
      throw new Error("Missing generated project");
    }

    const generatedChecker = generatedProject.checker;
    const actual: (readonly (readonly string[])[])[] = [];

    for (let index = 0; index < 200; index += 1) {
      const type = await generatedProject.checker.getTypeAtPosition(
        generatedPath,
        positionOfExport(generatedSource, `case${index}`)
      );

      if (type === undefined) {
        throw new Error(`Missing type for case${index}`);
      }

      const model = await readModel(type, generatedChecker, signal);

      if (model?.kind !== "matrix" || !("cells" in model) || model.cells === null) {
        actual.push([["invalid"]]);
      } else {
        actual.push(model.cells);
      }
    }

    return { actual, expected };
  } finally {
    await generatedSnapshot.dispose();
    rmSync(generatedPath, { force: true });
  }
};

describe("readModel with the real TypeScript 7.1 API", () => {
  // oxlint-disable-next-line vitest/no-hooks -- The real TypeScript API server is shared by the assertions.
  afterAll(async () => {
    await snapshot.dispose();
    await api.close();
  });

  it("reads stack, queue, heap and graph models", async () => {
    await expect(readModel(await typeFor("stack"), checker, signal)).resolves.toStrictEqual({
      kind: "stack",
      contents: {
        items: ["1", "2", '"three"'],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("queue"), checker, signal)).resolves.toStrictEqual({
      kind: "queue",
      contents: {
        items: ["1", "2", "3"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("heap"), checker, signal)).resolves.toStrictEqual({
      kind: "heap",
      order: "smallest",
      contents: {
        items: ["1", "3", "5"],
        more: 0,
      },
    });
    await expect(
      readModel(await typeFor("descendingHeap"), checker, signal)
    ).resolves.toStrictEqual({
      kind: "heap",
      order: "largest",
      contents: {
        items: ["5", "3", "1"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("graph"), checker, signal)).resolves.toStrictEqual({
      kind: "graph",
      vertices: [
        { name: "home", targets: ["shop"] },
        { name: "shop", targets: ["pay", "home"] },
        { name: "pay", targets: [] },
      ],
      more: 0,
    });
    await expect(readModel(await typeFor("pathGraph"), checker, signal)).resolves.toStrictEqual({
      kind: "graph",
      vertices: [
        { name: "home", targets: ["shop"] },
        { name: "shop", targets: ["pay"] },
        { name: "pay", targets: [] },
      ],
      more: 0,
    });
    await expect(readModel(await typeFor("cycleGraph"), checker, signal)).resolves.toStrictEqual({
      kind: "graph",
      vertices: [
        { name: "home", targets: ["shop"] },
        { name: "shop", targets: ["pay"] },
        { name: "pay", targets: ["home"] },
      ],
      more: 0,
    });
    await expect(
      readModel(await typeFor("oneVertexGraph"), checker, signal)
    ).resolves.toStrictEqual({
      kind: "graph",
      vertices: [{ name: "pay", targets: [] }],
      more: 0,
    });
    await expect(readModel(await typeFor("emptyGraph"), checker, signal)).resolves.toStrictEqual({
      kind: "graph",
      itemType: "unknown",
    });
    await expect(
      readModel(
        await typeAt(positionOfDeclaredExport(fixtureText, "closedEmptyGraph"), "closedEmptyGraph"),
        checker,
        signal
      )
    ).resolves.toStrictEqual({
      kind: "graph",
      vertices: [],
      more: 0,
    });
    await expect(readModel(await typeFor("openGraph"), checker, signal)).resolves.toStrictEqual({
      kind: "graph",
      vertices: [
        { name: "home", targets: ["shop"] },
        { name: "shop", targets: [] },
      ],
      more: 0,
      maybeMore: true,
    });
    await expect(
      readModel(await typeFor("emptyObjectGraph"), checker, signal)
    ).resolves.toStrictEqual({
      kind: "graph",
      itemType: "unknown",
    });
  });

  it("marks unknown graph targets and caps the targets read per vertex", async () => {
    await expect(readModel(await typeFor("dynamicGraph"), checker, signal)).resolves.toStrictEqual({
      kind: "graph",
      vertices: [
        { name: "a", targets: null },
        { name: "b", targets: [] },
      ],
      more: 0,
    });
    await expect(readModel(await typeFor("crowdedGraph"), checker, signal)).resolves.toStrictEqual({
      kind: "graph",
      vertices: [
        { name: "a", targets: ["b", "c", "d", "e", "f", "g", "h", "i"], moreTargets: 1 },
        { name: "b", targets: [] },
        { name: "c", targets: [] },
        { name: "d", targets: [] },
        { name: "e", targets: [] },
        { name: "f", targets: [] },
        { name: "g", targets: [] },
        { name: "h", targets: [] },
      ],
      more: 2,
    });
  });

  it("reads stack limits, wide text and dynamic content", async () => {
    await expect(readModel(await typeFor("bigStack"), checker, signal)).resolves.toStrictEqual({
      kind: "stack",
      contents: {
        items: [3, 4, 5, 6, 7, 8, 9, 10].map(String),
        more: 2,
      },
    });
    await expect(readModel(await typeFor("wideStack"), checker, signal)).resolves.toStrictEqual({
      kind: "stack",
      contents: {
        items: ['"界"', '"😀"'],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("longStack"), checker, signal)).resolves.toStrictEqual({
      kind: "stack",
      contents: {
        items: ['"abcdefghijklmnopqrstuvwxyz"'],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("dynamicStack"), checker, signal)).resolves.toStrictEqual({
      kind: "stack",

      contents: { itemType: "number" },
    });
    await expect(
      readModel(
        await typeAt(
          positionOfDeclaredExport(fixtureText, "mutableArrayStack"),
          "mutableArrayStack"
        ),
        checker,
        signal
      )
    ).resolves.toStrictEqual({
      kind: "stack",

      contents: { itemType: "number" },
    });
    await expect(readModel(await typeFor("dynamicQueue"), checker, signal)).resolves.toStrictEqual({
      kind: "queue",

      contents: { itemType: "string" },
    });
    await expect(readModel(await typeFor("dynamicMatrix"), checker, signal)).resolves.toBeNull();
    await expect(
      readModel(await typeFor("oneSidedMatrix"), checker, signal)
    ).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: null,
      itemType: "number",
    });
    await expect(readModel(await typeFor("dynamicHeap"), checker, signal)).resolves.toBeNull();
    await expect(readModel(await typeFor("emptyHeap"), checker, signal)).resolves.toStrictEqual({
      kind: "heap",
      order: "smallest",
      contents: { items: [], more: 0 },
    });
  });

  it("ignores unions and other types", async () => {
    await expect(readModel(await typeFor("unionStack"), checker, signal)).resolves.toBeNull();
    await expect(readModel(await typeFor("plain"), checker, signal)).resolves.toBeNull();
  });

  it("reads plain, zero and formula matrices", async () => {
    await expect(readModel(await typeFor("matrix"), checker, signal)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["4", "5"],
        ["10", "11"],
      ],
    });
    await expect(readModel(await typeFor("zeros"), checker, signal)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 3,
      cells: [
        ["0", "0", "0"],
        ["0", "0", "0"],
      ],
    });
    await expect(readModel(await typeFor("added"), checker, signal)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["11", "22"],
        ["33", "44"],
      ],
    });
    await expect(readModel(await typeFor("multiplied"), checker, signal)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["19", "22"],
        ["43", "50"],
      ],
    });
    await expect(readModel(await typeFor("transposed"), checker, signal)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 3,
      cols: 2,
      cells: [
        ["1", "4"],
        ["2", "5"],
        ["3", "6"],
      ],
    });
    await expect(readModel(await typeFor("nested"), checker, signal)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["6", "10"],
        ["8", "12"],
      ],
    });
    await expect(readModel(await typeFor("unknownCell"), checker, signal)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["1", "·"],
        ["3", "4"],
      ],
    });
    await expect(
      readModel(await typeFor("unknownFormula"), checker, signal)
    ).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["·", "·"],
        ["3", "4"],
      ],
    });

    const repeated = [
      "1679616",
      "3359232",
      "5038848",
      "6718464",
      "8398080",
      "10077696",
      "11757312",
      "13436928",
    ];

    await expect(readModel(await typeFor("oversized"), checker, signal)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 8,
      cols: 8,
      cells: Array.from({ length: 8 }, () => repeated),
    });
  });

  it("keeps repeated matrix additions linear and stops over budget with size only", async () => {
    const repeatedType = await typeFor("addEleven");
    const budget = new Budget();

    await expect(readModel(repeatedType, checker, signal, budget)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 1,
      cols: 1,
      cells: [["2048"]],
    });
    expect(budget.spent).toBeLessThan(60);

    const small = new Budget(10);

    await expect(readModel(repeatedType, checker, signal, small)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 1,
      cols: 1,
      cells: null,
    });
    expect(small.spent).toBe(10);

    const multiplyBudget = new Budget(10);

    await expect(
      readModel(await typeFor("multiplied"), checker, signal, multiplyBudget)
    ).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: null,
    });
    expect(multiplyBudget.spent).toBe(10);
  });

  it("draws numbers for a calculated matrix", async () => {
    const model = await readModel(await typeFor("multiplied"), checker, signal);

    expect(model).toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["19", "22"],
        ["43", "50"],
      ],
    });
  });

  it("stops reading when the signal has expired", async () => {
    await expect(
      readModel(await typeFor("addEleven"), checker, AbortSignal.abort())
    ).rejects.toThrow("aborted");
  });

  it("reads lists, ordered sets, typed maps, tries, bits and mutable structures", async () => {
    await expect(readModel(await typeFor("list"), checker, signal)).resolves.toStrictEqual({
      kind: "list",
      contents: {
        items: ['"a"', '"b"', '"c"'],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("emptyList"), checker, signal)).resolves.toStrictEqual({
      kind: "list",
      contents: {
        items: [],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("dynamicList"), checker, signal)).resolves.toStrictEqual({
      kind: "list",

      contents: { itemType: "number" },
    });
    await expect(readModel(await typeFor("orderedSet"), checker, signal)).resolves.toStrictEqual({
      kind: "ordered-set",
      order: "smallest",
      contents: {
        items: ["1", "2", "3"],
        more: 0,
      },
    });
    await expect(
      readModel(await typeFor("orderedDescending"), checker, signal)
    ).resolves.toStrictEqual({
      kind: "ordered-set",
      order: "largest",
      contents: {
        items: ["3", "2", "1"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("dynamicSet"), checker, signal)).resolves.toStrictEqual({
      kind: "ordered-set",
      order: "smallest",

      contents: { itemType: "number" },
    });
    await expect(readModel(await typeFor("typedMap"), checker, signal)).resolves.toStrictEqual({
      kind: "typed-map",
      entries: [
        { name: "name", value: '"Ada"' },
        { name: "age", value: "36" },
      ],
      more: 0,
    });
    await expect(readModel(await typeFor("recordMap"), checker, signal)).resolves.toStrictEqual({
      kind: "typed-map",
      keyType: "string",
      itemType: "number",
    });
    await expect(
      readModel(
        await typeAt(positionOfDeclaredExport(fixtureText, "closedEmptyMap"), "closedEmptyMap"),
        checker,
        signal
      )
    ).resolves.toStrictEqual({
      kind: "typed-map",
      entries: [],
      more: 0,
    });
    await expect(readModel(await typeFor("openMap"), checker, signal)).resolves.toStrictEqual({
      kind: "typed-map",
      entries: [{ name: "name", value: "string" }],
      more: 0,
      maybeMore: true,
    });

    for (const name of ["objectMap", "emptyObjectMap", "emptyLiteralMap"]) {
      await expect(readModel(await typeFor(name), checker, signal)).resolves.toStrictEqual({
        kind: "typed-map",
        keyType: "unknown",
        itemType: "unknown",
      });
    }

    await expect(readModel(await typeFor("otherStack"), checker, signal)).resolves.toBeNull();
    await expect(readModel(await typeFor("trie"), checker, signal)).resolves.toStrictEqual({
      kind: "trie",
      words: ["car", "cart", "cat", "dog"],
      more: 0,
    });
    await expect(readModel(await typeFor("triePossible"), checker, signal)).resolves.toStrictEqual({
      kind: "trie",
      words: ["dog"],
      more: 0,
      mayAlsoHold: '"car", "cart"',
    });
    await expect(readModel(await typeFor("trieMixed"), checker, signal)).resolves.toStrictEqual({
      kind: "trie",
      words: ["car"],
      more: 0,
      mayAlsoHold: "string",
    });
    await expect(readModel(await typeFor("trieEmpty"), checker, signal)).resolves.toStrictEqual({
      kind: "trie",
      words: [""],
      more: 0,
    });
    await expect(
      readModel(await typeFor("trieEmptyWithWord"), checker, signal)
    ).resolves.toStrictEqual({
      kind: "trie",
      words: ["", "car"],
      more: 0,
    });
    await expect(readModel(await typeFor("specialMap"), checker, signal)).resolves.toStrictEqual({
      kind: "typed-map",
      entries: [
        { name: "", value: "1" },
        { name: " ", value: "2" },
        { name: "a\nb", value: "3" },
      ],
      more: 0,
    });
    await expect(readModel(await typeFor("specialGraph"), checker, signal)).resolves.toStrictEqual({
      kind: "graph",
      vertices: [
        { name: "", targets: ["x"] },
        { name: " ", targets: ["x"] },
        { name: "a\nb", targets: [] },
        { name: "x", targets: [] },
      ],
      more: 0,
    });
    await expect(readModel(await typeFor("longTrie"), checker, signal)).resolves.toStrictEqual({
      kind: "trie",
      words: ["customer-000000001", "customer-000000002"],
      more: 0,
    });
    await expect(readModel(await typeFor("trieMany"), checker, signal)).resolves.toStrictEqual({
      kind: "trie",
      words: ["a", "b", "c", "d", "e", "f", "g", "h"],
      more: 4,
    });
    await expect(readModel(await typeFor("bits"), checker, signal)).resolves.toStrictEqual({
      kind: "bits",
      on: [0, 3, 31],
      offCount: 29,
      unknown: [],
    });
    await expect(readModel(await typeFor("bitsEmpty"), checker, signal)).resolves.toStrictEqual({
      kind: "bits",
      on: [],
      offCount: 32,
      unknown: [],
    });
    await expect(readModel(await typeFor("bitsUnknown"), checker, signal)).resolves.toStrictEqual({
      kind: "bits",
      on: [],
      offCount: 0,
      unknown: Array.from({ length: 32 }, (_, index) => index),
    });
    await expect(readModel(await typeFor("mutableStack"), checker, signal)).resolves.toStrictEqual({
      kind: "stack",
      label: "MutableStack",

      contents: { itemType: "number" },
    });
    await expect(readModel(await typeFor("mutableQueue"), checker, signal)).resolves.toStrictEqual({
      kind: "queue",
      label: "MutableQueue",

      contents: { itemType: "number" },
    });
    await expect(readModel(await typeFor("mutableHeap"), checker, signal)).resolves.toBeNull();
  });

  it("reads bigint literals with order and direction", async () => {
    await expect(readModel(await typeFor("bigintStack"), checker, signal)).resolves.toStrictEqual({
      kind: "stack",
      contents: {
        items: ["1n", "2n", "3n"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("bigintQueue"), checker, signal)).resolves.toStrictEqual({
      kind: "queue",
      contents: {
        items: ["1n", "2n", "3n"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("bigintList"), checker, signal)).resolves.toStrictEqual({
      kind: "list",
      contents: {
        items: ["1n", "2n", "3n"],
        more: 0,
      },
    });
    await expect(
      readModel(await typeFor("bigintOrderedSet"), checker, signal)
    ).resolves.toStrictEqual({
      kind: "ordered-set",
      order: "smallest",
      contents: {
        items: ["1n", "2n", "3n"],
        more: 0,
      },
    });
    await expect(
      readModel(await typeFor("bigintDescendingSet"), checker, signal)
    ).resolves.toStrictEqual({
      kind: "ordered-set",
      order: "largest",
      contents: {
        items: ["3n", "2n", "1n"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("bigintHeap"), checker, signal)).resolves.toStrictEqual({
      kind: "heap",
      order: "smallest",
      contents: {
        items: ["1n", "2n", "3n"],
        more: 0,
      },
    });
    await expect(
      readModel(await typeFor("bigintDescendingHeap"), checker, signal)
    ).resolves.toStrictEqual({
      kind: "heap",
      order: "largest",
      contents: {
        items: ["3n", "2n", "1n"],
        more: 0,
      },
    });
    await expect(
      readModel(await typeFor("bigintTypedMap"), checker, signal)
    ).resolves.toStrictEqual({
      kind: "typed-map",
      entries: [
        { name: "count", value: "1n" },
        { name: "age", value: "3n" },
      ],
      more: 0,
    });
  });

  it("prints nested collections as values and stops at the depth limit", async () => {
    await expect(readModel(await typeFor("stackOfLists"), checker, signal)).resolves.toStrictEqual({
      kind: "stack",
      contents: {
        items: ["List(1, 2, 3)", 'List("a")'],
        more: 0,
      },
    });
    await expect(
      readModel(await typeFor("nestedCollections"), checker, signal)
    ).resolves.toStrictEqual({
      kind: "stack",
      contents: {
        items: ["List(1, 2, 3)", "Matrix 2 × 3", 'TypedMap { name: "Ada" }'],
        more: 0,
      },
    });

    const deep = await readModel(await typeFor("deepCollections"), checker, signal);

    expect(deep).toStrictEqual({
      kind: "stack",
      contents: {
        items: ["List(List(List(List<readonly [1]>)))"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("nestedMore"), checker, signal)).resolves.toStrictEqual({
      kind: "stack",
      contents: {
        items: [
          "List(1, 2, 3, 4, 5, 6, 7, 8, … 1 more)",
          "List(1, 2, 3, 4, 5, 6, 7, 8, … 2 more)",
          "TypedMap { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, … 2 more }",
          'Trie("a", "b", "c", "d", "e", "f", "g", "h", … 2 more)',
        ],
        more: 0,
      },
    });
  });

  it("matches 200 random matrix formulas with the real library", async () => {
    const { actual, expected } = await buildRandomMatrixComparison();

    expect(actual).toStrictEqual(expected);
  });
});
