import { describe, expect, it } from "vite-plus/test";

import { compareNumbers, reverseOrder } from "../src/comparator";
import { read } from "../src/internal/array";
import { MutableOrderedMap } from "../src/mutable/ordered-map";
import { MutableOrderedSet } from "../src/mutable/ordered-set";

type Entry = readonly [number, number];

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

const sameValues = <T>(left: readonly T[], right: readonly T[]): boolean =>
  left.length === right.length &&
  left.every((value, index) => Object.is(value, read(right, index)));

const sameEntries = (left: readonly Entry[], right: readonly Entry[]): boolean =>
  left.length === right.length &&
  left.every((entry, index) => {
    const other = read(right, index);

    return Object.is(entry[0], other[0]) && Object.is(entry[1], other[1]);
  });

const samePairs = <L, R>(
  left: readonly (readonly [L, R])[],
  right: readonly (readonly [L, R])[]
): boolean =>
  left.length === right.length &&
  left.every((entry, index) => {
    const other = read(right, index);

    return Object.is(entry[0], other[0]) && Object.is(entry[1], other[1]);
  });

const shuffleNumbers = (items: readonly number[], random: () => number): number[] => {
  const result = [...items];

  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = randomInt(random, index + 1);
    const swapped = read(result, other);

    result[other] = read(result, index);
    result[index] = swapped;
  }

  return result;
};

const modelSet = (entries: Entry[], key: number, value: number): void => {
  const index = entries.findIndex(([existing]) => existing === key);

  if (index !== -1) {
    entries[index] = [key, value];

    return;
  }

  let insertAt = 0;

  while (insertAt < entries.length && read(entries, insertAt)[0] < key) {
    insertAt += 1;
  }

  entries.splice(insertAt, 0, [key, value]);
};

const modelDelete = (entries: Entry[], key: number): boolean => {
  const index = entries.findIndex(([existing]) => existing === key);

  if (index === -1) {
    return false;
  }

  entries.splice(index, 1);

  return true;
};

const modelRank = (entries: readonly Entry[], key: number): number => {
  const index = entries.findIndex(([existing]) => existing >= key);

  return index === -1 ? entries.length : index;
};

const modelRange = (entries: readonly Entry[], lower: number, upper: number): readonly Entry[] => {
  const result: Entry[] = [];

  for (const [key, value] of entries) {
    if (key >= lower && key < upper) {
      result.push([key, value]);
    }
  }

  return result;
};

const modelAt = (entries: readonly Entry[], index: number): Entry | undefined =>
  index >= 0 && index < entries.length ? read(entries, index) : undefined;

const checkMap = (
  failures: string[],
  label: string,
  map: MutableOrderedMap<number, number>,
  entries: readonly Entry[],
  ranges: readonly (readonly [number, number])[]
): void => {
  record(failures, map.size === entries.length, `${label} size ${map.size}/${entries.length}`);
  record(failures, sameEntries([...map], entries), `${label} entries`);
  record(failures, sameEntries([...map.entries()], entries), `${label} entries() iterator`);
  record(failures, sameEntries([...map.sorted()], entries), `${label} sorted()`);
  record(
    failures,
    sameValues(
      [...map.keys()],
      entries.map(([key]) => key)
    ),
    `${label} keys()`
  );
  record(
    failures,
    sameValues(
      [...map.values()],
      entries.map(([, value]) => value)
    ),
    `${label} values()`
  );

  for (const invalid of [-1, entries.length, 0.5, Number.NaN, -0.1]) {
    record(failures, map.at(invalid) === undefined, `${label} at(${invalid})`);
  }

  for (let index = 0; index < entries.length; index += 1) {
    const actual = map.at(index);
    const expected = read(entries, index);

    record(
      failures,
      actual !== undefined &&
        Object.is(actual[0], expected[0]) &&
        Object.is(actual[1], expected[1]),
      `${label} at(${index})`
    );
  }

  for (let index = 0; index < entries.length; index += 1) {
    const entry = read(entries, index);

    record(failures, map.has(entry[0]), `${label} has(${entry[0]})`);
    record(failures, Object.is(map.get(entry[0]), entry[1]), `${label} get(${entry[0]})`);
    record(failures, map.rank(entry[0]) === index, `${label} rank(${entry[0]})`);
  }

  for (const [lower, upper] of ranges) {
    record(
      failures,
      sameEntries([...map.range(lower, upper)], modelRange(entries, lower, upper)),
      `${label} range(${lower}, ${upper})`
    );
  }
};

const deletionOrder = (
  keys: readonly number[],
  remainder: number,
  random: () => number
): number[] => {
  if (remainder === 0) {
    return [...keys];
  }

  if (remainder === 1) {
    return [...keys].reverse();
  }

  return shuffleNumbers(keys, random);
};

