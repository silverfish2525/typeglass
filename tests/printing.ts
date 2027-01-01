/** Standalone check that the built package prints through Node, Bun and Deno inspection. */
// oxlint-disable-next-line import/no-unassigned-import -- Loading inspect installs the runtime hooks.
import "../dist/inspect.js";
import { Matrix } from "../dist/matrix.js";
import { Stack } from "../dist/stack.js";
import { TypedMap } from "../dist/typed-map.js";

const cases: readonly (readonly [value: object, expected: string])[] = [
  [Stack.of(1, 2), "Stack(2) [ 1, 2 ]"],
  [TypedMap.of({ answer: 42 }), "TypedMap { answer: 42 }"],
  [
    Matrix.of([
      [4, 5],
      [10, 11],
    ]),
    "Matrix(2 x 2) [\n   4,  5\n  10, 11\n]",
  ],
];

type Printed = (typeof cases)[number][0];

declare const Deno: { readonly inspect: (value: Printed) => string } | undefined;
declare const Bun: { readonly inspect: (value: Printed) => string } | undefined;

const runtimeInspect = (): ((value: Printed) => string) => {
  if (typeof Deno === "object") {
    return Deno.inspect;
  }

  if (typeof Bun === "object") {
    return Bun.inspect;
  }

  return process.getBuiltinModule("node:util").inspect;
};

const inspect = runtimeInspect();

for (const [value, expected] of cases) {
  // oxlint-disable-next-line no-console -- Each runtime's console must invoke its own inspect hook.
  console.log(value);

  const actual = inspect(value);

  if (actual !== expected) {
    throw new Error("Unexpected inspection output");
  }
}

// oxlint-disable-next-line no-console -- Reports completion of the standalone runtime check.
console.log("printing ok");
