import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { compareNumbers, compareStrings, reverseOrder } from "../src/comparator";
import { read } from "../src/internal/array";
import { MutableIntervalMap } from "../src/mutable/interval-map";

type NumberValue = number | undefined;

type Range = readonly [number, number, NumberValue];

const EMPTY: unique symbol = Symbol("empty");

type Slot = NumberValue | typeof EMPTY;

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

const sameRange = (left: readonly [number, number, NumberValue], right: Range): boolean =>
  left[0] === right[0] && left[1] === right[1] && Object.is(left[2], right[2]);

const expectedRanges = (slots: readonly Slot[]): readonly Range[] => {
  const result: Range[] = [];
  let index = 0;

  while (index < slots.length) {
    const value = read(slots, index);

    if (value === EMPTY) {
      index += 1;
    } else {
      const start = index;

      index += 1;

      while (index < slots.length && Object.is(read(slots, index), value)) {
        index += 1;
      }

      result.push([start, index, value]);
    }
  }

  return result;
};

const randomValue = (random: () => number): NumberValue => {
  const choice = randomInt(random, 8);

  if (choice === 0) {
    return undefined;
  }

  if (choice === 1) {
    return Number.NaN;
  }

  if (choice === 2) {
    return -0;
  }

  return randomInt(random, 4);
};

const checkIntervalModel = (
  failures: string[],
  label: string,
  map: MutableIntervalMap<number, NumberValue>,
  slots: readonly Slot[],
  domain: number
): void => {
  const ranges = [...map];
  const expected = expectedRanges(slots);

  record(failures, map.size === expected.length, `${label} size`);
  record(
    failures,
    ranges.length === expected.length &&
      ranges.every((range, index) => sameRange(range, read(expected, index))),
    `${label} stored ranges`
  );

  for (let index = 0; index < ranges.length; index += 1) {
    const range = read(ranges, index);

    record(failures, range[0] < range[1], `${label} ordered range ${index}`);

    if (index > 0) {
      const previous = read(ranges, index - 1);

      record(failures, previous[1] <= range[0], `${label} no overlap at ${index}`);
      record(
        failures,
        !(previous[1] === range[0] && Object.is(previous[2], range[2])),
        `${label} no touching equals at ${index}`
      );
    }
  }

  for (let key = 0; key < domain; key += 1) {
    const slot = read(slots, key);
    const present = slot !== EMPTY;
    const value = present ? slot : undefined;
    const found = map.entryAt(key);
    const queried = map.get(key);

    record(failures, Object.is(queried, value), `${label} get(${key})`);
    record(failures, map.has(key) === present, `${label} has(${key})`);

    if (present) {
      record(
        failures,
        found !== undefined && found[0] <= key && key < found[1] && Object.is(found[2], slot),
        `${label} entryAt(${key})`
      );
    } else {
      record(failures, found === undefined, `${label} entryAt empty(${key})`);
    }
  }
};

const runRandomModel = (domain: number, steps: number): string[] => {
  const failures: string[] = [];
  const random = createRandom(41_729 + domain);
  const map = new MutableIntervalMap<number, NumberValue>(compareNumbers);
  const slots: Slot[] = Array.from({ length: domain }, () => EMPTY);

  for (let step = 0; step < steps; step += 1) {
    const label = `domain ${domain} step ${step}`;
    let start = randomInt(random, domain + 1);
    let end = randomInt(random, domain + 1);
    const choice = randomInt(random, 100);

    if (start === end) {
      continue;
    }

    if (start > end) {
      const swap = start;

      start = end;
      end = swap;
    }

    if (choice < 45) {
      const value = randomValue(random);

      map.set(start, end, value);

      for (let key = start; key < end; key += 1) {
        slots[key] = value;
      }
    } else if (choice < 75) {
      map.delete(start, end);

      for (let key = start; key < end; key += 1) {
        slots[key] = EMPTY;
      }
    } else if (choice < 85) {
      const value = randomValue(random);

      map.set(start, end, value);

      for (let key = start; key < end; key += 1) {
        slots[key] = value;
      }
    } else if (choice < 92) {
      map.delete(start, end);

      for (let key = start; key < end; key += 1) {
        slots[key] = EMPTY;
      }
    } else if (choice < 97) {
      checkIntervalModel(failures, label, map, slots, domain);
    } else if (choice === 99) {
      map.clear();

      for (let key = 0; key < domain; key += 1) {
        slots[key] = EMPTY;
      }
    } else {
      const queryStart = Math.min(start, end);
      const queryEnd = Math.max(start, end);

      for (const range of map.overlapping(queryStart, queryEnd)) {
        record(failures, range[0] < queryEnd && range[1] > queryStart, `${label} overlap result`);
      }
    }

    checkIntervalModel(failures, label, map, slots, domain);
  }

  checkIntervalModel(failures, `domain ${domain} final`, map, slots, domain);

  return failures;
};

