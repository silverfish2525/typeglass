/**
 * Compare inferred types with runtime values. Each generated program runs first. A second file then
 * assigns every observed value to its inferred type, so a type that lies fails to compile.
 */
import { spawnSync } from "node:child_process";
import * as FileSystem from "node:fs";

import { configDiagnostics, formatCompilerDiagnostic } from "./compiler";

const programs = Number(process.argv[2] ?? 400);
const seed = Number(process.argv[3] ?? 1);

// One directory for each seed lets several seeds run at once.
const directory = `.vp/type-soundness/${seed}`;

/** Park-Miller generator. Every product stays below the safe integer limit. */
let state = seed * 7919;

const random = (limit: number): number => {
  state = (state * 48_271) % 2_147_483_647;

  return state % limit;
};

const choose = (options: readonly string[]): string => options[random(options.length)] ?? "0";

const list = (count: number, item: () => string): readonly string[] =>
  Array.from({ length: count }, item);

/** Sometimes hide the value behind a union or its wide type, as a real caller would. */
const blur = (item: () => string): string => {
  const kind = random(8);

  if (kind === 0) {
    return `pick(${item()}, ${item()})`;
  }

  if (kind === 1) {
    return `${choose(["widen", "widen", "untyped", "brand"])}(${item()})`;
  }

  return item();
};

const integer = (): string => String(random(24) - 8);

/** Quarters produce fractions with no digit, one digit and two digits. */
const decimal = (): string => String((random(48) - 16) / 4);

/** Include alternate spellings, negatives and integers beyond 2^53. */
const bigInteger = (): string => {
  const kind = random(6);

  if (kind === 0) {
    return `${random(24) - 8}n`;
  }

  if (kind === 1) {
    return `${9_007_199_254_740_992n + BigInt(random(16))}n`;
  }

  if (kind === 2) {
    return `-${9_007_199_254_740_992n + BigInt(random(16))}n`;
  }

  if (kind === 3) {
    return choose(["0xFFn", "0x10000000000000000n", "1_000n", "0n", "-0n"]);
  }

  return `${random(1000) - 500}n`;
};

const word = (): string =>
  JSON.stringify(list(random(4), () => choose(["a", "b", "Z", "é"])).join(""));

const index = (): string => blur(() => choose(["-9", "-3", "-1", "0", "1", "2", "3", "0.5", "9"]));
const observed: string[] = [];

const observe = (expression: string): void => {
  observed.push(`export const v${observed.length} = ${expression};`);
};

const sequence = (name: "Queue" | "Stack"): void => {
  const [add, remove] = name === "Stack" ? ["push", "tryPop"] : ["enqueue", "tryDequeue"];
  const item = (): string => blur(random(2) === 0 ? integer : word);

  const build = (): string => {
    let built = `${name}.of(${list(random(5), item).join(", ")})`;

    for (let step = random(5); step > 0; step -= 1) {
      built += random(3) === 0 ? ".reverse()" : `.${add}(${item()})`;
    }

    return built;
  };

  const first = build();
  const second = build();
  const value = random(2) === 0 ? `either(${first}, ${second})` : first;

  observe(`${value}.${remove}()?.[0]`);
  observe(`${value}.${add}(0).${remove}()?.[1].toArray()`);
  observe(`${value}.at(${index()})`);
  observe(`${value}.size`);
  observe(`${value}.tryPeek()`);

  if (name === "Stack") {
    observe(`guardStackPeek(${value})`);
    observe(`guardStackPop(${value})`);
  } else {
    observe(`guardQueuePeek(${value})`);
    observe(`guardQueuePop(${value})`);
  }
};

const listProgram = (): void => {
  const item = (): string => blur(random(2) === 0 ? integer : word);
  let size = random(5);
  let value = "List.empty()";

  if (size > 0) {
    value =
      random(5) === 0
        ? `List.from([${list(size, item).join(", ")}])`
        : `List.of(${list(size, item).join(", ")})`;
  }

  for (let step = random(5); step > 0; step -= 1) {
    const action = random(4);

    if (action === 0) {
      value += `.push(${item()})`;
      size += 1;
    } else if (action === 1 && size > 0) {
      value += `.with(${random(size)}, ${item()})`;
    } else if (action === 2 && size > 0) {
      const first = random(size);
      const second = random(size);

      value += `.with(pick(${first}, ${second}), ${item()})`;
    } else {
      value += `.concat([${item()}])`;
      size += 1;
    }
  }

  observe(`${value}.at(${index()})`);
  observe(`${value}.at(-1)`);
  observe(`${value}.size`);
  observe(`${value}.toArray()`);
  observe(`${value}.tryPop()?.[0]`);
  observe(`${value}.push(0).tryPop()?.[1].toArray()`);
  observe(`${value}.slice(${index()}, ${index()}).toArray()`);
  observe(`${value}.concat([${item()}]).at(-1)`);
  observe(`${value}.push(${item()}).with(0, ${item()}).toArray()`);
  observe(`${value}.isNonEmpty()`);
  observe(`guardListPop(${value})`);

  if (size > 0) {
    observe(`${value}.with(${Math.min(1, size - 1)}, ${item()}).toArray()`);
  }
};

