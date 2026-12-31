// oxlint-disable import/no-nodejs-modules, node/no-sync -- This test runs the installed TypeScript compiler on a fixture.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

interface FixtureCase {
  readonly source: string;
  readonly message: string;
  readonly bare: boolean;
  readonly singleLine: boolean;
}

interface WrapperCase {
  readonly source: string;
  readonly error: boolean;
}

const fixturePath = "tests/fixtures/messages.ts";
const fixtureConfig = "tests/fixtures/tsconfig.json";
const typescript = "node_modules/.bin/tsc";

const cases: readonly FixtureCase[] = [
  {
    source: "left.multiply(right);",
    message: "Cannot multiply: left columns (3) must equal right rows (2)",
    bare: true,
    singleLine: true,
  },
  {
    source: "left.multiply(Matrix.of([[1], [2]]));",
    message: "Cannot multiply: left columns (3) must equal right rows (2)",
    bare: true,
    singleLine: true,
  },
  {
    source: "]).multiply(Matrix.zeros(3, 2));",
    message: "Cannot multiply: left columns (4) must equal right rows (3)",
    bare: true,
    singleLine: true,
  },
  {
    source: "Matrix.zeros(2, 3).add(Matrix.zeros(3, 3));",
    message: "Cannot add: left rows (2) must equal right rows (3)",
    bare: true,
    singleLine: true,
  },
  {
    source: "Matrix.zeros(2, 3).add(Matrix.zeros(2, 2));",
    message: "Cannot add: left columns (3) must equal right columns (2)",
    bare: true,
    singleLine: true,
  },
  {
    source: "Matrix.of([[1, 2], [3]]);",
    message: "All matrix rows must have equal length",
    bare: true,
    singleLine: false,
  },
  {
    source: "Matrix.zeros(2, 2).get(2, 0);",
    message: "Matrix index may be outside its axis. Check hasRow/hasCol or use tryGet().",
    bare: true,
    singleLine: true,
  },
  {
    source: "Matrix.zeros(-1, 2);",
    message: "Matrix dimensions must be nonnegative safe integers",
    bare: true,
    singleLine: true,
  },
  {
    source: "FenwickTree.zeros(3).get(3);",
    message: "FenwickTree index must be a nonnegative safe integer below size.",
    bare: true,
    singleLine: false,
  },
  {
    source: "FenwickTree.zeros(3).sum(2, 1);",
    message: "FenwickTree range start must not exceed its end.",
    bare: true,
    singleLine: false,
  },
  {
    source: "FenwickTree.zeros(3).sum(4);",
    message: "FenwickTree boundary must be a nonnegative safe integer at most size.",
    bare: true,
    singleLine: false,
  },
  {
    source: "FenwickTree.zeros(-1);",
    message: "FenwickTree size must be a nonnegative safe integer literal.",
    bare: true,
    singleLine: false,
  },
  {
    source: "FenwickTree.zeros(3).get(unionIndex);",
    message: "FenwickTree index must be a nonnegative safe integer below size.",
    bare: true,
    singleLine: false,
  },
  {
    source: "FenwickTree.zeros(3).sum(unionFraction);",
    message: "FenwickTree boundary must be a nonnegative safe integer at most size.",
    bare: true,
    singleLine: false,
  },
  {
    source: "BitSet.empty(unionHuge);",
    message: "BitSet size must be a nonnegative safe integer literal.",
    bare: true,
    singleLine: false,
  },
  {
    source: "Bits.from(unionIndex);",
    message: "Bits.from requires a whole number from 0 to 4294967295",
    bare: true,
    singleLine: false,
  },
  {
    source: "Stack.empty().peek();",
    message: "This stack may be empty. Check isNonEmpty() or use tryPeek().",
    bare: true,
    singleLine: false,
  },
  {
    source: "Queue.empty().peek();",
    message: "This queue may be empty. Check isNonEmpty() or use tryPeek().",
    bare: true,
    singleLine: false,
  },
  {
    source: "List.empty().pop();",
    message: "This list may be empty. Check isNonEmpty() or use tryPop().",
    bare: true,
    singleLine: false,
  },
  {
    source: "Heap.empty(compareNumbers).peek();",
    message: "This heap may be empty. Check isNonEmpty() or use tryPeek().",
    bare: true,
    singleLine: false,
  },
  {
    source: "List.of(1, 2).with(2, 3);",
    message: "List.with index must be a nonnegative integer inside the list size.",
    bare: true,
    singleLine: false,
  },
  {
    source: 'OrderedSet.of(1, 2).union(OrderedSet.of("a"));',
    message: "Cannot combine ordered sets with different element types",
    bare: false,
    singleLine: false,
  },
  {
    source: "OrderedSet.of(1, 2).union(OrderedSet.of(1n, 2n));",
    message: "Cannot combine ordered sets with different element types",
    bare: false,
    singleLine: false,
  },
  {
    source: "OrderedSet.of(1, 2).intersection(OrderedSet.of(1n, 2n));",
    message: "Cannot combine ordered sets with different element types",
    bare: false,
    singleLine: false,
  },
  {
    source: "OrderedSet.of(1).union(OrderedSet.empty(reverseOrder(compareNumbers)));",
    message: "Cannot combine different orders: ascending and descending",
    bare: false,
    singleLine: false,
  },
  {
    source: "createPool({ threads: -1 });",
    message: "Pool threads must be a nonnegative integer",
    bare: true,
    singleLine: false,
  },
  {
    source: 'shortestPath(pathGraph, "home", "sho");',
    message:
      'parameter of type \'VertexArgument<Graph<{ readonly home: readonly ["shop"]; readonly shop: readonly []; }, "home" | "shop">, "sho">\'',
    bare: true,
    singleLine: true,
  },
];

