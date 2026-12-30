import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    include: ["extension/tests/**/*.test.ts"],
  },
});
