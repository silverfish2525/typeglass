// oxlint-disable-next-line import/no-nodejs-modules -- Node's util.inspect is the subject of these tests.
import { inspect } from "node:util";

import { describe, expect, it } from "vite-plus/test";

import * as exported from "../src";
// oxlint-disable-next-line import/no-unassigned-import -- Loading the module installs the inspect methods.
import "../src/inspect";

const customInspect = Symbol.for("nodejs.util.inspect.custom");

const addRules = {
  combine: (left: number, right: number): number => left + right,
  identity: 0,
  apply: (update: number, value: number, length: number): number => value + update * length,
  compose: (newer: number, older: number): number => newer + older,
};

const createSamples = (): Map<string, object> =>
  new Map<string, object>([
    ["BitSet", exported.BitSet.from(10, [1, 3])],
    ["Bits", exported.Bits.of(0, 3)],
    ["BloomFilter", new exported.BloomFilter({ capacity: 100, errorRate: 0.01 }).add("alpha")],
    ["Dictionary", exported.Dictionary.from([["a", 1]])],
    ["DisjointSet", exported.DisjointSet.from([1, 2, 3])],
    ["FenwickTree", exported.FenwickTree.from([1, 2, 3])],
    ["Graph", exported.Graph.from({ home: ["shop"], shop: ["pay"], pay: [] })],
    ["Heap", exported.Heap.of(5, 1, 3)],
    [
      "IndexedHeap",
      exported.IndexedHeap.from(
        [
          ["a", 2],
          ["b", 1],
        ],
        exported.compareNumbers
      ),
    ],
    ["KdTree", exported.KdTree.from([[[0, 0], "origin"]])],
    ["LazySegmentTree", exported.LazySegmentTree.from([1, 2, 3], addRules)],
    [
      "LfuCache",
      exported.LfuCache.from(
        [
          ["a", 1],
          ["b", 2],
        ],
        2
      ),
    ],
    ["List", exported.List.of("a", "b")],
    [
      "LruCache",
      exported.LruCache.from(
        [
          ["a", 1],
          ["b", 2],
        ],
        2
      ),
    ],
    [
      "Matrix",
      exported.Matrix.of([
        [4, 5],
        [10, 11],
      ]),
    ],
    ["MutableDeque", exported.MutableDeque.from([1, 2, 3])],
    ["MutableHeap", exported.MutableHeap.from([5, 1, 3], exported.compareNumbers)],
    [
      "MutableIntervalMap",
      exported.MutableIntervalMap.from(
        [
          [0, 5, "a"],
          [5, 9, "b"],
        ],
        exported.compareNumbers
      ),
    ],
    [
      "MutableMultiMap",
      exported.MutableMultiMap.from(
        [
          ["a", 1],
          ["a", 2],
        ],
        exported.compareStrings
      ),
    ],
    ["MutableMultiSet", exported.MutableMultiSet.from([2, 1, 1], exported.compareNumbers)],
    [
      "MutableOrderedMap",
      exported.MutableOrderedMap.from([[9, "Standup"]], exported.compareNumbers),
    ],
    ["MutableOrderedSet", exported.MutableOrderedSet.from([3, 1, 2], exported.compareNumbers)],
    ["MutableQueue", exported.MutableQueue.from([1, 2])],
    ["MutableSequence", exported.MutableSequence.from([1, 2, 3])],
    ["MutableStack", exported.MutableStack.from([1, 2])],
    ["MutableTrie", exported.MutableTrie.from(["a", "ab"])],
    ["OrderedSet", exported.OrderedSet.of(3, 1, 2)],
    ["Queue", exported.Queue.of("first", 42)],
    ["Rope", exported.Rope.from("some text...")],
    [
      "SegmentTree",
      exported.SegmentTree.from([1, 2, 3], (left: number, right: number) => left + right, 0),
    ],
    [
      "SparseTable",
      exported.SparseTable.from([3, 1, 2], (left: number, right: number) => Math.min(left, right)),
    ],
    ["Stack", exported.Stack.of(1, 2, 3)],
    ["SuffixArray", exported.SuffixArray.from("banana")],
    ["Trie", exported.Trie.of("banana", "apple")],
    ["TypedMap", exported.TypedMap.of({ name: "Ada", age: 36 })],
    ["WordMatcher", exported.WordMatcher.of("he", "she")],
  ]);

