// oxlint-disable-next-line import/no-unassigned-import -- Imported for its public entry type checks.
import "./entries.js";
import { compareBigInts, reverseOrder } from "typeglass/comparator";
// oxlint-disable typescript/no-duplicate-enum-values, typescript/no-mixed-enums, typescript/prefer-enum-initializers, typescript/prefer-literal-enum-member, eslint/no-bitwise, oxc/no-const-enum, typescript/no-unnecessary-condition -- Version tests need implicit, mixed, repeated, computed and const enum shapes.
// oxlint-disable vitest/require-hook, anti-slop/require-readable-spacing -- Top-level checks are type assertions, not test hooks.
/** Exact types that a user gets from the published files. `test:versions` runs older compilers on it. */
import { Graph } from "typeglass/graph";
import { topologicalSort } from "typeglass/graph-algorithms";
import { Heap } from "typeglass/heap";
import lintPlugin from "typeglass/lint-plugin";
import { Matrix } from "typeglass/matrix";
import { OrderedSet } from "typeglass/ordered-set";
import { Queue } from "typeglass/queue";
import { Stack } from "typeglass/stack";
import { Trie } from "typeglass/trie";
import { TypedMap } from "typeglass/typed-map";

type Equal<Left, Right> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- Only this comparison also rejects any.
  (<Value>() => Value extends Left ? 1 : 2) extends <Value>() => Value extends Right ? 1 : 2
    ? true
    : false;

const stack = Stack.of(1, 2, 3).push("x").reverse().toArray();
export const stackIsExact: Equal<typeof stack, readonly ["x", 3, 2, 1]> = true;

const next = Queue.of(1, 2).enqueue(3).dequeue()[1].peek();
export const queueIsExact: Equal<typeof next, 2> = true;

const [smallest] = Heap.of(3, 1, 2).pop();
export const heapIsExact: Equal<typeof smallest, 1> = true;

const sorted = OrderedSet.of(3, 1, 2).add(7).toArray();
export const orderIsExact: Equal<typeof sorted, readonly [1, 2, 3, 7]> = true;

const sortedBig = OrderedSet.of(3n, 1n, 2n).add(7n).toArray();
export const bigintOrderIsExact: Equal<typeof sortedBig, readonly [1n, 2n, 3n, 7n]> = true;

const bigFrom = OrderedSet.from([3n, 1n, 2n], reverseOrder(compareBigInts)).toArray();
export const bigintFromIsExact: Equal<typeof bigFrom, readonly [3n, 2n, 1n]> = true;

const [bigSmallest] = Heap.of(3n, 1n, 2n).pop();
export const bigintHeapIsExact: Equal<typeof bigSmallest, 1n> = true;

const words = Trie.of("ab", "ac", "b").prefix("a");
export const wordsAreExact: Equal<typeof words, readonly ["ab", "ac"]> = true;

const stringKey = (value: string): string => value;

const field = TypedMap.of({ age: 1, name: "x" }).set("age", 5).get("age");
export const fieldIsExact: Equal<typeof field, 5> = true;

declare enum Status {
  Ready,
  Done,
}

declare enum StringStatus {
  Ready = "ready",
  Done = "done",
}

declare enum MixedStatus {
  Ready = 0,
  Done = "done",
}

declare enum ValueStatus {
  Minus = -1,
  Zero = 0,
  Again = 0,
}

declare enum ComputedStatus {
  Four = 1 << 2,
  Five = Four + 1,
}

declare const enum ConstStatus {
  Ready,
  Done,
}

const statusMap = TypedMap.of(Status);
const aliasStatus: typeof Status = Status;
const aliasStatusMap = TypedMap.of(aliasStatus);
const statusReady = statusMap.get("Ready");
const aliasStatusDone = aliasStatusMap.get("Done");

export const numericEnumReadIsExact: Equal<typeof statusReady, Status.Ready> = true;
export const numericEnumAliasReadIsExact: Equal<typeof aliasStatusDone, Status.Done> = true;

const guardedNumericStatus = (key: string): boolean => {
  if (statusMap.hasKey(key)) {
    const exactKey: Equal<typeof key, string> = true;
    const value = statusMap.get(key);
    const exactValue: Equal<typeof value, unknown> = true;

    return exactKey && exactValue;
  }

  return false;
};

export const numericEnumGuardIsOpen: Equal<ReturnType<typeof guardedNumericStatus>, boolean> = true;
export const statusTypos = (): void => {
  // @ts-expect-error -- a typo is rejected against the real enum names
  statusMap.get("Read");
  // @ts-expect-error -- a hidden reverse key is not a declared name
  statusMap.get("0");
};

const stringMap = TypedMap.of(StringStatus);
const stringReady = stringMap.get("Ready");

export const stringEnumReadIsExact: Equal<typeof stringReady, StringStatus.Ready> = true;

const guardedStringStatus = (key: string): boolean => {
  if (stringMap.hasKey(key)) {
    const exactKey: Equal<typeof key, "Ready" | "Done"> = true;
    const value = stringMap.get(key);
    const exactValue: Equal<typeof value, StringStatus.Ready | StringStatus.Done> = true;

    return exactKey && exactValue;
  }

  return false;
};

export const stringEnumGuardIsClosed: Equal<ReturnType<typeof guardedStringStatus>, boolean> = true;

const mixedMap = TypedMap.of(MixedStatus);
const mixedReady = mixedMap.get("Ready");

