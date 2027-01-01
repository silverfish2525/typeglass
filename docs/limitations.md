# Limitations

What typeglass does not do well, or does not do at all.

## Types

- Exact results need literal input. Data from a network or a file has wide types, and then the results are ordinary types too.
- Exact types stop at a size limit, so that the editor stays fast. After that a method returns the wide type, not an error.
- Mutable collections do not track their contents or size in the type. A second variable can point to the same collection and change it.
- An object in a variable can have more fields than its type says: TypeScript lets you store `{ a: 1, b: 2 }` in a variable of type `{ a: number }`. So `TypedMap.of(variable)` and `Graph.from(variable)` do not claim to know every key. `hasKey` and `hasVertex` then return a plain boolean, `vertices()` gives `string`, and reading a field by a dynamic name gives `unknown`. Write the object directly in the call, or declare it with `as const`, to keep everything exact.
- The same goes for a spread. In `TypedMap.of({ ...base, help: 1 })`, TypeScript does not say that the fields of `base` came from a variable, so typeglass believes that it knows every key. If `base` may hold more fields than its type shows, store the result in a variable first and pass that.
- That check looks at `readonly`. If you declare a type with `readonly` fields yourself and store an object with more fields in it, nothing can notice.
- A mutable collection cannot be passed on as a wider one, because someone could then add a wrong item. One case gets through: a type of your own that declares the method as `{ push(value: string): void }`. TypeScript compares methods loosely. Declare it as `{ push: (value: string) => void }`, and it is checked. The same holds for `numbers.push.call(view, 1)` when `view` is a `Pick` of a collection of strings.
- `of(...items)` trusts the type of `items`. If you changed a mutable tuple before, for example with `pop`, the answer is wrong. Use `from(items)`, which does not trust a mutable tuple.
- With number keys, a name such as `"01"` can slip in: TypeScript accepts `{ "01": "text" }` as a `Record<number, number>`. Reading `map.get("01")` gives `unknown`, but a name of the type `` `${number}` `` still gets the declared type.
- `const [first] = stack` gives the union of all items. TypeScript keeps positions only for real arrays; use `at` or `toArray`.
- TypeScript cannot force you to use a result. `stack.push(1)` on a persistent stack compiles, and does nothing if you ignore what it returns. The [lint rule](guide.md#ignored-results) finds that when the same file creates the collection.
- Type arguments you write by hand are trusted: `map.get<typeof map, "a">("b")` compiles, and gives the type of `a`. Leave them out, and the types are right.
- Assertions, `any` and wrong declarations in your own code still get around every check.

## Speed and memory

- Persistent structures use 56 to 64 bytes for each item, against 8 for an array.
- Some cases are slower than other libraries. See [benchmarks](benchmarks.md).
- The first `get` calls after a sorted map changes walk the tree. The hash index is built after enough of them, which takes about 40 ms for a million items.
- The first update of a `TypedMap` with more than 120 fields builds a table, so a single update can cost twice as much as a copy.

## Missing

- **Structures:** a splay tree with split and merge. A skip list is not included, because the sorted map or the heap was as fast or faster than it in nearly every measured case.
- **Algorithms:** sorting. Use the one of JavaScript.
- **Threads:** only the four jobs of [`typeglass/parallel`](guide.md#heavy-work-on-several-threads) use several threads, and only large inputs gain. Data is copied to the threads; nothing is shared, and there are no lock-free structures. If your tsconfig sets `lib`, add `"ESNext.Disposable"` or `"ESNext"` to it for `typeglass/parallel`.
- **Numbers:** `shortestDistances` finds a negative cycle only while adding a weight still changes the distance. At 1e18, subtracting 1 changes nothing.
- **Undo:** when your own function throws in the middle, `MutableHeap` and `IndexedHeap` stay as they were. `MutableIntervalMap.set` and `delete`, and `deleteAll` of a multimap or multiset, keep the steps already done. A `LazySegmentTree` has no reliable content after that; build a new one.
- **Functions you pass in** must not change the collection that is calling them. Nothing checks this.
- **Checks on threads:** a reply with a wrong size, job or version is an error. Wrong numbers of the right shape cannot be detected.

## Project

- Needs TypeScript 5.9 or later. Tested with 5.9, 6.0 and 7.1.
- In Node, it needs version 22.3 or later. The tests run in Node 22, 24 and 26, Deno, Bun, and the engines of Chrome, Firefox and Safari.
- It is new, so the interface can still change before version 1.0. The [changelog](../CHANGELOG.md) lists every change.
