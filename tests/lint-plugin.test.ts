import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";

import { noIgnoredResult } from "../src/lint/ignored-result";

// oxlint-disable-next-line typescript/strict-void-return -- The tester ignores the result.
RuleTester.describe = describe;

RuleTester.it = it;

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });

const start =
  'import { MutableStack, Stack, Stack as S } from "typeglass"; const stack = Stack.of(1);';

const invalid = [
  "stack.push(2);",
  "stack.pop();",
  "Stack.of(1).push(2);",
  "S.empty().push(1);",
  "const next = stack.push(2); next.reverse();",
  "stack.push(2).push(3);",
  "() => { stack.push(2); };",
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
];

// oxlint-disable-next-line vitest/require-hook -- The tester defines the tests itself.
tester.run("no-ignored-result", noIgnoredResult, {
  invalid: invalid.map((code) => ({ code: `${start} ${code}`, errors: 1 })),
  valid: [
    ...valid.map((code) => `${start} ${code}`),
    'import { Stack } from "other"; Stack.of(1).push(2);',
  ],
});
