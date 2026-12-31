import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { BitSet } from "../src/mutable/bit-set";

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

const ascending = (values: Iterable<number>): readonly number[] =>
  [...values].toSorted((left, right) => left - right);

const checkEmptyAndFill = (size: number, mismatches: string[]): void => {
  const bits = BitSet.empty(size);
  const members = Array.from({ length: size }, (_, index) => index);

  if (bits.size !== size || bits.count !== 0) {
    mismatches.push(`empty ${String(size)}`);
  }

  if (bits.has(0) || bits.next(0) !== undefined || [...bits].length > 0) {
    mismatches.push(`empty read ${String(size)}`);
  }

  bits.fill();

  const full = BitSet.from(size, members);

  if (bits.count !== size) {
    mismatches.push(`fill count ${String(size)}`);
  }

  if (ascending(bits).join(",") !== members.join(",")) {
    mismatches.push(`fill iterate ${String(size)}`);
  }

  if (!bits.isSubsetOf(full) || !bits.equals(full)) {
    mismatches.push(`fill bits ${String(size)}`);
  }

  if (size > 0 && (bits.next(0) !== 0 || bits.next(size - 1) !== size - 1)) {
    mismatches.push(`fill next ${String(size)}`);
  }

  bits.clear();

  if (bits.count !== 0 || bits.next(0) !== undefined || [...bits].length > 0) {
    mismatches.push(`clear ${String(size)}`);
  }

  if (size > 0) {
    const last = size - 1;

    bits.add(last);

    if (bits.count !== 1 || !bits.has(last) || bits.next(0) !== last) {
      mismatches.push(`last ${String(size)}`);
    }
  }
};

const boundaryMismatches = (): readonly string[] => {
  const mismatches: string[] = [];

  for (const size of sizes) {
    checkEmptyAndFill(size, mismatches);
  }

  return mismatches;
};

const liveIterationSeen = (): readonly number[] => {
  const bits = BitSet.from(10, [1, 5]);
  const seen: number[] = [];

  for (const member of bits) {
    seen.push(member);

    if (member === 1) {
      bits.add(4);
      bits.delete(5);
      bits.add(7);
    }
  }

  return seen;
};

const verifyBits = (
  bits: BitSet,
  model: ReadonlySet<number>,
  size: number,
  label: string,
  mismatches: string[]
): void => {
  const expected = [...model].toSorted((left, right) => left - right);
  const actual = [...bits];

  if (bits.size !== size) {
    mismatches.push(`${label} size ${String(size)}`);
  }

  if (bits.count !== model.size) {
    mismatches.push(`${label} count ${String(size)}`);
  }

  if (actual.join(",") !== expected.join(",")) {
    mismatches.push(`${label} members ${String(size)}`);
  }
};

const randomPointOperation = (
  bits: BitSet,
  model: Set<number>,
  size: number,
  operation: number,
  random: () => number,
  mismatches: string[]
): void => {
  if (operation === 0 && size > 0) {
    const index = randomInt(random, size);

    bits.add(index);
    model.add(index);
  } else if (operation === 1 && size > 0) {
    const index = randomInt(random, size);
    const changed = bits.delete(index);
    const existed = model.delete(index);

    if (changed !== existed) {
      mismatches.push(`delete result ${String(size)} ${String(index)}`);
    }
  } else if (operation === 2 && size > 0) {
    const index = randomInt(random, size);

    bits.toggle(index);

    if (model.has(index)) {
      model.delete(index);
    } else {
      model.add(index);
    }
  } else if (operation === 3) {
    bits.clear();
    model.clear();
  } else if (operation === 4) {
    bits.fill();
    model.clear();

    for (let index = 0; index < size; index += 1) {
      model.add(index);
    }
  } else if (operation === 5) {
    const from = randomInt(random, size + 1);
    const expected = ascending(model).find((value) => value >= from);

    if (bits.next(from) !== expected) {
      mismatches.push(`next ${String(size)} ${String(from)}`);
    }
  } else if (operation === 6 && size > 0) {
    const index = randomInt(random, size);

    if (bits.has(index) !== model.has(index)) {
      mismatches.push(`has ${String(size)} ${String(index)}`);
    }
  }
};

