import { describe, expect, it } from "vite-plus/test";

import { compareNumbers, reverseOrder } from "../src/comparator";
import type { Comparator } from "../src/comparator";
import { read } from "../src/internal/array";
import { MutableMultiMap } from "../src/mutable/multi-map";
import { MutableMultiSet } from "../src/mutable/multi-set";

type Entry<K, V> = readonly [K, V];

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

const countingComparator = <T>(
  compare: Comparator<T>
): {
  readonly compare: Comparator<T>;
  readonly calls: () => number;
  readonly reset: () => void;
} => {
  let calls = 0;

  return {
    compare: (left, right) => {
      calls += 1;

      return compare(left, right);
    },
    calls: () => calls,
    reset: () => {
      calls = 0;
    },
  };
};

const sameValues = <T>(left: readonly T[], right: readonly T[]): boolean =>
  left.length === right.length &&
  left.every((value, index) => Object.is(value, read(right, index)));

const sameEntries = <K, V>(
  left: readonly (readonly [K, V])[],
  right: readonly (readonly [K, V])[]
): boolean =>
  left.length === right.length &&
  left.every((entry, index) => {
    const other = read(right, index);

    return Object.is(entry[0], other[0]) && Object.is(entry[1], other[1]);
  });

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

const compareCaseInsensitive = (left: string, right: string): number => {
  const a = left.toLowerCase();
  const b = right.toLowerCase();

  if (a === b) {
    return 0;
  }

  return a < b ? -1 : 1;
};

const checkMultiSetEmpty = (): string[] => {
  const failures: string[] = [];
  const set = new MutableMultiSet<number>(compareNumbers);

  record(failures, set.size === 0, "multi empty size");
  record(failures, !set.has(1), "multi empty has");
  record(failures, set.count(1) === 0, "multi empty count");
  record(failures, !set.delete(1), "multi empty delete");
  record(failures, set.deleteAll(1) === 0, "multi empty deleteAll");
  record(failures, set.at(0) === undefined, "multi empty at 0");
  record(failures, set.at(-1) === undefined, "multi empty at -1");
  record(failures, set.rank(1) === 0, "multi empty rank");
  record(failures, set.first() === undefined, "multi empty first");
  record(failures, set.last() === undefined, "multi empty last");
  record(failures, set.lowerBound(1) === undefined, "multi empty lowerBound");
  record(failures, set.upperBound(1) === undefined, "multi empty upperBound");
  record(failures, set.floor(1) === undefined, "multi empty floor");
  record(failures, set.lower(1) === undefined, "multi empty lower");
  record(failures, [...set].length === 0, "multi empty iteration");
  record(failures, [...set.range(0, 10)].length === 0, "multi empty range");
  set.clear();
  record(failures, set.size === 0, "multi empty clear");

  return failures;
};

const checkMultiSetSingle = (): string[] => {
  const failures: string[] = [];
  const set = new MutableMultiSet<number>(compareNumbers, [5]);

  record(failures, set.size === 1, "multi single size");
  record(failures, set.has(5), "multi single has");
  record(failures, !set.has(4), "multi single has absent");
  record(failures, set.count(5) === 1, "multi single count");
  record(failures, set.count(4) === 0, "multi single count absent");
  record(failures, set.first() === 5, "multi single first");
  record(failures, set.last() === 5, "multi single last");
  record(failures, set.at(0) === 5, "multi single at 0");
  record(failures, set.at(-1) === 5, "multi single at -1");
  record(failures, set.at(1) === undefined, "multi single at high");
  record(failures, set.at(-2) === undefined, "multi single at low");
  record(failures, set.at(0.5) === undefined, "multi single at fractional");
  record(failures, set.rank(4) === 0, "multi single rank below");
  record(failures, set.rank(5) === 0, "multi single rank equal");
  record(failures, set.rank(6) === 1, "multi single rank above");
  record(failures, set.lowerBound(4) === 5, "multi single lowerBound below");
  record(failures, set.lowerBound(5) === 5, "multi single lowerBound equal");
  record(failures, set.lowerBound(6) === undefined, "multi single lowerBound above");
  record(failures, set.upperBound(4) === 5, "multi single upperBound below");
  record(failures, set.upperBound(5) === undefined, "multi single upperBound equal");
  record(failures, set.floor(4) === undefined, "multi single floor below");
  record(failures, set.floor(5) === 5, "multi single floor equal");
  record(failures, set.floor(6) === 5, "multi single floor above");
  record(failures, set.lower(4) === undefined, "multi single lower below");
  record(failures, set.lower(5) === undefined, "multi single lower equal");
  record(failures, set.lower(6) === 5, "multi single lower above");
  record(failures, sameValues([...set.range(5, 6)], [5]), "multi single range equal lower");
  record(failures, [...set.range(4, 5)].length === 0, "multi single range equal upper");
  record(failures, sameValues([...set.range(4, 6)], [5]), "multi single range around");
  record(failures, [...set.range(5, 5)].length === 0, "multi single range empty");
  record(failures, set.delete(5), "multi single delete");
  record(failures, set.size === 0, "multi single after delete size");
  record(failures, !set.delete(5), "multi single delete absent");
  record(failures, set.first() === undefined, "multi single after delete first");

  return failures;
};