const wrapperCases: readonly WrapperCase[] = [
  { source: "export const mul = <M extends Matrix>(m: M) => m.multiply(m);", error: true },
  {
    source:
      "export const mul2 = <A extends Matrix, B extends Matrix>(a: A, b: B) => a.multiply(b);",
    error: true,
  },
  {
    source: "export const add2 = <A extends Matrix, B extends Matrix>(a: A, b: B) => a.add(b);",
    error: true,
  },
  {
    source:
      "export const mulR = <R extends number, C extends number>(a: Matrix<R, C>) => a.multiply(a);",
    error: true,
  },
  {
    source: "export const get = <R extends number>(a: Matrix<2, 2>, r: R) => a.get(r, 0);",
    error: true,
  },
  {
    source: "export const peek = <S extends Stack<readonly unknown[]>>(s: S) => s.peek();",
    error: true,
  },
  {
    source: "export const peekI = <I extends readonly unknown[]>(s: Stack<I>) => s.peek();",
    error: true,
  },
  {
    source: "export const pop = <S extends Stack<readonly unknown[]>>(s: S) => s.pop();",
    error: true,
  },
  {
    source: "export const qpeek = <I extends readonly unknown[]>(s: Queue<I>) => s.peek();",
    error: true,
  },
  {
    source: "export const lpop = <I extends readonly unknown[]>(s: List<I>) => s.pop();",
    error: true,
  },
  {
    source:
      "export const lwith = <N extends number>(s: List<readonly [1, 2]>, n: N) => s.with(n, 3);",
    error: true,
  },
  {
    source: "export const hpeek = <B extends boolean>(h: Heap<number, B>) => h.peek();",
    error: true,
  },
  { source: "export const zeros = <N extends number>(n: N) => Matrix.zeros(n, n);", error: true },
  { source: "export const bit = <N extends number>(n: N) => BitSet.empty(4).add(n);", error: true },
  { source: "export const bits = <N extends number>(n: N) => Bits.from(n);", error: true },
  {
    source: "export const fen = <N extends number>(n: N) => FenwickTree.zeros(4).get(n);",
    error: true,
  },
  {
    source: "export const fens = <N extends number>(n: N) => FenwickTree.zeros(4).sum(n, 1);",
    error: true,
  },
  {
    source: "export const uni = <A, B>(a: OrderedSet<A>, b: OrderedSet<B>) => a.union(b);",
    error: true,
  },
  { source: "a.union(b);", error: true },
  { source: "KdTree.from(e);", error: true },
  {
    source: "export const mof = <E extends readonly (readonly number[])[]>(e: E) => Matrix.of(e);",
    error: false,
  },
  {
    source:
      "export const mfrom = <E extends readonly (readonly number[])[]>(e: E) => Matrix.from(e);",
    error: false,
  },
  { source: "p.multiply(a, b);", error: true },
  {
    source: "export const poolThreads = <C extends number>(c: C) => createPool({ threads: c });",
    error: false,
  },
];