const checkSizesModel = (): string[] => {
  const failures: string[] = [];
  const random = createRandom(123_456_789);

  for (let size = 0; size <= 300; size += 1) {
    const keys = Array.from({ length: size }, (_, index) => index);
    const shuffled = shuffleNumbers(keys, random);
    const map = new MutableOrderedMap<number, number>(compareNumbers);
    const entries: Entry[] = [];

    for (const key of shuffled) {
      map.set(key, key * 3);
      modelSet(entries, key, key * 3);
    }

    checkMap(failures, `size ${size} insert`, map, entries, [
      [-5, 10],
      [0, 0],
      [50, 75],
      [size - 5, size + 10],
      [size + 1, -1],
    ]);

    const bulk = MutableOrderedMap.from(
      entries.map(([key, value]): Entry => [key, value]),
      compareNumbers
    );

    checkMap(failures, `size ${size} bulk`, bulk, entries, [
      [-1, size + 1],
      [size / 3, (size * 2) / 3],
    ]);

    const remainder = size % 3;

    const deletion = deletionOrder(keys, remainder, random);

    for (let index = 0; index < deletion.length; index += 1) {
      const key = read(deletion, index);

      record(failures, map.delete(key), `size ${size} delete(${key})`);
      modelDelete(entries, key);
      record(failures, !map.has(key), `size ${size} has after delete(${key})`);
      record(failures, map.size === entries.length, `size ${size} size after delete`);

      if (index % 37 === 0) {
        const keysNow = [...map.keys()];
        const modelKeys = entries.map(([entryKey]) => entryKey);

        record(failures, sameValues(keysNow, modelKeys), `size ${size} deletion order ${index}`);
      }
    }

    checkMap(failures, `size ${size} drained`, map, entries, [
      [-10, 10],
      [0, size],
    ]);
    record(failures, !map.delete(0), `size ${size} delete absent`);
  }

  return failures;
};

const checkMixedModel = (): string[] => {
  const failures: string[] = [];
  const random = createRandom(987_654_321);
  const map = new MutableOrderedMap<number, number>(compareNumbers);
  const entries: Entry[] = [];

  const ranges: readonly (readonly [number, number])[] = [
    [-200, -50],
    [-10, 10],
    [0, 0],
    [50, 200],
    [200, -200],
  ];

  for (let step = 0; step < 20_000; step += 1) {
    const key = randomInt(random, 241) - 120;
    const choice = randomInt(random, 10);
    const label = `step ${step}`;

    if (choice < 4) {
      const value = randomInt(random, 1001) - 500;

      map.set(key, value);
      modelSet(entries, key, value);
    } else if (choice < 7) {
      const expected = modelDelete(entries, key);

      record(failures, map.delete(key) === expected, `${label} delete(${key})`);
    } else if (choice < 8) {
      const index = entries.findIndex(([existing]) => existing === key);
      const present = index !== -1;

      record(failures, map.has(key) === present, `${label} has(${key})`);
      record(
        failures,
        Object.is(map.get(key), present ? read(entries, index)[1] : undefined),
        `${label} get(${key})`
      );
      record(failures, map.rank(key) === modelRank(entries, key), `${label} rank(${key})`);
    } else if (choice < 9) {
      const index = randomInt(random, entries.length + 2) - 1;
      const actual = map.at(index);
      const expected = modelAt(entries, index);

      record(
        failures,
        actual === undefined
          ? expected === undefined
          : expected !== undefined &&
              Object.is(actual[0], expected[0]) &&
              Object.is(actual[1], expected[1]),
        `${label} at(${index})`
      );
    } else {
      const lower = randomInt(random, 321) - 160;
      const upper = lower + randomInt(random, 80) - 10;

      record(
        failures,
        sameEntries([...map.range(lower, upper)], modelRange(entries, lower, upper)),
        `${label} range(${lower}, ${upper})`
      );
    }

    if (step % 50 === 0) {
      const present = entries.some(([existing]) => existing === key);

      record(failures, map.has(key) === present, `${label} periodic has(${key})`);
      record(failures, map.rank(key) === modelRank(entries, key), `${label} periodic rank`);
    }

    if (step % 500 === 0 || step === 19_999) {
      checkMap(failures, label, map, entries, ranges);
    }
  }

  return failures;
};

const checkInsertOrders = (): string[] => {
  const failures: string[] = [];
  const keys = Array.from({ length: 300 }, (_, index) => index * 2);
  const orders = [keys, [...keys].reverse()];

  for (const order of orders) {
    const map = new MutableOrderedMap<number, number>(compareNumbers);
    const entries: Entry[] = [];

    for (const key of order) {
      map.set(key, key + 1);
      modelSet(entries, key, key + 1);
    }

    checkMap(failures, "ordered insert", map, entries, [
      [-1, 100],
      [100, 601],
      [600, 601],
    ]);
  }

  const random = createRandom(424_242);
  const duplicateMap = new MutableOrderedMap<number, number>(compareNumbers);
  const duplicateEntries: Entry[] = [];

  for (let index = 0; index < 600; index += 1) {
    const key = randomInt(random, 20);

    duplicateMap.set(key, index);
    modelSet(duplicateEntries, key, index);
  }

  checkMap(failures, "duplicate inserts", duplicateMap, duplicateEntries, [
    [-10, 30],
    [5, 15],
  ]);

  const bulk = MutableOrderedMap.from(duplicateEntries.toReversed(), compareNumbers);
  const bulkEntries: Entry[] = [];

  for (const [key, value] of duplicateEntries.toReversed()) {
    modelSet(bulkEntries, key, value);
  }

  checkMap(failures, "duplicate bulk", bulk, bulkEntries, [[-1, 21]]);

  bulk.set(3, 999);
  modelSet(bulkEntries, 3, 999);
  checkMap(failures, "duplicate bulk overwrite", bulk, bulkEntries, [[-1, 21]]);

  return failures;
};