const checkMultiSetDuplicates = (): string[] => {
  const failures: string[] = [];
  const set = MutableMultiSet.from([5, 1, 5, 3, 1, 2, 1], compareNumbers);
  const sorted = [1, 1, 1, 2, 3, 5, 5];

  record(failures, set.size === 7, "multi duplicates size");
  record(failures, sameValues([...set], sorted), "multi duplicates iteration");
  record(failures, set.count(1) === 3, "multi duplicates count 1");
  record(failures, set.count(5) === 2, "multi duplicates count 5");
  record(failures, set.count(4) === 0, "multi duplicates count 4");
  record(failures, set.has(3), "multi duplicates has 3");
  record(failures, !set.has(4), "multi duplicates has 4");
  record(failures, set.first() === 1, "multi duplicates first");
  record(failures, set.last() === 5, "multi duplicates last");
  record(failures, set.at(0) === 1, "multi duplicates at 0");
  record(failures, set.at(-1) === 5, "multi duplicates at -1");
  record(failures, set.at(-7) === 1, "multi duplicates at -size");
  record(failures, set.at(7) === undefined, "multi duplicates at size");
  record(failures, set.at(-8) === undefined, "multi duplicates at low");
  record(failures, set.at(Number.NaN) === undefined, "multi duplicates at NaN");
  record(failures, set.rank(0) === 0, "multi duplicates rank 0");
  record(failures, set.rank(1) === 0, "multi duplicates rank 1");
  record(failures, set.rank(2) === 3, "multi duplicates rank 2");
  record(failures, set.rank(4) === 5, "multi duplicates rank 4");
  record(failures, set.rank(6) === 7, "multi duplicates rank 6");
  record(failures, set.lowerBound(0) === 1, "multi duplicates lowerBound 0");
  record(failures, set.lowerBound(1) === 1, "multi duplicates lowerBound 1");
  record(failures, set.lowerBound(2) === 2, "multi duplicates lowerBound 2");
  record(failures, set.lowerBound(4) === 5, "multi duplicates lowerBound 4");
  record(failures, set.lowerBound(5) === 5, "multi duplicates lowerBound 5");
  record(failures, set.lowerBound(6) === undefined, "multi duplicates lowerBound 6");
  record(failures, set.upperBound(0) === 1, "multi duplicates upperBound 0");
  record(failures, set.upperBound(1) === 2, "multi duplicates upperBound 1");
  record(failures, set.upperBound(2) === 3, "multi duplicates upperBound 2");
  record(failures, set.upperBound(4) === 5, "multi duplicates upperBound 4");
  record(failures, set.upperBound(5) === undefined, "multi duplicates upperBound 5");
  record(failures, set.floor(0) === undefined, "multi duplicates floor 0");
  record(failures, set.floor(1) === 1, "multi duplicates floor 1");
  record(failures, set.floor(2) === 2, "multi duplicates floor 2");
  record(failures, set.floor(4) === 3, "multi duplicates floor 4");
  record(failures, set.floor(5) === 5, "multi duplicates floor 5");
  record(failures, set.floor(6) === 5, "multi duplicates floor 6");
  record(failures, set.lower(0) === undefined, "multi duplicates lower 0");
  record(failures, set.lower(1) === undefined, "multi duplicates lower 1");
  record(failures, set.lower(2) === 1, "multi duplicates lower 2");
  record(failures, set.lower(4) === 3, "multi duplicates lower 4");
  record(failures, set.lower(5) === 3, "multi duplicates lower 5");
  record(failures, set.lower(6) === 5, "multi duplicates lower 6");
  record(failures, sameValues([...set.range(1, 3)], [1, 1, 1, 2]), "multi range 1..3");
  record(failures, sameValues([...set.range(2, 4)], [2, 3]), "multi range 2..4");
  record(failures, sameValues([...set.range(5, 6)], [5, 5]), "multi range 5..6");
  record(failures, [...set.range(5, 5)].length === 0, "multi range empty equal");
  record(failures, [...set.range(3, 1)].length === 0, "multi range reversed");
  record(failures, set.delete(1), "multi delete oldest duplicate");
  record(failures, set.size === 6, "multi delete size");
  record(failures, set.count(1) === 2, "multi delete leaves duplicates");
  record(failures, sameValues([...set], [1, 1, 2, 3, 5, 5]), "multi delete iteration");
  record(failures, set.deleteAll(1) === 2, "multi deleteAll duplicates");
  record(failures, set.count(1) === 0, "multi deleteAll leaves none");
  record(failures, set.deleteAll(1) === 0, "multi deleteAll absent");
  record(failures, sameValues([...set], [2, 3, 5, 5]), "multi deleteAll iteration");
  record(failures, set.delete(5), "multi delete first 5");
  record(failures, set.delete(5), "multi delete last duplicate");
  record(failures, !set.delete(5), "multi delete after last duplicate");
  record(failures, sameValues([...set], [2, 3]), "multi delete remaining");
  set.add(5).add(5);
  record(failures, sameValues([...set], [2, 3, 5, 5]), "multi add after deleteAll");
  record(failures, set.deleteAll(5) === 2, "multi deleteAll re-added");
  set.add(4);
  record(failures, sameValues([...set], [2, 3, 4]), "multi add after deleteAll again");
  set.clear();
  record(failures, set.size === 0, "multi clear size");
  record(failures, [...set].length === 0, "multi clear iteration");
  record(failures, set.first() === undefined, "multi clear first");

  return failures;
};

const checkMultiSetEqualComparator = (): string[] => {
  const failures: string[] = [];
  const set = MutableMultiSet.from(["Banana", "apple", "APPLE", "banana"], compareCaseInsensitive);
  const expected = ["apple", "APPLE", "Banana", "banana"];

  record(failures, sameValues([...set], expected), "case iteration keeps originals");
  record(failures, set.count("APPLE") === 2, "case count APPLE");
  record(failures, set.count("pear") === 0, "case count absent");
  record(failures, set.has("aPPle"), "case has mixed");
  record(failures, !set.has("pear"), "case has absent");
  record(failures, set.first() === "apple", "case first");
  record(failures, set.last() === "banana", "case last");
  record(failures, set.lowerBound("APPLE") === "apple", "case lowerBound oldest equal");
  record(failures, set.upperBound("APPLE") === "Banana", "case upperBound next group");
  record(failures, set.floor("BANANA") === "banana", "case floor newest equal");
  record(failures, set.lower("BANANA") === "APPLE", "case lower previous group");
  record(failures, set.lowerBound("apricot") === "Banana", "case lowerBound between");
  record(failures, set.floor("apricot") === "APPLE", "case floor between");
  record(failures, sameValues([...set.range("APPLE", "BANANA")], ["apple", "APPLE"]), "case range");
  record(failures, [...set.range("Banana", "banana")].length === 0, "case range equal group");
  record(failures, set.delete("APPLE"), "case delete oldest");
  record(failures, sameValues([...set], ["APPLE", "Banana", "banana"]), "case delete keeps other");
  record(failures, set.deleteAll("BANANA") === 2, "case deleteAll group");
  record(failures, sameValues([...set], ["APPLE"]), "case deleteAll leaves one group");
  set.add("banana").add("Banana");
  record(
    failures,
    sameValues([...set], ["APPLE", "banana", "Banana"]),
    "case add again after deleteAll"
  );
  set.add("APPLE");
  record(
    failures,
    sameValues([...set], ["APPLE", "APPLE", "banana", "Banana"]),
    "case add equal appends"
  );

  return failures;
};

