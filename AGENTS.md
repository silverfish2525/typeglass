# typeglass

Use Vite+ and the pinned pnpm toolchain. Run `vp install --frozen-lockfile` to install dependencies. Keep the library independent of build tooling.

## Library design

- Put a structure in src/persistent when an update returns a new value, and in src/mutable when it changes in place. src/algorithms holds functions that work on several structures, and src/lint the lint rule. src/internal holds shared runtime code and src/types holds type-level code. src/threads holds code for moving data between threads. A public subpath needs an entry in `publicEntries` in vite.config.ts and a budget in tools/size-budget.json. A public subpath entry re-exports only its public names and types; internal helpers stay in implementation modules.
- Export named APIs through their own public subpaths. Keep modules independent of Node and browser globals. Only src/threads may look for them, without importing a Node module.
- Preserve a literal only when every successful execution returns that literal. Use const generics for fixed shapes. Widen when a fact depends on mutable state. Bound recursive types.
- Prevent writes through wider aliases. In a class with an item type parameter, give every method that stores a value the receiver `this: Writes<T>`, because TypeScript compares method parameters loosely. It costs nothing at run time. Check the emitted declarations.
- Claim to know every key only for a closed key set (`FieldKeys` in src/types/fields.ts). An object from a variable can hold more fields than its type shows.
- Give phantom evidence a declared optional `~evidence` property, and infer it through `this` in methods. TypeScript then accepts weaker claims and rejects stronger ones.
- Use const for items of persistent collections and for queries. Never use it for a member type that later writes accept.
- Return plain values. Use undefined for missing values, has or size for presence, and native errors for invalid arguments. Keep callbacks synchronous. Avoid runtime dependencies.
- Require a comparator for ordered containers. Comparator equality defines key identity. Avoid raw input generics and implicit conversions.
- Use # for internal fields and methods. Omit TypeScript visibility modifiers. Keep storage private. Document time and space costs, iteration order, mutation during iteration, and bounds. Avoid allocating on hot paths when possible.
- No any, non-null assertions or type assertions in src. Give an overload implementation the honest dynamic return type, so the compiler checks its body.
- Guard literal answers against any with Settle or IsUnion. The common `0 extends 1 & T` test fails on constrained parameters.
- Work locally. Do not commit, push, publish, or open pull requests.

## Tasks

Define commands as `run.tasks` in vite.config.ts, not as package.json scripts, so that `vp run` can order and cache them. Run every check with `vp run ci`. A cached task must fail when any file it depends on changes: before you add a `cache.input` exclusion, plant a bad file and confirm that the task fails. Run TypeScript files with `vpx`.

## Gates

Write tests together with the code. Run `vp run ci` last, and `vp run test:browsers` after a change in src/threads.

After a change to an inferred type, run `vp run test:soundness`, which checks random programs against their inferred types, `vp run test:assignability`, which looks for instances accepted under a stronger claim, and `vp run test:limits`.
