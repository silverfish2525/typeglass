import { defineConfig } from "vite-plus";

import { extensionNotices } from "./tools/extension-notices";
import { base } from "./tools/oxlint/base";

// Public subpaths: add a name here once to expose the matching source file and its `.d.ts`.
const publicEntries = {
  index: "src/index.ts",
  inspect: "src/inspect.ts",
  node: "src/node.ts",
  stack: "src/persistent/stack.ts",
  bits: "src/persistent/bits.ts",
  list: "src/persistent/list.ts",
  dictionary: "src/persistent/dictionary.ts",
  queue: "src/persistent/queue.ts",
  heap: "src/persistent/heap.ts",
  "ordered-set": "src/persistent/ordered-set.ts",
  trie: "src/persistent/trie.ts",
  "typed-map": "src/entries/typed-map.ts",
  graph: "src/persistent/graph.ts",
  "graph-algorithms": "src/algorithms/graph.ts",
  matrix: "src/entries/matrix.ts",
  "mutable-stack": "src/mutable/stack.ts",
  "mutable-queue": "src/mutable/queue.ts",
  "mutable-deque": "src/mutable/deque.ts",
  "mutable-sequence": "src/mutable/sequence.ts",
  "mutable-heap": "src/mutable/heap.ts",
  "mutable-trie": "src/mutable/trie.ts",
  network: "src/algorithms/network.ts",
  "mutable-ordered-map": "src/mutable/ordered-map.ts",
  "mutable-ordered-set": "src/mutable/ordered-set.ts",
  "mutable-multi-set": "src/mutable/multi-set.ts",
  "mutable-multi-map": "src/mutable/multi-map.ts",
  comparator: "src/entries/comparator.ts",
  "disjoint-set": "src/mutable/disjoint-set.ts",
  "fenwick-tree": "src/mutable/fenwick-tree.ts",
  "indexed-heap": "src/mutable/indexed-heap.ts",
  "lru-cache": "src/mutable/lru-cache.ts",
  "lfu-cache": "src/mutable/lfu-cache.ts",
  "mutable-interval-map": "src/mutable/interval-map.ts",
  "segment-tree": "src/mutable/segment-tree.ts",
  "lazy-segment-tree": "src/mutable/lazy-segment-tree.ts",
  "bit-set": "src/mutable/bit-set.ts",
  "sparse-table": "src/persistent/sparse-table.ts",
  "kd-tree": "src/entries/kd-tree.ts",
  "bloom-filter": "src/mutable/bloom-filter.ts",
  search: "src/algorithms/search.ts",
  "lint-plugin": "src/lint/plugin.ts",
  rope: "src/persistent/rope.ts",
  "suffix-array": "src/persistent/suffix-array.ts",
  "word-matcher": "src/entries/word-matcher.ts",
  "record-codec": "src/threads/record-codec.ts",
  parallel: "src/threads/parallel.ts",
  "parallel-worker": "src/threads/parallel-worker.ts",
};

/** One task for each seed, so they run side by side and cache on their own. */
const seeded = (name: string, count: number, command: (seed: number) => string) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => [
      `${name}:${index + 1}`,
      { command: command(index + 1), dependsOn: ["build"] },
    ])
  );

const soundness = seeded(
  "test:soundness",
  8,
  (seed) => `vpx ./tools/type-soundness.ts 400 ${seed}`
);

const assignability = Object.fromEntries(
  Object.entries(
    seeded("test:assignability", 4, (seed) => `vpx ./tools/type-assignability.ts 32 ${seed}`)
    // One process writes and reads its own files, so only the tool and the build are inputs.
  ).map(([name, task]) => [
    name,
    { ...task, cache: { input: [{ auto: true }, "!.vp", "!.vp/**"] } },
  ])
);

/**
 * These tools list the whole folder. The contents of generated folders do not change their result,
 * but a new file at the top level does, so the listing itself stays tracked. The build runs first,
 * because otherwise the dist folder could appear between two listings.
 */
const checked = (command: string) => ({
  command,
  cache: { input: [{ auto: true }, "!dist/**", "!.vp/**"] },
  dependsOn: ["build"],
});