export const mixedEnumReadIsExact: Equal<typeof mixedReady, MixedStatus.Ready> = true;

const guardedMixedStatus = (key: string): boolean => {
  if (mixedMap.hasKey(key)) {
    const exactKey: Equal<typeof key, string> = true;
    const value = mixedMap.get(key);
    const exactValue: Equal<typeof value, unknown> = true;

    return exactKey && exactValue;
  }

  return false;
};

export const mixedEnumGuardIsOpen: Equal<ReturnType<typeof guardedMixedStatus>, boolean> = true;

const valuesMap = TypedMap.of(ValueStatus);
const valuesZero = valuesMap.get("Zero");

export const repeatedEnumReadIsExact: Equal<typeof valuesZero, ValueStatus.Zero> = true;

const valuesGuard = (key: string): boolean => {
  if (valuesMap.hasKey(key)) {
    const exactKey: Equal<typeof key, string> = true;
    const value = valuesMap.get(key);
    const exactValue: Equal<typeof value, unknown> = true;

    return exactKey && exactValue;
  }

  return false;
};

export const repeatedEnumGuardIsOpen: Equal<ReturnType<typeof valuesGuard>, boolean> = true;

const computedMap = TypedMap.of(ComputedStatus);
const computedFour = computedMap.get("Four");

export const computedEnumReadIsExact: Equal<typeof computedFour, ComputedStatus.Four> = true;

const computedGuard = (key: string): boolean => {
  if (computedMap.hasKey(key)) {
    const exactKey: Equal<typeof key, string> = true;
    const value = computedMap.get(key);
    const exactValue: Equal<typeof value, unknown> = true;

    return exactKey && exactValue;
  }

  return false;
};

export const computedEnumGuardIsOpen: Equal<ReturnType<typeof computedGuard>, boolean> = true;

declare const constMap: TypedMap<typeof ConstStatus>;
const constReady = constMap.get("Ready");

export const constEnumReadIsExact: Equal<typeof constReady, ConstStatus.Ready> = true;

const constGuard = (key: string): boolean => {
  if (constMap.hasKey(key)) {
    const exactKey: Equal<typeof key, string> = true;
    const value = constMap.get(key);
    const exactValue: Equal<typeof value, unknown> = true;

    return exactKey && exactValue;
  }

  return false;
};

export const constEnumGuardIsOpen: Equal<ReturnType<typeof constGuard>, boolean> = true;

const constNumericMap = TypedMap.of({ 0: "a", 1: "b" } as const);
const constNumericZero = constNumericMap.get("0");

export const constNumericReadIsExact: Equal<typeof constNumericZero, "a"> = true;

const enumUnionOther = { label: "other" } as const;
const enumUnionSource = (statusFirst: boolean) => (statusFirst ? Status : enumUnionOther);
const enumUnionMap = TypedMap.of(enumUnionSource(true));
const enumUnionReady = enumUnionMap.get(stringKey("Ready"));

export const enumUnionReadIsDynamic: Equal<typeof enumUnionReady, unknown> = true;

const enumUnionGuard = (key: string): boolean => {
  if (enumUnionMap.hasKey(key)) {
    const exactKey: Equal<typeof key, string> = true;
    const value = enumUnionMap.get(key);
    const exactValue: Equal<typeof value, unknown> = true;

    return exactKey && exactValue;
  }

  return false;
};

export const enumUnionGuardIsOpen: Equal<ReturnType<typeof enumUnionGuard>, boolean> = true;

const cell = Matrix.of([
  [1, 2],
  [3, 4],
])
  .multiply(
    Matrix.of([
      [1, 0],
      [0, 1],
    ])
  )
  .get(1, 0);

export const cellIsExact: Equal<typeof cell, 3> = true;

const graph = Graph.from({ a: ["b"], b: ["c"], c: [] });
const reachable = graph.canReach("a", "c");
export const reachIsExact: Equal<typeof reachable, true> = true;
const order = topologicalSort(graph);
export const orderExists: Equal<typeof order, readonly ("a" | "b" | "c")[]> = true;

export const lintRuleNames: readonly string[] = Object.keys(lintPlugin.rules).toSorted();

/** Each update must stay as cheap as the first. A chain of 30 once exceeded the depth limit. */
const updated = TypedMap.of({ count: 0, name: "x" })
  .set("count", 1)
  .set("count", 2)
  .set("count", 3)
  .set("count", 4)
  .set("count", 5)
  .set("count", 6)
  .set("count", 7)
  .set("count", 8)
  .set("count", 9)
  .set("count", 10)
  .set("count", 11)
  .set("count", 12)
  .set("count", 13)
  .set("count", 14)
  .set("count", 15)
  .set("count", 16)
  .set("count", 17)
  .set("count", 18)
  .set("count", 19)
  .set("count", 20)
  .set("count", 21)
  .set("count", 22)
  .set("count", 23)
  .set("count", 24)
  .set("count", 25)
  .set("count", 26)
  .set("count", 27)
  .set("count", 28)
  .set("count", 29)
  .set("count", 30)
  .set("count", 31)
  .set("count", 32)
  .set("count", 33)
  .set("count", 34)
  .set("count", 35)
  .set("count", 36)
  .set("count", 37)
  .set("count", 38)
  .set("count", 39)
  .set("count", 40)
  .get("count");

export const longChainIsExact: Equal<typeof updated, 40> = true;
