// oxlint-disable typescript/no-unsafe-argument -- Tests intentionally exercise any values from callers.
// oxlint-disable typescript/consistent-generic-constructors -- Tests keep annotations that provide contextual types.
// oxlint-disable vitest/no-conditional-in-test -- Randomized version trees and branch checks need conditionals.
// oxlint-disable unicorn/prefer-spread -- List exposes concat and slice as collection methods.
// oxlint-disable unicorn/no-confusing-array-with -- List exposes with as a collection method.

import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { buildRadix, iterateRadix } from "../src/internal/radix";
import { List } from "../src/persistent/list";

const range = (count: number): number[] => Array.from({ length: count }, (_, index) => index);

const sameArray = (
  actual: readonly unknown[],
  expected: readonly unknown[],
  label: string,
  failures: string[]
): void => {
  if (actual.length !== expected.length) {
    failures.push(`${label}: length expected ${expected.length}, got ${actual.length}`);

    return;
  }

  for (let index = 0; index < expected.length; index += 1) {
    if (!Object.is(actual[index], expected[index])) {
      failures.push(
        `${label} at ${index}: expected ${String(expected[index])}, got ${String(actual[index])}`
      );
    }
  }
};

const checkList = (
  list: List<readonly unknown[]>,
  expected: readonly unknown[],
  label: string,
  failures: string[]
): void => {
  if (list.size !== expected.length) {
    failures.push(`${label}: size expected ${expected.length}, got ${String(list.size)}`);
  }

  if (list.isNonEmpty() !== expected.length > 0) {
    failures.push(`${label}: isNonEmpty mismatch`);
  }

  const array = list.toArray();

  if (!Object.isFrozen(array)) {
    failures.push(`${label}: toArray is not frozen`);
  }

  sameArray(array, expected, `${label} toArray`, failures);
  sameArray([...list], expected, `${label} iterator`, failures);

  const positions = [
    0,
    1,
    Math.floor(expected.length / 2),
    expected.length - 1,
    -1,
    -2,
    -expected.length,
    expected.length,
    -expected.length - 1,
  ];

  for (const index of positions) {
    const position = index < 0 ? expected.length + index : index;

    const wanted = position >= 0 && position < expected.length ? expected[position] : undefined;

    if (!Object.is(list.at(index), wanted)) {
      failures.push(
        `${label} at(${index}): expected ${String(wanted)}, got ${String(list.at(index))}`
      );
    }
  }

  for (const index of [0.5, -0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    if (list.at(index) !== undefined) {
      failures.push(`${label} at(${index}) should be undefined`);
    }
  }
};

const checkBoundarySize = (size: number, failures: string[]): void => {
  const values = range(size);
  const list = List.from(values);

  checkList(list, values, `size ${size} built`, failures);

  const pushed = list.push(size);

  checkList(pushed, [...values, size], `size ${size} pushed`, failures);
  checkList(list, values, `size ${size} original after push`, failures);

  if (size === 0) {
    if (list.tryPop() !== undefined) {
      failures.push("empty tryPop should be undefined");
    }

    let threw = false;

    try {
      // @ts-expect-error -- this list may be empty
      list.pop();
    } catch (error) {
      threw = error instanceof RangeError;
    }

    if (!threw) {
      failures.push("empty pop should throw RangeError");
    }

    let withThrew = false;

    try {
      list.with(0, 1);
    } catch (error) {
      withThrew = error instanceof RangeError;
    }

    if (!withThrew) {
      failures.push("empty with should throw RangeError");
    }
  } else {
    const pair = list.tryPop();

    if (pair === undefined) {
      failures.push(`size ${size} tryPop returned undefined`);
    } else {
      if (!Object.is(pair[0], size - 1)) {
        failures.push(`size ${size} tryPop item expected ${size - 1}, got ${String(pair[0])}`);
      }

      checkList(pair[1], values.slice(0, -1), `size ${size} tryPop rest`, failures);
    }

    if (list.isNonEmpty()) {
      const [popped, rest] = list.pop();

      if (!Object.is(popped, size - 1)) {
        failures.push(`size ${size} pop item expected ${size - 1}, got ${String(popped)}`);
      }

      checkList(rest, values.slice(0, -1), `size ${size} pop rest`, failures);
    } else {
      failures.push(`size ${size} isNonEmpty false before pop`);
    }

    checkList(list, values, `size ${size} original after pop`, failures);

    const target = size === 1 ? 0 : Math.floor(size / 2);
    const replaced = list.with(target, -7);
    const replacedExpected = [...values];

    replacedExpected[target] = -7;
    checkList(replaced, replacedExpected, `size ${size} with`, failures);

    const lastReplaced = list.with(size - 1, -9);
    const lastExpected = [...values];

    lastExpected[size - 1] = -9;
    checkList(lastReplaced, lastExpected, `size ${size} with last`, failures);
    checkList(list, values, `size ${size} original after with`, failures);
  }

  checkList(list.slice(), values, `size ${size} slice all`, failures);
  checkList(list.slice(-3), values.slice(-3), `size ${size} slice negative`, failures);
  checkList(list.slice(1, -1), values.slice(1, -1), `size ${size} slice inner`, failures);
  checkList(list.slice(1.9, 3.9), values.slice(1.9, 3.9), `size ${size} slice fractions`, failures);
  checkList(
    list.slice(Number.NaN),
    values.slice(Number.NaN),
    `size ${size} slice nonfinite`,
    failures
  );
  checkList(
    list.concat([size, size + 1]),
    [...values, size, size + 1],
    `size ${size} concat`,
    failures
  );
  checkList(list.concat([]), values, `size ${size} concat empty`, failures);
  checkList(list, values, `size ${size} original after all`, failures);
};

const nextRandomFactory = (seedStart: number) => {
  let seed = seedStart;

  const next = (): number => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;

    return seed / 2_147_483_648;
  };

  return (limit: number): number => Math.floor(next() * limit);
};