const checkKeyIdentity = (): string[] => {
  const failures: string[] = [];

  interface Item {
    readonly id: number;
    readonly tag: string;
  }

  const compareItems = (left: Item, right: Item): number => left.id - right.id;
  const first: Item = { id: 1, tag: "first" };
  const equal: Item = { id: 1, tag: "second" };
  const map = new MutableOrderedMap<Item, string>(compareItems);

  map.set(first, "a").set(equal, "b");

  record(failures, map.get(equal) === "b", "identity get");
  record(failures, map.has(first), "identity has");
  record(failures, Object.is([...map.keys()][0], first), "identity first key");

  const bulk = new MutableOrderedMap<Item, string>(compareItems, [
    [first, "a"],
    [equal, "b"],
  ]);

  record(failures, bulk.get(equal) === "b", "identity bulk get");
  record(failures, Object.is([...bulk.keys()][0], first), "identity bulk first key");
  record(failures, bulk.size === 1, "identity bulk size");

  return failures;
};

const checkDeleteOrders = (): string[] => {
  const failures: string[] = [];
  const random = createRandom(13_579);
  const n = 300;
  const keys = Array.from({ length: n }, (_, index) => index * 7);
  const orders: number[][] = [[...keys], [...keys].reverse(), shuffleNumbers(keys, random)];

  for (const deletion of orders) {
    const map = MutableOrderedMap.from(
      keys.map((key): Entry => [key, key + 10]),
      compareNumbers
    );

    const entries = keys.map((key): Entry => [key, key + 10]);

    for (let index = 0; index < deletion.length; index += 1) {
      const key = read(deletion, index);

      record(failures, map.delete(key), `delete order delete(${key})`);
      modelDelete(entries, key);
      record(failures, map.size === n - index - 1, `delete order size ${index}`);

      if (index % 40 === 0) {
        record(
          failures,
          sameValues(
            [...map.keys()],
            entries.map(([entryKey]) => entryKey)
          ),
          `delete order keys ${index}`
        );
      }
    }

    const empty = MutableOrderedMap.from<number, number>([], compareNumbers);

    record(failures, map.size === 0, "delete order empty size");
    record(failures, sameEntries([...map], []), "delete order empty entries");
    record(failures, sameValues([...map.keys()], []), "delete order empty keys");
    record(failures, sameValues([...map.values()], []), "delete order empty values");
    record(failures, sameEntries([...map.range(-1000, 1000)], []), "delete order empty range");
    record(failures, map.at(0) === undefined, "delete order empty at");
    record(failures, !map.delete(read(keys, 0)), "delete order absent delete");
    record(failures, empty.size === 0, "empty constructor size");
  }

  return failures;
};

const compareNullable = (left: number | undefined, right: number | undefined): number => {
  if (left === right) {
    return 0;
  }

  if (left === undefined) {
    return -1;
  }

  if (right === undefined) {
    return 1;
  }

  return left - right;
};

