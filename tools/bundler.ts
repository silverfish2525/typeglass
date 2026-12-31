/** Bundle a virtual entry point with Vite+'s public build API and report its minified size. */
import Path from "node:path";
import { gzipSync } from "node:zlib";

import { build } from "vite-plus";

export interface BundleOptions {
  readonly minify?: boolean;
  readonly platform?: "browser" | "neutral" | "node";
  readonly root?: string;
  readonly strict?: boolean;
}

export interface BundleResult {
  readonly code: string;
  readonly minBytes: number;
  readonly gzipBytes: number;
  readonly modules: readonly string[];
}

const entryName = "virtual:typeglass-bundle-entry";
const resolvedEntry = `\0${entryName}`;

const rollupOptionsFor = (options: BundleOptions) => {
  const base = {
    input: entryName,
    output: { format: "es" as const },
    preserveEntrySignatures: "strict" as const,
  };

  const withPlatform =
    options.platform === undefined ? base : { ...base, platform: options.platform };

  return options.strict === true
    ? { ...withPlatform, treeshake: { moduleSideEffects: true } }
    : withPlatform;
};

/** Bundle one virtual module source and measure its minified, gzipped output. */
export const bundleVirtual = async (
  source: string,
  options: BundleOptions = {}
): Promise<BundleResult> => {
  const root = options.root ?? process.cwd();

  const result = await build({
    configFile: false,
    logLevel: "silent",
    root,
    plugins: [
      {
        enforce: "pre",
        load: (id) => (id === resolvedEntry ? source : null),
        name: "typeglass-virtual-entry",
        resolveId: (id) => (id === entryName ? resolvedEntry : null),
      },
    ],
    build: {
      minify: options.minify ?? true,
      rolldownOptions: rollupOptionsFor(options),
      write: false,
    },
  });

  const first = Array.isArray(result) ? result[0] : result;

  if (first === undefined || !("output" in first)) {
    throw new Error("Vite build did not return an output");
  }

  const codes: string[] = [];
  const moduleNames = new Set<string>();

  for (const item of first.output) {
    if (item.type !== "chunk") {
      continue;
    }

    codes.push(item.code);

    for (const [id, info] of Object.entries(item.modules)) {
      if (id !== resolvedEntry && info.renderedLength > 0) {
        moduleNames.add(Path.basename(id, Path.extname(id)));
      }
    }
  }

  if (codes.length === 0) {
    throw new Error("Vite build produced no JavaScript chunk");
  }

  const code = codes.join("\n");
  const modules = [...moduleNames].toSorted();

  return {
    code,
    gzipBytes: code.length === 0 ? 0 : gzipSync(code, { level: 9 }).length,
    minBytes: Buffer.byteLength(code, "utf-8"),
    modules,
  };
};