const expectedSamples = new Map<string, string>([
  ["BitSet", "BitSet(10) { 1, 3 }"],
  ["Bits", "Bits(0, 3)"],
  ["BloomFilter", "BloomFilter { bits: 959, hashes: 7 }"],
  ["Dictionary", "Dictionary(1) { 'a' => 1 }"],
  ["DisjointSet", "DisjointSet(3) { groups: 3 }"],
  ["FenwickTree", "FenwickTree(3) { total: 6 }"],
  ["Graph", "Graph(3) { home: [ 'shop' ], shop: [ 'pay' ], pay: [] }"],
  ["Heap", "Heap(3) [ 1, 3, 5 ]"],
  ["IndexedHeap", "IndexedHeap(2) { 'a' => 2, 'b' => 1 }"],
  ["KdTree", "KdTree(1) [ [ [ 0, 0 ], 'origin' ] ]"],
  ["LazySegmentTree", "LazySegmentTree(3) { root: 6 }"],
  ["LfuCache", "LfuCache(2) { 'a' => 1, 'b' => 2 }"],
  ["List", "List(2) [ 'a', 'b' ]"],
  ["LruCache", "LruCache(2) { 'b' => 2, 'a' => 1 }"],
  ["Matrix", "Matrix(2 x 2) [\n   4,  5\n  10, 11\n]"],
  ["MutableDeque", "MutableDeque(3) [ 1, 2, 3 ]"],
  ["MutableHeap", "MutableHeap(3) [ 1, 5, 3 ]"],
  ["MutableIntervalMap", "MutableIntervalMap(2) { [ 0, 5 ] => 'a', [ 5, 9 ] => 'b' }"],
  ["MutableMultiMap", "MutableMultiMap(2) [ [ 'a', 1 ], [ 'a', 2 ] ]"],
  ["MutableMultiSet", "MutableMultiSet(3) [ 1, 1, 2 ]"],
  ["MutableOrderedMap", "MutableOrderedMap(1) { 9 => 'Standup' }"],
  ["MutableOrderedSet", "MutableOrderedSet(3) { 1, 2, 3 }"],
  ["MutableQueue", "MutableQueue(2) [ 1, 2 ]"],
  ["MutableSequence", "MutableSequence(3) [ 1, 2, 3 ]"],
  ["MutableStack", "MutableStack(2) [ 1, 2 ]"],
  ["MutableTrie", "MutableTrie(2) { 'a', 'ab' }"],
  ["OrderedSet", "OrderedSet(3) { 1, 2, 3 }"],
  ["Queue", "Queue(2) [ 'first', 42 ]"],
  ["Rope", "Rope(12) 'some text...'"],
  ["SegmentTree", "SegmentTree(3) [ 1, 2, 3 ]"],
  ["SparseTable", "SparseTable(3) [ 3, 1, 2 ]"],
  ["Stack", "Stack(3) [ 1, 2, 3 ]"],
  ["SuffixArray", "SuffixArray(6) { longestRepeat: 'ana' }"],
  ["Trie", "Trie(2) { 'apple', 'banana' }"],
  ["TypedMap", "TypedMap { name: 'Ada', age: 36 }"],
  ["WordMatcher", "WordMatcher(2) { 'he', 'she' }"],
]);

