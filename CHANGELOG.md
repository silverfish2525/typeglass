# Changelog

## Unreleased

### Unreleased Changes

- Every job of `typeglass/parallel` takes an optional `AbortSignal` through a `{ signal }` argument and rejects with `signal.reason`, as `fetch` does. An already aborted signal rejects before work or workers start, and a running job rejects at once while any part already in a worker finishes in the background.
- Rejected calls now report the problem directly, such as `Cannot multiply: left columns (3) must equal right rows (2)` or `This stack may be empty. Check isNonEmpty() or use tryPeek().`, instead of repeating both argument types and a missing branded property. `Heap<number, B extends boolean>.peek()` is now rejected because the heap may be empty; check `isNonEmpty()` or use `tryPeek()`. Apart from that stricter heap check, accepted calls and result types are unchanged.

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
