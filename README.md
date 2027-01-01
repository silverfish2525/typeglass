<p align="center">
  <img src="https://raw.githubusercontent.com/silverfish2525/typeglass/main/docs/assets/hero.webp" alt="typeglass: your compiler knows the answer before your code runs. Multiplying two matrices and reading a cell has the type 19. Asking whether the pay page can be reached from the home page has the type true. Peeking at an empty stack is an error that says: this stack may be empty. 36 structures, up to 7.9 times as fast on 8 threads, a queue 7 times as fast as in Immutable.js, a stack of 1 KB, no dependencies." width="100%">
</p>

<p align="center">
  <img alt="TypeScript 5.9 or later" src="https://img.shields.io/badge/TypeScript-5.9%2B-3178c6?logo=typescript&logoColor=white">
  <img alt="Tested in Node, Deno, Bun, Chrome, Firefox and Safari" src="https://img.shields.io/badge/tested_in-Node_%C2%B7_Deno_%C2%B7_Bun_%C2%B7_browsers-0a7ea4">
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-0-2ea44f">
  <img alt="A Stack is 1 KB" src="https://img.shields.io/badge/Stack-1_KB_gzip-8250df">
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue">
</p>

<p align="center">
  <a href="https://npmx.dev/package/typeglass">Package</a> ·
  <a href="docs/guide.md">Guide</a> ·
  <a href="#-see-your-data-structures">Editor extension</a> ·
  <a href="docs/api.md">API</a> ·
  <a href="docs/benchmarks.md">Benchmarks</a> ·
  <a href="docs/limitations.md">Limitations</a>
</p>

**36 data structures and the algorithms around them, for TypeScript.** With other libraries, `peek()` gives you `number | undefined`. With typeglass it gives you `2`, because the compiler followed every step. And when a step cannot work, you get a red line instead of a crash.

```sh
npm install typeglass
```