describe("list", () => {
  it("matches array operations at every boundary size and 33,000 items", () => {
    const failures: string[] = [];
    const sizes = [0, 1, 31, 32, 33, 63, 64, 65, 1024, 1056, 1057, 33_000];

    for (const size of sizes) {
      checkBoundarySize(size, failures);
    }

    expect(failures).toStrictEqual([]);
  });

  it("iterates a tree whose count ends one slot into a leaf", () => {
    const tree = buildRadix(range(64));

    expect([...iterateRadix(tree, 33)]).toStrictEqual(range(33));
    expect([...List.from(range(33))]).toStrictEqual(range(33));
  });

  it("keeps stored undefined and lazy independent iteration", () => {
    const list = List.of(1, undefined, 3);
    const withUndefined = list.push(undefined);
    const values = withUndefined.toArray();

    expect(values).toStrictEqual([1, undefined, 3, undefined]);
    expect(Object.isFrozen(values)).toBe(true);
    expect(withUndefined.at(1)).toBeUndefined();
    expect(withUndefined.at(-1)).toBeUndefined();

    const first = withUndefined[Symbol.iterator]();
    const second = withUndefined[Symbol.iterator]();

    expect(first.next()).toStrictEqual({ done: false, value: 1 });
    expect([...second]).toStrictEqual([1, undefined, 3, undefined]);
    expect(first.next()).toStrictEqual({ done: false, value: undefined });

    const popped = withUndefined.pop();

    expect(popped[0]).toBeUndefined();
    expect(popped[1].size).toBe(3);
    expect(withUndefined.tryPop()[0]).toBeUndefined();
    expect(List.of(undefined).pop()[0]).toBeUndefined();
    expect(List.empty().tryPop()).toBeUndefined();
  });

  it("branches appends and pops across leaf boundaries without mutating older versions", () => {
    const failures: string[] = [];
    const baseValues = range(33);
    const base = List.from(baseValues);
    const left = base.push(100);
    const right = base.push(200);
    const leftNext = left.push(101);
    const rightNext = right.push(201);
    const baseAgain = base.push(300);

    checkList(base, baseValues, "base", failures);
    checkList(left, [...baseValues, 100], "left", failures);
    checkList(right, [...baseValues, 200], "right", failures);
    checkList(leftNext, [...baseValues, 100, 101], "left next", failures);
    checkList(rightNext, [...baseValues, 200, 201], "right next", failures);
    checkList(baseAgain, [...baseValues, 300], "base again", failures);

    let current: List<readonly number[]> = List.from(range(40));
    let expected = range(40);

    for (let step = 0; step < 14; step += 1) {
      const pair = current.tryPop();

      if (pair === undefined) {
        failures.push(`boundary pop ${step} unexpectedly empty`);

        break;
      }

      const [, rest] = pair;

      current = rest;
      expected = expected.slice(0, -1);
      checkList(current, expected, `boundary pop ${step}`, failures);
    }

    for (let step = 0; step < 10; step += 1) {
      current = current.push(500 + step);
      expected = [...expected, 500 + step];
      checkList(current, expected, `boundary push ${step}`, failures);
    }

    const old = List.from(range(33));
    let popped = old;

    for (let step = 0; step < 4; step += 1) {
      const pair = popped.tryPop();

      if (pair === undefined) {
        failures.push(`old pop ${step} unexpectedly empty`);
      } else {
        const [, rest] = pair;

        popped = rest;
      }
    }

    checkList(old, range(33), "old after pops", failures);
    checkList(popped, range(29), "popped", failures);

    expect(failures).toStrictEqual([]);
  });

  it("matches arrays over a deterministic random version tree", () => {
    const failures: string[] = [];
    const pick = nextRandomFactory(987_654_321);
    const versions: { readonly list: List<readonly number[]>; readonly model: number[] }[] = [];

    for (const size of [0, 1, 32, 33, 64, 65, 160]) {
      const values = range(size);

      versions.push({ list: List.from(values), model: values });
    }

    let serial = 1000;

    for (let step = 0; step < 420; step += 1) {
      const base = versions[pick(versions.length)];

      if (base === undefined) {
        break;
      }

      const action = pick(5);

      if (action === 0) {
        const value = serial;

        serial += 1;

        const list = base.list.push(value);
        const model = [...base.model, value];

        versions.push({ list, model });
        checkList(list, model, `random ${step} push`, failures);
        checkList(base.list, base.model, `random ${step} base`, failures);
      } else if (action === 1 && base.model.length > 0) {
        const index = pick(base.model.length);
        const value = serial;

        serial += 1;

        const list = base.list.with(index, value);
        const model = [...base.model];

        model[index] = value;
        versions.push({ list, model });
        checkList(list, model, `random ${step} with`, failures);
      } else if (action === 2) {
        const pair = base.list.tryPop();

        if (base.model.length === 0 && pair !== undefined) {
          failures.push(`random ${step} empty tryPop should be undefined`);
        } else if (base.model.length > 0 && pair === undefined) {
          failures.push(`random ${step} tryPop missing`);
        } else if (base.model.length > 0 && pair !== undefined) {
          const model = base.model.slice(0, -1);

          if (!Object.is(pair[0], base.model.at(-1))) {
            failures.push(`random ${step} tryPop item mismatch`);
          }

          versions.push({ list: pair[1], model });
          checkList(pair[1], model, `random ${step} tryPop`, failures);
        }
      } else if (action === 3) {
        const start = pick(base.model.length * 2 + 3) - base.model.length - 2;
        const end = pick(base.model.length * 2 + 3) - base.model.length - 2;

        const list = base.list.slice(start, end);
        const model = base.model.slice(start, end);

        versions.push({ list, model });
        checkList(list, model, `random ${step} slice`, failures);
      } else {
        const additions: number[] = [];

        for (let count = pick(4); count > 0; count -= 1) {
          additions.push(serial);
          serial += 1;
        }

        const list = base.list.concat(additions);
        const model = [...base.model, ...additions];

        versions.push({ list, model });
        checkList(list, model, `random ${step} concat`, failures);
      }
    }

    for (const version of versions) {
      checkList(version.list, version.model, "random final", failures);
    }

    expect(versions.length).toBeGreaterThan(350);
    expect(failures).toStrictEqual([]);
  });

  it("throws a RangeError for runtime with indices outside the list", () => {
    const list = List.of(1, 2, 3);

    for (const index of [-1, 3, 0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => list.with(index, 9)).toThrow(RangeError);
    }

    expect(list.with(0, 9).toArray()).toStrictEqual([9, 2, 3]);
    expect(list.with(2, 9).toArray()).toStrictEqual([1, 2, 9]);
  });
});

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any index.
const anyIndex: any = 1;
const numberValue = (value: number): number => value;
const dynamicIndex = numberValue(1);
const unionIndex = (value: 0 | 1): 0 | 1 => value;