const randomSetOperation = (
  bits: BitSet,
  model: Set<number>,
  size: number,
  random: () => number
): void => {
  const members = Array.from({ length: randomInt(random, size + 1) }, () =>
    randomInt(random, size)
  );

  const other = BitSet.from(size, members);
  const otherModel = new Set(members);
  const kind = randomInt(random, 4);

  if (kind === 0) {
    bits.unionWith(other);

    for (const value of otherModel) {
      model.add(value);
    }
  } else if (kind === 1) {
    bits.intersectWith(other);

    for (const value of model) {
      if (!otherModel.has(value)) {
        model.delete(value);
      }
    }
  } else if (kind === 2) {
    bits.differenceWith(other);

    for (const value of otherModel) {
      model.delete(value);
    }
  } else {
    bits.symmetricDifferenceWith(other);

    for (const value of otherModel) {
      if (model.has(value)) {
        model.delete(value);
      } else {
        model.add(value);
      }
    }
  }
};

const randomMismatches = (): readonly string[] => {
  const mismatches: string[] = [];

  for (const size of sizes) {
    const random = createRandom(size * 7919 + 31);
    const bits = BitSet.empty(size);
    const model = new Set<number>();

    for (let step = 0; step < 80; step += 1) {
      const operation = randomInt(random, 8);

      if (operation === 7) {
        randomSetOperation(bits, model, size, random);
      } else {
        randomPointOperation(bits, model, size, operation, random, mismatches);
      }

      verifyBits(bits, model, size, `step ${String(step)}`, mismatches);
    }

    verifyBits(bits, model, size, "final", mismatches);
  }

  return mismatches;
};