/** Pick one member type and one order. Every set in a chain must share the order. */
const ordering = (): readonly [() => string, string] => {
  const items: readonly (() => string)[] = [word, integer, decimal, bigInteger];
  const names = ["compareStrings", "compareNumbers", "compareNumbers", "compareBigInts"];
  const numberCustom = "(a: number, b: number) => Math.abs(a) - Math.abs(b) || a - b";

  const customs = [
    "(a: string, b: string) => (a === b ? 0 : a.length - b.length || (a < b ? -1 : 1))",
    numberCustom,
    numberCustom,
    "(a: bigint, b: bigint) => (a === b ? 0 : a < b ? -1 : 1)",
  ];

  const kind = random(4);
  const item = items[kind] ?? integer;
  const name = names[kind] ?? "compareNumbers";
  const custom = customs[kind] ?? numberCustom;

  return [item, choose([name, name, `reverseOrder(${name})`, custom])];
};

const collections = (): void => {
  const [item, order] = ordering();
  const name = `order${observed.length}`;
  observed.push(`export const ${name} = ${order};`);

  const items = (): string => [item(), ...list(random(5), () => blur(item))].join(", ");

  const makeSet = (): string =>
    random(5) === 0
      ? `OrderedSet.empty(${name}).add(${blur(item)})`
      : `OrderedSet.from([${items()}], ${name})`;

  const makeHeap = (): string =>
    random(5) === 0
      ? `Heap.empty(${name}).push(${blur(item)})`
      : `Heap.from([${items()}], ${name})`;

  const natural = order.startsWith("compare");

  const setBase = (): string =>
    natural && random(2) === 0 ? `OrderedSet.of(${items()})` : makeSet();

  const heapBase = (): string => (natural && random(2) === 0 ? `Heap.of(${items()})` : makeHeap());
  let set = random(2) === 0 ? `either(${setBase()}, ${setBase()})` : setBase();
  let heap = random(2) === 0 ? `either(${heapBase()}, ${heapBase()})` : heapBase();

  for (let step = random(4); step > 0; step -= 1) {
    const operation = choose(["add", "delete", "union", "intersection", "difference"]);

    const other = random(2) === 0 ? `either(${makeSet()}, ${makeSet()})` : makeSet();
    const argument = operation === "add" || operation === "delete" ? blur(item) : other;

    set += `.${operation}(${argument})`;
    heap += random(3) === 0 ? `.push(${blur(item)}).pop()[1].push(${item()})` : `.push(${item()})`;
  }

  observe(`${set}.toArray()`);
  observe(`${set}.at(${index()})`);
  observe(`${set}.has(${blur(item)})`);
  observe(`${set}.size`);
  observe(`${heap}.peek()`);
  observe(`${heap}.size`);
  observe(`${heap}.pop()[1].tryPeek()`);
  observe(`${heap}.pop()[1].nonEmpty`);
};

const nearestBounds = (): void => {
  const left = `either(OrderedSet.empty<1 | 2, "ascending">(compareNumbers).add(1), OrderedSet.empty<1 | 2, "ascending">(compareNumbers).add(2))`;
  const right = `either(OrderedSet.empty<2 | 3, "ascending">(compareNumbers).add(2), OrderedSet.empty<2 | 3, "ascending">(compareNumbers).add(3))`;
  const numbers = `either(${left}, ${right})`;
  observe(`${numbers}.floor(2)`);
  observe(`${numbers}.lowerBound(2)`);
  observe(`${numbers}.upperBound(2)`);
  observe(`${numbers}.lower(2)`);
  observe(`${numbers}.has(2)`);

  const compare = `(first: { readonly score: number }, second: { readonly score: number }) => first.score - second.score`;
  const objectLeft = `either(OrderedSet.empty<{ readonly score: number; readonly left?: "l" }>(${compare}).add({ score: 1 }), OrderedSet.empty<{ readonly score: number; readonly left?: "l" }>(${compare}).add({ score: 2 }))`;
  const objectRight = `either(OrderedSet.empty<{ readonly score: number; readonly right?: "r" }>(${compare}).add({ score: 2 }), OrderedSet.empty<{ readonly score: number; readonly right?: "r" }>(${compare}).add({ score: 3 }))`;
  const objects = `either(${objectLeft}, ${objectRight})`;
  const query = `{ score: 2 }`;
  observe(`${objects}.floor(${query})`);
  observe(`${objects}.lowerBound(${query})`);
  observe(`${objects}.upperBound(${query})`);
  observe(`${objects}.lower(${query})`);
};