type BrandedIndex = number & { readonly brand?: "id" };

const brandedIndex = (value: number): BrandedIndex => value;

const checkUnionLengths = (flag: boolean): void => {
  const list = flag ? List.of(1) : List.of(1, 2);

  expectTypeOf(list.size).toEqualTypeOf<1 | 2>();
  expectTypeOf(list.at(0)).toEqualTypeOf<1>();
  expectTypeOf(list.at(1)).toEqualTypeOf<2 | undefined>();
  expectTypeOf(list.toArray()).toEqualTypeOf<readonly [1] | readonly [1, 2]>();
  expectTypeOf(list.slice(0, 1)).toEqualTypeOf<List<readonly (1 | 2)[]>>();
  expectTypeOf(list.concat(["x"] as const)).toEqualTypeOf<List<readonly (1 | 2 | "x")[]>>();
  expectTypeOf(list.with(0, "x")).toEqualTypeOf<List<readonly ["x"] | readonly ["x", 2]>>();
  expectTypeOf(list.push("x")).toEqualTypeOf<List<readonly [1, "x"] | readonly [1, 2, "x"]>>();
  expectTypeOf(list.tryPop()).toEqualTypeOf<
    readonly [1, List<readonly []>] | readonly [2, List<readonly [1]>]
  >();
  expectTypeOf(list.pop()).toEqualTypeOf<
    readonly [1, List<readonly []>] | readonly [2, List<readonly [1]>]
  >();

  if (list.isNonEmpty()) {
    expectTypeOf(list.at(-1)).toEqualTypeOf<1 | 2>();
  }

  for (const item of list) {
    expectTypeOf(item).toEqualTypeOf<1 | 2>();
  }
};

