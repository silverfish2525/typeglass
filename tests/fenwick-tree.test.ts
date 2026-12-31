import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { FenwickTree } from "../src/mutable/fenwick-tree";

const createRandom = (seed: number): (() => number) => {
  let state = Math.abs(seed) % 2_147_483_647;

  if (state === 0) {
    state = 1;
  }

  return () => {
    state = (state * 48_271) % 2_147_483_647;

    return state / 2_147_483_647;
  };
};

const randomInt = (random: () => number, bound: number): number => Math.floor(random() * bound);

const numberValue = (value: number): number => value;

type BrandIndex = number & { readonly index: unique symbol };

const isBrandIndex = (value: number): value is BrandIndex =>
  Number.isInteger(value) && value >= 0 && value <= 3;

const checkedBrandIndex = (value: number): BrandIndex => {
  if (!isBrandIndex(value)) {
    throw new RangeError("Invalid index");
  }

  return value;
};

const addModel = (values: number[], index: number, delta: number): void => {
  values[index] = (values[index] ?? 0) + delta;
};

const naiveSum = (values: readonly number[], start: number, end: number): number => {
  let total = 0;

  for (let index = start; index < end; index += 1) {
    total += values[index] ?? 0;
  }

  return total;
};

const naiveLowerBound = (values: readonly number[], target: number): number => {
  if (!(target > 0)) {
    return 0;
  }

  let total = 0;

  for (let index = 0; index < values.length; index += 1) {
    total += values[index] ?? 0;

    if (total >= target) {
      return index + 1;
    }
  }

  return values.length + 1;
};

const naiveInversions = (values: readonly number[]): number => {
  let count = 0;

  for (let left = 0; left < values.length; left += 1) {
    for (let right = left + 1; right < values.length; right += 1) {
      if ((values[left] ?? 0) > (values[right] ?? 0)) {
        count += 1;
      }
    }
  }

  return count;
};

const fenwickInversions = (values: readonly number[]): number => {
  const sorted = values.toSorted((left, right) => left - right);
  const unique = sorted.filter((value, index) => index === 0 || value !== (sorted[index - 1] ?? 0));
  const ranks = new Map<number, number>();

  for (let index = 0; index < unique.length; index += 1) {
    ranks.set(unique[index] ?? 0, index);
  }

  const tree = FenwickTree.zeros(unique.length);
  let count = 0;
  let seen = 0;

  for (const value of values) {
    const rank = ranks.get(value) ?? 0;

    count += seen - tree.prefix(rank + 1);
    tree.add(rank, 1);
    seen += 1;
  }

  return count;
};

/** Check every range and target at once, because an assertion costs more than a query. */
const wrongAnswers = (tree: FenwickTree, values: readonly number[]): readonly string[] => {
  const size = values.length;
  const wrong: string[] = [];

  for (let start = 0; start <= size; start += 1) {
    let expected = 0;

    for (let end = start; end <= size; end += 1) {
      if (tree.sum(start, end) !== expected) {
        wrong.push(`${start}..${end}`);
      }

      expected += values[end] ?? 0;
    }

    if (tree.sum(start) !== expected) {
      wrong.push(`${start}..`);
    }
  }

  for (let target = -2; target <= naiveSum(values, 0, size) + 2; target += 1) {
    if (tree.lowerBound(target) !== naiveLowerBound(values, target)) {
      wrong.push(`lowerBound ${target}`);
    }
  }

  return wrong;
};

const allSumsSafe = (items: readonly number[]): boolean => {
  for (const item of items) {
    if (!Number.isSafeInteger(item)) {
      return false;
    }
  }

  for (let start = 0; start < items.length; start += 1) {
    let total = 0;

    for (let end = start; end < items.length; end += 1) {
      total += items[end] ?? 0;

      if (!Number.isSafeInteger(total)) {
        return false;
      }
    }
  }

  return true;
};

