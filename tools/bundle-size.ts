/**
 * Bundle each public export from dist with Rolldown, then compare the minified and gzipped size
 * with its budget. Stack, MutableStack, Trie and TypedMap also pin the modules they may pull in,
 * so an accidental import keeps the tree-shaking guarantee honest.
 */
import { spawnSync } from "node:child_process";
import * as FileSystem from "node:fs";
import Path from "node:path";

interface Measurement {
  readonly name: string;
  readonly minBytes: number;
  readonly gzipBytes: number;
  readonly modules: readonly string[];
}

interface WorkerResult {
  readonly measurements: readonly Measurement[];
  readonly strictCode: string;
}

interface Budget {
  readonly budgets: Readonly<Record<string, number>>;
  readonly allowedModules: Readonly<Record<string, readonly string[]>>;
}

const root = process.cwd();
const dist = Path.join(root, "dist");
const pinnedModules = new Set(["MutableStack", "Stack", "Trie", "TypedMap"]);

const subpathModules = [
  "record-codec",
  "network",
  "search",
  "parallel",
  "parallel-worker",
  "inspect",
];

const workerSource = `
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
const input = JSON.parse(fs.readFileSync(0, "utf8"));
const root = process.cwd();
const virtualId = "virtual:entry";
let rolldown;
for (const packageName of fs.readdirSync(path.join(root, "node_modules/.pnpm"))) {
  if (!packageName.startsWith("rolldown@") && !packageName.startsWith("@voidzero-dev+vite-plus-core@")) continue;
  for (const entry of [
    "node_modules/rolldown/dist/index.mjs",
    "node_modules/@voidzero-dev/vite-plus-core/dist/rolldown/index.mjs",
  ]) {
    try {
      const loaded = await import(path.join(root, "node_modules/.pnpm", packageName, entry));
      if (typeof loaded.rolldown === "function") {
        rolldown = loaded.rolldown;
        break;
      }
    } catch {}
  }
  if (rolldown !== undefined) break;
}
if (rolldown === undefined) throw new Error("Could not find Rolldown shipped by Vite+ in node_modules/.pnpm");
const bundle = async (code, strict) => {
  const plugin = {
    name: "virtual-entry",
    resolveId: (name) => (name === virtualId ? name : null),
    load: (name) => (name === virtualId ? code : null),
  };
  const options = strict
    ? { input: virtualId, logLevel: "silent", treeshake: { moduleSideEffects: true }, plugins: [plugin] }
    : { input: virtualId, logLevel: "silent", plugins: [plugin] };
  const build = await rolldown(options);
  const generated = await build.generate({ format: "es", minify: true });
  const [chunk] = generated.output;
  if (chunk === undefined) throw new Error("Rolldown produced no output chunk");
  const modules = Object.entries(chunk.modules)
    .filter(([id, info]) => id !== virtualId && info.renderedLength > 0)
    .map(([id]) => path.basename(id, path.extname(id)))
    .toSorted();
  return { code: chunk.code, modules };
};
const measure = async (name, code) => {
  const result = await bundle(code, false);
  return {
    name,
    minBytes: result.code.length,
    gzipBytes: result.code.length === 0 ? 0 : gzipSync(result.code, { level: 9 }).length,
    modules: result.modules,
  };
};
const index = JSON.stringify(input.indexPath);
const exportJobs = input.names.map((name) =>
  measure(name, "import { " + name + " } from " + index + "; globalThis.bundleTarget = " + name + ";")
);
const moduleJobs = input.modules.map((name) => {
  const file = JSON.stringify(path.join(path.dirname(input.indexPath), name + ".js"));
  return measure(name, "export * from " + file + ";");
});
const [exportsMeasured, modulesMeasured, everything, bare, strictBare] = await Promise.all([
  Promise.all(exportJobs),
  Promise.all(moduleJobs),
  measure("everything", "export * from " + index + ";"),
  measure("bare import", "import " + index + ";"),
  bundle("import " + index + ";", true),
]);
process.stdout.write(JSON.stringify({
  measurements: [...exportsMeasured, ...modulesMeasured, everything, bare],
  strictCode: strictBare.code,
}));
`;

const isStringArray = (value: unknown): value is readonly string[] => {
  if (!Array.isArray(value)) {
    return false;
  }

  for (const item of value) {
    if (typeof item !== "string") {
      return false;
    }
  }

  return true;
};

