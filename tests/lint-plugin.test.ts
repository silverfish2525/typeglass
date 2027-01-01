// oxlint-disable import/no-nodejs-modules, node/no-sync -- The test compares the table with the package exports.
import { readFileSync, readdirSync } from "node:fs";

import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, expect, it } from "vite-plus/test";

import { noIgnoredResult, persistentMethods } from "../src/lint/ignored-result";

// oxlint-disable-next-line typescript/strict-void-return -- The tester ignores the result.
RuleTester.describe = describe;

RuleTester.it = it;

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });

const start = `import { Bits } from "typeglass/bits";
import { Dictionary } from "typeglass/dictionary";
import { List } from "typeglass/list";
import { Matrix } from "typeglass/matrix";
import { MutableOrderedSet } from "typeglass/mutable-ordered-set";
import { MutableQueue } from "typeglass/mutable-queue";
import { MutableSequence } from "typeglass/mutable-sequence";
import { MutableStack } from "typeglass/mutable-stack";
import { Queue } from "typeglass/queue";
import { Rope } from "typeglass/rope";
import { Stack, Stack as S } from "typeglass/stack";
import { TypedMap } from "typeglass/typed-map";
import * as T from "typeglass/stack";
const stack = Stack.of(1);`;

const findingProgram = `import { Stack as S } from "typeglass/stack";
const stack = S.of(1);
const push = "peek";
stack[push]();
stack["push"](2);
const alias = stack;
alias.push(3);
stack.push(4);`;

const docPrograms = (): string[] => {
  const directory = new URL("../docs/", import.meta.url);
  const programs: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) {
      continue;
    }

    const source = readFileSync(new URL(entry.name, directory), "utf-8");

    for (const match of source.matchAll(/^```ts\n(?<code>.*?)^```$/gmsu)) {
      programs.push(match.groups?.["code"] ?? "");
    }
  }

  return programs;
};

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
  "const alias = stack; alias.push(2);",
  "const alias = Stack.of(1); const second = alias; second.push(2);",
  'const list = List.of(1); list["push"](2);',
  "const list = List.of(1); list[`push`](2);",
  "T.Stack.of(1).push(2);",
  'T["Stack"].of(1).push(2);',
  'const namespaced = T.Stack.of(1); namespaced["push"](2);',
  "const renamed = S.of(1); renamed.push(2);",
  "const checked = S.of(1) satisfies typeof stack; checked.push(2);",
  "const asserted = S.of(1) as typeof stack; asserted.push(2);",
  "const asserted = <typeof stack>S.of(1); asserted.push(2);",
  "const definite = S.of(1)!; definite.push(2);",
  "const wrapped = (S.of(1)); wrapped.push(2);",
  "const current = S.of(1); (current satisfies typeof stack).push(2);",
  "const current = S.of(1); (current as typeof stack).push(2);",
  "const current = S.of(1); (<typeof stack>current).push(2);",
  "const current = S.of(1); (current!).push(2);",
  "const current = S.of(1); ((current)).push(2);",
  "(S satisfies typeof S).empty().push(1);",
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
  'const push = "peek"; stack[push]();',
  'const method = "push"; stack[method]();',
  // oxlint-disable-next-line no-template-curly-in-string -- This string is source code with a computed template-literal key.
  "stack[`${'push'}`](2);",
  "{ const stack = [1]; stack.push(2); }",
  "{ const T = { Stack: { of: () => [1] } }; const x = T.Stack.of(1); x.push(2); }",
  "{ const S = { of: () => [1] }; const x = S.of(1); x.push(2); }",
  "let mutable = Stack.of(1); mutable.push(2);",
  "var variable = Stack.of(1); variable.push(2);",
  "let reassigned = Stack.of(1); reassigned = Stack.of(2); reassigned.push(2);",
  "const [destructured] = [Stack.of(1)]; destructured.push(2);",
  "const a = a.push(1); a.push(2);",
  "const first = second; const second = first; first.push(2);",
  "const instance = Stack.of(1); instance.of(2).push(3);",
  "Stack.push();",
  "T.Stack.push();",
  "const mutable = MutableStack.of(1); (mutable satisfies object).push(2);",
  "const mutable = MutableStack.of(1) satisfies object; mutable.push(2);",
  "async () => { const awaited = await S.of(1); awaited.push(2); };",
  "async () => { const current = S.of(1); (await current).push(2); };",
];

const publishedPersistentClasses = (): string[] => {
  const directory = new URL("../src/persistent/", import.meta.url);
  const exported: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".ts")) {
      continue;
    }

    const source = readFileSync(new URL(entry.name, directory), "utf-8");

    for (const match of source.matchAll(/export class (?<name>[A-Z]\w*)/gu)) {
      exported.push(match.groups?.["name"] ?? "");
    }
  }

  return exported;
};

describe("persistent methods", () => {
  it("covers every persistent class exported by the package", () => {
    expect(Object.keys(persistentMethods).toSorted()).toStrictEqual(
      publishedPersistentClasses().toSorted()
    );
  });
});

// oxlint-disable-next-line vitest/require-hook -- The tester defines the tests itself.
tester.run("no-ignored-result", noIgnoredResult, {
  invalid: [
    ...invalid.map((code) => ({ code: `${start} ${code}`, errors: 1 })),
    {
      code: findingProgram,
      errors: [
        { message: /Use the result of push\(\)/u, line: 5 },
        { message: /Use the result of push\(\)/u, line: 7 },
        { message: /Use the result of push\(\)/u, line: 8 },
      ],
    },
    {
      code: 'import { Stack } from "typeglass/stack"; const stack = Stack.of(1); stack.push(2);',
      errors: 1,
    },
    {
      code: 'import { Stack } from "typeglass/stack"; const sub = Stack.of(1); sub.push(2);',
      errors: 1,
    },
  ],
  valid: [
    ...valid.map((code) => `${start} ${code}`),
    'import { Stack } from "other"; Stack.of(1).push(2);',
    'import { Stack } from "./src/persistent/stack"; const local = Stack.of(1); local.push(2);',
    'import { Stack } from "../src/persistent/stack"; Stack.of(1).push(2);',
    'import { Stack } from "@other/typeglass"; Stack.of(1).push(2);',
    'import { Stack } from "@other/typeglass/list"; Stack.of(1).push(2);',
    'import { Stack } from "typeglass-extra"; Stack.of(1).push(2);',
    ...docPrograms(),
  ],
});