const checkUnionEmpty = (flag: boolean): void => {
  const list = flag ? List.empty() : List.of(1, 2);

  expectTypeOf(list.size).toEqualTypeOf<0 | 2>();
  expectTypeOf(list.at(0)).toEqualTypeOf<1 | undefined>();
  expectTypeOf(list.at(-1)).toEqualTypeOf<2 | undefined>();
  expectTypeOf(list.toArray()).toEqualTypeOf<readonly [] | readonly [1, 2]>();
  expectTypeOf(list.slice()).toEqualTypeOf<List<readonly (1 | 2)[]>>();
  expectTypeOf(list.concat(["x"] as const)).toEqualTypeOf<List<readonly (1 | 2 | "x")[]>>();

  if (!flag) {
    expectTypeOf(list.with(0, "x")).toEqualTypeOf<List<readonly [] | readonly ["x", 2]>>();
  }

  expectTypeOf(list.push("x")).toEqualTypeOf<List<readonly ["x"] | readonly [1, 2, "x"]>>();
  expectTypeOf(list.tryPop()).toEqualTypeOf<readonly [2, List<readonly [1]>] | undefined>();

  if (!flag) {
    // @ts-expect-error -- the union may be empty
    list.pop();
  }

  if (list.isNonEmpty()) {
    expectTypeOf(list.pop()).toEqualTypeOf<readonly [2, List<readonly [1]>]>();
  }

  for (const item of list) {
    expectTypeOf(item).toEqualTypeOf<1 | 2>();
  }
};