const graph = (): void => {
  const vertices = ["a", "b", "c", "d", "e"].slice(0, 1 + random(5)).map((name) => `"${name}"`);
  const vertex = (): string => choose(vertices);
  const query = (): string => (random(5) === 0 ? `pick(${vertex()}, ${vertex()})` : vertex());

  const build = (): string => {
    const edges = vertices.map((name) => `${name}: [${list(random(3), query).join(", ")}]`);

    return `Graph.from({ ${edges.join(", ")} })`;
  };

  const first = build();
  const second = build();
  const value = random(2) === 0 ? `either(${first}, ${second})` : first;
  const argument = random(2) === 0 ? `either(${first}, ${second})` : value;
  observe(`${value}.canReach(${query()}, ${query()})`);
  observe(`${value}.hasEdge(${query()}, ${query()})`);
  observe(`${value}.neighbors(${query()})`);
  observe(`${value}.vertices()`);
  observe(`topologicalSort(${argument})`);
  observe(`findCycle(${argument})`);
  observe(`shortestPath(${argument}, ${query()}, ${query()})`);
  observe(
    `shortestPath(${argument}, ${query()}, ${query()}, (left, right) => (left === right ? 0 : 1))`
  );
  observe(`[...distancesFrom(${argument}, ${query()})]`);
  observe(`[...distancesFrom(${argument}, ${query()}, (left, right) => (left === right ? 0 : 1))]`);
  observe(`stronglyConnectedComponents(${argument})`);
  const guardedName = random(2) === 0 ? `widen(${query()})` : 'widen("missing")';
  observe(`guardGraphReach(${first}, ${guardedName}, ${query()})`);

  if (random(4) === 0) {
    const keyless = `Graph.from(keylessSource({ a: ["b"], b: [], hidden: [] }))`;

    observe(`${keyless}.vertices()`);
    observe(`${keyless}.hasVertex(widen("hidden"))`);
    observe(`${keyless}.neighbors(widen("a"))`);
    observe(`${keyless}.canReach(widen("a"), widen("hidden"))`);
    observe(`${keyless}.hasEdge(widen("a"), widen("b"))`);
    observe(`topologicalSort(${keyless})`);
    observe(`findCycle(${keyless})`);
    observe(`shortestPath(${keyless}, widen("a"), widen("b"))`);
    observe(`[...distancesFrom(${keyless}, widen("a"))]`);
    observe(`stronglyConnectedComponents(${keyless})`);

    const emptyLiteral = `Graph.from({})`;

    observe(`${emptyLiteral}.vertices()`);
    observe(`${emptyLiteral}.hasVertex(widen("missing"))`);
    observe(`${emptyLiteral}.canReach(widen("a"), widen("b"))`);
    observe(`topologicalSort(${emptyLiteral})`);

    const unionKeyless = `Graph.from(firstOf(keylessSource({ a: ["b"], b: [], hidden: [] }), source({ a: ["b"], b: [] })))`;

    observe(`${unionKeyless}.vertices()`);
    observe(`${unionKeyless}.hasVertex(widen("hidden"))`);
    observe(`${unionKeyless}.neighbors(widen("a"))`);
    observe(`${unionKeyless}.canReach(widen("a"), widen("hidden"))`);
    observe(`topologicalSort(${unionKeyless})`);
    observe(`shortestPath(${unionKeyless}, widen("a"), widen("b"))`);
  }

  if (random(2) === 0) {
    const reachLeft = 'source({ a: ["b"], b: [] })';
    const reachRight = "source({ a: [], b: [] })";

    const reachOrder =
      random(2) === 0
        ? `firstOf(${reachLeft}, ${reachRight})`
        : `firstOf(${reachRight}, ${reachLeft})`;

    const unionReach = `Graph.from(${reachOrder})`;

    observe(`${unionReach}.canReach("a", "b")`);
    observe(`${unionReach}.hasEdge("a", "b")`);
    observe(`${unionReach}.neighbors("a")`);
    observe(`${unionReach}.vertices()`);
    observe(`topologicalSort(${unionReach})`);
    observe(`shortestPath(${unionReach}, "a", "b")`);

    const splitLeft = 'source({ a: ["x"], x: [] })';
    const splitRight = 'source({ a: ["y"], y: [] })';
    const firstSplitLeft = random(2) === 0;

    const splitOrder = firstSplitLeft
      ? `firstOf(${splitLeft}, ${splitRight})`
      : `firstOf(${splitRight}, ${splitLeft})`;

    const splitGraph = `Graph.from(${splitOrder})`;
    const splitExtra = firstSplitLeft ? "x" : "y";

    observe(`${splitGraph}.vertices()`);
    observe(`${splitGraph}.neighbors("a")`);
    observe(
      `(() => { const graph = ${splitGraph}; const name: string = "${splitExtra}"; if (graph.hasVertex(name)) { return name; } return ""; })()`
    );

    if (random(2) === 0) {
      const mixed = `Graph.from(firstOf(openGraphSource({ a: ["b"], b: [], hidden: ["a"] }), source({ a: ["b"], b: [] })))`;

      observe(`${mixed}.vertices()`);
      observe(`${mixed}.canReach("a", "b")`);
      observe(`${mixed}.neighbors("a")`);
      observe(
        `(() => { const graph = ${mixed}; const name = widen("hidden"); if (graph.hasVertex(name)) { return name; } return ""; })()`
      );
    }
  }
};

