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

import type { Diagnostic } from "tsrs/sync";

import { configDiagnostics, formatCompilerDiagnostic } from "./compiler";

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

const relativeDist = Path.relative(directory, distArgument).replaceAll("\\", "/");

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

const numberPool = ["-1", "0", "1", "2", "1.2e30", "1.2e-8"];

const bigintPool = [
  "-9007199254740993n",
  "-2n",
  "-1n",
  "0n",
  "1n",
  "2n",
  "9007199254740992n",
  "9007199254740993n",
  "brandBigInt(-1n)",
  "brandBigInt(2n)",
];

const wordPool = ["a", "ab", "b", "ba"];
const quotedWords = wordPool.map((word) => quote(word));
const graphPool = ["a", "b", "c", "1"];
const mapPool = ["a", "b", "c", "42"];

const propertyName = (key: string): string => (/^\d+$/u.test(key) ? key : quote(key));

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

    return `${propertyName(vertex)}: [${targets.join(", ")}]`;
  });

  addValue("Graph", `Graph.from({ ${entries.join(", ")} })`, vertices);
};

const makeTypedMap = (): void => {
  const keys = [...chooseDistinct(mapPool, random(4))];
  const entries = keys.map((key) => `${propertyName(key)}: ${blurMixed()}`);
  let expression = keys.length === 0 ? "TypedMap.of({})" : `TypedMap.of({ ${entries.join(", ")} })`;

  const steps = random(3);

  for (let step = 0; step < steps; step += 1) {
    const writable = keys.filter((key) => key !== "42");

    if (writable.length === 0) {
      break;
    }

    const operation = random(3);

    if (operation === 0 && writable.length > 1) {
      const first = choose(writable);
      const second = choose(writable);
      expression += `.set(pick(${quote(first)}, ${quote(second)}), ${blurMixed()})`;
    } else if (operation === 1) {
      expression += `.set(${quote(choose(writable))}, ${blurMixed()})`;
    } else if (writable.length > 1 && random(2) === 0) {
      const [first, second] = chooseDistinct(writable, 2);

      if (first !== undefined && second !== undefined) {
        expression += `.delete(pick(${quote(first)}, ${quote(second)}))`;
      }
    } else {
      const key = choose(writable);
      expression += `.delete(${quote(key)})`;
      const index = keys.indexOf(key);

      if (index !== -1) {
        keys.splice(index, 1);
      }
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

const brandBigIntHelper = [
  'type BrandedBigInt = bigint & { readonly brand?: "id" };',
  "function brandBigInt(value: bigint): BrandedBigInt;",
  "function brandBigInt(value: bigint): bigint { return value; }",
];

if (definitions.includes("brandBigInt(")) {
  helperParts.push(...brandBigIntHelper);
}

const importLine = (names: readonly string[], typeOnly = false): string =>
  names
    .map((name) => {
      const entry = /^[a-z]/u.test(name)
        ? "comparator"
        : name.replaceAll(
            /[A-Z]/gu,
            (letter, offset: number) => `${offset === 0 ? "" : "-"}${letter.toLowerCase()}`
          );

      return `import ${typeOnly ? "type " : ""}{ ${name} } from ${quote(`${distImport}/${entry}.js`)};`;
    })
    .join(" ");

const programSource = `${importLine(["Dictionary", "Graph", "Heap", "List", "Matrix", "OrderedSet", "Queue", "Stack", "Trie", "TypedMap", "compareBigInts", "compareNumbers", "compareStrings", "reverseOrder"])}\n${helperParts.join("\n")}\n${definitions}\n`;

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

const expectedAssignmentCode = 2322;

const viewRejectionCodes = new Set([
  2322, 2344, 2375, 2379, 2345, 2339, 2559, 2684, 2739, 2740, 2741, 2769,
]);

const runTsrs = (config: string): readonly Diagnostic[] => configDiagnostics(config);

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
const probeErrors = new Map<number, Diagnostic[]>();
const probeUnexpected: string[] = [];

for (const diagnostic of probeDiagnostics) {
  if (Path.basename(diagnostic.fileName ?? "") !== "probe.ts") {
    probeUnexpected.push(formatCompilerDiagnostic(diagnostic));
    continue;
  }

  const line = (diagnostic.startPosition?.line ?? 0) + 1;
  const existing = probeErrors.get(line) ?? [];

  existing.push(diagnostic);
  probeErrors.set(line, existing);
}

if (probeErrors.has(trustTrueLine)) {
  const [diagnostic] = probeErrors.get(trustTrueLine) ?? [];
  throw new Error(
    `known true case failed: ${diagnostic === undefined ? "missing diagnostic" : formatCompilerDiagnostic(diagnostic)}`
  );
}

if (!probeErrors.has(trustFalseLine)) {
  throw new Error("known false case did not fail; cannot trust assignment diagnostics");
}

for (const [line, diagnostics] of probeErrors) {
  if (line !== trustFalseLine && !probeLineInfo.has(line)) {
    const details = diagnostics
      .map((diagnostic) => formatCompilerDiagnostic(diagnostic))
      .join("\n");

    throw new Error(`unexpected probe diagnostic: ${details}`);
  }

  if (diagnostics.length !== 1) {
    throw new Error(
      `expected one rejection on probe line ${String(line)}, got ${String(diagnostics.length)}`
    );
  }

  const [diagnostic] = diagnostics;

  if (diagnostic === undefined || diagnostic.code !== expectedAssignmentCode) {
    throw new Error(
      `expected TS${String(expectedAssignmentCode)} on probe line ${String(line)}, got ${diagnostic === undefined ? "none" : formatCompilerDiagnostic(diagnostic)}`
    );
  }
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

const quotes = (values: readonly string[]): readonly string[] =>
  values.map((value) => quote(value));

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

      queries.push(`${wName}.vertices()`);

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
const observedInfos: ObservedLine[] = [];
const observations: Observation[] = [];
const observationByName = new Map<string, Observation>();
let observationIndex = 0;

for (const pair of acceptedPairs) {
  const wName = `w_${pair.a.name}_${pair.b.name}`;
  observedLines.push(
    `export const ${wName}: typeof program.${pair.b.name} = program.${pair.a.name};`
  );
  observedInfos.push({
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
    observedInfos.push({
      pair,
      kind: "query",
      expression,
      observationName: name,
    });
  }
}

const branded = observedLines.join("\n").includes("brandBigInt(");

if (branded) {
  observedLines.splice(1, 0, ...brandBigIntHelper);
}

const observedLineInfo = new Map<number, ObservedLine>();

for (const [index, info] of observedInfos.entries()) {
  observedLineInfo.set(index + 2 + (branded ? brandBigIntHelper.length : 0), info);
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
  importLine(
    [
      "Dictionary",
      "Graph",
      "Heap",
      "List",
      "Matrix",
      "OrderedSet",
      "Queue",
      "Stack",
      "Trie",
      "TypedMap",
    ],
    true
  ),
  'import * as program from "./program.ts";',
];

const widenLineInfo = new Map<number, WidenLine>();

for (const value of allValues) {
  const target = widenTargets[value.className];
  widenLines.push(`export const widen_${value.name}: ${target} = program.${value.name};`);
  widenLineInfo.set(widenLines.length, { value, target });
}

FileSystem.writeFileSync(`${directory}/widen.ts`, `${widenLines.join("\n")}\n`);

interface MutableViewCase {
  readonly className: string;
  readonly expression: string;
  readonly omitted: string;
  readonly wideType: string;
  readonly writer: string;
}

const mutableViews: readonly MutableViewCase[] = [
  {
    className: "MutableStack",
    expression: 'MutableStack.of("red")',
    omitted: "peek",
    wideType: "MutableStack<string>",
    writer: "push",
  },
  {
    className: "MutableQueue",
    expression: "MutableQueue.of(1)",
    omitted: "peek",
    wideType: "MutableQueue<number>",
    writer: "enqueue",
  },
  {
    className: "MutableDeque",
    expression: "MutableDeque.of(1)",
    omitted: "at",
    wideType: "MutableDeque<number>",
    writer: "pushFront",
  },
  {
    className: "MutableSequence",
    expression: "MutableSequence.of(1)",
    omitted: "at",
    wideType: "MutableSequence<number>",
    writer: "push",
  },
  {
    className: "MutableHeap",
    expression: "MutableHeap.of(compareNumbers, 1)",
    omitted: "peek",
    wideType: "MutableHeap<number>",
    writer: "push",
  },
  {
    className: "MutableOrderedMap",
    expression: 'new MutableOrderedMap<1, "a">(compareNumbers)',
    omitted: "get",
    wideType: "MutableOrderedMap<number, string>",
    writer: "set",
  },
  {
    className: "MutableOrderedSet",
    expression: "new MutableOrderedSet<1>(compareNumbers)",
    omitted: "at",
    wideType: "MutableOrderedSet<number>",
    writer: "add",
  },
  {
    className: "MutableIntervalMap",
    expression: 'new MutableIntervalMap<1 | 2, "a">(compareNumbers)',
    omitted: "get",
    wideType: "MutableIntervalMap<number, string>",
    writer: "set",
  },
  {
    className: "MutableMultiMap",
    expression: 'new MutableMultiMap<1, "a">(compareNumbers)',
    omitted: "getAll",
    wideType: "MutableMultiMap<number, string>",
    writer: "add",
  },
  {
    className: "MutableMultiSet",
    expression: "new MutableMultiSet<1>(compareNumbers)",
    omitted: "at",
    wideType: "MutableMultiSet<number>",
    writer: "add",
  },
  {
    className: "DisjointSet",
    expression: 'DisjointSet.of("a")',
    omitted: "find",
    wideType: "DisjointSet<string>",
    writer: "add",
  },
  {
    className: "IndexedHeap",
    expression: 'IndexedHeap.of(compareNumbers, ["a", 1])',
    omitted: "get",
    wideType: "IndexedHeap<string, number>",
    writer: "set",
  },
  {
    className: "LruCache",
    expression: 'LruCache.of(2, ["a", 1])',
    omitted: "get",
    wideType: "LruCache<string, number>",
    writer: "set",
  },
  {
    className: "LfuCache",
    expression: 'LfuCache.of(2, ["a", 1])',
    omitted: "peek",
    wideType: "LfuCache<string, number>",
    writer: "set",
  },
  {
    className: "SegmentTree",
    expression:
      "SegmentTree.from<typeof mutableNarrow, 1 | 2>(mutableNarrow, (left: 1 | 2, right: 1 | 2) => (left === 2 && right === 2 ? 2 : 1), 1)",
    omitted: "get",
    wideType: "SegmentTree<number, 2>",
    writer: "set",
  },
  {
    className: "LazySegmentTree",
    expression:
      "LazySegmentTree.from<typeof mutableNarrow, 1 | 2, 1 | 2>(mutableNarrow, { combine: (left: 1 | 2, right: 1 | 2) => (left === 2 && right === 2 ? 2 : 1), identity: 1, apply: (update: 1 | 2, value: 1 | 2) => (update === 2 ? 2 : value), compose: (newer: 1 | 2, older: 1 | 2) => (newer === 2 ? 2 : older) })",
    omitted: "get",
    wideType: "LazySegmentTree<number, number, 2>",
    writer: "set",
  },
];

interface BorrowedMethodCase {
  readonly name: string;
  readonly narrowArgs: readonly string[];
  readonly wideArgs: readonly string[];
}

interface BorrowedPairCase {
  readonly prefix: string;
  readonly narrow: string;
  readonly wide: string;
  readonly methods: readonly BorrowedMethodCase[];
}

const borrowedPairs: readonly BorrowedPairCase[] = [
  {
    prefix: "Stack",
    narrow: 'MutableStack.of("red")',
    wide: 'MutableStack.from<string>(["red"])',
    methods: [{ name: "push", narrowArgs: ['"red"'], wideArgs: ['"red"'] }],
  },
  {
    prefix: "Queue",
    narrow: 'MutableQueue.of("red")',
    wide: 'MutableQueue.from<string>(["red"])',
    methods: [{ name: "enqueue", narrowArgs: ['"red"'], wideArgs: ['"red"'] }],
  },
  {
    prefix: "Deque",
    narrow: 'MutableDeque.of("red")',
    wide: 'MutableDeque.from<string>(["red"])',
    methods: [
      { name: "pushFront", narrowArgs: ['"red"'], wideArgs: ['"red"'] },
      { name: "pushBack", narrowArgs: ['"red"'], wideArgs: ['"red"'] },
    ],
  },
  {
    prefix: "Sequence",
    narrow: 'MutableSequence.of("red")',
    wide: 'MutableSequence.from<string>(["red"])',
    methods: [
      { name: "set", narrowArgs: ["0", '"red"'], wideArgs: ["0", '"red"'] },
      { name: "push", narrowArgs: ['"red"'], wideArgs: ['"red"'] },
      { name: "insert", narrowArgs: ["0", '"red"'], wideArgs: ["0", '"red"'] },
      {
        name: "append",
        narrowArgs: ["borrowedNarrowSequence"],
        wideArgs: ["borrowedWideSequence"],
      },
    ],
  },
  {
    prefix: "Heap",
    narrow: "MutableHeap.of(compareNumbers, 1)",
    wide: "MutableHeap.from([1], compareNumbers)",
    methods: [{ name: "push", narrowArgs: ["1"], wideArgs: ["1"] }],
  },
  {
    prefix: "OrderedMap",
    narrow: 'new MutableOrderedMap<1, "a">(compareNumbers)',
    wide: "new MutableOrderedMap<number, string>(compareNumbers)",
    methods: [{ name: "set", narrowArgs: ["1", '"a"'], wideArgs: ["1", '"a"'] }],
  },
  {
    prefix: "OrderedSet",
    narrow: "new MutableOrderedSet<1>(compareNumbers)",
    wide: "new MutableOrderedSet<number>(compareNumbers)",
    methods: [{ name: "add", narrowArgs: ["1"], wideArgs: ["1"] }],
  },
  {
    prefix: "IntervalMap",
    narrow: 'new MutableIntervalMap<1 | 2, "a">(compareNumbers)',
    wide: "new MutableIntervalMap<number, string>(compareNumbers)",
    methods: [{ name: "set", narrowArgs: ["1", "2", '"a"'], wideArgs: ["1", "2", '"a"'] }],
  },
  {
    prefix: "MultiMap",
    narrow: 'new MutableMultiMap<1, "a">(compareNumbers)',
    wide: "new MutableMultiMap<number, string>(compareNumbers)",
    methods: [{ name: "add", narrowArgs: ["1", '"a"'], wideArgs: ["1", '"a"'] }],
  },
  {
    prefix: "MultiSet",
    narrow: "new MutableMultiSet<1>(compareNumbers)",
    wide: "new MutableMultiSet<number>(compareNumbers)",
    methods: [{ name: "add", narrowArgs: ["1"], wideArgs: ["1"] }],
  },
  {
    prefix: "DisjointSet",
    narrow: 'DisjointSet.of("a")',
    wide: 'DisjointSet.from<string>(["a"])',
    methods: [
      { name: "add", narrowArgs: ['"a"'], wideArgs: ['"a"'] },
      { name: "union", narrowArgs: ['"a"', '"a"'], wideArgs: ['"a"', '"a"'] },
    ],
  },
  {
    prefix: "IndexedHeap",
    narrow: 'IndexedHeap.from<"a", 1>([["a", 1]], compareNumbers)',
    wide: 'IndexedHeap.from<string, number>([["a", 1]], compareNumbers)',
    methods: [
      { name: "set", narrowArgs: ['"a"', "1"], wideArgs: ['"a"', "1"] },
      { name: "improve", narrowArgs: ['"a"', "1"], wideArgs: ['"a"', "1"] },
    ],
  },
  {
    prefix: "Lru",
    narrow: 'LruCache.from<"a", 1>([["a", 1]], 2)',
    wide: 'LruCache.from<string, number>([["a", 1]], 2)',
    methods: [{ name: "set", narrowArgs: ['"a"', "1"], wideArgs: ['"a"', "1"] }],
  },
  {
    prefix: "Lfu",
    narrow: 'LfuCache.from<"a", 1>([["a", 1]], 2)',
    wide: 'LfuCache.from<string, number>([["a", 1]], 2)',
    methods: [{ name: "set", narrowArgs: ['"a"', "1"], wideArgs: ['"a"', "1"] }],
  },
  {
    prefix: "Segment",
    narrow:
      "SegmentTree.from<typeof mutableNarrow, 1 | 2>(mutableNarrow, (left: 1 | 2, right: 1 | 2) => (left === 2 && right === 2 ? 2 : 1), 1)",
    wide: "SegmentTree.from<typeof mutableNarrow, number>(mutableNarrow, (left, right) => left + right, 0)",
    methods: [{ name: "set", narrowArgs: ["0", "1"], wideArgs: ["0", "1"] }],
  },
  {
    prefix: "Lazy",
    narrow:
      "LazySegmentTree.from<typeof mutableNarrow, 1 | 2, 1 | 2>(mutableNarrow, { combine: (left: 1 | 2, right: 1 | 2) => (left === 2 && right === 2 ? 2 : 1), identity: 1, apply: (update: 1 | 2, value: 1 | 2) => (update === 2 ? 2 : value), compose: (newer: 1 | 2, older: 1 | 2) => (newer === 2 ? 2 : older) })",
    wide: "LazySegmentTree.from<typeof mutableNarrow, number, number>(mutableNarrow, { combine: (left, right) => left + right, identity: 0, apply: (update, value) => value + update, compose: (newer, older) => newer + older })",
    methods: [
      { name: "set", narrowArgs: ["0", "1"], wideArgs: ["0", "1"] },
      { name: "update", narrowArgs: ["0", "1", "1"], wideArgs: ["0", "1", "1"] },
    ],
  },
];

type PersistentViewKind = "readonly" | "pickOne" | "pickTwo" | "omit" | "intersection";

interface PersistentViewCall {
  readonly kind: PersistentViewKind;
  readonly call: string;
}

interface PersistentViewCase {
  readonly name: string;
  readonly expression: string;
  readonly pickOne: string;
  readonly pickTwo: string;
  readonly omit: string;
  readonly accepted: readonly PersistentViewCall[];
  readonly rejected: readonly PersistentViewCall[];
}

const persistentViews: readonly PersistentViewCase[] = [
  {
    name: "Heap",
    expression: "Heap.of(2)",
    pickOne: "push",
    pickTwo: "peek",
    omit: "tryPeek",
    accepted: [
      { kind: "readonly", call: ".push(3)" },
      { kind: "readonly", call: ".peek()" },
      { kind: "readonly", call: ".pop()" },
      { kind: "readonly", call: ".tryPeek()" },
      { kind: "readonly", call: ".size" },
      { kind: "omit", call: ".peek()" },
      { kind: "omit", call: ".push(3)" },
      { kind: "intersection", call: ".peek()" },
      { kind: "intersection", call: ".push(3)" },
    ],
    rejected: [
      { kind: "pickOne", call: ".push(3)" },
      { kind: "pickTwo", call: ".peek()" },
      { kind: "pickTwo", call: ".push(3)" },
    ],
  },
  {
    name: "HeapBigInt",
    expression: "Heap.of(1n)",
    pickOne: "push",
    pickTwo: "peek",
    omit: "tryPeek",
    accepted: [
      { kind: "readonly", call: ".push(2n)" },
      { kind: "readonly", call: ".peek()" },
      { kind: "readonly", call: ".pop()" },
      { kind: "omit", call: ".peek()" },
      { kind: "intersection", call: ".push(2n)" },
    ],
    rejected: [
      { kind: "pickOne", call: ".push(2n)" },
      { kind: "pickTwo", call: ".peek()" },
    ],
  },
  {
    name: "OrderedSet",
    expression: "OrderedSet.of(1)",
    pickOne: "first",
    pickTwo: "add",
    omit: "size",
    accepted: [
      { kind: "readonly", call: ".first()" },
      { kind: "readonly", call: ".last()" },
      { kind: "readonly", call: ".at(0)" },
      { kind: "readonly", call: ".has(1)" },
      { kind: "readonly", call: ".floor(1)" },
      { kind: "readonly", call: ".lowerBound(1)" },
      { kind: "readonly", call: ".upperBound(1)" },
      { kind: "readonly", call: ".lower(1)" },
      { kind: "readonly", call: ".add(2)" },
      { kind: "readonly", call: ".delete(1)" },
      { kind: "readonly", call: ".toArray()" },
      { kind: "readonly", call: ".union(OrderedSet.of(2))" },
      { kind: "omit", call: ".first()" },
      { kind: "intersection", call: ".first()" },
      { kind: "intersection", call: ".add(2)" },
    ],
    rejected: [
      { kind: "pickOne", call: ".first()" },
      { kind: "pickTwo", call: ".first()" },
      { kind: "pickTwo", call: ".add(2)" },
    ],
  },
  {
    name: "OrderedSetBigInt",
    expression: "OrderedSet.of(1n)",
    pickOne: "first",
    pickTwo: "add",
    omit: "size",
    accepted: [
      { kind: "readonly", call: ".first()" },
      { kind: "readonly", call: ".has(1n)" },
      { kind: "readonly", call: ".add(2n)" },
      { kind: "readonly", call: ".union(OrderedSet.of(2n))" },
      { kind: "omit", call: ".first()" },
      { kind: "intersection", call: ".first()" },
    ],
    rejected: [
      { kind: "pickOne", call: ".first()" },
      { kind: "pickTwo", call: ".first()" },
    ],
  },
  {
    name: "DisjointSet",
    expression: "DisjointSet.of(1)",
    pickOne: "find",
    pickTwo: "add",
    omit: "size",
    accepted: [
      { kind: "readonly", call: ".find(1)" },
      { kind: "readonly", call: ".add(1)" },
      { kind: "omit", call: ".find(1)" },
      { kind: "intersection", call: ".find(1)" },
    ],
    rejected: [
      { kind: "pickOne", call: ".find(1)" },
      { kind: "pickTwo", call: ".find(1)" },
    ],
  },
  {
    name: "Stack",
    expression: "Stack.of(1)",
    pickOne: "peek",
    pickTwo: "tryPeek",
    omit: "pop",
    accepted: [
      { kind: "readonly", call: ".size" },
      { kind: "omit", call: ".size" },
      { kind: "intersection", call: ".peek()" },
      { kind: "intersection", call: ".tryPeek()" },
      { kind: "intersection", call: ".at(0)" },
    ],
    rejected: [
      { kind: "readonly", call: ".peek()" },
      { kind: "readonly", call: ".tryPeek()" },
      { kind: "pickOne", call: ".peek()" },
      { kind: "pickTwo", call: ".peek()" },
      { kind: "omit", call: ".peek()" },
    ],
  },
  {
    name: "Queue",
    expression: "Queue.of(1)",
    pickOne: "peek",
    pickTwo: "tryPeek",
    omit: "dequeue",
    accepted: [
      { kind: "readonly", call: ".size" },
      { kind: "omit", call: ".size" },
      { kind: "intersection", call: ".peek()" },
      { kind: "intersection", call: ".tryPeek()" },
      { kind: "intersection", call: ".at(0)" },
    ],
    rejected: [
      { kind: "readonly", call: ".peek()" },
      { kind: "readonly", call: ".tryPeek()" },
      { kind: "pickOne", call: ".peek()" },
      { kind: "pickTwo", call: ".peek()" },
      { kind: "omit", call: ".peek()" },
    ],
  },
  {
    name: "List",
    expression: "List.of(1)",
    pickOne: "at",
    pickTwo: "tryPop",
    omit: "pop",
    accepted: [
      { kind: "readonly", call: ".size" },
      { kind: "omit", call: ".size" },
      { kind: "intersection", call: ".at(0)" },
      { kind: "intersection", call: ".tryPop()" },
    ],
    rejected: [
      { kind: "readonly", call: ".at(0)" },
      { kind: "readonly", call: ".tryPop()" },
      { kind: "pickOne", call: ".at(0)" },
      { kind: "pickTwo", call: ".at(0)" },
      { kind: "omit", call: ".at(0)" },
    ],
  },
  {
    name: "Matrix",
    expression: "Matrix.of([[1]])",
    pickOne: "get",
    pickTwo: "tryGet",
    omit: "multiply",
    accepted: [
      { kind: "readonly", call: ".rows" },
      { kind: "readonly", call: ".cols" },
      { kind: "omit", call: ".rows" },
      { kind: "intersection", call: ".get(0, 0)" },
      { kind: "intersection", call: ".tryGet(0, 0)" },
    ],
    rejected: [
      { kind: "readonly", call: ".get(0, 0)" },
      { kind: "pickOne", call: ".get(0, 0)" },
      { kind: "pickTwo", call: ".get(0, 0)" },
      { kind: "omit", call: ".get(0, 0)" },
    ],
  },
  {
    name: "Graph",
    expression: 'Graph.from({ a: ["b"], b: [] })',
    pickOne: "vertices",
    pickTwo: "canReach",
    omit: "neighbors",
    accepted: [
      { kind: "intersection", call: ".vertices()" },
      { kind: "intersection", call: '.canReach("a", "b")' },
      { kind: "intersection", call: '.neighbors("a")' },
    ],
    rejected: [
      { kind: "readonly", call: ".vertices()" },
      { kind: "readonly", call: '.canReach("a", "b")' },
      { kind: "pickOne", call: ".vertices()" },
      { kind: "pickTwo", call: ".vertices()" },
      { kind: "omit", call: '.canReach("a", "b")' },
    ],
  },
  {
    name: "Trie",
    expression: 'Trie.of("a")',
    pickOne: "has",
    pickTwo: "prefix",
    omit: "hasWord",
    accepted: [
      { kind: "intersection", call: '.has("a")' },
      { kind: "intersection", call: '.prefix("a")' },
    ],
    rejected: [
      { kind: "readonly", call: '.has("a")' },
      { kind: "pickOne", call: '.has("a")' },
      { kind: "pickTwo", call: '.has("a")' },
      { kind: "omit", call: '.has("a")' },
    ],
  },
  {
    name: "TypedMap",
    expression: "TypedMap.of({ a: 1 })",
    pickOne: "get",
    pickTwo: "has",
    omit: "delete",
    accepted: [
      { kind: "intersection", call: '.get("a")' },
      { kind: "intersection", call: '.has("a")' },
      { kind: "intersection", call: '.set("a", 2)' },
    ],
    rejected: [
      { kind: "readonly", call: '.get("a")' },
      { kind: "readonly", call: '.has("a")' },
      { kind: "pickOne", call: '.get("a")' },
      { kind: "pickTwo", call: '.get("a")' },
      { kind: "omit", call: '.get("a")' },
    ],
  },
  {
    name: "Bits",
    expression: "Bits.of(1)",
    pickOne: "has",
    pickTwo: "with",
    omit: "toArray",
    accepted: [
      { kind: "readonly", call: ".value" },
      { kind: "readonly", call: ".count" },
      { kind: "omit", call: ".value" },
      { kind: "intersection", call: ".has(1)" },
      { kind: "intersection", call: ".with(1)" },
    ],
    rejected: [
      { kind: "readonly", call: ".has(1)" },
      { kind: "readonly", call: ".toArray()" },
      { kind: "pickOne", call: ".has(1)" },
      { kind: "pickTwo", call: ".has(1)" },
      { kind: "omit", call: ".has(1)" },
    ],
  },
  {
    name: "WordMatcher",
    expression: 'WordMatcher.of("a")',
    pickOne: "has",
    pickTwo: "replace",
    omit: "first",
    accepted: [
      { kind: "intersection", call: '.has("a")' },
      { kind: "intersection", call: '.first("a")' },
    ],
    rejected: [
      { kind: "readonly", call: '.has("a")' },
      { kind: "pickOne", call: '.has("a")' },
      { kind: "pickTwo", call: '.has("a")' },
      { kind: "omit", call: '.has("a")' },
    ],
  },
  {
    name: "Dictionary",
    expression: 'Dictionary.from<string, number>([["a", 1]])',
    pickOne: "get",
    pickTwo: "has",
    omit: "delete",
    accepted: [
      { kind: "readonly", call: '.get("a")' },
      { kind: "readonly", call: ".size" },
      { kind: "pickOne", call: '.get("a")' },
      { kind: "pickTwo", call: '.get("a")' },
      { kind: "omit", call: '.get("a")' },
      { kind: "intersection", call: '.get("a")' },
    ],
    rejected: [],
  },
];

interface WidenedViewCase {
  readonly name: string;
  readonly expression: string;
  readonly exactType: string;
  readonly wideType: string;
  readonly writer: string;
  readonly query: string;
  readonly omit: string;
}

const widenedViews: readonly WidenedViewCase[] = [
  {
    name: "Heap",
    expression: "Heap.of(1, 2)",
    exactType: "Readonly<Heap<number>>",
    wideType: "Heap<number | string>",
    writer: "push",
    query: "peek",
    omit: "tryPeek",
  },
  {
    name: "OrderedSet",
    expression: "OrderedSet.of(1, 2)",
    exactType: "Readonly<OrderedSet<number>>",
    wideType: "OrderedSet<number | string>",
    writer: "add",
    query: "has",
    omit: "size",
  },
  {
    name: "DisjointSet",
    expression: "DisjointSet.of(1)",
    exactType: "Readonly<DisjointSet<1>>",
    wideType: "DisjointSet<number | string>",
    writer: "add",
    query: "find",
    omit: "size",
  },
];

const persistentImportName = (name: string): string => {
  if (name === "HeapBigInt") {
    return "Heap";
  }

  if (name === "OrderedSetBigInt") {
    return "OrderedSet";
  }

  return name;
};

const mutableNames = [
  ...new Set([
    ...mutableViews.map((item) => item.className),
    ...persistentViews.map((item) => persistentImportName(item.name)),
    "compareNumbers",
  ]),
];

const viewsLines: string[] = [
  importLine(mutableNames),
  'type ExpectValue<Value> = [Value] extends [never] ? "Expected a value, not never" : true;',
  "const mutableNarrow = [1, 2] as const;",
  "const withExtra = <T extends object>(value: T): T & { readonly extra: 1 } => Object.assign(value, { extra: 1 as const });",
];

const viewLineInfo = new Map<number, string>();
const viewControlInfo = new Map<number, string>();

for (const item of mutableViews) {
  const base = `base_${item.className}`;
  viewsLines.push(`const ${base} = ${item.expression};`);

  const views: readonly (readonly [string, string, string])[] = [
    ["pick", `Pick<${item.wideType}, ${quote(item.writer)}>`, item.expression],
    ["readonly", `Readonly<${item.wideType}>`, item.expression],
    ["omit", `Omit<${item.wideType}, ${quote(item.omitted)}>`, item.expression],
    ["intersection", `${item.wideType} & { readonly extra: 1 }`, `withExtra(${item.expression})`],
  ];

  for (const [kind, target, source] of views) {
    viewsLines.push(`export const view_${item.className}_${kind}: ${target} = ${source};`);
    viewLineInfo.set(viewsLines.length, `${item.className} ${kind}: ${target}`);
  }

  viewsLines.push(
    `export const view_${item.className}_intersection_control: typeof ${base} & { readonly extra: 1 } = withExtra(${base});`
  );
  viewControlInfo.set(
    viewsLines.length,
    `${item.className} intersection control: typeof ${base} & { readonly extra: 1 }`
  );
}

for (const pair of borrowedPairs) {
  viewsLines.push(
    `const borrowedNarrow${pair.prefix} = ${pair.narrow};`,
    `const borrowedWide${pair.prefix} = ${pair.wide};`
  );
}

for (const pair of borrowedPairs) {
  for (const method of pair.methods) {
    for (const [direction, receiver, target, args] of [
      [
        "narrowToWide",
        `borrowedNarrow${pair.prefix}`,
        `borrowedWide${pair.prefix}`,
        method.narrowArgs,
      ],
      [
        "wideToNarrow",
        `borrowedWide${pair.prefix}`,
        `borrowedNarrow${pair.prefix}`,
        method.wideArgs,
      ],
    ] as const) {
      const callLine = `${receiver}.${method.name}.call(${target}, ${args.join(", ")});`;
      const applyLine = `${receiver}.${method.name}.apply(${target}, [${args.join(", ")}]);`;
      const bindLine = `${receiver}.${method.name}.bind(${target});`;

      for (const [kind, expression] of [
        ["call", callLine],
        ["apply", applyLine],
        ["bind", bindLine],
      ] as const) {
        viewsLines.push(
          `export const borrowed_${pair.prefix}_${method.name}_${direction}_${kind} = ${expression}`
        );
        viewLineInfo.set(viewsLines.length, `${pair.prefix}.${method.name} ${direction} ${kind}`);
      }
    }
  }
}

let persistentCallIndex = 0;

for (const item of persistentViews) {
  const base = `pvBase_${item.name}`;

  viewsLines.push(`const ${base} = ${item.expression};`);

  const typeName = `typeof ${base}`;

  const viewTypes: readonly (readonly [PersistentViewKind, string])[] = [
    ["readonly", `Readonly<${typeName}>`],
    ["pickOne", `Pick<${typeName}, ${quote(item.pickOne)}>`],
    ["pickTwo", `Pick<${typeName}, ${quote(item.pickOne)} | ${quote(item.pickTwo)}>`],
    ["omit", `Omit<${typeName}, ${quote(item.omit)}>`],
    ["intersection", `${typeName} & { readonly extra: 1 }`],
  ];

  for (const [kind, target] of viewTypes) {
    viewsLines.push(
      kind === "intersection"
        ? `const pview_${item.name}_${kind}: ${target} = Object.assign(${base}, { extra: 1 as const });`
        : `const pview_${item.name}_${kind}: ${target} = ${base};`
    );
  }

  for (const call of item.accepted) {
    const resultName = `viewResult_${persistentCallIndex}`;
    persistentCallIndex += 1;
    viewsLines.push(
      `export const ${resultName} = pview_${item.name}_${call.kind}${call.call};`,
      `export const ${resultName}_present: ExpectValue<typeof ${resultName}> = true;`
    );
  }

  for (const call of item.rejected) {
    viewsLines.push(`pview_${item.name}_${call.kind}${call.call};`);
    viewLineInfo.set(viewsLines.length, `${item.name} ${call.kind} rejected ${call.call}`);
  }
}

for (const item of widenedViews) {
  const base = `wvBase_${item.name}`;

  viewsLines.push(
    `const ${base} = ${item.expression};`,
    `export const wvExact_${item.name}: ${item.exactType} = ${base};`,
    `export const wvExact_${item.name}_present: ExpectValue<typeof wvExact_${item.name}> = true;`,
    `export const wvExactPick_${item.name}: Pick<typeof ${base}, "~evidence" | ${quote(item.writer)}> = ${base};`,
    `export const wvExactPick_${item.name}_present: ExpectValue<typeof wvExactPick_${item.name}> = true;`
  );

  const widenedTargets: readonly (readonly [string, string, string])[] = [
    ["readonly", `Readonly<${item.wideType}>`, base],
    ["pickEvidence", `Pick<${item.wideType}, "~evidence" | ${quote(item.writer)}>`, base],
    ["pickQuery", `Pick<${item.wideType}, "~evidence" | ${quote(item.query)}>`, base],
    ["omit", `Omit<${item.wideType}, ${quote(item.omit)}>`, base],
    ["intersection", `${item.wideType} & { readonly extra: 1 }`, `withExtra(${base})`],
  ];

  for (const [kind, target, source] of widenedTargets) {
    viewsLines.push(`export const wv_${item.name}_${kind}: ${target} = ${source};`);
    viewLineInfo.set(viewsLines.length, `${item.name} widened ${kind}: ${target}`);
  }
}

viewsLines.push("export const view_control: 1 = 2;");

const viewControlLine = viewsLines.length;

FileSystem.writeFileSync(`${directory}/views.ts`, `${viewsLines.join("\n")}\n`);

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

const finalConfig = writeConfig("tsconfig.p2.json", [
  "observed.ts",
  "widen.ts",
  "checks.ts",
  "views.ts",
]);

const finalDiagnostics = runTsrs(finalConfig);
const holes: Hole[] = [];
const rejectedWidenings: RejectedWidening[] = [];
const unexpected: string[] = [...probeUnexpected];
const viewRejectedLines = new Set<number>();
let viewControlSeen = false;

for (const diagnostic of finalDiagnostics) {
  const line = (diagnostic.startPosition?.line ?? 0) + 1;
  const base = Path.basename(diagnostic.fileName ?? "");

  if (base === "observed.ts") {
    const info = observedLineInfo.get(line);

    if (info === undefined) {
      unexpected.push(formatCompilerDiagnostic(diagnostic));
    } else {
      holes.push({
        pair: info.pair,
        kind: info.kind,
        expression: info.expression,
        message: diagnostic.text,
      });
    }
  } else if (base === "checks.ts") {
    const observation = checkLineInfo.get(line);

    if (observation === undefined) {
      unexpected.push(formatCompilerDiagnostic(diagnostic));
    } else {
      holes.push({
        pair: observation.pair,
        kind: "runtime",
        expression: observation.expression,
        message: diagnostic.text,
      });
    }
  } else if (base === "widen.ts") {
    const info = widenLineInfo.get(line);

    if (info === undefined) {
      unexpected.push(formatCompilerDiagnostic(diagnostic));
    } else {
      rejectedWidenings.push({
        value: info.value,
        target: info.target,
        message: diagnostic.text,
      });
    }
  } else if (base === "views.ts") {
    if (line === viewControlLine) {
      if (diagnostic.code !== expectedAssignmentCode || viewControlSeen) {
        unexpected.push(
          `views.ts control: expected one TS${String(expectedAssignmentCode)}, got ${formatCompilerDiagnostic(diagnostic)}`
        );
      } else {
        viewControlSeen = true;
      }
    } else if (viewControlInfo.has(line)) {
      unexpected.push(
        `views.ts allowed control was refused (${viewControlInfo.get(line) ?? "unknown"}): ${formatCompilerDiagnostic(diagnostic)}`
      );
    } else if (!viewLineInfo.has(line)) {
      unexpected.push(formatCompilerDiagnostic(diagnostic));
    } else if (!viewRejectionCodes.has(diagnostic.code)) {
      unexpected.push(
        `views.ts expected TS${String(expectedAssignmentCode)}: ${formatCompilerDiagnostic(diagnostic)}`
      );
    } else if (viewRejectedLines.has(line)) {
      unexpected.push(`views.ts duplicate diagnostic: ${formatCompilerDiagnostic(diagnostic)}`);
    } else {
      viewRejectedLines.add(line);
    }
  } else if (base === "program.ts") {
    unexpected.push(formatCompilerDiagnostic(diagnostic));
  } else {
    unexpected.push(formatCompilerDiagnostic(diagnostic));
  }
}

const missingViews: string[] = [];

if (!viewControlSeen) {
  missingViews.push(
    `views.ts:${String(viewControlLine)} control rejection TS${String(expectedAssignmentCode)} was not reported`
  );
}

for (const [line, description] of viewLineInfo) {
  if (!viewRejectedLines.has(line)) {
    missingViews.push(
      `views.ts:${String(line)} missing TS${String(expectedAssignmentCode)} rejection for ${description}`
    );
  }
}

const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

say(
  `seed ${String(seed)}: pairs=${String(pairs.length)} accepted=${String(acceptedCount)} holes=${String(holes.length)} widenRejected=${String(rejectedWidenings.length)} viewsRejected=${String(viewRejectedLines.size)}/${String(viewLineInfo.size)}`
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

for (const message of missingViews) {
  say(`  missing rejection: ${message}`);
}

for (const message of new Set(unexpected)) {
  say(`  unexpected diagnostic: ${message}`);
}

if (
  holes.length > 0 ||
  rejectedWidenings.length > 0 ||
  missingViews.length > 0 ||
  unexpected.length > 0
) {
  process.exitCode = 1;
}
