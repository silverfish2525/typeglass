/**
 * Fuzz type assignment: an accepted widening must keep every query honest at runtime.
 *
 * Each seed builds small values per class, asks TypeScript which ordered pairs assign
 * (`typeof a extends typeof b`), then assigns every accepted pair and runs the class's queries
 * on the alias. A runtime value that does not fit the type inferred through the alias is a hole,
 * exactly as `tools/type-soundness.ts` checks it. Each value must also widen to its class's
 * fully dynamic type.
 *
 * TypedMap generation includes union deletes, which create optional fields. The key-set evidence
 * keeps later widenings that hide or invent fields closed while allowing values and open
 * dictionaries.
 */
import { spawnSync } from "node:child_process";
import * as FileSystem from "node:fs";
import Path from "node:path";

type ClassName =
  | "Stack"
  | "Queue"
  | "Dictionary"
  | "List"
  | "Heap"
  | "OrderedSet"
  | "BigIntHeap"
  | "BigIntOrderedSet"
  | "Trie"
  | "Graph"
  | "TypedMap"
  | "Matrix";

type HoleKind = "assignment" | "query" | "runtime";

interface ValueInfo {
  readonly name: string;
  readonly className: ClassName;
  readonly expression: string;
  readonly vertices: readonly string[];
  readonly keys: readonly string[];
}

interface PairInfo {
  readonly className: ClassName;
  readonly a: ValueInfo;
  readonly b: ValueInfo;
}

interface Observation {
  readonly name: string;
  readonly pair: PairInfo;
  readonly expression: string;
}

interface Hole {
  readonly pair: PairInfo;
  readonly kind: HoleKind;
  readonly expression: string;
  readonly message: string;
}

interface RejectedWidening {
  readonly value: ValueInfo;
  readonly target: string;
  readonly message: string;
}

interface Diagnostic {
  readonly file: string;
  readonly line: number;
  readonly message: string;
}

interface ObservedLine {
  readonly pair: PairInfo;
  readonly kind: "assignment" | "query";
  readonly expression: string;
  readonly observationName: string;
}

interface WidenLine {
  readonly value: ValueInfo;
  readonly target: string;
}

const programCount = Number(process.argv[2] ?? 16);
const seed = Number(process.argv[3] ?? 1);
const distArgument = process.argv[4] ?? "dist";
const directory = `.vp/type-assignability/${seed}`;

const relativeDist = Path.relative(directory, Path.join(distArgument, "index.js")).replaceAll(
  "\\",
  "/"
);

const distImport = relativeDist.startsWith(".") ? relativeDist : `./${relativeDist}`;

/** Park-Miller generator. Every product stays below the safe integer limit. */
let state = seed * 7919;

const random = (limit: number): number => {
  state = (state * 48_271) % 2_147_483_647;

  return state % limit;
};

const choose = (options: readonly string[]): string => {
  const option = options[random(options.length)];

  if (option === undefined) {
    throw new Error("empty choice");
  }

  return option;
};

const list = (count: number, item: () => string): readonly string[] =>
  Array.from({ length: count }, item);

const quote = (text: string): string => JSON.stringify(text);

const numberPool = ["-1", "0", "1", "2"];

const bigintPool = [
  "-9007199254740993n",
  "-2n",
  "-1n",
  "0n",
  "1n",
  "2n",
  "9007199254740992n",
  "9007199254740993n",
];

const wordPool = ["a", "ab", "b", "ba"];
const quotedWords = wordPool.map(quote);
const graphPool = ["a", "b", "c"];
const mapPool = ["a", "b", "c"];

const blurNumber = (): string => {
  const kind = random(8);

  if (kind === 0) {
    return `pick(${choose(numberPool)}, ${choose(numberPool)})`;
  }

  if (kind === 1) {
    return `widen(${choose(numberPool)})`;
  }

  return choose(numberPool);
};

const blurBigInt = (): string => {
  const kind = random(8);

  if (kind === 0) {
    return `pick(${choose(bigintPool)}, ${choose(bigintPool)})`;
  }

  if (kind === 1) {
    return `widen(${choose(bigintPool)})`;
  }

  return choose(bigintPool);
};