const checkHighTree = (
  tree: FenwickTree,
  values: readonly number[],
  label: string,
  failures: string[]
): void => {
  const size = values.length;

  for (let position = 0; position < size; position += 1) {
    if (!Object.is(tree.get(position), values[position])) {
      failures.push(`${label} slot ${position}`);
    }

    if (!Object.is(tree.prefix(position + 1), naiveSum(values, 0, position + 1))) {
      failures.push(`${label} prefix ${position + 1}`);
    }
  }

  if (!Object.is(tree.sum(), naiveSum(values, 0, size))) {
    failures.push(`${label} total`);
  }

  for (let start = 0; start <= size; start += 1) {
    for (let end = start; end <= size; end += 1) {
      if (!Object.is(tree.sum(start, end), naiveSum(values, start, end))) {
        failures.push(`${label} range ${start}..${end}`);
      }
    }
  }
};

const safeHighSetFailures = (): string[] => {
  const failures: string[] = [];
  const maximum = Number.MAX_SAFE_INTEGER;
  const base = maximum - 2000;

  for (let trial = 0; trial < 40; trial += 1) {
    const random = createRandom(9182 + trial);
    const size = 1 + randomInt(random, 6);
    const values: number[] = [];

    for (let index = 0; index < size; index += 1) {
      values.push(
        index % 2 === 0
          ? base - randomInt(random, 100)
          : -(base - randomInt(random, 100)) + randomInt(random, 101) - 50
      );
    }

    if (!allSumsSafe(values)) {
      failures.push(`trial ${trial}: initial sums are not safe`);
    }

    const tree = FenwickTree.from(values);

    for (let step = 0; step < 20; step += 1) {
      const index = randomInt(random, size);

      const choices = [
        base - randomInt(random, 500),
        -(base - randomInt(random, 500)),
        randomInt(random, 101) - 50,
      ];

      const value = choices[randomInt(random, choices.length)] ?? 0;
      const candidate = [...values];

      candidate[index] = value;

      if (!allSumsSafe(candidate)) {
        continue;
      }

      values[index] = value;
      tree.set(index, value);
      checkHighTree(tree, values, `trial ${trial} step ${step}`, failures);
    }
  }

  return failures;
};

