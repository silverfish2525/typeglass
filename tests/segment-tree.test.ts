import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { read } from "../src/internal/array";
import { SegmentTree } from "../src/mutable/segment-tree";

type Matrix2 = readonly [number, number, number, number];

const matrixIdentity: Matrix2 = [1, 0, 0, 1];

const multiply = (left: Matrix2, right: Matrix2): Matrix2 => [
  left[0] * right[0] + left[1] * right[2],
  left[0] * right[1] + left[1] * right[3],
  left[2] * right[0] + left[3] * right[2],
  left[2] * right[1] + left[3] * right[3],
];

const sameMatrix = (left: Matrix2, right: Matrix2): boolean =>
  left[0] === right[0] && left[1] === right[1] && left[2] === right[2] && left[3] === right[3];

const asNumber = (value: number): number => value;

type BrandIndex = number & { readonly index: unique symbol };

const isBrandIndex = (value: number): value is BrandIndex =>
  Number.isInteger(value) && value >= 0 && value <= 3;

const checkedBrandIndex = (value: number): BrandIndex => {
  if (!isBrandIndex(value)) {
    throw new RangeError("Invalid index");
  }

  return value;
};

const wordAccept = (value: string): boolean => value < "d";

const combineOptional = (
  left: number | undefined,
  right: number | undefined
): number | undefined => {
  if (left === undefined) {
    return right;
  }

  if (right === undefined) {
    return left;
  }

  return Math.min(left, right);
};

const combineUntilLimit = (left: number, right: number): number => {
  const sum = left + right;

  if (sum > 9) {
    throw new Error("boom");
  }

  return sum;
};

const createRandom = (seed: number): (() => number) => {
  let state = seed % 2_147_483_647;

  if (state <= 0) {
    state += 2_147_483_646;
  }

  return () => {
    state = (state * 48_271) % 2_147_483_647;

    return (state - 1) / 2_147_483_646;
  };
};

const checkRanges = <T>(
  tree: SegmentTree<T>,
  items: readonly T[],
  identity: T,
  combine: (left: T, right: T) => T,
  same: (actual: T, expected: T) => boolean
): void => {
  const wrong: string[] = [];

  for (let start = 0; start <= items.length; start += 1) {
    let expected = identity;

    for (let end = start; end <= items.length; end += 1) {
      if (!same(tree.query(start, end), expected)) {
        wrong.push(`${start}..${end}`);
      }

      if (end < items.length) {
        expected = combine(expected, read(items, end));
      }
    }
  }

  // One assertion for all ranges, because an assertion costs more than a query.
  expect(wrong).toStrictEqual([]);
};

const exercise = <T>(
  seed: number,
  combine: (left: T, right: T) => T,
  identity: T,
  same: (actual: T, expected: T) => boolean,
  value: (random: () => number) => T
): void => {
  const random = createRandom(seed);

  for (let size = 0; size <= 70; size += 1) {
    const items: T[] = [];

    for (let index = 0; index < size; index += 1) {
      items.push(value(random));
    }

    const tree = SegmentTree.from(items, combine, identity);

    expect(tree.size).toBe(size);

    checkRanges(tree, items, identity, combine, same);

    if (size > 0) {
      for (let round = 0; round < 3; round += 1) {
        const index = Math.floor(random() * size);
        const next = value(random);

        items[index] = next;

        expect(tree.set(index, next)).toBe(tree);
        expect(same(tree.get(index), next)).toBe(true);
      }

      checkRanges(tree, items, identity, combine, same);
    }
  }
};

const linearFindEnd = <T>(
  items: readonly T[],
  identity: T,
  combine: (left: T, right: T) => T,
  start: number,
  accept: (value: T) => boolean
): number => {
  let result = identity;
  let end = start;

  while (end < items.length) {
    const next = combine(result, read(items, end));

    if (!accept(next)) {
      break;
    }

    result = next;
    end += 1;
  }

  return end;
};