const checkMultiSetUndefined = (): string[] => {
  const failures: string[] = [];
  const set = new MutableMultiSet<number | undefined>(compareNullable);

  set.add(undefined).add(2).add(undefined).add(1);
  const expected: readonly (number | undefined)[] = [undefined, undefined, 1, 2];

  record(failures, set.size === 4, "undefined multi size");
  record(failures, sameValues([...set], expected), "undefined multi iteration");
  record(failures, set.has(undefined), "undefined multi has");
  record(failures, set.count(undefined) === 2, "undefined multi count");
  record(failures, set.count(1) === 1, "undefined multi count 1");
  record(failures, set.first() === undefined && set.size === 4, "undefined multi first");
  record(failures, set.last() === 2, "undefined multi last");
  record(failures, set.at(0) === undefined, "undefined multi at 0");
  record(failures, set.at(1) === undefined, "undefined multi at 1");
  record(failures, set.at(2) === 1, "undefined multi at 2");
  record(failures, set.at(3) === 2, "undefined multi at 3");
  record(failures, set.at(-1) === 2, "undefined multi at -1");
  record(failures, set.at(-2) === 1, "undefined multi at -2");
  record(failures, set.at(-3) === undefined, "undefined multi at -3");
  record(failures, set.rank(undefined) === 0, "undefined multi rank undefined");
  record(failures, set.rank(1) === 2, "undefined multi rank 1");
  record(failures, set.rank(2) === 3, "undefined multi rank 2");
  record(failures, set.lowerBound(0) === 1, "undefined multi lowerBound 0");
  record(failures, set.upperBound(undefined) === 1, "undefined multi upperBound undefined");
  record(failures, set.upperBound(0) === 1, "undefined multi upperBound 0");
  record(failures, set.floor(0) === undefined, "undefined multi floor stored");
  record(failures, set.lower(1) === undefined, "undefined multi lower stored");
  record(failures, set.lower(0) === undefined, "undefined multi lower below");
  record(
    failures,
    sameValues([...set.range(undefined, 1)], [undefined, undefined]),
    "undefined multi range"
  );
  record(failures, [...set.range(1, undefined)].length === 0, "undefined multi reversed range");
  record(failures, set.delete(undefined), "undefined multi delete oldest");
  record(failures, set.count(undefined) === 1, "undefined multi delete count");
  record(failures, set.delete(undefined), "undefined multi delete last");
  record(failures, !set.delete(undefined), "undefined multi delete absent");
  record(failures, !set.has(undefined), "undefined multi has after delete");
  set.add(undefined);
  record(failures, set.deleteAll(undefined) === 1, "undefined multi deleteAll");
  record(failures, sameValues([...set], [1, 2]), "undefined multi remaining");

  return failures;
};

const checkMultiSetSpecialNumbers = (): string[] => {
  const failures: string[] = [];
  const set = MutableMultiSet.from([Number.NaN, 0, -0, 1, 2, Number.NaN], compareNumbers);
  const expected: readonly number[] = [0, -0, 1, 2, Number.NaN, Number.NaN];

  record(failures, set.size === 6, "special multi size");
  record(failures, sameValues([...set], expected), "special multi iteration");
  record(failures, set.count(0) === 2, "special multi count 0");
  record(failures, set.count(-0) === 2, "special multi count -0");
  record(failures, set.count(Number.NaN) === 2, "special multi count NaN");
  record(failures, set.has(Number.NaN), "special multi has NaN");
  const lastValue = set.last();
  const penultimate = set.at(-2);

  record(failures, set.first() === 0, "special multi first");
  record(failures, lastValue !== undefined && Number.isNaN(lastValue), "special multi last");
  record(failures, Object.is(set.at(-1), Number.NaN), "special multi at -1");
  record(failures, penultimate !== undefined && Number.isNaN(penultimate), "special multi at -2");
  record(failures, set.rank(0) === 0, "special multi rank 0");
  record(failures, set.rank(1) === 2, "special multi rank 1");
  record(failures, set.rank(2) === 3, "special multi rank 2");
  record(failures, set.rank(Number.NaN) === 4, "special multi rank NaN");
  const upperTwo = set.upperBound(2);

  record(failures, set.lowerBound(0) === 0, "special multi lowerBound 0");
  record(failures, set.lowerBound(-0) === 0, "special multi lowerBound -0");
  record(failures, set.upperBound(0) === 1, "special multi upperBound 0");
  record(failures, upperTwo !== undefined && Number.isNaN(upperTwo), "special multi upperBound 2");
  record(failures, set.upperBound(Number.NaN) === undefined, "special multi upperBound NaN");
  record(failures, Object.is(set.floor(0), -0), "special multi floor 0");
  record(failures, Object.is(set.floor(-0), -0), "special multi floor -0");
  record(failures, set.floor(2) === 2, "special multi floor 2");
  record(failures, set.lower(0) === undefined, "special multi lower 0");
  record(failures, Object.is(set.lower(1), -0), "special multi lower 1");
  record(failures, set.lower(Number.NaN) === 2, "special multi lower NaN");
  record(failures, sameValues([...set.range(0, 2)], [0, -0, 1]), "special multi range");
  record(
    failures,
    sameValues([...set.range(1, Number.NaN)], [1, 2]),
    "special multi range upper NaN"
  );
  record(failures, set.delete(0), "special multi delete 0");
  record(failures, set.count(0) === 1, "special multi delete 0 count");
  record(failures, Object.is(set.first(), -0), "special multi delete oldest zero");
  record(failures, set.deleteAll(0) === 1, "special multi deleteAll zero");
  set.add(0).add(-0);
  record(failures, sameValues([...set.range(0, 1)], [0, -0]), "special multi re-add zero");
  record(failures, set.delete(Number.NaN), "special multi delete NaN");
  record(failures, set.delete(Number.NaN), "special multi delete last NaN");
  record(failures, !set.delete(Number.NaN), "special multi delete NaN absent");

  return failures;
};

