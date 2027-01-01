// oxlint-disable typescript/no-unsafe-enum-assignment -- Tests exercise enum and plain spellings.
import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { read } from "../src/internal/array";
import { LfuCache } from "../src/mutable/lfu-cache";
import type { Rejected } from "../src/types/literal";

interface ModelEntry {
  key: number;
  value: number | undefined;
  uses: number;
}

type Pair = readonly [number, number | undefined];

declare enum EnumLfuKey {
  Admin = "admin",
  User = "user",
}

// oxlint-disable-next-line vitest/require-hook -- Tests install the runtime values of ambient enums.
Object.assign(globalThis, {
  EnumLfuKey: { Admin: "admin", User: "user" },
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

const sameEntry = (left: Pair, right: Pair): boolean =>
  sameValueZero(left[0], right[0]) && Object.is(left[1], right[1]);

const sameEntries = (left: readonly Pair[], right: readonly Pair[]): boolean =>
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

const constructWithStringCapacity = (): LfuCache<string, number> =>
  // @ts-expect-error -- capacity is a number
  new LfuCache<string, number>("2");

const indexOfKey = (entries: readonly ModelEntry[], key: number): number =>
  entries.findIndex((entry) => sameValueZero(entry.key, key));

const insertionIndex = (entries: readonly ModelEntry[], uses: number): number => {
  let index = 0;

  while (index < entries.length && read(entries, index).uses <= uses) {
    index += 1;
  }

  return index;
};

const modelUse = (entry: ModelEntry, entries: ModelEntry[]): void => {
  const index = indexOfKey(entries, entry.key);

  entries.splice(index, 1);

  const used: ModelEntry = { key: entry.key, value: entry.value, uses: entry.uses + 1 };

  entries.splice(insertionIndex(entries, used.uses), 0, used);
};

const modelGet = (entries: ModelEntry[], key: number): number | undefined => {
  const index = indexOfKey(entries, key);

  if (index === -1) {
    return undefined;
  }

  const entry = read(entries, index);

  modelUse(entry, entries);

  return entry.value;
};

const modelPeek = (entries: readonly ModelEntry[], key: number): number | undefined => {
  const index = indexOfKey(entries, key);

  return index === -1 ? undefined : read(entries, index).value;
};

const modelFrequency = (entries: readonly ModelEntry[], key: number): number => {
  const index = indexOfKey(entries, key);

  return index === -1 ? 0 : read(entries, index).uses;
};

const modelSet = (
  entries: ModelEntry[],
  key: number,
  value: number | undefined,
  capacity: number
): Pair | undefined => {
  const index = indexOfKey(entries, key);

  if (index !== -1) {
    const entry = read(entries, index);

    entry.value = value;
    modelUse(entry, entries);

    return undefined;
  }

  const evicted =
    entries.length === capacity
      ? (() => {
          const removed = entries.shift();

          if (removed === undefined) {
            return undefined;
          }

          const pair: Pair = [removed.key, removed.value];

          return pair;
        })()
      : undefined;

  const inserted: ModelEntry = { key, value, uses: 1 };

  entries.splice(insertionIndex(entries, 1), 0, inserted);

  return evicted;
};

const modelDelete = (entries: ModelEntry[], key: number): boolean => {
  const index = indexOfKey(entries, key);

  if (index === -1) {
    return false;
  }

  entries.splice(index, 1);

  return true;
};

const modelPairs = (entries: readonly ModelEntry[]): readonly Pair[] =>
  entries.map((entry): Pair => [entry.key, entry.value]);

const numberEntries = function* (): IterableIterator<readonly [number, number]> {
  yield [1, 10];
  yield [2, 20];
  yield [3, 30];
};

const checkModel = (
  failures: string[],
  label: string,
  cache: LfuCache<number, number | undefined>,
  entries: readonly ModelEntry[],
  capacity: number
): void => {
  const actual = [...cache];

  record(failures, cache.capacity === capacity, `${label} capacity`);
  record(failures, cache.size === entries.length, `${label} size`);
  record(failures, sameEntries(actual, modelPairs(entries)), `${label} iteration`);

  const least = cache.leastRecent();
  const first = entries.length === 0 ? undefined : read(entries, 0);

  const expectedLeast: Pair | undefined =
    first === undefined ? undefined : [first.key, first.value];

  record(
    failures,
    least === undefined
      ? expectedLeast === undefined
      : expectedLeast !== undefined && sameEntry(least, expectedLeast),
    `${label} leastRecent`
  );

  for (const entry of entries) {
    record(failures, cache.has(entry.key), `${label} has(${entry.key})`);
    record(failures, Object.is(cache.peek(entry.key), entry.value), `${label} peek(${entry.key})`);
    record(failures, cache.frequency(entry.key) === entry.uses, `${label} frequency(${entry.key})`);
  }

  record(failures, !cache.has(999), `${label} has missing`);
  record(failures, cache.peek(999) === undefined, `${label} peek missing`);
  record(failures, cache.frequency(999) === 0, `${label} frequency missing`);
};

const runRandomModel = (capacity: number): string[] => {
  const failures: string[] = [];
  const random = createRandom(97_531 + capacity * 101);
  const keys: readonly number[] = [Number.NaN, ...Array.from({ length: 26 }, (_, i) => i)];
  const cache = new LfuCache<number, number | undefined>(capacity);
  const entries: ModelEntry[] = [];

  for (let step = 0; step < 40_000; step += 1) {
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
    } else if (choice < 38) {
      record(failures, Object.is(cache.peek(key), modelPeek(entries, key)), `${label} peek`);
    } else if (choice < 46) {
      record(failures, cache.has(key) === (indexOfKey(entries, key) !== -1), `${label} has`);
    } else if (choice < 54) {
      record(failures, cache.frequency(key) === modelFrequency(entries, key), `${label} frequency`);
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
      const first = entries.length === 0 ? undefined : read(entries, 0);
      const expected: Pair | undefined = first === undefined ? undefined : [first.key, first.value];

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

describe("lfu cache", () => {
  it("types operations, inference, defaults, and invariance", () => {
    const cache = new LfuCache<string, number>(2);

    expectTypeOf(cache.capacity).toEqualTypeOf<number>();
    expectTypeOf(cache.size).toEqualTypeOf<number>();
    expectTypeOf(cache.get("a")).toEqualTypeOf<number | undefined>();
    expectTypeOf(cache.peek("a")).toEqualTypeOf<number | undefined>();
    expectTypeOf(cache.has("a")).toEqualTypeOf<boolean>();
    expectTypeOf(cache.frequency("a")).toEqualTypeOf<number>();
    expectTypeOf(cache.set("a", 1)).toEqualTypeOf<readonly [string, number] | undefined>();
    expectTypeOf(cache.delete("a")).toEqualTypeOf<boolean>();
    expectTypeOf(cache.leastRecent()).toEqualTypeOf<readonly [string, number] | undefined>();
    expectTypeOf(() => cache.clear()).returns.toBeVoid();

    for (const entry of cache) {
      expectTypeOf(entry).toEqualTypeOf<readonly [string, number]>();
    }

    const source: readonly (readonly [string, number])[] = [
      ["a", 1],
      ["b", 2],
    ];

    const built = LfuCache.from(source, 3);

    expectTypeOf(built).toEqualTypeOf<LfuCache<string, number>>();
    expectTypeOf(LfuCache.from<number, string>([[1, "a"]], 2)).toEqualTypeOf<
      LfuCache<number, string>
    >();
    expectTypeOf(LfuCache.of(2, ["a", 1], ["b", 2])).toEqualTypeOf<LfuCache<"a" | "b", number>>();
    expectTypeOf(LfuCache.of<number, string>(2)).toEqualTypeOf<LfuCache<number, string>>();

    const untyped = new LfuCache(2);

    expectTypeOf(untyped).toEqualTypeOf<LfuCache>();
    expectTypeOf<Parameters<typeof untyped.set>[0]>().toEqualTypeOf<
      Rejected<"Write the key type: new LfuCache<string, number>()">
    >();
    expectTypeOf<Parameters<typeof untyped.set>[1]>().toEqualTypeOf<
      Rejected<"Write the value type: new LfuCache<string, number>()">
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
    // @ts-expect-error -- frequency takes the cache key type
    cache.frequency(1);

    expect(constructWithStringCapacity).toThrow(RangeError);

    const narrowValues: LfuCache<string, 1> = new LfuCache<string, 1>(1);

    // @ts-expect-error -- invariant value type rejects a wider claim
    const widerValues: LfuCache<string, number> = narrowValues;
    // @ts-expect-error -- invariant value type rejects a narrower claim
    const narrowerValues: LfuCache<string, 1> = cache;
    // @ts-expect-error -- invariant key type rejects a wider claim
    const widerKeys: LfuCache<string | number, number> = cache;
    // @ts-expect-error -- invariant key type rejects a narrower claim
    const narrowerKeys: LfuCache<"a", number> = cache;

    expect([
      widerValues,
      narrowerValues,
      widerKeys,
      narrowerKeys,
      untyped.size,
      untyped.capacity,
    ]).toHaveLength(6);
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
      expect(() => new LfuCache<number, number>(invalid)).toThrow(RangeError);
      expect(() => LfuCache.from([[1, 2]], invalid)).toThrow(RangeError);
    }

    const huge = new LfuCache<number, number>(Number.MAX_SAFE_INTEGER);

    expect(huge.capacity).toBe(Number.MAX_SAFE_INTEGER);
    expect(huge.size).toBe(0);
    expect(huge.leastRecent()).toBeUndefined();
    expect(huge.frequency(1)).toBe(0);
    expect([...huge]).toStrictEqual([]);
  });

  it("builds from entries in order, counting updates as uses and evicting least used first", () => {
    const cache = LfuCache.from(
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
    expect(cache.leastRecent()).toStrictEqual(["c", 4]);
    expect(cache.frequency("a")).toBe(2);
    expect(cache.frequency("c")).toBe(1);
    expect(cache.frequency("b")).toBe(0);
    expect(cache.capacity).toBe(2);

    const documented = LfuCache.from(
      [
        ["a", 1],
        ["a", 2],
        ["b", 3],
        ["c", 4],
      ],
      2
    );

    expect([...documented]).toStrictEqual([
      ["c", 4],
      ["a", 2],
    ]);
    expect(documented.leastRecent()).toStrictEqual(["c", 4]);

    const fromGenerator = LfuCache.from(numberEntries(), 1);

    expect([...fromGenerator]).toStrictEqual([[3, 30]]);
    expect(LfuCache.from([], 4).size).toBe(0);
  });

  it("evicts the least frequent and breaks ties by recency", () => {
    const cache = new LfuCache<string, number>(2);

    expect(cache.set("a", 1)).toBeUndefined();
    expect(cache.set("b", 2)).toBeUndefined();
    expect(cache.get("a")).toBe(1);
    expect(cache.frequency("a")).toBe(2);
    expect(cache.frequency("b")).toBe(1);
    expect(cache.set("c", 3)).toStrictEqual(["b", 2]);
    expect(cache.has("a")).toBe(true);
    expect(cache.has("b")).toBe(false);
    expect(cache.has("c")).toBe(true);
    expect([...cache]).toStrictEqual([
      ["c", 3],
      ["a", 1],
    ]);

    const tied = new LfuCache<string, number>(2);

    tied.set("a", 1);
    tied.set("b", 2);

    expect(tied.set("c", 3)).toStrictEqual(["a", 1]);
    expect(tied.set("d", 4)).toStrictEqual(["b", 2]);

    const single = new LfuCache<string, number>(1);

    expect(single.set("a", 1)).toBeUndefined();
    expect(single.set("b", 2)).toStrictEqual(["a", 1]);
    expect(single.set("b", 20)).toBeUndefined();
    expect(single.size).toBe(1);
    expect(single.frequency("b")).toBe(2);
    expect(single.set("c", 3)).toStrictEqual(["b", 20]);
  });

  it("updates values without evicting and counts the write as a use", () => {
    const cache = new LfuCache<string, number>(2);

    cache.set("a", 1);
    cache.set("b", 2);
    cache.get("a");

    expect(cache.set("a", 10)).toBeUndefined();
    expect(cache.frequency("a")).toBe(3);
    expect(cache.frequency("b")).toBe(1);
    expect(cache.set("c", 3)).toStrictEqual(["b", 2]);
    expect(cache.peek("a")).toBe(10);
    expect([...cache]).toStrictEqual([
      ["c", 3],
      ["a", 10],
    ]);
  });

  it("keeps peek, has, and frequency from changing uses", () => {
    const cache = new LfuCache<string, number>(2);

    cache.set("a", 1);
    cache.set("b", 2);

    expect(cache.peek("a")).toBe(1);
    expect(cache.has("a")).toBe(true);
    expect(cache.frequency("a")).toBe(1);
    expect(cache.get("a")).toBe(1);
    expect(cache.set("c", 3)).toStrictEqual(["b", 2]);

    const held = new LfuCache<string, number>(2);

    held.set("a", 1);

    expect(held.peek("a")).toBe(1);
    expect(held.has("a")).toBe(true);
    expect(held.frequency("a")).toBe(1);
    expect(held.set("b", 2)).toBeUndefined();
    expect(held.set("c", 3)).toStrictEqual(["a", 1]);
  });

  it("removes an empty bucket in the middle and keeps the list linked", () => {
    const cache = new LfuCache<string, number>(3);

    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("c", 3);
    cache.get("b");
    cache.get("c");
    cache.get("c");

    expect(cache.frequency("a")).toBe(1);
    expect(cache.frequency("b")).toBe(2);
    expect(cache.frequency("c")).toBe(3);
    expect([...cache]).toStrictEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ]);

    expect(cache.delete("b")).toBe(true);
    expect(cache.delete("b")).toBe(false);
    expect(cache.frequency("b")).toBe(0);
    expect([...cache]).toStrictEqual([
      ["a", 1],
      ["c", 3],
    ]);

    expect(cache.get("a")).toBe(1);
    expect(cache.frequency("a")).toBe(2);
    expect(cache.frequency("c")).toBe(3);
    expect([...cache]).toStrictEqual([
      ["a", 1],
      ["c", 3],
    ]);
    expect(cache.get("a")).toBe(1);
    expect(cache.frequency("a")).toBe(3);
    expect([...cache]).toStrictEqual([
      ["c", 3],
      ["a", 1],
    ]);
    expect(cache.set("d", 4)).toBeUndefined();
    expect([...cache]).toStrictEqual([
      ["d", 4],
      ["c", 3],
      ["a", 1],
    ]);
    expect(cache.set("e", 5)).toStrictEqual(["d", 4]);
    expect([...cache]).toStrictEqual([
      ["e", 5],
      ["c", 3],
      ["a", 1],
    ]);

    const ends = new LfuCache<string, number>(2);

    ends.set("a", 1);
    ends.set("b", 2);

    expect(ends.delete("a")).toBe(true);
    expect(ends.delete("b")).toBe(true);
    expect([...ends]).toStrictEqual([]);

    ends.set("c", 3);

    expect(ends.leastRecent()).toStrictEqual(["c", 3]);
    expect(ends.set("d", 4)).toBeUndefined();
    expect([...ends]).toStrictEqual([
      ["c", 3],
      ["d", 4],
    ]);
    expect(ends.set("e", 5)).toStrictEqual(["c", 3]);
    expect(ends.delete("d")).toBe(true);
    expect(ends.delete("e")).toBe(true);
    expect(ends.size).toBe(0);
  });

  it("clears and can be used again", () => {
    const cache = new LfuCache<string, number>(2);

    cache.set("a", 1);
    cache.set("b", 2);
    cache.get("a");

    expect(cache.clear()).toBeUndefined();
    expect(cache.size).toBe(0);
    expect(cache.leastRecent()).toBeUndefined();
    expect(cache.frequency("a")).toBe(0);
    expect(cache.has("a")).toBe(false);
    expect([...cache]).toStrictEqual([]);

    cache.set("c", 3);

    expect(cache.frequency("c")).toBe(1);
    expect(cache.get("c")).toBe(3);
    expect(cache.frequency("c")).toBe(2);
    expect([...cache]).toStrictEqual([["c", 3]]);
  });

  it("uses SameValueZero keys and stores undefined values", () => {
    const cache = new LfuCache<number, string | undefined>(3);

    expect(cache.set(Number.NaN, "nan")).toBeUndefined();
    expect(cache.has(Number.NaN)).toBe(true);
    expect(cache.peek(Number.NaN)).toBe("nan");
    expect(cache.frequency(Number.NaN)).toBe(1);
    expect(cache.get(Number.NaN)).toBe("nan");
    expect(cache.frequency(Number.NaN)).toBe(2);
    expect(cache.set(Number.NaN, "updated")).toBeUndefined();
    expect(cache.size).toBe(1);
    expect(cache.frequency(Number.NaN)).toBe(3);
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
    expect(cache.frequency(0)).toBe(3);
    expect(cache.delete(0)).toBe(true);

    const values = new LfuCache<string, number | undefined>(2);

    expect(values.set("a", 1)).toBeUndefined();
    expect(values.set("u", undefined)).toBeUndefined();
    expect(values.has("u")).toBe(true);
    expect(values.peek("u")).toBeUndefined();
    expect(values.get("u")).toBeUndefined();
    expect(values.frequency("u")).toBe(2);
    expect([...values]).toStrictEqual([
      ["a", 1],
      ["u", undefined],
    ]);
    expect(values.set("a", 1)).toBeUndefined();
    expect([...values]).toStrictEqual([
      ["u", undefined],
      ["a", 1],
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
    expect(values.set("c", undefined)).toStrictEqual(["b", 3]);
    expect(values.has("b")).toBe(false);
    expect(values.has("c")).toBe(true);
    expect(values.size).toBe(2);
  });

  it("matches the LeetCode 460 example", () => {
    const cache = new LfuCache<number, number>(2);

    cache.set(1, 1);
    cache.set(2, 2);

    expect(cache.get(1)).toBe(1);
    expect(cache.set(3, 3)).toStrictEqual([2, 2]);
    expect(cache.get(2)).toBeUndefined();
    expect(cache.get(3)).toBe(3);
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
    const cache = new LfuCache<number, number>(3);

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
      [7, 70],
      [8, 80],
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

describe("lfu cache enum key spellings", () => {
  it("keeps single enum keys exact and widens mixed entries", () => {
    const single = LfuCache.of(2, [EnumLfuKey.Admin, 1]);
    const mixed = LfuCache.of(2, [EnumLfuKey.Admin, 1], ["admin", 2]);
    const reversed = LfuCache.of(2, ["admin", 2], [EnumLfuKey.Admin, 1]);

    expectTypeOf(single).toEqualTypeOf<LfuCache<EnumLfuKey.Admin, number>>();
    expectTypeOf(mixed).toEqualTypeOf<LfuCache<"admin", number>>();
    expectTypeOf(reversed).toEqualTypeOf<LfuCache<"admin", number>>();
    expectTypeOf(single.get(EnumLfuKey.Admin)).toEqualTypeOf<number | undefined>();
    expectTypeOf(mixed.get("admin")).toEqualTypeOf<number | undefined>();
    expectTypeOf(mixed.get(EnumLfuKey.Admin)).toEqualTypeOf<number | undefined>();
    expectTypeOf(mixed.peek("admin")).toEqualTypeOf<number | undefined>();
    expectTypeOf(mixed.has("admin")).toEqualTypeOf<boolean>();
    expectTypeOf(mixed.frequency("admin")).toEqualTypeOf<number>();

    expect([
      single.get(EnumLfuKey.Admin),
      mixed.get("admin"),
      mixed.get(EnumLfuKey.Admin),
      mixed.size,
      mixed.leastRecent(),
      mixed.frequency("admin"),
      reversed.get(EnumLfuKey.Admin),
      reversed.leastRecent(),
    ]).toStrictEqual([1, 2, 2, 1, ["admin", 2], expect.any(Number), 1, ["admin", 1]]);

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