const checkUndefined = (): string[] => {
  const failures: string[] = [];
  const map = new MutableOrderedMap<number | undefined, string | undefined>(compareNullable);
  const undefinedPair: readonly [undefined, undefined] = [undefined, undefined];

  map.set(undefined, undefined);

  record(failures, map.size === 1, "undefined size");
  record(failures, map.has(undefined), "undefined has");
  record(failures, map.get(undefined) === undefined, "undefined get");
  record(failures, samePairs([...map], [undefinedPair]), "undefined entry");
  record(failures, sameValues([...map.keys()], [undefined]), "undefined keys");
  record(failures, sameValues([...map.values()], [undefined]), "undefined values");

  const stored = map.at(0);

  record(
    failures,
    stored !== undefined && stored[0] === undefined && stored[1] === undefined,
    "undefined at"
  );
  record(failures, map.rank(undefined) === 0, "undefined rank");
  record(
    failures,
    samePairs([...map.range(undefined, 1)], [undefinedPair]),
    "undefined range inclusive"
  );
  record(failures, [...map.range(undefined, undefined)].length === 0, "undefined empty range");

  map.set(undefined, "replaced").set(2, "two").set(1, "one").set(0, "zero");

  const expected: readonly (readonly [number | undefined, string | undefined])[] = [
    [undefined, "replaced"],
    [0, "zero"],
    [1, "one"],
    [2, "two"],
  ];

  record(failures, samePairs([...map], expected), "undefined ordered entries");

  const replaced = map.at(0);

  record(
    failures,
    replaced !== undefined && replaced[0] === undefined && replaced[1] === "replaced",
    "undefined ordered at"
  );

  const rangeExpected: readonly (readonly [number | undefined, string | undefined])[] = [
    [undefined, "replaced"],
    [0, "zero"],
    [1, "one"],
  ];

  record(failures, samePairs([...map.range(undefined, 2)], rangeExpected), "undefined range");
  record(failures, map.delete(undefined), "undefined delete");
  record(failures, !map.has(undefined), "undefined absent after delete");
  record(failures, map.get(undefined) === undefined, "undefined get after delete");
  record(failures, map.size === 3, "undefined size after delete");

  const bulk = MutableOrderedMap.from<number | undefined, string | undefined>(
    [
      [undefined, "first"],
      [undefined, "last"],
      [1, "one"],
      [0, "zero"],
    ],
    compareNullable
  );

  const bulkExpected: readonly (readonly [number | undefined, string | undefined])[] = [
    [undefined, "last"],
    [0, "zero"],
    [1, "one"],
  ];

  record(failures, samePairs([...bulk], bulkExpected), "undefined bulk entries");
  record(failures, bulk.get(undefined) === "last", "undefined bulk last value");

  const set = new MutableOrderedSet<number | undefined>(compareNullable, [
    undefined,
    2,
    1,
    undefined,
  ]);

  record(failures, sameValues([...set], [undefined, 1, 2]), "undefined set members");
  record(failures, set.size === 3, "undefined set size");
  record(failures, set.has(undefined), "undefined set has");
  record(failures, set.rank(undefined) === 0, "undefined set rank");
  record(failures, set.at(0) === undefined, "undefined set at 0");
  record(failures, set.at(1) === 1, "undefined set at 1");
  record(failures, sameValues([...set.range(undefined, 2)], [undefined, 1]), "undefined set range");
  record(failures, set.delete(undefined), "undefined set delete");
  record(failures, !set.has(undefined), "undefined set absent");
  record(failures, sameValues([...set], [1, 2]), "undefined set remaining");

  return failures;
};

const checkComparatorCalls = (): string[] => {
  const failures: string[] = [];
  const sizes = [1, 2, 3, 5, 8, 16, 31, 32, 33, 64, 100, 300, 1000, 4096, 20_000];

  for (const size of sizes) {
    let calls = 0;

    const compare = (left: number, right: number): number => {
      calls += 1;

      return left - right;
    };

    const entries = Array.from({ length: size }, (_, index): Entry => [index * 2, index]);
    const map = new MutableOrderedMap(compare, entries);
    const bound = Math.ceil(Math.log2(size)) + 3;
    const probes = [0, size * 2 + 1, Math.floor(size / 2) * 2, (size - 1) * 2];

    for (const probe of probes) {
      calls = 0;
      map.get(probe);
      record(failures, calls <= bound, `size ${size} probe ${probe} called ${calls} > ${bound}`);
    }

    const stride = Math.max(1, Math.floor(size / 10));

    for (let index = 0; index < size; index += stride) {
      calls = 0;
      const value = map.get(index * 2);

      record(failures, value === index, `size ${size} get(${index * 2})`);
      record(failures, calls <= bound, `size ${size} get(${index * 2}) called ${calls} > ${bound}`);
    }
  }

  return failures;
};

const checkLazyRange = (): string[] => {
  const failures: string[] = [];

  const map = MutableOrderedMap.from(
    Array.from({ length: 100 }, (_, index): Entry => [index * 2, index]),
    compareNumbers
  );

  const iterator = map.range(20, 80);
  const first = iterator.next();
  const second = iterator.next();

  record(
    failures,
    first.done === false && first.value[0] === 20 && first.value[1] === 10,
    "range first"
  );
  record(
    failures,
    second.done === false && second.value[0] === 22 && second.value[1] === 11,
    "range second"
  );
  record(failures, [...map.range(200, 300)].length === 0, "range past end");
  record(failures, [...map.range(20, 20)].length === 0, "range equal bounds");

  return failures;
};

