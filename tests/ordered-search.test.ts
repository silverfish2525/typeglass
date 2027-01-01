import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { compareNumbers, reverseOrder } from "../src/comparator";
import type { Comparator } from "../src/comparator";
import { read } from "../src/internal/array";
import { MutableOrderedMap } from "../src/mutable/ordered-map";
import { MutableOrderedSet } from "../src/mutable/ordered-set";
import { OrderedSet } from "../src/persistent/ordered-set";

type Entry = readonly [number, number];

const record = (failures: string[], condition: boolean, message: string): void => {
  if (!condition) {
    failures.push(message);
  }
};

const sameValue = <T>(left: T, right: T): boolean => Object.is(left, right);

const sameEntry = (
  left: readonly [number, number] | undefined,
  right: readonly [number, number] | undefined
): boolean => {
  if (left === undefined || right === undefined) {
    return left === right;
  }

  return Object.is(left[0], right[0]) && Object.is(left[1], right[1]);
};

const mapEntryOf = (value: number | undefined): readonly [number, number] | undefined =>
  value === undefined ? undefined : [value, value * 10];

const lowerBoundModel = (
  sorted: readonly number[],
  query: number,
  compare: Comparator<number>
): number | undefined => sorted.find((value) => compare(value, query) >= 0);

const upperBoundModel = (
  sorted: readonly number[],
  query: number,
  compare: Comparator<number>
): number | undefined => sorted.find((value) => compare(value, query) > 0);

const floorModel = (
  sorted: readonly number[],
  query: number,
  compare: Comparator<number>
): number | undefined => {
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const value = read(sorted, index);

    if (compare(value, query) <= 0) {
      return value;
    }
  }

  return undefined;
};

const lowerModel = (
  sorted: readonly number[],
  query: number,
  compare: Comparator<number>
): number | undefined => {
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const value = read(sorted, index);

    if (compare(value, query) < 0) {
      return value;
    }
  }

  return undefined;
};

const checkNumberQueries = (
  failures: string[],
  label: string,
  compare: Comparator<number>,
  keys: readonly number[],
  queries: readonly number[]
): void => {
  const sorted = [...keys].toSorted(compare);
  const entries: Entry[] = sorted.map((key): Entry => [key, key * 10]);
  const map = MutableOrderedMap.from(entries, compare);
  const mutable = MutableOrderedSet.from(keys, compare);
  const persistent = OrderedSet.from(keys, compare);

  record(failures, sameEntry(map.first(), read(entries, 0)), `${label} map first`);
  record(
    failures,
    sameEntry(map.last(), entries.length === 0 ? undefined : read(entries, entries.length - 1)),
    `${label} map last`
  );
  record(failures, sameValue(mutable.first(), sorted.at(0)), `${label} mutable first`);
  record(failures, sameValue(mutable.last(), sorted.at(-1)), `${label} mutable last`);
  record(failures, sameValue(persistent.first(), sorted.at(0)), `${label} persistent first`);
  record(failures, sameValue(persistent.last(), sorted.at(-1)), `${label} persistent last`);

  for (const query of queries) {
    const lowerBound = lowerBoundModel(sorted, query, compare);
    const upperBound = upperBoundModel(sorted, query, compare);
    const floor = floorModel(sorted, query, compare);
    const lower = lowerModel(sorted, query, compare);

    record(
      failures,
      sameEntry(map.lowerBound(query), mapEntryOf(lowerBound)),
      `${label} map lowerBound(${query})`
    );
    record(
      failures,
      sameEntry(map.upperBound(query), mapEntryOf(upperBound)),
      `${label} map upperBound(${query})`
    );
    record(
      failures,
      sameEntry(map.floor(query), mapEntryOf(floor)),
      `${label} map floor(${query})`
    );
    record(
      failures,
      sameEntry(map.lower(query), mapEntryOf(lower)),
      `${label} map lower(${query})`
    );
    record(
      failures,
      sameValue(mutable.lowerBound(query), lowerBound),
      `${label} mutable lowerBound(${query})`
    );
    record(
      failures,
      sameValue(mutable.upperBound(query), upperBound),
      `${label} mutable upperBound(${query})`
    );
    record(failures, sameValue(mutable.floor(query), floor), `${label} mutable floor(${query})`);
    record(failures, sameValue(mutable.lower(query), lower), `${label} mutable lower(${query})`);
    record(
      failures,
      sameValue(persistent.lowerBound(query), lowerBound),
      `${label} persistent lowerBound(${query})`
    );
    record(
      failures,
      sameValue(persistent.upperBound(query), upperBound),
      `${label} persistent upperBound(${query})`
    );
    record(
      failures,
      sameValue(persistent.floor(query), floor),
      `${label} persistent floor(${query})`
    );
    record(
      failures,
      sameValue(persistent.lower(query), lower),
      `${label} persistent lower(${query})`
    );
  }
};