const checkMultiSetReverse = (): string[] => {
  const failures: string[] = [];
  const order = reverseOrder(compareNumbers);
  const set = MutableMultiSet.from([3, 1, 2, 1], order);

  record(failures, sameValues([...set], [3, 2, 1, 1]), "reverse multi iteration");
  record(failures, set.first() === 3, "reverse multi first");
  record(failures, set.last() === 1, "reverse multi last");
  record(failures, set.lowerBound(3) === 3, "reverse multi lowerBound equal");
  record(failures, set.upperBound(3) === 2, "reverse multi upperBound equal");
  record(failures, set.floor(3) === 3, "reverse multi floor equal");
  record(failures, set.lower(3) === undefined, "reverse multi lower minimum");
  record(failures, set.lowerBound(2) === 2, "reverse multi lowerBound 2");
  record(failures, set.upperBound(2) === 1, "reverse multi upperBound 2");
  record(failures, set.floor(2) === 2, "reverse multi floor 2");
  record(failures, set.lower(2) === 3, "reverse multi lower 2");
  record(failures, sameValues([...set.range(2, 1)], [2]), "reverse multi range 2..1");
  record(failures, sameValues([...set.range(3, 1)], [3, 2]), "reverse multi range 3..1");
  record(failures, set.rank(2) === 1, "reverse multi rank 2");
  record(failures, set.count(1) === 2, "reverse multi count 1");

  return failures;
};

const modelInsert = (values: number[], value: number, compare: Comparator<number>): void => {
  let index = 0;

  while (index < values.length && compare(read(values, index), value) <= 0) {
    index += 1;
  }

  values.splice(index, 0, value);
};

const modelRank = (values: readonly number[], value: number): number => {
  let count = 0;

  for (const item of values) {
    if (compareNumbers(item, value) < 0) {
      count += 1;
    }
  }

  return count;
};

const modelLowerBound = (values: readonly number[], value: number): number | undefined =>
  values.find((item) => compareNumbers(item, value) >= 0);

const modelUpperBound = (values: readonly number[], value: number): number | undefined =>
  values.find((item) => compareNumbers(item, value) > 0);

const modelFloor = (values: readonly number[], value: number): number | undefined => {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    const item = read(values, index);

    if (compareNumbers(item, value) <= 0) {
      return item;
    }
  }

  return undefined;
};

const modelLower = (values: readonly number[], value: number): number | undefined => {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    const item = read(values, index);

    if (compareNumbers(item, value) < 0) {
      return item;
    }
  }

  return undefined;
};

const modelDeleteAllValues = (values: number[], value: number): number => {
  let removed = 0;

  for (let index = values.length - 1; index >= 0; index -= 1) {
    if (read(values, index) === value) {
      values.splice(index, 1);
      removed += 1;
    }
  }

  return removed;
};

const modelAt = (values: readonly number[], index: number): number | undefined => {
  if (!Number.isInteger(index)) {
    return undefined;
  }

  const normalized = index < 0 ? values.length + index : index;

  if (normalized < 0 || normalized >= values.length) {
    return undefined;
  }

  return read(values, normalized);
};

const modelRange = (values: readonly number[], lower: number, upper: number): readonly number[] => {
  if (compareNumbers(lower, upper) >= 0) {
    return [];
  }

  const result: number[] = [];

  for (const item of values) {
    if (compareNumbers(item, lower) >= 0 && compareNumbers(item, upper) < 0) {
      result.push(item);
    }
  }

  return result;
};

const runMultiSetRead = (
  failures: string[],
  label: string,
  set: MutableMultiSet<number>,
  values: readonly number[],
  value: number,
  choice: number,
  random: () => number
): void => {
  const index = randomInt(random, values.length + 6) - 3;

  if (choice === 4) {
    record(failures, set.has(value) === values.some((item) => item === value), `${label} has`);
  } else if (choice === 5) {
    const expected = values.filter((item) => item === value).length;

    record(failures, set.count(value) === expected, `${label} count`);
  } else if (choice === 8) {
    record(failures, Object.is(set.at(index), modelAt(values, index)), `${label} at(${index})`);
    record(failures, set.at(index + 0.5) === undefined, `${label} fractional at`);
  } else if (choice === 9) {
    record(failures, set.rank(value) === modelRank(values, value), `${label} rank`);
  } else if (choice === 10) {
    record(failures, Object.is(set.first(), values.at(0)), `${label} first`);
  } else if (choice === 11) {
    record(failures, Object.is(set.last(), values.at(-1)), `${label} last`);
  } else if (choice === 12) {
    record(
      failures,
      Object.is(set.lowerBound(value), modelLowerBound(values, value)),
      `${label} lowerBound`
    );
  } else if (choice === 13) {
    record(
      failures,
      Object.is(set.upperBound(value), modelUpperBound(values, value)),
      `${label} upperBound`
    );
  } else if (choice === 14) {
    record(failures, Object.is(set.floor(value), modelFloor(values, value)), `${label} floor`);
  } else if (choice === 15) {
    record(failures, Object.is(set.lower(value), modelLower(values, value)), `${label} lower`);
  } else if (choice === 16) {
    const upper = value + randomInt(random, 15) - 5;

    record(
      failures,
      sameValues([...set.range(value, upper)], modelRange(values, value, upper)),
      `${label} range(${value}, ${upper})`
    );
  } else if (choice === 17) {
    record(failures, sameValues([...set], values), `${label} iteration`);
    record(failures, set.size === values.length, `${label} size`);
  } else if (choice === 19) {
    record(failures, set.size === values.length, `${label} size steady`);
  }
};