const checkSetModel = (): string[] => {
  const failures: string[] = [];
  const random = createRandom(24_680);
  const set = new MutableOrderedSet<number>(compareNumbers);
  const values: number[] = [];

  for (let step = 0; step < 3000; step += 1) {
    const value = randomInt(random, 80) - 40;
    const choice = randomInt(random, 5);
    const label = `set step ${step}`;

    if (choice < 3) {
      set.add(value);

      if (!values.includes(value)) {
        const index = values.findIndex((existing) => existing > value);

        if (index === -1) {
          values.push(value);
        } else {
          values.splice(index, 0, value);
        }
      }
    } else if (choice < 4) {
      const index = values.indexOf(value);
      const expected = index !== -1;

      record(failures, set.delete(value) === expected, `${label} delete(${value})`);

      if (expected) {
        values.splice(index, 1);
      }
    } else {
      const lower = randomInt(random, 100) - 50;
      const upper = lower + randomInt(random, 30);

      record(
        failures,
        sameValues(
          [...set.range(lower, upper)],
          values.filter((existing) => existing >= lower && existing < upper)
        ),
        `${label} range(${lower}, ${upper})`
      );
    }

    if (step % 100 === 0 || step === 2999) {
      record(failures, set.size === values.length, `${label} size`);
      record(failures, sameValues([...set], values), `${label} iterator`);
      record(failures, sameValues([...set.sorted()], values), `${label} sorted`);
      record(failures, sameValues([...set.values()], values), `${label} values`);
      record(
        failures,
        values.every((existing, index) => set.at(index) === existing),
        `${label} at`
      );
      record(
        failures,
        values.every((existing, index) => set.rank(existing) === index),
        `${label} rank`
      );
    }
  }

  return failures;
};

const checkSetBasics = (): string[] => {
  const failures: string[] = [];
  const set = MutableOrderedSet.from([5, 1, 5, 3, 1, 2], compareNumbers);

  record(failures, set.size === 4, "set from size");
  record(failures, sameValues([...set], [1, 2, 3, 5]), "set from members");
  record(failures, set.has(5), "set has");
  record(failures, set.add(4) === set, "set add chain");
  record(failures, set.delete(2), "set delete");
  record(failures, !set.delete(2), "set delete absent");
  record(failures, sameValues([...set], [1, 3, 4, 5]), "set after mutations");
  record(failures, set.at(2) === 4, "set at");
  record(failures, set.at(-1) === undefined, "set at negative");
  record(failures, set.at(10) === undefined, "set at high");
  record(failures, set.rank(4) === 2, "set rank");
  record(failures, sameValues([...set.range(3, 5)], [3, 4]), "set range");
  record(failures, sameValues([...set.range(5, 3)], []), "set empty range");
  set.clear();
  record(failures, set.size === 0, "set clear size");
  record(failures, sameValues([...set], []), "set clear members");
  record(failures, set.at(0) === undefined, "set clear at");
  record(failures, new MutableOrderedSet<number>(compareNumbers).size === 0, "empty set size");

  return failures;
};

const sameOptionalEntry = (left: Entry | undefined, right: Entry | undefined): boolean =>
  left === undefined
    ? right === undefined
    : right !== undefined && Object.is(left[0], right[0]) && Object.is(left[1], right[1]);

const modelSetWith = (
  entries: Entry[],
  key: number,
  value: number,
  compare: (left: number, right: number) => number
): void => {
  const found = entries.findIndex(([existing]) => compare(existing, key) === 0);

  if (found !== -1) {
    entries[found] = [key, value];

    return;
  }

  let at = 0;

  while (at < entries.length && compare(read(entries, at)[0], key) < 0) {
    at += 1;
  }

  entries.splice(at, 0, [key, value]);
};

const modelDeleteWith = (
  entries: Entry[],
  key: number,
  compare: (left: number, right: number) => number
): boolean => {
  const found = entries.findIndex(([existing]) => compare(existing, key) === 0);

  if (found === -1) {
    return false;
  }

  entries.splice(found, 1);

  return true;
};

const checkStructure = (
  failures: string[],
  label: string,
  map: MutableOrderedMap<number, number>,
  entries: readonly Entry[],
  compare: (left: number, right: number) => number,
  probes: readonly number[]
): void => {
  record(failures, map.size === entries.length, `${label} size ${map.size}/${entries.length}`);
  record(failures, sameEntries([...map], entries), `${label} order`);

  const first = map.first();
  const last = map.last();
  const earliest = entries.length === 0 ? undefined : read(entries, 0);
  const latest = entries.length === 0 ? undefined : read(entries, entries.length - 1);

  record(failures, sameOptionalEntry(first, earliest), `${label} first`);
  record(failures, sameOptionalEntry(last, latest), `${label} last`);

  for (let index = 0; index < entries.length; index += 1) {
    const entry = read(entries, index);
    const [key, value] = entry;
    const rank = map.rank(key);

    record(failures, rank === index, `${label} rank(${key}) ${rank}/${index}`);
    record(failures, sameOptionalEntry(map.at(index), entry), `${label} at(${index})`);
    record(failures, sameOptionalEntry(map.at(rank), entry), `${label} at(rank(${key}))`);
    record(failures, map.has(key), `${label} has(${key})`);
    record(failures, Object.is(map.get(key), value), `${label} get(${key})`);
    record(failures, sameOptionalEntry(map.lowerBound(key), entry), `${label} lowerBound(${key})`);
  }

  for (const probe of probes) {
    const expected = entries.find(([existing]) => compare(existing, probe) >= 0);

    record(
      failures,
      sameOptionalEntry(map.lowerBound(probe), expected),
      `${label} lowerBound(${probe})`
    );
  }
};