const checkUnionValues = (flag: boolean): void => {
  const list = flag ? List.of(1) : List.of("a", true);

  expectTypeOf(list.size).toEqualTypeOf<1 | 2>();
  expectTypeOf(list.at(0)).toEqualTypeOf<1 | "a">();
  expectTypeOf(list.at(1)).toEqualTypeOf<true | undefined>();
  expectTypeOf(list.toArray()).toEqualTypeOf<readonly [1] | readonly ["a", true]>();
  expectTypeOf(list.slice(0, 1)).toEqualTypeOf<List<readonly (1 | "a" | true)[]>>();
  expectTypeOf(list.concat([false] as const)).toEqualTypeOf<
    List<readonly (1 | "a" | true | false)[]>
  >();
  expectTypeOf(list.with(0, 5)).toEqualTypeOf<List<readonly [5] | readonly [5, true]>>();
  expectTypeOf(list.push(3)).toEqualTypeOf<List<readonly [1, 3] | readonly ["a", true, 3]>>();
  expectTypeOf(list.tryPop()).toEqualTypeOf<
    readonly [1, List<readonly []>] | readonly [true, List<readonly ["a"]>]
  >();
  expectTypeOf(list.pop()).toEqualTypeOf<
    readonly [1, List<readonly []>] | readonly [true, List<readonly ["a"]>]
  >();

  for (const item of list) {
    expectTypeOf(item).toEqualTypeOf<1 | "a" | true>();
  }
};

const checkUnionExactAndDynamic = (flag: boolean): void => {
  const dynamic: List<readonly number[]> = List.from([1, 2, 3]);
  const list = flag ? List.of(1, 2) : dynamic;

  expectTypeOf(list.size).toEqualTypeOf<number>();
  expectTypeOf(list.at(0)).toEqualTypeOf<number | undefined>();
  expectTypeOf(list.toArray()).toEqualTypeOf<readonly number[]>();
  expectTypeOf(list.slice(1)).toEqualTypeOf<List<readonly number[]>>();
  expectTypeOf(list.concat(["x"] as const)).toEqualTypeOf<List<readonly (number | "x")[]>>();
  expectTypeOf(list.push("x")).toEqualTypeOf<List<readonly [...number[], "x"]>>();
  expectTypeOf(list.with(0, "x")).toEqualTypeOf<List<readonly (number | "x")[]>>();
  expectTypeOf(list.tryPop()).toEqualTypeOf<
    readonly [number, List<readonly number[]>] | undefined
  >();

  // @ts-expect-error -- the dynamic member may be empty
  list.pop();

  if (list.isNonEmpty()) {
    expectTypeOf(list.at(-1)).toEqualTypeOf<number>();
    expectTypeOf(list.pop()).toEqualTypeOf<readonly [number, List<readonly number[]>]>();
  }

  for (const item of list) {
    expectTypeOf(item).toEqualTypeOf<number>();
  }
};

const genericPush = <T>(list: List<readonly T[]>, value: T): List<readonly T[]> => list.push(value);

const checkGeneric = (list: List<readonly number[]>, value: number): void => {
  expectTypeOf(genericPush(list, value)).toEqualTypeOf<List<readonly number[]>>();
  expectTypeOf(genericPush(List.of(1, 2), value)).toEqualTypeOf<List<readonly number[]>>();
};

export const checkRejectedListCalls = (list: List<readonly [1, 2]>): void => {
  // @ts-expect-error -- index is outside the list
  list.with(2, "x");
  // @ts-expect-error -- negative index is outside the list
  list.with(-1, "x");
  // @ts-expect-error -- fractional index is outside the list
  list.with(0.5, "x");
  // @ts-expect-error -- empty list has no index
  List.empty().with(0, 1);
  // @ts-expect-error -- empty list has no last item
  List.empty().pop();
};