const checkMultiSetModel = (): string[] => {
  const failures: string[] = [];
  const random = createRandom(135_791);
  const set = new MutableMultiSet<number>(compareNumbers);
  const values: number[] = [];

  for (let step = 0; step < 6000; step += 1) {
    const value = randomInt(random, 41) - 20;
    const choice = randomInt(random, 20);
    const label = `multi set step ${step}`;

    if (choice < 4) {
      set.add(value);
      modelInsert(values, value, compareNumbers);
      record(failures, set.size === values.length, `${label} size after add`);
    } else if (choice === 6) {
      const index = values.indexOf(value);
      const expected = index !== -1;

      if (expected) {
        values.splice(index, 1);
      }

      record(failures, set.delete(value) === expected, `${label} delete`);
    } else if (choice === 7) {
      const removed = modelDeleteAllValues(values, value);

      record(failures, set.deleteAll(value) === removed, `${label} deleteAll`);
    } else if (choice === 18) {
      set.clear();
      values.length = 0;
      record(failures, set.size === 0, `${label} clear size`);
      record(failures, [...set].length === 0, `${label} clear iteration`);
    } else {
      runMultiSetRead(failures, label, set, values, value, choice, random);
    }
  }

  return failures;
};

const sortedMedian = (sorted: readonly number[]): number => {
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 1
    ? read(sorted, middle)
    : (read(sorted, middle - 1) + read(sorted, middle)) / 2;
};

const multiSetMedian = (set: MutableMultiSet<number>): number | undefined => {
  if (set.size % 2 === 1) {
    return set.at(Math.floor(set.size / 2));
  }

  const lower = set.at(set.size / 2 - 1);
  const upper = set.at(-set.size / 2);

  if (lower === undefined || upper === undefined) {
    return undefined;
  }

  return (lower + upper) / 2;
};

const checkSlidingMedian = (): string[] => {
  const failures: string[] = [];
  const random = createRandom(246_813);
  const data = Array.from({ length: 240 }, () => randomInt(random, 101) - 50);
  const sizes = [1, 2, 7, 16, 35];

  for (const size of sizes) {
    const set = new MutableMultiSet<number>(compareNumbers);
    const window: number[] = [];

    for (let index = 0; index < data.length; index += 1) {
      const incoming = read(data, index);

      set.add(incoming);
      window.push(incoming);

      if (window.length > size) {
        const outgoing = window.shift();

        if (outgoing !== undefined) {
          set.delete(outgoing);
        }
      }

      if (window.length === size) {
        const sorted = [...window].toSorted(compareNumbers);
        const expected = sortedMedian(sorted);
        const actual = multiSetMedian(set);

        record(
          failures,
          actual !== undefined && Object.is(actual, expected),
          `window ${size} at ${index} median ${String(actual)}/${expected}`
        );
      }
    }
  }

  return failures;
};

const checkMultiMapEmpty = (): string[] => {
  const failures: string[] = [];
  const map = new MutableMultiMap<number, number>(compareNumbers);
  const empty = map.getAll(1);

  record(failures, map.size === 0, "multi map empty size");
  record(failures, !map.has(1), "multi map empty has");
  record(failures, map.count(1) === 0, "multi map empty count");
  record(failures, empty.length === 0 && Object.isFrozen(empty), "multi map empty getAll");
  record(failures, map.first(1) === undefined, "multi map empty first");
  record(failures, !map.delete(1, 2), "multi map empty delete");
  record(failures, map.deleteAll(1) === 0, "multi map empty deleteAll");
  record(failures, [...map.keys()].length === 0, "multi map empty keys");
  record(failures, [...map].length === 0, "multi map empty iteration");
  map.clear();
  record(failures, map.size === 0, "multi map empty clear");

  return failures;
};

const checkMultiMapSingle = (): string[] => {
  const failures: string[] = [];
  const map = new MutableMultiMap<number, number>(compareNumbers, [[5, 9]]);

  record(failures, map.size === 1, "multi map single size");
  record(failures, map.has(5), "multi map single has");
  record(failures, !map.has(4), "multi map single has absent");
  record(failures, map.count(5) === 1, "multi map single count");
  record(failures, map.count(4) === 0, "multi map single count absent");
  record(failures, sameValues(map.getAll(5), [9]), "multi map single getAll");
  record(failures, map.getAll(4).length === 0, "multi map single getAll absent");
  record(failures, map.first(5) === 9, "multi map single first");
  record(failures, map.first(4) === undefined, "multi map single first absent");
  record(failures, sameValues([...map.keys()], [5]), "multi map single keys");
  record(failures, sameEntries([...map], [[5, 9]]), "multi map single iteration");
  record(failures, !map.delete(5, 8), "multi map single delete wrong value");
  record(failures, map.size === 1, "multi map single delete wrong keeps size");
  record(failures, map.delete(5, 9), "multi map single delete");
  record(failures, map.size === 0, "multi map single deleted size");
  record(failures, !map.delete(5, 9), "multi map single delete absent");
  record(failures, [...map].length === 0, "multi map single after delete iteration");

  return failures;
};