const trie = (): void => {
  const build = (): string => `Trie.of(${list(random(6), () => blur(word)).join(", ")})`;
  const first = build();
  const second = build();
  const value = random(2) === 0 ? `either(${first}, ${second})` : first;
  observe(`${value}.has(${blur(word)})`);
  observe(`${value}.prefix(${blur(word)})`);
  const guardedText = random(2) === 0 ? `widen(${word()})` : 'widen("missing")';
  observe(`guardTrieHasWord(${first}, ${guardedText})`);

  const patternWords = `Trie.of("-1a", "-1", "0.5", "123", "a1", "abc", "true", "false", "xyz"${list(random(3), () => `, ${patternWord()}`).join("")})`;
  observe(`${patternWords}.prefix(numericPrefix())`);
  observe(`${patternWords}.prefix(bigintPrefix())`);
  observe(`${patternWords}.prefix(booleanPrefix())`);
  observe(`${patternWords}.prefix(aNumberPrefix())`);
  observe(`${patternWords}.prefix(numberOrXPrefix())`);
  observe(`${patternWords}.prefix(xOrYPrefix())`);
  observe(`${patternWords}.prefix(brand(pick("-1", "a")))`);
  observe(`${patternWords}.has(numericPrefix())`);
  observe(`${patternWords}.has(aNumberPrefix())`);
};

const patternWord = (): string =>
  JSON.stringify(choose(["-1a", "-1", "0.5", "123", "a1", "abc", "true", "false", "xyz"]));

const matcherWords = (): string =>
  `WordMatcher.of(${list(1 + random(3), () => blur(() => choose(['"a"', '"b"', '"ab"', '"ba"', '"aa"', '"aba"']))).join(", ")})`;

const matcherText = (): string =>
  JSON.stringify(list(random(6), () => choose(["a", "b"])).join(""));

const wordMatcher = (): void => {
  const matcher = matcherWords();
  const literal = matcherText();

  observe(`${matcher}.has(${literal})`);
  observe(`${matcher}.has(${blur(() => matcherText())})`);
  observe(`${matcher}.first(${literal})?.word`);
  observe(`${matcher}.replace(${literal}, (word) => "[" + word + "]")`);
  observe(`[...${matcher}.matches(${literal})].length`);
};

const rangeTrees = (): void => {
  const size = 1 + random(3);
  const items = list(size, () => integer()).join(", ");
  const fenwickA = `FenwickTree.from([${items}])`;
  const fenwickB = `FenwickTree.from([${list(size, () => integer()).join(", ")}])`;
  const segmentA = `SegmentTree.from([${items}], (left: number, right: number) => left + right, 0)`;
  const segmentB = `SegmentTree.from([${list(size, () => integer()).join(", ")}], (left: number, right: number) => left + right, 0)`;
  const fenwick = random(2) === 0 ? `either(${fenwickA}, ${fenwickB})` : fenwickA;
  const segment = random(2) === 0 ? `either(${segmentA}, ${segmentB})` : segmentA;
  const guardedIndex = `widen(${random(size + 1)})`;
  observe(`${fenwick}.tryGet(${index()})`);
  observe(`${fenwick}.hasIndex(${index()})`);
  observe(`guardFenwickGet${size}(${fenwick}, ${guardedIndex})`);
  observe(`${segment}.tryGet(${index()})`);
  observe(`${segment}.hasIndex(${index()})`);
  observe(`guardSegmentGet${size}(${segment}, ${guardedIndex})`);
};