const checkEmpty = (): string[] => {
  const failures: string[] = [];
  const map = new MutableOrderedMap<number, number>(compareNumbers);
  const mutable = new MutableOrderedSet<number>(compareNumbers);
  const persistent = OrderedSet.empty(compareNumbers);

  record(failures, map.first() === undefined, "empty map first");
  record(failures, map.last() === undefined, "empty map last");
  record(failures, map.lowerBound(0) === undefined, "empty map lowerBound");
  record(failures, map.upperBound(0) === undefined, "empty map upperBound");
  record(failures, map.floor(0) === undefined, "empty map floor");
  record(failures, map.lower(0) === undefined, "empty map lower");
  record(failures, mutable.first() === undefined, "empty mutable first");
  record(failures, mutable.last() === undefined, "empty mutable last");
  record(failures, mutable.lowerBound(0) === undefined, "empty mutable lowerBound");
  record(failures, mutable.upperBound(0) === undefined, "empty mutable upperBound");
  record(failures, mutable.floor(0) === undefined, "empty mutable floor");
  record(failures, mutable.lower(0) === undefined, "empty mutable lower");

  const persistentResults: readonly (number | undefined)[] = [
    persistent.first(),
    persistent.last(),
    persistent.lowerBound(0),
    persistent.upperBound(0),
    persistent.floor(0),
    persistent.lower(0),
  ];

  record(
    failures,
    persistentResults.every((value) => value === undefined),
    "empty persistent searches"
  );

  return failures;
};

const checkSingle = (): string[] => {
  const failures: string[] = [];
  const queries = [-1, 5, 6];

  checkNumberQueries(failures, "single forward", compareNumbers, [5], queries);
  checkNumberQueries(failures, "single reverse", reverseOrder(compareNumbers), [5], queries);

  return failures;
};

const checkBounds = (): string[] => {
  const failures: string[] = [];
  const keys = [3, 7, 11, 15];
  const queries = [-5, 0, 3, 5, 7, 9, 11, 13, 15, 18, 25];

  checkNumberQueries(failures, "forward", compareNumbers, keys, queries);
  checkNumberQueries(failures, "reverse", reverseOrder(compareNumbers), keys, queries);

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

  const map = new MutableOrderedMap<number | undefined, string | undefined>(compareNullable, [
    [undefined, undefined],
    [0, "zero"],
    [1, "one"],
  ]);

  const mutable = new MutableOrderedSet<number | undefined>(compareNullable, [undefined, 0, 1]);
  const persistent = OrderedSet.from<number | undefined>([undefined, 0, 1], compareNullable);

  const first = map.first();

  record(
    failures,
    first !== undefined && first[0] === undefined && first[1] === undefined,
    "undefined map first stored"
  );
  record(failures, map.last()?.[0] === 1, "undefined map last");
  record(failures, map.lowerBound(undefined)?.[0] === undefined, "undefined map lowerBound");
  record(failures, map.upperBound(undefined)?.[0] === 0, "undefined map upperBound");
  record(failures, map.floor(undefined)?.[0] === undefined, "undefined map floor");
  record(failures, map.lower(undefined) === undefined, "undefined map lower none");
  record(failures, map.lower(0)?.[0] === undefined, "undefined map lower stored");
  record(failures, map.lowerBound(-1)?.[0] === 0, "undefined map lowerBound between");
  record(failures, map.upperBound(1) === undefined, "undefined map above all");
  record(failures, map.floor(-1)?.[0] === undefined, "undefined map floor between stored");
  record(failures, map.lower(-1)?.[0] === undefined, "undefined map lower between stored");
  record(failures, map.lowerBound(0)?.[0] === 0, "undefined map lowerBound 0");
  record(failures, map.upperBound(0)?.[0] === 1, "undefined map upperBound 0");
  record(failures, map.floor(1)?.[0] === 1, "undefined map floor 1");
  record(failures, mutable.first() === undefined && mutable.size === 3, "undefined mutable first");
  record(failures, mutable.last() === 1, "undefined mutable last");
  record(failures, mutable.lowerBound(undefined) === undefined, "undefined mutable lowerBound");
  record(failures, mutable.upperBound(undefined) === 0, "undefined mutable upperBound");
  record(failures, mutable.floor(undefined) === undefined, "undefined mutable floor");
  record(failures, mutable.lower(undefined) === undefined, "undefined mutable lower none");
  record(failures, mutable.lower(0) === undefined, "undefined mutable lower stored");
  record(failures, mutable.lowerBound(-1) === 0, "undefined mutable lowerBound between");
  record(failures, mutable.upperBound(1) === undefined, "undefined mutable above all");
  record(failures, mutable.floor(-1) === undefined, "undefined mutable floor between stored");
  record(failures, mutable.lower(-1) === undefined, "undefined mutable lower between stored");
  record(failures, mutable.lowerBound(0) === 0, "undefined mutable lowerBound 0");
  record(failures, mutable.upperBound(0) === 1, "undefined mutable upperBound 0");
  record(failures, mutable.floor(1) === 1, "undefined mutable floor 1");
  record(
    failures,
    persistent.first() === undefined && persistent.size === 3,
    "undefined persistent first"
  );
  record(failures, persistent.last() === 1, "undefined persistent last");
  record(
    failures,
    persistent.lowerBound(undefined) === undefined,
    "undefined persistent lowerBound"
  );
  record(failures, persistent.upperBound(undefined) === 0, "undefined persistent upperBound");
  record(failures, persistent.floor(undefined) === undefined, "undefined persistent floor");
  record(failures, persistent.lower(undefined) === undefined, "undefined persistent lower none");
  record(failures, persistent.lower(0) === undefined, "undefined persistent lower stored");
  record(failures, persistent.lowerBound(-1) === 0, "undefined persistent lowerBound between");
  record(failures, persistent.upperBound(1) === undefined, "undefined persistent above all");
  record(failures, persistent.floor(-1) === undefined, "undefined persistent floor between stored");
  record(failures, persistent.lower(-1) === undefined, "undefined persistent lower between stored");
  record(failures, persistent.lowerBound(0) === 0, "undefined persistent lowerBound 0");
  record(failures, persistent.upperBound(0) === 1, "undefined persistent upperBound 0");
  record(failures, persistent.floor(1) === 1, "undefined persistent floor 1");

  return failures;
};