const contents = new Map<string, string>([
  ["BitSet", "{ 1, 3 }"],
  ["Bits", "0, 3"],
  ["BloomFilter", "bits: 959"],
  ["Dictionary", "'a' => 1"],
  ["DisjointSet", "groups: 3"],
  ["FenwickTree", "total: 6"],
  ["Graph", "home: [ 'shop' ]"],
  ["Heap", "[ 1, 3, 5 ]"],
  ["IndexedHeap", "'a' => 2"],
  ["KdTree", "'origin'"],
  ["LazySegmentTree", "root: 6"],
  ["LfuCache", "'a' => 1"],
  ["List", "'a', 'b'"],
  ["LruCache", "'a' => 1"],
  ["Matrix", "4,  5"],
  ["MutableDeque", "1, 2, 3"],
  ["MutableHeap", "1, 5, 3"],
  ["MutableIntervalMap", "[ 0, 5 ] => 'a'"],
  ["MutableMultiMap", "'a', 1"],
  ["MutableMultiSet", "1, 1, 2"],
  ["MutableOrderedMap", "9 => 'Standup'"],
  ["MutableOrderedSet", "1, 2, 3"],
  ["MutableQueue", "1, 2"],
  ["MutableSequence", "1, 2, 3"],
  ["MutableStack", "1, 2"],
  ["MutableTrie", "'a', 'ab'"],
  ["OrderedSet", "1, 2, 3"],
  ["Queue", "'first', 42"],
  ["Rope", "'some text...'"],
  ["SegmentTree", "1, 2, 3"],
  ["SparseTable", "3, 1, 2"],
  ["Stack", "1, 2, 3"],
  ["SuffixArray", "longestRepeat: 'ana'"],
  ["Trie", "'apple', 'banana'"],
  ["TypedMap", "name: 'Ada'"],
  ["WordMatcher", "'he', 'she'"],
]);

const contentOf = (name: string): string => {
  const content = contents.get(name);

  if (content === undefined) {
    throw new Error(`Missing content sample for ${name}`);
  }

  return content;
};

const classNames = Object.entries(exported)
  .filter(
    ([name, value]) =>
      typeof value === "function" &&
      value.name === name &&
      Function.prototype.toString.call(value).startsWith("class ")
  )
  .map(([name]) => name);