const typedMap = (): void => {
  const keys = ["a", "b", "c"].map((name) => `"${name}"`);
  const key = (): string => choose(keys);

  const build = (): string => {
    let built = `TypedMap.of({ a: ${blur(integer)}, b: ${blur(word)}, c: undefined })`;

    for (let step = random(4); step > 0; step -= 1) {
      const target = random(4) === 0 ? `pick(${key()}, ${key()})` : key();
      built += `.set(${target}, ${blur(integer)})`;
    }

    return built;
  };

  const first = build();
  const second = build();
  const value = random(2) === 0 ? `either(${first}, ${second})` : first;

  observe(`${value}.delete("c").getMany("a", pick("a", "b"))`);
  const last = random(3) === 0 ? `${value}.delete(pick("a", "b"))` : value;
  observe(`${last}.get(${key()})`);
  observe(`${last}.has(pick(${key()}, ${key()}))`);
  observe(`${last}.getMany(${key()}, pick(${key()}, ${key()}))`);
  const guardedKey = random(2) === 0 ? `widen(${key()})` : 'widen("missing")';
  observe(`guardMapGet(${value}, ${guardedKey})`);

  if (random(3) === 0) {
    const leftSource = `source({ a: ${integer()}, x: ${word()} })`;
    const rightSource = `source({ a: ${word()}, y: ${integer()} })`;
    const firstLeft = random(2) === 0;

    const ordered = firstLeft
      ? `firstOf(${leftSource}, ${rightSource})`
      : `firstOf(${rightSource}, ${leftSource})`;

    const unionMap = `TypedMap.of(${ordered})`;
    const extraKey = firstLeft ? "x" : "y";

    observe(`${unionMap}.get("a")`);
    observe(`${unionMap}.has("a")`);
    observe(`${unionMap}.getMany("a")`);
    observe(
      `(() => { const map = ${unionMap}; const key: string = "${extraKey}"; if (map.hasKey(key)) { return key; } return ""; })()`
    );
    observe(`${unionMap}.set("a", ${integer()}).get("a")`);
    observe(
      `(() => { const map = ${unionMap}.delete("a"); const key: string = "${extraKey}"; if (map.hasKey(key)) { return key; } return ""; })()`
    );

    if (random(2) === 0) {
      const mixedOrder = `firstOf(openMapSource({ a: ${integer()}, hidden: ${integer()} }), source({ a: ${integer()} }))`;
      const mixedMap = `TypedMap.of(${mixedOrder})`;

      observe(`${mixedMap}.get("a")`);
      observe(`${mixedMap}.get(widen("hidden"))`);
      observe(`${mixedMap}.hasKey(widen("hidden"))`);
      observe(
        `(() => { const map = ${mixedMap}; const key = widen("hidden"); if (map.hasKey(key)) { return key; } return ""; })()`
      );
    }
  }

  if (random(4) === 0) {
    const keyless = `TypedMap.of(keylessSource({ hidden: ${integer()} }))`;

    observe(`${keyless}.get(widen("hidden"))`);
    observe(`${keyless}.has(widen("hidden"))`);
    observe(`${keyless}.hasKey(widen("hidden"))`);
    observe(
      `(() => { const map = ${keyless}; const key = widen("hidden"); if (map.hasKey(key)) { return key; } return ""; })()`
    );

    const objectMap = `TypedMap.of(objectSource({ hidden: ${integer()} }))`;

    observe(`${objectMap}.get(widen("hidden"))`);
    observe(`${objectMap}.has(widen("hidden"))`);
    observe(`${objectMap}.hasKey(widen("hidden"))`);
    observe(
      `(() => { const map = ${objectMap}; const key = widen("hidden"); if (map.hasKey(key)) { return key; } return ""; })()`
    );

    const literalEmpty = `TypedMap.of({})`;

    observe(`${literalEmpty}.get(widen("missing"))`);
    observe(`${literalEmpty}.has(widen("missing"))`);

    const unionKeyless = `TypedMap.of(firstOf(keylessSource({ a: ${integer()}, hidden: ${word()} }), source({ a: ${integer()}, y: ${integer()} })))`;

    observe(`${unionKeyless}.get(widen("hidden"))`);
    observe(`${unionKeyless}.has(widen("hidden"))`);
    observe(
      `(() => { const map = ${unionKeyless}; const key = widen("hidden"); if (map.hasKey(key)) { return key; } return ""; })()`
    );
  }

  if (random(3) === 0) {
    const templateMap = `TypedMap.of(templateRecord())`;

    observe(`${templateMap}.get(widen("other"))`);
    observe(`${templateMap}.get(templateKey("id1"))`);
    observe(`${templateMap}.get(templateMixedKey())`);
    observe(`${templateMap}.getMany(widen("other"), templateKey("id1"))`);
    observe(`${templateMap}.has(widen("other"))`);
    observe(`${templateMap}.set(widen("other"), ${integer()}).get(widen("other"))`);
    observe(`${templateMap}.delete(templateKey("id1")).get(templateKey("id1"))`);

    const numericMap = `TypedMap.of(numericRecord())`;

    observe(`${numericMap}.get(widen("01"))`);
    observe(`${numericMap}.get("01")`);
    observe(`${numericMap}.get(numberKey("1"))`);
    observe(`${numericMap}.get("1e3")`);
    observe(`${numericMap}.getMany(widen("01"), numberKey("1"))`);
    observe(`${numericMap}.has("01")`);
    observe(`${numericMap}.set("01", ${integer()}).get("01")`);
    observe(`${numericMap}.delete(widen("01")).get(widen("01"))`);

    const inheritedMap = `TypedMap.of(inheritedRecord())`;

    observe(`${inheritedMap}.get("toString")`);
    observe(`${inheritedMap}.has("toString")`);
    observe(`${inheritedMap}.getMany("toString")`);
    observe(`TypedMap.of(ownToStringRecord()).get("toString")?.()`);
  }
};

const dictionaryKey = (): string => blur(() => choose(['"a"', '"b"', '"c"']));

// TypeScript infers nothing useful from a mix of tagged and literal keys, as with a Map.
const plainEntry = (): string =>
  `[${choose(['"a"', 'pick("a", "b")', 'widen("c")'])}, ${choose(["1", "widen(2)", "pick(3, 4)"])}]`;

const dictionary = (): void => {
  const key = dictionaryKey;

  const entries = (): string =>
    list(1 + random(3), () => `[${key()}, ${blur(integer)}]`).join(", ");

  const build = (): string => {
    // An inferred key type can be too narrow for later writes, and those would not compile.
    if (random(3) === 0) {
      return `Dictionary.from([${list(1 + random(3), plainEntry).join(", ")}])`;
    }

    let built = `Dictionary.from<string, number>([${entries()}])`;

    for (let step = random(4); step > 0; step -= 1) {
      built += choose([
        `.set(${key()}, ${blur(integer)})`,
        `.delete(${key()})`,
        `.update(${key()}, (value) => (value ?? 0) + 1)`,
        `.merge([[${key()}, ${integer()}]])`,
      ]);
    }

    return built;
  };

  const first = build();
  const value = random(2) === 0 ? `either(${first}, ${build()})` : first;
  observe(`Dictionary.from<string, number>([${entries()}]).get(${key()})`);
  observe(`${value}.size`);
  observe(`[...${value}]`);
  observe(`[...${value}.keys()]`);
  observe(`[...${value}.values()]`);
};

