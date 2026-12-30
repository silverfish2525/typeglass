# Limitations

What typeglass does not do well, or does not do at all.

## Types

- Exact results need literal input. Data from a network or a file has wide types, and then the results are ordinary types too.
- Exact types stop at a size limit, so that the editor stays fast. After that a method returns the wide type, not an error.
- Mutable collections do not track their contents or size in the type. A second variable can point to the same collection and change it.
- `const [first] = stack` gives the union of all items. TypeScript keeps positions only for real arrays; use `at` or `toArray`.
- TypeScript cannot force you to use a result. `stack.push(1)` on a persistent stack compiles, and does nothing if you ignore what it returns. The [lint rule](guide.md#ignored-results) finds that when the same file creates the collection.
- Assertions, `any` and wrong declarations in your own code still get around every check.

## Speed and memory

- Persistent structures use 56 to 64 bytes for each item, against 8 for an array.
- Some cases are slower than other libraries. See [benchmarks](benchmarks.md).
- The first `get` calls after a sorted map changes walk the tree. The hash index is built after enough of them, which takes about 40 ms for a million items.
- The first update of a `TypedMap` with more than 120 fields builds a table, so a single update can cost twice as much as a copy.

## Missing

- **Structures:** a splay tree with split and merge. A skip list is not included, because the sorted map or the heap was as fast or faster than it in nearly every measured case.
- **Algorithms:** sorting. Use the one of JavaScript.
- **Threads:** only the four jobs of [`typeglass/parallel`](guide.md#heavy-work-on-several-threads) use several threads, and only large inputs gain. Data is copied to the threads; nothing is shared, and there are no lock-free structures.
- **Checks on threads:** a reply with a wrong size, job or version is an error. Wrong numbers of the right shape cannot be detected.

## Project

- Needs TypeScript 5.6 or later. Tested with 5.6, 6.0 and 7.1.
- All tests pass in Node 22, 24 and 26, Deno, Bun, and the engines of Chrome, Firefox and Safari.
- This is the first release, and no one uses it in production yet, so the interface can still change.
