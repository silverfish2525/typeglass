# Changelog

## Unreleased

### Unreleased Breaking changes

- **Every structure has its own import path, and `typeglass` alone can no longer be imported.** You load only what you use, also without a bundler. Write the name of the structure in lower case with dashes: `LruCache` comes from `typeglass/lru-cache`. Only these names come from a path with another name:

  | Name | Path |
  | --- | --- |
  | `compareNumbers`, `compareStrings`, `compareBigInts`, `reverseOrder`, and the types `Comparator`, `Direction`, `NaturalComparator` | `typeglass/comparator` |
  | `topologicalSort`, `findCycle`, `shortestPath`, `distancesFrom`, `stronglyConnectedComponents`, and the type `PathValue` | `typeglass/graph-algorithms` |
  | `allDistances`, and the type `DistanceTable` | `typeglass/all-distances` |
  | The types `And`, `Bit`, `BitIndex`, `Count`, `FromNumber`, `Not`, `Or`, `Value`, `Word`, `Xor` | `typeglass/bits` |

  ```ts
  // Before
  import { LruCache, compareNumbers } from "typeglass";

  // After
  import { compareNumbers } from "typeglass/comparator";
  import { LruCache } from "typeglass/lru-cache";
  ```

- **`console.log` shows the content only after `import "typeglass/inspect"`.** Add it once, where your program starts. Before, importing `typeglass` in Node, Bun or Deno did this on its own.
- `allDistances` and `DistanceTable` are no longer exported from `typeglass/graph-algorithms`, nor `DistanceTable` from `typeglass/parallel`. Use `typeglass/all-distances`.

### Unreleased Other changes

- **TypeScript 5.9 works too**, and every change is now tested with it.

## v0.4.1

### v0.4.1 Wrong types that are now right

- **String enums:** `Role.Admin` and `"admin"` are the same text when your code runs. `Graph`, `OrderedSet`, `Trie` and `TypedMap` could say that one was missing when the other was there. If you mix the two, the type is now `boolean` or a list of possible items. Code that uses only the enum, or only text, stays exact.
- **Numeric enums:** `TypedMap.of(Status)` no longer claims to know every key, because a numeric enum also holds its numbers as keys.
- A `Readonly` view of an `OrderedSet` is no longer accepted where other items are expected. Adding one of those could crash your comparator.

### v0.4.1 Fixes

- **`Dictionary`** frees the space of deleted keys at once. Reading what is left is fast again, without adding a key first.
- **Pools:** a cancel signal that closes the pool while a job starts no longer leaves that job waiting.
- **The lint rule** ignores classes of the same name from your own files, and looks through `satisfies`, `as` and `!`.
- `recordCodec` refuses a schema that changes while it is read.
- The documentation says what `peek` costs on a reversed `Queue`, and in which order `stronglyConnectedComponents` returns its parts.

## v0.4.0

### v0.4.0 Breaking changes

