import type { OxlintConfig } from "vite-plus/lint";

export const base: OxlintConfig = {
  categories: {
    correctness: "error",
    nursery: "error",
    pedantic: "error",
    perf: "error",
    restriction: "error",
    style: "error",
    suspicious: "error",
  },
  plugins: ["eslint", "typescript", "unicorn", "oxc", "import", "node", "promise", "vitest"],
  jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
  rules: {
    // Bans on normal, modern syntax.
    "no-bitwise": "off",
    "no-continue": "off",
    "no-ternary": "off",
    "no-undefined": "off",
    "oxc/no-async-await": "off",
    "oxc/no-optional-chaining": "off",
    "oxc/no-rest-spread-properties": "off",
    "unicorn/no-null": "off",

    // Limits on counts.
    "max-classes-per-file": "off",
    "max-lines": "off",
    "max-lines-per-function": "off",
    "max-params": "off",
    "max-statements": "off",
    "import/max-dependencies": "off",
    "unicorn/max-nested-calls": "off",
    "vitest/max-expects": "off",

    // Bans on a kind of import or export, which partly contradict each other.
    "import/exports-last": "off",
    "import/group-exports": "off",
    "import/no-default-export": "off",
    "import/no-named-export": "off",
    "import/no-namespace": "off",
    "import/no-relative-parent-imports": "off",
    "import/prefer-default-export": "off",

    // Matters of taste.
    "id-length": "off",
    "no-magic-numbers": "off",
    "sort-keys": "off",
    "vitest/prefer-expect-assertions": "off",

    // False alarms. TypeScript reports a variable that is read before it is set.
    "init-declarations": "off",
    "typescript/prefer-readonly-parameter-types": "off",
    "vitest/require-hook": "off",

    // The opposite is stricter: toBe(true) accepts only true, and a timeout can hide a slow test.
    "vitest/prefer-to-be-falsy": "off",
    "vitest/prefer-to-be-truthy": "off",
    "vitest/require-test-timeout": "off",

    // Only for the code that people run. vite.config.ts turns these on there.
    "import/no-nodejs-modules": "off",
    "node/no-process-env": "off",
    "node/no-sync": "off",
    "node/no-top-level-await": "off",
    "typescript/explicit-function-return-type": "off",

    // Array destructuring runs the iterator of an array that a caller passes in.
    "prefer-destructuring": ["error", { array: false, object: true }],
    "vitest/no-standalone-expect": "error",
    "func-names": ["error", "as-needed", { generators: "never" }],
    "arrow-body-style": ["error", "as-needed"],
    "no-inline-comments": ["error", { ignorePattern: "@__PURE__" }],
    "import/consistent-type-specifier-style": ["error", "prefer-top-level"],
    "import/no-cycle": [
      "error",
      {
        ignoreExternal: true,
        ignoreTypes: false,
      },
    ],
    "no-duplicate-imports": ["error", { allowSeparateTypeImports: true }],
    "no-unmodified-loop-condition": ["error", { checkConditionalExpressions: true }],
    "no-unused-vars": [
      "error",
      {
        argsIgnorePattern: "^_",
        caughtErrorsIgnorePattern: "^_",
        destructuredArrayIgnorePattern: "^_",
        ignoreRestSiblings: true,
        ignoreUsingDeclarations: true,
        varsIgnorePattern: "^_",
      },
    ],
    "no-use-before-define": ["error", { variables: false }],
    "no-void": ["error", { allowAsStatement: true }],
    "no-warning-comments": [
      "error",
      {
        decoration: ["*"],
        terms: ["todo", "fixme", "xxx", "@todo"],
      },
    ],
    "one-var": ["error", "never"],
    "sort-imports": [
      "error",
      {
        allowSeparatedGroups: true,
        ignoreDeclarationSort: true,
      },
    ],
    "typescript/consistent-type-assertions": ["error", { assertionStyle: "never" }],
    "typescript/consistent-type-imports": ["error", { disallowTypeAnnotations: false }],
    "typescript/return-await": ["error", "always"],
    "unicorn/no-useless-undefined": ["error", { checkArguments: true }],
    "unicorn/text-encoding-identifier-case": ["error", { withDash: true }],
    "vite-plus/prefer-vite-plus-imports": "error",
  },
};