const checkSpecialNumbers = (): string[] => {
  const failures: string[] = [];
  const keys = [2, 0, 1, Number.NaN, -0];
  const sorted = [0, 1, 2, Number.NaN];

  const map = new MutableOrderedMap<number, number>(compareNumbers, [
    [2, 20],
    [0, 0],
    [1, 10],
    [Number.NaN, -1],
  ]);

  const mutable = MutableOrderedSet.from(keys, compareNumbers);
  const persistent = OrderedSet.from(keys, compareNumbers);

  record(failures, sameEntry(map.first(), [0, 0]), "special map first");
  record(failures, map.last() !== undefined && Number.isNaN(map.last()?.[0]), "special map last");
  record(
    failures,
    map.lowerBound(Number.NaN) !== undefined && Number.isNaN(map.lowerBound(Number.NaN)?.[0]),
    "special map lowerBound NaN"
  );
  record(failures, map.upperBound(Number.NaN) === undefined, "special map upperBound NaN");
  record(
    failures,
    map.floor(Number.NaN) !== undefined && Number.isNaN(map.floor(Number.NaN)?.[0]),
    "special map floor NaN"
  );
  record(failures, map.lower(Number.NaN)?.[0] === 2, "special map lower NaN");
  record(failures, map.lowerBound(-0)?.[0] === 0, "special map lowerBound -0");
  record(failures, map.upperBound(-0)?.[0] === 1, "special map upperBound -0");
  record(failures, map.floor(-0)?.[0] === 0, "special map floor -0");
  record(failures, map.lower(0) === undefined, "special map lower 0");
  record(failures, [...mutable].length === sorted.length, "special mutable size");
  record(failures, sameValue(mutable.first(), 0), "special mutable first");
  record(
    failures,
    mutable.last() !== undefined && Number.isNaN(mutable.last()),
    "special mutable last"
  );
  record(
    failures,
    mutable.lowerBound(Number.NaN) !== undefined && Number.isNaN(mutable.lowerBound(Number.NaN)),
    "special mutable lowerBound NaN"
  );
  record(failures, mutable.upperBound(Number.NaN) === undefined, "special mutable upperBound NaN");
  record(
    failures,
    mutable.floor(Number.NaN) !== undefined && Number.isNaN(mutable.floor(Number.NaN)),
    "special mutable floor NaN"
  );
  record(failures, mutable.lower(Number.NaN) === 2, "special mutable lower NaN");
  record(failures, sameValue(mutable.lowerBound(-0), 0), "special mutable lowerBound -0");
  record(failures, sameValue(mutable.upperBound(-0), 1), "special mutable upperBound -0");
  record(failures, sameValue(mutable.floor(-0), 0), "special mutable floor -0");
  record(failures, mutable.lower(0) === undefined, "special mutable lower 0");
  record(failures, persistent.size === 4, "special persistent size");
  record(failures, sameValue(persistent.first(), 0), "special persistent first");
  record(
    failures,
    persistent.last() !== undefined && Number.isNaN(persistent.last()),
    "special persistent last"
  );
  record(
    failures,
    persistent.lowerBound(Number.NaN) !== undefined &&
      Number.isNaN(persistent.lowerBound(Number.NaN)),
    "special persistent lowerBound NaN"
  );
  record(
    failures,
    persistent.upperBound(Number.NaN) === undefined,
    "special persistent upperBound NaN"
  );
  record(
    failures,
    persistent.floor(Number.NaN) !== undefined && Number.isNaN(persistent.floor(Number.NaN)),
    "special persistent floor NaN"
  );
  record(failures, persistent.lower(Number.NaN) === 2, "special persistent lower NaN");
  record(failures, sameValue(persistent.lowerBound(-0), 0), "special persistent lowerBound -0");
  record(failures, sameValue(persistent.upperBound(-0), 1), "special persistent upperBound -0");
  record(failures, sameValue(persistent.floor(-0), 0), "special persistent floor -0");
  record(failures, persistent.lower(0) === undefined, "special persistent lower 0");

  return failures;
};

