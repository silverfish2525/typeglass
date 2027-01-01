// oxlint-disable typescript/no-unsafe-enum-assignment -- Tests exercise enum and plain spellings.
import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { read } from "../src/internal/array";
import { LruCache } from "../src/mutable/lru-cache";

type Pair = readonly [number, number | undefined];

declare enum EnumLruKey {
  Admin = "admin",
  User = "user",
}

// oxlint-disable-next-line vitest/require-hook -- Tests install the runtime values of ambient enums.
Object.assign(globalThis, {
  EnumLruKey: { Admin: "admin", User: "user" },
});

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

const randomInt = (random: () => number, limit: number): number => Math.floor(random() * limit);

const record = (failures: string[], condition: boolean, message: string): void => {
  if (!condition) {
    failures.push(message);
  }
};

const sameValueZero = (left: number, right: number): boolean =>
  left === right || (Number.isNaN(left) && Number.isNaN(right));

const sameEntry = (left: readonly [number, number | undefined], right: Pair): boolean =>
  sameValueZero(left[0], right[0]) && Object.is(left[1], right[1]);

const sameEntries = (
  left: readonly (readonly [number, number | undefined])[],
  right: readonly Pair[]
): boolean =>
  left.length === right.length &&
  left.every((entry, index) => sameEntry(entry, read(right, index)));

const randomValue = (random: () => number): number | undefined => {
  const seed = randomInt(random, 7);

  if (seed === 0) {
    return undefined;
  }

  if (seed === 1) {
    return Number.NaN;
  }

  return randomInt(random, 50) - 25;
};

const constructWithStringCapacity = (): LruCache<string, number> =>
  // @ts-expect-error -- capacity is a number
  new LruCache<string, number>("2");

const indexOfKey = (entries: readonly Pair[], key: number): number =>
  entries.findIndex(([existing]) => sameValueZero(existing, key));

const modelGet = (entries: Pair[], key: number): number | undefined => {
  const index = indexOfKey(entries, key);

  if (index === -1) {
    return undefined;
  }

  const [existingKey, value] = read(entries, index);

  entries.splice(index, 1);
  entries.unshift([existingKey, value]);

  return value;
};

const modelPeek = (entries: readonly Pair[], key: number): number | undefined => {
  const index = indexOfKey(entries, key);

  return index === -1 ? undefined : read(entries, index)[1];
};

const modelSet = (
  entries: Pair[],
  key: number,
  value: number | undefined,
  capacity: number
): Pair | undefined => {
  const index = indexOfKey(entries, key);

  if (index !== -1) {
    entries.splice(index, 1);
    entries.unshift([key, value]);

    return undefined;
  }

  const evicted = entries.length === capacity ? entries.pop() : undefined;

  entries.unshift([key, value]);

  return evicted;
};

const modelDelete = (entries: Pair[], key: number): boolean => {
  const index = indexOfKey(entries, key);

  if (index === -1) {
    return false;
  }

  entries.splice(index, 1);

  return true;
};

const numberEntries = function* (): IterableIterator<readonly [number, number]> {
  yield [1, 10];
  yield [2, 20];
  yield [3, 30];
};

const checkModel = (
  failures: string[],
  label: string,
  cache: LruCache<number, number | undefined>,
  entries: readonly Pair[],
  capacity: number
): void => {
  const actual = [...cache];

  record(failures, cache.capacity === capacity, `${label} capacity`);
  record(failures, cache.size === entries.length, `${label} size`);
  record(failures, sameEntries(actual, entries), `${label} iteration`);

  const least = cache.leastRecent();
  const expectedLeast = entries.length === 0 ? undefined : read(entries, entries.length - 1);

  record(
    failures,
    least === undefined
      ? expectedLeast === undefined
      : expectedLeast !== undefined && sameEntry(least, expectedLeast),
    `${label} leastRecent`
  );

  for (const [key, value] of entries) {
    record(failures, cache.has(key), `${label} has(${key})`);
    record(failures, Object.is(cache.peek(key), value), `${label} peek(${key})`);
  }

  record(failures, !cache.has(999), `${label} has missing`);
  record(failures, cache.peek(999) === undefined, `${label} peek missing`);
};

