<p align="center">
  <img src="docs/assets/hero.png" alt="typeglass: data structures and algorithms TypeScript solves as you type. An editor shows the compiler multiplying two matrices to the type 19, sorting a set to readonly [1, 2, 3], and rejecting matrices whose sizes do not match. A pool finds all distances in a graph on 8 threads, over 7 times as fast as on one. A chart shows a queue 7 times as fast as with Immutable.js." width="100%">
</p>

<p align="center">
  <img alt="TypeScript 5.6 or later" src="https://img.shields.io/badge/TypeScript-5.6%2B-3178c6?logo=typescript&logoColor=white">
  <img alt="Tested in Node, Deno, Bun, Chrome, Firefox and Safari" src="https://img.shields.io/badge/tested_in-Node_%C2%B7_Deno_%C2%B7_Bun_%C2%B7_browsers-0a7ea4">
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-0-2ea44f">
  <img alt="A Stack is 0.8 KB" src="https://img.shields.io/badge/Stack-0.8_KB_gzip-8250df">
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue">
</p>

<p align="center">
  <a href="docs/guide.md">Guide</a> ·
  <a href="docs/api.md">API</a> ·
  <a href="docs/benchmarks.md">Benchmarks</a> ·
  <a href="docs/limitations.md">Limitations</a>
</p>

**typeglass is a library of data structures and algorithms for TypeScript.** The compiler sorts your sets, multiplies your matrices and searches your graphs while you type. Your editor shows the real answer, and a mistake is a red line instead of a crash.

## 👀 See the difference

```ts
import { Heap, List, Stack, TypedMap } from "typeglass";

const top = Stack.of(1, 2).push("three").peek(); // "three"
const smallest = Heap.of(5, 1, 3).peek(); // 1
const second = List.of("a", "b").at(1); // "b"
const age = TypedMap.of({ name: "Ada", age: 36 }).set("age", 37).get("age"); // 37

// @ts-expect-error -- There is nothing to peek at, so this does not compile.
const nothing = () => Stack.empty().peek();
```

Those comments are the **types**, not only the values. Hover over them in your editor. The same `peek` in the other libraries below is `number | undefined`, even on a stack that you just filled.

### 🧠 TypeScript does the work

None of this runs. The compiler finds every answer:

```ts
import { Graph, Matrix, OrderedSet, Trie } from "typeglass";

// It multiplies matrices, and checks their sizes.
const left = Matrix.of([
  [1, 2],
  [3, 4],
]);
const right = Matrix.of([
  [5, 6],
  [7, 8],
]);
const cell = left.multiply(right).get(0, 0); // 19

// @ts-expect-error -- "Cannot multiply: 2 left columns and 1 right rows"
const wrong = () => left.multiply(Matrix.of([[1, 2, 3]]));

// It searches graphs.
const site = Graph.from({ home: ["shop"], shop: ["pay"], pay: [] });
const canBuy = site.canReach("home", "pay"); // true

// It sorts, removes duplicates and combines sets.
const merged = OrderedSet.of(3, 1, 3).union(OrderedSet.of(2)).toArray(); // readonly [1, 2, 3]

// It searches words by prefix.
const found = Trie.of("car", "cart", "dog").prefix("car"); // readonly ["car", "cart"]
```

**Data from a network or a file?** Works as usual, with ordinary types such as `number | undefined`.

## ✨ Why typeglass