const networkVertex = (): string => choose(['"a"', '"b"', '"c"']);

const networkWeight = (): string => blur(() => choose(["-2", "-1", "0", "1", "3"]));

const networkEdge = (): string =>
  `{ from: ${networkVertex()}, to: ${networkVertex()}, weight: ${networkWeight()} }`;

const network = (): void => {
  const edges = [
    `{ from: "a", to: "b", weight: ${networkWeight()} }`,
    ...list(random(4), networkEdge),
  ];

  observe(`shortestDistances([${edges.join(", ")}], "a") && 1`);
  observe(`minimumSpanningForest([${edges.join(", ")}])[0]?.weight`);
};

const disjointSet = (): void => {
  const item = random(2) === 0 ? integer : word;
  // Both sets accept this item. Otherwise no call on one of the two would compile.
  const shared = item();

  const build = (): string =>
    `DisjointSet.of(${[shared, ...list(random(5), () => blur(item))].join(", ")})`;

  const firstSet = build();
  const secondSet = build();
  const value = random(2) === 0 ? `either(${firstSet}, ${secondSet})` : firstSet;
  const first = blur(item);
  observe(`DisjointSet.of(${first}, ${blur(item)}).find(${first})`);
  observe(`${value}.find(${shared})`);
  observe(`${value}.find(untyped(${item()}))`);
  observe(`${value}.groups().length`);
};

const matrix = (): void => {
  const size = 1 + random(3);
  const row = (): string => `[${list(size, () => blur(integer)).join(", ")}]`;
  const make = (): string => `Matrix.of([${list(size, row).join(", ")}])`;
  let value = random(2) === 0 ? `either(${make()}, ${make()})` : make();

  for (let step = random(4); step > 0; step -= 1) {
    const operation = choose(["transpose", "add", "multiply"]);
    const argument = random(2) === 0 ? `either(${make()}, ${make()})` : make();
    value += operation === "transpose" ? ".transpose()" : `.${operation}(${argument})`;
  }

  observe(`${value}.tryGet(${index()}, ${index()})`);
  observe(`${value}.get(0, ${random(size)})`);
  const guardedRow = `widen(${random(size + 1)})`;
  const guardedColumn = `widen(${random(size + 1)})`;
  observe(`guardMatrixGet${size}(${value}, ${guardedRow}, ${guardedColumn})`);
};

const bitsUnsigned = (): string =>
  choose([
    "0",
    "1",
    "2",
    "13",
    "31",
    "255",
    "65536",
    "2147483648",
    "4294967295",
    String(random(1_000_000)),
  ]);

const bitsIndexLiteral = (): string => choose(["0", "1", "5", "15", "30", "31"]);

const bitsIndex = (): string =>
  random(3) === 0 ? `pick(${bitsIndexLiteral()}, ${bitsIndexLiteral()})` : bitsIndexLiteral();

const bitsWideIndex = (): string => blur(() => choose([bitsIndexLiteral(), "-1", "32", "1.5"]));

const bits = (): void => {
  const make = (): string => {
    const kind = random(4);

    if (kind === 0) {
      return `Bits.empty()`;
    }

    if (kind === 1) {
      return `Bits.full()`;
    }

    if (kind === 2) {
      return `Bits.of(${list(random(4), bitsIndex).join(", ")})`;
    }

    return `Bits.from(${blur(bitsUnsigned)})`;
  };

  let value = make();

  for (let step = random(5); step > 0; step -= 1) {
    const operation = choose([
      "with",
      "without",
      "toggle",
      "union",
      "intersection",
      "difference",
      "symmetricDifference",
      "complement",
    ]);

    if (operation === "complement") {
      value = `${value}.complement()`;
    } else if (operation === "with" || operation === "without" || operation === "toggle") {
      value = `${value}.${operation}(${bitsIndex()})`;
    } else {
      value = `${value}.${operation}(${make()})`;
    }
  }

  const other = make();

  observe(`${value}.value`);
  observe(`${value}.count`);
  observe(`${value}.isEmpty()`);
  observe(`${value}.has(${bitsIndex()})`);
  observe(`${value}.toArray()`);
  observe(`[...${value}]`);
  observe(`${value}.equals(${other})`);
  observe(`${value}.isSubsetOf(${other})`);
  observe(`guardBitsWith(${value}, ${bitsWideIndex()}).value`);
  observe(`guardBitsHas(${value}, ${bitsWideIndex()})`);
  observe(`guardBitsOf(${bitsWideIndex()}).value`);

  const mixed = `mixBits(${make()}, ${make()})`;
  observe(`${mixed}.value`);
  observe(`${mixed}.count`);
  observe(`${mixed}.toArray()`);
  observe(`${mixed}.isEmpty()`);
  observe(`${mixed}.has(${bitsIndex()})`);
  observe(`${mixed}.with(${bitsIndex()}).value`);
  observe(`${mixed}.without(${bitsIndex()}).count`);
  observe(`${mixed}.toggle(${bitsIndex()}).value`);
  observe(`${mixed}.union(${make()}).value`);
  observe(`${mixed}.intersection(${make()}).value`);
  observe(`${mixed}.difference(${make()}).value`);
  observe(`${mixed}.symmetricDifference(${make()}).value`);
  observe(`${mixed}.complement().count`);

  const highMixed = `mixBits(Bits.empty(), Bits.of(31))`;
  observe(`${highMixed}.value`);
  observe(`${highMixed}.count`);
  observe(`${highMixed}.has(31)`);
  observe(`${highMixed}.with(31).value`);
  observe(`${highMixed}.without(31).value`);
  observe(`${highMixed}.toggle(31).value`);
  observe(`${highMixed}.complement().value`);
};

