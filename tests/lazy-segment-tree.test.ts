import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { LazySegmentTree } from "../src/mutable/lazy-segment-tree";

type BrandIndex = number & { readonly index: unique symbol };

const isBrandIndex = (value: number): value is BrandIndex =>
  Number.isInteger(value) && value >= 0 && value <= 3;

const checkedBrandIndex = (value: number): BrandIndex => {
  if (!isBrandIndex(value)) {
    throw new RangeError("Invalid index");
  }

  return value;
};

const addRules = {
  combine: (left: number, right: number): number => left + right,
  identity: 0,
  apply: (update: number, value: number, length: number): number => value + update * length,
  compose: (newer: number, older: number): number => newer + older,
};

const assignRules = {
  combine: (left: number, right: number): number => Math.max(left, right),
  identity: Number.NEGATIVE_INFINITY,
  apply: (update: number, _value: number, _length: number): number => update,
  compose: (newer: number, _older: number): number => newer,
};

const assignStringRules = {
  combine: (left: string, right: string): string => left + right,
  identity: "",
  apply: (update: string, _value: string, length: number): string => update.repeat(length),
  compose: (newer: string, _older: string): string => newer,
};

const identityValue: number | undefined = undefined;

const undefinedRules = {
  combine: (left: number | undefined, right: number | undefined): number | undefined => {
    if (left === undefined) {
      return right;
    }

    if (right === undefined) {
      return left;
    }

    return left + right;
  },
  identity: identityValue,
  apply: (update: number | undefined, _value: number | undefined, length: number) =>
    (update ?? -1) * length,
  compose: (newer: number | undefined, _older: number | undefined): number | undefined => newer,
};

const asNumber = (value: number): number => value;

const sizes = [0, 1, 2, 3, 31, 32, 33, 63, 64, 65];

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

const randomInt = (random: () => number, bound: number): number =>
  bound <= 0 ? 0 : Math.floor(random() * bound);

const wrongAnswers = (
  tree: LazySegmentTree<number, number>,
  values: readonly number[]
): readonly string[] => {
  const wrong: string[] = [];
  const size = values.length;

  for (let index = 0; index < size; index += 1) {
    if (tree.get(index) !== values[index]) {
      wrong.push(`get ${index}`);
    }
  }

  for (let start = 0; start <= size; start += 1) {
    let expected = 0;

    for (let end = start; end <= size; end += 1) {
      if (tree.query(start, end) !== expected) {
        wrong.push(`query ${start}..${end}`);
      }

      if (end < size) {
        expected += values[end] ?? 0;
      }
    }
  }

  if (tree.toArray().join(",") !== values.join(",")) {
    wrong.push("toArray");
  }

  if (tree.query() !== values.reduce((total, value) => total + value, 0)) {
    wrong.push("query all");
  }

  return wrong;
};

const paddingMismatches = (): readonly string[] => {
  const lengths: number[] = [];

  const countingRules = {
    combine: (left: number, right: number): number => left + right,
    identity: 0,
    apply: (update: number, value: number, length: number): number => {
      lengths.push(length);

      return value + update * length;
    },
    compose: (newer: number, older: number): number => newer + older,
  };

  const wrong: string[] = [];

  for (const size of sizes) {
    const tree = LazySegmentTree.from(
      Array.from({ length: size }, () => 1),
      countingRules
    );

    lengths.length = 0;
    tree.update(0, size, 2);

    const total = lengths.reduce((sum, length) => sum + length, 0);

    if (lengths.some((length) => length <= 0)) {
      wrong.push(`nonpositive ${size}`);
    }

    if (total !== size) {
      wrong.push(`sum ${size} ${total}`);
    }
  }

  return wrong;
};