- 🔍 **Exact types.** Not only `number`, but `37`. Up to [documented limits](docs/guide.md#literal-inference), so your editor stays fast.
- 🛡️ **Types you can trust.** Every check runs thousands of random programs and compares each type with the real result.
- 🪶 **Pay for what you use.** No dependencies. A `Stack` is 0.8 KB, a `List` 1.5 KB, everything in the main import under 25 KB.
- ⚡ **Quick.** Adding to and removing from an immutable queue is 7 times as fast as with Immutable.js. [See where we lose, too](docs/benchmarks.md#where-typeglass-loses).
- 🧵 **Several threads.** Heavy jobs run on a [pool of threads](#-work-on-several-threads), up to 7 times as fast with 8 threads.
- 🧰 **36 structures**, immutable and mutable, plus graph and network algorithms.

## ⚖️ How it compares

|  | typeglass | Immutable.js | data-structure-typed | mnemonist | js-sdsl |
| --- | :-: | :-: | :-: | :-: | :-: |
| `Stack.of(1, 2).peek()` has the type | **`2`** | `number \| undefined` | `number \| undefined` | `number \| undefined` | `number \| undefined` |
| `peek` on an empty stack | **compile error** | `undefined` | `undefined` | `undefined` | `undefined` |
| Every update keeps the old version | ✅ | ✅ | ❌ | ❌ | ❌ |
| Structures that change in place | ✅ | ❌ | ✅ | ✅ | ✅ |
| Dependencies | **0** | **0** | **0** | 1 | **0** |
| Size of a stack alone, gzipped | 0.8 KB | 18.2 KB | 34.0 KB | 1.3 KB | **0.6 KB** |

Sizes measured with Rolldown on 2026-12-30, with Immutable.js 5.2.1, data-structure-typed 2.6.4, mnemonist 0.40.8 and js-sdsl 4.4.2.

**Speed against Immutable.js**, 50,000 items, nanoseconds for each item:

| Immutable collection       | typeglass | Immutable.js |       |
| -------------------------- | --------: | -----------: | ----- |
| Queue: add all, remove all |    **22** |          163 | 🚀 7× |
| List: add all, remove all  |    **51** |           93 | 1.8×  |
| Dictionary: add all        |   **110** |          163 | 1.5×  |
| Dictionary: read           |    **24** |           33 | 1.4×  |
| List: change items         |        96 |          103 | same  |
| Stack: add all, remove all |        11 |           10 | same  |

**Against the fastest specialists:** the heap is level with the best, keys that arrive in order go into a sorted map 1.8 times as fast as with js-sdsl, and a deque is within 30% of denque. [All numbers](docs/benchmarks.md) include the cases that we lose.

## 🧵 Work on several threads

`typeglass/parallel` splits four heavy jobs across threads for you. You write no worker code, and the result types are as exact as those of the normal methods.

```ts
import { Matrix } from "typeglass";
import { createPool } from "typeglass/parallel";

const pool = createPool();
const product = await pool.multiply(Matrix.of([[1, 2]]), Matrix.of([[3], [4]]));
const answer = product.get(0, 0); // type: 11
pool.close();
```

| Heavy job                                  | One thread | 4 threads |   8 threads |
| ------------------------------------------ | ---------: | --------: | ----------: |
| All distances with weights, 2,000 vertices |   1,579 ms |      5.0× | 🚀 **7.9×** |
| 1,000 words in 10 MB of text               |     563 ms |      4.2× |    **5.6×** |
| Nearest 10 for 100,000 points              |   1,748 ms |      2.4× |    **2.3×** |
| Multiply 1,000 × 1,000 matrices            |     305 ms |      2.3× |    **2.9×** |

Small jobs stay on the calling thread. A single `push` or `get` takes nanoseconds, so threads do not help there.

For your own workers, `recordCodec` hands typed records to other threads. JavaScript normally sends them as unchecked `any`; here a schema checks every value on both sides.

```ts
import { recordCodec } from "typeglass/record-codec";

export const orders = recordCodec({ kind: ["buy", "sell"], id: "integer", price: "number" });

const packed = orders.pack([{ kind: "buy", id: 1, price: 9.5 }]);
// worker.postMessage(packed, [packed.buffer]);

declare const received: unknown; // what the other thread gets
const [first] = orders.unpack(received); // { kind: "buy" | "sell"; id: number; price: number }
```

| Send 1,000 records at a time | Time for each record | Types on the other side |
| ---------------------------- | -------------------: | ----------------------- |
| `recordCodec`                |            **16 ns** | exact and checked       |
| `postMessage` with objects   |               163 ns | `any`                   |

| Work for each record | 2 threads | 4 threads | 8 threads |
| -------------------- | --------: | --------: | --------: |
| 0.4 µs               |      1.9× |      3.7× |      5.7× |
| 4 µs or more         |      1.9× |      3.8× |   🚀 6.6× |

## 📦 Install

```sh
npm install typeglass
```

Needs TypeScript 5.6 or later and ES modules. Works in browsers, Node, Deno and Bun. Bundlers drop what you do not import. Without a bundler, load one structure at a time: `import { LruCache } from "typeglass/lru-cache"`.

## 🗂️ What is in it

### 🧊 Immutable

An update returns a new version that shares memory with the old one, and the type follows it.

| Collection       | Use it for                                                    |
| ---------------- | ------------------------------------------------------------- |
| `Stack`, `Queue` | Last in, first out, and first in, first out                   |
| `List`           | An array that you can change anywhere without copying it      |
| `Dictionary`     | A map with any key                                            |
| `TypedMap`       | A record whose fields keep their own types                    |
| `OrderedSet`     | Sorted unique values, with nearest-value search               |
| `Heap`           | The smallest or largest item first                            |
| `Trie`           | Words by prefix                                               |
| `Graph`          | Vertices, edges and whether a path exists                     |
| `Matrix`         | Number grids with checked dimensions                          |
| `Bits`           | 32 flags, each known to the type                              |
| `Rope`           | Long texts with many edits                                    |
| `SuffixArray`    | Every place where a piece of text occurs                      |
| `WordMatcher`    | Many words at once in a text                                  |
| `KdTree`         | The nearest points                                            |
| `SparseTable`    | Minimum or maximum of any range, for data that stays the same |

### 🔧 Mutable

They change in place, and are faster.

| Collection | Use it for |
| --- | --- |
| `MutableStack`, `MutableQueue`, `MutableDeque` | Adding and removing at the ends |
| `MutableSequence` | Long lists with changes anywhere, also of whole ranges |
| `MutableHeap`, `IndexedHeap` | Priority queues, without and with changing priorities |
| `MutableOrderedMap`, `MutableOrderedSet` | Sorted keys, nearest keys and ranges |
| `MutableMultiMap`, `MutableMultiSet` | The same, with duplicates |
| `MutableIntervalMap` | Values for ranges such as 9 to 17 |
| `LruCache`, `LfuCache` | Caches that drop the least recent or least used entry |
| `MutableTrie` | Words that come and go |
| `DisjointSet` | Which items are connected |
| `FenwickTree`, `SegmentTree`, `LazySegmentTree` | Sums and other results over a range |
| `BitSet` | Large sets of small whole numbers |
| `BloomFilter` | Membership in very little memory, with rare false alarms |

### 🕸️ Algorithms

| Import | What it does |
| --- | --- |
| `typeglass/graph-algorithms` | Order by dependency, find a cycle, shortest paths, all distances, connected parts |
| `typeglass/network` | Spanning tree, maximum flow, best matching, shortest paths with negative weights |
| `typeglass/search` | A\* path search on any graph, also an infinite one |
| `typeglass/record-codec` | Send typed records to another thread, checked against a schema |
| `typeglass/parallel` | Run four heavy jobs on worker threads without writing worker code |

## 💡 Things you can do with it

**Catch a circular dependency while you type.** The compiler sorts the graph:

```ts
import { Graph } from "typeglass";
import { findCycle, topologicalSort } from "typeglass/graph-algorithms";

const tasks = Graph.from({ test: ["build"], build: ["install"], install: [] });
const order = topologicalSort(tasks); // an array, never undefined
const cycle = findCycle(tasks); // undefined, because there is none
```

**Give permissions a type that knows each flag:**

```ts
import { Bits } from "typeglass";

const read = 0;
const write = 1;
const editor = Bits.of(read).with(write);

const canWrite = editor.has(write); // true
const stored = editor.value; // 3
```

**Find the next meeting in a calendar:**

```ts
import { MutableOrderedMap, compareNumbers } from "typeglass";

const meetings = new MutableOrderedMap<number, string>(compareNumbers);
meetings.set(9, "Standup").set(13, "Review");

const next = meetings.lowerBound(10); // [13, "Review"], or undefined
```

## 📚 Documentation

- [Guide](docs/guide.md): how each collection works, with examples that are compiled on every change
- [API reference](docs/api.md): every method and its cost
- [Benchmarks](docs/benchmarks.md): against nine libraries, with the cases that we lose
- [Limitations](docs/limitations.md): what it does not do

## 🤝 Contributing

Bug reports and ideas are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to run the checks. If typeglass saved you from a bug, a ⭐ helps others to find it.

## License

[MIT](LICENSE)