/** Type checking slows down sharply with file size, so each file holds a limited number of programs. */
const PROGRAMS_PER_FILE = 50;
const starts: number[] = [];

for (let count = 0; count < programs; count += 1) {
  if (count % PROGRAMS_PER_FILE === 0) {
    starts.push(observed.length);
  }

  sequence("Stack");
  sequence("Queue");
  listProgram();
  collections();
  nearestBounds();
  graph();
  trie();
  wordMatcher();
  typedMap();
  matrix();
  disjointSet();
  dictionary();
  network();
  rangeTrees();
  bits();
}

const names =
  "Bits, Dictionary, DisjointSet, FenwickTree, Graph, Heap, List, Matrix, OrderedSet, Queue, SegmentTree, Stack, Trie, TypedMap, WordMatcher, compareBigInts, compareNumbers, compareStrings, distancesFrom, findCycle, reverseOrder, shortestPath, stronglyConnectedComponents, topologicalSort";

const helpers = `
let turn = 0;
const either = <First, Second>(first: First, second: Second): First | Second => ((turn += 1) % 2 === 0 ? first : second);
const pick = <const T extends readonly unknown[]>(...options: T): T[number] => options[(turn += 1) % options.length];
const source = <const Value>(value: Value): Value => value;
const keylessSource = (value: object): {} => value;
const objectSource = (value: object): object => value;
const firstOf = <First, Second>(first: First, _second: Second): First | Second => first;
const openGraphSource = (value: Record<string, readonly string[]>): Record<string, readonly string[]> => value;
const openMapSource = (value: Record<string, number>): Record<string, number> => value;
const templateKey = (value: \`id\${number}\`): \`id\${number}\` => value;
const numberKey = (value: \`\${number}\`): \`\${number}\` => value;
const templateMixedKey = (): \`id\${number}\` | "other" => "other";
const templateFull = { id1: 1, other: "text" };
const templateRecord = (): Record<\`id\${number}\`, number> => templateFull;
const numericFull = { 1: 1, "01": "text" };
const numericRecord = (): Record<number, number> => numericFull;
const inheritedRecord = (): { toString(): string } => ({});
const ownToStringRecord = (): { toString: () => "x" } => ({ toString: () => "x" });
function widen(value: number): number;
function widen(value: string): string;
function widen(value: bigint): bigint;
function widen(value: number | string | bigint): number | string | bigint { return value; }
const untyped = (value: unknown): any => value;
type Brand<T> = T & { readonly brand?: "id" };
function brand(value: number): Brand<number>;
function brand(value: string): Brand<string>;
function brand(value: bigint): Brand<bigint>;
function brand(value: number | string | bigint): Brand<number> | Brand<string> | Brand<bigint> { return value; }
type BitsWord<B> = B extends Bits<infer W> ? W : never;
type AnyWord = BitsWord<Bits>;
const mixBits = <WA extends AnyWord, WB extends AnyWord>(first: Bits<WA>, second: Bits<WB>): Bits<WA | WB> => ((turn += 1) % 2 === 0 ? first : second);
const numericPrefix = (): \`\${number}\` => pick("-1", "0.5", "123");
const bigintPrefix = (): \`\${bigint}\` => pick("-1", "123");
const booleanPrefix = (): \`\${boolean}\` => pick("true", "false");
const aNumberPrefix = (): \`a\${number}\` => pick("a1", "a12");
const numberOrXPrefix = (): \`\${number}\` | \`x\${string}\` => pick("-1", "x");
const xOrYPrefix = (): \`x\${string}\` | \`y\${string}\` => pick("x", "y");
export const guardStackPeek = (value: Stack<readonly (number | string)[]>): number | string | undefined => {
  if (value.isNonEmpty()) { return value.peek(); }
  return undefined;
};
export const guardStackPop = (value: Stack<readonly (number | string)[]>): number | string | undefined => {
  if (value.isNonEmpty()) { return value.pop()[0]; }
  return undefined;
};
export const guardQueuePeek = (value: Queue<readonly (number | string)[]>): number | string | undefined => {
  if (value.isNonEmpty()) { return value.peek(); }
  return undefined;
};
export const guardQueuePop = (value: Queue<readonly (number | string)[]>): number | string | undefined => {
  if (value.isNonEmpty()) { return value.dequeue()[0]; }
  return undefined;
};
export const guardBitsWith = (value: Bits, index: number): Bits => {
  if (Bits.isIndex(index)) { return value.with(index); }
  return value;
};
export const guardBitsHas = (value: Bits, index: number): boolean => {
  if (Bits.isIndex(index)) { return value.has(index); }
  return false;
};
export const guardBitsOf = (index: number): Bits => {
  if (Bits.isIndex(index)) { return Bits.of(index); }
  return Bits.empty();
};
export const guardListPop = (value: List<readonly (number | string)[]>): number | string | undefined => {
  if (value.isNonEmpty()) { return value.pop()[0]; }
  return undefined;
};
export const guardGraphReach = <A extends Readonly<Record<string, readonly string[]>>>(
  value: Graph<A>,
  name: string,
  target: keyof A & string
): boolean => {
  if (value.hasVertex(name)) { return value.canReach(name, target); }
  return false;
};
type MapFields = Readonly<Record<"a" | "b" | "c", unknown>>;
export const guardMapGet = (value: TypedMap<MapFields>, key: string): boolean => {
  if (value.hasKey(key)) { return value.get(key) !== undefined; }
  return false;
};
export const guardMatrixGet1 = (value: Matrix<1, 1>, row: number, column: number): boolean => {
  if (value.hasRow(row) && value.hasCol(column)) { return value.get(row, column) !== undefined; }
  return false;
};
export const guardMatrixGet2 = (value: Matrix<2, 2>, row: number, column: number): boolean => {
  if (value.hasRow(row) && value.hasCol(column)) { return value.get(row, column) !== undefined; }
  return false;
};
export const guardMatrixGet3 = (value: Matrix<3, 3>, row: number, column: number): boolean => {
  if (value.hasRow(row) && value.hasCol(column)) { return value.get(row, column) !== undefined; }
  return false;
};
export const guardTrieHasWord = <Words extends string, Known extends string, Sorted extends readonly string[]>(
  value: Trie<Words, Known, Sorted>,
  text: string
): boolean => {
  if (value.hasWord(text)) { return value.has(text); }
  return false;
};
export const guardFenwickGet1 = (value: FenwickTree<1>, index: number): number | undefined => {
  if (value.hasIndex(index)) { return value.get(index); }
  return undefined;
};
export const guardFenwickGet2 = (value: FenwickTree<2>, index: number): number | undefined => {
  if (value.hasIndex(index)) { return value.get(index); }
  return undefined;
};
export const guardFenwickGet3 = (value: FenwickTree<3>, index: number): number | undefined => {
  if (value.hasIndex(index)) { return value.get(index); }
  return undefined;
};
export const guardSegmentGet1 = (value: SegmentTree<number, 1>, index: number): number | undefined => {
  if (value.hasIndex(index)) { return value.get(index); }
  return undefined;
};
export const guardSegmentGet2 = (value: SegmentTree<number, 2>, index: number): number | undefined => {
  if (value.hasIndex(index)) { return value.get(index); }
  return undefined;
};
export const guardSegmentGet3 = (value: SegmentTree<number, 3>, index: number): number | undefined => {
  if (value.hasIndex(index)) { return value.get(index); }
  return undefined;
};
`;

