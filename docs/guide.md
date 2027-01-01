# Guide

How each collection works, and what its types can and cannot know. The [API reference](api.md) lists every method.

## Persistent or mutable

Persistent updates return a new value and share unchanged storage. Use them when you need old versions or want the compiler to track facts about a particular version. The `Mutable` classes update in place. Their element types are invariant, and their sizes are ordinary numbers because an alias can change the collection. Give mutable stacks, queues, deques and caches a type through type arguments, annotations, or factories before writing; an unannotated constructor rejects writes with a message naming the type to supply.

## Drawings in the editor

The library alone shows plain types on hover. The [typeglass extension](../extension/README.md) for VS Code and editors based on it adds a drawing above that type, for example a container for a stack or boxes and arrows for a graph. It needs Microsoft's TypeScript 7 extension. The drawing shows only what the type proves: for data from a network or a file, you see the empty shape with the type of its items, or only the normal hover.

## Printing structures

In Node, Bun and Deno, add `import "typeglass/inspect"` once to make `console.log` show the contents of your structures. Nested values use the engine's own inspector, so colours, depth and nesting work. Printing never changes a structure, and a cache prints in its public iteration order without counting a use. Large values stop at `maxArrayLength` (default 100), and a matrix shows at most 100 rows and columns. `Heap` prints in priority order through repeated `tryPop`, while `MutableHeap` prints in its normal iterator order.

```ts
import "typeglass/inspect";
import { Dictionary } from "typeglass/dictionary";
import { Matrix } from "typeglass/matrix";
import { Stack } from "typeglass/stack";

console.log(Stack.of(1, 2)); // Stack(2) [ 1, 2 ]
console.log(Dictionary.from([["a", 1]])); // Dictionary(1) { 'a' => 1 }
console.log(
  Matrix.of([
    [4, 5],
    [10, 11],
  ])
);
// Matrix(2 x 2) [
//    4,  5
//   10, 11
// ]
```

## Values that can be one of several versions

```ts
import { Stack } from "typeglass/stack";

declare const isReady: boolean;

const stack = Stack.of(1);
const next = isReady ? stack : stack.push(2);
const items = next.push(3).toArray(); // readonly [1, 3] | readonly [1, 2, 3]
```

An answer covers every possible version, so a fact that only one of them proves becomes `boolean`. An argument, such as a key, must fit all of them.

## Stacks and queues

```ts
import { Queue } from "typeglass/queue";
import { Stack } from "typeglass/stack";

const stack = Stack.of(1, "hello", true);
const [top, rest] = stack.pop(); // true and Stack<readonly [1, "hello"]>
const size = rest.size; // 2
const topFirst = stack.reverse().toArray(); // readonly [true, "hello", 1]
const queue = Queue.of("first", 42, false);
const back = queue.at(-1); // false
const [front, tail] = queue.dequeue(); // "first" and Queue<readonly [42, false]>
```

Use `of` for positional values and `from` for an iterable. Readonly tuples preserve their positions. A mutable input array or tuple keeps its element type and widens its length. Reversal tracks up to 9,999 fixed positions, then widens to the element union. Direct reads and removals require a provably nonempty sequence. When the length is unknown, use `tryPeek`, `tryPop`, or `tryDequeue`. A successful removal returns the removed value and the remaining collection, leaving the original intact.

## Mutable stacks, deques and sorted maps

```ts
import { compareNumbers } from "typeglass/comparator";
import { MutableDeque } from "typeglass/mutable-deque";
import { MutableOrderedMap } from "typeglass/mutable-ordered-map";
import { MutableOrderedSet } from "typeglass/mutable-ordered-set";
import { MutableStack } from "typeglass/mutable-stack";

const history = new MutableStack<string>();
history.push("home");
const last = history.pop(); // string | undefined

const steps = new MutableDeque<number>();
steps.pushBack(2);
steps.pushFront(1);
const first = steps.popFront(); // number | undefined

const prices = new MutableOrderedMap<number, string>(compareNumbers);
prices.set(20, "medium").set(10, "small");
const cheapest = prices.first(); // readonly [number, string] | undefined

const seats = MutableOrderedSet.from([5, 2, 9], compareNumbers);
const free = seats.lowerBound(3); // number | undefined
```