const runRandomModel = (capacity: number): string[] => {
  const failures: string[] = [];
  const random = createRandom(97_531 + capacity * 101);
  const keys: readonly number[] = [Number.NaN, ...Array.from({ length: 26 }, (_, i) => i)];
  const cache = new LruCache<number, number | undefined>(capacity);
  const entries: Pair[] = [];

  for (let step = 0; step < 50_000; step += 1) {
    const label = `capacity ${capacity} step ${step}`;
    const key = read(keys, randomInt(random, keys.length));
    const choice = randomInt(random, 100);
    const value = randomValue(random);

    if (choice < 30) {
      const actual = cache.get(key);
      const expected = modelGet(entries, key);

      record(
        failures,
        actual === undefined ? expected === undefined : Object.is(actual, expected),
        `${label} get`
      );
    } else if (choice < 40) {
      record(failures, Object.is(cache.peek(key), modelPeek(entries, key)), `${label} peek`);
    } else if (choice < 50) {
      record(failures, cache.has(key) === (indexOfKey(entries, key) !== -1), `${label} has`);
    } else if (choice < 80) {
      const actual = cache.set(key, value);
      const expected = modelSet(entries, key, value, capacity);

      record(
        failures,
        actual === undefined
          ? expected === undefined
          : expected !== undefined && sameEntry(actual, expected),
        `${label} set eviction`
      );
    } else if (choice < 90) {
      record(failures, cache.delete(key) === modelDelete(entries, key), `${label} delete`);
    } else if (choice < 95) {
      const least = cache.leastRecent();
      const expected = entries.length === 0 ? undefined : read(entries, entries.length - 1);

      record(
        failures,
        least === undefined
          ? expected === undefined
          : expected !== undefined && sameEntry(least, expected),
        `${label} leastRecent`
      );
    } else if (choice < 99) {
      checkModel(failures, label, cache, entries, capacity);
    } else {
      cache.clear();
      entries.length = 0;
    }

    if (step % 23 === 0) {
      checkModel(failures, label, cache, entries, capacity);
    }
  }

  checkModel(failures, `capacity ${capacity} final`, cache, entries, capacity);

  return failures;
};

