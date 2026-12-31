import { readFileSync, rmSync, writeFileSync } from "node:fs";
import Path from "node:path";

import type { Type } from "tsrs/async";
import { afterAll, describe, expect, it } from "vite-plus/test";

import { Matrix } from "../../src/index";
import type { Matrix as MatrixType } from "../../src/index";
import { readModel } from "../src/read";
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

  const lines: string[] = ['import { Matrix } from "../../../src/index";'];
  const expected: string[][][] = [];
  const generatedPath = Path.join(Path.dirname(fixturePath), "generated-matrix.ts");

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

      const model = await readModel(type, generatedChecker);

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
    await expect(readModel(await typeFor("stack"), checker)).resolves.toStrictEqual({
      kind: "stack",
      contents: {
        items: ["1", "2", '"three"'],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("queue"), checker)).resolves.toStrictEqual({
      kind: "queue",
      contents: {
        items: ["1", "2", "3"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("heap"), checker)).resolves.toStrictEqual({
      kind: "heap",
      order: "smallest",
      contents: {
        items: ["1", "3", "5"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("descendingHeap"), checker)).resolves.toStrictEqual({
      kind: "heap",
      order: "largest",
      contents: {
        items: ["5", "3", "1"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("graph"), checker)).resolves.toStrictEqual({
      kind: "graph",
      vertices: [
        { name: "home", targets: ["shop"] },
        { name: "shop", targets: ["pay", "home"] },
        { name: "pay", targets: [] },
      ],
      more: 0,
    });
    await expect(readModel(await typeFor("pathGraph"), checker)).resolves.toStrictEqual({
      kind: "graph",
      vertices: [
        { name: "home", targets: ["shop"] },
        { name: "shop", targets: ["pay"] },
        { name: "pay", targets: [] },
      ],
      more: 0,
    });
    await expect(readModel(await typeFor("cycleGraph"), checker)).resolves.toStrictEqual({
      kind: "graph",
      vertices: [
        { name: "home", targets: ["shop"] },
        { name: "shop", targets: ["pay"] },
        { name: "pay", targets: ["home"] },
      ],
      more: 0,
    });
    await expect(readModel(await typeFor("oneVertexGraph"), checker)).resolves.toStrictEqual({
      kind: "graph",
      vertices: [{ name: "pay", targets: [] }],
      more: 0,
    });
  });

  it("reads stack limits, wide text and dynamic content", async () => {
    await expect(readModel(await typeFor("bigStack"), checker)).resolves.toStrictEqual({
      kind: "stack",
      contents: {
        items: [3, 4, 5, 6, 7, 8, 9, 10].map(String),
        more: 2,
      },
    });
    await expect(readModel(await typeFor("wideStack"), checker)).resolves.toStrictEqual({
      kind: "stack",
      contents: {
        items: ['"界"', '"😀"'],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("longStack"), checker)).resolves.toStrictEqual({
      kind: "stack",
      contents: {
        items: ['"abcdefghijklmnopqrstuvwxyz"'],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("dynamicStack"), checker)).resolves.toStrictEqual({
      kind: "stack",

      contents: { itemType: "number" },
    });
    await expect(
      readModel(
        await typeAt(
          positionOfDeclaredExport(fixtureText, "mutableArrayStack"),
          "mutableArrayStack"
        ),
        checker
      )
    ).resolves.toStrictEqual({
      kind: "stack",

      contents: { itemType: "number" },
    });
    await expect(readModel(await typeFor("dynamicQueue"), checker)).resolves.toStrictEqual({
      kind: "queue",

      contents: { itemType: "string" },
    });
    await expect(readModel(await typeFor("dynamicMatrix"), checker)).resolves.toBeNull();
    await expect(readModel(await typeFor("oneSidedMatrix"), checker)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: null,
      itemType: "number",
    });
    await expect(readModel(await typeFor("dynamicHeap"), checker)).resolves.toBeNull();
  });

  it("ignores unions and other types", async () => {
    await expect(readModel(await typeFor("unionStack"), checker)).resolves.toBeNull();
    await expect(readModel(await typeFor("plain"), checker)).resolves.toBeNull();
  });

  it("reads plain, zero and formula matrices", async () => {
    await expect(readModel(await typeFor("matrix"), checker)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["4", "5"],
        ["10", "11"],
      ],
    });
    await expect(readModel(await typeFor("zeros"), checker)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 3,
      cells: [
        ["0", "0", "0"],
        ["0", "0", "0"],
      ],
    });
    await expect(readModel(await typeFor("added"), checker)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["11", "22"],
        ["33", "44"],
      ],
    });
    await expect(readModel(await typeFor("multiplied"), checker)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["19", "22"],
        ["43", "50"],
      ],
    });
    await expect(readModel(await typeFor("transposed"), checker)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 3,
      cols: 2,
      cells: [
        ["1", "4"],
        ["2", "5"],
        ["3", "6"],
      ],
    });
    await expect(readModel(await typeFor("nested"), checker)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["6", "10"],
        ["8", "12"],
      ],
    });
    await expect(readModel(await typeFor("unknownCell"), checker)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["1", "·"],
        ["3", "4"],
      ],
    });
    await expect(readModel(await typeFor("unknownFormula"), checker)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["·", "·"],
        ["3", "4"],
      ],
    });
    await expect(readModel(await typeFor("oversized"), checker)).resolves.toStrictEqual({
      kind: "matrix",
      rows: 8,
      cols: 8,
      cells: null,
    });
  });

  it("reads lists, ordered sets, typed maps, tries, bits and mutable structures", async () => {
    await expect(readModel(await typeFor("list"), checker)).resolves.toStrictEqual({
      kind: "list",
      contents: {
        items: ['"a"', '"b"', '"c"'],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("emptyList"), checker)).resolves.toStrictEqual({
      kind: "list",
      contents: {
        items: [],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("dynamicList"), checker)).resolves.toStrictEqual({
      kind: "list",

      contents: { itemType: "number" },
    });
    await expect(readModel(await typeFor("orderedSet"), checker)).resolves.toStrictEqual({
      kind: "ordered-set",
      order: "smallest",
      contents: {
        items: ["1", "2", "3"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("orderedDescending"), checker)).resolves.toStrictEqual({
      kind: "ordered-set",
      order: "largest",
      contents: {
        items: ["3", "2", "1"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("dynamicSet"), checker)).resolves.toStrictEqual({
      kind: "ordered-set",
      order: "smallest",

      contents: { itemType: "number" },
    });
    await expect(readModel(await typeFor("typedMap"), checker)).resolves.toStrictEqual({
      kind: "typed-map",
      entries: [
        { name: "name", value: '"Ada"' },
        { name: "age", value: "36" },
      ],
      more: 0,
    });
    await expect(readModel(await typeFor("trie"), checker)).resolves.toStrictEqual({
      kind: "trie",
      words: ["car", "cart", "cat", "dog"],
      more: 0,
    });
    await expect(readModel(await typeFor("triePossible"), checker)).resolves.toStrictEqual({
      kind: "trie",
      words: ["dog"],
      more: 0,
      mayAlsoHold: '"car", "cart"',
    });
    await expect(readModel(await typeFor("trieMixed"), checker)).resolves.toStrictEqual({
      kind: "trie",
      words: ["car"],
      more: 0,
      mayAlsoHold: "string",
    });
    await expect(readModel(await typeFor("bits"), checker)).resolves.toStrictEqual({
      kind: "bits",
      on: [0, 3, 31],
      offCount: 29,
      unknown: [],
    });
    await expect(readModel(await typeFor("bitsEmpty"), checker)).resolves.toStrictEqual({
      kind: "bits",
      on: [],
      offCount: 32,
      unknown: [],
    });
    await expect(readModel(await typeFor("bitsUnknown"), checker)).resolves.toStrictEqual({
      kind: "bits",
      on: [],
      offCount: 0,
      unknown: Array.from({ length: 32 }, (_, index) => index),
    });
    await expect(readModel(await typeFor("mutableStack"), checker)).resolves.toStrictEqual({
      kind: "stack",
      label: "MutableStack",

      contents: { itemType: "number" },
    });
    await expect(readModel(await typeFor("mutableQueue"), checker)).resolves.toStrictEqual({
      kind: "queue",
      label: "MutableQueue",

      contents: { itemType: "number" },
    });
    await expect(readModel(await typeFor("mutableHeap"), checker)).resolves.toBeNull();
  });

  it("reads bigint literals with order and direction", async () => {
    await expect(readModel(await typeFor("bigintStack"), checker)).resolves.toStrictEqual({
      kind: "stack",
      contents: {
        items: ["1n", "2n", "3n"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("bigintQueue"), checker)).resolves.toStrictEqual({
      kind: "queue",
      contents: {
        items: ["1n", "2n", "3n"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("bigintList"), checker)).resolves.toStrictEqual({
      kind: "list",
      contents: {
        items: ["1n", "2n", "3n"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("bigintOrderedSet"), checker)).resolves.toStrictEqual({
      kind: "ordered-set",
      order: "smallest",
      contents: {
        items: ["1n", "2n", "3n"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("bigintDescendingSet"), checker)).resolves.toStrictEqual({
      kind: "ordered-set",
      order: "largest",
      contents: {
        items: ["3n", "2n", "1n"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("bigintHeap"), checker)).resolves.toStrictEqual({
      kind: "heap",
      order: "smallest",
      contents: {
        items: ["1n", "2n", "3n"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("bigintDescendingHeap"), checker)).resolves.toStrictEqual({
      kind: "heap",
      order: "largest",
      contents: {
        items: ["3n", "2n", "1n"],
        more: 0,
      },
    });
    await expect(readModel(await typeFor("bigintTypedMap"), checker)).resolves.toStrictEqual({
      kind: "typed-map",
      entries: [
        { name: "count", value: "1n" },
        { name: "age", value: "3n" },
      ],
      more: 0,
    });
  });

  it("matches 200 random matrix formulas with the real library", async () => {
    const { actual, expected } = await buildRandomMatrixComparison();

    expect(actual).toStrictEqual(expected);
  });
});