const checkMultiMapBasics = (): string[] => {
  const failures: string[] = [];

  const map = new MutableMultiMap<number, string>(compareNumbers, [
    [2, "b"],
    [1, "a"],
    [2, "c"],
    [1, "d"],
    [3, "e"],
  ]);

  const ordered: readonly Entry<number, string>[] = [
    [1, "a"],
    [1, "d"],
    [2, "b"],
    [2, "c"],
    [3, "e"],
  ];

  record(failures, map.size === 5, "multi map size");
  record(failures, sameEntries([...map], ordered), "multi map iteration");
  record(failures, sameValues([...map.keys()], [1, 2, 3]), "multi map keys");
  record(failures, map.has(1), "multi map has 1");
  record(failures, map.has(3), "multi map has 3");
  record(failures, !map.has(4), "multi map has 4");
  record(failures, map.count(1) === 2, "multi map count 1");
  record(failures, map.count(2) === 2, "multi map count 2");
  record(failures, map.count(3) === 1, "multi map count 3");
  record(failures, map.count(4) === 0, "multi map count absent");
  record(failures, sameValues(map.getAll(2), ["b", "c"]), "multi map getAll 2");
  const values = map.getAll(4);

  record(
    failures,
    values.length === 0 && Object.isFrozen(values),
    "multi map getAll absent frozen"
  );
  const frozen = map.getAll(2);

  record(failures, Object.isFrozen(frozen), "multi map getAll frozen");
  record(failures, map.first(1) === "a", "multi map first 1");
  record(failures, map.first(3) === "e", "multi map first 3");
  record(failures, map.first(4) === undefined, "multi map first absent");
  map.add(1, "e");
  record(failures, map.count(1) === 3, "multi map add duplicate key");
  record(failures, sameValues(map.getAll(1), ["a", "d", "e"]), "multi map add insertion order");
  record(failures, map.delete(1, "d"), "multi map delete middle value");
  record(failures, sameValues(map.getAll(1), ["a", "e"]), "multi map delete removes matching");
  record(failures, !map.delete(1, "d"), "multi map delete removed value absent");
  record(failures, !map.delete(4, "x"), "multi map delete absent key");
  record(failures, map.deleteAll(2) === 2, "multi map deleteAll 2");
  record(failures, !map.has(2), "multi map deleteAll has 2 false");
  record(failures, map.deleteAll(2) === 0, "multi map deleteAll absent");
  record(failures, map.deleteAll(1) === 2, "multi map deleteAll 1");
  record(failures, !map.has(1), "multi map deleteAll has 1 false");
  record(failures, sameEntries([...map], [[3, "e"]]), "multi map remaining");
  map.add(2, "z");
  record(
    failures,
    sameEntries(
      [...map],
      [
        [2, "z"],
        [3, "e"],
      ]
    ),
    "multi map add after deleteAll"
  );
  record(failures, map.delete(3, "e"), "multi map delete last entry");
  record(failures, !map.delete(3, "e"), "multi map delete last again");
  record(failures, sameValues([...map.keys()], [2]), "multi map keys remaining");
  map.clear();
  record(failures, map.size === 0, "multi map clear size");
  record(failures, [...map.keys()].length === 0, "multi map clear keys");
  record(failures, map.first(2) === undefined, "multi map clear first");

  return failures;
};

const checkMultiMapObjectIs = (): string[] => {
  const failures: string[] = [];
  const map = new MutableMultiMap<number, number>(compareNumbers);

  record(failures, sameValues(map.getAll(1), []), "multi map object is empty frozen");
  map.add(1, Number.NaN).add(1, 0).add(1, -0).add(1, Number.NaN);
  record(
    failures,
    sameValues(map.getAll(1), [Number.NaN, 0, -0, Number.NaN]),
    "multi map object is getAll"
  );
  record(failures, map.delete(1, Number.NaN), "multi map delete oldest NaN");
  record(failures, sameValues(map.getAll(1), [0, -0, Number.NaN]), "multi map delete NaN leaves");
  record(failures, map.delete(1, 0), "multi map delete positive zero");
  record(failures, sameValues(map.getAll(1), [-0, Number.NaN]), "multi map delete 0 keeps -0");
  record(failures, map.delete(1, -0), "multi map delete negative zero");
  record(failures, sameValues(map.getAll(1), [Number.NaN]), "multi map delete -0 keeps NaN");
  record(failures, !map.delete(1, 0), "multi map delete wrong zero");
  record(failures, map.delete(1, Number.NaN), "multi map delete last NaN");
  record(failures, map.count(1) === 0, "multi map object is count empty");
  record(failures, !map.has(1), "multi map object is has false");
  map.add(1, Number.NaN).add(1, Number.NaN);
  record(failures, map.deleteAll(1) === 2, "multi map deleteAll NaN values");
  record(failures, map.size === 0, "multi map object is empty");

  return failures;
};

const checkMultiMapUndefined = (): string[] => {
  const failures: string[] = [];

  const map = new MutableMultiMap<number | undefined, string | undefined>(compareNullable, [
    [undefined, undefined],
    [undefined, "u"],
    [0, "zero"],
    [1, undefined],
  ]);

  const expectedUndefined: readonly (string | undefined)[] = [undefined, "u"];

  record(failures, map.size === 4, "map undefined size");
  record(failures, sameValues([...map.keys()], [undefined, 0, 1]), "map undefined keys");
  record(failures, map.has(undefined), "map undefined has key");
  record(failures, map.count(undefined) === 2, "map undefined count");
  record(failures, map.count(0) === 1, "map undefined count 0");
  record(failures, map.count(2) === 0, "map undefined count absent");
  record(failures, sameValues(map.getAll(undefined), expectedUndefined), "map undefined getAll");
  record(failures, sameValues(map.getAll(1), [undefined]), "map undefined getAll value");
  record(failures, map.first(undefined) === undefined, "map undefined first stored undefined");
  record(failures, map.first(0) === "zero", "map undefined first 0");
  record(failures, map.first(1) === undefined, "map undefined first value undefined");
  record(failures, map.first(2) === undefined, "map undefined first absent");
  record(failures, map.delete(undefined, undefined), "map undefined delete oldest");
  record(failures, sameValues(map.getAll(undefined), ["u"]), "map undefined delete oldest leaves");
  record(failures, map.delete(undefined, "u"), "map undefined delete last key");
  record(failures, !map.has(undefined), "map undefined deleted has false");
  record(failures, map.deleteAll(0) === 1, "map undefined deleteAll 0");
  record(failures, map.delete(1, undefined), "map undefined delete 1 undefined value");
  record(failures, map.size === 0, "map undefined emptied");

  return failures;
};