/** Runs as its own process and writes one literal for each value. Negative zero has the type 0. */
const report = `
const literal = (value) =>
  Array.isArray(value) ? "[" + value.map(literal).join(", ") + "]" : typeof value === "bigint" ? String(value) + "n" : value === undefined ? "undefined" : JSON.stringify(value === 0 ? 0 : value);
for (let part = 0; part < ${starts.length}; part += 1) {
  const values = await import("./program-" + part + ".ts");
  const lines = Object.entries(values).filter(([name]) => name.startsWith("v")).map(([name, value]) => "export const " + name + ": typeof program." + name + " = " + literal(value) + ";");
  writeFileSync(new URL("checks-" + part + ".ts", import.meta.url), ['import type * as program from "./program-' + part + '.ts";', ...lines, ""].join("\\n"));
}
`;

FileSystem.mkdirSync(directory, { recursive: true });

for (const [part, start] of starts.entries()) {
  const lines = observed.slice(start, starts[part + 1]);

  FileSystem.writeFileSync(
    `${directory}/program-${part}.ts`,
    `import { ${names} } from "../../../dist/index.js";\nimport { minimumSpanningForest, shortestDistances } from "../../../dist/network.js";${helpers}${lines.join("\n")}\n`
  );
}

FileSystem.writeFileSync(
  `${directory}/report.mjs`,
  `import { writeFileSync } from "node:fs";${report}`
);

FileSystem.writeFileSync(
  `${directory}/tsconfig.json`,
  JSON.stringify({
    extends: "../../../tsconfig.dist.json",
    compilerOptions: { isolatedDeclarations: false, declaration: false },
    // Name the files, so that a longer earlier run leaves nothing to check again.
    files: starts.map((_, part) => `checks-${part}.ts`),
    include: [],
  })
);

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

const diagnostics = configDiagnostics(`${directory}/tsconfig.json`);

for (const diagnostic of diagnostics) {
  process.stderr.write(`${formatCompilerDiagnostic(diagnostic)}\n`);
}

if (diagnostics.length > 0) {
  process.exitCode = 1;
}
