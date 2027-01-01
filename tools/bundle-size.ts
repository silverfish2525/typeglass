/**
 * Bundle every public export and export-map subpath from dist with Vite+'s public build API,
 * then compare the minified and gzipped size with its budget. Stack, MutableStack, Trie and
 * TypedMap also pin the modules they may pull in, so an accidental import keeps the
 * tree-shaking guarantee honest.
 */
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

const entries = await Promise.all(
  packageEntries.map(async (entry) => {
    const file = Path.resolve(root, entry.target);
    const namespace: unknown = await import(pathToFileURL(file).href);

    if (typeof namespace !== "object" || namespace === null) {
      throw new Error(`Export ${entry.key} is not a module object`);
    }

    return {
      name: entry.name,
      file: JSON.stringify(file),
      names: Object.keys(namespace).toSorted(),
    };
  })
);

const stack = entries.find((entry) => entry.name === "stack");

if (stack === undefined) {
  throw new Error("The stack subpath is missing");
}

const bareSource = `import ${stack.file};`;

const measure = async (name: string, source: string): Promise<Measurement> => {
  const result = await bundleVirtual(source, { root });

  return {
    gzipBytes: result.gzipBytes,
    minBytes: result.minBytes,
    modules: result.modules,
    name,
  };
};

const strictBare = await bundleVirtual(bareSource, { root, strict: true });

const exportJobs = entries.flatMap((entry) =>
  entry.names.map(async (name) => {
    const key = name === "default" ? `${entry.name}:default` : name;
    const binding = name === "default" ? "default as plugin" : name;
    const value = name === "default" ? "plugin" : name;

    return await measure(
      key,
      `import { ${binding} } from ${entry.file}; globalThis.bundleTarget = ${value};`
    );
  })
);

const subpathJobs = entries.map(async (entry) => {
  const defaultExport = entry.names.includes("default")
    ? ` export { default } from ${entry.file};`
    : "";

  return await measure(entry.name, `export * from ${entry.file};${defaultExport}`);
});

// The combined budget covers structures, comparators and synchronous algorithms.
const auxiliary = new Set([
  "inspect",
  "lint-plugin",
  "network",
  "parallel",
  "parallel-worker",
  "record-codec",
  "search",
]);

const everything = entries
  .filter((entry) => !auxiliary.has(entry.name))
  .map((entry) => `export * from ${entry.file};`)
  .join("\n");

const measurements = await Promise.all([
  ...exportJobs,
  ...subpathJobs,
  measure("everything", everything),
  measure("bare import", bareSource),
]);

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
  if (!entries.some((entry) => entry.names.includes(pinned))) {
    failures.push(`pinned export ${pinned} is missing from the built package`);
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