const randomMismatches = (): readonly string[] => {
  const mismatches: string[] = [];

  for (const size of sizes) {
    const random = createRandom(size * 7919 + 17);
    const model: number[] = [];

    for (let index = 0; index < size; index += 1) {
      model.push(randomInt(random, 21) - 10);
    }

    const tree = LazySegmentTree.from(model, addRules);

    for (let step = 0; step < 60; step += 1) {
      const operation = randomInt(random, 4);

      if (operation === 0) {
        const start = randomInt(random, size + 1);
        const end = start + randomInt(random, size - start + 1);
        const delta = randomInt(random, 11) - 5;

        tree.update(start, end, delta);

        for (let index = start; index < end; index += 1) {
          model[index] = (model[index] ?? 0) + delta;
        }
      } else if (operation === 1 && size > 0) {
        const index = randomInt(random, size);
        const value = randomInt(random, 21) - 10;

        tree.set(index, value);
        model[index] = value;
      } else if (operation === 2) {
        const start = randomInt(random, size + 1);
        const end = start + randomInt(random, size - start + 1);
        let expected = 0;

        for (let index = start; index < end; index += 1) {
          expected += model[index] ?? 0;
        }

        if (tree.query(start, end) !== expected) {
          mismatches.push(`query ${size} ${start}..${end}`);
        }
      } else if (size > 0) {
        const index = randomInt(random, size);

        if (tree.get(index) !== model[index]) {
          mismatches.push(`get ${size} ${index}`);
        }
      }

      if (step % 10 === 0) {
        mismatches.push(...wrongAnswers(tree, model));
      }
    }

    mismatches.push(...wrongAnswers(tree, model));
  }

  return mismatches;
};