describe("inspection", () => {
  it("prints content for every exported class", () => {
    const samples = createSamples();

    expect([...samples.keys()].toSorted()).toStrictEqual(classNames.toSorted());
    expect([...contents.keys()].toSorted()).toStrictEqual(classNames.toSorted());

    for (const [name, sample] of samples) {
      expect(customInspect in sample).toBe(true);
      expect(inspect(sample, { depth: -1 })).toBe(`[${name}]`);

      const output = inspect(sample);

      expect(output).toContain(contentOf(name));
      expect([name, output]).toStrictEqual([name, expectedSamples.get(name)]);
    }
  });

  it("prints exact empty output", () => {
    expect(inspect(exported.Stack.empty())).toBe("Stack(0) []");
    expect(inspect(exported.Queue.empty())).toBe("Queue(0) []");
    expect(inspect(exported.List.empty())).toBe("List(0) []");
    expect(inspect(exported.Dictionary.empty())).toBe("Dictionary(0) {}");
    expect(inspect(exported.TypedMap.of({}))).toBe("TypedMap {}");
    expect(inspect(exported.OrderedSet.empty(exported.compareNumbers))).toBe("OrderedSet(0) {}");
    expect(inspect(new exported.MutableOrderedMap(exported.compareNumbers))).toBe(
      "MutableOrderedMap(0) {}"
    );
    expect(inspect(new exported.MutableOrderedSet(exported.compareNumbers))).toBe(
      "MutableOrderedSet(0) {}"
    );
    expect(inspect(new exported.MutableIntervalMap(exported.compareNumbers))).toBe(
      "MutableIntervalMap(0) {}"
    );
    expect(inspect(exported.Heap.empty(exported.compareNumbers))).toBe("Heap(0) []");
    expect(inspect(new exported.MutableHeap(exported.compareNumbers))).toBe("MutableHeap(0) []");
    expect(inspect(exported.Graph.from({}))).toBe("Graph(0) {}");
    expect(inspect(exported.Matrix.zeros(0, 0))).toBe("Matrix(0 x 0) []");
    expect(inspect(exported.Matrix.zeros(2, 0))).toBe("Matrix(2 x 0) []");
    expect(inspect(exported.Bits.empty())).toBe("Bits()");
    expect(inspect(exported.Rope.empty())).toBe("Rope(0) ''");
    expect(inspect(exported.BitSet.empty(10))).toBe("BitSet(10) {}");
  });

  it("uses the passed inspect for nested values", () => {
    expect(inspect(exported.Stack.of(exported.Stack.of(1), [2, 3]))).toBe(
      "Stack(2) [ Stack(1) [ 1 ], [ 2, 3 ] ]"
    );
    expect(inspect(exported.Dictionary.from([["items", exported.List.of("a", "b")]]))).toBe(
      "Dictionary(1) { 'items' => List(2) [ 'a', 'b' ] }"
    );
    expect(inspect(exported.List.of("a b", "it's", "line\n"))).toBe(
      "List(3) [ 'a b', \"it's\", 'line\\n' ]"
    );
    expect(
      inspect(
        exported.Matrix.of([
          [4, 5],
          [10, 11],
        ]),
        { colors: true }
      )
    ).toContain("\u001B[");
  });

  it("respects depth", () => {
    const stack = exported.Stack.of(exported.Stack.of(1));

    expect(inspect(stack, { depth: 0 })).toBe("Stack(1) [ [Stack] ]");
    expect(inspect(stack, { depth: 1 })).toBe("Stack(1) [ Stack(1) [ 1 ] ]");
    expect(inspect(stack, { depth: -1 })).toBe("[Stack]");
    expect(inspect({ nested: stack }, { depth: 2 })).toBe(
      "{ nested: Stack(1) [ Stack(1) [ 1 ] ] }"
    );
    expect(inspect(exported.Matrix.of([[1]]), { depth: -1 })).toBe("[Matrix]");
  });

  it("respects maxArrayLength", () => {
    const list = exported.List.of(1, 2, 3, 4, 5);

    expect(inspect(list, { maxArrayLength: 2 })).toBe("List(5) [ 1, 2, ... 3 more items ]");
    expect(inspect(list, { maxArrayLength: 0 })).toBe("List(5) [ ... 5 more items ]");
    expect(inspect(list, { maxArrayLength: null })).toBe("List(5) [ 1, 2, 3, 4, 5 ]");
    expect(inspect(list, { maxArrayLength: Infinity })).toBe("List(5) [ 1, 2, 3, 4, 5 ]");

    // Each runtime prints these in its own way, so a list must match an array.
    for (const maxArrayLength of [-1, 1.5, Number.NaN]) {
      expect(inspect(list, { maxArrayLength })).toBe(
        `List(5) ${inspect([1, 2, 3, 4, 5], { maxArrayLength })}`
      );
    }

    expect(
      inspect(
        exported.Matrix.of([
          [1, 2, 3],
          [4, 5, 6],
          [7, 8, 9],
        ]),
        { maxArrayLength: 1 }
      )
    ).toBe("Matrix(3 x 3) [\n  1, ...\n  ... 2 more rows\n  ... 2 more columns\n]");
  });

  it("handles limits, quoted keys and truncated values throughout", () => {
    for (const sample of createSamples().values()) {
      expect(inspect(sample, { maxArrayLength: null })).toBe(inspect(sample));
      expect(inspect(sample, { maxArrayLength: Infinity })).toBe(inspect(sample));
      expect(inspect(sample, { depth: null })).toBe(inspect(sample));
    }

    expect(inspect(exported.OrderedSet.of(1, 2, 3, 4), { maxArrayLength: 2 })).toBe(
      "OrderedSet(4) { 1, 2, ... 2 more items }"
    );
    expect(inspect(exported.Bits.of(0, 1, 2), { maxArrayLength: 1 })).toBe(
      "Bits(0, ... 2 more items)"
    );
    expect(inspect(exported.Graph.from({ a: [], b: [], c: [] }), { maxArrayLength: 2 })).toBe(
      "Graph(3) { a: [], b: [], ... 1 more items }"
    );
    expect(
      inspect(
        exported.Dictionary.from([
          ["a", 1],
          ["b", 2],
          ["c", 3],
        ]),
        { maxArrayLength: 2 }
      )
    ).toBe("Dictionary(3) { 'a' => 1, 'b' => 2, ... 1 more items }");
    expect(inspect(exported.TypedMap.of({ a: 1, b: 2, c: 3 }), { maxArrayLength: 2 })).toBe(
      "TypedMap { a: 1, b: 2, ... 1 more items }"
    );
    expect(
      inspect(
        exported.MutableIntervalMap.from(
          [
            [0, 1, "a"],
            [1, 2, "b"],
            [2, 3, "c"],
          ],
          exported.compareNumbers
        ),
        { maxArrayLength: 2 }
      )
    ).toBe("MutableIntervalMap(3) { [ 0, 1 ] => 'a', [ 1, 2 ] => 'b', ... 1 more items }");
    expect(inspect(exported.Heap.of(5, 4, 3, 2, 1), { maxArrayLength: 2 })).toBe(
      "Heap(5) [ 1, 2, ... 3 more items ]"
    );
    expect(
      inspect(exported.MutableHeap.from([5, 4, 3, 2, 1], exported.compareNumbers), {
        maxArrayLength: 2,
      })
    ).toBe("MutableHeap(5) [ 1, 2, ... 3 more items ]");
    expect(
      inspect(
        exported.Matrix.of([
          [1, 2],
          [3, 4],
        ]),
        { maxArrayLength: 1 }
      )
    ).toBe("Matrix(2 x 2) [\n  1, ...\n  ... 1 more row\n  ... 1 more column\n]");
    expect(inspect(exported.Graph.from({ "a b": [] }))).toBe("Graph(1) { 'a b': [] }");
    expect(
      inspect(
        exported.Graph.from(
          Object.fromEntries([
            ["__proto__", []],
            ["a b", []],
          ])
        )
      )
    ).toBe("Graph(2) { ['__proto__']: [], 'a b': [] }");
    expect(inspect(exported.Rope.from("abcdefghij"), { maxStringLength: 5 })).toBe(
      "Rope(10) 'abcde'... 5 more characters"
    );
    expect(inspect(exported.Rope.from("abcdefghij"), { maxStringLength: 0 })).toBe(
      "Rope(10) ''... 10 more characters"
    );
    expect(inspect(exported.Rope.from("abcdefghij"), { maxStringLength: null })).toBe(
      "Rope(10) 'abcdefghij'"
    );
    expect(inspect(exported.Rope.from("abcdefghij"), { maxStringLength: Infinity })).toBe(
      "Rope(10) 'abcdefghij'"
    );

    const fields = Object.fromEntries(
      Array.from({ length: 150 }, (_value, index) => [`f${index}`, index])
    );

    const large = exported.TypedMap.of(fields);
    const table = large.set("extra", 150).delete("f0");
    const tableOutput = inspect(table, { maxArrayLength: null });

    expect(inspect(large, { maxArrayLength: 2 })).toBe(
      "TypedMap { f0: 0, f1: 1, ... 148 more items }"
    );
    expect(inspect(large, { maxArrayLength: null })).toContain("f149: 149");
    expect(inspect(table, { maxArrayLength: 2 })).toBe(
      "TypedMap { f1: 1, f2: 2, ... 148 more items }"
    );
    expect(tableOutput).toContain("extra: 150");
    expect(tableOutput).not.toContain("f0:");
    expect(inspect(exported.TypedMap.of({ a: 1, b: 2 }).delete("a"))).toBe("TypedMap { b: 2 }");
    expect(
      inspect(
        exported.TypedMap.of(
          Object.fromEntries([
            ["__proto__", 1],
            ["a", 2],
          ])
        )
      )
    ).toBe("TypedMap { ['__proto__']: 1, a: 2 }");
    expect(
      inspect(
        exported.TypedMap.of(
          Object.fromEntries([
            ["__proto__", 1],
            ["a", 2],
          ])
        ),
        { maxArrayLength: 1 }
      )
    ).toBe("TypedMap { ['__proto__']: 1, ... 1 more items }");
  });

  it("prints bigint ordered sets", () => {
    expect(inspect(exported.OrderedSet.of(3n, 1n, 2n))).toBe("OrderedSet(3) { 1n, 2n, 3n }");
    expect(inspect(exported.Heap.of(3n, 1n, 2n))).toBe("Heap(3) [ 1n, 2n, 3n ]");
  });

  it("covers empty table and heap branches", () => {
    expect(inspect(new exported.MutableHeap(exported.compareNumbers))).toBe("MutableHeap(0) []");
    expect(inspect(exported.Heap.of(1))).toBe("Heap(1) [ 1 ]");
    expect(inspect(exported.Heap.of(1, 2, 3, 4, 5))).toBe("Heap(5) [ 1, 2, 3, 4, 5 ]");
    expect(inspect(exported.MutableHeap.from([2, 1], exported.compareNumbers))).toBe(
      "MutableHeap(2) [ 1, 2 ]"
    );
    expect(inspect(new exported.LruCache<string, number>(2))).toBe("LruCache(0) {}");
  });

  it("stops cyclic content", () => {
    const stack = new exported.MutableStack<object>();

    stack.push(stack);

    expect(inspect(stack)).toBe("MutableStack(1) [ [Circular] ]");
    expect(inspect(stack, { depth: null })).toBe("MutableStack(1) [ [Circular] ]");

    const set = new exported.MutableOrderedSet<object>(() => 0);

    set.add(set);

    expect(inspect(set)).toBe("MutableOrderedSet(1) { [Circular] }");

    const map = new exported.MutableOrderedMap<number, unknown>(exported.compareNumbers);
    const inner = new exported.MutableStack<object>();

    inner.push(map);
    map.set(1, inner);

    expect(inspect(map, { depth: null })).toBe(
      "MutableOrderedMap(1) { 1 => MutableStack(1) [ [Circular] ] }"
    );
  });

  it("prints caches in public iteration order without counting a use", () => {
    const lru = exported.LruCache.from(
      [
        ["a", 1],
        ["b", 2],
      ],
      2
    );

    expect(lru.get("a")).toBe(1);
    expect(inspect(lru)).toBe("LruCache(2) { 'a' => 1, 'b' => 2 }");
    expect(lru.leastRecent()).toStrictEqual(["b", 2]);
    expect([...lru]).toStrictEqual([
      ["a", 1],
      ["b", 2],
    ]);
    expect(lru.set("c", 3)).toStrictEqual(["b", 2]);

    const lfu = exported.LfuCache.from(
      [
        ["a", 1],
        ["b", 2],
      ],
      2
    );

    expect(lfu.get("a")).toBe(1);
    expect(inspect(lfu)).toBe("LfuCache(2) { 'b' => 2, 'a' => 1 }");
    expect(lfu.frequency("a")).toBe(2);
    expect(lfu.leastRecent()).toStrictEqual(["b", 2]);
    expect(lfu.set("c", 3)).toStrictEqual(["b", 2]);
  });

  it("leaves existing iterators working", () => {
    const stack = exported.Stack.of(1, 2, 3);
    const stackIterator = stack[Symbol.iterator]();

    expect(stackIterator.next()).toStrictEqual({ done: false, value: 1 });

    inspect(stack);

    expect([...stackIterator]).toStrictEqual([2, 3]);

    const map = exported.MutableOrderedMap.from(
      [
        [2, "b"],
        [1, "a"],
        [3, "c"],
      ],
      exported.compareNumbers
    );

    const mapIterator = map[Symbol.iterator]();

    expect(mapIterator.next()).toStrictEqual({ done: false, value: [1, "a"] });

    inspect(map);

    expect([...mapIterator]).toStrictEqual([
      [2, "b"],
      [3, "c"],
    ]);

    const sequence = exported.MutableSequence.from([1, 2, 3]);

    sequence.reverse();
    const sequenceIterator = sequence[Symbol.iterator]();

    expect(sequenceIterator.next()).toStrictEqual({ done: false, value: 3 });
    expect(inspect(sequence)).toBe("MutableSequence(3) [ 3, 2, 1 ]");
    expect([...sequenceIterator]).toStrictEqual([2, 1]);
  });

  it("prints large lazy structures quickly and only reads the limit", () => {
    const items = Array.from({ length: 200_000 }, (_value, index) => index);
    const list = exported.List.from(items);
    const stack = exported.Stack.from(items);
    const start = performance.now();

    inspect(list);
    inspect(stack);

    expect(performance.now() - start).toBeLessThan(100);
  });
});
