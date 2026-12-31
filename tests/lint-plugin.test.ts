// oxlint-disable import/no-nodejs-modules, node/no-sync -- The test compares the table with the package exports.
import { readFileSync } from "node:fs";

import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, expect, it } from "vite-plus/test";

import { noIgnoredResult, persistentMethods } from "../src/lint/ignored-result";

// oxlint-disable-next-line typescript/strict-void-return -- The tester ignores the result.
RuleTester.describe = describe;

RuleTester.it = it;

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });

const start =
  'import { Bits, Dictionary, List, Matrix, MutableOrderedSet, MutableQueue, MutableSequence, MutableStack, Queue, Rope, Stack, Stack as S, TypedMap } from "typeglass"; const stack = Stack.of(1);';

const invalid = [
  "stack.push(2);",
  "stack.pop();",
  "Stack.of(1).push(2);",
  "S.empty().push(1);",
  "const next = stack.push(2); next.reverse();",
  "stack.push(2).push(3);",
  "() => { stack.push(2); };",
  "List.of(1).push(2);",
  "const list = List.of(1); list.push(2);",
  "const bits = Bits.of(0); bits.with(1);",
  "const dictionary = Dictionary.empty<string, number>(); dictionary.set('a', 1);",
  "const rope = Rope.empty(); rope.insert(0, 'a');",
  "const matrix = Matrix.zeros(2, 2); matrix.multiply(matrix);",
  "const typedMap = TypedMap.of({ a: 1 }); typedMap.set('a', 2);",
  "const queue = Queue.of(1); queue.enqueue(2);",
];

const valid = [
  "const next = stack.push(2);",
  "stack.push(2).peek();",
  "void stack.push(2);",
  "() => stack.push(2);",
  "[1].push(2); new Set([1]).add(2); new MutableStack<number>().push(1);",
  "const other = [1]; other.push(2);",
  "(stack: number[]) => { stack.push(2); };",
  "const [, rest] = stack.pop(); rest.push(1);",
  "const mutableSequence = new MutableSequence<number>(); mutableSequence.push(1);",
  "const mutableQueue = MutableQueue.from([1]); mutableQueue.enqueue(2);",
  "const mutableSet = new MutableOrderedSet<number>(() => 0); mutableSet.add(1);",
  "const mutableStack = MutableStack.of(1); mutableStack.pop();",
];

const exportedName = (match: RegExpMatchArray): string => match.groups?.["name"] ?? "";

describe("persistent methods", () => {
  it("covers every persistent class exported by the package", () => {
    const source = readFileSync(new URL("../src/index.ts", import.meta.url), "utf-8");

    const exported = [
      ...source.matchAll(/export\s*\{\s*(?<name>[A-Za-z0-9_]+)\s*\}\s*from\s*"\.\/persistent\//gu),
    ].map(exportedName);

    expect(Object.keys(persistentMethods).toSorted()).toStrictEqual(exported.toSorted());
  });
});

// oxlint-disable-next-line vitest/require-hook -- The tester defines the tests itself.
tester.run("no-ignored-result", noIgnoredResult, {
  invalid: invalid.map((code) => ({ code: `${start} ${code}`, errors: 1 })),
  valid: [
    ...valid.map((code) => `${start} ${code}`),
    'import { Stack } from "other"; Stack.of(1).push(2);',
  ],
});