describe("segment tree", () => {
  it("types sizes, widened values, and literal bounds", () => {
    const inline = SegmentTree.from([3, 1], Math.min, Infinity);
    const fixed = [1, 2, 3] as const;
    const fixedTree = SegmentTree.from(fixed, Math.min, Infinity);
    const empty = SegmentTree.from([], Math.min, Infinity);
    const mutable = [4, 2, 5];
    const mutableTree = SegmentTree.from(mutable, Math.min, Infinity);
    const readonlyValues: readonly number[] = [7, 2];
    const readonlyTree = SegmentTree.from(readonlyValues, Math.min, Infinity);
    const textTree = SegmentTree.from(["a", "b"], (left, right) => left + right, "");

    expectTypeOf(inline).toEqualTypeOf<SegmentTree<number, 2>>();
    expectTypeOf(inline.size).toEqualTypeOf<2>();
    expectTypeOf(inline.get(0)).toEqualTypeOf<number>();
    expectTypeOf(inline.query(0, 2)).toEqualTypeOf<number>();
    expectTypeOf(fixedTree).toEqualTypeOf<SegmentTree<number, 3>>();
    expectTypeOf(empty).toEqualTypeOf<SegmentTree<number, 0>>();
    expectTypeOf(mutableTree).toEqualTypeOf<SegmentTree<number>>();
    expectTypeOf(readonlyTree).toEqualTypeOf<SegmentTree<number>>();
    expectTypeOf(textTree).toEqualTypeOf<SegmentTree<string, 2>>();

    const dynamicIndex = asNumber(1);

    expect([inline.size, inline.get(dynamicIndex), textTree.query(0, 2)]).toStrictEqual([
      2,
      1,
      "ab",
    ]);
    expect([empty.size, empty.query(), empty.query(0)]).toStrictEqual([0, Infinity, Infinity]);

    // @ts-expect-error -- literal index is outside the fixed size
    expect(() => inline.get(2)).toThrow(RangeError);
    // @ts-expect-error -- negative literal index is invalid
    expect(() => inline.get(-1)).toThrow(RangeError);
    // @ts-expect-error -- fractional literal index is invalid
    expect(() => inline.get(1.5)).toThrow(RangeError);
    // @ts-expect-error -- literal index is outside the fixed size
    expect(() => inline.set(2, 0)).toThrow(RangeError);
    // @ts-expect-error -- query end is past the fixed size
    expect(() => inline.query(0, 3)).toThrow(RangeError);
    // @ts-expect-error -- query start is past the fixed size
    expect(() => inline.query(3)).toThrow(RangeError);
    // @ts-expect-error -- findEnd start is past the fixed size
    expect(() => inline.findEnd(3, () => true)).toThrow(RangeError);
    // @ts-expect-error -- empty tree has no valid literal index
    expect(() => empty.get(0)).toThrow(RangeError);
    // @ts-expect-error -- value must match the widened number type
    expect(() => inline.set(0, "x")).not.toThrow();
    // @ts-expect-error -- identity must match the combine type
    expect(() => SegmentTree.from([1, 2], Math.min, "")).not.toThrow();
  });

  it("matches a naive fold for min across sizes and updates", () => {
    const random = createRandom(11);

    exercise<number>(
      101,
      Math.min,
      Infinity,
      (actual, expected) => actual === expected,
      (source) => Math.floor(source() * 200) - 100
    );

    const values = [5, 2, 9, 1];
    const tree = SegmentTree.from(values, Math.min, Infinity);

    expect(tree.query()).toBe(1);
    expect(tree.query(1)).toBe(1);
    expect(tree.query(1, 3)).toBe(2);
    expect(tree.query(2, 2)).toBe(Infinity);
    expect(tree.query(2, 4)).toBe(1);
    expect(tree.set(3, 4).query(2, 4)).toBe(4);
    expect(random()).toBeGreaterThanOrEqual(0);
  });

  it("matches a naive fold for sum and concatenation", () => {
    exercise<number>(
      202,
      (left, right) => left + right,
      0,
      (actual, expected) => actual === expected,
      (source) => Math.floor(source() * 20) - 10
    );

    const letters = ["a", "b", "c", "d"];

    exercise<string>(
      303,
      (left, right) => left + right,
      "",
      (actual, expected) => actual === expected,
      (source) => read(letters, Math.floor(source() * letters.length))
    );

    const numbers = SegmentTree.from([1, 2, 3], (left, right) => left + right, 0);
    const words = SegmentTree.from(["a", "b"], (left, right) => left + right, "");

    expect([numbers.query(), words.query()]).toStrictEqual([6, "ab"]);
  });

  it("matches a naive fold for noncommutative 2x2 matrix products", () => {
    const random = createRandom(404);

    exercise<Matrix2>(505, multiply, matrixIdentity, sameMatrix, (source) => [
      Math.floor(source() * 5) - 2,
      Math.floor(source() * 5) - 2,
      Math.floor(source() * 5) - 2,
      Math.floor(source() * 5) - 2,
    ]);

    const first: Matrix2 = [1, 2, 3, 4];
    const second: Matrix2 = [0, 1, 1, 0];
    const forward = SegmentTree.from([first, second], multiply, matrixIdentity);
    const backward = SegmentTree.from([second, first], multiply, matrixIdentity);

    expect(sameMatrix(forward.query(), backward.query())).toBe(false);
    expect(sameMatrix(forward.query(), multiply(first, second))).toBe(true);
    expect(sameMatrix(backward.query(), multiply(second, first))).toBe(true);
    expect(random()).toBeGreaterThanOrEqual(0);
  });

  it("finds ends by descent like a linear scan", () => {
    const random = createRandom(606);
    const letters = ["a", "b", "d", "e"];

    for (let size = 0; size <= 24; size += 1) {
      const numbers: number[] = [];
      const words: string[] = [];

      for (let index = 0; index < size; index += 1) {
        numbers.push(Math.floor(random() * 10));
        words.push(read(letters, Math.floor(random() * letters.length)));
      }

      const sumTree = SegmentTree.from(numbers, (left, right) => left + right, 0);
      const minTree = SegmentTree.from(numbers, Math.min, Infinity);
      const wordTree = SegmentTree.from(words, (left, right) => left + right, "");
      const limit = Math.floor(random() * 15);
      const threshold = Math.floor(random() * 8);

      for (let start = 0; start <= size; start += 1) {
        const sumAccept = (value: number): boolean => value <= limit;
        const minAccept = (value: number): boolean => value >= threshold;

        expect(sumTree.findEnd(start, sumAccept)).toBe(
          linearFindEnd(numbers, 0, (left, right) => left + right, start, sumAccept)
        );
        expect(minTree.findEnd(start, minAccept)).toBe(
          linearFindEnd(numbers, Infinity, Math.min, start, minAccept)
        );
        expect(wordTree.findEnd(start, wordAccept)).toBe(
          linearFindEnd(words, "", (left, right) => left + right, start, wordAccept)
        );
      }
    }

    const tree = SegmentTree.from([3, 1, 2], Math.min, Infinity);

    expect(tree.findEnd(0, (value) => value > 1)).toBe(1);
    expect(tree.findEnd(1, (value) => value > 1)).toBe(1);
    expect(tree.findEnd(1, (value) => value >= 1)).toBe(3);
    expect(tree.findEnd(3, (value) => value === Infinity)).toBe(3);
    expect(() => tree.findEnd(0, () => false)).toThrow(RangeError);
    expect(() => tree.findEnd(0, () => true)).not.toThrow();
  });

  it("keeps old state when combine throws during set", () => {
    const values = [1, 1, 1, 1, 1, 1, 1, 1];
    const tree = SegmentTree.from(values, combineUntilLimit, 0);

    expect(() => tree.set(0, 4)).toThrow("boom");
    expect(tree.query()).toBe(8);
    expect(tree.get(0)).toBe(1);
    expect([...tree]).toStrictEqual(values);
    expect(tree.set(0, 0).query()).toBe(7);
    expect(tree.get(0)).toBe(0);
  });

  it("supports undefined as a legal value and iterates in order", () => {
    const items: (number | undefined)[] = [undefined, 2, undefined];
    const tree = SegmentTree.from(items, combineOptional, undefined);

    expect(tree.get(0)).toBeUndefined();
    expect(tree.query()).toBe(2);
    expect(tree.query(0, 0)).toBeUndefined();
    expect([...tree]).toStrictEqual([undefined, 2, undefined]);
    expect(tree.set(1, undefined).query()).toBeUndefined();
    expect(tree.set(2, 0).query()).toBe(0);
    expect([...tree]).toStrictEqual([undefined, undefined, 0]);
    expect(items).toStrictEqual([undefined, 2, undefined]);
  });

  it("validates guarded construction and dynamic bounds", () => {
    const tree = SegmentTree.from([1, 2, 3], Math.min, Infinity);
    const badIndex = asNumber(3);
    const negative = asNumber(-1);
    const fractional = asNumber(0.5);
    const pastEnd = asNumber(4);

    expect(() => {
      Reflect.construct(SegmentTree, []);
    }).toThrow(TypeError);
    expect(() => tree.get(badIndex)).toThrow(RangeError);
    expect(() => tree.get(negative)).toThrow(RangeError);
    expect(() => tree.get(fractional)).toThrow(RangeError);
    expect(() => tree.set(badIndex, 0)).toThrow(RangeError);
    expect(() => tree.set(negative, 0)).toThrow(RangeError);
    expect(() => tree.set(fractional, 0)).toThrow(RangeError);
    expect(() => tree.query(negative)).toThrow(RangeError);
    expect(() => tree.query(fractional)).toThrow(RangeError);
    expect(() => tree.query(0, pastEnd)).toThrow(RangeError);
    expect(() => tree.query(0, fractional)).toThrow(RangeError);
    // @ts-expect-error -- the range is reversed
    expect(() => tree.query(2, 1)).toThrow(RangeError);
    expect(() => tree.query(0, negative)).toThrow(RangeError);
    expect(() => tree.findEnd(pastEnd, () => true)).toThrow(RangeError);
    expect(() => tree.findEnd(negative, () => true)).toThrow(RangeError);
    expect(() => tree.findEnd(fractional, () => true)).toThrow(RangeError);

    const empty = SegmentTree.from([], Math.min, Infinity);
    const zero = asNumber(0);

    expect(() => empty.get(zero)).toThrow(RangeError);
    expect(() => empty.set(zero, 1)).toThrow(RangeError);
    expect(empty.findEnd(0, () => true)).toBe(0);
  });

  it("accepts validated branded bounds", () => {
    const tree = SegmentTree.from([1, 2, 3], (left, right) => left + right, 0);
    const index = checkedBrandIndex(1);
    const start = checkedBrandIndex(0);
    const end = checkedBrandIndex(2);

    expectTypeOf(tree.get(index)).toEqualTypeOf<number>();
    expectTypeOf(tree.query(start)).toEqualTypeOf<number>();
    expectTypeOf(tree.query(start, end)).toEqualTypeOf<number>();
    expectTypeOf(tree.findEnd(start, () => true)).toEqualTypeOf<number>();

    expect(tree.get(index)).toBe(2);
    expect(tree.query(start, end)).toBe(3);
    expect(tree.findEnd(start, () => true)).toBe(3);

    expectTypeOf(tree.set(index, 4)).toEqualTypeOf<typeof tree>();

    expect(tree.set(index, 4).get(index)).toBe(4);
    expect(tree.query(start, end)).toBe(5);
  });
});
