import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { SparseTable } from "../src/persistent/sparse-table";

const gcd = (left: number, right: number): number => {
  let a = Math.abs(left);
  let b = Math.abs(right);

  while (b !== 0) {
    const next = a % b;
    a = b;
    b = next;
  }

  return a;
};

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

const rangeMismatches = (
  table: SparseTable<number>,
  values: readonly number[],
  combine: (left: number, right: number) => number,
  label: string
): readonly string[] => {
  const wrong: string[] = [];
  const size = values.length;

  for (let index = 0; index < size; index += 1) {
    if (table.at(index) !== values[index]) {
      wrong.push(`at ${label} ${String(index)}`);
    }
  }

  for (let start = 0; start <= size; start += 1) {
    let expected: number | undefined = undefined;

    for (let end = start; end <= size; end += 1) {
      if (end === start) {
        if (table.query(start, end) !== undefined) {
          wrong.push(`empty ${label} ${String(start)}`);
        }
      } else {
        const value = values[end - 1] ?? 0;
        expected = expected === undefined ? value : combine(expected, value);

        if (table.query(start, end) !== expected) {
          wrong.push(`${label} ${String(start)}..${String(end)}`);
        }
      }
    }
  }

  return wrong;
};

const allRangeMismatches = (): readonly string[] => {
  const mismatches: string[] = [];

  for (const size of sizes) {
    const values = Array.from({ length: size }, (_, index) => ((index * 11 + size) % 17) - 5);
    const nonnegative = values.map((value) => Math.abs(value));
    const minTable = SparseTable.from(values, Math.min);
    const maxTable = SparseTable.from(values, Math.max);
    const gcdTable = SparseTable.from(nonnegative, gcd);

    if (minTable.size !== size) {
      mismatches.push(`size ${String(size)}`);
    }

    mismatches.push(
      ...rangeMismatches(minTable, values, Math.min, `min ${String(size)}`),
      ...rangeMismatches(maxTable, values, Math.max, `max ${String(size)}`),
      ...rangeMismatches(gcdTable, nonnegative, gcd, `gcd ${String(size)}`)
    );

    if (minTable.query() !== (size === 0 ? undefined : Math.min(...values))) {
      mismatches.push(`whole min ${String(size)}`);
    }

    if (maxTable.query(0) !== (size === 0 ? undefined : Math.max(...values))) {
      mismatches.push(`whole max ${String(size)}`);
    }
  }

  return mismatches;
};

const equalMismatches = (): readonly string[] => {
  const equalValues = Array.from({ length: 40 }, () => 7);
  const minEqual = SparseTable.from(equalValues, Math.min);
  const maxEqual = SparseTable.from(equalValues, Math.max);
  const gcdEqual = SparseTable.from(equalValues, gcd);

  return [
    ...rangeMismatches(minEqual, equalValues, Math.min, "equal min"),
    ...rangeMismatches(maxEqual, equalValues, Math.max, "equal max"),
    ...rangeMismatches(gcdEqual, equalValues, gcd, "equal gcd"),
  ];
};

const randomRangeMismatches = (): readonly string[] => {
  const mismatches: string[] = [];
  const random = createRandom(91);

  for (const size of sizes) {
    const values = Array.from({ length: size }, () => randomInt(random, 31) - 15);
    const table = SparseTable.from(values, Math.max);

    if (size > 0) {
      for (let step = 0; step < 40; step += 1) {
        const start = randomInt(random, size);
        const end = start + 1 + randomInt(random, size - start);
        let expected = values[start] ?? 0;

        for (let index = start + 1; index < end; index += 1) {
          expected = Math.max(expected, values[index] ?? 0);
        }

        if (table.query(start, end) !== expected) {
          mismatches.push(`random ${String(size)} ${String(start)}..${String(end)}`);
        }
      }
    }
  }

  return mismatches;
};

declare enum EnumIndex {
  One = 1,
  Negative = -1,
}

