import { describe, expect, it } from "vite-plus/test";

import {
  Dictionary,
  Heap,
  IndexedHeap,
  KdTree,
  LfuCache,
  List,
  LruCache,
  MutableIntervalMap,
  MutableMultiMap,
  MutableOrderedMap,
  OrderedSet,
  Queue,
  Stack,
  WordMatcher,
  compareNumbers,
  compareStrings,
} from "../src";

const reused = function* <Entry extends unknown[]>(
  entry: Entry,
  next: Entry
): IterableIterator<Entry> {
  yield entry;

  for (let index = 0; index < next.length; index += 1) {
    entry[index] = next[index];
  }

  yield entry;
};

const pair = (key: string, value: number): [string, number] => [key, value];

const range = (start: number, end: number, value: string): [number, number, string] => [
  start,
  end,
  value,
];

describe("iterable tuple inputs", () => {
  it("destructures each yielded tuple before the next yield", () => {
    const pairs = () => reused(pair("a", 1), pair("b", 2));

    expect([...Dictionary.from(pairs())]).toStrictEqual([
      ["a", 1],
      ["b", 2],
    ]);
    expect([...Dictionary.empty<string, number>().merge(pairs())]).toStrictEqual([
      ["a", 1],
      ["b", 2],
    ]);

    const ordered = MutableOrderedMap.from(pairs(), compareStrings);

    expect([...ordered]).toStrictEqual([
      ["a", 1],
      ["b", 2],
    ]);

    const multi = MutableMultiMap.from(pairs(), compareStrings);

    expect([...multi]).toStrictEqual([
      ["a", 1],
      ["b", 2],
    ]);

    const lru = LruCache.from(pairs(), 5);
    const lfu = LfuCache.from(pairs(), 5);

    expect(lru.get("a")).toBe(1);
    expect(lru.get("b")).toBe(2);
    expect(lfu.get("a")).toBe(1);
    expect(lfu.get("b")).toBe(2);

    const intervals = MutableIntervalMap.from(
      reused(range(0, 1, "a"), range(2, 3, "b")),
      compareNumbers
    );

    expect(intervals.get(0)).toBe("a");
    expect(intervals.get(2)).toBe("b");

    const heap = IndexedHeap.from(pairs(), compareNumbers);

    expect(heap.get("a")).toBe(1);
    expect(heap.get("b")).toBe(2);
  });
});

class SubclassArray<T> extends Array<T> {}

const hiddenArray = <T>(values: readonly T[]): T[] => {
  const array = [...values];

  Object.defineProperty(array, Symbol.iterator, {
    configurable: true,
    value: () => {
      throw new Error("array iterator must not be used");
    },
  });

  return array;
};

const numberGenerator = function* (): IterableIterator<number> {
  yield 3;
  yield 1;
  yield 2;
};

describe("iterable factory inputs", () => {
  it("reads array arguments by index instead of using their iterator", () => {
    const numbers = hiddenArray([3, 1, 2]);

    const words = hiddenArray(["he", "she"]);

    expect([...Stack.from(numbers)]).toStrictEqual([3, 1, 2]);
    expect([...Queue.from(numbers)]).toStrictEqual([3, 1, 2]);
    expect([...List.from(numbers)]).toStrictEqual([3, 1, 2]);
    expect(Heap.from(numbers, compareNumbers).size).toBe(3);
    expect(OrderedSet.from(numbers, compareNumbers).toArray()).toStrictEqual([1, 2, 3]);

    expect(KdTree.from(hiddenArray([[[1, 2], "p"]] as const)).size).toBe(1);
    expect(WordMatcher.from(words).has("ushers")).toBe(true);
  });

  it("accepts normal arrays, frozen tuples, array subclasses, sets and generators", () => {
    const expected = [3, 1, 2];

    const inputs: (() => Iterable<number>)[] = [
      () => [3, 1, 2],
      () => Object.freeze([3, 1, 2] as const),
      () => hiddenArray([3, 1, 2]),
      () => {
        const array = new SubclassArray<number>();

        array.push(3, 1, 2);

        return array;
      },
      () => new Set([3, 1, 2]),
      () => numberGenerator(),
    ];

    for (const make of inputs) {
      expect([...Stack.from(make())]).toStrictEqual(expected);
      expect([...Queue.from(make())]).toStrictEqual(expected);
      expect([...List.from(make())]).toStrictEqual(expected);
      expect(Heap.from(make(), compareNumbers).size).toBe(3);
      expect(OrderedSet.from(make(), compareNumbers).size).toBe(3);
    }
  });

  it("still accepts strings as iterables", () => {
    const expected = ["c", "b", "a"];

    expect([...Stack.from("cba")]).toStrictEqual(expected);
    expect([...Queue.from("cba")]).toStrictEqual(expected);
    expect([...List.from("cba")]).toStrictEqual(expected);
    expect(Heap.from("cba", compareStrings).size).toBe(3);
    expect(OrderedSet.from("cba", compareStrings).size).toBe(3);
  });

  it("accepts stored undefined values but rejects holes with RangeError", () => {
    const withUndefined: (number | undefined)[] = [1, undefined, 3];

    expect([...Stack.from(withUndefined)]).toStrictEqual(withUndefined);
    expect([...Queue.from(withUndefined)]).toStrictEqual(withUndefined);
    expect([...List.from(withUndefined)]).toStrictEqual(withUndefined);

    const hole: number[] = [];

    hole.length = 3;
    hole[0] = 1;
    hole[2] = 3;

    const sparseWords: string[] = [];

    sparseWords.length = 2;
    sparseWords[0] = "he";

    const sparsePoints: (readonly [readonly [number], string])[] = [];

    sparsePoints.length = 2;
    sparsePoints[0] = [[1], "a"];

    const holes: (() => object)[] = [
      () => Stack.from(hole),
      () => Queue.from(hole),
      () => List.from(hole),
      () => Heap.from(hole, compareNumbers),
      () => OrderedSet.from(hole, compareNumbers),
      () => KdTree.from(sparsePoints),
      () => WordMatcher.from(sparseWords),
    ];

    for (const factory of holes) {
      expect(factory).toThrow(RangeError);
    }
  });
});
