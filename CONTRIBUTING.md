# Contributing

A report with a small example that shows the problem is the most useful thing you can send. For a wrong type, include the code, the type that you see, and the type that you expect.

## Working on the code

Use Vite+ with the pinned pnpm version. Run `vp install --frozen-lockfile` and `vp run check`. Vite+ supplies tsrs for type checking and declaration generation. The workspace exposes that same compiler to package scripts. The build command `vp run build` produces JavaScript and declarations, then checks the package with publint, Are the Types Wrong and TypeScript using NodeNext resolution. Run `vp run build:docs` to regenerate the [API reference](docs/api.md) from declarations.

Run `vp run test` for strict type checks, lint, dependency checks and runtime coverage.

Run `vp run test:limits` to build the package and type-check large generated examples against its declarations. The fixtures go in the ignored `.vp/type-limits` directory. This separate command reports compiler time, memory and type instantiations.

Run `vp run test:soundness` after changing an inferred type. It runs thousands of generated programs and checks that every runtime value belongs to its inferred type. Run `vp run test:assignability` to check that TypeScript never accepts an instance under a type that promises more than it holds.

Run `vp run test:browsers` after changing something that depends on the environment, such as threads. It runs the tests in Chromium, Firefox and WebKit, and is not part of `vp run ci`. Run `vp run test:parallel` to check the thread pool with real threads.

Run `vp run package:extension` to build the editor extension and check its package. `vp run test:editor` downloads VS Code once, then opens it and tests the real hovers. It is not part of `vp run ci`.

See [const generics](docs/const-generics.md) for when a type parameter is `const`.

Run `vp run ci` for everything that a pull request must pass. [AGENTS.md](AGENTS.md) has the design rules.

## Releasing

1. In a pull request, set the new version in package.json and in `PARALLEL_VERSION` in src/threads/parallel-protocol.ts, and add a `## v1.2.3` section to CHANGELOG.md. `vp run ci` fails when the two versions differ.
2. After the merge, tag that commit on main and push the tag: `git tag v1.2.3 && git push origin v1.2.3`.
3. The publish workflow refuses a commit that is not on main or did not pass every check there, so wait for the checks of main first. It then tests and stages the package. A maintainer approves it on npm, and the workflow then creates the GitHub release.