const blurWord = (): string => {
  const kind = random(8);

  if (kind === 0) {
    return `pick(${choose(quotedWords)}, ${choose(quotedWords)})`;
  }

  if (kind === 1) {
    return `widen(${choose(quotedWords)})`;
  }

  return choose(quotedWords);
};

const blurMixed = (): string => {
  const kind = random(10);

  if (kind === 0) {
    return `pick(${choose(numberPool)}, ${choose(quotedWords)})`;
  }

  if (kind === 1) {
    return `widen(${choose([...numberPool, ...quotedWords])})`;
  }

  return random(2) === 0 ? blurNumber() : blurWord();
};

const chooseDistinct = (pool: readonly string[], count: number): readonly string[] => {
  const remaining = [...pool];
  const chosen: string[] = [];

  while (chosen.length < count && remaining.length > 0) {
    const index = random(remaining.length);
    const [item] = remaining.splice(index, 1);

    if (item !== undefined) {
      chosen.push(item);
    }
  }

  return chosen;
};

const classes: readonly ClassName[] = [
  "Stack",
  "Queue",
  "Dictionary",
  "List",
  "Heap",
  "OrderedSet",
  "BigIntHeap",
  "BigIntOrderedSet",
  "Trie",
  "Graph",
  "TypedMap",
  "Matrix",
];

const groups = new Map<ClassName, ValueInfo[]>();

for (const className of classes) {
  groups.set(className, []);
}

const addValue = (
  className: ClassName,
  expression: string,
  vertices: readonly string[] = [],
  keys: readonly string[] = []
): ValueInfo => {
  const group = groups.get(className);

  if (group === undefined) {
    throw new Error(`missing group ${className}`);
  }

  const value: ValueInfo = {
    name: `${className}_${group.length}`,
    className,
    expression,
    vertices,
    keys,
  };

  group.push(value);

  return value;
};

const buildSequenceBase = (
  className: "Stack" | "Queue",
  add: "push" | "enqueue",
  size: number
): string => {
  if (random(5) === 0) {
    let expression = `${className}.empty()`;

    for (let step = 0; step < size; step += 1) {
      expression += `.${add}(${blurMixed()})`;
    }

    return expression;
  }

  return `${className}.of(${list(size, blurMixed).join(", ")})`;
};

const makeSequence = (className: "Stack" | "Queue"): void => {
  const add = className === "Stack" ? "push" : "enqueue";
  let size = random(4);
  let expression = buildSequenceBase(className, add, size);

  const steps = random(3);

  for (let step = 0; step < steps; step += 1) {
    if (size < 3 && random(2) === 0) {
      expression += `.${add}(${blurMixed()})`;
      size += 1;
    } else {
      expression += ".reverse()";
    }
  }

  addValue(className, expression);
};

const makeDictionary = (): void => {
  const words = ['"a"', '"b"', 'pick("a", "b")', 'widen("c")'];
  const entries = list(random(3), () => `[${choose(words)}, ${blurMixed()}]`).join(", ");
  addValue(
    "Dictionary",
    random(2) === 0
      ? `Dictionary.from<string, number | string>([${entries}])`
      : "Dictionary.empty<string, number | string>()"
  );
};

const makeList = (): void => {
  let size = random(4);
  let expression = "List.empty()";

  if (size > 0) {
    expression =
      random(4) === 0
        ? `List.from([${list(size, blurMixed).join(", ")}])`
        : `List.of(${list(size, blurMixed).join(", ")})`;
  }

  const steps = random(3);

  for (let step = 0; step < steps; step += 1) {
    const action = random(3);

    if (action === 0 && size < 3) {
      expression += `.push(${blurMixed()})`;
      size += 1;
    } else if (action === 1 && size > 0) {
      const first = random(size);
      const second = random(size);

      const target = random(2) === 0 ? `${first}` : `pick(${first}, ${second})`;

      expression += `.with(${target}, ${blurMixed()})`;
    } else if (action === 2) {
      expression += `.slice(${random(size + 2) - 1}, ${random(size + 2)})`;
      break;
    }
  }

  addValue("List", expression);
};