- **TypeScript 6.0 is the minimum**, and in Node, version 22.3.
- **An object from a variable no longer counts as fully known**, because it can hold more fields than its type shows. For `TypedMap.of(variable)` and `Graph.from(variable)`, `hasKey` and `hasVertex` return a plain boolean, `vertices()` gives `string`, and a read by a dynamic name gives `unknown`. Write the object in the call or declare it `as const` to keep everything exact. [Examples](docs/guide.md#objects-from-a-variable)
- **A mutable collection is no longer accepted as a wider one**, also through `Pick`, `Readonly` or `Object.assign`. Someone could add a wrong item through it.
- `shortestDistances` throws for a weight of `-Infinity`, and treats `Infinity` as no edge.
- **An array with a hole is refused** by `Stack`, `Queue`, `List`, `Heap`, `OrderedSet`, `KdTree` and `WordMatcher`. Building one from `new Array(3)` throws `RangeError`, where most of them used to store `undefined`. An `undefined` you put in yourself is still fine.
- `pool.allDistances(graph, options)` no longer promises a distance for a known edge, because an options object that is also a function counts as a weight. Write `allDistances(graph, undefined, options)` for the exact type.
- `typeglass/matrix`, `typeglass/kd-tree`, `typeglass/word-matcher`, `typeglass/typed-map` and `typeglass/comparator` no longer export internal helpers, which could change a finished collection.

### v0.4.0 Wrong types that are now right

- Numbers with an exponent such as `1.2e30`, and branded `bigint` types, no longer give a wrong order in `Heap` and `OrderedSet`.
- `KdTree.from` and `WordMatcher.from` no longer trust a mutable tuple that may have changed.
- Number keys work in `Graph.from` and `TypedMap.of`.
- A comparator that copies the mark of a built-in one is refused.
- `TypedMap.of(value)` and `Graph.from(value)` with a value of type `object` or `{}` no longer claim to be empty. `TypedMap.of({})` and `Graph.from({})` have the same wider type, because TypeScript cannot tell them apart.
- `floor`, `lower`, `lowerBound` and `upperBound` on one of several possible sets return an item of any of them, not only an item they share.
- A `Readonly` view of a `Heap`, `OrderedSet` or `DisjointSet` gives the right results instead of `never`.
- `Bits` that may be one of several values no longer claim a wrong number, and `trie.prefix` with a pattern such as `` `${number}` `` no longer misses negative numbers.
- A number type of your own, such as `number & { readonly index: true }`, is accepted as an index and checked at run time.
- A map or graph made from one of several objects knows the names of all of them, and a check such as `hasKey` narrows a name only when every possible map is fully known.
- With keys such as `` `id${number}` ``, reading another field gives `unknown`, not the type of those keys.
- A map no longer claims to have `toString` or another method that every object inherits.
- `numbers.push.call(strings, 1)` is refused, for every method that stores a value.
- A `Matrix` row that may be a mutable tuple no longer fixes its cells, and pushing to a `Heap` with an optional item no longer gives a wrong size.
- A failed `trie.hasWord(text)` no longer rules out a whole pattern when the trie also holds words of that pattern.
- The size of a collection made from an array counts the array's own positions, also when the array has its own iterator.
- A long chain of `set` calls on a `TypedMap` compiles, and a library can export the result of `shortestPath`.

### v0.4.0 Fixes

- **Pools:** a closed pool refuses small jobs too, a worker that stops early rejects its job, and changing your data after the call no longer breaks the result.
- **A pool with a broken worker** rejects every waiting job at once. Before, later jobs could wait forever. One worker or signal that fails during the cleanup no longer stops it.
- **`MutableHeap`** stays as it was when your comparator throws in `push` or `pop`.
- **Pairs and lists you pass in** are read by position, so an iterator of their own cannot change the result. `KdTree.from` also accepts a generator that reuses its pair.
- **`recordCodec`** packs the list as it was at the start of the call.
- **The lint rule** follows a `const` that points to another collection and understands `list["push"](1)`.
- **`WordMatcher`** needs memory in proportion to the length of its words, also when many words end the same way.
- **`Rope`** throws when a text would get too long for exact positions.
- **`recordCodec`** refuses symbol keys and inherited fields, and accepts lists of more than 1,000 words.
- **`KdTree`** finds the nearest point also for very large and very small coordinates, and a pool gives the same answer.
- `FenwickTree.set` is exact up to the largest safe integers.
- `Dictionary.from` accepts an iterable that reuses its pair, and an old version no longer keeps all later keys in memory.
- The lint rule covers every collection that never changes.
- The API reference lists every import.

## v0.3.0

### v0.3.0 Changes

- **`bigint` works in ordered sets and heaps.** `OrderedSet.of(3n, 1n, 2n).toArray()` has the type `readonly [1n, 2n, 3n]`, also for negative values and values above 2^53. The new `compareBigInts` orders every other sorted collection. Matrices, sizes, indexes and distances stay `number`.
- **An editor extension draws your structures.** Hover over a stack, a heap or a graph to see it. The README shows how to install it. It is a separate download and not part of this package.

## v0.2.0

### v0.2.0 Changes

- **Errors say what is wrong.** A refused call now shows, for example, `Cannot multiply: left columns (3) must equal right rows (2)` or `This stack may be empty. Check isNonEmpty() or use tryPeek().` It used to repeat the argument type twice and complain about a missing property.
- **`console.log` shows the content**, such as `Stack(2) [ 1, 2 ]` instead of `Stack {}`. This is automatic in Node, Bun and Deno for `import ... from "typeglass"`. With subpath imports, add `import "typeglass/inspect"`. Bundles do not grow, except with Bun's own bundler for a server.
- **Cancel a pool job.** Every job of `typeglass/parallel` takes `{ signal }` and rejects with `signal.reason`, as `fetch` does. A part that is already in a worker finishes in the background.

### v0.2.0 Stricter types

- In generic code, `peek` and `pop` on a `Heap<T, B>` with `B extends boolean` are now refused, because that heap may be empty. Check `isNonEmpty()` first, or use `tryPeek()` or `tryPop()`.

## v0.1.1

### v0.1.1 Changes

- The package is built and staged by GitHub Actions, so npm shows which source it was built from. The library works as in v0.1.0.

## v0.1.0

The first release.

### v0.1.0 Highlights

- Immutable collections whose types know their contents: `Stack`, `Queue`, `List`, `TypedMap`, `OrderedSet`, `Heap`, `Trie`, `Graph`, `Matrix` and `Bits`.
- Immutable collections for run-time data: `Dictionary`, `Rope`, `SuffixArray`, `SparseTable`, `WordMatcher` and `KdTree`.
- Mutable collections: stacks, queues, deques, heaps, sorted maps and sets with and without duplicates, interval maps, LRU and LFU caches, tries, disjoint sets, Fenwick and segment trees, bit sets, Bloom filters, and a sequence for fast changes of whole ranges.
- Algorithms for graphs, networks and path search.
- `recordCodec`, which sends typed records to another thread and checks them against a schema.
- `typeglass/parallel`, which runs four heavy jobs on several threads, and `allDistances` for all distances from every vertex.
- A Vite+ lint rule that finds updates whose result is ignored.

### v0.1.0 Requirements

- TypeScript 5.6 or later and ES modules.
- Tested in Node 22, 24 and 26, Deno, Bun, and the engines of Chrome, Firefox and Safari.