const entriesOf = function* (): IterableIterator<readonly [number, number, string]> {
  yield [0, 2, "a"];
  yield [2, 4, "a"];
  yield [3, 5, "b"];
};

const constructMissingOrder = (): MutableIntervalMap<number, string> =>
  // @ts-expect-error -- comparator is required
  new MutableIntervalMap<number, string>();

describe("mutable interval map", () => {
  it("types operations and inference", () => {
    const map = new MutableIntervalMap<number, string>(compareNumbers);

    expectTypeOf(map.size).toEqualTypeOf<number>();
    expectTypeOf(map.get(1)).toEqualTypeOf<string | undefined>();
    expectTypeOf(map.has(1)).toEqualTypeOf<boolean>();
    expectTypeOf(map.entryAt(1)).toEqualTypeOf<readonly [number, number, string] | undefined>();
    expectTypeOf(map.set(0, 1, "a")).toEqualTypeOf<MutableIntervalMap<number, string>>();
    expectTypeOf(map.delete(0, 1)).toEqualTypeOf<MutableIntervalMap<number, string>>();
    expectTypeOf(() => map.clear()).returns.toBeVoid();

    for (const entry of map) {
      expectTypeOf(entry).toEqualTypeOf<readonly [number, number, string]>();
    }

    for (const entry of map.overlapping(0, 1)) {
      expectTypeOf(entry).toEqualTypeOf<readonly [number, number, string]>();
    }

    const source: readonly (readonly [number, number, string])[] = [
      [0, 2, "a"],
      [4, 6, "b"],
    ];

    const built = MutableIntervalMap.from(source, compareNumbers);
    const explicit = MutableIntervalMap.from<number, string>([[0, 1, "x"]], compareNumbers);
    const constructed = new MutableIntervalMap<number, string>(compareNumbers, source);

    expectTypeOf(built).toEqualTypeOf<MutableIntervalMap<number, string>>();
    expectTypeOf(explicit).toEqualTypeOf<MutableIntervalMap<number, string>>();
    expectTypeOf(constructed).toEqualTypeOf<MutableIntervalMap<number, string>>();

    // @ts-expect-error -- key type must match the map
    map.get("a");
    // @ts-expect-error -- value type must match the map
    map.set(0, 1, 2);
    // @ts-expect-error -- start must match the key type
    map.set("0", 1, "a");
    // @ts-expect-error -- end must match the key type
    map.delete(0, "1");
    // @ts-expect-error -- comparator must match the key type
    const wrongOrder = new MutableIntervalMap<number, string>(compareStrings);

    expect([map.size, built.size, explicit.size, constructed.size, wrongOrder.size]).toStrictEqual([
      1, 2, 1, 2, 0,
    ]);
    expect(constructMissingOrder).toThrow(TypeError);

    const narrow: MutableIntervalMap<number, 1> = new MutableIntervalMap<number, 1>(compareNumbers);

    // @ts-expect-error -- invariant value type rejects a wider claim
    const widerValues: MutableIntervalMap<number, number> = narrow;
    // @ts-expect-error -- invariant value type rejects a narrower claim
    const narrowerValues: MutableIntervalMap<number, 1> = map;
    // @ts-expect-error -- invariant key type rejects a wider claim
    const widerKeys: MutableIntervalMap<number | string, string> = map;
    // @ts-expect-error -- invariant key type rejects a narrower claim
    const narrowerKeys: MutableIntervalMap<1, string> = map;

    expect([widerValues, narrowerValues, widerKeys, narrowerKeys]).toHaveLength(4);
  });

  it("throws RangeError when start is not before end", () => {
    const map = new MutableIntervalMap<number, string>(compareNumbers);

    map.set(1, 3, "a");

    expect(() => map.set(2, 2, "b")).toThrow(RangeError);
    expect(() => map.set(3, 2, "b")).toThrow(RangeError);
    expect(() => map.delete(2, 2)).toThrow(RangeError);
    expect(() => map.delete(3, 2)).toThrow(RangeError);
    expect([...map]).toStrictEqual([[1, 3, "a"]]);
    expect(() => MutableIntervalMap.from([[2, 1, "x"]], compareNumbers)).toThrow(RangeError);
    expect(() => new MutableIntervalMap(compareNumbers, [[2, 2, "x"]])).toThrow(RangeError);
  });

  it("overwrites exact, inside, covering, and partial intervals", () => {
    const map = new MutableIntervalMap<number, string>(compareNumbers);

    map.set(1, 5, "a");

    expect([...map]).toStrictEqual([[1, 5, "a"]]);

    map.set(2, 4, "b");

    expect([...map]).toStrictEqual([
      [1, 2, "a"],
      [2, 4, "b"],
      [4, 5, "a"],
    ]);

    map.set(2, 4, "c");

    expect([...map]).toStrictEqual([
      [1, 2, "a"],
      [2, 4, "c"],
      [4, 5, "a"],
    ]);

    map.set(0, 6, "d");

    expect([...map]).toStrictEqual([[0, 6, "d"]]);
    expect(map.get(0)).toBe("d");
    expect(map.get(6)).toBeUndefined();
    expect(map.has(6)).toBe(false);
    expect(map.entryAt(6)).toBeUndefined();

    map.clear();
    map.set(2, 5, "a").set(1, 3, "b");

    expect([...map]).toStrictEqual([
      [1, 3, "b"],
      [3, 5, "a"],
    ]);

    map.clear();
    map.set(1, 4, "a").set(3, 6, "b");

    expect([...map]).toStrictEqual([
      [1, 3, "a"],
      [3, 6, "b"],
    ]);

    map.clear();
    map.set(2, 5, "a").set(1, 6, "b");

    expect([...map]).toStrictEqual([[1, 6, "b"]]);

    map.clear();
    map.set(1, 6, "a").set(2, 4, "b");

    expect([...map]).toStrictEqual([
      [1, 2, "a"],
      [2, 4, "b"],
      [4, 6, "a"],
    ]);

    map.clear();
    map.set(1, 7, "a").set(3, 5, "a");

    expect([...map]).toStrictEqual([[1, 7, "a"]]);

    map.clear();
    map.set(1, 7, "a").set(3, 5, "b");

    expect([...map]).toStrictEqual([
      [1, 3, "a"],
      [3, 5, "b"],
      [5, 7, "a"],
    ]);
  });

  it("joins touching ranges with equal values on both sides", () => {
    const map = new MutableIntervalMap<number, string>(compareNumbers);

    map.set(1, 3, "a").set(3, 5, "a");

    expect([...map]).toStrictEqual([[1, 5, "a"]]);

    map.clear();
    map.set(1, 3, "a").set(3, 5, "b");

    expect([...map]).toStrictEqual([
      [1, 3, "a"],
      [3, 5, "b"],
    ]);

    map.clear();
    map.set(3, 5, "a").set(1, 3, "a");

    expect([...map]).toStrictEqual([[1, 5, "a"]]);

    map.clear();
    map.set(1, 3, "a").set(3, 5, "b").set(5, 7, "a").set(3, 5, "a");

    expect([...map]).toStrictEqual([[1, 7, "a"]]);

    map.clear();
    map.set(0, 2, "a").set(2, 4, "b").set(4, 6, "a");

    expect([...map]).toStrictEqual([
      [0, 2, "a"],
      [2, 4, "b"],
      [4, 6, "a"],
    ]);

    map.set(2, 4, "a");

    expect([...map]).toStrictEqual([[0, 6, "a"]]);
  });

  it("uses Object.is for joining and stores undefined values", () => {
    const map = new MutableIntervalMap<number, NumberValue>(compareNumbers);

    map.set(1, 3, undefined);

    expect(map.get(1)).toBeUndefined();
    expect(map.has(1)).toBe(true);
    expect(map.entryAt(1)).toStrictEqual([1, 3, undefined]);

    map.set(3, 5, undefined);

    expect([...map]).toStrictEqual([[1, 5, undefined]]);

    map.clear();
    map.set(0, 1, Number.NaN).set(1, 2, Number.NaN);

    expect(map.size).toBe(1);
    expect(Number.isNaN(map.get(0))).toBe(true);

    map.clear();
    map.set(0, 1, -0).set(1, 2, 0);

    expect(map.size).toBe(2);
    expect(Object.is(map.get(0), -0)).toBe(true);
    expect(Object.is(map.get(1), 0)).toBe(true);
  });

  it("supports string keys and a reversed comparator", () => {
    const strings = new MutableIntervalMap<string, string>(compareStrings);

    strings.set("b", "d", "x").set("d", "f", "x");

    expect([...strings]).toStrictEqual([["b", "f", "x"]]);

    strings.set("a", "c", "y");

    expect([...strings]).toStrictEqual([
      ["a", "c", "y"],
      ["c", "f", "x"],
    ]);
    expect(strings.get("b")).toBe("y");
    expect(strings.get("c")).toBe("x");
    expect(strings.get("f")).toBeUndefined();
    expect(strings.entryAt("f")).toBeUndefined();

    strings.delete("b", "e");

    expect([...strings]).toStrictEqual([
      ["a", "b", "y"],
      ["e", "f", "x"],
    ]);

    const reversed = new MutableIntervalMap<number, string>(reverseOrder(compareNumbers));

    reversed.set(5, 2, "a");

    expect([...reversed]).toStrictEqual([[5, 2, "a"]]);
    expect(reversed.get(5)).toBe("a");
    expect(reversed.get(4)).toBe("a");
    expect(reversed.get(2)).toBeUndefined();
    expect(reversed.get(6)).toBeUndefined();
    expect(reversed.has(3)).toBe(true);
    expect(reversed.has(2)).toBe(false);
    expect(reversed.entryAt(4)).toStrictEqual([5, 2, "a"]);

    reversed.set(2, -1, "a");

    expect([...reversed]).toStrictEqual([[5, -1, "a"]]);
    expect(reversed.get(0)).toBe("a");
    expect(reversed.get(-1)).toBeUndefined();

    reversed.set(10, 8, "b");

    expect([...reversed]).toStrictEqual([
      [10, 8, "b"],
      [5, -1, "a"],
    ]);
    expect(() => reversed.set(1, 2, "x")).toThrow(RangeError);
    expect(() => reversed.delete(1, 2)).toThrow(RangeError);
  });

  it("yields stored ranges from overlapping without trimming", () => {
    const map = new MutableIntervalMap<number, string>(compareNumbers);

    map.set(1, 3, "a").set(3, 5, "b").set(5, 7, "c");

    expect([...map.overlapping(0, 10)]).toStrictEqual([
      [1, 3, "a"],
      [3, 5, "b"],
      [5, 7, "c"],
    ]);
    expect([...map.overlapping(2, 6)]).toStrictEqual([
      [1, 3, "a"],
      [3, 5, "b"],
      [5, 7, "c"],
    ]);
    expect([...map.overlapping(4, 5)]).toStrictEqual([[3, 5, "b"]]);
    expect([...map.overlapping(3, 4)]).toStrictEqual([[3, 5, "b"]]);
    expect([...map.overlapping(7, 10)]).toStrictEqual([]);
    expect([...map.overlapping(0, 1)]).toStrictEqual([]);
    expect([...map.overlapping(5, 5)]).toStrictEqual([]);
    expect([...map.overlapping(6, 2)]).toStrictEqual([]);
  });

  it("deletes ranges by trimming, splitting, covering, and ignoring gaps", () => {
    const map = new MutableIntervalMap<number, string>(compareNumbers);

    map.set(1, 3, "a").set(3, 5, "b").set(5, 7, "c");
    map.delete(2, 6);

    expect([...map]).toStrictEqual([
      [1, 2, "a"],
      [6, 7, "c"],
    ]);
    expect(map.get(2)).toBeUndefined();
    expect(map.get(6)).toBe("c");
    expect(map.delete(0, 10)).toBe(map);
    expect(map.size).toBe(0);

    map.set(1, 7, "a").delete(3, 5);

    expect([...map]).toStrictEqual([
      [1, 3, "a"],
      [5, 7, "a"],
    ]);

    map.clear();
    map.set(1, 5, "a");

    expect(map.delete(3, 9)).toBe(map);
    expect([...map]).toStrictEqual([[1, 3, "a"]]);

    map.delete(0, 2);

    expect([...map]).toStrictEqual([[2, 3, "a"]]);

    map.delete(3, 5);

    expect([...map]).toStrictEqual([[2, 3, "a"]]);

    map.delete(0, 1);

    expect([...map]).toStrictEqual([[2, 3, "a"]]);

    map.delete(2, 3);

    expect([...map]).toStrictEqual([]);
  });

  it("builds from entries, clears, and can be used again", () => {
    const fromGenerator = new MutableIntervalMap<number, string>(compareNumbers, entriesOf());

    expect([...fromGenerator]).toStrictEqual([
      [0, 3, "a"],
      [3, 5, "b"],
    ]);

    const built = MutableIntervalMap.from(entriesOf(), compareNumbers);

    expect([...built]).toStrictEqual([
      [0, 3, "a"],
      [3, 5, "b"],
    ]);
    expect(built.size).toBe(2);
    expect(built.clear()).toBeUndefined();
    expect(built.size).toBe(0);
    expect([...built]).toStrictEqual([]);
    expect([...built.overlapping(0, 5)]).toStrictEqual([]);

    built.set(1, 2, "z");

    expect(built.get(1)).toBe("z");
  });

  it("matches an array model over long random runs", () => {
    const failures: string[] = [];

    for (const domain of [4, 16]) {
      failures.push(...runRandomModel(domain, 4000));
    }

    expect(failures).toStrictEqual([]);
  });
});