const numberComparators = [
  "compareNumbers",
  "reverseOrder(compareNumbers)",
  "(a: number, b: number) => Math.abs(a) - Math.abs(b) || a - b",
  "(a: number, b: number) => Math.abs(b) - Math.abs(a) || b - a",
];

const buildHeapBase = (size: number, comparator: string, items: readonly string[]): string => {
  if (size === 0) {
    return `Heap.empty(${comparator})`;
  }

  if (comparator === "compareNumbers" && random(2) === 0) {
    return `Heap.of(${items.join(", ")})`;
  }

  if (random(3) === 0) {
    let expression = `Heap.empty(${comparator})`;

    for (let step = 0; step < size; step += 1) {
      expression += `.push(${blurNumber()})`;
    }

    return expression;
  }

  return `Heap.from([${items.join(", ")}], ${comparator})`;
};

const makeHeap = (): void => {
  let size = random(4);
  const comparator = choose(numberComparators);
  const items = list(size, blurNumber);
  let expression = buildHeapBase(size, comparator, items);

  const steps = random(3);

  for (let step = 0; step < steps && size < 3; step += 1) {
    expression += `.push(${blurNumber()})`;
    size += 1;
  }

  addValue("Heap", expression);
};

const stringComparators = [
  "compareStrings",
  "reverseOrder(compareStrings)",
  "(a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)",
];

const buildOrderedSetBase = (
  size: number,
  comparator: string,
  items: readonly string[]
): string => {
  if (size === 0) {
    return `OrderedSet.empty(${comparator})`;
  }

  if (comparator === "compareStrings" && random(2) === 0) {
    return `OrderedSet.of(${items.join(", ")})`;
  }

  if (random(3) === 0) {
    let expression = `OrderedSet.empty(${comparator})`;

    for (let step = 0; step < size; step += 1) {
      expression += `.add(${blurWord()})`;
    }

    return expression;
  }

  return `OrderedSet.from([${items.join(", ")}], ${comparator})`;
};

const makeOrderedSet = (): void => {
  let size = random(4);
  const comparator = choose(stringComparators);
  const items = list(size, blurWord);
  let expression = buildOrderedSetBase(size, comparator, items);

  const steps = random(3);

  for (let step = 0; step < steps; step += 1) {
    if (size < 3 && random(2) === 0) {
      expression += `.add(${blurWord()})`;
      size += 1;
    } else {
      expression += `.delete(${blurWord()})`;

      if (size > 0) {
        size -= 1;
      }
    }
  }

  addValue("OrderedSet", expression);
};

const bigintComparators = [
  "compareBigInts",
  "reverseOrder(compareBigInts)",
  "(a: bigint, b: bigint) => (a === b ? 0 : a < b ? -1 : 1)",
  "(a: bigint, b: bigint) => (a === b ? 0 : a > b ? -1 : 1)",
];

const buildBigIntHeapBase = (
  size: number,
  comparator: string,
  items: readonly string[]
): string => {
  if (size === 0) {
    return `Heap.empty(${comparator})`;
  }

  if (comparator === "compareBigInts" && random(2) === 0) {
    return `Heap.of(${items.join(", ")})`;
  }

  if (random(3) === 0) {
    let expression = `Heap.empty(${comparator})`;

    for (let step = 0; step < size; step += 1) {
      expression += `.push(${blurBigInt()})`;
    }

    return expression;
  }

  return `Heap.from([${items.join(", ")}], ${comparator})`;
};

const makeBigIntHeap = (): void => {
  let size = random(4);
  const comparator = choose(bigintComparators);
  const items = list(size, blurBigInt);
  let expression = buildBigIntHeapBase(size, comparator, items);

  const steps = random(3);

  for (let step = 0; step < steps && size < 3; step += 1) {
    expression += `.push(${blurBigInt()})`;
    size += 1;
  }

  addValue("BigIntHeap", expression);
};

