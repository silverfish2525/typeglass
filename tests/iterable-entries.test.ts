import { describe, expect, it } from "vite-plus/test";

import { compareNumbers, compareStrings } from "../src/comparator";
import { KdTree } from "../src/entries/kd-tree";
import { WordMatcher } from "../src/entries/word-matcher";
import { IndexedHeap } from "../src/mutable/indexed-heap";
import { MutableIntervalMap } from "../src/mutable/interval-map";
import { LfuCache } from "../src/mutable/lfu-cache";
import { LruCache } from "../src/mutable/lru-cache";
import { MutableMultiMap } from "../src/mutable/multi-map";
import { MutableOrderedMap } from "../src/mutable/ordered-map";
import { Dictionary } from "../src/persistent/dictionary";
import { Heap } from "../src/persistent/heap";
import { List } from "../src/persistent/list";
import { OrderedSet } from "../src/persistent/ordered-set";
import { Queue } from "../src/persistent/queue";
import { Stack } from "../src/persistent/stack";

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

const customIterablePair = <Entry extends readonly unknown[]>(
  entry: Entry,
  yielded: readonly unknown[]
): Entry => {
  Object.assign(entry, {
    [Symbol.iterator]() {
      return yielded.values();
    },
  });

  return entry;
};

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

    const points = () => reused<[number[], string]>([[1], "first"], [[2], "second"]);
    const tree = KdTree.from(points());

    expect([...tree]).toStrictEqual([
      [[1], "first"],
      [[2], "second"],
    ]);
    expect(tree.nearest([1])?.[1]).toBe("first");
    expect(tree.nearest([2])?.[1]).toBe("second");
  });

  it("reads pair positions instead of custom iterators", () => {
    const dictionaryPair = customIterablePair(["a", 1] as const, [2, "oops"]);
    const dictionary = Dictionary.from([dictionaryPair]);

    expect(dictionary.get("a")).toBe(1);
    expect(dictionary.get("a")).not.toBe("oops");
    expect(Dictionary.empty<string, number>().merge([dictionaryPair]).get("a")).toBe(1);

    const pointPair = customIterablePair([[1], "a"] as const, [[2], "b"] as const);
    const tree = KdTree.from([pointPair]);

    expect([...tree]).toStrictEqual([[[1], "a"]]);
    expect(tree.nearest([1])[1]).toBe("a");

    const cachePair = customIterablePair(["a", 1] as const, [2, "oops"]);
    const lru = LruCache.from([cachePair], 5);
    const lfu = LfuCache.from([cachePair], 5);
    const ordered = MutableOrderedMap.from<string, number>([cachePair], compareStrings);
    const multi = MutableMultiMap.from<string, number>([cachePair], compareStrings);
    const indexed = IndexedHeap.from([cachePair], compareNumbers);

    expect([
      lru.get("a"),
      lfu.get("a"),
      ordered.get("a"),
      multi.getAll("a"),
      indexed.get("a"),
    ]).toStrictEqual([1, 1, 1, [1], 1]);

    const intervalPair = customIterablePair([0, 5, "x"] as const, [9, 3, "bad"] as const);
    const intervals = MutableIntervalMap.from<number, string>([intervalPair], compareNumbers);

    expect(intervals.get(1)).toBe("x");

    const point = [1, 2];
    Object.assign(point, {
      [Symbol.iterator]() {
        return [99, 99].values();
      },
    });
    const treeFromPoint = KdTree.from([[point, "near"]]);

    expect(treeFromPoint.nearest([1, 2])[2]).toBe(0);
  });

  it("reads reusable generator pairs lazily and closes the iterator on failure", () => {
    let advanced = false;
    let closed = false;
    const failure = new Error("bad entry");
    const bad: [number[], string] = [[1], "first"];

    Object.defineProperty(bad, 1, {
      configurable: true,
      get() {
        throw failure;
      },
    });

    const entries = function* (): Generator<[number[], string]> {
      try {
        yield bad;
        advanced = true;
        yield [[2], "second"];
      } finally {
        closed = true;
      }
    };

    expect(() => KdTree.from(entries())).toThrow(failure);
    expect(advanced).toBe(false);
    expect(closed).toBe(true);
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

class ReverseArray<T> extends Array<T> {
  public override [Symbol.iterator](): ArrayIterator<T> {
    return this.toReversed().values();
  }
}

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

  it("ignores array subclass iteration and an own slice on every factory", () => {
    const view = new ReverseArray<number>();
    view.push(1, 2);
    const ownSlice = [1, 2];
    Object.defineProperty(ownSlice, "slice", { value: () => [2, 1], configurable: true });
    const ownSliceWords = ["he", "she"];
    Object.defineProperty(ownSliceWords, "slice", {
      value: () => ["she", "he"],
      configurable: true,
    });

    const ownSlicePoints: (readonly [readonly [number], string])[] = [
      [[1], "a"],
      [[2], "b"],
    ];

    Object.defineProperty(ownSlicePoints, "slice", {
      value: () => ownSlicePoints.toReversed(),
      configurable: true,
    });

    for (const input of [view, ownSlice]) {
      expect(Stack.from(input).toArray()).toStrictEqual([1, 2]);
      expect(Queue.from(input).toArray()).toStrictEqual([1, 2]);
      expect(List.from(input).toArray()).toStrictEqual([1, 2]);
      expect(Heap.from(input, compareNumbers).size).toBe(2);
      expect(OrderedSet.from(input, compareNumbers).toArray()).toStrictEqual([1, 2]);
    }

    const wordsView = new ReverseArray<string>();
    wordsView.push("he", "she");
    const pointsView = new ReverseArray<readonly [readonly [number], string]>();
    pointsView.push([[1], "a"], [[2], "b"]);

    for (const words of [wordsView, ownSliceWords]) {
      expect(WordMatcher.from(words).has("ushers")).toBe(true);
    }

    for (const points of [pointsView, ownSlicePoints]) {
      expect(KdTree.from(points).size).toBe(2);
    }
  });

  it("rejects inherited numeric slots instead of reading them as own values", () => {
    class InheritedNumber extends Array<number> {}

    class InheritedUndefined extends Array<number> {}

    class InheritedPoint extends Array<readonly [readonly [number], string]> {}

    class InheritedWord extends Array<string> {}

    InheritedNumber.prototype[0] = 42;
    const undefinedPrototype: (number | undefined)[] = InheritedUndefined.prototype;
    undefinedPrototype[0] = undefined;
    InheritedPoint.prototype[0] = [[1], "a"];
    InheritedWord.prototype[0] = "he";

    const numbers = new InheritedNumber(1);
    const undefineds = new InheritedUndefined(1);
    const points = new InheritedPoint(1);
    const words = new InheritedWord(1);

    expect(Object.hasOwn(numbers, 0)).toBe(false);
    expect(Object.hasOwn(undefineds, 0)).toBe(false);

    const factories = [
      () => Stack.from(numbers),
      () => Queue.from(numbers),
      () => List.from(numbers),
      () => Heap.from(numbers, compareNumbers),
      () => OrderedSet.from(numbers, compareNumbers),
      () => Stack.from(undefineds),
      () => Queue.from(undefineds),
      () => List.from(undefineds),
      () => Heap.from(undefineds, compareNumbers),
      () => OrderedSet.from(undefineds, compareNumbers),
      () => KdTree.from(points),
      () => WordMatcher.from(words),
    ];

    for (const factory of factories) {
      expect(factory).toThrow(RangeError);
    }

    class OwnUndefined extends Array<number | undefined> {}

    const own = new OwnUndefined();
    own.push(1, undefined);

    expect(Stack.from(own).toArray()).toStrictEqual([1, undefined]);
    expect(Queue.from(own).toArray()).toStrictEqual([1, undefined]);
    expect(List.from(own).toArray()).toStrictEqual([1, undefined]);
  });
});