const checkEdgeDeletions = (): string[] => {
  const failures: string[] = [];

  const scenarios: readonly {
    readonly label: string;
    readonly inserts: readonly Entry[];
    readonly deletes: readonly number[];
  }[] = [
    {
      label: "root leaf",
      inserts: [[2, 2]],
      deletes: [2],
    },
    {
      label: "root one left",
      inserts: [
        [2, 2],
        [1, 1],
      ],
      deletes: [2, 1],
    },
    {
      label: "root one right",
      inserts: [
        [2, 2],
        [3, 3],
      ],
      deletes: [2, 3],
    },
    {
      label: "root two direct successor",
      inserts: [
        [2, 2],
        [1, 1],
        [3, 3],
      ],
      deletes: [2, 1, 3],
    },
    {
      label: "root two deep successor",
      inserts: [
        [4, 4],
        [2, 2],
        [6, 6],
        [1, 1],
        [3, 3],
        [5, 5],
        [7, 7],
      ],
      deletes: [4, 6, 2, 7, 3, 5, 1],
    },
    {
      label: "leaves one child and two children",
      inserts: [
        [8, 8],
        [4, 4],
        [12, 12],
        [2, 2],
        [6, 6],
        [10, 10],
        [14, 14],
        [1, 1],
        [3, 3],
        [5, 5],
        [7, 7],
        [9, 9],
        [11, 11],
        [13, 13],
        [15, 15],
      ],
      deletes: [1, 7, 2, 14, 9, 15, 4, 12, 6, 10, 3, 11, 5, 13, 8],
    },
  ];

  for (const scenario of scenarios) {
    const map = new MutableOrderedMap<number, number>(compareNumbers);
    const entries: Entry[] = [];

    for (const [key, value] of scenario.inserts) {
      map.set(key, value);
      modelSetWith(entries, key, value, compareNumbers);
      checkStructure(failures, `${scenario.label} insert ${key}`, map, entries, compareNumbers, [
        -1,
        key,
        16,
      ]);
    }

    for (const key of scenario.deletes) {
      record(failures, map.delete(key), `${scenario.label} delete(${key})`);
      record(
        failures,
        modelDeleteWith(entries, key, compareNumbers),
        `${scenario.label} model delete(${key})`
      );
      checkStructure(
        failures,
        `${scenario.label} after delete(${key})`,
        map,
        entries,
        compareNumbers,
        [-1, 0, key, 8, 16]
      );
    }
  }

  return failures;
};

const checkLargeInsertOrders = (): string[] => {
  const failures: string[] = [];
  const size = 2000;
  const keys = Array.from({ length: size }, (_, index) => index);

  const alternating = Array.from({ length: size }, (_, index) =>
    index % 2 === 0 ? index / 2 : size - 1 - Math.floor(index / 2)
  );

  const random = createRandom(7_654_321);

  const orders: readonly { readonly label: string; readonly keys: readonly number[] }[] = [
    { label: "ascending", keys },
    { label: "descending", keys: keys.toReversed() },
    { label: "alternating", keys: alternating },
    { label: "random", keys: shuffleNumbers(keys, random) },
  ];

  for (const order of orders) {
    const map = new MutableOrderedMap<number, number>(compareNumbers);
    const entries: Entry[] = [];
    const probes = [-1, 0, 1234, 1999, 2000];

    for (let index = 0; index < order.keys.length; index += 1) {
      const key = read(order.keys, index);

      map.set(key, key * 2);
      modelSetWith(entries, key, key * 2, compareNumbers);

      if (index % 400 === 0 || index === order.keys.length - 1) {
        checkStructure(
          failures,
          `${order.label} step ${index}`,
          map,
          entries,
          compareNumbers,
          probes
        );
      }
    }

    checkStructure(failures, `${order.label} final`, map, entries, compareNumbers, probes);
  }

  return failures;
};

const checkHighestDeletes = (): string[] => {
  const failures: string[] = [];
  const smallSize = 128;
  const small = new MutableOrderedMap<number, number>(compareNumbers);
  const smallEntries: Entry[] = [];

  for (let key = 0; key < smallSize; key += 1) {
    small.set(key, key);
    modelSetWith(smallEntries, key, key, compareNumbers);
  }

  for (let key = smallSize - 1; key >= 0; key -= 1) {
    record(failures, small.delete(key), `small highest delete(${key})`);
    modelDeleteWith(smallEntries, key, compareNumbers);
    checkStructure(
      failures,
      `small highest after delete(${key})`,
      small,
      smallEntries,
      compareNumbers,
      [-1, 0, 64, 127, 128]
    );
  }

  const size = 2000;
  const random = createRandom(2468);

  const randomOrder = shuffleNumbers(
    Array.from({ length: size }, (_, index) => index),
    random
  );

  const orders: readonly { readonly label: string; readonly keys: readonly number[] }[] = [
    { label: "ascending highest", keys: Array.from({ length: size }, (_, index) => index) },
    { label: "random highest", keys: randomOrder },
  ];

  for (const order of orders) {
    const map = new MutableOrderedMap<number, number>(compareNumbers);
    const entries: Entry[] = [];
    const probes = [-1, 0, 1000, 1999, 2000];

    for (const key of order.keys) {
      map.set(key, key);
      modelSetWith(entries, key, key, compareNumbers);
    }

    for (let key = size - 1; key >= 0; key -= 1) {
      record(failures, map.delete(key), `${order.label} delete(${key})`);
      modelDeleteWith(entries, key, compareNumbers);

      if (key % 400 === 0 || key < 5) {
        checkStructure(
          failures,
          `${order.label} after delete(${key})`,
          map,
          entries,
          compareNumbers,
          probes
        );
      }
    }

    checkStructure(failures, `${order.label} empty`, map, entries, compareNumbers, probes);
    record(failures, map.first() === undefined, `${order.label} empty first`);
    record(failures, map.last() === undefined, `${order.label} empty last`);
  }

  return failures;
};

