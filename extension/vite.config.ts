import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: { "typescript-client": "src/typescript-client.ts" },
    format: ["cjs"],
    outDir: "dist",
    minify: true,
    dts: false,
    platform: "node",
    deps: { alwaysBundle: ["typescript"], onlyBundle: false },
    outputOptions: { codeSplitting: false },
  },
});