describe("lazy segment tree", () => {
  it("types sizes, widened values, updates, and literal ranges", () => {
    const fixed = LazySegmentTree.from([1, 2, 3], addRules);
    const fixedTuple: readonly [4, 5] = [4, 5];
    const fromTuple = LazySegmentTree.from(fixedTuple, addRules);
    const empty = LazySegmentTree.from([], addRules);
    const mutable = [1, 2, 3];
    const fromMutable = LazySegmentTree.from(mutable, addRules);
    const dynamicItems: readonly number[] = [7, 8];
    const fromDynamic = LazySegmentTree.from(dynamicItems, addRules);
    const words = LazySegmentTree.from(["a", "b"], assignStringRules);

    const inline = LazySegmentTree.from([1, 2], {
      combine: (left, right) => left + right,
      identity: 0,
      apply: (update, value, length) => value + update * length,
      compose: (newer, older) => newer + older,
    });

    expectTypeOf(fixed).toEqualTypeOf<LazySegmentTree<number, number, 3>>();
    expectTypeOf(fixed.size).toEqualTypeOf<3>();
    expectTypeOf(fixed.get(0)).toEqualTypeOf<number>();
    expectTypeOf(fixed.set(0, 4)).toEqualTypeOf<LazySegmentTree<number, number, 3>>();
    expectTypeOf(fixed.update(0, 1, 2)).toEqualTypeOf<LazySegmentTree<number, number, 3>>();
    expectTypeOf(fixed.query()).toEqualTypeOf<number>();
    expectTypeOf(fixed.query(0, 3)).toEqualTypeOf<number>();
    expectTypeOf(fixed.toArray()).toEqualTypeOf<readonly number[]>();
    expectTypeOf(fromTuple).toEqualTypeOf<LazySegmentTree<number, number, 2>>();
    expectTypeOf(empty).toEqualTypeOf<LazySegmentTree<number, number, 0>>();
    expectTypeOf(fromMutable).toEqualTypeOf<LazySegmentTree<number, number>>();
    expectTypeOf(fromMutable.size).toEqualTypeOf<number>();
    expectTypeOf(fromDynamic).toEqualTypeOf<LazySegmentTree<number, number>>();
    expectTypeOf(words).toEqualTypeOf<LazySegmentTree<string, string, 2>>();
    expectTypeOf(inline).toEqualTypeOf<LazySegmentTree<number, number, 2>>();
    expectTypeOf(empty.query()).toEqualTypeOf<number>();

    expect([fixed.size, fromTuple.size, empty.size, fromMutable.size]).toStrictEqual([3, 2, 0, 3]);
  });

  it("never treats any as a literal index", () => {
    const tree = LazySegmentTree.from([1, 2, 3], addRules);
    // oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any index.
    const anyIndex: any = 1;

    expectTypeOf(tree.get(anyIndex)).toEqualTypeOf<number>();
    expectTypeOf(tree.query(anyIndex, anyIndex)).toEqualTypeOf<number>();

    expect(tree.get(anyIndex)).toBe(2);
    expect(tree.query(anyIndex, anyIndex)).toBe(0);
    expect(tree.set(anyIndex, 5).get(1)).toBe(5);
  });

  it("rejects invalid literal indices and ranges at compile time", () => {
    const tree = LazySegmentTree.from([1, 2, 3], addRules);

    // @ts-expect-error -- literal index is outside the fixed size.
    expect(() => tree.get(3)).toThrow(RangeError);
    // @ts-expect-error -- negative literal index is invalid.
    expect(() => tree.get(-1)).toThrow(RangeError);
    // @ts-expect-error -- fractional literal index is invalid.
    expect(() => tree.get(0.5)).toThrow(RangeError);
    // @ts-expect-error -- literal index is outside the fixed size.
    expect(() => tree.set(3, 0)).toThrow(RangeError);
    // @ts-expect-error -- query end is past the fixed size.
    expect(() => tree.query(0, 4)).toThrow(RangeError);
    // @ts-expect-error -- query start is past the fixed size.
    expect(() => tree.query(4)).toThrow(RangeError);
    // @ts-expect-error -- update end is past the fixed size.
    expect(() => tree.update(0, 4, 1)).toThrow(RangeError);
    // @ts-expect-error -- update start is negative.
    expect(() => tree.update(-1, 2, 1)).toThrow(RangeError);
    // @ts-expect-error -- empty tree has no valid literal index.
    expect(() => LazySegmentTree.from([], addRules).get(0)).toThrow(RangeError);
    // @ts-expect-error -- values must match the widened item type.
    expect(() => tree.set(0, "x")).not.toThrow();
    // @ts-expect-error -- identity must match the item type.
    expect(() => LazySegmentTree.from([1, 2], { ...addRules, identity: "" })).not.toThrow();
  });

  it("adds ranges, answers empty, full, and one-item ranges, and handles padding", () => {
    const tree = LazySegmentTree.from([1, 2, 3, 4], addRules);

    expect(tree.query()).toBe(10);
    expect(tree.query(0)).toBe(10);
    expect(tree.query(0, 4)).toBe(10);
    expect(tree.query(2, 2)).toBe(0);
    expect(tree.query(4)).toBe(0);
    expect(tree.update(1, 3, 5)).toBe(tree);
    expect(tree.query()).toBe(20);
    expect(tree.query(1, 2)).toBe(7);
    expect(tree.query(2, 3)).toBe(8);
    expect(tree.update(2, 2, 99)).toBe(tree);
    expect(tree.query()).toBe(20);
    expect(tree.toArray()).toStrictEqual([1, 7, 8, 4]);

    const empty = LazySegmentTree.from([], addRules);

    expect(empty.size).toBe(0);
    expect(empty.query()).toBe(0);
    expect(empty.query(0, 0)).toBe(0);
    expect(empty.update(0, 0, 3)).toBe(empty);
    expect(empty.toArray()).toStrictEqual([]);
    expect(Object.isFrozen(empty.toArray())).toBe(true);
  });

  it("passes only positive real-item lengths to apply", () => {
    expect(paddingMismatches()).toStrictEqual([]);
  });

  it("assigns ranges for max and respects newer updates", () => {
    const first = LazySegmentTree.from([1, 2, 3, 4, 5], assignRules);

    first.update(0, 5, 10);
    first.update(2, 3, 100);

    expect(first.toArray()).toStrictEqual([10, 10, 100, 10, 10]);
    expect(first.query(0, 5)).toBe(100);
    expect(first.query(2, 3)).toBe(100);
    expect(first.query(0, 2)).toBe(10);

    const second = LazySegmentTree.from([1, 2, 3, 4, 5], assignRules);

    second.update(2, 3, 100);
    second.update(0, 5, 10);

    expect(second.toArray()).toStrictEqual([10, 10, 10, 10, 10]);
    expect(second.query()).toBe(10);
    expect(second.get(2)).toBe(10);
  });

  it("keeps left-to-right order for noncommutative string concatenation", () => {
    const words = LazySegmentTree.from(["a", "b", "c", "d"], assignStringRules);

    words.update(1, 3, "xy");

    expect(words.toArray()).toStrictEqual(["a", "xy", "xy", "d"]);
    expect(words.query(0, 4)).toBe("axyxyd");
    expect(words.query(1, 3)).toBe("xyxy");
    expect(words.query(0, 2)).toBe("axy");

    const opposite = LazySegmentTree.from(["a", "b", "c", "d"], assignStringRules);

    opposite.update(0, 2, "xy");

    expect(opposite.query(0, 4)).toBe("xyxycd");
    expect(opposite.query(0, 4)).not.toBe(words.query(0, 4));
  });

  it("supports stored undefined values and stored undefined updates", () => {
    const items: (number | undefined)[] = [undefined, 2, undefined];
    const tree = LazySegmentTree.from(items, undefinedRules);

    expect(tree.size).toBe(3);
    expect(tree.get(0)).toBeUndefined();
    expect(tree.query(0, 3)).toBe(2);
    expect(tree.toArray()).toStrictEqual([undefined, 2, undefined]);
    expect(tree.update(0, 2, undefined)).toBe(tree);
    expect(tree.get(0)).toBe(-1);
    expect(tree.get(1)).toBe(-1);
    expect(tree.get(2)).toBeUndefined();
    expect(tree.query(0, 3)).toBe(-2);
    expect(tree.update(1, 3, undefined).query()).toBe(-3);
    expect(tree.toArray()).toStrictEqual([-1, -1, -1]);
    expect(tree.set(0, undefined).get(0)).toBeUndefined();
    expect(tree.toArray()).toStrictEqual([undefined, -1, -1]);
    expect(tree.update(0, 3, 7).toArray()).toStrictEqual([7, 7, 7]);
    expect(items).toStrictEqual([undefined, 2, undefined]);
  });

  it("matches a plain array across random updates and sizes", () => {
    expect(randomMismatches()).toStrictEqual([]);
  });

  it("validates dynamic bounds, snapshots input, and freezes arrays", () => {
    const tree = LazySegmentTree.from([1, 2, 3], addRules);
    const negative = asNumber(-1);
    const past = asNumber(3);
    const fractional = asNumber(0.5);
    const beyond = asNumber(4);
    const notANumber = Number.NaN;

    expect(() => tree.get(negative)).toThrow(RangeError);
    expect(() => tree.get(past)).toThrow(RangeError);
    expect(() => tree.get(fractional)).toThrow(RangeError);
    expect(() => tree.get(notANumber)).toThrow(RangeError);
    expect(() => tree.set(negative, 0)).toThrow(RangeError);
    expect(() => tree.set(past, 0)).toThrow(RangeError);
    expect(() => tree.set(fractional, 0)).toThrow(RangeError);
    expect(() => tree.set(notANumber, 0)).toThrow(RangeError);
    expect(() => tree.query(negative)).toThrow(RangeError);
    expect(() => tree.query(fractional)).toThrow(RangeError);
    expect(() => tree.query(notANumber)).toThrow(RangeError);
    expect(() => tree.query(0, beyond)).toThrow(RangeError);
    expect(() => tree.query(0, fractional)).toThrow(RangeError);
    expect(() => tree.query(0, notANumber)).toThrow(RangeError);
    // @ts-expect-error -- the range is reversed
    expect(() => tree.query(2, 1)).toThrow(RangeError);
    expect(() => tree.update(negative, 2, 1)).toThrow(RangeError);
    expect(() => tree.update(0, beyond, 1)).toThrow(RangeError);
    expect(() => tree.update(0, fractional, 1)).toThrow(RangeError);
    expect(() => tree.update(0, notANumber, 1)).toThrow(RangeError);
    // @ts-expect-error -- the range is reversed
    expect(() => tree.update(2, 1, 1)).toThrow(RangeError);
    expect(() => {
      Reflect.construct(LazySegmentTree, []);
    }).toThrow(TypeError);

    const source = [1, 2, 3];

    tree.update(0, 3, 1);

    expect(source).toStrictEqual([1, 2, 3]);
    expect(tree.toArray()).toStrictEqual([2, 3, 4]);
    expect(Object.isFrozen(tree.toArray())).toBe(true);
  });

  it("accepts validated branded bounds", () => {
    const tree = LazySegmentTree.from([1, 2, 3], addRules);
    const index = checkedBrandIndex(1);
    const start = checkedBrandIndex(0);
    const end = checkedBrandIndex(2);

    expectTypeOf(tree.get(index)).toEqualTypeOf<number>();
    expectTypeOf(tree.query(start)).toEqualTypeOf<number>();
    expectTypeOf(tree.query(start, end)).toEqualTypeOf<number>();

    expect(tree.get(index)).toBe(2);
    expect(tree.query(start, end)).toBe(3);
    expect(tree.set(index, 4).get(index)).toBe(4);
    expect(tree.update(start, end, 1).query(start, end)).toBe(7);

    expectTypeOf(tree.set(index, 4)).toEqualTypeOf<typeof tree>();
    expectTypeOf(tree.update(start, end, 1)).toEqualTypeOf<typeof tree>();
  });
});
