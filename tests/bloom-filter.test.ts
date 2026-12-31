import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { BloomFilter } from "../src/mutable/bloom-filter";

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any, so its effect on inference needs a test.
const loose = (value: { capacity: number; errorRate: number }): any => value;

const addAll = (filter: BloomFilter, members: readonly string[]): void => {
  for (const member of members) {
    filter.add(member);
  }
};

const missingFrom = (filter: BloomFilter, values: readonly string[]): string[] =>
  values.filter((value) => !filter.mightHave(value));

const presentAmong = (filter: BloomFilter, values: readonly string[]): string[] =>
  values.filter((value) => filter.mightHave(value));

const make = (capacity: number, errorRate: number): BloomFilter =>
  new BloomFilter({ capacity, errorRate });

type BrandNumber = number & { readonly index: unique symbol };

const isBrandNumber = (value: number): value is BrandNumber => Number.isFinite(value);

const checkedBrandNumber = (value: number): BrandNumber => {
  if (!isBrandNumber(value)) {
    throw new RangeError("Invalid value");
  }

  return value;
};

const measureRate = (): { readonly missing: string[]; readonly falsePositives: number } => {
  const filter = new BloomFilter({ capacity: 10_000, errorRate: 0.01 });
  const missing: string[] = [];
  let falsePositives = 0;

  for (let index = 0; index < 10_000; index += 1) {
    filter.add(`member-${String(index)}`);
  }

  for (let index = 0; index < 10_000; index += 1) {
    if (!filter.mightHave(`member-${String(index)}`)) {
      missing.push(`member-${String(index)}`);
    }

    if (filter.mightHave(`other-${String(index)}`)) {
      falsePositives += 1;
    }
  }

  return { missing, falsePositives };
};

// @ts-expect-error -- capacity must be a positive safe integer.
const zero = (): BloomFilter => new BloomFilter({ capacity: 0, errorRate: 0.01 });

// @ts-expect-error -- capacity must be a positive safe integer.
const fraction = (): BloomFilter => new BloomFilter({ capacity: 1.5, errorRate: 0.01 });

// @ts-expect-error -- capacity must be a positive safe integer.
const unsafe = (): BloomFilter => new BloomFilter({ capacity: 1e16, errorRate: 0.01 });

// @ts-expect-error -- errorRate must be above zero.
const zeroRate = (): BloomFilter => new BloomFilter({ capacity: 10, errorRate: 0 });

// @ts-expect-error -- errorRate must be below one.
const oneRate = (): BloomFilter => new BloomFilter({ capacity: 10, errorRate: 1 });

// @ts-expect-error -- errorRate must be above zero.
const negativeRate = (): BloomFilter => new BloomFilter({ capacity: 10, errorRate: -0.1 });

// @ts-expect-error -- errorRate must be below one.
const largeRate = (): BloomFilter => new BloomFilter({ capacity: 10, errorRate: 1.5 });
const invalidLiteralOptions = [zero, fraction, unsafe, zeroRate, oneRate, negativeRate, largeRate];