They change in place, so their types say what they accept, not what they hold. A `MutableDeque` adds and removes at both ends in O(1) time; a plain array has to move its items for `shift`. Sorted maps and sets need a comparator, and find, add and remove in O(log n) time.

## Mutable sequences

```ts
import { MutableSequence } from "typeglass/mutable-sequence";

const sequence = MutableSequence.from(["a", "b", "c"]);
sequence.insert(1, "x").move(1, 2, 0).deleteRange(0, 1);
const items = sequence.reverse(1, 3).toArray(); // string[]
const tail = sequence.splitOff(1);
sequence.append(tail); // tail is empty afterwards
const first = sequence.at(0); // string | undefined
```

`MutableSequence` is an implicit treap for long lists: every change in the middle, including whole ranges, runs in expected O(log n) time. Ranges are half open, writes reject wrong positions with `RangeError`, and `at` accepts negative indexes. `splitOff` cuts off a new sequence and `append` moves all items of another sequence, leaving it empty. Reversal is lazy, and changing the sequence during iteration throws an `Error` at the next step.

## Lists and dictionaries

```ts
import { Dictionary } from "typeglass/dictionary";
import { List } from "typeglass/list";

const list = List.of(1, 2, 3);
const changed = list.with(1, "two"); // List<readonly [1, "two", 3]>
const grown = list.push(4); // List<readonly [1, 2, 3, 4]>
const [last, rest] = grown.pop(); // 4 and List<readonly [1, 2, 3]>
const slice = list.slice(1, 3).toArray(); // readonly (1 | 2 | 3)[]

const dictionary = Dictionary.from([
  ["a", 1],
  ["b", 2],
]);
const updated = dictionary.set("b", 3); // Dictionary<string, number>
const value = updated.get("a"); // number | undefined
const entries = [...updated.entries()]; // readonly [string, number][]
```

`List` stores items in a persistent 32-way radix tree plus a small tail, so pushing or changing an item copies only a path and old versions stay unchanged. A literal index in `with` replaces that slot's type. `Dictionary` accepts any JavaScript `Map` key type and compares keys by SameValueZero; iteration follows first insertion, and `set` returns the same instance when the stored value is unchanged by `Object.is`.

## Matrices

```ts
import { Matrix } from "typeglass/matrix";

const a = Matrix.of([
  [1, 2, 3],
  [4, 5, 6],
]);
const firstCell = a.get(0, 1); // 2
const b = a.transpose(); // 3 rows, 2 columns
const moved = b.tryGet(1, 0); // 2
const zero = Matrix.zeros(4, 3).get(2, 1); // 0
const c = a.multiply(b); // 2 rows, 2 columns
const inside = c.tryGet(1, 1); // 77
const outside = c.tryGet(2, 0); // undefined
```

`get` requires an index already proved inside each axis. Use `hasRow` and `hasCol` to prove dynamic indices, or `tryGet` for a possibly absent value. A matrix copies its cells into a contiguous Float64Array. Matrices, sizes, indexes and distances use `number` rather than `bigint` because they need fast floating-point arithmetic and fractions.

`Matrix.get` accepts only indices proved inside their axes. Literal and union indices are checked at compile time. A dynamic index needs successful `hasRow` and `hasCol` checks first. A dynamic dimension has no provable index, so use `tryGet`. After both checks, `get` returns the union of the possible cell types.

```ts
import { Matrix } from "typeglass/matrix";

const matrix = Matrix.of([
  [1, 2],
  [3, 4],
]);
const read = (row: number, column: number): number | undefined =>
  matrix.hasRow(row) && matrix.hasCol(column) ? matrix.get(row, column) : undefined;
```

## Keys and words

```ts
import { Trie } from "typeglass/trie";
import { TypedMap } from "typeglass/typed-map";

const original = TypedMap.of({ name: "Alice", age: 21 });
const updated = original.set("age", 22);
const age = updated.get("age"); // 22
const stored = updated.has("name"); // true
const fields = updated.getMany("age", "name"); // readonly [22, "Alice"]
const withoutAge = updated.delete("age"); // only "name" remains
const words = Trie.of("apple", "application", "banana");
const present = words.has("apple"); // true
const matches = words.prefix("app"); // readonly ["apple", "application"]
```

