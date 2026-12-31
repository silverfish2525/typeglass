/**
 * Bundle every public export and export-map subpath from dist with Vite+'s public build API,
 * then compare the minified and gzipped size with its budget. Stack, MutableStack, Trie and
 * TypedMap also pin the modules they may pull in, so an accidental import keeps the
 * tree-shaking guarantee honest.
 */
import * as FileSystem from "node:fs";
import Path from "node:path";
import { pathToFileURL } from "node:url";

import { bundleVirtual } from "./bundler";
import { packageExports } from "./package-exports";
import budget from "./size-budget.json" with { type: "json" };

interface Measurement {
  readonly name: string;
  readonly minBytes: number;
  readonly gzipBytes: number;
  readonly modules: readonly string[];
}

const root = process.cwd();

const pinnedModules = new Set(["MutableStack", "Stack", "Trie", "TypedMap"]);

const budgetByKey = new Map<string, number>(Object.entries(budget.budgets));

const allowedByKey = new Map<string, readonly string[]>(Object.entries(budget.allowedModules));

const packageEntries = packageExports();

const rootExport = packageEntries.find((entry) => entry.key === ".");

if (rootExport === undefined) {
  throw new Error("package.json has no root export");
}

const indexPath = Path.resolve(root, rootExport.target);

if (!FileSystem.existsSync(indexPath)) {
  throw new Error(`Missing built entry ${rootExport.target}`);
}

const rootNamespace: unknown = await import(pathToFileURL(indexPath).href);

if (typeof rootNamespace !== "object" || rootNamespace === null) {
  throw new Error("The built package root is not a module object");
}

const names = Object.keys(rootNamespace).toSorted();

const subpaths = packageEntries.filter((entry) => entry.key !== ".");

if (names.length === 0) {
  throw new Error("No public exports found in the built package root");
}

const measure = async (name: string, source: string): Promise<Measurement> => {
  const result = await bundleVirtual(source, { root });

  return {
    gzipBytes: result.gzipBytes,
    minBytes: result.minBytes,
    modules: result.modules,
    name,
  };
};

const strictBare = await bundleVirtual(`import ${JSON.stringify(indexPath)};`, {
  root,
  strict: true,
});

const exportJobs = names.map(
  async (name) =>
    await measure(
      name,
      `import { ${name} } from ${JSON.stringify(indexPath)}; globalThis.bundleTarget = ${name};`
    )
);

const subpathJobs = subpaths.map(async (entry) => {
  const file = Path.resolve(root, entry.target);

  const namespace: unknown = await import(pathToFileURL(file).href);

  if (typeof namespace !== "object" || namespace === null) {
    throw new Error(`Export ${entry.key} is not a module object`);
  }

  const defaultExport = "default" in namespace ? " export { default } from" : "";

  const source = `export * from ${JSON.stringify(file)};${defaultExport ? `${defaultExport} ${JSON.stringify(file)};` : ""}`;

  return await measure(entry.name, source);
});

const otherJobs = [
  measure("everything", `export * from ${JSON.stringify(indexPath)};`),
  measure("bare import", `import ${JSON.stringify(indexPath)};`),
];

const measured = await Promise.all([...exportJobs, ...subpathJobs, ...otherJobs]);

const measurements: Measurement[] = [...measured];

const failures: string[] = [];

const line = (name: string, min: string, gzip: string, limit: string, modules: string): void => {
  process.stdout.write(
    `${name.padEnd(22)}${min.padStart(7)}${gzip.padStart(7)}${limit.padStart(7)}  ${modules}\n`
  );
};

line("export", "min", "gzip", "budget", "modules");

for (const item of measurements) {
  const key = item.name === "bare import" ? "bareImport" : item.name;
  const limit = budgetByKey.get(key);
  const modules = item.modules.join(",");

  line(
    item.name,
    String(item.minBytes),
    String(item.gzipBytes),
    limit === undefined ? "missing" : String(limit),
    modules
  );

  if (limit === undefined) {
    failures.push(`${item.name}: missing budget for ${key}`);
  } else if (item.gzipBytes > limit) {
    failures.push(
      `${item.name}: ${String(item.gzipBytes)} gzip bytes exceeds budget ${String(limit)}`
    );
  }

  const allowed = allowedByKey.get(key);

  if (pinnedModules.has(key) && allowed === undefined) {
    failures.push(`${item.name}: missing allowedModules entry`);
  } else if (allowed !== undefined) {
    const expected = allowed.toSorted().join(",");

    if (modules !== expected) {
      failures.push(`${item.name}: modules [${modules}] do not match allowed [${expected}]`);
    }
  }
}

for (const pinned of pinnedModules) {
  if (!names.includes(pinned)) {
    failures.push(`pinned export ${pinned} is missing from the built package root`);
  }
}

const measuredKeys = new Set(
  measurements.map((item) => (item.name === "bare import" ? "bareImport" : item.name))
);

for (const key of allowedByKey.keys()) {
  if (!measuredKeys.has(key)) {
    failures.push(`allowedModules pins an unknown export ${key}`);
  }
}

const bare = measurements.find((item) => item.name === "bare import");

if (bare?.gzipBytes !== 0) {
  failures.push("bare import must be 0 bytes");
}

if (strictBare.code.length > 0) {
  failures.push(
    `bare import keeps code with treeshake.moduleSideEffects=true: ${JSON.stringify(strictBare.code)}`
  );
}

if (failures.length > 0) {
  for (const failure of failures) {
    process.stderr.write(`size check failed: ${failure}\n`);
  }

  process.exitCode = 1;
}