const checkClearAndHighestValue = (): string[] => {
  const failures: string[] = [];
  const map = new MutableOrderedMap<number, number>(compareNumbers);
  const entries: Entry[] = [];

  const initial: readonly Entry[] = [
    [5, 50],
    [1, 10],
    [9, 90],
    [3, 30],
  ];

  map.set(5, 50).set(1, 10).set(9, 90).set(3, 30);

  for (const [key, value] of initial) {
    modelSetWith(entries, key, value, compareNumbers);
  }

  map.clear();
  entries.length = 0;

  record(failures, map.size === 0, "clear size");
  checkStructure(failures, "after clear", map, entries, compareNumbers, [-1, 0, 5, 100]);

  const updated: readonly Entry[] = [
    [4, 40],
    [2, 20],
    [4, 41],
    [8, 80],
    [6, 60],
  ];

  map.set(4, 40).set(2, 20).set(4, 41).set(8, 80).set(6, 60);

  for (const [key, value] of updated) {
    modelSetWith(entries, key, value, compareNumbers);
  }

  checkStructure(failures, "set after clear", map, entries, compareNumbers, [-1, 0, 4, 7, 9]);

  map.set(8, 88);
  modelSetWith(entries, 8, 88, compareNumbers);
  checkStructure(failures, "replace highest value", map, entries, compareNumbers, [-1, 8, 9]);
  record(failures, map.last()?.[1] === 88, "replace highest last value");

  return failures;
};

const checkEqualKeyIdentity = (): string[] => {
  const failures: string[] = [];

  interface Item {
    readonly id: number;
    readonly tag: string;
  }

  const compareItems = (left: Item, right: Item): number => left.id - right.id;
  const first: Item = { id: 1, tag: "first" };
  const equal: Item = { id: 1, tag: "second" };
  const map = new MutableOrderedMap<Item, string>(compareItems);

  map.set(first, "a").set(equal, "b").set(equal, "c");

  const entry = map.at(0);
  const last = map.last();

  record(failures, map.size === 1, "equal object size");
  record(failures, entry !== undefined && Object.is(entry[0], first), "equal object at key");
  record(failures, entry?.[1] === "c", "equal object value");
  record(failures, last !== undefined && Object.is(last[0], first), "equal object last key");
  record(failures, last?.[1] === "c", "equal object last value");
  record(failures, map.delete(equal), "equal object delete");
  record(failures, map.size === 0, "equal object deleted size");

  return failures;
};

const checkDeleteWhileIterating = (): string[] => {
  const failures: string[] = [];

  const map = MutableOrderedMap.from<number, number>(
    [
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
    ],
    compareNumbers
  );

  let visited = 0;

  for (const [key] of map) {
    visited += 1;

    if (key === 1) {
      map.delete(1);
    }
  }

  const entries: Entry[] = [
    [2, 2],
    [3, 3],
    [4, 4],
    [5, 5],
  ];

  record(failures, visited > 0, "delete while iterating visited");
  checkStructure(failures, "delete while iterating", map, entries, compareNumbers, [0, 1, 2, 5, 6]);

  const again = MutableOrderedMap.from<number, number>(
    [
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
    ],
    compareNumbers
  );

  for (const [key] of again) {
    if (key === 3) {
      again.delete(3);
    }
  }

  const remaining: Entry[] = [
    [1, 1],
    [2, 2],
    [4, 4],
    [5, 5],
  ];

  checkStructure(
    failures,
    "delete current while iterating",
    again,
    remaining,
    compareNumbers,
    [0, 3, 6]
  );

  return failures;
};