describe("list types", () => {
  it("keeps exact, union, dynamic, branded and any index types", () => {
    const exact = List.of(1, 2);

    expectTypeOf(exact.size).toEqualTypeOf<2>();
    expectTypeOf(exact.at(0)).toEqualTypeOf<1>();
    expectTypeOf(exact.at(-1)).toEqualTypeOf<2>();
    expectTypeOf(exact.at(2)).toEqualTypeOf<undefined>();
    expectTypeOf(exact.at(dynamicIndex)).toEqualTypeOf<1 | 2 | undefined>();
    expectTypeOf(exact.at(brandedIndex(0))).toEqualTypeOf<1 | 2 | undefined>();
    expectTypeOf(exact.at(anyIndex)).toEqualTypeOf<1 | 2 | undefined>();
    expectTypeOf(exact.with(1, "x")).toEqualTypeOf<List<readonly [1, "x"]>>();
    expectTypeOf(exact.with(unionIndex(0), "x")).toEqualTypeOf<List<readonly [1 | "x", 2 | "x"]>>();
    expectTypeOf(exact.with(dynamicIndex, "x")).toEqualTypeOf<List<readonly [1 | "x", 2 | "x"]>>();
    expectTypeOf(exact.with(brandedIndex(1), "x")).toEqualTypeOf<
      List<readonly [1 | "x", 2 | "x"]>
    >();
    expectTypeOf(exact.with(anyIndex, "x")).toEqualTypeOf<List<readonly [1 | "x", 2 | "x"]>>();
    expectTypeOf(exact.push("x")).toEqualTypeOf<List<readonly [1, 2, "x"]>>();
    expectTypeOf(exact.pop()).toEqualTypeOf<readonly [2, List<readonly [1]>]>();
    expectTypeOf(exact.tryPop()).toEqualTypeOf<readonly [2, List<readonly [1]>]>();
    expectTypeOf(exact.slice(0, 1)).toEqualTypeOf<List<readonly (1 | 2)[]>>();
    expectTypeOf(exact.concat(["x"] as const)).toEqualTypeOf<List<readonly (1 | 2 | "x")[]>>();
    expectTypeOf(exact.toArray()).toEqualTypeOf<readonly [1, 2]>();

    const empty = List.empty();
    const dynamicList: List<readonly number[]> = List.from([1, 2, 3]);

    expectTypeOf(empty.tryPop()).toEqualTypeOf<undefined>();
    expectTypeOf(dynamicList.at(0)).toEqualTypeOf<number | undefined>();
    expectTypeOf(dynamicList.with(0, "x")).toEqualTypeOf<List<readonly (number | "x")[]>>();
    expectTypeOf(dynamicList.tryPop()).toEqualTypeOf<
      readonly [number, List<readonly number[]>] | undefined
    >();

    expect([...exact, ...dynamicList]).toStrictEqual([1, 2, 1, 2, 3]);
    expect(genericPush(List.of(1, 2), 3).toArray()).toStrictEqual([1, 2, 3]);

    checkGeneric(List.from([1, 2]), 3);
    checkUnionLengths(true);
    checkUnionLengths(false);
    checkUnionEmpty(true);
    checkUnionEmpty(false);
    checkUnionValues(true);
    checkUnionValues(false);
    checkUnionExactAndDynamic(true);
    checkUnionExactAndDynamic(false);
  });

  it("supports List.of and List.from tuple shapes", () => {
    const source = [1, 2, 3] as const;
    const fromTuple = List.from(source);
    const fromMutable = List.from([1, 2, 3]);

    expectTypeOf(List.of(1, "a", true)).toEqualTypeOf<List<readonly [1, "a", true]>>();
    expectTypeOf(fromTuple).toEqualTypeOf<List<readonly [1, 2, 3]>>();
    expectTypeOf(fromMutable).toEqualTypeOf<List<readonly [1, 2, 3]>>();
    expectTypeOf(List.from(new Set([1, 2]))).toEqualTypeOf<List<readonly number[]>>();
    expectTypeOf(List.empty()).toEqualTypeOf<List<readonly []>>();

    expect(fromTuple.toArray()).toStrictEqual([1, 2, 3]);
    expect(fromMutable.toArray()).toStrictEqual([1, 2, 3]);
  });
});