export default defineConfig({
  run: {
    tasks: {
      build: ["vp pack -F typeglass", "tsrs -p tsconfig.dist.json"],
      "build:extension": "vp pack -F typeglass-hover",
      "package:extension": {
        command:
          "cd extension && vp exec vsce package --no-dependencies --out typeglass-hover.vsix && vpx ./tests/package-check.ts",
        dependsOn: ["build:extension"],
        cache: false,
      },
      "test:editor": {
        command: ["vp pack -F typeglass-editor-test", "vpx ./extension/tests/editor/run.ts"],
        dependsOn: ["build:extension"],
        cache: false,
      },
      "check:source": checked("vp check --deny-warnings"),
      "check:tools": checked("tsrs -p tools"),
      "check:tests": checked("tsrs -p tests"),
      "check:extension": checked("tsrs -p extension"),
      check: {
        command: [],
        dependsOn: ["check:source", "check:tools", "check:tests", "check:extension"],
      },
      "knip:all": checked("knip --treat-config-hints-as-errors"),
      "knip:strict": checked("knip --strict --treat-config-hints-as-errors"),
      knip: { command: [], dependsOn: ["knip:all", "knip:strict"] },
      "test:unit": { command: "vp test run --coverage", dependsOn: ["build"] },
      test: { command: [], dependsOn: ["check", "knip", "test:unit"] },
      ...soundness,
      ...assignability,
      "test:soundness": { command: [], dependsOn: Object.keys(soundness) },
      "test:assignability": { command: [], dependsOn: Object.keys(assignability) },
      "test:limits": {
        // The command line prints the compile time and memory.
        command: ["vpx ./tools/type-limits.ts", "tsrs -p .vp/type-limits --extendedDiagnostics"],
        dependsOn: ["build"],
      },
      "test:docs": {
        command: "vpx ./tools/doc-examples.ts",
        dependsOn: ["build"],
      },
      // The published types must also work for users who have not upgraded their compiler.
      "test:versions": {
        command: ["typescript-5.9", "typescript-6.0"].map(
          (compiler) => `node node_modules/${compiler}/bin/tsc -p tests/typescript-versions`
        ),
        dependsOn: ["build"],
      },
      "test:browsers": "vp test run --config tests/browsers.config.ts",
      "build:runners": {
        command: [
          "vp pack tests/printing.ts --no-config --out-dir .vp --no-dts --no-clean --no-fixed-extension --platform node --target esnext --deps.never-bundle ../dist/node.js",
          "vp pack tests/parallel/run.ts --no-config --out-dir .vp/parallel --no-dts --no-clean --no-fixed-extension --platform node --target esnext --deps.never-bundle ../../dist/graph-algorithms.js --deps.never-bundle ../../dist/index.js --deps.never-bundle ../../dist/parallel.js --deps.never-bundle ../../dist/threads/parallel-protocol.js --deps.never-bundle ../../dist/threads/jobs/graph.js --deps.never-bundle ../../dist/threads/jobs/matrix.js --deps.never-bundle ../../dist/threads/jobs/nearest.js --deps.never-bundle ../../dist/threads/jobs/words.js",
        ],
        dependsOn: ["build"],
        cache: false,
      },
      "test:parallel": {
        command: "node ./.vp/parallel/run.js",
        dependsOn: ["build:runners"],
      },
      "test:size": { command: "vpx ./tools/bundle-size.ts", dependsOn: ["build"] },
      ci: {
        command: [],
        dependsOn: [
          "test",
          "test:soundness",
          "test:assignability",
          "test:docs",
          "test:limits",
          "test:size",
          "test:parallel",
          "test:versions",
          "package:extension",
        ],
      },
      "build:docs": {
        command: ["vpx ./tools/api-docs.ts", "vp fmt docs/api.md"],
        dependsOn: ["build"],
        cache: false,
      },
      fix: {
        command: ["vp lint --fix", "vp fmt"],
        dependsOn: ["build:docs"],
        cache: false,
      },
    },
  },
  staged: {
    "*": () => "vp run test",
  },
  fmt: {
    arrowParens: "always",
    bracketSameLine: false,
    bracketSpacing: true,
    endOfLine: "lf",
    ignorePatterns: [
      "CHANGELOG.md",
      "docs/assets/**",
      "tools/oxlint/anti-slop/**",
      "tools/oxlint/landmines/**",
    ],
    printWidth: 100,
    proseWrap: "never",
    quoteProps: "as-needed",
    semi: true,
    singleQuote: false,
    sortImports: {
      ignoreCase: true,
      newlinesBetween: true,
      order: "asc",
    },
    sortPackageJson: true,
    tabWidth: 2,
    trailingComma: "es5",
    useTabs: false,
  },
  lint: {
    extends: [base],
    env: {
      builtin: true,
      es2026: true,
      node: true,
    },
    // The benchmarks call other libraries through their own, untyped shapes.
    ignorePatterns: [
      "benchmarks/**",
      "tests/fixtures/**",
      "tools/oxlint/anti-slop/**",
      "tools/oxlint/landmines/**",
    ],
    jsPlugins: [
      "./tools/oxlint/oxlint-plugin-no-comments.ts",
      {
        name: "anti-slop",
        specifier: "./tools/oxlint/anti-slop/index.ts",
      },
      {
        name: "landmines",
        specifier: "./tools/oxlint/landmines/index.ts",
      },
    ],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    overrides: [
      {
        // Vitest globals are disabled. Persistent reverse() returns a new collection.
        files: ["tests/**/*.ts", "extension/tests/**/*.ts"],
        rules: {
          "vitest/no-importing-vitest-globals": "off",
          "unicorn/no-array-reverse": "off",
          // Tests exercise explicitly widened inputs and pass literal undefined values to assertions.
          "anti-slop/no-known-value-widening": "off",
          "typescript/no-confusing-void-expression": "off",
          "unicorn/no-useless-undefined": "off",
        },
      },
      {
        // Build and verification scripts, not library code.
        files: [
          "tools/api-docs.ts",
          "tools/bundle-size.ts",
          "tools/bundler.ts",
          "tools/compiler.ts",
          "tools/doc-examples.ts",
          "tools/package-exports.ts",
          "tools/type-assignability.ts",
          "tools/type-limits.ts",
          "tools/type-soundness.ts",
          "tests/printing.ts",
          "tests/parallel/run.ts",
          "extension/tests/read.test.ts",
          "extension/tests/real-api.ts",
        ],
        rules: {
          "import/no-nodejs-modules": "off",
          "node/no-sync": "off",
          "node/no-top-level-await": "off",
          "oxc/no-async-await": "off",
          "typescript/promise-function-async": "off",
          "vitest/require-hook": "off",
        },
      },
      {
        // Capacities are powers of two, so masks and shifts replace a division on every step.
        // The bit sets work on whole 32-bit words.
        files: [
          "src/mutable/bit-set.ts",
          "src/mutable/bloom-filter.ts",
          "src/mutable/deque.ts",
          "src/mutable/heap.ts",
          "src/mutable/sequence.ts",
          "src/mutable/segment-tree.ts",
          "src/persistent/bits.ts",
        ],
        rules: {
          "no-bitwise": "off",
        },
      },
      {
        // The TypeScript API answers one question at a time through promises.
        files: ["extension/**/*.ts"],
        rules: {
          "no-await-in-loop": "off",
          "oxc/no-async-await": "off",
          "typescript/promise-function-async": "off",
        },
      },
      {
        files: ["src/**"],
        rules: {
          "typescript/explicit-member-accessibility": ["error", { accessibility: "no-public" }],
        },
      },
      {
        // The package has one entry, which re-exports flat names.
        files: ["src/index.ts"],
        rules: {
          "oxc/no-barrel-file": "off",
        },
      },
    ],
    rules: {
      "anti-slop/max-ternary-depth": "error",
      "anti-slop/no-array-filter-map": "error",
      "anti-slop/no-chained-type-assertions": "error",
      "anti-slop/no-conditional-empty-object-spread": "error",
      "anti-slop/no-known-value-widening": "error",
      "anti-slop/no-module-mocking": "error",
      "anti-slop/no-object-parameters": "error",
      "anti-slop/no-reduce-accumulator-copy": "error",
      "anti-slop/no-reflect-apply": "error",
      "anti-slop/no-reflect-get": "error",
      "anti-slop/no-shape-in-symbol-names": "error",
      "anti-slop/no-unknown-parameters": "error",
      "anti-slop/no-unknown-returns": "error",
      "anti-slop/no-unknown-type-aliases": "error",
      "anti-slop/no-unsafe-dictionary-type": "error",
      "anti-slop/no-widen-then-assert": "error",
      "anti-slop/require-readable-spacing": "error",
      "anti-slop/require-safety-comment-for-type-assertion": "error",
      "landmines/no-conditional-expect": "error",
      "landmines/no-fixed-sleep": "warn",
      "landmines/no-flake-masking": "warn",
      "landmines/no-flake-masking-timeout": ["warn", { check: "timeout" }],
      "landmines/no-silent-catch": "error",
      "landmines/no-test-doubles": "warn",
      "landmines/no-unsignaled-poll": "warn",
      "no-comments/directive-reason": "error",
    },
  },
  pack: [
    {
      name: "typeglass",
      attw: { level: "error", profile: "esm-only" },
      // Use the same compiler for declaration generation and type checking.
      dts: { generator: "tsrs" },
      // Public subpaths mirror the exported names, not every source file name.
      entry: publicEntries,
      exports: {
        customExports(entries) {
          const { "./node": _node, ...rest } = entries;

          return {
            ...rest,
            ".": {
              module: "./dist/index.js",
              node: "./dist/node.js",
              default: "./dist/index.js",
            },
          };
        },
      },
      failOnWarn: "ci-only",
      // The editor reads the documentation from the `.d.ts` files.
      outputOptions: { comments: { jsdoc: false } },
      platform: "neutral",
      publint: { strict: true },
      target: "esnext",
      // One file for each module, so that `sideEffects: false` lets a bundler drop the unused ones.
      treeshake: {
        moduleSideEffects: [{ test: /[\\/]src[\\/]inspect\.ts$/u, sideEffects: true }],
      },
      unbundle: true,
    },
    {
      name: "typeglass-hover",
      entry: { extension: "extension/src/extension.ts" },
      outDir: "extension/dist",
      tsconfig: "extension/tsconfig.json",
      // The editor loads minified chunks, which include the TypeScript client.
      deps: {
        alwaysBundle: ["tsrs", "string-width"],
        neverBundle: ["vscode"],
        onlyBundle: ["tsrs", "string-width", "strip-ansi", "ansi-regex", "get-east-asian-width"],
      },
      dts: false,
      failOnWarn: "ci-only",
      fixedExtension: false,
      minify: true,
      platform: "node",
      plugins: [extensionNotices("extension/THIRD_PARTY_NOTICES.txt")],
      target: "esnext",
    },
    {
      name: "typeglass-editor-test",
      entry: { suite: "extension/tests/editor/suite.ts" },
      outDir: "extension/node_modules/.editor-tests",
      tsconfig: "extension/tsconfig.json",
      deps: { neverBundle: ["vscode"] },
      dts: false,
      minify: false,
      platform: "node",
      report: false,
      target: "esnext",
    },
  ],
  test: {
    include: ["{tests,extension/tests}/**/*.test.ts"],
    // Shared CI machines are several times slower than a laptop.
    testTimeout: 15_000,
    coverage: {
      include: ["src/**/*.ts", "extension/src/**/*.ts"],
      reporter: ["text"],
      reportsDirectory: "node_modules/.vite/coverage",
      thresholds: {
        "src/**/*.ts": {
          branches: 95,
          functions: 95,
          lines: 95,
          statements: 95,
        },
        "extension/src/**/*.ts": {
          branches: 76,
          functions: 93,
          lines: 89,
          statements: 89,
        },
      },
    },
    // No test changes shared state, so the files can share one worker without sharing application state.
    isolate: false,
    sequence: { shuffle: true },
  },
});