const isNumberRecord = (value: unknown): value is Readonly<Record<string, number>> => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  for (const entry of Object.values(value)) {
    if (typeof entry !== "number") {
      return false;
    }
  }

  return true;
};

const isStringRecord = (value: unknown): value is Readonly<Record<string, readonly string[]>> => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  for (const entry of Object.values(value)) {
    if (!isStringArray(entry)) {
      return false;
    }
  }

  return true;
};

const isBudget = (value: unknown): value is Budget =>
  typeof value === "object" &&
  value !== null &&
  "budgets" in value &&
  isNumberRecord(value.budgets) &&
  "allowedModules" in value &&
  isStringRecord(value.allowedModules);

const isMeasurement = (value: unknown): value is Measurement => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  return (
    "name" in value &&
    typeof value.name === "string" &&
    "minBytes" in value &&
    typeof value.minBytes === "number" &&
    "gzipBytes" in value &&
    typeof value.gzipBytes === "number" &&
    "modules" in value &&
    isStringArray(value.modules)
  );
};

const isWorkerResult = (value: unknown): value is WorkerResult => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  return (
    "measurements" in value &&
    Array.isArray(value.measurements) &&
    value.measurements.every(isMeasurement) &&
    "strictCode" in value &&
    typeof value.strictCode === "string"
  );
};

const parseBudget = (source: string): Budget => {
  const parsed: unknown = JSON.parse(source);

  if (!isBudget(parsed)) {
    throw new TypeError("tools/size-budget.json has an invalid shape");
  }

  return parsed;
};

const parseWorkerResult = (source: string): WorkerResult => {
  const parsed: unknown = JSON.parse(source);

  if (!isWorkerResult(parsed)) {
    throw new TypeError("The Rolldown bundle worker returned an invalid result");
  }

  return parsed;
};

const publicExports = (): readonly string[] => {
  const source = FileSystem.readFileSync(Path.join(dist, "index.js"), "utf-8");
  const match = /export\s*\{(?<names>[^}]*)\}/u.exec(source);
  const raw = match?.groups?.["names"];

  if (raw === undefined) {
    throw new Error("No public exports found in dist/index.js");
  }

  const names = raw
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name.length > 0);

  if (names.length === 0) {
    throw new Error("No public exports found in dist/index.js");
  }

  return names.toSorted();
};

const measureAll = (
  indexPath: string,
  names: readonly string[],
  modules: readonly string[]
): WorkerResult => {
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", workerSource], {
    cwd: root,
    encoding: "utf-8",
    input: JSON.stringify({ indexPath, names, modules }),
  });

  if (run.error !== undefined) {
    throw run.error;
  }

  if (run.status !== 0) {
    throw new Error(`Rolldown bundle worker failed: ${run.stderr}`);
  }

  return parseWorkerResult(run.stdout);
};

const line = (name: string, min: string, gzip: string, limit: string, modules: string): void => {
  process.stdout.write(
    `${name.padEnd(22)}${min.padStart(7)}${gzip.padStart(7)}${limit.padStart(7)}  ${modules}\n`
  );
};

const budget = parseBudget(
  FileSystem.readFileSync(Path.join(root, "tools/size-budget.json"), "utf-8")
);

const indexPath = Path.join(dist, "index.js");
const names = publicExports();
const result = measureAll(indexPath, names, subpathModules);
const failures: string[] = [];

line("export", "min", "gzip", "budget", "modules");

for (const item of result.measurements) {
  const key = item.name === "bare import" ? "bareImport" : item.name;
  const limit = budget.budgets[key];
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

  const allowed = budget.allowedModules[key];

  if (pinnedModules.has(key) && allowed === undefined) {
    failures.push(`${item.name}: missing allowedModules entry`);
  } else if (allowed !== undefined) {
    const expected = allowed.toSorted().join(",");

    if (modules !== expected) {
      failures.push(`${item.name}: modules [${modules}] do not match allowed [${expected}]`);
    }
  }
}

const bare = result.measurements.find((item) => item.name === "bare import");

if (bare?.gzipBytes !== 0) {
  failures.push("bare import must be 0 bytes");
}

if (result.strictCode.length > 0) {
  failures.push(
    `bare import keeps code with treeshake.moduleSideEffects=true: ${JSON.stringify(result.strictCode)}`
  );
}

if (failures.length > 0) {
  for (const failure of failures) {
    process.stderr.write(`size check failed: ${failure}\n`);
  }

  process.exitCode = 1;
}
