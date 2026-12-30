# Changelog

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