const checkMultiMapSpecialNumbers = (): string[] => {
  const failures: string[] = [];
  const map = new MutableMultiMap<number, string>(compareNumbers);

  map.add(0, "zero").add(-0, "negative").add(Number.NaN, "nan").add(1, "one");
  record(failures, map.size === 4, "map special size");
  record(failures, map.count(0) === 2, "map special count 0");
  record(failures, map.count(-0) === 2, "map special count -0");
  record(failures, map.count(Number.NaN) === 1, "map special count NaN");
  record(failures, sameValues(map.getAll(0), ["zero", "negative"]), "map special getAll 0");
  record(failures, sameValues(map.getAll(Number.NaN), ["nan"]), "map special getAll NaN");
  record(failures, map.first(0) === "zero", "map special first 0");
  record(failures, map.first(Number.NaN) === "nan", "map special first NaN");
  record(failures, sameValues([...map.keys()], [0, 1, Number.NaN]), "map special keys");
  record(failures, map.delete(0, "zero"), "map special delete zero");
  record(failures, sameValues(map.getAll(-0), ["negative"]), "map special -0 remains");
  record(failures, map.deleteAll(0) === 1, "map special deleteAll zero");
  record(failures, !map.has(0), "map special no zero");
  record(failures, map.delete(Number.NaN, "nan"), "map special delete NaN");
  record(failures, !map.has(Number.NaN), "map special no NaN");
  record(failures, sameValues([...map.keys()], [1]), "map special keys remaining");

  return failures;
};

const checkMultiMapReverse = (): string[] => {
  const failures: string[] = [];
  const order = reverseOrder(compareNumbers);

  const map = MutableMultiMap.from<number, string>(
    [
      [1, "a"],
      [3, "c"],
      [2, "b"],
      [1, "d"],
    ],
    order
  );

  const entries: readonly Entry<number, string>[] = [
    [3, "c"],
    [2, "b"],
    [1, "a"],
    [1, "d"],
  ];

  record(failures, sameEntries([...map], entries), "map reverse iteration");
  record(failures, sameValues([...map.keys()], [3, 2, 1]), "map reverse keys");
  record(failures, map.first(1) === "a", "map reverse first 1");
  record(failures, sameValues(map.getAll(1), ["a", "d"]), "map reverse getAll 1");
  record(failures, map.count(1) === 2, "map reverse count 1");

  return failures;
};

const checkMultiMapEqualComparator = (): string[] => {
  const failures: string[] = [];
  const map = new MutableMultiMap<string, number>(compareCaseInsensitive);

  map.add("Banana", 1).add("apple", 2).add("APPLE", 3).add("banana", 4);
  record(failures, sameValues(map.getAll("APPLE"), [2, 3]), "map case getAll");
  record(failures, map.count("aPPle") === 2, "map case count");
  record(failures, sameValues([...map.keys()], ["apple", "Banana"]), "map case keys originals");
  record(
    failures,
    sameEntries(
      [...map],
      [
        ["apple", 2],
        ["APPLE", 3],
        ["Banana", 1],
        ["banana", 4],
      ]
    ),
    "map case iteration originals"
  );
  record(failures, map.delete("APPLE", 2), "map case delete by value");
  record(failures, sameValues(map.getAll("apple"), [3]), "map case delete leaves");
  record(failures, map.deleteAll("BANANA") === 2, "map case deleteAll");
  record(failures, [...map.keys()].length === 1, "map case keys after deleteAll");

  return failures;
};

const modelEntryInsert = (entries: Entry<number, number>[], key: number, value: number): void => {
  let index = entries.length;

  for (let position = 0; position < entries.length; position += 1) {
    if (read(entries, position)[0] > key) {
      index = position;
      break;
    }
  }

  entries.splice(index, 0, [key, value]);
};

const modelEntriesFor = (
  entries: readonly Entry<number, number>[],
  key: number
): readonly number[] => {
  const values: number[] = [];

  for (const entry of entries) {
    if (entry[0] === key) {
      values.push(entry[1]);
    }
  }

  return values;
};

const modelFirst = (entries: readonly Entry<number, number>[], key: number): number | undefined => {
  for (const entry of entries) {
    if (entry[0] === key) {
      return entry[1];
    }
  }

  return undefined;
};

const modelEntryDelete = (
  entries: Entry<number, number>[],
  key: number,
  value: number
): boolean => {
  const index = entries.findIndex((entry) => entry[0] === key && Object.is(entry[1], value));

  if (index === -1) {
    return false;
  }

  entries.splice(index, 1);

  return true;
};

const modelEntryDeleteAll = (entries: Entry<number, number>[], key: number): number => {
  let removed = 0;

  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (read(entries, index)[0] === key) {
      entries.splice(index, 1);
      removed += 1;
    }
  }

  return removed;
};

const modelKeys = (entries: readonly Entry<number, number>[]): readonly number[] => {
  const keys: number[] = [];

  for (const entry of entries) {
    if (keys.length === 0 || read(keys, keys.length - 1) !== entry[0]) {
      keys.push(entry[0]);
    }
  }

  return keys;
};

const checkMultiMapModel = (): string[] => {
  const failures: string[] = [];
  const random = createRandom(975_311);
  const map = new MutableMultiMap<number, number>(compareNumbers);
  const entries: Entry<number, number>[] = [];
  const values = [0, -0, 1, 2, Number.NaN, 7];

  for (let step = 0; step < 6000; step += 1) {
    const key = randomInt(random, 17) - 8;
    const value = read(values, randomInt(random, values.length));
    const choice = randomInt(random, 16);
    const label = `multi map step ${step}`;

    if (choice < 4) {
      map.add(key, value);
      modelEntryInsert(entries, key, value);
      record(failures, map.size === entries.length, `${label} size after add`);
    } else if (choice === 4) {
      record(failures, map.has(key) === entries.some((entry) => entry[0] === key), `${label} has`);
    } else if (choice === 5) {
      const expected = entries.filter((entry) => entry[0] === key).length;

      record(failures, map.count(key) === expected, `${label} count`);
    } else if (choice === 6) {
      record(
        failures,
        sameValues(map.getAll(key), modelEntriesFor(entries, key)),
        `${label} getAll`
      );
    } else if (choice === 7) {
      record(failures, Object.is(map.first(key), modelFirst(entries, key)), `${label} first`);
    } else if (choice === 8) {
      const expected = modelEntryDelete(entries, key, value);

      record(failures, map.delete(key, value) === expected, `${label} delete`);
    } else if (choice === 9) {
      const expected = modelEntryDeleteAll(entries, key);

      record(failures, map.deleteAll(key) === expected, `${label} deleteAll`);
    } else if (choice === 10) {
      record(failures, sameValues([...map.keys()], modelKeys(entries)), `${label} keys`);
    } else if (choice === 11) {
      record(failures, sameEntries([...map], entries), `${label} iteration`);
      record(failures, map.size === entries.length, `${label} size`);
    } else if (choice === 12) {
      map.clear();
      entries.length = 0;
      record(failures, map.size === 0, `${label} clear size`);
      record(failures, [...map].length === 0, `${label} clear iteration`);
      record(failures, [...map.keys()].length === 0, `${label} clear keys`);
    } else if (choice === 13) {
      record(
        failures,
        sameValues(map.getAll(key), modelEntriesFor(entries, key)) &&
          Object.isFrozen(map.getAll(key)),
        `${label} getAll frozen`
      );
    } else if (choice === 14) {
      record(failures, map.size === entries.length, `${label} size steady`);
    } else {
      record(
        failures,
        sameEntries([...map], entries) && map.size === entries.length,
        `${label} iteration steady`
      );
    }
  }

  return failures;
};