const buildBigIntOrderedSetBase = (
  size: number,
  comparator: string,
  items: readonly string[]
): string => {
  if (size === 0) {
    return `OrderedSet.empty(${comparator})`;
  }

  if (comparator === "compareBigInts" && random(2) === 0) {
    return `OrderedSet.of(${items.join(", ")})`;
  }

  if (random(3) === 0) {
    let expression = `OrderedSet.empty(${comparator})`;

    for (let step = 0; step < size; step += 1) {
      expression += `.add(${blurBigInt()})`;
    }

    return expression;
  }

  return `OrderedSet.from([${items.join(", ")}], ${comparator})`;
};

const makeBigIntOrderedSet = (): void => {
  let size = random(4);
  const comparator = choose(bigintComparators);
  const items = list(size, blurBigInt);
  let expression = buildBigIntOrderedSetBase(size, comparator, items);

  const steps = random(3);

  for (let step = 0; step < steps; step += 1) {
    if (size < 3 && random(2) === 0) {
      expression += `.add(${blurBigInt()})`;
      size += 1;
    } else {
      expression += `.delete(${blurBigInt()})`;

      if (size > 0) {
        size -= 1;
      }
    }
  }

  addValue("BigIntOrderedSet", expression);
};

const makeTrie = (): void => {
  const words = list(random(4), blurWord);
  addValue("Trie", `Trie.of(${words.join(", ")})`);
};

const makeGraph = (): void => {
  const vertices = chooseDistinct(graphPool, random(4));

  const entries = vertices.map((vertex) => {
    const targets = list(vertices.length === 0 ? 0 : random(3), () => {
      if (random(4) === 0 && vertices.length > 1) {
        const first = choose(vertices);
        const second = choose(vertices);

        return `pick(${quote(first)}, ${quote(second)})`;
      }

      return quote(choose(vertices));
    });

    return `${quote(vertex)}: [${targets.join(", ")}]`;
  });

  addValue("Graph", `Graph.from({ ${entries.join(", ")} })`, vertices);
};

const makeTypedMap = (): void => {
  let keys = chooseDistinct(mapPool, random(4));
  const entries = keys.map((key) => `${quote(key)}: ${blurMixed()}`);
  let expression = keys.length === 0 ? "TypedMap.of({})" : `TypedMap.of({ ${entries.join(", ")} })`;

  const steps = random(3);

  for (let step = 0; step < steps && keys.length > 0; step += 1) {
    const operation = random(3);

    if (operation === 0 && keys.length > 1) {
      const first = choose(keys);
      const second = choose(keys);
      expression += `.set(pick(${quote(first)}, ${quote(second)}), ${blurMixed()})`;
    } else if (operation === 1) {
      expression += `.set(${quote(choose(keys))}, ${blurMixed()})`;
    } else if (keys.length > 1 && random(2) === 0) {
      const [first, second] = chooseDistinct(keys, 2);

      if (first !== undefined && second !== undefined) {
        expression += `.delete(pick(${quote(first)}, ${quote(second)}))`;
      }
    } else {
      const key = choose(keys);
      expression += `.delete(${quote(key)})`;
      keys = keys.filter((candidate) => candidate !== key);
    }
  }

  addValue("TypedMap", expression, [], keys);
};

const makeMatrix = (): void => {
  const rows = random(4);
  const cols = rows === 0 ? 0 : random(4);
  const data = list(rows, () => `[${list(cols, blurNumber).join(", ")}]`);
  let expression = `Matrix.of([${data.join(", ")}])`;

  if (rows > 0 && cols > 0 && random(4) === 0) {
    expression += ".transpose()";
  }

  addValue("Matrix", expression);
};

for (let index = 0; index < programCount; index += 1) {
  makeSequence("Stack");
  makeSequence("Queue");
  makeDictionary();
  makeList();
  makeHeap();
  makeOrderedSet();
  makeBigIntHeap();
  makeBigIntOrderedSet();
  makeTrie();
  makeGraph();
  makeTypedMap();
  makeMatrix();
}

const allValues: readonly ValueInfo[] = classes.flatMap((className) => groups.get(className) ?? []);