const diagnosticsByLine = (output: string): Map<number, string> => {
  const diagnostics = new Map<number, string>();
  let line = 0;

  for (const text of output.split("\n")) {
    const match = /^.*\((?<line>\d+),\d+\): error TS\d+: (?<message>.*)$/u.exec(text);

    if (match !== null) {
      line = Number(match.groups?.["line"] ?? 0);
      diagnostics.set(line, match.groups?.["message"] ?? "");
    } else if (line !== 0 && text.startsWith(" ")) {
      diagnostics.set(line, `${diagnostics.get(line) ?? ""}\n${text}`);
    }
  }

  return diagnostics;
};

const checkDiagnostics = (output: string, fixtureLines: readonly string[]): string[] => {
  const diagnostics = diagnosticsByLine(output);
  const failures: string[] = [];

  for (const expected of cases) {
    const index = fixtureLines.findIndex((text) => text.trim() === expected.source);
    const diagnostic = diagnostics.get(index + 1);

    if (index === -1) {
      failures.push(`missing source line: ${expected.source}`);
      continue;
    }

    if (diagnostic === undefined) {
      failures.push(`missing diagnostic: ${expected.source}`);
      continue;
    }

    if (!diagnostic.includes(expected.message)) {
      failures.push(`missing message for ${expected.source}: ${diagnostic}`);
    }

    if (expected.bare && diagnostic.includes("[rejected]")) {
      failures.push(`unexpected brand for ${expected.source}: ${diagnostic}`);
    }

    if (expected.singleLine && diagnostic.includes("\n")) {
      failures.push(`unexpected continuation for ${expected.source}: ${diagnostic}`);
    }
  }

  return failures;
};

const checkWrappers = (output: string, fixtureLines: readonly string[]): string[] => {
  const diagnostics = diagnosticsByLine(output);
  const failures: string[] = [];

  for (const expected of wrapperCases) {
    const index = fixtureLines.findIndex((text) => text.trim() === expected.source);
    const diagnostic = diagnostics.get(index + 1);

    if (index === -1) {
      failures.push(`missing wrapper line: ${expected.source}`);
    } else if (expected.error && diagnostic === undefined) {
      failures.push(`expected error for: ${expected.source}`);
    } else if (!expected.error && diagnostic !== undefined) {
      failures.push(`unexpected error for: ${expected.source}: ${diagnostic}`);
    }
  }

  return failures;
};

describe("compile-time messages", () => {
  it("reports each rejected call directly", () => {
    const result = spawnSync(
      typescript,
      ["-p", fixtureConfig, "--pretty", "false", "--noErrorTruncation"],
      { cwd: process.cwd(), encoding: "utf-8" }
    );

    const output = `${result.stdout}${result.stderr}`;
    const fixtureLines = readFileSync(fixturePath, "utf-8").split("\n");

    expect(result.status).not.toBe(0);
    expect(checkDiagnostics(output, fixtureLines)).toStrictEqual([]);
    expect(checkWrappers(output, fixtureLines)).toStrictEqual([]);
  });
});