const checkComparatorThrows = (): string[] => {
  const failures: string[] = [];
  let armed = false;

  const compare = (left: number, right: number): number => {
    if (armed && ((left === 2 && right === 1) || (left === 1 && right === 1))) {
      throw new Error("comparator failure");
    }

    return left - right;
  };

  const map = new MutableOrderedMap<number, number>(compare, [
    [1, 1],
    [3, 3],
    [5, 5],
  ]);

  const checkValues = (label: string): void => {
    record(failures, map.size === 3, `${label} size`);
    record(
      failures,
      samePairs(
        [...map],
        [
          [1, 1],
          [3, 3],
          [5, 5],
        ]
      ),
      `${label} entries`
    );
    record(failures, map.first()?.[1] === 1, `${label} first`);
    record(failures, map.last()?.[1] === 5, `${label} last`);
    record(failures, map.rank(4) === 2, `${label} rank`);
  };

  armed = true;

  let setThrew = false;

  try {
    map.set(2, 2);
  } catch {
    setThrew = true;
  }

  record(failures, setThrew, "throwing comparator set threw");
  checkValues("throwing comparator set");

  let deleteThrew = false;

  try {
    map.delete(2);
  } catch {
    deleteThrew = true;
  }

  record(failures, deleteThrew, "throwing comparator delete threw");
  checkValues("throwing comparator delete");

  let presentDeleteThrew = false;

  try {
    map.delete(1);
  } catch {
    presentDeleteThrew = true;
  }

  record(failures, presentDeleteThrew, "throwing comparator present delete threw");
  checkValues("throwing comparator present delete");

  armed = false;
  map.set(2, 2);

  const expected: Entry[] = [
    [1, 1],
    [2, 2],
    [3, 3],
    [5, 5],
  ];

  checkStructure(
    failures,
    "throwing comparator after recovery",
    map,
    expected,
    compareNumbers,
    [0, 2, 4, 6]
  );

  return failures;
};

const checkRandomOperationsWith = (
  compare: (left: number, right: number) => number,
  seed: number
): string[] => {
  const failures: string[] = [];
  const random = createRandom(seed);
  const map = new MutableOrderedMap<number, number>(compare);
  const entries: Entry[] = [];
  const probes = [-1, -20, -0.5, 0, 15, 20, 50];

  for (let step = 0; step < 1200; step += 1) {
    const key = randomInt(random, 61) - 30;
    const label = `step ${step}`;

    if (randomInt(random, 10) < 6) {
      const value = randomInt(random, 1000) - 500;

      map.set(key, value);
      modelSetWith(entries, key, value, compare);
    } else {
      const expected = modelDeleteWith(entries, key, compare);

      record(failures, map.delete(key) === expected, `${label} delete(${key})`);
    }

    checkStructure(failures, label, map, entries, compare, probes);
  }

  return failures;
};

const checkRandomOperations = (): string[] => {
  const failures = [
    ...checkRandomOperationsWith(compareNumbers, 135_791),
    ...checkRandomOperationsWith(reverseOrder(compareNumbers), 975_311),
  ];

  return failures;
};

describe("mutable ordered map model", () => {
  it("matches a sorted model for sizes 0 through 300", () => {
    expect(checkSizesModel()).toStrictEqual([]);
  });

  it("matches a sorted model over 20,000 mixed operations", () => {
    expect(checkMixedModel()).toStrictEqual([]);
  });

  it("handles ascending, descending and duplicate-heavy inserts", () => {
    expect(checkInsertOrders()).toStrictEqual([]);
  });

  it("keeps the first key and last value for equal keys", () => {
    expect(checkKeyIdentity()).toStrictEqual([]);
  });

  it("deletes everything in ascending, descending and random orders", () => {
    expect(checkDeleteOrders()).toStrictEqual([]);
  });

  it("stores undefined keys and values without confusing presence", () => {
    expect(checkUndefined()).toStrictEqual([]);
  });

  it("keeps comparator calls for get within a logarithmic bound", () => {
    expect(checkComparatorCalls()).toStrictEqual([]);
  });

  it("streams ranges lazily from the lower bound", () => {
    expect(checkLazyRange()).toStrictEqual([]);
  });

  it("deletes roots, leaves and one-child and two-child nodes", () => {
    expect(checkEdgeDeletions()).toStrictEqual([]);
  });

  it("inserts 2,000 keys in ascending, descending, alternating and random orders", () => {
    expect(checkLargeInsertOrders()).toStrictEqual([]);
  });

  it("deletes the highest key until the map is empty", () => {
    expect(checkHighestDeletes()).toStrictEqual([]);
  });

  it("clears and sets again, and replaces the highest value", () => {
    expect(checkClearAndHighestValue()).toStrictEqual([]);
  });

  it("keeps the first equal object key and its value replacements", () => {
    expect(checkEqualKeyIdentity()).toStrictEqual([]);
  });

  it("deletes keys while iterating and leaves the map valid", () => {
    expect(checkDeleteWhileIterating()).toStrictEqual([]);
  });

  it("leaves the map unchanged when the comparator throws", () => {
    expect(checkComparatorThrows()).toStrictEqual([]);
  });

  it("matches sorted models with compareNumbers and reverseOrder", () => {
    expect(checkRandomOperations()).toStrictEqual([]);
  });
});

describe("mutable ordered set model", () => {
  it("matches a sorted model across adds, deletes and ranges", () => {
    expect(checkSetModel()).toStrictEqual([]);
  });

  it("builds from duplicates, chains mutations and clears", () => {
    expect(checkSetBasics()).toStrictEqual([]);
  });
});
