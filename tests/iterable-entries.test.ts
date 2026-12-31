import { describe, expect, it } from "vite-plus/test";

import {
  Dictionary,
  IndexedHeap,
  LfuCache,
  LruCache,
  MutableIntervalMap,
  MutableMultiMap,
  MutableOrderedMap,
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