**Get the editor extension too.** The types work without it, but with it a hover _draws_ your stack, graph, matrix or trie, with its real contents. It is free and takes a minute: [download and install it](#-see-your-data-structures).

## 🧠 TypeScript runs the algorithm

Nothing here has to run. Hover over a name in your editor, and its type is the answer:

```ts
import { Graph } from "typeglass/graph";
import { Matrix } from "typeglass/matrix";
import { OrderedSet } from "typeglass/ordered-set";
import { Stack } from "typeglass/stack";
import { Trie } from "typeglass/trie";
import { TypedMap } from "typeglass/typed-map";

// Multiply matrices
const left = Matrix.of([
  [1, 2],
  [3, 4],
]);
const right = Matrix.of([
  [5, 6],
  [7, 8],
]);
const cell = left.multiply(right).get(0, 0); // 19

// Search a graph
const site = Graph.from({ home: ["shop"], shop: ["pay"], pay: [] });
const canBuy = site.canReach("home", "pay"); // true

// Sort, remove duplicates and combine
const merged = OrderedSet.of(3, 1, 3).union(OrderedSet.of(2)).toArray(); // readonly [1, 2, 3]

// Find words by prefix
const found = Trie.of("car", "cart", "dog").prefix("car"); // readonly ["car", "cart"]

// Follow every change
const top = Stack.of(1, 2).push("three").peek(); // "three"
const age = TypedMap.of({ name: "Ada", age: 36 }).set("age", 37).get("age"); // 37
```

**Data from a network or a file?** Works as usual, with ordinary types such as `number | undefined`.

## 👀 See your data structures

![Hovers that draw a stack, a queue, a heap, a graph, a multiplied matrix and a trie](https://raw.githubusercontent.com/silverfish2525/typeglass/main/extension/images/hovers.png)

**These drawings need the typeglass extension** for VS Code and editors based on it. Without it, you see the same answers as plain types.

1. Install Microsoft's [TypeScript 7 extension](https://marketplace.visualstudio.com/items?itemName=TypeScriptTeam.native-preview) and switch it on.
2. Download [typeglass-hover-0.2.0.vsix](https://github.com/silverfish2525/typeglass/releases/download/extension-v0.2.0/typeglass-hover-0.2.0.vsix).
3. In the editor, run **Extensions: Install from VSIX…** and choose that file.

Then hover over a name in your code:

- **Collections** show their items in order, and which one comes out first.
- **Graphs** show their arrows, and a **trie** the beginnings that words share.
- **Matrices** show their numbers, also the result of a multiplication that has not run.
- **Collections inside collections** and long contents are shortened, and the drawing says how much is hidden.

[More about the extension](extension/README.md).

## 🛑 Mistakes do not compile

| You write | Your editor says |
| --- | --- |
| `Stack.empty().peek()` | This stack may be empty. Check isNonEmpty() or use tryPeek(). |
| A 2 × 3 matrix times a 2 × 2 matrix | Cannot multiply: left columns (3) must equal right rows (2) |
| `BitSet.empty(4).add(9)` | BitSet index must be a nonnegative safe integer below size. |
| `OrderedSet.of(1).union(OrderedSet.of("a"))` | Cannot combine ordered sets with different element types |

Can you trust the types? Every change runs thousands of random programs and compares each inferred type with the real result.

## ✨ And it is quick and small

- 🧵 **Up to 7.9× as fast on 8 threads.** Hand a heavy job to [a pool](#-work-on-several-threads). You write no worker code.
- ⚡ **A queue 7× as fast as in Immutable.js.** [All benchmarks](docs/benchmarks.md) are published, with [the cases that we lose](docs/benchmarks.md#where-typeglass-loses).
- 🪶 **No dependencies.** A `Stack` is 1 KB, a `List` 1.6 KB, everything in the main import 25 KB.
- 🌍 **Runs everywhere.** Tested in Node 22.3 or later, Deno, Bun, Chrome, Firefox and Safari.

## ⚖️ How it compares

|  | typeglass | Immutable.js | data-structure-typed | mnemonist | js-sdsl |
| --- | :-: | :-: | :-: | :-: | :-: |
| `Stack.of(1, 2).peek()` has the type | **`2`** | `number \| undefined` | `number \| undefined` | `number \| undefined` | `number \| undefined` |
| `peek` on an empty stack | **compile error** | `undefined` | `undefined` | `undefined` | `undefined` |
| Every update keeps the old version | ✅ | ✅ | ❌ | ❌ | ❌ |
| Structures that change in place | ✅ | ❌ | ✅ | ✅ | ✅ |
| Dependencies | **0** | **0** | **0** | 1 | **0** |
| Size of a stack alone, gzipped | 1.0 KB | 18.2 KB | 34.0 KB | 1.3 KB | **0.6 KB** |

Sizes measured with Rolldown on 2026-12-30, with Immutable.js 5.2.1, data-structure-typed 2.6.4, mnemonist 0.40.8 and js-sdsl 4.4.2.

**Speed against Immutable.js**, 50,000 items, nanoseconds for each item:

| Immutable collection       | typeglass | Immutable.js |       |
| -------------------------- | --------: | -----------: | ----- |
| Queue: add all, remove all |    **22** |          163 | 🚀 7× |
| List: add all, remove all  |    **51** |           93 | 1.8×  |
| Dictionary: add all        |   **124** |          163 | 1.3×  |
| Dictionary: read           |    **24** |           33 | 1.4×  |
| List: change items         |        96 |          103 | same  |
| Stack: add all, remove all |        11 |           10 | same  |

**Against the fastest specialists:** the heap is level with the best, keys that arrive in order go into a sorted map 1.8 times as fast as with js-sdsl, and a deque is within 30% of denque. [All numbers](docs/benchmarks.md) include the cases that we lose.

## 🧵 Work on several threads

`typeglass/parallel` splits four heavy jobs across threads for you. You write no worker code, and the result types are as exact as those of the normal methods.

```ts
import { Matrix } from "typeglass/matrix";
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

<details>
<summary><b>Your own workers:</b> send typed records 7× as fast as objects</summary>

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
| `recordCodec`                |            **22 ns** | exact and checked       |
| `postMessage` with objects   |               155 ns | `any`                   |

| Work for each record | 2 threads | 4 threads | 8 threads |
| -------------------- | --------: | --------: | --------: |
| 0.4 µs               |      1.9× |      3.7× |      5.7× |
| 4 µs or more         |      1.9× |      3.8× |   🚀 6.6× |

</details>

## 📦 Install

Needs TypeScript 5.9 or later and ES modules. Bundlers drop what you do not import. Each structure has its own import path, for example `import { LruCache } from "typeglass/lru-cache"`.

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
import { Graph } from "typeglass/graph";
import { findCycle, topologicalSort } from "typeglass/graph-algorithms";

const tasks = Graph.from({ test: ["build"], build: ["install"], install: [] });
const order = topologicalSort(tasks); // an array, never undefined
const cycle = findCycle(tasks); // undefined, because there is none
```

**Give permissions a type that knows each flag:**

```ts
import { Bits } from "typeglass/bits";

const read = 0;
const write = 1;
const editor = Bits.of(read).with(write);

const canWrite = editor.has(write); // true
const stored = editor.value; // 3
```

**Find the next meeting in a calendar:**

```ts
import { compareNumbers } from "typeglass/comparator";
import { MutableOrderedMap } from "typeglass/mutable-ordered-map";

const meetings = new MutableOrderedMap<number, string>(compareNumbers);
meetings.set(9, "Standup").set(13, "Review");

const next = meetings.lowerBound(10); // [13, "Review"], or undefined
```

## 📚 Documentation

- [Guide](docs/guide.md): how each collection works, with examples that are compiled on every change
- [API reference](docs/api.md): every method and its cost
- [Benchmarks](docs/benchmarks.md): against nine libraries, with the cases that we lose
- [Limitations](docs/limitations.md): what it does not do
- [Editor extension](extension/README.md): draws your structures when you hover over them

## 🤝 Contributing

Bug reports and ideas are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to run the checks. If typeglass saved you from a bug, a ⭐ helps others to find it.

## License

[MIT](LICENSE)
