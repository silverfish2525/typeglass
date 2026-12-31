import { defineConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

/** Runs the unit tests in the engines of Chrome, Firefox and Safari. */
export default defineConfig({
  test: {
    browser: {
      enabled: true,
      headless: true,
      instances: [{ browser: "chromium" }, { browser: "firefox" }, { browser: "webkit" }],
      provider: playwright(),
      screenshotFailures: false,
    },
    // The lint rule runs inside Vite+, not in a browser.
    // Messages run the TypeScript compiler, and package checks need Node's build output.
    exclude: [
      "tests/declarations.test.ts",
      "tests/inspect.test.ts",
      "tests/lint-plugin.test.ts",
      "tests/messages.test.ts",
      "tests/package.test.ts",
      "tests/parallel-node.test.ts",
      "tests/record-codec-worker.test.ts",
      "tests/tools.test.ts",
    ],
    include: ["tests/**/*.test.ts"],
    testTimeout: 15_000,
  },
});
