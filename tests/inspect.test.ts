// oxlint-disable-next-line import/no-nodejs-modules -- Node's util.inspect is the subject of these tests.
import { inspect } from "node:util";

import { describe, expect, it } from "vite-plus/test";

import { compareNumbers, compareStrings } from "../src/comparator";
import { Bits } from "../src/entries/bits";
import { KdTree } from "../src/entries/kd-tree";
import { Matrix } from "../src/entries/matrix";
import { TypedMap } from "../src/entries/typed-map";
import { WordMatcher } from "../src/entries/word-matcher";
import { BitSet } from "../src/mutable/bit-set";
import { BloomFilter } from "../src/mutable/bloom-filter";
import { MutableDeque } from "../src/mutable/deque";
import { DisjointSet } from "../src/mutable/disjoint-set";
import { FenwickTree } from "../src/mutable/fenwick-tree";
import { MutableHeap } from "../src/mutable/heap";
import { IndexedHeap } from "../src/mutable/indexed-heap";
import { MutableIntervalMap } from "../src/mutable/interval-map";
import { LazySegmentTree } from "../src/mutable/lazy-segment-tree";
import { LfuCache } from "../src/mutable/lfu-cache";
import { LruCache } from "../src/mutable/lru-cache";
import { MutableMultiMap } from "../src/mutable/multi-map";
import { MutableMultiSet } from "../src/mutable/multi-set";
import { MutableOrderedMap } from "../src/mutable/ordered-map";
import { MutableOrderedSet } from "../src/mutable/ordered-set";
import { MutableQueue } from "../src/mutable/queue";
import { SegmentTree } from "../src/mutable/segment-tree";
import { MutableSequence } from "../src/mutable/sequence";
import { MutableStack } from "../src/mutable/stack";
import { MutableTrie } from "../src/mutable/trie";
import { Dictionary } from "../src/persistent/dictionary";
import { Graph } from "../src/persistent/graph";
import { Heap } from "../src/persistent/heap";
import { List } from "../src/persistent/list";
import { OrderedSet } from "../src/persistent/ordered-set";
import { Queue } from "../src/persistent/queue";
import { Rope } from "../src/persistent/rope";
import { SparseTable } from "../src/persistent/sparse-table";
import { Stack } from "../src/persistent/stack";
import { SuffixArray } from "../src/persistent/suffix-array";
import { Trie } from "../src/persistent/trie";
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
    ["BitSet", BitSet.from(10, [1, 3])],
    ["Bits", Bits.of(0, 3)],
    ["BloomFilter", new BloomFilter({ capacity: 100, errorRate: 0.01 }).add("alpha")],
    ["Dictionary", Dictionary.from([["a", 1]])],
    ["DisjointSet", DisjointSet.from([1, 2, 3])],
    ["FenwickTree", FenwickTree.from([1, 2, 3])],
    ["Graph", Graph.from({ home: ["shop"], shop: ["pay"], pay: [] })],
    ["Heap", Heap.of(5, 1, 3)],
    [
      "IndexedHeap",
      IndexedHeap.from(
        [
          ["a", 2],
          ["b", 1],
        ],
        compareNumbers
      ),
    ],
    ["KdTree", KdTree.from([[[0, 0], "origin"]])],
    ["LazySegmentTree", LazySegmentTree.from([1, 2, 3], addRules)],
    [
      "LfuCache",
      LfuCache.from(
        [
          ["a", 1],
          ["b", 2],
        ],
        2
      ),
    ],
    ["List", List.of("a", "b")],
    [
      "LruCache",
      LruCache.from(
        [
          ["a", 1],
          ["b", 2],
        ],
        2
      ),
    ],
    [
      "Matrix",
      Matrix.of([
        [4, 5],
        [10, 11],
      ]),
    ],
    ["MutableDeque", MutableDeque.from([1, 2, 3])],
    ["MutableHeap", MutableHeap.from([5, 1, 3], compareNumbers)],
    [
      "MutableIntervalMap",
      MutableIntervalMap.from(
        [
          [0, 5, "a"],
          [5, 9, "b"],
        ],
        compareNumbers
      ),
    ],
    [
      "MutableMultiMap",
      MutableMultiMap.from(
        [
          ["a", 1],
          ["a", 2],
        ],
        compareStrings
      ),
    ],
    ["MutableMultiSet", MutableMultiSet.from([2, 1, 1], compareNumbers)],
    ["MutableOrderedMap", MutableOrderedMap.from([[9, "Standup"]], compareNumbers)],
    ["MutableOrderedSet", MutableOrderedSet.from([3, 1, 2], compareNumbers)],
    ["MutableQueue", MutableQueue.from([1, 2])],
    ["MutableSequence", MutableSequence.from([1, 2, 3])],
    ["MutableStack", MutableStack.from([1, 2])],
    ["MutableTrie", MutableTrie.from(["a", "ab"])],
    ["OrderedSet", OrderedSet.of(3, 1, 2)],
    ["Queue", Queue.of("first", 42)],
    ["Rope", Rope.from("some text...")],
    ["SegmentTree", SegmentTree.from([1, 2, 3], (left: number, right: number) => left + right, 0)],
    [
      "SparseTable",
      SparseTable.from([3, 1, 2], (left: number, right: number) => Math.min(left, right)),
    ],
    ["Stack", Stack.of(1, 2, 3)],
    ["SuffixArray", SuffixArray.from("banana")],
    ["Trie", Trie.of("banana", "apple")],
    ["TypedMap", TypedMap.of({ name: "Ada", age: 36 })],
    ["WordMatcher", WordMatcher.of("he", "she")],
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