const definitions = allValues
  .map((value) => `export const ${value.name} = ${value.expression};`)
  .join("\n");

const helperParts: string[] = [];

if (definitions.includes("pick(")) {
  helperParts.push(
    "let turn = 0;",
    "const pick = <const T extends readonly unknown[]>(...options: T): T[number] => options[(turn += 1) % options.length];"
  );
}

if (definitions.includes("widen(")) {
  helperParts.push(
    "function widen(value: number): number;",
    "function widen(value: string): string;",
    "function widen(value: bigint): bigint;",
    "function widen(value: number | string | bigint): number | string | bigint { return value; }"
  );
}

const names =
  "Dictionary, Graph, Heap, List, Matrix, OrderedSet, Queue, Stack, Trie, TypedMap, compareBigInts, compareNumbers, compareStrings, reverseOrder";

const programSource = `import { ${names} } from ${quote(distImport)};\n${helperParts.join("\n")}\n${definitions}\n`;

FileSystem.mkdirSync(directory, { recursive: true });

FileSystem.writeFileSync(`${directory}/program.ts`, programSource);

const tsconfigBase = {
  extends: "../../../tsconfig.dist.json",
  compilerOptions: { isolatedDeclarations: false, declaration: false, noEmit: true },
};

const writeConfig = (name: string, include: readonly string[]): string => {
  const path = `${directory}/${name}`;
  FileSystem.writeFileSync(path, JSON.stringify({ ...tsconfigBase, include }));

  return path;
};

const runTsrs = (config: string): readonly Diagnostic[] => {
  const result = spawnSync("node_modules/.bin/tsrs", ["-p", config, "--pretty", "false"], {
    encoding: "utf-8",
    maxBuffer: 64 * 1024 * 1024,
  });

  if (result.error !== undefined) {
    throw result.error;
  }

  const output = `${result.stdout}\n${result.stderr}`;
  const matcher = /^(?<file>.+?)\((?<line>\d+),(?<column>\d+)\): error TS\d+: (?<message>.+)$/u;
  const diagnostics: Diagnostic[] = [];

  for (const rawLine of output.split("\n")) {
    const line = rawLine.trimEnd();
    const match = matcher.exec(line);
    const matchGroups = match?.groups;

    if (matchGroups === undefined) {
      continue;
    }

    const file = matchGroups["file"] ?? "";
    const lineNumber = Number(matchGroups["line"]);
    const message = matchGroups["message"] ?? line;
    diagnostics.push({ file, line: lineNumber, message });
  }

  if (result.status !== 0 && diagnostics.length === 0) {
    throw new Error(`tsrs failed (${String(result.status)}):\n${output}`);
  }

  return diagnostics;
};

const pairs: PairInfo[] = [];

for (const className of classes) {
  const group = groups.get(className) ?? [];

  for (const a of group) {
    for (const b of group) {
      pairs.push({ className, a, b });
    }
  }
}

const probeLines: string[] = ['import type * as program from "./program.ts";'];

const trustTrueLine = probeLines.push(
  "export const trust_true: [1] extends [number] ? true : false = true;"
);

const trustFalseLine = probeLines.push(
  "export const trust_false: [number] extends [1] ? true : false = true;"
);

const probeLineInfo = new Map<number, PairInfo>();

for (const pair of pairs) {
  const typeName = `P_${pair.a.name}_${pair.b.name}`;
  probeLines.push(
    `export type ${typeName} = [typeof program.${pair.a.name}] extends [typeof program.${pair.b.name}] ? true : false;`,
    `export const p_${pair.a.name}_${pair.b.name}: ${typeName} = true;`
  );
  probeLineInfo.set(probeLines.length, pair);
}

FileSystem.writeFileSync(`${directory}/probe.ts`, `${probeLines.join("\n")}\n`);

const probeDiagnostics = runTsrs(writeConfig("tsconfig.p1.json", ["probe.ts"]));
const probeErrors = new Map<number, string>();

