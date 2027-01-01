import { describe, expect, it } from "vite-plus/test";

import { compareNumbers, compareStrings, reverseOrder } from "../src/comparator";
import { read } from "../src/internal/array";
import { MutableOrderedMap } from "../src/mutable/ordered-map";
import { MutableOrderedSet } from "../src/mutable/ordered-set";
import { OrderedSet } from "../src/persistent/ordered-set";

type Value = number | undefined;

type Entry = readonly [number, Value];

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

const samePairs = <K, V>(
  left: readonly (readonly [K, V])[],
  right: readonly (readonly [K, V])[]
): boolean =>
  left.length === right.length &&
  left.every((entry, index) => {
    const other = read(right, index);

    return Object.is(entry[0], other[0]) && Object.is(entry[1], other[1]);
  });

const sameEntry = (left: Entry | undefined, right: Entry | undefined): boolean => {
  if (left === undefined || right === undefined) {
    return left === right;
  }

  return Object.is(left[0], right[0]) && Object.is(left[1], right[1]);
};

const modelSet = (entries: Entry[], key: number, value: Value): void => {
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

const modelAt = (entries: readonly Entry[], index: number): Entry | undefined =>
  index >= 0 && index < entries.length ? read(entries, index) : undefined;

const modelRange = (entries: readonly Entry[], lower: number, upper: number): readonly Entry[] => {
  const result: Entry[] = [];

  for (const [key, value] of entries) {
    if (key >= lower && key < upper) {
      result.push([key, value]);
    }
  }

  return result;
};

const checkMapModel = (
  failures: string[],
  label: string,
  map: MutableOrderedMap<number, Value>,
  entries: readonly Entry[]
): void => {
  record(failures, map.size === entries.length, `${label} size`);
  record(failures, samePairs([...map], entries), `${label} entries`);
  record(failures, samePairs([...map.entries()], entries), `${label} entries()`);
  record(failures, samePairs([...map.sorted()], entries), `${label} sorted()`);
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

  for (let key = 0; key < 60; key += 1) {
    const index = entries.findIndex(([existing]) => existing === key);

    record(failures, map.has(key) === (index !== -1), `${label} has(${key})`);
    record(
      failures,
      Object.is(map.get(key), index === -1 ? undefined : read(entries, index)[1]),
      `${label} get(${key})`
    );
    record(failures, map.rank(key) === modelRank(entries, key), `${label} rank(${key})`);
  }

  for (let index = 0; index < entries.length; index += 1) {
    record(failures, sameEntry(map.at(index), read(entries, index)), `${label} at(${index})`);
  }

  record(failures, map.at(-1) === undefined, `${label} at(-1)`);
  record(failures, map.at(entries.length) === undefined, `${label} at(size)`);
  record(failures, map.at(0.5) === undefined, `${label} at(0.5)`);
  record(
    failures,
    samePairs([...map.range(-10, 75)], modelRange(entries, -10, 75)),
    `${label} range`
  );
  record(failures, [...map.range(20, 20)].length === 0, `${label} empty range`);
};

const checkRandomIndex = (): string[] => {
  const failures: string[] = [];
  const random = createRandom(314_159);
  const map = new MutableOrderedMap<number, Value>(compareNumbers);
  const entries: Entry[] = [];

  const randomValue = (): Value =>
    randomInt(random, 5) === 0 ? undefined : randomInt(random, 1001) - 500;

  for (let key = 0; key < 40; key += 1) {
    const value = randomValue();

    map.set(key, value);
    modelSet(entries, key, value);
  }

  for (let round = 0; round < 10; round += 1) {
    for (let step = 0; step < 120; step += 1) {
      const key = randomInt(random, 60);
      const choice = randomInt(random, 10);

      if (choice < 5) {
        const value = randomValue();

        map.set(key, value);
        modelSet(entries, key, value);
      } else if (choice < 9) {
        const label = `round ${round} write ${step} delete ${key}`;
        const expected = modelDelete(entries, key);

        record(failures, map.delete(key) === expected, label);
      } else {
        map.clear();
        entries.length = 0;

        for (let fill = 0; fill < 40; fill += 1) {
          const value = randomValue();

          map.set(fill, value);
          modelSet(entries, fill, value);
        }
      }
    }

    for (let step = 0; step < 140; step += 1) {
      const key = randomInt(random, 60);
      const choice = randomInt(random, 12);
      const index = entries.findIndex(([existing]) => existing === key);
      const label = `round ${round} lookup ${step} key ${key}`;

      if (choice < 4) {
        record(
          failures,
          Object.is(map.get(key), index === -1 ? undefined : read(entries, index)[1]),
          `${label} get`
        );
      } else if (choice < 8) {
        record(failures, map.has(key) === (index !== -1), `${label} has`);
      } else if (choice === 8) {
        record(failures, map.rank(key) === modelRank(entries, key), `${label} rank`);
      } else if (choice === 9) {
        const position = randomInt(random, entries.length + 2) - 1;

        record(failures, sameEntry(map.at(position), modelAt(entries, position)), `${label} at`);
      } else {
        const lower = randomInt(random, 50) - 5;
        const upper = lower + randomInt(random, 30);

        record(
          failures,
          samePairs([...map.range(lower, upper)], modelRange(entries, lower, upper)),
          `${label} range`
        );
      }
    }

    for (let step = 0; step < 20; step += 1) {
      const key = randomInt(random, 60);
      const choice = randomInt(random, 3);

      if (choice === 0) {
        const value = randomValue();

        map.set(key, value);
        modelSet(entries, key, value);
      } else {
        const label = `round ${round} mixed ${step} delete ${key}`;
        const expected = modelDelete(entries, key);

        record(failures, map.delete(key) === expected, label);
      }
    }

    if (round === 5) {
      map.clear();
      entries.length = 0;
      record(failures, map.size === 0, "clear size");
      record(failures, !map.has(0), "clear has");
      record(failures, map.get(0) === undefined, "clear get");
      record(failures, map.at(0) === undefined, "clear at");
      record(failures, [...map].length === 0, "clear entries");
    }

    checkMapModel(failures, `round ${round}`, map, entries);
  }

  return failures;
};

const checkSpecialValues = (): string[] => {
  const failures: string[] = [];
  const map = new MutableOrderedMap<number, string | undefined>(compareNumbers);

  map.set(0, "zero").set(-0, "changed").set(Number.NaN, undefined);

  for (let key = 1; key <= 30; key += 1) {
    map.set(key, String(key));
  }

  record(failures, map.size === 32, "special size");

  for (let query = 0; query < 40; query += 1) {
    const key = query % 32;

    record(failures, map.has(key) === (key !== 31), `special warm has ${key}`);
  }

  record(failures, map.has(Number.NaN), "special has NaN");
  record(failures, map.get(Number.NaN) === undefined, "special get NaN undefined");
  record(failures, map.has(0), "special has 0");
  record(failures, map.has(-0), "special has -0");
  record(failures, map.get(0) === "changed", "special get 0");
  record(failures, map.get(-0) === "changed", "special get -0");
  record(failures, Object.is(read([...map.keys()], 0), 0), "special keeps first zero");

  map.set(-0, "again");
  record(failures, map.get(0) === "again", "special overwrite 0");
  record(failures, map.get(-0) === "again", "special overwrite -0");
  record(failures, Object.is(read([...map.keys()], 0), 0), "special keeps zero key");

  map.set(31, "thirty-one");
  record(failures, map.has(31), "special new key has");
  record(failures, map.get(31) === "thirty-one", "special new key get");
  map.set(Number.NaN, "nan");
  record(failures, map.get(Number.NaN) === "nan", "special update NaN");
  map.set(Number.NaN, undefined);
  record(failures, map.has(Number.NaN), "special has NaN with undefined");
  record(failures, map.get(Number.NaN) === undefined, "special get undefined value");
  record(failures, map.delete(Number.NaN), "special delete NaN");
  record(failures, !map.has(Number.NaN), "special NaN gone");
  map.set(Number.NaN, "nan");
  map.set(33, undefined);
  record(failures, map.has(33), "special has undefined value");
  record(failures, map.get(33) === undefined, "special get undefined key 33");
  record(failures, map.delete(33), "special delete undefined value");
  record(failures, !map.has(33), "special undefined value gone");

  for (let write = 0; write < 45; write += 1) {
    map.set(1, String(write));
  }

  record(failures, map.get(1) === "44", "special writes read");
  record(failures, !map.delete(999), "special delete absent index");
  record(failures, map.delete(-0), "special delete -0");
  record(failures, !map.has(0), "special 0 gone");
  record(failures, !map.has(-0), "special -0 gone");
  record(failures, !map.delete(-0), "special delete -0 absent");
  record(failures, map.delete(Number.NaN), "special delete NaN after writes");
  record(failures, !map.has(Number.NaN), "special NaN gone after writes");

  map.clear();
  record(failures, map.size === 0, "special clear size");
  record(failures, !map.has(1), "special clear has");
  record(failures, map.get(1) === undefined, "special clear get");
  record(failures, map.at(0) === undefined, "special clear at");
  record(failures, [...map].length === 0, "special clear entries");

  const small = new MutableOrderedMap<number, string>(compareNumbers);

  for (let key = 0; key < 10; key += 1) {
    small.set(key, String(key));
  }

  for (let query = 0; query < 80; query += 1) {
    const key = query % 10;

    record(failures, small.has(key), `small has ${key}`);
    record(failures, small.get(key) === String(key), `small get ${key}`);
  }

  for (let write = 0; write < 15; write += 1) {
    small.set(0, String(write));
  }

  record(failures, small.get(0) === "14", "small overwrite after lookups");
  record(failures, small.size === 10, "small size");

  const set = new MutableOrderedSet<number>(compareNumbers);

  set.add(0).add(-0).add(Number.NaN);

  for (let value = 1; value <= 30; value += 1) {
    set.add(value);
  }

  record(failures, set.size === 32, "set size");

  for (let query = 0; query < 40; query += 1) {
    const key = query % 32;

    record(failures, set.has(key) === (key !== 31), `set warm has ${key}`);
  }

  record(failures, set.has(Number.NaN), "set has NaN");
  record(failures, set.has(0), "set has 0");
  record(failures, set.has(-0), "set has -0");
  record(failures, !set.has(999), "set has missing");
  record(failures, Object.is(read([...set], 0), 0), "set keeps first zero");

  set.add(-0);
  record(failures, Object.is(read([...set], 0), 0), "set keeps first zero after add");
  record(failures, set.size === 32, "set overwrite size");
  set.add(31);
  record(failures, set.has(31), "set add new");
  record(failures, set.delete(-0), "set delete -0");
  record(failures, !set.has(0), "set 0 gone");
  record(failures, !set.delete(-0), "set delete -0 absent");
  record(failures, set.delete(31), "set delete new");
  record(failures, !set.has(31), "set new gone");

  for (let write = 0; write < 40; write += 1) {
    set.add(1);
  }

  record(failures, set.has(1), "set has after writes");
  record(failures, !set.delete(999), "set delete absent");
  set.clear();
  record(failures, set.size === 0, "set clear size");
  record(failures, !set.has(1), "set clear has");
  record(failures, [...set].length === 0, "set clear values");

  return failures;
};

const checkReverseOrder = (): string[] => {
  const failures: string[] = [];
  const descending = reverseOrder(compareNumbers);
  const map = new MutableOrderedMap<number, string>(descending);

  map.set(0, "zero").set(-0, "changed").set(Number.NaN, "nan");

  for (let key = 1; key <= 30; key += 1) {
    map.set(key, String(key));
  }

  for (let query = 0; query < 40; query += 1) {
    map.has(query);
  }

  record(failures, map.has(Number.NaN), "reverse map has NaN");
  record(failures, map.has(-0), "reverse map has -0");
  record(failures, map.has(0), "reverse map has 0");
  record(failures, !map.has(999), "reverse map has missing");
  record(failures, map.get(-0) === "changed", "reverse map get -0");
  record(failures, map.get(Number.NaN) === "nan", "reverse map get NaN");

  const keys = [...map.keys()];

  record(
    failures,
    sameValues([read(keys, 0), read(keys, 1)], [Number.NaN, 30]),
    "reverse map first keys"
  );
  record(failures, Object.is(read(keys, keys.length - 1), 0), "reverse map last key");

  map.set(-0, "again");
  record(failures, map.get(0) === "again", "reverse map overwrite 0");
  record(failures, map.delete(0), "reverse map delete 0");
  record(failures, !map.has(-0), "reverse map -0 gone");
  record(failures, map.delete(Number.NaN), "reverse map delete NaN");

  const descendingStrings = reverseOrder(compareStrings);

  const set = MutableOrderedSet.from(
    Array.from({ length: 40 }, (_, index) => `s${index}`),
    descendingStrings
  );

  for (let query = 0; query < 60; query += 1) {
    set.has(query < 40 ? `s${query}` : `missing${query}`);
  }

  record(failures, set.has("s5"), "reverse set has hit");
  record(failures, !set.has("missing5"), "reverse set has miss");
  record(failures, sameValues([...set].slice(0, 2), ["s9", "s8"]), "reverse set order");
  record(failures, set.delete("s5"), "reverse set delete");
  record(failures, !set.delete("s5"), "reverse set delete absent");
  record(failures, set.add("s99").has("s99"), "reverse set add");
  set.clear();
  record(failures, !set.has("s99"), "reverse set clear");

  return failures;
};

const compareCaseInsensitive = (left: string, right: string): number => {
  const lowerLeft = left.toLowerCase();
  const lowerRight = right.toLowerCase();

  if (lowerLeft === lowerRight) {
    return 0;
  }

  return lowerLeft < lowerRight ? -1 : 1;
};

const compareAbsolute = (left: number, right: number): number => {
  const absoluteLeft = Math.abs(left);
  const absoluteRight = Math.abs(right);

  if (absoluteLeft === absoluteRight) {
    return 0;
  }

  return absoluteLeft < absoluteRight ? -1 : 1;
};

const mixedCase = (index: number, upper: string, lower: string): string =>
  index % 2 === 0 ? `${upper}${index}` : `${lower}${index}`;

const checkCustomComparators = (): string[] => {
  const failures: string[] = [];
  const map = new MutableOrderedMap<string, number>(compareCaseInsensitive);

  for (let index = 0; index < 40; index += 1) {
    map.set(mixedCase(index, "Item", "item"), index);
  }

  map.set("ALPHA", 100);
  record(failures, map.get("alpha") === 100, "case map get alpha");

  for (let query = 0; query < 80; query += 1) {
    const index = query % 40;
    const key = mixedCase(index, "item", "ITEM");

    record(failures, map.has(key), `case map has ${key}`);
    record(failures, map.get(key) === index, `case map get ${key}`);
  }

  record(failures, !map.has("missing"), "case map has missing");
  record(failures, map.get("missing") === undefined, "case map get missing");
  record(failures, map.size === 41, "case map size");
  record(failures, read([...map.keys()], 0) === "ALPHA", "case map first key");
  record(failures, map.delete("item5"), "case map delete equal");
  record(failures, !map.delete("ITEM5"), "case map delete again");
  record(failures, !map.has("item5"), "case map equal gone");

  const set = new MutableOrderedSet<string>(compareCaseInsensitive);

  for (let index = 0; index < 40; index += 1) {
    set.add(mixedCase(index, "Item", "item"));
  }

  set.add("ALPHA");

  for (let query = 0; query < 80; query += 1) {
    const index = query % 40;

    record(failures, set.has(mixedCase(index, "ITEM", "item")), `case set has ${index}`);
  }

  record(failures, set.has("ALPHA"), "case set has alpha");
  record(failures, !set.has("missing"), "case set has missing");
  record(failures, set.size === 41, "case set size");
  record(failures, set.delete("item7"), "case set delete equal");
  record(failures, !set.has("ITEM7"), "case set equal gone");

  const persistent = OrderedSet.from(
    Array.from({ length: 40 }, (_, index) => mixedCase(index, "Item", "item")),
    compareCaseInsensitive
  );

  for (let query = 0; query < 80; query += 1) {
    const index = query % 40;

    record(
      failures,
      persistent.has(mixedCase(index, "ITEM", "item")),
      `case persistent has ${index}`
    );
  }

  record(failures, !persistent.has("missing"), "case persistent has missing");
  record(failures, persistent.size === 40, "case persistent size");
  record(failures, persistent.add("ITEM0").size === 40, "case persistent add equal");
  record(failures, !persistent.delete("ITEM3").has("item3"), "case persistent delete equal");

  const absoluteMap = new MutableOrderedMap<number, string>(compareAbsolute);

  for (let index = 0; index < 40; index += 1) {
    absoluteMap.set(index, `positive${index}`);
    absoluteMap.set(-index, `negative${index}`);
  }

  for (let query = 0; query < 80; query += 1) {
    const index = query % 40;
    const lookup = query % 2 === 0 ? index : -index;

    record(failures, absoluteMap.has(lookup), `absolute map has ${lookup}`);
    record(failures, absoluteMap.get(lookup) === `negative${index}`, `absolute map get ${index}`);
  }

  record(failures, !absoluteMap.has(100), "absolute map has missing");
  record(failures, absoluteMap.size === 40, "absolute map size");
  record(
    failures,
    sameValues(
      [...absoluteMap.keys()],
      Array.from({ length: 40 }, (_, index) => index)
    ),
    "absolute map keys"
  );
  record(failures, absoluteMap.delete(-10), "absolute map delete equal");
  record(failures, !absoluteMap.has(10), "absolute map equal gone");
  record(failures, !absoluteMap.delete(-10), "absolute map delete again");

  const absoluteSet = new MutableOrderedSet<number>(compareAbsolute);

  for (let index = 0; index < 40; index += 1) {
    absoluteSet.add(index);
    absoluteSet.add(-index);
  }

  for (let query = 0; query < 80; query += 1) {
    const present = query < 40;
    const lookup = present ? -query : query;

    record(failures, absoluteSet.has(lookup) === present, `absolute set has ${query}`);
  }

  record(failures, absoluteSet.size === 40, "absolute set size");
  record(
    failures,
    sameValues(
      [...absoluteSet],
      Array.from({ length: 40 }, (_, index) => index)
    ),
    "absolute set values"
  );

  const absolutePersistent = OrderedSet.from(
    Array.from({ length: 40 }, (_, index) => index),
    compareAbsolute
  );

  for (let query = 0; query < 80; query += 1) {
    const index = query % 40;

    record(failures, absolutePersistent.has(-index), `absolute persistent has -${index}`);
    record(failures, absolutePersistent.has(index), `absolute persistent has ${index}`);
  }

  record(failures, !absolutePersistent.has(100), "absolute persistent has missing");
  record(failures, absolutePersistent.size === 40, "absolute persistent size");
  record(failures, absolutePersistent.add(-5).size === 40, "absolute persistent add equal");
  record(failures, !absolutePersistent.delete(-5).has(5), "absolute persistent delete equal");

  return failures;
};

const checkPersistentIndependence = (): string[] => {
  const failures: string[] = [];

  const parent = OrderedSet.from(
    Array.from({ length: 40 }, (_, index) => index),
    compareNumbers
  );

  for (let query = 0; query < 60; query += 1) {
    const key = query < 40 ? query : 1000 + query;

    record(failures, parent.has(key) === query < 40, `parent warm ${query}`);
  }

  record(failures, parent.has(0), "parent has 0");
  record(failures, !parent.has(999), "parent has missing");
  record(failures, parent.size === 40, "parent size");
  record(failures, parent.at(0) === 0, "parent at 0");
  record(failures, parent.at(10) === 10, "parent at 10");
  record(failures, sameValues(parent.toArray().slice(5, 8), [5, 6, 7]), "parent values");
  record(
    failures,
    sameValues(
      [...parent],
      Array.from({ length: 40 }, (_, index) => index)
    ),
    "parent iteration"
  );

  const child = parent.add(100);
  const shorter = parent.delete(0);
  const same = parent.delete(999);

  record(failures, child.has(100), "child has new");
  record(failures, !parent.has(100), "parent lacks new");
  record(failures, !shorter.has(0), "shorter lacks 0");
  record(failures, parent.has(0), "parent keeps 0");
  record(failures, same.size === 40, "parent same size after absent delete");

  for (let query = 0; query < 80; query += 1) {
    record(failures, child.has(query) === query < 40, `child warm ${query}`);
  }

  record(failures, child.has(100), "child still has new");
  record(failures, !parent.has(100), "parent still lacks new");
  record(failures, !shorter.has(100), "shorter lacks new");

  const grandchild = child.delete(100);

  record(failures, !grandchild.has(100), "grandchild lacks 100");
  record(failures, child.has(100), "child keeps 100");

  for (let query = 0; query < 60; query += 1) {
    grandchild.has(query);
  }

  record(failures, !grandchild.has(100), "grandchild still lacks 100");
  record(failures, grandchild.has(5), "grandchild has 5");
  record(failures, child.has(100), "child still has 100");

  return failures;
};

const checkPersistentSpecialValues = (): string[] => {
  const failures: string[] = [];
  const values: number[] = [0, -0, Number.NaN];

  for (let value = 1; value <= 30; value += 1) {
    values.push(value);
  }

  const set = OrderedSet.from(values, compareNumbers);

  record(failures, set.size === 32, "persistent special size");

  for (let query = 0; query < 60; query += 1) {
    const key = query < 32 ? query : 100 + query;

    record(failures, set.has(key) === query < 31, `persistent special warm ${query}`);
  }

  record(failures, set.has(0), "persistent special has 0");
  record(failures, set.has(-0), "persistent special has -0");
  record(failures, set.has(Number.NaN), "persistent special has NaN");
  record(failures, !set.has(999), "persistent special has missing");
  record(failures, Object.is(read([...set], 0), 0), "persistent special first zero");
  record(failures, set.at(0) === 0, "persistent special at 0");
  record(failures, set.at(10) === 10, "persistent special at 10");
  record(failures, sameValues(set.toArray().slice(1, 4), [1, 2, 3]), "persistent slice");

  const withoutZero = set.delete(-0);

  record(failures, !withoutZero.has(0), "persistent delete 0 via -0");
  record(failures, !withoutZero.has(-0), "persistent lack -0");
  record(failures, set.has(0), "persistent keeps 0");

  const withoutNaN = set.delete(Number.NaN);

  record(failures, !withoutNaN.has(Number.NaN), "persistent delete NaN");
  record(failures, set.has(Number.NaN), "persistent keeps NaN");

  const descending = OrderedSet.from(values, reverseOrder(compareNumbers));

  record(failures, descending.size === 32, "persistent reverse size");

  for (let query = 0; query < 60; query += 1) {
    const key = query < 32 ? query : 200 + query;

    record(failures, descending.has(key) === query < 31, `persistent reverse warm ${query}`);
  }

  record(failures, descending.has(0), "persistent reverse has 0");
  record(failures, descending.has(-0), "persistent reverse has -0");
  record(failures, descending.has(Number.NaN), "persistent reverse has NaN");
  record(failures, !descending.has(999), "persistent reverse has missing");

  const descendingValues = [...descending];

  record(
    failures,
    sameValues(descendingValues.slice(0, 2), [Number.NaN, 30]),
    "persistent reverse order"
  );
  record(
    failures,
    Object.is(read(descendingValues, descendingValues.length - 1), 0),
    "persistent reverse last zero"
  );
  record(failures, descending.add(-0).size === 32, "persistent reverse add equal");
  record(failures, !descending.delete(0).has(-0), "persistent reverse delete zero");

  const small: OrderedSet<number> = OrderedSet.from([1, 2, 3, 4, 5], compareNumbers);

  for (let query = 0; query < 80; query += 1) {
    const key = query % 10;

    record(failures, small.has(key) === (key >= 1 && key <= 5), `persistent small has ${key}`);
  }

  record(failures, small.size === 5, "persistent small size");
  record(failures, small.add(6).has(6), "persistent small add");

  return failures;
};

describe("lookup index", () => {
  it("matches a model across repeated index builds and drops", () => {
    expect(checkRandomIndex()).toStrictEqual([]);
  });

  it("keeps NaN, signed zeros and undefined values across index updates", () => {
    expect(checkSpecialValues()).toStrictEqual([]);
  });

  it("uses reverse order comparators with the hash index", () => {
    expect(checkReverseOrder()).toStrictEqual([]);
  });

  it("keeps tree equality for custom comparators after many lookups", () => {
    expect(checkCustomComparators()).toStrictEqual([]);
  });

  it("builds a separate index for each persistent version", () => {
    expect(checkPersistentIndependence()).toStrictEqual([]);
  });

  it("keeps persistent sets exact for NaN, signed zeros and reverse order", () => {
    expect(checkPersistentSpecialValues()).toStrictEqual([]);
  });
});
