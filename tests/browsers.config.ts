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
    // The lint rule runs inside Vite+, not in a browser, and messages run the TypeScript compiler.
    exclude: [
      "tests/lint-plugin.test.ts",
      "tests/messages.test.ts",
      "tests/record-codec-worker.test.ts",
    ],
    include: ["tests/**/*.test.ts"],
    testTimeout: 15_000,
  },
});