for (const diagnostic of probeDiagnostics) {
  if (Path.basename(diagnostic.file) !== "probe.ts") {
    throw new Error(
      `unexpected diagnostic in ${diagnostic.file}:${String(diagnostic.line)} ${diagnostic.message}`
    );
  }

  probeErrors.set(diagnostic.line, diagnostic.message);
}

if (probeErrors.has(trustTrueLine)) {
  throw new Error(`known true case failed: ${probeErrors.get(trustTrueLine) ?? ""}`);
}

if (!probeErrors.has(trustFalseLine)) {
  throw new Error("known false case did not fail; cannot trust assignment diagnostics");
}

for (const [line, message] of probeErrors) {
  if (line === trustFalseLine || probeLineInfo.has(line)) {
    continue;
  }

  throw new Error(`unexpected probe diagnostic on line ${String(line)}: ${message}`);
}

// Pair lines are looked up by their actual probe line, not a synthetic key.
const acceptedPairs: PairInfo[] = [];
let acceptedCount = 0;
const probeLineByPair = new Map<string, number>();

for (const [line, pair] of probeLineInfo) {
  probeLineByPair.set(`${pair.a.name}:${pair.b.name}`, line);
}

for (const pair of pairs) {
  const line = probeLineByPair.get(`${pair.a.name}:${pair.b.name}`);

  if (line === undefined) {
    throw new Error(`missing probe line for ${pair.a.name} -> ${pair.b.name}`);
  }

  if (!probeErrors.has(line)) {
    acceptedPairs.push(pair);
    acceptedCount += 1;
  }
}

const quotes = (values: readonly string[]): readonly string[] => values.map(quote);

const queriesFor = (pair: PairInfo, wName: string): readonly string[] => {
  const { b } = pair;

  switch (pair.className) {
    case "Stack": {
      return [
        `${wName}.at(0)`,
        `${wName}.at(-1)`,
        `${wName}.size`,
        `${wName}.tryPeek()`,
        `${wName}.tryPop()?.[0]`,
        `${wName}.toArray()`,
      ];
    }

    case "Queue": {
      return [
        `${wName}.at(0)`,
        `${wName}.at(-1)`,
        `${wName}.size`,
        `${wName}.tryPeek()`,
        `${wName}.tryDequeue()?.[0]`,
        `${wName}.toArray()`,
      ];
    }

    case "Dictionary": {
      return [
        `${wName}.get("a")`,
        `${wName}.has("a")`,
        `${wName}.size`,
        `[...${wName}]`,
        `[...${wName}.keys()]`,
      ];
    }

    case "List": {
      return [
        `${wName}.at(0)`,
        `${wName}.at(-1)`,
        `${wName}.size`,
        `${wName}.tryPop()?.[0]`,
        `${wName}.toArray()`,
        `${wName}.isNonEmpty()`,
        `${wName}.slice(0, 1).toArray()`,
      ];
    }

    case "Heap": {
      return [`${wName}.size`, `${wName}.tryPeek()`, `${wName}.tryPop()?.[0]`];
    }

    case "OrderedSet": {
      return [
        `${wName}.at(0)`,
        `${wName}.at(-1)`,
        `${wName}.size`,
        `${wName}.toArray()`,
        ...quotedWords.map((word) => `${wName}.has(${word})`),
      ];
    }

    case "BigIntHeap": {
      return [`${wName}.size`, `${wName}.tryPeek()`, `${wName}.tryPop()?.[0]`];
    }

    case "BigIntOrderedSet": {
      return [
        `${wName}.at(0)`,
        `${wName}.at(-1)`,
        `${wName}.size`,
        `${wName}.toArray()`,
        ...bigintPool.map((value) => `${wName}.has(${value})`),
      ];
    }

    case "Trie": {
      return [
        ...quotedWords.map((word) => `${wName}.has(${word})`),
        ...quotedWords.map((word) => `${wName}.prefix(${word})`),
      ];
    }

    case "Graph": {
      const vertices = quotes(b.vertices);
      const queries: string[] = [];

      for (const from of vertices) {
        for (const to of vertices) {
          queries.push(`${wName}.canReach(${from}, ${to})`, `${wName}.hasEdge(${from}, ${to})`);
        }
      }

      return queries;
    }

    case "TypedMap": {
      const queries: string[] = [];

      for (const key of quotes(b.keys)) {
        queries.push(`${wName}.get(${key})`, `${wName}.has(${key})`);
      }

      return queries;
    }

    case "Matrix": {
      return [
        `${wName}.rows`,
        `${wName}.cols`,
        `${wName}.tryGet(0, 0)`,
        `${wName}.tryGet(1, 1)`,
        `${wName}.tryGet(-1, 0)`,
      ];
    }

    default: {
      throw new Error(`unknown class ${String(pair.className)}`);
    }
  }
};