describe("bit set", () => {
  it("types sizes, indexes, counts, and set operations", () => {
    const bits = BitSet.from(5, [1, 3]);
    const empty = BitSet.empty(0);
    const family: readonly BitSet[] = [bits, empty];
    const dynamicSize = asNumber(4);
    const dynamic = BitSet.empty(dynamicSize);

    expect([bits.size, bits.count, empty.size, dynamic.size]).toStrictEqual([5, 2, 0, 4]);

    expectTypeOf(bits).toEqualTypeOf<BitSet<5>>();
    expectTypeOf(bits.size).toEqualTypeOf<5>();
    expectTypeOf(bits.count).toEqualTypeOf<number>();
    expectTypeOf(bits.has(0)).toEqualTypeOf<boolean>();
    expectTypeOf(bits.add(0)).toEqualTypeOf<BitSet<5>>();
    expectTypeOf(bits.delete(0)).toEqualTypeOf<boolean>();
    expectTypeOf(bits.toggle(0)).toEqualTypeOf<BitSet<5>>();
    expectTypeOf(bits.clear()).toBeVoid();
    expectTypeOf(bits.fill()).toBeVoid();
    expectTypeOf(bits.next(0)).toEqualTypeOf<number | undefined>();
    expectTypeOf(bits.unionWith(bits)).toEqualTypeOf<BitSet<5>>();
    expectTypeOf(bits.intersectWith(bits)).toEqualTypeOf<BitSet<5>>();
    expectTypeOf(bits.differenceWith(bits)).toEqualTypeOf<BitSet<5>>();
    expectTypeOf(bits.symmetricDifferenceWith(bits)).toEqualTypeOf<BitSet<5>>();
    expectTypeOf(bits.isSubsetOf(bits)).toEqualTypeOf<boolean>();
    expectTypeOf(bits.intersects(bits)).toEqualTypeOf<boolean>();
    expectTypeOf(bits.equals(bits)).toEqualTypeOf<boolean>();
    expectTypeOf(bits.clone()).toEqualTypeOf<BitSet<5>>();
    expectTypeOf(empty).toEqualTypeOf<BitSet<0>>();
    expectTypeOf(empty.size).toEqualTypeOf<0>();
    expectTypeOf(dynamic).toEqualTypeOf<BitSet>();
    expectTypeOf(dynamic.size).toEqualTypeOf<number>();
    expectTypeOf(family).toEqualTypeOf<readonly BitSet[]>();
  });

  it("never treats any as a literal size or index", () => {
    const bits = BitSet.from(4, [1]);
    // oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any size.
    const anySize: any = 4;
    // oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any index.
    const anyIndex: any = 2;

    expect([bits.has(anyIndex), bits.add(anyIndex).count, bits.next(anyIndex)]).toStrictEqual([
      false,
      2,
      2,
    ]);

    expectTypeOf(BitSet.empty(anySize)).toEqualTypeOf<BitSet>();
    expectTypeOf(BitSet.from(anySize, [1])).toEqualTypeOf<BitSet>();
    expectTypeOf(bits.has(anyIndex)).toEqualTypeOf<boolean>();
    expectTypeOf(bits.add(anyIndex)).toEqualTypeOf<BitSet<4>>();
    expectTypeOf(bits.next(anyIndex)).toEqualTypeOf<number | undefined>();
  });

  it("rejects invalid literal sizes and indexes at compile time", () => {
    const bits = BitSet.from(5, [1, 3]);

    // @ts-expect-error -- literal index is outside the fixed size.
    expect(bits.has(5)).toBe(false);
    // @ts-expect-error -- negative literal index is invalid.
    expect(bits.has(-1)).toBe(false);
    // @ts-expect-error -- fractional literal index is invalid.
    expect(bits.has(0.5)).toBe(false);
    // @ts-expect-error -- literal index is outside the fixed size.
    expect(() => bits.add(5)).toThrow(RangeError);
    // @ts-expect-error -- negative literal index is invalid.
    expect(() => bits.delete(-1)).toThrow(RangeError);
    // @ts-expect-error -- fractional literal index is invalid.
    expect(() => bits.toggle(0.5)).toThrow(RangeError);
    // @ts-expect-error -- literal boundary is past the fixed size.
    expect(() => bits.next(6)).toThrow(RangeError);
    // @ts-expect-error -- negative literal boundary is invalid.
    expect(() => bits.next(-1)).toThrow(RangeError);
    // @ts-expect-error -- empty set has no valid literal slot.
    expect(() => BitSet.empty(0).add(0)).toThrow(RangeError);
    // @ts-expect-error -- negative literal size is invalid.
    expect(() => BitSet.empty(-1)).toThrow(RangeError);
    // @ts-expect-error -- fractional literal size is invalid.
    expect(() => BitSet.empty(1.5)).toThrow(RangeError);
    // @ts-expect-error -- unsafe literal size is invalid.
    expect(() => BitSet.empty(9_007_199_254_740_992)).toThrow(RangeError);
  });

  it("handles sizes across word boundaries including bit 31", () => {
    const bits = BitSet.empty(33);

    expect(bits.add(31)).toBe(bits);
    expect(bits.count).toBe(1);
    expect(bits.has(31)).toBe(true);
    expect(bits.next(0)).toBe(31);
    expect(bits.next(31)).toBe(31);
    expect(bits.add(32).count).toBe(2);
    expect(bits.next(32)).toBe(32);
    expect(bits.delete(31)).toBe(true);
    expect(bits.delete(31)).toBe(false);
    expect(bits.count).toBe(1);
    expect(bits.has(31)).toBe(false);
    expect(bits.next(0)).toBe(32);
    expect(bits.toggle(32)).toBe(bits);
    expect(bits.count).toBe(0);
    expect(boundaryMismatches()).toStrictEqual([]);
  });

  it("skips empty words and finds the next member", () => {
    const bits = BitSet.from(130, [5, 60, 129]);

    expect(bits.next(0)).toBe(5);
    expect(bits.next(5)).toBe(5);
    expect(bits.next(6)).toBe(60);
    expect(bits.next(60)).toBe(60);
    expect(bits.next(61)).toBe(129);
    expect(bits.next(129)).toBe(129);
    expect(bits.next(130)).toBeUndefined();

    const single = BitSet.from(64, [63]);

    expect(single.next(0)).toBe(63);
    expect(single.next(63)).toBe(63);
    expect(single.next(64)).toBeUndefined();
  });

  it("combines sets in place and compares sets correctly", () => {
    const left = BitSet.from(65, [0, 1, 31, 32, 63, 64]);
    const right = BitSet.from(65, [1, 31, 33, 63]);

    const union = left.clone();

    expect(union.unionWith(right)).toBe(union);
    expect([...union]).toStrictEqual([0, 1, 31, 32, 33, 63, 64]);
    expect(union.count).toBe(7);

    const intersection = left.clone();

    expect(intersection.intersectWith(right)).toBe(intersection);
    expect([...intersection]).toStrictEqual([1, 31, 63]);
    expect(intersection.count).toBe(3);

    const difference = left.clone();

    expect(difference.differenceWith(right)).toBe(difference);
    expect([...difference]).toStrictEqual([0, 32, 64]);
    expect(difference.count).toBe(3);

    const symmetric = left.clone();

    expect(symmetric.symmetricDifferenceWith(right)).toBe(symmetric);
    expect([...symmetric]).toStrictEqual([0, 32, 33, 64]);
    expect(symmetric.count).toBe(4);

    expect(left.isSubsetOf(union)).toBe(true);
    expect(union.isSubsetOf(left)).toBe(false);
    expect(BitSet.empty(65).isSubsetOf(left)).toBe(true);
    expect(BitSet.from(3, [1]).isSubsetOf(BitSet.from(5, [1, 2]))).toBe(true);
    expect(BitSet.from(5, [4]).isSubsetOf(BitSet.from(3, [1]))).toBe(false);
    expect(BitSet.from(33, [1]).isSubsetOf(BitSet.from(3, [1]))).toBe(true);
    expect(BitSet.from(33, [32]).isSubsetOf(BitSet.from(3, [1]))).toBe(false);
    expect(left.intersects(right)).toBe(true);
    expect(left.intersects(BitSet.from(65, [2]))).toBe(false);
    expect(BitSet.from(3, [1]).intersects(BitSet.from(5, [1]))).toBe(true);
    expect(left.equals(left.clone())).toBe(true);
    expect(left.equals(right)).toBe(false);
    expect(left.equals(BitSet.empty(65))).toBe(false);
    expect(left.equals(BitSet.from(64, [0, 1, 31, 32, 63]))).toBe(false);
    expect(BitSet.from(5, [1]).equals(BitSet.from(5, [1]))).toBe(true);
    expect(BitSet.from(5, [1]).equals(BitSet.from(5, [2]))).toBe(false);

    const copy = left.clone();

    copy.add(2).delete(1);

    expect(left.has(1)).toBe(true);
    expect(left.has(2)).toBe(false);
    expect(copy.has(1)).toBe(false);
    expect(copy.has(2)).toBe(true);

    const small = BitSet.empty(3);
    const large = BitSet.empty(4);

    expect(() => small.unionWith(large)).toThrow(RangeError);
    expect(() => small.intersectWith(large)).toThrow(RangeError);
    expect(() => small.differenceWith(large)).toThrow(RangeError);
    expect(() => small.symmetricDifferenceWith(large)).toThrow(RangeError);
    expect(small.count).toBe(0);
  });

  it("iterates in ascending order and reflects live mutation", () => {
    expect(liveIterationSeen()).toStrictEqual([1, 4, 7]);
    expect(ascending(BitSet.from(10, [1, 4, 7]))).toStrictEqual([1, 4, 7]);
  });

  it("validates dynamic sizes and indexes", () => {
    const negative = asNumber(-1);
    const past = asNumber(3);
    const fractional = asNumber(0.5);
    const beyond = asNumber(4);
    const notANumber = Number.NaN;
    const infinite = Number.POSITIVE_INFINITY;
    const huge = Number.MAX_SAFE_INTEGER;
    const bits = BitSet.from(3, [1]);

    expect(() => BitSet.empty(negative)).toThrow(RangeError);
    expect(() => BitSet.empty(fractional)).toThrow(RangeError);
    expect(() => BitSet.empty(notANumber)).toThrow(RangeError);
    expect(() => BitSet.empty(infinite)).toThrow(RangeError);
    expect(() => BitSet.empty(huge)).toThrow(RangeError);
    expect(() => BitSet.empty(2_147_483_648)).toThrow(RangeError);
    expect(() => BitSet.from(3, [3])).toThrow(RangeError);
    expect(() => BitSet.from(3, [-1])).toThrow(RangeError);
    expect(() => BitSet.from(3, [0.5])).toThrow(RangeError);
    expect(() => BitSet.from(3, [notANumber])).toThrow(RangeError);
    expect(() => {
      Reflect.construct(BitSet, []);
    }).toThrow(TypeError);

    expect(bits.has(negative)).toBe(false);
    expect(bits.has(past)).toBe(false);
    expect(bits.has(fractional)).toBe(false);
    expect(bits.has(notANumber)).toBe(false);
    expect(() => bits.add(negative)).toThrow(RangeError);
    expect(() => bits.add(past)).toThrow(RangeError);
    expect(() => bits.add(fractional)).toThrow(RangeError);
    expect(() => bits.add(notANumber)).toThrow(RangeError);
    expect(() => bits.delete(negative)).toThrow(RangeError);
    expect(() => bits.delete(past)).toThrow(RangeError);
    expect(() => bits.delete(fractional)).toThrow(RangeError);
    expect(() => bits.delete(notANumber)).toThrow(RangeError);
    expect(() => bits.toggle(negative)).toThrow(RangeError);
    expect(() => bits.toggle(past)).toThrow(RangeError);
    expect(() => bits.toggle(fractional)).toThrow(RangeError);
    expect(() => bits.toggle(notANumber)).toThrow(RangeError);
    expect(() => bits.next(negative)).toThrow(RangeError);
    expect(() => bits.next(beyond)).toThrow(RangeError);
    expect(() => bits.next(fractional)).toThrow(RangeError);
    expect(() => bits.next(notANumber)).toThrow(RangeError);
    expect(bits.next(past)).toBeUndefined();
    expect(bits.next(3)).toBeUndefined();

    const empty = BitSet.empty(0);
    const zero = asNumber(0);

    expect(empty.has(zero)).toBe(false);
    expect(() => empty.add(zero)).toThrow(RangeError);
    expect(empty.next(0)).toBeUndefined();
  });

  it("matches a plain Set across random operations", () => {
    expect(randomMismatches()).toStrictEqual([]);
  });

  it("accepts validated branded sizes and bounds", () => {
    const bits = BitSet.empty(3);
    const index = checkedBrandIndex(1);
    const boundary = checkedBrandIndex(3);

    expectTypeOf(bits.has(index)).toEqualTypeOf<boolean>();
    expectTypeOf(bits.add(index)).toEqualTypeOf<BitSet<3>>();
    expectTypeOf(bits.delete(index)).toEqualTypeOf<boolean>();
    expectTypeOf(bits.toggle(index)).toEqualTypeOf<BitSet<3>>();
    expectTypeOf(bits.next(boundary)).toEqualTypeOf<number | undefined>();

    expect(bits.add(index).has(index)).toBe(true);
    expect(bits.next(index)).toBe(1);
    expect(bits.delete(index)).toBe(true);

    const sized = BitSet.empty(checkedBrandIndex(3));

    expect(sized.size).toBe(3);
    expect(sized.add(checkedBrandIndex(2)).has(checkedBrandIndex(2))).toBe(true);
    expect(sized.next(checkedBrandIndex(1))).toBe(2);
  });
});