describe("bloomFilter", () => {
  it("computes sizes, adds, queries and clears members", () => {
    const filter = new BloomFilter({ capacity: 10_000, errorRate: 0.01 });

    expect(filter.bitCount).toBe(95_851);
    expect(filter.hashCount).toBe(7);

    const members = ["", "emoji 🚀", "plain", "другой", "plain"];
    const uniqueMembers = ["", "emoji 🚀", "plain", "другой"];

    addAll(filter, members);

    expect(missingFrom(filter, members)).toStrictEqual([]);
    expect(filter.mightHave("absent")).toBe(false);

    const roundTrip = BloomFilter.fromBytes(filter.toBytes(), {
      capacity: 10_000,
      errorRate: 0.01,
    });

    expect(roundTrip.bitCount).toBe(filter.bitCount);
    expect(roundTrip.hashCount).toBe(filter.hashCount);
    expect(roundTrip.toBytes()).toStrictEqual(filter.toBytes());
    expect(missingFrom(roundTrip, members)).toStrictEqual([]);

    filter.clear();

    expect(presentAmong(filter, uniqueMembers)).toStrictEqual([]);
    expect(filter.mightHave("absent")).toBe(false);
    expect(filter.toBytes().every((byte) => byte === 0)).toBe(true);
  });

  it("never misses added values and stays under a two percent false positive rate", () => {
    const measured = measureRate();

    expect(measured.missing).toStrictEqual([]);
    expect(measured.falsePositives).toBeLessThan(200);
  });

  it("unions compatible filters and rejects incompatible options", () => {
    const first = new BloomFilter({ capacity: 100, errorRate: 0.05 });
    const second = new BloomFilter({ capacity: 100, errorRate: 0.05 });
    const other = new BloomFilter({ capacity: 101, errorRate: 0.05 });

    first.add("a").add("");
    second.add("b").add("emoji 🚀");

    const merged = first.unionWith(second);

    expect(merged).toBe(first);
    expect(first.mightHave("a")).toBe(true);
    expect(first.mightHave("")).toBe(true);
    expect(first.mightHave("b")).toBe(true);
    expect(first.mightHave("emoji 🚀")).toBe(true);
    expect(second.mightHave("b")).toBe(true);
    expect(second.mightHave("emoji 🚀")).toBe(true);
    expect(() => first.unionWith(other)).toThrow(RangeError);
  });

  it("validates options and byte input at run time", () => {
    const dynamic: { capacity: number; errorRate: number } = { capacity: 10, errorRate: 0.1 };

    expect(() => make(0, 0.1)).toThrow(RangeError);
    expect(() => make(-1, 0.1)).toThrow(RangeError);
    expect(() => make(1.5, 0.1)).toThrow(RangeError);
    expect(() => make(Number.MAX_SAFE_INTEGER + 1, 0.1)).toThrow(RangeError);
    expect(() => make(10, 0)).toThrow(RangeError);
    expect(() => make(10, 1)).toThrow(RangeError);
    expect(() => make(10, -0.2)).toThrow(RangeError);
    expect(() => make(10, 1.2)).toThrow(RangeError);
    expect(() => make(10, Number.NaN)).toThrow(RangeError);
    expect(() => make(10, Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => BloomFilter.fromBytes(new Uint8Array(0), dynamic)).toThrow(RangeError);

    const filter = new BloomFilter(dynamic);
    const bytes = filter.toBytes();

    expect(() => BloomFilter.fromBytes(new Uint8Array(bytes.length + 1), dynamic)).toThrow(
      RangeError
    );
  });

  it("keeps the class type and rejects invalid literal options", () => {
    const filter = new BloomFilter({ capacity: 100, errorRate: 0.01 });
    const options: { capacity: number; errorRate: number } = { capacity: 10, errorRate: 0.1 };

    expectTypeOf(filter).toEqualTypeOf<BloomFilter>();
    expectTypeOf(filter.add("x")).toEqualTypeOf<BloomFilter>();
    expectTypeOf(filter.mightHave("x")).toEqualTypeOf<boolean>();
    expectTypeOf(filter.bitCount).toEqualTypeOf<number>();
    expectTypeOf(filter.hashCount).toEqualTypeOf<number>();
    expectTypeOf(new BloomFilter(options)).toEqualTypeOf<BloomFilter>();
    expectTypeOf(new BloomFilter(loose(options))).toEqualTypeOf<BloomFilter>();
    expectTypeOf(
      BloomFilter.fromBytes(filter.toBytes(), { capacity: 100, errorRate: 0.01 })
    ).toEqualTypeOf<BloomFilter>();

    expect(invalidLiteralOptions).toHaveLength(7);
  });

  it("accepts validated branded options and keeps invalid literals errors", () => {
    const filter = new BloomFilter({
      capacity: checkedBrandNumber(100),
      errorRate: checkedBrandNumber(0.01),
    });

    const dynamic = new BloomFilter({
      capacity: checkedBrandNumber(10),
      errorRate: checkedBrandNumber(0.1),
    });

    expectTypeOf(filter).toEqualTypeOf<BloomFilter>();

    expect(filter.bitCount).toBeGreaterThan(0);
    expect(dynamic.bitCount).toBeGreaterThan(0);
  });
});