const observedLines: string[] = ['import * as program from "./program.ts";'];
const observedLineInfo = new Map<number, ObservedLine>();
const observations: Observation[] = [];
const observationByName = new Map<string, Observation>();
let observationIndex = 0;

for (const pair of acceptedPairs) {
  const wName = `w_${pair.a.name}_${pair.b.name}`;
  observedLines.push(
    `export const ${wName}: typeof program.${pair.b.name} = program.${pair.a.name};`
  );
  observedLineInfo.set(observedLines.length, {
    pair,
    kind: "assignment",
    expression: `program.${pair.a.name}`,
    observationName: "",
  });

  for (const expression of queriesFor(pair, wName)) {
    const name = `v${observationIndex}`;
    observationIndex += 1;
    observedLines.push(`export const ${name} = ${expression};`);
    const observation: Observation = { name, pair, expression };
    observations.push(observation);
    observationByName.set(name, observation);
    observedLineInfo.set(observedLines.length, {
      pair,
      kind: "query",
      expression,
      observationName: name,
    });
  }
}

FileSystem.writeFileSync(`${directory}/observed.ts`, `${observedLines.join("\n")}\n`);

const widenTargets: Record<ClassName, string> = {
  Stack: "Stack<readonly (number | string)[]>",
  Queue: "Queue<readonly (number | string)[]>",
  Dictionary: "Dictionary<string, number | string>",
  List: "List<readonly (number | string)[]>",
  Heap: "Heap<number>",
  OrderedSet: "OrderedSet<string>",
  BigIntHeap: "Heap<bigint>",
  BigIntOrderedSet: "OrderedSet<bigint>",
  Trie: "Trie<string>",
  Graph: "Graph<Readonly<Record<string, readonly string[]>>>",
  TypedMap: "TypedMap<Readonly<Record<string, unknown>>>",
  Matrix: "Matrix",
};

const widenLines: string[] = [
  `import type { Dictionary, Graph, Heap, List, Matrix, OrderedSet, Queue, Stack, Trie, TypedMap } from ${quote(distImport)};`,
  'import * as program from "./program.ts";',
];

const widenLineInfo = new Map<number, WidenLine>();

for (const value of allValues) {
  const target = widenTargets[value.className];
  widenLines.push(`export const widen_${value.name}: ${target} = program.${value.name};`);
  widenLineInfo.set(widenLines.length, { value, target });
}

FileSystem.writeFileSync(`${directory}/widen.ts`, `${widenLines.join("\n")}\n`);

const reportSource = `
import { writeFileSync } from "node:fs";
const literal = (value) =>
  Array.isArray(value) ? "[" + value.map(literal).join(", ") + "]" : typeof value === "bigint" ? String(value) + "n" : value === undefined ? "undefined" : JSON.stringify(value === 0 ? 0 : value);
const values = await import("./observed.ts");
const lines = Object.entries(values).filter(([name]) => name.startsWith("v")).map(([name, value]) => "export const " + name + ": typeof observed." + name + " = " + literal(value) + ";");
writeFileSync(new URL("checks.ts", import.meta.url), ['import type * as observed from "./observed.ts";', ...lines, ""].join("\\n"));
`;

FileSystem.writeFileSync(`${directory}/report.mjs`, reportSource);

const reportRun = spawnSync(process.execPath, [`${directory}/report.mjs`], {
  encoding: "utf-8",
  maxBuffer: 64 * 1024 * 1024,
});

if (reportRun.error !== undefined) {
  throw reportRun.error;
}