Use a plain record with enumerable fields for TypedMap. Write the record in the call to keep [every key exact](#objects-from-a-variable). A number as a key becomes a string, as in every JavaScript object, so `TypedMap.of({ 42: "x" }).get("42")` works. A plain `__proto__: 5` in an object creates no field, so its type includes `undefined`. Up to 120 fields, an update copies the record. A larger map builds a shared table on its first update, so that later ones copy only a small part. Trie membership distinguishes guaranteed words from the possible values of a dynamic input. `Trie.hasWord(text)` narrows a dynamic string to the stored word union on a closed word set, and returns a plain boolean for an open word set or a literal or union argument. Trie is a sorted prefix index whose `prefix` returns an ascending exact tuple for ASCII literals.

## Objects from a variable

TypeScript lets an object hold more fields than its type says. So typeglass claims to know every key only when it sees the object itself, or when it is declared `as const`:

```ts
import { Graph } from "typeglass/graph";
import { TypedMap } from "typeglass/typed-map";

const inline = TypedMap.of({ name: "Ada", age: 36 });
const age = inline.get("age"); // 36

const user = { name: "Ada", age: 36 };
const fromVariable = TypedMap.of(user);
const name = fromVariable.get("name"); // string

declare const field: string;
const known = inline.hasKey(field) ? inline.get(field) : undefined; // "Ada" | 36 | undefined
const unsure = fromVariable.hasKey(field) ? fromVariable.get(field) : undefined; // unknown

const pages = { home: ["shop"], shop: [] } as const;
const vertices = Graph.from(pages).vertices(); // readonly ("home" | "shop")[]
```

A misspelled name such as `fromVariable.get("nme")` is an error in both cases.

## Text

`Rope` stores long text as a balanced AVL tree of small leaves, so edits copy only a path and old versions stay unchanged. `SuffixArray` answers substring counts, offsets and the longest repeated substring for one fixed text. `WordMatcher` finds many words at once with Aho-Corasick; `has` returns an exact literal answer for a literal text up to 64 code units when every word comes from a fixed readonly tuple or `of` call of closed literals. A mutable array or tuple keeps membership open because it can change after the call.

```ts
import { Rope } from "typeglass/rope";
import { SuffixArray } from "typeglass/suffix-array";
import { WordMatcher } from "typeglass/word-matcher";

const document = Rope.from("first\nsecond");
const edited = document.insert(5, " line");
const line = edited.lineAt(edited.length); // 1
const first = edited.slice(0, 5).toString(); // "first"

const suffixes = SuffixArray.from("banana");
const found = suffixes.indexesOf("ana"); // frozen offsets [1, 3]
const repeat = suffixes.longestRepeat(); // "ana"

const matcher = WordMatcher.of("he", "she");
const present = matcher.has("she said"); // true
const replaced = matcher.replace("she said he", (word) => word.toUpperCase());
const matches = [...matcher.matches("she said he")]; // ordered by end
```

## Graph

```ts
import { Graph } from "typeglass/graph";

const graph = Graph.from({ A: ["B", "C"], B: ["C"], C: [] });
const adjacent = graph.neighbors("A"); // readonly ["B", "C"]
const connected = graph.hasEdge("A", "B"); // true
const reverse = graph.hasEdge("C", "A"); // false
const path = Graph.from({ A: ["B"], B: ["C"], C: [] });
const indirect = path.canReach("A", "C"); // true
const unreachable = path.canReach("C", "A"); // false
```

Graph snapshots the adjacency lists and validates all destinations. A dynamic list keeps its element type but loses its exact length. Write the lists in the call to keep [every vertex exact](#objects-from-a-variable). A number as a vertex name becomes a string. Membership checks fall back to boolean when the answer cannot be proved within the compiler's recursion budget.

## Graph algorithms

`typeglass/graph-algorithms` provides standalone algorithms over a `Graph`, so code that only needs the graph does not load them. `topologicalSort` returns vertices in dependency order, `findCycle` returns one cycle in edge order, `shortestPath` returns a path and distance, `distancesFrom` lists reachable distances in increasing order, and `stronglyConnectedComponents` returns components in topological order. Without a weight, paths use unit edge costs. With a weight function, edges may cost zero or `Infinity`, and a negative or NaN weight on a visited edge throws `RangeError`.

```ts
import { Graph } from "typeglass/graph";
import {
  distancesFrom,
  findCycle,
  shortestPath,
  stronglyConnectedComponents,
  topologicalSort,
} from "typeglass/graph-algorithms";

const graph = Graph.from({ a: ["b", "c"], b: ["c"], c: [] });
const order = topologicalSort(graph); // readonly ("a" | "b" | "c")[]
const cycle = findCycle(graph); // undefined
const path = shortestPath(graph, "a", "c"); // { path, distance }
const distances = distancesFrom(graph, "a"); // ReadonlyMap
const components = stronglyConnectedComponents(graph); // frozen components
const weighted = shortestPath(graph, "a", "c", () => 2); // may be undefined
```

## Mutable trie and networks

```ts
import { MutableTrie } from "typeglass/mutable-trie";
import { maximumFlow, minimumSpanningForest, shortestDistances } from "typeglass/network";

const words = MutableTrie.from(["app", "apple"]);
words.add("banana").delete("app");
const prefix = words.longestPrefixOf("applesauce"); // "apple"
const matches = [...words.withPrefix("a")]; // ["apple"]

const edges = [
  { from: "a", to: "b", weight: 1 },
  { from: "a", to: "c", weight: 2 },
  { from: "b", to: "c", weight: 3 },
];
const forest = minimumSpanningForest(edges); // a frozen list of your edges
const distances = shortestDistances(edges, "a"); // ReadonlyMap or undefined
const flow = maximumFlow(
  [
    { from: "s", to: "a", weight: 3 },
    { from: "a", to: "t", weight: 2 },
  ],
  "s",
  "t"
); // 2
```

`MutableTrie` stores words in place, follows UTF-16 code unit order while iterating, and skips a word deleted before the lazy iterator reaches it. `typeglass/network` works on edge lists with any `Map` key as a vertex. `minimumSpanningForest` returns a frozen list of your own edge objects, which stay unfrozen; `shortestDistances` returns `undefined` for a reachable negative cycle, treats a weight of `Infinity` as no edge, and throws `RangeError` for `NaN` or `-Infinity` weights; `maximumFlow` adds parallel edges and returns `Infinity` for an infinite path.

## Spatial search, Bloom filters and matching

`typeglass/kd-tree` answers nearest and range queries over fixed points, and the result loses `undefined` when the entries are a nonempty readonly literal tuple; a mutable array or tuple keeps `undefined` because it can already be empty. The search uses a copy of the coordinates, and a hit returns your own point object. So do not change a point afterwards: the search would not notice, but the hit would show it. `typeglass/bloom-filter` is a mutable probabilistic set whose members are never missed. `typeglass/search` runs A* on a graph described by callbacks, so it can be infinite, and `typeglass/network` adds `maximumMatching`.

```ts
import { BloomFilter } from "typeglass/bloom-filter";
import { KdTree } from "typeglass/kd-tree";
import { maximumMatching } from "typeglass/network";
import { findPath } from "typeglass/search";

const tree = KdTree.from([
  [[1, 2], "a"],
  [[3, 4], "b"],
]);
const nearest = tree.nearest([2, 3]); // readonly [readonly [number, number], string, number]
const box = tree.inside([0, 0], [2, 2]); // frozen pairs in input order

const filter = new BloomFilter({ capacity: 100, errorRate: 0.01 });
filter.add("hello");
const maybe = filter.mightHave("world"); // boolean, never misses a member

const matching = maximumMatching([
  ["a", 1],
  ["a", 2],
  ["b", 1],
]); // a frozen list of your pairs, in left order

const path = findPath({
  start: 1,
  isGoal: (state) => state === 3,
  neighbors: (state) => [[state + 1, 1]],
}); // { path, cost } or undefined
```

`findPath` is A* when an `estimate` is given. The estimate must never be higher than the real remaining cost, or the path may not be the shortest. Negative or NaN estimates and visited edge costs throw `RangeError`.

## Ordered sets

```ts
import { OrderedSet } from "typeglass/ordered-set";

const left = OrderedSet.of(3, 1, 3, -2);
const right = OrderedSet.of(1, 4, -2);
const all = left.union(right).toArray(); // readonly [-2, 1, 3, 4]
const common = left.intersection(right).toArray(); // readonly [-2, 1]
const unique = left.difference(right).toArray(); // readonly [3]
const big = OrderedSet.of(3n, 1n, 2n, 1n);
const bigValues = big.toArray(); // readonly [1n, 2n, 3n]
```

Bigint literals use `compareBigInts` the same way, including `reverseOrder(compareBigInts)`, and keep exact sorted tuples up to 256 digits; branded bigints and numbers widen. Set operations require the same order on both operands: one comparator function, or built-in orders with the same direction. Fixed decimals and printable ASCII strings give exact sorted tuples within the type computation limits. Dynamic inputs and custom orders keep their element type.

Ordered collections also find nearest keys in O(log n): `lowerBound`, `upperBound`, `floor`, `lower`, `first`, and `last`. `MutableMultiSet` keeps duplicates in insertion order, and `MutableMultiMap` keeps several values per key in insertion order.

```ts
import { compareNumbers, compareStrings } from "typeglass/comparator";
import { MutableMultiMap } from "typeglass/mutable-multi-map";
import { MutableMultiSet } from "typeglass/mutable-multi-set";

const scores = MutableMultiSet.from([3, 1, 3], compareNumbers);
scores.count(3); // 2
scores.delete(3); // true, removes the oldest 3
scores.floor(2); // 1

const tags = new MutableMultiMap<string, number>(compareStrings);
tags.add("a", 1).add("a", 2);
tags.getAll("a"); // [1, 2]
tags.count("b"); // 0
```

## Heaps

```ts
import { compareBigInts, compareNumbers, reverseOrder } from "typeglass/comparator";
import { Heap } from "typeglass/heap";
import { MutableHeap } from "typeglass/mutable-heap";

const heap = Heap.of(12, -3, 2, 2);
const [smallest, others] = heap.pop(); // -3 and a heap of size 3
const following = others.peek(); // 2
const inserted = others.push(-7).peek(); // -7

const core = Heap.of(3n, 1n, 2n);
const bigPeek = core.peek(); // 1n
const descending = Heap.from([1n, 2n, 3n], reverseOrder(compareBigInts)).peek(); // 3n

const empty = Heap.empty(compareNumbers);
const ready = empty.push(3).push(1);
const [minimum, remaining] = ready.pop();
const next = remaining.tryPeek();

const mutable = MutableHeap.from([3, 1], compareNumbers);
mutable.push(2);
```

For up to 1,024 fixed inputs, `Heap.of` computes the removal order of plain decimal numbers, bigint literals or printable ASCII strings of up to 64 characters. Exponents, branded values and noncanonical spellings widen the answer. `compareNumbers`, `compareBigInts`, `compareStrings` and their `reverseOrder` record their direction, so `Heap.from([3, 1], reverseOrder(compareNumbers)).peek()` is `3`, and `OrderedSet` follows the same rule. Copying the properties of a built-in comparator to your own function, with `Object.assign` or a spread, throws `TypeError`, because the type would claim the wrong order. Combining sets whose recorded orders differ is a compile error. A fixed tuple passed to `Heap.from` with a custom comparator keeps the count and the union of possible values. Since the comparator can impose any order, the type system leaves the minimum open. A mutable array or tuple can change length, so `Heap.from` uses a dynamic count for it.

The persistent heap tracks whether a direct read is safe. Use `isNonEmpty()` to narrow an unknown state. `Heap.of` accepts homogeneous numbers, bigints or strings. For other values supply a total order to `Heap.from`. Ordered keys must retain their ordering while stored. Comparators should be pure and must never mutate the structure.

## Bits

`Bits` holds 32 flags in one number, and its type knows each of them.

```ts
import { Bits } from "typeglass/bits";

declare const isAdmin: boolean;

const canRead = 0;
const canWrite = 1;

const user = Bits.of(canRead);
const admin = user.with(canWrite);

admin.has(canWrite); // the type is true
admin.value; // the type is 3
admin.toArray(); // the type is readonly [0, 1]

const someone = isAdmin ? admin : user;
someone.has(canRead); // the type is true, because both have it
someone.has(canWrite); // the type is boolean
```

A bit that depends on a run-time value is `boolean`. Use `Bits.isIndex(value)` before you pass a dynamic number as an index.

## Checking dynamic input

`Graph.hasVertex`, `TypedMap.hasKey`, `Matrix.hasRow`, `Matrix.hasCol`, `Trie.hasWord`, `FenwickTree.hasIndex`, and `SegmentTree.hasIndex` narrow a dynamic key or index when the key set is closed or the literal dimension is at most 256. An open dictionary or a literal argument returns a plain boolean. Use the narrowed value for direct access. On an open map or graph, a non-literal string is accepted directly. The map result is `unknown`, because a hidden field can have any type; known literal keys stay exact and unknown literals stay errors.

```ts
import { Graph } from "typeglass/graph";
import { TypedMap } from "typeglass/typed-map";

const name: string = "a";
const graph = Graph.from({ a: ["b"], b: [] });
if (graph.hasVertex(name)) {
  graph.canReach(name, "a");
}

const map = TypedMap.of({ a: 1, b: 2 });
if (map.hasKey(name)) {
  map.get(name);
}
```

`Stack.isNonEmpty()` and `Queue.isNonEmpty()` narrow a dynamic collection before `peek`, `pop`, or `dequeue`. Exact tuples keep their exact type inside the branch. The else branch of a dynamic check stays usable.

## Algorithm helpers

```ts
import { compareNumbers } from "typeglass/comparator";
import { DisjointSet } from "typeglass/disjoint-set";
import { FenwickTree } from "typeglass/fenwick-tree";
import { IndexedHeap } from "typeglass/indexed-heap";
import { LruCache } from "typeglass/lru-cache";
import { SegmentTree } from "typeglass/segment-tree";

const cities = DisjointSet.of("Oslo", "Bergen", "Rome");
cities.union("Oslo", "Bergen"); // true, two groups merged
const linked = cities.connected("Oslo", "Rome"); // false

const distances = new IndexedHeap<string, number>(compareNumbers);
distances.set("a", 5).set("b", 9);
distances.improve("b", 2); // true, "b" now comes first
const nearest = distances.pop(); // ["b", 2]

const sales = FenwickTree.from([3, 1, 4, 1]);
sales.add(1, 10);
const firstThree = sales.sum(0, 3); // 18

const lowest = SegmentTree.from([5, 2, 8, 6], Math.min, Infinity);
const range = lowest.query(2, 4); // 6

const cache = new LruCache<string, number>(2);
cache.set("a", 1);
cache.set("b", 2);
const evicted = cache.set("c", 3); // ["a", 1]
```

## Caches and intervals

```ts
import { compareNumbers } from "typeglass/comparator";
import { LfuCache } from "typeglass/lfu-cache";
import { MutableIntervalMap } from "typeglass/mutable-interval-map";

const frequent = new LfuCache<string, number>(2);
frequent.set("a", 1);
frequent.set("b", 2);
frequent.get("a"); // records a second use for "a"
const least = frequent.set("c", 3); // ["b", 2], the least used entry
const uses = frequent.frequency("a"); // 2

const ranges = new MutableIntervalMap<number, string>(compareNumbers);
ranges.set(0, 10, "a");
ranges.set(2, 4, "b");
const middle = ranges.get(3); // "b"
const containing = ranges.entryAt(5); // [4, 10, "a"]
```

`LfuCache` evicts the least frequently used entry and then the least recently used one among equals. Reading or writing an existing key adds a use, while `peek`, `has`, and `frequency` do not. Iteration starts with the next entry to be evicted. `MutableIntervalMap` stores half-open ranges and joins touching ranges with equal values, and `overlapping` yields the stored ranges without trimming them.

`MutableHeap.of(compareNumbers, 3, 1)` keeps the literal item union `3 | 1`. `IndexedHeap.of(compareNumbers, ["a", 1], ["b", 2])` keeps literal keys and a wide priority type. `LruCache.of(2, ["a", 1])` and `LfuCache.of(2, ["a", 1])` keep literal keys and a wide value type. `FenwickTree.tryGet(index)` and `SegmentTree.tryGet(index)` return `undefined` outside the tree instead of throwing. `hasIndex(index)` narrows a dynamic number to `0` through `size - 1` when `size` is a literal up to 256.

- `DisjointSet` answers whether two elements are connected while groups merge.
- `IndexedHeap` is a priority queue whose priorities can change. For a sparse shortest-path search, a `MutableHeap` that skips outdated entries can be faster.
- `FenwickTree` keeps running sums of numbers. `SegmentTree` accepts any associative operation, but updates one item at a time. Both offer `tryGet` and `hasIndex`.
- `LruCache` drops the least recently used entry and returns it, so you can release its resources.

## Range updates and bit sets

`LazySegmentTree` accepts any associative operation and supports both range updates and range queries in O(log n) time. Pass combine, identity, apply, and compose rules when building the tree. Updates are composed so a newer update applies after an older one, and assign rules simply keep the newer update.

`SparseTable` answers range minimum, maximum, gcd, and other idempotent queries in O(1) time after O(n log n) construction. Its combine operation must leave a value unchanged when combined with itself, so do not use it for sums; use `FenwickTree` or `SegmentTree` instead.

`BitSet` stores a fixed range of integers in compact 32-bit words. Membership changes and counts are O(1), set operations run in place, and iteration yields members in ascending order while reflecting later live changes.

## Send records to another thread

Put the schema in one module that both threads import, so both build the same codec with the same schema hashes. The codec copies the schema and is frozen. `pack` checks every value, and `unpack` accepts `unknown` and throws a `TypeError` when the buffer is not from the same schema or any value is wrong.

```ts
import { recordCodec } from "typeglass/record-codec";
import type { RecordOf } from "typeglass/record-codec";

// schema.ts: both threads import this module.
const schema = {
  kind: ["add", "remove"],
  id: "integer",
  amount: "number",
  done: "boolean",
} as const;
export const codec = recordCodec(schema);
export type Row = RecordOf<typeof schema>;

// main.ts: pack and transfer the array buffer.
declare const worker: { postMessage(message: Float64Array, transfer: ArrayBuffer[]): void };
const rows: readonly Row[] = [{ kind: "add", id: 1, amount: 12.5, done: false }];
const packed = codec.pack(rows);
worker.postMessage(packed, [packed.buffer]);

// worker.ts: unpack the unknown data from another thread.
declare function onMessage(callback: (data: unknown) => void): void;
onMessage((data) => {
  const received: Row[] = codec.unpack(data);
  // received[0].kind has type "add" | "remove".
  void received;
});
```

Pack at least 100 records at a time, because each message has a fixed cost. Threads help when each record needs about half a microsecond of work or more, which is far more than one operation of a collection. Text other than a fixed list of words does not fit; use a list of allowed strings, numbers, integers and booleans.

## Heavy work on several threads

`createPool` runs four heavy jobs on worker threads without worker code from you: `multiply` multiplies matrices, `allDistances` finds shortest distances from every vertex, `findWords` finds words in texts, and `nearest` answers nearest-point queries on a k-d tree. Small jobs stay on the calling thread, and every other operation is faster without threads, so use the pool only for these jobs on large inputs. Only typed arrays and strings cross between threads; values of a k-d tree stay where they are.

```ts
import { Graph } from "typeglass/graph";
import { KdTree } from "typeglass/kd-tree";
import { Matrix } from "typeglass/matrix";
import { createPool } from "typeglass/parallel";
import { WordMatcher } from "typeglass/word-matcher";

const pool = createPool(); // { threads?: number; createWorker?: () => WorkerLike }
const product = await pool.multiply(Matrix.zeros(2, 3), Matrix.zeros(3, 2));
const distances = await pool.allDistances(Graph.from({ a: ["b"], b: [] }));
const reached = distances.distance("a", "b"); // number when reachability is proved
const matches = await pool.findWords(WordMatcher.from(["he", "she"]), ["ushers"]);
const tree = KdTree.from([[[0, 0], "origin"]]);
const nearest = await pool.nearest(tree, [[1, 1]], 1);
pool.close();
void [product, reached, matches, nearest];
```

Vite needs no setup. esbuild does not copy the default worker file, so build it as a second entry point into the same folder as the bundle, and the default worker is found without `createWorker`:

```sh
esbuild main=./main.js parallel-worker=typeglass/parallel-worker --bundle --format=esm --outdir=dist
```

Pass `createWorker` only for a worker file at another place, for example `createWorker: () => new Worker(new URL("./workers/parallel-worker.js", import.meta.url), { type: "module" })`.

Bundlers find the default worker file through `new Worker(new URL("./parallel-worker.js", import.meta.url), { type: "module" })`. In Node the pool takes `Worker` from `node:worker_threads` without an import. Workers start with the first job that needs them, and the pool's `close()` method, or `using`, ends them.

Every job takes an optional `{ signal }` with a standard `AbortSignal` as its last argument (`allDistances` takes it after the weight; pass `undefined` when there is no weight, to keep the exact type); an aborted job rejects with `signal.reason`, as `fetch` does. Aborting a running job rejects at once, and a part already in a worker finishes in the background. A small job on the calling thread cannot stop once it has started, and an already aborted signal rejects before any work begins. Other jobs and the pool are not affected, and the listener is removed when the job settles.

```ts
import { Matrix } from "typeglass/matrix";
import { createPool } from "typeglass/parallel";

const pool = createPool();
const product = await pool.multiply(Matrix.zeros(2, 3), Matrix.zeros(3, 2), {
  signal: AbortSignal.timeout(500), // controller.abort(reason) rejects the same way
});
pool.close();
void product;
```

## Ignored results

`stack.push(1);` does nothing on a collection that never changes, and TypeScript cannot report that. The included lint rule does. Add it to the Vite+ config:

```js
lint: {
  jsPlugins: ["typeglass/lint-plugin"],
  rules: { "typeglass/no-ignored-result": "error" },
},
```

It reports calls on every persistent collection created in the same file, including calls whose result is a pair with a new collection. Write `void stack.push(1)` to ignore a result on purpose. It knows a collection only from a `const` that the same file creates. It misses one that comes from a function, a parameter, a field, an array or `const [, rest] = stack.pop()`.

## Literal inference

Matrix addition and multiplication use decimal digits for signed safe integers. For example, `Matrix.of([[1_000_000]]).multiply(Matrix.of([[2_000_000]])).get(0, 0)` infers `2_000_000_000_000`. A fractional, uncertain or unsafe intermediate value widens the affected cell to `number`.

The compiler calculates a matrix expression when you request a cell. Addition has no grid-size cutoff. Multiplication follows up to 512 terms per dot product, or 8,192 when both inputs are known integer literals from −9 to 9. Nested expressions widen after 24 levels. The runtime computes the full matrix immediately.

Heap and ordered set sorting track up to 1,024 input values. Fixed tuple reversal tracks up to 9,999 positions. Graph search follows paths up to 65,536 edges. These are inference limits for the tested inputs. More complex combinations can reach the compiler’s own limits earlier. Runtime collection sizes are independent of these limits.

Use `MutableQueue.of("ready", "busy")` to accept only those two values on future writes. Use `MutableQueue.from(["ready", "busy"])` to accept any string. Mutable stacks and deques support the same choice. `MutableHeap.of`, `IndexedHeap.of`, and `LruCache.of` also close their item or key sets while priorities and values stay wide. When `Heap.from` receives object literals, annotate the comparator parameters, so later pushes accept every value of that type. A persistent `Queue.of("ready", "busy")` additionally tracks both positions.

## Missing values

Mutable lookups and removals return `T | undefined`, like native JavaScript collections. When `undefined` is a valid element, check `size` before removing it or use `has(key)` for a map. Persistent heap removal returns a pair on success, so a stored `undefined` is still distinguishable from a missing pair.

Operations on statically known non-empty structures return their values directly. Invalid dynamic inputs to strict operations raise a native error.
