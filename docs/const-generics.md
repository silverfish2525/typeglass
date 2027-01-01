# Const generics

`const` on a type parameter makes TypeScript keep a literal from the call: `37` instead of `number`. typeglass uses it only where the literal stays true. These are the rules, and every example is compiled on each change.

## When a parameter is const

**The value can never change.** Items of a persistent collection, and every query.

```ts
import { List } from "typeglass/list";
import { Stack } from "typeglass/stack";

const list: List<readonly [1, "x"]> = List.of(1, "x");
const second: "x" = list.at(1);
const longer: Stack<readonly [1, 2]> = Stack.of(1).push(2);
```

**The caller asks for a closed set.** `of` on a mutable collection accepts only the listed items or keys afterwards.

```ts
import { LruCache } from "typeglass/lru-cache";
import { MutableStack } from "typeglass/mutable-stack";

const lights: MutableStack<"red" | "green"> = MutableStack.of("red", "green");
const cache: LruCache<"home" | "about", number> = LruCache.of(9, ["home", 1], ["about", 2]);
```

**A size or an index**, so that a wrong one is an error.

```ts
import { BitSet } from "typeglass/bit-set";

const flags: BitSet<64> = BitSet.empty(64);

// @ts-expect-error -- The last index is 63.
const outside = () => flags.add(64);
```

## When it is not

**A later write must accept other values.** With `const`, a map made from `["a", 1]` would accept only the key `"a"` and the value `1`.

```ts
import { compareNumbers } from "typeglass/comparator";
import { Dictionary } from "typeglass/dictionary";
import { MutableMultiSet } from "typeglass/mutable-multi-set";

const ages: Dictionary<string, number> = Dictionary.from([["Ada", 36]]);
const older = ages.set("Bob", 41);

const scores: MutableMultiSet<number> = MutableMultiSet.from([3, 1], compareNumbers);
scores.add(2);
```

**Nothing is inferred from a literal.** A type that comes from a comparator, a callback, a receiver or a variable is the same with and without `const`, so it is left out.

**The parameter is on a type alias or an interface.** TypeScript allows `const` only on functions, methods and classes.