describe("sparse table", () => {
  it("types sizes, values, and literal bounds", () => {
    const table = SparseTable.from([5, 2, 8, 6], Math.min);
    const fixed: readonly [3, 1] = [3, 1];
    const fromTuple = SparseTable.from(fixed, Math.min);
    const mutable = [1, 2];
    const fromMutable = SparseTable.from(mutable, Math.min);
    const dynamicItems: readonly number[] = [4, 2];
    const fromDynamic = SparseTable.from(dynamicItems, Math.min);
    const empty = SparseTable.from([], Math.min);

    expectTypeOf(table).toEqualTypeOf<SparseTable<number, 4>>();
    expectTypeOf(table.size).toEqualTypeOf<4>();
    expectTypeOf(table.at(0)).toEqualTypeOf<number>();
    expectTypeOf(table.query()).toEqualTypeOf<number | undefined>();
    expectTypeOf(table.query(0, 4)).toEqualTypeOf<number | undefined>();
    expectTypeOf(table.toArray()).toEqualTypeOf<readonly number[]>();
    expectTypeOf(fromTuple).toEqualTypeOf<SparseTable<number, 2>>();
    expectTypeOf(fromMutable).toEqualTypeOf<SparseTable<number>>();
    expectTypeOf(fromMutable.size).toEqualTypeOf<number>();
    expectTypeOf(fromDynamic).toEqualTypeOf<SparseTable<number>>();
    expectTypeOf(empty).toEqualTypeOf<SparseTable<number, 0>>();
    expectTypeOf(empty.query()).toEqualTypeOf<number | undefined>();

    expect([table.size, fromTuple.size, fromMutable.size, empty.size]).toStrictEqual([4, 2, 2, 0]);
  });

  it("never treats any as a literal index", () => {
    const table = SparseTable.from([5, 2, 8], Math.min);
    // oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any index.
    const anyIndex: any = 1;

    expectTypeOf(table.at(anyIndex)).toEqualTypeOf<number>();
    expectTypeOf(table.query(anyIndex, anyIndex)).toEqualTypeOf<number | undefined>();

    expect(table.at(anyIndex)).toBe(2);
    expect(table.query(anyIndex, anyIndex)).toBeUndefined();
    expect(table.query(anyIndex, 3)).toBe(2);
  });

  it("rejects invalid literal indices and ranges at compile time", () => {
    const table = SparseTable.from([5, 2, 8, 6], Math.min);

    // @ts-expect-error -- literal index is outside the fixed size.
    expect(() => table.at(4)).toThrow(RangeError);
    // @ts-expect-error -- negative literal index is invalid.
    expect(() => table.at(-1)).toThrow(RangeError);
    // @ts-expect-error -- fractional literal index is invalid.
    expect(() => table.at(0.5)).toThrow(RangeError);
    // @ts-expect-error -- query end is past the fixed size.
    expect(() => table.query(0, 5)).toThrow(RangeError);
    // @ts-expect-error -- query start is past the fixed size.
    expect(() => table.query(5)).toThrow(RangeError);
    // @ts-expect-error -- empty table has no valid literal index.
    expect(() => SparseTable.from([], Math.min).at(0)).toThrow(RangeError);
  });

  it("matches all ranges for min, max, and gcd across sizes", () => {
    expect(allRangeMismatches()).toStrictEqual([]);
  });

  it("handles all equal items and random ranges against plain arrays", () => {
    expect(equalMismatches()).toStrictEqual([]);
    expect(randomRangeMismatches()).toStrictEqual([]);
  });

  it("snapshots input, freezes arrays, and validates dynamic bounds", () => {
    const input = [5, 2, 8];
    const table = SparseTable.from(input, Math.min);

    input[0] = 1;

    expect(table.at(0)).toBe(5);
    expect(table.query()).toBe(2);

    const array = table.toArray();

    expect(Object.isFrozen(array)).toBe(true);
    expect(array).toStrictEqual([5, 2, 8]);

    const negative = asNumber(-1);
    const past = asNumber(3);
    const fractional = asNumber(0.5);
    const beyond = asNumber(4);
    const notANumber = Number.NaN;

    expect(() => table.at(negative)).toThrow(RangeError);
    expect(() => table.at(past)).toThrow(RangeError);
    expect(() => table.at(fractional)).toThrow(RangeError);
    expect(() => table.at(notANumber)).toThrow(RangeError);
    expect(() => table.query(negative)).toThrow(RangeError);
    expect(() => table.query(fractional)).toThrow(RangeError);
    expect(() => table.query(notANumber)).toThrow(RangeError);
    expect(() => table.query(0, beyond)).toThrow(RangeError);
    expect(() => table.query(0, fractional)).toThrow(RangeError);
    expect(() => table.query(0, notANumber)).toThrow(RangeError);
    // @ts-expect-error -- the range is reversed
    expect(() => table.query(2, 1)).toThrow(RangeError);
    expect(table.query(3)).toBeUndefined();
    expect(table.query(3, 3)).toBeUndefined();
    expect(() => {
      Reflect.construct(SparseTable, []);
    }).toThrow(TypeError);

    const empty = SparseTable.from([], Math.min);

    expect(empty.query()).toBeUndefined();
    expect(empty.query(0)).toBeUndefined();
    expect(empty.query(0, 0)).toBeUndefined();
    expect(empty.toArray()).toStrictEqual([]);
  });

  it("accepts validated branded bounds and checks dynamic enums", () => {
    const table = SparseTable.from([4, 5, 6], Math.min);
    const enumAt = (index: EnumIndex): number => table.at(index);
    const enumQuery = (index: EnumIndex): number | undefined => table.query(index);
    const index = checkedBrandIndex(1);
    const start = checkedBrandIndex(0);
    const end = checkedBrandIndex(2);

    expectTypeOf(table.at(index)).toEqualTypeOf<number>();
    expectTypeOf(table.query(start)).toEqualTypeOf<number | undefined>();
    expectTypeOf(table.query(start, end)).toEqualTypeOf<number | undefined>();

    expect(table.at(index)).toBe(5);
    expect(table.query(start, end)).toBe(4);
    expect(table.query(index, end)).toBe(5);

    expectTypeOf(enumAt).toBeFunction();
    expectTypeOf(enumQuery).toBeFunction();
  });
});