if (reportRun.status !== 0) {
  throw new Error(`runtime report failed:\n${reportRun.stdout}\n${reportRun.stderr}`);
}

const checkLines = FileSystem.readFileSync(`${directory}/checks.ts`, "utf-8").split("\n");
const checkLineInfo = new Map<number, Observation>();

for (let index = 0; index < checkLines.length; index += 1) {
  const line = checkLines[index] ?? "";
  const match = /^export const (?<name>v\d+): /u.exec(line);
  const name = match?.groups?.["name"];

  if (name === undefined) {
    continue;
  }

  const observation = observationByName.get(name);

  if (observation !== undefined) {
    checkLineInfo.set(index + 1, observation);
  }
}

const finalConfig = writeConfig("tsconfig.p2.json", ["observed.ts", "widen.ts", "checks.ts"]);
const finalDiagnostics = runTsrs(finalConfig);
const holes: Hole[] = [];
const rejectedWidenings: RejectedWidening[] = [];
const unexpected: string[] = [];

for (const diagnostic of finalDiagnostics) {
  const base = Path.basename(diagnostic.file);

  if (base === "observed.ts") {
    const info = observedLineInfo.get(diagnostic.line);

    if (info === undefined) {
      unexpected.push(`observed.ts:${String(diagnostic.line)} ${diagnostic.message}`);
    } else {
      holes.push({
        pair: info.pair,
        kind: info.kind,
        expression: info.expression,
        message: diagnostic.message,
      });
    }
  } else if (base === "checks.ts") {
    const observation = checkLineInfo.get(diagnostic.line);

    if (observation === undefined) {
      unexpected.push(`checks.ts:${String(diagnostic.line)} ${diagnostic.message}`);
    } else {
      holes.push({
        pair: observation.pair,
        kind: "runtime",
        expression: observation.expression,
        message: diagnostic.message,
      });
    }
  } else if (base === "widen.ts") {
    const info = widenLineInfo.get(diagnostic.line);

    if (info === undefined) {
      unexpected.push(`widen.ts:${String(diagnostic.line)} ${diagnostic.message}`);
    } else {
      rejectedWidenings.push({
        value: info.value,
        target: info.target,
        message: diagnostic.message,
      });
    }
  } else if (base === "program.ts") {
    unexpected.push(`program.ts:${String(diagnostic.line)} ${diagnostic.message}`);
  } else {
    unexpected.push(`${diagnostic.file}:${String(diagnostic.line)} ${diagnostic.message}`);
  }
}

const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

say(
  `seed ${String(seed)}: pairs=${String(pairs.length)} accepted=${String(acceptedCount)} holes=${String(holes.length)} widenRejected=${String(rejectedWidenings.length)}`
);

const seenHoles = new Set<string>();
let shownHoles = 0;

for (const hole of holes) {
  const key = `${hole.pair.a.name}->${hole.pair.b.name}:${hole.kind}:${hole.expression}:${hole.message}`;

  if (seenHoles.has(key)) {
    continue;
  }

  seenHoles.add(key);

  if (shownHoles < 12) {
    say(
      `  hole [${hole.kind}] ${hole.pair.className}: ${hole.pair.a.expression}  ->  ${hole.pair.b.expression}  ::  ${hole.expression}  ::  ${hole.message}`
    );
  }

  shownHoles += 1;
}

if (shownHoles > 12) {
  say(`  ... ${String(shownHoles - 12)} more unique holes`);
}

const seenWidenings = new Set<string>();

for (const rejected of rejectedWidenings) {
  const key = `${rejected.value.name}:${rejected.message}`;

  if (seenWidenings.has(key)) {
    continue;
  }

  seenWidenings.add(key);
  say(
    `  rejected widening ${rejected.value.className}: ${rejected.value.expression} -> ${rejected.target}: ${rejected.message}`
  );
}

for (const message of unexpected) {
  say(`  unexpected diagnostic: ${message}`);
}

if (holes.length > 0 || rejectedWidenings.length > 0 || unexpected.length > 0) {
  process.exitCode = 1;
}