const checkComparatorCalls = (): string[] => {
  const failures: string[] = [];
  let calls = 0;

  const compare = (left: number, right: number): number => {
    calls += 1;

    return left - right;
  };

  const keys = Array.from({ length: 1023 }, (_, index) => index * 2);

  const map = new MutableOrderedMap<number, number>(
    compare,
    keys.map((key): Entry => [key, key])
  );

  const mutable = MutableOrderedSet.from(keys, compare);
  const persistent = OrderedSet.from(keys, compare);
  const query = 1001;

  const searches: readonly (readonly [string, () => void])[] = [
    [
      "map lowerBound",
      () => {
        map.lowerBound(query);
      },
    ],
    [
      "map upperBound",
      () => {
        map.upperBound(query);
      },
    ],
    [
      "map floor",
      () => {
        map.floor(query);
      },
    ],
    [
      "map lower",
      () => {
        map.lower(query);
      },
    ],
    [
      "mutable lowerBound",
      () => {
        mutable.lowerBound(query);
      },
    ],
    [
      "mutable upperBound",
      () => {
        mutable.upperBound(query);
      },
    ],
    [
      "mutable floor",
      () => {
        mutable.floor(query);
      },
    ],
    [
      "mutable lower",
      () => {
        mutable.lower(query);
      },
    ],
    [
      "persistent lowerBound",
      () => {
        persistent.lowerBound(query);
      },
    ],
    [
      "persistent upperBound",
      () => {
        persistent.upperBound(query);
      },
    ],
    [
      "persistent floor",
      () => {
        persistent.floor(query);
      },
    ],
    [
      "persistent lower",
      () => {
        persistent.lower(query);
      },
    ],
  ];

  for (const [label, run] of searches) {
    calls = 0;
    run();
    record(failures, calls <= 10, `${label} comparator calls ${calls}`);
  }

  return failures;
};

describe("nearest-key search", () => {
  it("returns undefined on empty collections", () => {
    expect(checkEmpty()).toStrictEqual([]);
  });

  it("handles a single item from both sides of the comparator", () => {
    expect(checkSingle()).toStrictEqual([]);
  });

  it("finds bounds below, equal, between and above members with forward and reversed orders", () => {
    expect(checkBounds()).toStrictEqual([]);
  });

  it("orders undefined as a member, key and value", () => {
    expect(checkUndefined()).toStrictEqual([]);
  });

  it("handles NaN and signed zero with compareNumbers", () => {
    expect(checkSpecialNumbers()).toStrictEqual([]);
  });

  it("calls the comparator once per tree level", () => {
    expect(checkComparatorCalls()).toStrictEqual([]);
  });

  it("reuses the at types for persistent first and last", () => {
    const literal = OrderedSet.of(3, 1, 2);
    const source: number[] = [3, 1, 2];
    const dynamic = OrderedSet.from(source, compareNumbers);
    const empty = OrderedSet.empty(compareNumbers);

    expectTypeOf(literal.first()).toEqualTypeOf<1>();
    expectTypeOf(literal.last()).toEqualTypeOf<3>();
    expectTypeOf(literal.lowerBound(2)).toEqualTypeOf<number | undefined>();
    expectTypeOf(dynamic.first()).toEqualTypeOf<number | undefined>();
    expectTypeOf(dynamic.last()).toEqualTypeOf<number | undefined>();
    expectTypeOf(empty.first()).toEqualTypeOf<undefined>();
    expectTypeOf(empty.last()).toEqualTypeOf<undefined>();

    expect([literal.first(), literal.last(), dynamic.first(), dynamic.last()]).toStrictEqual([
      1, 3, 1, 3,
    ]);
  });
});