describe("fenwick tree", () => {
  it("keeps literal sizes for readonly tuples and widens mutable or dynamic inputs", () => {
    const empty = FenwickTree.zeros(0);
    const fixed = FenwickTree.zeros(4);
    const fromTuple = FenwickTree.from([1, 2, 3]);
    const mutable = [1, 2, 3];
    const fromMutable = FenwickTree.from(mutable);
    const dynamicInput: readonly number[] = [1, 2, 3];
    const fromDynamic = FenwickTree.from(dynamicInput);
    const dynamicSize = numberValue(4);
    const fromSize = FenwickTree.zeros(dynamicSize);

    expectTypeOf(empty).toEqualTypeOf<FenwickTree<0>>();
    expectTypeOf(empty.size).toEqualTypeOf<0>();
    expectTypeOf(fixed).toEqualTypeOf<FenwickTree<4>>();
    expectTypeOf(fixed.size).toEqualTypeOf<4>();
    expectTypeOf(fromTuple).toEqualTypeOf<FenwickTree<3>>();
    expectTypeOf(fromTuple.size).toEqualTypeOf<3>();
    expectTypeOf(fromMutable).toEqualTypeOf<FenwickTree>();
    expectTypeOf(fromMutable.size).toEqualTypeOf<number>();
    expectTypeOf(fromDynamic).toEqualTypeOf<FenwickTree>();
    expectTypeOf(fromSize).toEqualTypeOf<FenwickTree>();
    expectTypeOf(FenwickTree.zeros(0).sum()).toEqualTypeOf<number>();
    expectTypeOf(fixed.add(0, 1)).toEqualTypeOf<FenwickTree<4>>();
    expectTypeOf(fixed.set(0, 1)).toEqualTypeOf<FenwickTree<4>>();

    expect([empty.size, fixed.size, fromTuple.size, fromMutable.size]).toStrictEqual([0, 4, 3, 3]);
  });

  it("never treats any as a literal", () => {
    // oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any.
    const anyArray: any = [1, 2, 3];
    // oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any.
    const anySize: any = 4;

    expectTypeOf(FenwickTree.from(anyArray)).toEqualTypeOf<FenwickTree>();
    expectTypeOf(FenwickTree.zeros(anySize)).toEqualTypeOf<FenwickTree>();

    expect(FenwickTree.from(anyArray).sum()).toBe(6);
    expect(FenwickTree.zeros(anySize).size).toBe(4);
  });

  it("rejects invalid literal sizes, indices, and boundaries at compile time", () => {
    // @ts-expect-error -- Negative size.
    expect(() => FenwickTree.zeros(-1)).toThrow(RangeError);
    // @ts-expect-error -- Fractional size.
    expect(() => FenwickTree.zeros(1.5)).toThrow(RangeError);
    // @ts-expect-error -- Unsafe size literal.
    expect(() => FenwickTree.zeros(9_007_199_254_740_992)).toThrow(RangeError);

    const tree = FenwickTree.from([1, 2, 3]);

    // @ts-expect-error -- Negative literal index.
    expect(() => tree.get(-1)).toThrow(RangeError);
    // @ts-expect-error -- Fractional literal index.
    expect(() => tree.get(0.5)).toThrow(RangeError);
    // @ts-expect-error -- Literal index equal to size.
    expect(() => tree.get(3)).toThrow(RangeError);
    // @ts-expect-error -- Literal index above size.
    expect(() => tree.add(4, 1)).toThrow(RangeError);
    // @ts-expect-error -- Literal index on an empty tree.
    expect(() => FenwickTree.zeros(0).set(0, 1)).toThrow(RangeError);
    // @ts-expect-error -- Negative literal boundary.
    expect(() => tree.prefix(-1)).toThrow(RangeError);
    // @ts-expect-error -- Literal boundary above size.
    expect(() => tree.prefix(4)).toThrow(RangeError);
    // @ts-expect-error -- Negative literal start.
    expect(() => tree.sum(-1)).toThrow(RangeError);
    // @ts-expect-error -- Literal end above size.
    expect(() => tree.sum(0, 4)).toThrow(RangeError);
    // @ts-expect-error -- Reversed literal range.
    expect(() => tree.sum(2, 1)).toThrow(RangeError);
  });

  it("handles an empty tree", () => {
    const tree = FenwickTree.zeros(0);

    expect(tree.size).toBe(0);
    expect(tree.sum()).toBe(0);
    expect(tree.sum(0, 0)).toBe(0);
    expect(tree.prefix(0)).toBe(0);
    expect(tree.lowerBound(1)).toBe(1);
    expect(tree.lowerBound(0)).toBe(0);
    expect(FenwickTree.from([]).size).toBe(0);
    expect(FenwickTree.from([]).sum()).toBe(0);
    expect(() => {
      Reflect.construct(FenwickTree, []);
    }).toThrow(TypeError);
  });

  it("validates dynamic inputs at runtime", () => {
    const negative = numberValue(-1);
    const fractional = numberValue(2.5);
    const notANumber = Number.NaN;
    const infinite = Number.POSITIVE_INFINITY;
    const huge = Number.MAX_SAFE_INTEGER;
    const tooLarge = numberValue(4);
    const start = numberValue(2);
    const end = numberValue(1);

    expect(() => FenwickTree.zeros(negative)).toThrow(RangeError);
    expect(() => FenwickTree.zeros(fractional)).toThrow(RangeError);
    expect(() => FenwickTree.zeros(notANumber)).toThrow(RangeError);
    expect(() => FenwickTree.zeros(infinite)).toThrow(RangeError);
    expect(() => FenwickTree.zeros(huge)).toThrow(RangeError);
    // @ts-expect-error -- Non-array input at runtime.
    expect(() => FenwickTree.from(null)).toThrow(TypeError);
    // @ts-expect-error -- Non-number slot at runtime.
    expect(() => FenwickTree.from([1, "two"])).toThrow(TypeError);

    const tree = FenwickTree.zeros(3);

    expect(() => tree.get(negative)).toThrow(RangeError);
    expect(() => tree.get(fractional)).toThrow(RangeError);
    expect(() => tree.get(tooLarge)).toThrow(RangeError);
    expect(() => tree.add(negative, 1)).toThrow(RangeError);
    expect(() => tree.set(tooLarge, 1)).toThrow(RangeError);
    expect(() => tree.prefix(negative)).toThrow(RangeError);
    expect(() => tree.prefix(fractional)).toThrow(RangeError);
    expect(() => tree.prefix(tooLarge)).toThrow(RangeError);
    expect(() => tree.sum(negative)).toThrow(RangeError);
    expect(() => tree.sum(fractional)).toThrow(RangeError);
    expect(() => tree.sum(0, tooLarge)).toThrow(RangeError);
    expect(() => tree.sum(start, end)).toThrow(RangeError);
  });

  it("matches a plain array for sizes 0..130 across updates, ranges, and lowerBound", () => {
    for (let size = 0; size <= 130; size += 1) {
      const random = createRandom(size * 7919 + 17);
      const values: number[] = [];

      for (let index = 0; index < size; index += 1) {
        values.push((index * 13 + size * 3) % 11);
      }

      const tree = FenwickTree.from(values);

      expect(tree.size).toBe(size);

      for (let index = 0; index < size; index += 1) {
        expect(tree.get(index)).toBe(values[index]);
        expect(tree.prefix(index)).toBe(naiveSum(values, 0, index));
      }

      expect(tree.prefix(size)).toBe(naiveSum(values, 0, size));
      expect(tree.sum()).toBe(naiveSum(values, 0, size));

      expect(wrongAnswers(tree, values)).toStrictEqual([]);

      const total = naiveSum(values, 0, size);

      expect(tree.lowerBound(Number.NaN)).toBe(0);

      const steps = Math.min(size, 6);

      for (let step = 0; step < steps; step += 1) {
        const index = randomInt(random, size);
        const delta = randomInt(random, 6);

        addModel(values, index, delta);

        expect(tree.add(index, delta)).toBe(tree);
        expect(tree.get(index)).toBe(values[index]);
        expect(tree.sum()).toBe(naiveSum(values, 0, size));

        const rangeStart = randomInt(random, size + 1);
        const rangeEnd = rangeStart + randomInt(random, size - rangeStart + 1);

        expect(tree.sum(rangeStart, rangeEnd)).toBe(naiveSum(values, rangeStart, rangeEnd));

        const nextTotal = naiveSum(values, 0, size);

        for (const target of [
          0,
          1,
          total + 1,
          nextTotal + 1,
          randomInt(random, nextTotal + 2) - 1,
        ]) {
          expect(tree.lowerBound(target)).toBe(naiveLowerBound(values, target));
        }
      }

      for (let step = 0; step < steps; step += 1) {
        const index = randomInt(random, size);
        const value = randomInt(random, 21);

        values[index] = value;

        expect(tree.set(index, value)).toBe(tree);
        expect(tree.get(index)).toBe(values[index]);
        expect(tree.sum()).toBe(naiveSum(values, 0, size));

        const rangeStart = randomInt(random, size + 1);
        const rangeEnd = rangeStart + randomInt(random, size - rangeStart + 1);

        expect(tree.sum(rangeStart, rangeEnd)).toBe(naiveSum(values, rangeStart, rangeEnd));

        const nextTotal = naiveSum(values, 0, size);

        for (const target of [
          0,
          1,
          total + 1,
          nextTotal + 1,
          randomInt(random, nextTotal + 2) - 1,
        ]) {
          expect(tree.lowerBound(target)).toBe(naiveLowerBound(values, target));
        }
      }
    }
  });

  it("keeps set exact when the difference of safe integers is not representable", () => {
    expect(FenwickTree.from([-Number.MAX_SAFE_INTEGER]).set(0, 2).get(0)).toBe(2);
    expect(FenwickTree.from([-Number.MAX_SAFE_INTEGER]).set(0, 2).sum()).toBe(2);
    expect(FenwickTree.from([Number.MAX_SAFE_INTEGER]).set(0, -2).get(0)).toBe(-2);
    expect(FenwickTree.from([Number.MAX_SAFE_INTEGER]).set(0, -2).sum()).toBe(-2);
  });

  it("matches a plain array for random sets near the safe integer limit", () => {
    expect(safeHighSetFailures()).toStrictEqual([]);
  });

  it("allows negative deltas and preserves exact safe integers", () => {
    const tree = FenwickTree.from([5, 0, 7]);

    tree.add(1, -4).set(2, 10);

    expect(tree.get(0)).toBe(5);
    expect(tree.get(1)).toBe(-4);
    expect(tree.get(2)).toBe(10);
    expect(tree.sum(0, 1)).toBe(5);
    expect(tree.sum(1, 3)).toBe(6);
    expect(tree.sum()).toBe(11);

    const big = FenwickTree.from([1_000_000_000_000, 2_000_000_000_000, 3_000_000_000_000]);

    expect(big.sum()).toBe(6_000_000_000_000);
    expect(big.get(1)).toBe(2_000_000_000_000);
  });

  it("lets NaN and infinities poison sums", () => {
    expect(Number.isNaN(FenwickTree.from([1, Number.NaN, 3]).sum())).toBe(true);
    expect(FenwickTree.from([1, Number.POSITIVE_INFINITY, 3]).sum()).toBe(Number.POSITIVE_INFINITY);
    expect(FenwickTree.from([1, Number.NEGATIVE_INFINITY, 3]).sum()).toBe(Number.NEGATIVE_INFINITY);
  });

  it("counts inversions like a naive count", () => {
    expect(fenwickInversions([])).toBe(0);
    expect(fenwickInversions([3, 1, 2])).toBe(2);
    expect(fenwickInversions([2, 2, 2])).toBe(0);
    expect(fenwickInversions([4, 3, 2, 1])).toBe(6);

    const random = createRandom(42);
    const values = Array.from({ length: 200 }, () => randomInt(random, 37));

    expect(fenwickInversions(values)).toBe(naiveInversions(values));
  });

  it("uses size + 1 when a target is never reached, including zero slots", () => {
    const tree = FenwickTree.from([0, 2, 0, 3]);

    expect(tree.lowerBound(1)).toBe(2);
    expect(tree.lowerBound(2)).toBe(2);
    expect(tree.lowerBound(5)).toBe(4);
    expect(tree.lowerBound(6)).toBe(5);
  });

  it("rejects sizes beyond 32-bit indexing", () => {
    expect(() => FenwickTree.zeros(2_147_483_648)).toThrow(RangeError);
  });

  it("accepts validated branded sizes and bounds", () => {
    const tree = FenwickTree.zeros(3);
    const index = checkedBrandIndex(1);
    const start = checkedBrandIndex(0);
    const end = checkedBrandIndex(2);

    expectTypeOf(tree.get(index)).toEqualTypeOf<number>();
    expectTypeOf(tree.set(index, 4)).toEqualTypeOf<typeof tree>();
    expectTypeOf(tree.add(index, 2)).toEqualTypeOf<typeof tree>();
    expectTypeOf(tree.sum(start, end)).toEqualTypeOf<number>();
    expectTypeOf(tree.sum(index)).toEqualTypeOf<number>();
    expectTypeOf(tree.prefix(end)).toEqualTypeOf<number>();

    expect(tree.set(index, 4).get(index)).toBe(4);
    expect(tree.add(index, 2).get(index)).toBe(6);
    expect(tree.sum(start, end)).toBe(6);
    expect(tree.prefix(end)).toBe(6);

    const sized = FenwickTree.zeros(checkedBrandIndex(3));

    expect(sized.size).toBe(3);
    expect(sized.get(checkedBrandIndex(2))).toBe(0);
  });
});