describe("inspection", () => {
  it("prints content for every exported class", () => {
    const samples = createSamples();

    expect([...samples.keys()].toSorted()).toStrictEqual([...expectedSamples.keys()].toSorted());
    expect([...contents.keys()].toSorted()).toStrictEqual([...samples.keys()].toSorted());

    for (const [name, sample] of samples) {
      expect(customInspect in sample).toBe(true);
      expect(inspect(sample, { depth: -1 })).toBe(`[${name}]`);

      const output = inspect(sample);

      expect(output).toContain(contentOf(name));
      expect([name, output]).toStrictEqual([name, expectedSamples.get(name)]);
    }
  });

  it("prints exact empty output", () => {
    expect(inspect(Stack.empty())).toBe("Stack(0) []");
    expect(inspect(Queue.empty())).toBe("Queue(0) []");
    expect(inspect(List.empty())).toBe("List(0) []");
    expect(inspect(Dictionary.empty())).toBe("Dictionary(0) {}");
    expect(inspect(TypedMap.of({}))).toBe("TypedMap {}");
    expect(inspect(OrderedSet.empty(compareNumbers))).toBe("OrderedSet(0) {}");
    expect(inspect(new MutableOrderedMap(compareNumbers))).toBe("MutableOrderedMap(0) {}");
    expect(inspect(new MutableOrderedSet(compareNumbers))).toBe("MutableOrderedSet(0) {}");
    expect(inspect(new MutableIntervalMap(compareNumbers))).toBe("MutableIntervalMap(0) {}");
    expect(inspect(Heap.empty(compareNumbers))).toBe("Heap(0) []");
    expect(inspect(new MutableHeap(compareNumbers))).toBe("MutableHeap(0) []");
    expect(inspect(Graph.from({}))).toBe("Graph(0) {}");
    expect(inspect(Matrix.zeros(0, 0))).toBe("Matrix(0 x 0) []");
    expect(inspect(Matrix.zeros(2, 0))).toBe("Matrix(2 x 0) []");
    expect(inspect(Bits.empty())).toBe("Bits()");
    expect(inspect(Rope.empty())).toBe("Rope(0) ''");
    expect(inspect(BitSet.empty(10))).toBe("BitSet(10) {}");
  });

  it("uses the passed inspect for nested values", () => {
    expect(inspect(Stack.of(Stack.of(1), [2, 3]))).toBe("Stack(2) [ Stack(1) [ 1 ], [ 2, 3 ] ]");
    expect(inspect(Dictionary.from([["items", List.of("a", "b")]]))).toBe(
      "Dictionary(1) { 'items' => List(2) [ 'a', 'b' ] }"
    );
    expect(inspect(List.of("a b", "it's", "line\n"))).toBe(
      "List(3) [ 'a b', \"it's\", 'line\\n' ]"
    );
    expect(
      inspect(
        Matrix.of([
          [4, 5],
          [10, 11],
        ]),
        { colors: true }
      )
    ).toContain("\u001B[");
  });

  it("respects depth", () => {
    const stack = Stack.of(Stack.of(1));

    expect(inspect(stack, { depth: 0 })).toBe("Stack(1) [ [Stack] ]");
    expect(inspect(stack, { depth: 1 })).toBe("Stack(1) [ Stack(1) [ 1 ] ]");
    expect(inspect(stack, { depth: -1 })).toBe("[Stack]");
    expect(inspect({ nested: stack }, { depth: 2 })).toBe(
      "{ nested: Stack(1) [ Stack(1) [ 1 ] ] }"
    );
    expect(inspect(Matrix.of([[1]]), { depth: -1 })).toBe("[Matrix]");
  });

  it("respects maxArrayLength", () => {
    const list = List.of(1, 2, 3, 4, 5);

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
        Matrix.of([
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

    expect(inspect(OrderedSet.of(1, 2, 3, 4), { maxArrayLength: 2 })).toBe(
      "OrderedSet(4) { 1, 2, ... 2 more items }"
    );
    expect(inspect(Bits.of(0, 1, 2), { maxArrayLength: 1 })).toBe("Bits(0, ... 2 more items)");
    expect(inspect(Graph.from({ a: [], b: [], c: [] }), { maxArrayLength: 2 })).toBe(
      "Graph(3) { a: [], b: [], ... 1 more items }"
    );
    expect(
      inspect(
        Dictionary.from([
          ["a", 1],
          ["b", 2],
          ["c", 3],
        ]),
        { maxArrayLength: 2 }
      )
    ).toBe("Dictionary(3) { 'a' => 1, 'b' => 2, ... 1 more items }");
    expect(inspect(TypedMap.of({ a: 1, b: 2, c: 3 }), { maxArrayLength: 2 })).toBe(
      "TypedMap { a: 1, b: 2, ... 1 more items }"
    );
    expect(
      inspect(
        MutableIntervalMap.from(
          [
            [0, 1, "a"],
            [1, 2, "b"],
            [2, 3, "c"],
          ],
          compareNumbers
        ),
        { maxArrayLength: 2 }
      )
    ).toBe("MutableIntervalMap(3) { [ 0, 1 ] => 'a', [ 1, 2 ] => 'b', ... 1 more items }");
    expect(inspect(Heap.of(5, 4, 3, 2, 1), { maxArrayLength: 2 })).toBe(
      "Heap(5) [ 1, 2, ... 3 more items ]"
    );
    expect(
      inspect(MutableHeap.from([5, 4, 3, 2, 1], compareNumbers), {
        maxArrayLength: 2,
      })
    ).toBe("MutableHeap(5) [ 1, 2, ... 3 more items ]");
    expect(
      inspect(
        Matrix.of([
          [1, 2],
          [3, 4],
        ]),
        { maxArrayLength: 1 }
      )
    ).toBe("Matrix(2 x 2) [\n  1, ...\n  ... 1 more row\n  ... 1 more column\n]");
    expect(inspect(Graph.from({ "a b": [] }))).toBe("Graph(1) { 'a b': [] }");
    expect(
      inspect(
        Graph.from(
          Object.fromEntries([
            ["__proto__", []],
            ["a b", []],
          ])
        )
      )
    ).toBe("Graph(2) { ['__proto__']: [], 'a b': [] }");
    expect(inspect(Rope.from("abcdefghij"), { maxStringLength: 5 })).toBe(
      "Rope(10) 'abcde'... 5 more characters"
    );
    expect(inspect(Rope.from("abcdefghij"), { maxStringLength: 0 })).toBe(
      "Rope(10) ''... 10 more characters"
    );
    expect(inspect(Rope.from("abcdefghij"), { maxStringLength: null })).toBe(
      "Rope(10) 'abcdefghij'"
    );
    expect(inspect(Rope.from("abcdefghij"), { maxStringLength: Infinity })).toBe(
      "Rope(10) 'abcdefghij'"
    );

    const fields = Object.fromEntries(
      Array.from({ length: 150 }, (_value, index) => [`f${index}`, index])
    );

    const large = TypedMap.of(fields);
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
    expect(inspect(TypedMap.of({ a: 1, b: 2 }).delete("a"))).toBe("TypedMap { b: 2 }");
    expect(
      inspect(
        TypedMap.of(
          Object.fromEntries([
            ["__proto__", 1],
            ["a", 2],
          ])
        )
      )
    ).toBe("TypedMap { ['__proto__']: 1, a: 2 }");
    expect(
      inspect(
        TypedMap.of(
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
    expect(inspect(OrderedSet.of(3n, 1n, 2n))).toBe("OrderedSet(3) { 1n, 2n, 3n }");
    expect(inspect(Heap.of(3n, 1n, 2n))).toBe("Heap(3) [ 1n, 2n, 3n ]");
  });

  it("covers empty table and heap branches", () => {
    expect(inspect(new MutableHeap(compareNumbers))).toBe("MutableHeap(0) []");
    expect(inspect(Heap.of(1))).toBe("Heap(1) [ 1 ]");
    expect(inspect(Heap.of(1, 2, 3, 4, 5))).toBe("Heap(5) [ 1, 2, 3, 4, 5 ]");
    expect(inspect(MutableHeap.from([2, 1], compareNumbers))).toBe("MutableHeap(2) [ 1, 2 ]");
    expect(inspect(new LruCache<string, number>(2))).toBe("LruCache(0) {}");
  });

  it("stops cyclic content", () => {
    const stack = new MutableStack<object>();

    stack.push(stack);

    expect(inspect(stack)).toBe("MutableStack(1) [ [Circular] ]");
    expect(inspect(stack, { depth: null })).toBe("MutableStack(1) [ [Circular] ]");

    const set = new MutableOrderedSet<object>(() => 0);

    set.add(set);

    expect(inspect(set)).toBe("MutableOrderedSet(1) { [Circular] }");

    const map = new MutableOrderedMap<number, unknown>(compareNumbers);
    const inner = new MutableStack<object>();

    inner.push(map);
    map.set(1, inner);

    expect(inspect(map, { depth: null })).toBe(
      "MutableOrderedMap(1) { 1 => MutableStack(1) [ [Circular] ] }"
    );
  });

  it("prints caches in public iteration order without counting a use", () => {
    const lru = LruCache.from(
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

    const lfu = LfuCache.from(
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
    const stack = Stack.of(1, 2, 3);
    const stackIterator = stack[Symbol.iterator]();

    expect(stackIterator.next()).toStrictEqual({ done: false, value: 1 });

    inspect(stack);

    expect([...stackIterator]).toStrictEqual([2, 3]);

    const map = MutableOrderedMap.from(
      [
        [2, "b"],
        [1, "a"],
        [3, "c"],
      ],
      compareNumbers
    );

    const mapIterator = map[Symbol.iterator]();

    expect(mapIterator.next()).toStrictEqual({ done: false, value: [1, "a"] });

    inspect(map);

    expect([...mapIterator]).toStrictEqual([
      [2, "b"],
      [3, "c"],
    ]);

    const sequence = MutableSequence.from([1, 2, 3]);

    sequence.reverse();
    const sequenceIterator = sequence[Symbol.iterator]();

    expect(sequenceIterator.next()).toStrictEqual({ done: false, value: 3 });
    expect(inspect(sequence)).toBe("MutableSequence(3) [ 3, 2, 1 ]");
    expect([...sequenceIterator]).toStrictEqual([2, 1]);
  });

  it("prints large lazy structures quickly and only reads the limit", () => {
    const items = Array.from({ length: 200_000 }, (_value, index) => index);
    const list = List.from(items);
    const stack = Stack.from(items);
    const start = performance.now();

    inspect(list);
    inspect(stack);

    expect(performance.now() - start).toBeLessThan(100);
  });
});
