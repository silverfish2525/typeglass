// oxlint-disable no-console, no-undef, typescript/no-unsafe-assignment, typescript/no-unsafe-member-access, typescript/no-unsafe-call, typescript/no-unsafe-argument, typescript/no-unsafe-return, vitest/require-hook -- This standalone script checks the built package in each runtime.
import { Matrix, Stack, TypedMap } from "../dist/node.js";

const runtimeInspect = (() => {
  if (typeof Deno === "object") {
    return Deno.inspect;
  }

  if (typeof Bun === "object") {
    return Bun.inspect;
  }

  return process.getBuiltinModule("node:util").inspect;
})();

const cases = [
  { value: Stack.of(1, 2), expected: "Stack(2) [ 1, 2 ]" },
  { value: TypedMap.of({ answer: 42 }), expected: "TypedMap { answer: 42 }" },
  {
    value: Matrix.of([
      [4, 5],
      [10, 11],
    ]),
    expected: "Matrix(2 x 2) [\n   4,  5\n  10, 11\n]",
  },
];

for (const { value, expected } of cases) {
  console.log(value);

  const actual = runtimeInspect(value);

  if (actual !== expected) {
    throw new Error("Unexpected inspection output");
  }
}

console.log("printing ok");