describe("mutable multiset", () => {
  it("handles empty and single-item collections for every method", () => {
    expect([...checkMultiSetEmpty(), ...checkMultiSetSingle()]).toStrictEqual([]);
  });

  it("keeps duplicates, deletes oldest, deleteAll and re-adds", () => {
    expect(checkMultiSetDuplicates()).toStrictEqual([]);
  });

  it("keeps each original value when a comparator treats different values as equal", () => {
    expect(checkMultiSetEqualComparator()).toStrictEqual([]);
  });

  it("stores undefined with a comparator that orders it", () => {
    expect(checkMultiSetUndefined()).toStrictEqual([]);
  });

  it("handles NaN and signed zero with compareNumbers", () => {
    expect(checkMultiSetSpecialNumbers()).toStrictEqual([]);
  });

  it("follows reverseOrder in search methods and iteration", () => {
    expect(checkMultiSetReverse()).toStrictEqual([]);
  });

  it("matches a sorted-array model across random operations", () => {
    expect(checkMultiSetModel()).toStrictEqual([]);
  });

  it("matches sorting each window for the sliding-window median", () => {
    expect(checkSlidingMedian()).toStrictEqual([]);
  });

  it("uses O(k log n) comparisons for deleteAll and O(log n + k) for range", () => {
    for (const size of [128, 1024, 8192] as const) {
      const counter = countingComparator(compareNumbers);
      const set = new MutableMultiSet<number>(counter.compare);

      for (let index = 0; index < size; index += 1) {
        set.add(1);
      }

      counter.reset();

      expect(set.deleteAll(1)).toBe(size);

      const removedCalls = counter.calls();

      expect(removedCalls).toBeGreaterThan(size * 4);
      expect(removedCalls).toBeLessThanOrEqual(size * (2 * Math.ceil(Math.log2(size)) + 4));

      for (let index = 0; index < size; index += 1) {
        set.add(1);
      }

      counter.reset();

      expect(set.deleteAll(2)).toBe(0);

      const missingCalls = counter.calls();

      expect(missingCalls).toBeGreaterThan(0);
      expect(missingCalls).toBeLessThanOrEqual(2 * Math.ceil(Math.log2(size + 1)));

      counter.reset();

      expect([...set.range(1, 2)]).toHaveLength(size);

      const rangeCalls = counter.calls();

      expect(rangeCalls).toBeGreaterThanOrEqual(size);
      expect(rangeCalls).toBeLessThanOrEqual(size + 2 * Math.ceil(Math.log2(size + 1)) + 2);
    }
  });
});

describe("mutable multimap", () => {
  it("handles empty and single-entry collections for every method", () => {
    expect([...checkMultiMapEmpty(), ...checkMultiMapSingle()]).toStrictEqual([]);
  });

  it("sorts keys and keeps repeated entries and keys in insertion order", () => {
    expect(checkMultiMapBasics()).toStrictEqual([]);
  });

  it("matches values by Object.is when deleting", () => {
    expect(checkMultiMapObjectIs()).toStrictEqual([]);
  });

  it("stores undefined keys and values with a comparator that orders them", () => {
    expect(checkMultiMapUndefined()).toStrictEqual([]);
  });

  it("handles NaN and signed zero keys with compareNumbers", () => {
    expect(checkMultiMapSpecialNumbers()).toStrictEqual([]);
  });

  it("follows reverseOrder for keys and iteration", () => {
    expect(checkMultiMapReverse()).toStrictEqual([]);
  });

  it("keeps distinct original keys for a comparator that treats them as equal", () => {
    expect(checkMultiMapEqualComparator()).toStrictEqual([]);
  });

  it("matches a sorted-array model across random operations", () => {
    expect(checkMultiMapModel()).toStrictEqual([]);
  });

  it("uses O(n) keys comparisons and O(k log n) comparisons for deleteAll", () => {
    for (const size of [128, 1024, 8192] as const) {
      const counter = countingComparator(compareNumbers);
      const map = new MutableMultiMap<number, number>(counter.compare);

      for (let index = 0; index < size; index += 1) {
        map.add(1, index);
      }

      counter.reset();

      expect([...map.keys()]).toStrictEqual([1]);

      const keysCalls = counter.calls();

      expect(keysCalls).toBeGreaterThanOrEqual(size - 1);
      expect(keysCalls).toBeLessThanOrEqual(size);

      counter.reset();

      expect(map.deleteAll(1)).toBe(size);

      const removedCalls = counter.calls();

      expect(removedCalls).toBeGreaterThan(size * 4);
      expect(removedCalls).toBeLessThanOrEqual(size * (2 * Math.ceil(Math.log2(size)) + 4));

      for (let index = 0; index < size; index += 1) {
        map.add(1, index);
      }

      counter.reset();

      expect(map.deleteAll(2)).toBe(0);

      const missingCalls = counter.calls();

      expect(missingCalls).toBeGreaterThan(0);
      expect(missingCalls).toBeLessThanOrEqual(2 * Math.ceil(Math.log2(size + 1)));
    }
  });
});