describe("lru cache", () => {
  it("types operations, inference, and invariance", () => {
    const cache = new LruCache<string, number>(2);

    expectTypeOf(cache.capacity).toEqualTypeOf<number>();
    expectTypeOf(cache.size).toEqualTypeOf<number>();
    expectTypeOf(cache.get("a")).toEqualTypeOf<number | undefined>();
    expectTypeOf(cache.peek("a")).toEqualTypeOf<number | undefined>();
    expectTypeOf(cache.has("a")).toEqualTypeOf<boolean>();
    expectTypeOf(cache.set("a", 1)).toEqualTypeOf<readonly [string, number] | undefined>();
    expectTypeOf(cache.delete("a")).toEqualTypeOf<boolean>();
    expectTypeOf(cache.leastRecent()).toEqualTypeOf<readonly [string, number] | undefined>();

    for (const entry of cache) {
      expectTypeOf(entry).toEqualTypeOf<readonly [string, number]>();
    }

    const source: readonly (readonly [string, number])[] = [
      ["a", 1],
      ["b", 2],
    ];

    const built = LruCache.from(source, 3);

    expectTypeOf(built).toEqualTypeOf<LruCache<string, number>>();
    expectTypeOf(LruCache.from<number, string>([[1, "a"]], 2)).toEqualTypeOf<
      LruCache<number, string>
    >();

    const iterable: Iterable<readonly [string, number]> = cache;

    expectTypeOf(iterable).toEqualTypeOf<Iterable<readonly [string, number]>>();

    cache.set("anything", 42);
    cache.set("other", 7);

    expect(cache.get("anything")).toBe(42);

    // @ts-expect-error -- key type must match the cache
    cache.get(1);
    // @ts-expect-error -- value type must match the cache
    cache.set("a", "one");

    expect(constructWithStringCapacity).toThrow(RangeError);

    const narrowValues: LruCache<string, 1> = new LruCache<string, 1>(1);

    // @ts-expect-error -- invariant value type rejects a wider claim
    const widerValues: LruCache<string, number> = narrowValues;
    // @ts-expect-error -- invariant value type rejects a narrower claim
    const narrowerValues: LruCache<string, 1> = cache;
    // @ts-expect-error -- invariant key type rejects a wider claim
    const widerKeys: LruCache<string | number, number> = cache;
    // @ts-expect-error -- invariant key type rejects a narrower claim
    const narrowerKeys: LruCache<"a", number> = cache;

    expect([widerValues, narrowerValues, widerKeys, narrowerKeys]).toHaveLength(4);
  });

  it("validates capacity at runtime", () => {
    for (const invalid of [
      0,
      -1,
      -100,
      1.5,
      0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      expect(() => new LruCache<number, number>(invalid)).toThrow(RangeError);
      expect(() => LruCache.from([[1, 2]], invalid)).toThrow(RangeError);
    }

    const huge = new LruCache<number, number>(Number.MAX_SAFE_INTEGER);

    expect(huge.capacity).toBe(Number.MAX_SAFE_INTEGER);
    expect(huge.size).toBe(0);
    expect(huge.leastRecent()).toBeUndefined();
    expect([...huge]).toStrictEqual([]);
  });

  it("builds from entries and keeps the last entries", () => {
    const cache = LruCache.from(
      [
        ["a", 1],
        ["b", 2],
        ["a", 3],
        ["c", 4],
      ],
      2
    );

    expect([...cache]).toStrictEqual([
      ["c", 4],
      ["a", 3],
    ]);
    expect(cache.leastRecent()).toStrictEqual(["a", 3]);
    expect(cache.has("b")).toBe(false);
    expect(cache.capacity).toBe(2);

    const fromGenerator = LruCache.from(numberEntries(), 1);

    expect([...fromGenerator]).toStrictEqual([[3, 30]]);
    expect(LruCache.from([], 4).size).toBe(0);
  });

  it("returns evicted entries and never evicts on update", () => {
    const cache = new LruCache<string, number>(3);

    expect(cache.set("a", 1)).toBeUndefined();
    expect(cache.set("b", 2)).toBeUndefined();
    expect(cache.set("c", 3)).toBeUndefined();
    expect(cache.set("d", 4)).toStrictEqual(["a", 1]);
    expect(cache.set("b", 20)).toBeUndefined();
    expect(cache.size).toBe(3);
    expect(cache.set("e", 5)).toStrictEqual(["c", 3]);
    expect(cache.set("f", 6)).toStrictEqual(["d", 4]);
    expect([...cache]).toStrictEqual([
      ["f", 6],
      ["e", 5],
      ["b", 20],
    ]);
    expect(cache.leastRecent()).toStrictEqual(["b", 20]);
  });

  it("tracks recency after get, peek, has, set, and delete", () => {
    const cache = new LruCache<string, number>(3);

    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("c", 3);

    expect(cache.peek("a")).toBe(1);
    expect(cache.has("a")).toBe(true);
    expect(cache.leastRecent()).toStrictEqual(["a", 1]);
    expect([...cache]).toStrictEqual([
      ["c", 3],
      ["b", 2],
      ["a", 1],
    ]);

    expect(cache.get("a")).toBe(1);
    expect([...cache]).toStrictEqual([
      ["a", 1],
      ["c", 3],
      ["b", 2],
    ]);
    expect(cache.set("b", 2)).toBeUndefined();
    expect([...cache]).toStrictEqual([
      ["b", 2],
      ["a", 1],
      ["c", 3],
    ]);
    expect(cache.set("d", 4)).toStrictEqual(["c", 3]);
    expect(cache.delete("b")).toBe(true);
    expect(cache.delete("b")).toBe(false);
    expect(cache.delete("missing")).toBe(false);
    expect([...cache]).toStrictEqual([
      ["d", 4],
      ["a", 1],
    ]);
    expect(cache.set("e", 5)).toBeUndefined();
    expect([...cache]).toStrictEqual([
      ["e", 5],
      ["d", 4],
      ["a", 1],
    ]);
    expect(cache.set("f", 6)).toStrictEqual(["a", 1]);
    expect(cache.leastRecent()).toStrictEqual(["d", 4]);
  });

  it("handles head, tail, and sole deletion with slot reuse", () => {
    const cache = new LruCache<number, number>(2);

    cache.set(1, 10);
    cache.set(2, 20);

    expect(cache.delete(2)).toBe(true);

    cache.set(3, 30);

    expect([...cache]).toStrictEqual([
      [3, 30],
      [1, 10],
    ]);
    expect(cache.delete(1)).toBe(true);
    expect(cache.leastRecent()).toStrictEqual([3, 30]);
    expect(cache.delete(3)).toBe(true);
    expect(cache.size).toBe(0);
    expect(cache.leastRecent()).toBeUndefined();

    cache.set(4, 40);

    expect(cache.delete(4)).toBe(true);

    cache.set(5, 50);

    expect(cache.delete(5)).toBe(true);
    expect(cache.size).toBe(0);

    const three = new LruCache<number, number>(3);

    three.set(6, 60);
    three.set(7, 70);
    three.set(8, 80);

    expect(three.delete(7)).toBe(true);
    expect([...three]).toStrictEqual([
      [8, 80],
      [6, 60],
    ]);
    expect(three.clear()).toBeUndefined();
    expect(three.size).toBe(0);
    expect([...three]).toStrictEqual([]);
    expect(cache.clear()).toBeUndefined();
    expect(cache.size).toBe(0);
    expect([...cache]).toStrictEqual([]);

    cache.set(9, 90);

    expect([...cache]).toStrictEqual([[9, 90]]);
  });

  it("uses SameValueZero keys and stores undefined values", () => {
    const cache = new LruCache<number, string | undefined>(3);

    expect(cache.set(Number.NaN, "nan")).toBeUndefined();
    expect(cache.has(Number.NaN)).toBe(true);
    expect(cache.peek(Number.NaN)).toBe("nan");
    expect(cache.get(Number.NaN)).toBe("nan");
    expect(cache.set(Number.NaN, "updated")).toBeUndefined();
    expect(cache.size).toBe(1);
    expect(cache.get(Number.NaN)).toBe("updated");
    expect(cache.delete(Number.NaN)).toBe(true);
    expect(cache.size).toBe(0);

    cache.set(0, "zero");

    expect(cache.has(-0)).toBe(true);
    expect(cache.get(-0)).toBe("zero");
    expect(cache.set(-0, "negative")).toBeUndefined();
    expect(cache.size).toBe(1);
    expect(cache.has(0)).toBe(true);
    expect(cache.peek(0)).toBe("negative");
    expect(cache.delete(0)).toBe(true);

    const values = new LruCache<string, number | undefined>(2);

    expect(values.set("a", 1)).toBeUndefined();
    expect(values.set("u", undefined)).toBeUndefined();
    expect(values.has("u")).toBe(true);
    expect(values.peek("u")).toBeUndefined();
    expect(values.get("u")).toBeUndefined();
    expect([...values]).toStrictEqual([
      ["u", undefined],
      ["a", 1],
    ]);
    expect(values.set("a", 1)).toBeUndefined();
    expect([...values]).toStrictEqual([
      ["a", 1],
      ["u", undefined],
    ]);
    expect(values.set("u", 2)).toBeUndefined();
    expect(values.peek("u")).toBe(2);
    expect(values.set("u", undefined)).toBeUndefined();
    expect(values.has("u")).toBe(true);
    expect(values.set("b", 3)).toStrictEqual(["a", 1]);
    expect([...values]).toStrictEqual([
      ["b", 3],
      ["u", undefined],
    ]);
    expect(values.set("c", undefined)).toStrictEqual(["u", undefined]);
    expect(values.has("u")).toBe(false);
    expect(values.has("c")).toBe(true);
    expect(values.size).toBe(2);
  });

  it("matches the LeetCode 146 example", () => {
    const cache = new LruCache<number, number>(2);

    cache.set(1, 1);
    cache.set(2, 2);

    expect(cache.get(1)).toBe(1);
    expect(cache.set(3, 3)).toStrictEqual([2, 2]);
    expect(cache.get(2)).toBeUndefined();
    expect(cache.set(4, 4)).toStrictEqual([1, 1]);
    expect(cache.get(1)).toBeUndefined();
    expect(cache.get(3)).toBe(3);
    expect(cache.get(4)).toBe(4);
    expect([...cache]).toStrictEqual([
      [4, 4],
      [3, 3],
    ]);
  });

  it("terminates live iteration when the cache changes", () => {
    const cache = new LruCache<number, number>(3);

    cache.set(1, 1);
    cache.set(2, 2);
    cache.set(3, 3);

    const iterator = cache[Symbol.iterator]();
    let steps = 0;
    let next = iterator.next();

    while (next.done !== true) {
      steps += 1;
      const yielded = next.value;
      cache.delete(yielded[0]);
      cache.set(10 + steps, steps);
      cache.set(20 + steps, steps);
      cache.delete(10 + steps);
      next = iterator.next();
    }

    expect(steps).toBeLessThanOrEqual(3);

    const emptied = cache[Symbol.iterator]();

    cache.clear();

    expect(emptied.next().done).toBe(true);

    const live = cache[Symbol.iterator]();

    cache.set(7, 70);
    cache.set(8, 80);

    expect([...live]).toStrictEqual([
      [8, 80],
      [7, 70],
    ]);
  });

  it("matches a naive model over long random runs", () => {
    const failures: string[] = [];

    for (const capacity of [1, 2, 3, 17]) {
      failures.push(...runRandomModel(capacity));
    }

    expect(failures).toStrictEqual([]);
  });
});

describe("lru cache enum key spellings", () => {
  it("keeps single enum keys exact and widens mixed entries", () => {
    const single = LruCache.of(2, [EnumLruKey.Admin, 1]);
    const mixed = LruCache.of(2, [EnumLruKey.Admin, 1], ["admin", 2]);
    const reversed = LruCache.of(2, ["admin", 2], [EnumLruKey.Admin, 1]);

    expectTypeOf(single).toEqualTypeOf<LruCache<EnumLruKey.Admin, number>>();
    expectTypeOf(mixed).toEqualTypeOf<LruCache<"admin", number>>();
    expectTypeOf(reversed).toEqualTypeOf<LruCache<"admin", number>>();
    expectTypeOf(single.get(EnumLruKey.Admin)).toEqualTypeOf<number | undefined>();
    expectTypeOf(mixed.get("admin")).toEqualTypeOf<number | undefined>();
    expectTypeOf(mixed.get(EnumLruKey.Admin)).toEqualTypeOf<number | undefined>();
    expectTypeOf(mixed.peek("admin")).toEqualTypeOf<number | undefined>();
    expectTypeOf(mixed.has("admin")).toEqualTypeOf<boolean>();

    expect([
      single.get(EnumLruKey.Admin),
      mixed.get("admin"),
      mixed.get(EnumLruKey.Admin),
      mixed.size,
      mixed.leastRecent(),
      reversed.get(EnumLruKey.Admin),
      reversed.leastRecent(),
    ]).toStrictEqual([1, 2, 2, 1, ["admin", 2], 1, ["admin", 1]]);

    expectTypeOf(mixed.delete("admin")).toEqualTypeOf<boolean>();

    const rejected = (): void => {
      // @ts-expect-error -- a plain spelling is refused for an enum keyed cache
      single.get("admin");
      // @ts-expect-error -- an unrelated spelling is rejected
      mixed.get("boss");
      // @ts-expect-error -- an unrelated spelling is rejected on a plain key too
      reversed.has("boss");
    };

    expect(rejected).toBeTypeOf("function");
  });
});
