// oxlint-disable eslint/complexity -- These verifiers parse each visible shape and its edge cases explicitly.
import stringWidth from "string-width";

import { Matrix } from "../../src/entries/matrix";
import type { Matrix as MatrixType } from "../../src/entries/matrix";
import { Graph } from "../../src/persistent/graph";

export interface DrawingCase {
  readonly expression: string;
  readonly check: (drawing: string) => string | null;
}

const itemLimit = 8;
const drawingWidth = 70;

const linesOf = (drawing: string): string[] => drawing.split("\n");

const widthProblem = (drawing: string): string | null => {
  const wide = linesOf(drawing).find((line) => stringWidth(line) > drawingWidth);

  return wide === undefined ? null : `line wider than ${drawingWidth}: ${JSON.stringify(wide)}`;
};

const linesCheck =
  (expected: readonly string[]) =>
  (drawing: string): string | null => {
    const width = widthProblem(drawing);

    if (width !== null) {
      return width;
    }

    const actual = linesOf(drawing);

    if (actual.length !== expected.length) {
      return `expected ${expected.length} lines, received ${actual.length}: ${JSON.stringify(drawing)}`;
    }

    for (const [index, line] of expected.entries()) {
      if (actual[index] !== line) {
        return `line ${index} expected ${JSON.stringify(line)}, received ${JSON.stringify(actual[index])}`;
      }
    }

    return null;
  };

const matchesDisplay = (actual: string, expected: string): boolean => {
  if (actual === expected) {
    return true;
  }

  return actual.endsWith("…") && expected.startsWith(actual.slice(0, -1));
};

const sameStrings = (
  label: string,
  actual: readonly string[],
  expected: readonly string[]
): string | null => {
  if (actual.length !== expected.length) {
    return `${label}: expected ${expected.length} ${JSON.stringify(expected)}, received ${actual.length} ${JSON.stringify(actual)}`;
  }

  for (const [index, item] of expected.entries()) {
    const received = actual[index];

    if (received === undefined || !matchesDisplay(received, item)) {
      return `${label}: item ${index} expected ${JSON.stringify(item)}, received ${JSON.stringify(received)}`;
    }
  }

  return null;
};

const sameSet = (
  label: string,
  actual: readonly string[],
  expected: readonly string[]
): string | null => {
  const left = actual.toSorted();
  const right = expected.toSorted();

  if (left.length !== right.length) {
    return `${label}: expected ${right.length} ${JSON.stringify(right)}, received ${left.length} ${JSON.stringify(left)}`;
  }

  for (const [index, item] of right.entries()) {
    if (left[index] !== item) {
      return `${label}: expected ${JSON.stringify(right)}, received ${JSON.stringify(left)}`;
    }
  }

  return null;
};

interface Random {
  readonly int: (minimum: number, maximum: number) => number;
  readonly next: () => number;
  readonly sample: <T>(values: readonly T[]) => T;
}

const createRandom = (seed: number): Random => {
  let state = seed;

  const roll = (): number => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;

    return state / 4_294_967_296;
  };

  return {
    next: roll,
    int: (minimum, maximum) => minimum + Math.floor(roll() * (maximum - minimum + 1)),
    sample: (values) => {
      const value = values[Math.floor(roll() * values.length)];

      if (value === undefined) {
        throw new Error("Cannot sample an empty array");
      }

      return value;
    },
  };
};

type LiteralValue = number | string | boolean | bigint;

const literalText = (value: LiteralValue): string => {
  if (typeof value === "string") {
    return JSON.stringify(value);
  }

  if (typeof value === "bigint") {
    return `${value}n`;
  }

  return String(value);
};

const valueDisplay = (value: LiteralValue): string => {
  if (typeof value === "string") {
    return JSON.stringify(value);
  }

  if (typeof value === "bigint") {
    return `${value}n`;
  }

  return String(value);
};

const createLiteral = (random: Random): LiteralValue => {
  const kind = random.int(0, 3);

  if (kind === 0) {
    return random.int(-9, 9);
  }

  if (kind === 1) {
    return random.sample(["a", "red", "hello", "界", "😀", "x-1"]);
  }

  if (kind === 2) {
    return random.int(0, 1) === 0;
  }

  return BigInt(random.int(-5, 5));
};

const extraLine = (
  lines: readonly string[]
): { readonly more: number; readonly rest: readonly string[] } => {
  const last = lines.at(-1);

  if (last === undefined) {
    return { more: 0, rest: lines };
  }

  const match = /^ +… (?<more>\d+) more$/u.exec(last);
  const more = match?.groups?.["more"];

  if (more === undefined) {
    return { more: 0, rest: lines };
  }

  return { more: Number(more), rest: lines.slice(0, -1) };
};

const checkStack =
  (items: readonly LiteralValue[]) =>
  (drawing: string): string | null => {
    const width = widthProblem(drawing);

    if (width !== null) {
      return width;
    }

    const lines = linesOf(drawing);

    if (lines[0] !== "Stack, last in is first out:") {
      return `unexpected stack title ${JSON.stringify(lines[0])}`;
    }

    const shown = items.slice(-itemLimit);
    const expected = shown.toReversed().map((value) => valueDisplay(value));
    const labels: string[] = [];

    for (const line of lines.slice(1)) {
      if (/^ +… \d+ more$/u.test(line) || line.includes("└")) {
        continue;
      }

      if (line.includes("│")) {
        const first = line.indexOf("│");
        const last = line.lastIndexOf("│");

        if (first === last) {
          return `malformed stack line ${JSON.stringify(line)}`;
        }

        const label = line.slice(first + 1, last).trim();

        if (label.length > 0) {
          labels.push(label);
        }
      }
    }

    const labelProblem = sameStrings("stack labels", labels, expected);

    if (labelProblem !== null) {
      return labelProblem;
    }

    const { more } = extraLine(lines);

    return more === items.length - shown.length
      ? null
      : `stack more expected ${items.length - shown.length}, received ${more}`;
  };

const checkQueue =
  (items: readonly LiteralValue[]) =>
  (drawing: string): string | null => {
    const width = widthProblem(drawing);

    if (width !== null) {
      return width;
    }

    const lines = linesOf(drawing);

    if (lines[0] !== "Queue:") {
      return `unexpected queue title ${JSON.stringify(lines[0])}`;
    }

    const outLine = lines.find((line) => line.includes("out ←"));

    if (outLine === undefined) {
      return "missing queue out line";
    }

    const start = outLine.indexOf("out ←") + "out ←".length;
    const end = outLine.indexOf("← in");
    const body = outLine.slice(start, end).trim();
    const labels = body.length === 0 ? [] : body.split("  │  ");
    const shown = items.slice(0, itemLimit);
    const expected = shown.map((value) => valueDisplay(value));
    const labelProblem = sameStrings("queue labels", labels, expected);

    if (labelProblem !== null) {
      return labelProblem;
    }

    const { more } = extraLine(lines);

    return more === items.length - shown.length
      ? null
      : `queue more expected ${items.length - shown.length}, received ${more}`;
  };

const checkList =
  (items: readonly LiteralValue[]) =>
  (drawing: string): string | null => {
    const width = widthProblem(drawing);

    if (width !== null) {
      return width;
    }

    const lines = linesOf(drawing);

    if (lines[0] !== "List:") {
      return `unexpected list title ${JSON.stringify(lines[0])}`;
    }

    const shown = items.slice(0, itemLimit);
    const expected = shown.map((value) => valueDisplay(value));
    const middle = lines.find((line) => line.trimStart().startsWith("│"));

    if (expected.length === 0) {
      if (middle !== undefined || lines.length > 2) {
        return `unexpected list rows for empty list: ${JSON.stringify(drawing)}`;
      }
    } else {
      if (middle === undefined) {
        return "missing list row";
      }

      const first = middle.indexOf("│");
      const last = middle.lastIndexOf("│");

      const cells = middle
        .slice(first + 1, last)
        .split("│")
        .map((cell) => cell.trim());

      const cellProblem = sameStrings("list cells", cells, expected);

      if (cellProblem !== null) {
        return cellProblem;
      }
    }

    const { more } = extraLine(lines);

    return more === items.length - shown.length
      ? null
      : `list more expected ${items.length - shown.length}, received ${more}`;
  };

const checkOrderedSet =
  (items: readonly number[], descending: boolean) =>
  (drawing: string): string | null => {
    const width = widthProblem(drawing);

    if (width !== null) {
      return width;
    }

    const lines = linesOf(drawing);
    const title = descending ? "OrderedSet, largest first:" : "OrderedSet, smallest first:";

    if (lines[0] !== title) {
      return `unexpected ordered set title ${JSON.stringify(lines[0])}`;
    }

    const unique = [...new Set(items)].toSorted((left, right) =>
      descending ? right - left : left - right
    );

    const shown = unique.slice(0, itemLimit);
    const expected = shown.map(String);
    const middle = lines.find((line) => line.trimStart().startsWith("│"));

    if (expected.length === 0) {
      if (middle !== undefined) {
        return "unexpected ordered set rows for empty set";
      }
    } else {
      if (middle === undefined) {
        return "missing ordered set row";
      }

      const first = middle.indexOf("│");
      const last = middle.lastIndexOf("│");

      const cells = middle
        .slice(first + 1, last)
        .split("│")
        .map((cell) => cell.trim());

      const cellProblem = sameStrings("ordered set cells", cells, expected);

      if (cellProblem !== null) {
        return cellProblem;
      }
    }

    const { more } = extraLine(lines);

    return more === unique.length - shown.length
      ? null
      : `ordered set more expected ${unique.length - shown.length}, received ${more}`;
  };

const checkHeap =
  (items: readonly number[], descending: boolean) =>
  (drawing: string): string | null => {
    const width = widthProblem(drawing);

    if (width !== null) {
      return width;
    }

    const lines = linesOf(drawing);
    const title = descending ? "Heap, largest first:" : "Heap, smallest first:";

    if (lines[0] !== title) {
      return `unexpected heap title ${JSON.stringify(lines[0])}`;
    }

    const sorted = items.toSorted((left, right) => (descending ? right - left : left - right));
    const shown = sorted.slice(0, itemLimit);
    const expected = shown.map(String);
    const { more, rest } = extraLine(lines.slice(1));
    const labels: string[] = [];

    for (const line of rest) {
      if (/[┌┴┐─│]/u.test(line)) {
        continue;
      }

      const tokens = line
        .trim()
        .split(/\s+/u)
        .filter((token) => token.length > 0);

      labels.push(...tokens);
    }

    const labelProblem = sameStrings("heap labels", labels, expected);

    if (labelProblem !== null) {
      return labelProblem;
    }

    return more === sorted.length - shown.length
      ? null
      : `heap more expected ${sorted.length - shown.length}, received ${more}`;
  };

const checkTypedMap =
  (entries: readonly (readonly [string, LiteralValue])[]) =>
  (drawing: string): string | null => {
    const width = widthProblem(drawing);

    if (width !== null) {
      return width;
    }

    const lines = linesOf(drawing);
    const shown = entries.slice(0, itemLimit);

    if (shown.length === 0) {
      return linesCheck(["TypedMap, holds unknown under unknown keys:"])(drawing);
    }

    if (lines[0] !== "TypedMap:") {
      return `unexpected typed map title ${JSON.stringify(lines[0])}`;
    }

    const { more, rest } = extraLine(lines.slice(1));
    const expected = shown.map(([name, value]) => `${name} │ ${valueDisplay(value)}`);

    if (rest.length !== expected.length) {
      return `typed map expected ${expected.length} rows, received ${rest.length}: ${JSON.stringify(drawing)}`;
    }

    for (const [index, line] of rest.entries()) {
      if (!line.startsWith("  ")) {
        return `typed map row missing indent ${JSON.stringify(line)}`;
      }

      const row = line.slice(2);
      const separator = row.indexOf(" │ ");

      if (separator === -1) {
        return `typed map row missing separator ${JSON.stringify(line)}`;
      }

      const name = row.slice(0, separator).trimEnd();
      const value = row.slice(separator + 3);
      const wanted = expected[index];
      const actual = `${name} │ ${value}`;

      if (actual !== wanted) {
        return `typed map row ${index} expected ${JSON.stringify(wanted)}, received ${JSON.stringify(actual)}`;
      }
    }

    return more === entries.length - shown.length
      ? null
      : `typed map more expected ${entries.length - shown.length}, received ${more}`;
  };

const checkTrie =
  (words: readonly string[]) =>
  (drawing: string): string | null => {
    const width = widthProblem(drawing);

    if (width !== null) {
      return width;
    }

    const lines = linesOf(drawing);
    const title = "Trie (· marks the end of a word):";

    if (lines[0] !== title) {
      return `unexpected trie title ${JSON.stringify(lines[0])}`;
    }

    if (lines.some((line) => line.startsWith("  may also hold "))) {
      return "unexpected may also hold line";
    }

    const unique = [...new Set(words)].toSorted();
    const shown = unique.slice(0, itemLimit);
    const { more, rest } = extraLine(lines.slice(1));
    const observed: string[] = [];
    let rootSegment = "";
    let haveRoot = false;
    const childSegments: string[] = [];

    for (const line of rest) {
      if (!line.startsWith("  ")) {
        return `trie line missing translation: ${JSON.stringify(line)}`;
      }

      const body = line.slice(2);
      const edgeMatch = /^(?<prefix>(?:│  |   )*)(?:├─ |└─ )(?<label>.*)$/u.exec(body);
      const prefix = edgeMatch?.groups?.["prefix"];
      const label = edgeMatch?.groups?.["label"];

      if (prefix === undefined || label === undefined) {
        if (body.startsWith("│") || body.startsWith("├") || body.startsWith("└")) {
          return `malformed trie edge line ${JSON.stringify(line)}`;
        }

        if (haveRoot) {
          return "duplicate trie root line";
        }

        const wordEnd = body.endsWith("·");
        rootSegment = wordEnd ? body.slice(0, -1) : body;
        haveRoot = true;

        if (wordEnd) {
          observed.push(rootSegment);
        }

        continue;
      }

      const depth = prefix.length / 3;
      const wordEnd = label.endsWith("·");
      const segment = wordEnd ? label.slice(0, -1) : label;
      const parent = haveRoot ? rootSegment : "";

      childSegments.length = depth;
      childSegments.push(segment);

      if (wordEnd) {
        observed.push(`${parent}${childSegments.join("")}`);
      }
    }

    const wordProblem = sameSet("trie words", observed, shown);

    if (wordProblem !== null) {
      return wordProblem;
    }

    return more === unique.length - shown.length
      ? null
      : `trie more expected ${unique.length - shown.length}, received ${more}`;
  };

const formatBitIndexes = (indexes: readonly number[]): string => {
  const shown = indexes.slice(0, 8);
  const text = shown.join(", ");

  return indexes.length > shown.length ? `${text}, … ${indexes.length - shown.length} more` : text;
};

const checkBits =
  (indexes: readonly number[]) =>
  (drawing: string): string | null => {
    const unique = [...new Set(indexes)].toSorted((left, right) => left - right);
    const expected = ["Bits:"];

    if (unique.length > 0) {
      expected.push(`  on: ${formatBitIndexes(unique)}`);
    }

    if (unique.length < 32) {
      expected.push(`  off: the other ${32 - unique.length}`);
    }

    return linesCheck(expected)(drawing);
  };

const checkMutable =
  (kind: "MutableStack" | "MutableQueue", itemType: string) =>
  (drawing: string): string | null => {
    const heading = `${kind}, holds ${itemType}:`;

    const expected =
      kind === "MutableStack"
        ? [heading, "   push ↓  ↑ pop", "     │         │", "     └─────────┘"]
        : [heading, "         ┌─────────┐", "  out ←               ← in", "         └─────────┘"];

    return linesCheck(expected)(drawing);
  };

const checkMatrix =
  (runtime: MatrixType) =>
  (drawing: string): string | null => {
    const width = widthProblem(drawing);

    if (width !== null) {
      return width;
    }

    const lines = linesOf(drawing);
    const { cols, rows } = runtime;
    const title = `Matrix ${rows} × ${cols}:`;

    if (lines[0] !== title) {
      return `unexpected matrix title ${JSON.stringify(lines[0])}`;
    }

    const shownRows = Math.min(rows, itemLimit);
    const shownCols = Math.min(cols, itemLimit);

    const cellAt = (row: number, column: number): string => {
      const value = runtime.tryGet(row, column);

      if (value === undefined) {
        return "·";
      }

      return Object.is(value, -0) ? "-0" : String(value);
    };

    const expectedCells = Array.from({ length: shownRows }, (_shownRow, row) =>
      Array.from({ length: shownCols }, (_shownColumn, column) => cellAt(row, column))
    );

    const offset = 1;
    let expectedLength = 1 + 1 + shownRows + 1;

    if (rows > itemLimit || cols > itemLimit) {
      expectedLength += 1;
    }

    if (lines.length !== expectedLength) {
      return `matrix expected ${expectedLength} lines, received ${lines.length}: ${JSON.stringify(drawing)}`;
    }

    const [, top] = lines;

    if (top === undefined || !top.startsWith("  ┌")) {
      return `matrix missing top border ${JSON.stringify(top)}`;
    }

    for (const [rowIndex, expectedRow] of expectedCells.entries()) {
      const line = lines[offset + 1 + rowIndex] ?? "";

      if (!line.startsWith("  │ ") || !line.endsWith(" │")) {
        return `matrix malformed row ${JSON.stringify(line)}`;
      }

      const middle = line.slice(4, -2);
      const cells = middle.length === 0 ? [] : middle.trim().split(/ {2,}/u);
      const cellProblem = sameStrings(`matrix row ${rowIndex}`, cells, expectedRow);

      if (cellProblem !== null) {
        return cellProblem;
      }
    }

    const bottomIndex = offset + 1 + shownRows;

    const bottom = lines[bottomIndex];

    if (bottom === undefined || !bottom.startsWith("  └")) {
      return `matrix missing bottom border ${JSON.stringify(bottom)}`;
    }

    if (rows > itemLimit || cols > itemLimit) {
      const total = lines[bottomIndex + 1];

      if (total !== `  … ${rows} × ${cols} in total`) {
        return `matrix expected total line, received ${JSON.stringify(total)}`;
      }
    }

    return null;
  };

const parseGraphList = (
  lines: readonly string[],
  vertices: readonly string[],
  neighbors: (name: string) => readonly string[]
): string | null => {
  if (lines[0] !== "Graph:") {
    return `unexpected graph title ${JSON.stringify(lines[0])}`;
  }

  const { more, rest } = extraLine(lines.slice(1));
  const shown = vertices.slice(0, itemLimit);
  const expectedMore = vertices.length - shown.length;

  if (more !== expectedMore) {
    return `graph vertices more expected ${expectedMore}, received ${more}`;
  }

  if (rest.length !== shown.length) {
    return `graph expected ${shown.length} vertices, received ${rest.length}: ${JSON.stringify(lines)}`;
  }

  for (const [index, vertex] of shown.entries()) {
    const line = rest[index] ?? "";

    if (!line.startsWith("  ")) {
      return `graph vertex missing indent ${JSON.stringify(line)}`;
    }

    const body = line.slice(2);
    const arrow = body.indexOf(" → ");
    const name = arrow === -1 ? body : body.slice(0, arrow);
    const targetsText = arrow === -1 ? undefined : body.slice(arrow + 3);
    const allTargets = neighbors(vertex);
    const expectedTargets = allTargets.slice(0, itemLimit).map(String);
    const expectedMoreTargets = allTargets.length - expectedTargets.length;

    if (name !== vertex) {
      return `graph vertex ${index} expected ${JSON.stringify(vertex)}, received ${JSON.stringify(name)}`;
    }

    if (targetsText === undefined) {
      if (expectedTargets.length > 0) {
        return `graph vertex ${JSON.stringify(vertex)} missing targets ${JSON.stringify(expectedTargets)}`;
      }

      continue;
    }

    let targetsPart = targetsText;
    let moreTargets = 0;
    const counted = /, … (?<more>\d+) more$/u.exec(targetsPart);
    const countedMore = counted?.groups?.["more"];

    if (counted !== null && countedMore !== undefined) {
      moreTargets = Number(countedMore);
      targetsPart = targetsPart.slice(0, counted.index);
    } else if (targetsPart.endsWith(", …")) {
      return `graph vertex ${JSON.stringify(vertex)} has an uncounted ellipsis`;
    }

    const targets = targetsPart.length === 0 ? [] : targetsPart.split(", ");
    const targetProblem = sameStrings(`graph vertex ${vertex} targets`, targets, expectedTargets);

    if (targetProblem !== null) {
      return targetProblem;
    }

    if (moreTargets !== expectedMoreTargets) {
      return `graph vertex ${JSON.stringify(vertex)} more targets expected ${expectedMoreTargets}, received ${moreTargets}`;
    }
  }

  return null;
};

const parseGraphPicture = (
  lines: readonly string[],
  vertices: readonly string[],
  adjacency: ReadonlyMap<string, readonly string[]>
): string | null => {
  if (lines[0] !== "Graph:") {
    return `unexpected graph title ${JSON.stringify(lines[0])}`;
  }

  const middle = lines.find((line) => line.includes("│"));
  const edges: string[] = [];

  if (middle === undefined) {
    return "graph picture missing boxes";
  }

  const boxes = [...middle.matchAll(/│ (?<label>[^│]+) │/gu)].map((match) =>
    (match.groups?.["label"] ?? "").trim()
  );

  const connectors = [...middle.matchAll(/(?<connector>→|⇄)/gu)].map(
    (match) => match.groups?.["connector"] ?? ""
  );

  for (const [index, connector] of connectors.entries()) {
    const from = boxes[index];
    const to = boxes[index + 1];

    if (from === undefined || to === undefined) {
      return `graph picture malformed connectors ${JSON.stringify(middle)}`;
    }

    edges.push(`${from} → ${to}`);

    if (connector === "⇄") {
      edges.push(`${to} → ${from}`);
    }
  }

  const alsoLine = lines.find((line) => line.startsWith("  also: "));

  if (alsoLine !== undefined) {
    const also = alsoLine.slice("  also: ".length);

    if (also.length > 0) {
      edges.push(...also.split(", "));
    }
  }

  const allEdges: string[] = [];

  for (const vertex of vertices) {
    for (const target of adjacency.get(vertex) ?? []) {
      allEdges.push(`${vertex} → ${target}`);
    }
  }

  const edgeProblem = sameSet("graph picture edges", edges, allEdges);

  if (edgeProblem !== null) {
    return edgeProblem;
  }

  const connected = new Set<string>();

  for (const vertex of vertices) {
    if ((adjacency.get(vertex) ?? []).length > 0) {
      connected.add(vertex);
    }

    for (const target of adjacency.get(vertex) ?? []) {
      connected.add(target);
    }
  }

  const expectedUnconnected = vertices.filter((vertex) => !connected.has(vertex));
  const unconnectedLine = lines.find((line) => line.startsWith("  unconnected: "));

  const actualUnconnected =
    unconnectedLine === undefined
      ? []
      : unconnectedLine
          .slice("  unconnected: ".length)
          .split(", ")
          .filter((name) => name.length > 0);

  const unconnectedProblem = sameSet("graph unconnected", actualUnconnected, expectedUnconnected);

  return unconnectedProblem;
};

const checkGraph =
  (vertices: readonly string[], adjacency: ReadonlyMap<string, readonly string[]>) =>
  (drawing: string): string | null => {
    const width = widthProblem(drawing);

    if (width !== null) {
      return width;
    }

    const lines = linesOf(drawing);

    if (vertices.length === 0) {
      return linesCheck(["Graph, holds unknown:"])(drawing);
    }

    const isPicture = lines.some((line) => line.startsWith("  ┌") && line.includes("┐"));

    return isPicture
      ? parseGraphPicture(lines, vertices, adjacency)
      : parseGraphList(lines, vertices, (name) => adjacency.get(name) ?? []);
  };

const sequenceCheck = (
  name: "Stack" | "Queue" | "List",
  items: readonly LiteralValue[]
): ((drawing: string) => string | null) => {
  if (name === "Stack") {
    return checkStack(items);
  }

  if (name === "Queue") {
    return checkQueue(items);
  }

  return checkList(items);
};

const createSequenceCases = (
  random: Random,
  name: "Stack" | "Queue" | "List",
  count: number
): DrawingCase[] =>
  Array.from({ length: count }, () => {
    const length = random.int(0, 12);
    const items = Array.from({ length }, () => createLiteral(random));
    const expression = `${name}.of(${items.map((item) => literalText(item)).join(", ")})`;

    return { expression, check: sequenceCheck(name, items) };
  });

const heapExpression = (items: readonly number[], descending: boolean): string => {
  if (items.length === 0) {
    return descending ? "Heap.empty(reverseOrder(compareNumbers))" : "Heap.empty(compareNumbers)";
  }

  if (descending) {
    return `Heap.from([${items.join(", ")}], reverseOrder(compareNumbers))`;
  }

  return `Heap.of(${items.join(", ")})`;
};

const createHeapCases = (random: Random, count: number): DrawingCase[] =>
  Array.from({ length: count }, () => {
    const length = random.int(0, 12);
    const descending = random.int(0, 1) === 1;
    const items = Array.from({ length }, () => random.int(-9, 9));
    const expression = heapExpression(items, descending);

    return { expression, check: checkHeap(items, descending) };
  });

const createOrderedSetCases = (random: Random, count: number): DrawingCase[] =>
  Array.from({ length: count }, () => {
    const length = random.int(0, 12);
    const descending = random.int(0, 1) === 1;
    const items = Array.from({ length }, () => random.int(-9, 9));

    const expression = descending
      ? `OrderedSet.from([${items.join(", ")}], reverseOrder(compareNumbers))`
      : `OrderedSet.from([${items.join(", ")}], compareNumbers)`;

    return { expression, check: checkOrderedSet(items, descending) };
  });

const createBitsCases = (random: Random, count: number): DrawingCase[] =>
  Array.from({ length: count }, () => {
    const selected = new Set<number>();
    const size = random.int(0, 32);

    while (selected.size < size) {
      selected.add(random.int(0, 31));
    }

    const indexes = [...selected].toSorted((left, right) => left - right);
    const expression = `Bits.of(${indexes.join(", ")})`;

    return { expression, check: checkBits(indexes) };
  });

const mapKeys = [
  "a",
  "bb",
  "name",
  "age",
  "total",
  "city",
  "id",
  "x1",
  "score",
  "flag",
  "kind",
  "note",
  "z",
  "m",
];

const createTypedMapCases = (random: Random, count: number): DrawingCase[] =>
  Array.from({ length: count }, () => {
    const length = random.int(0, mapKeys.length);
    const keys = [...mapKeys];

    for (let index = keys.length - 1; index > 0; index -= 1) {
      const other = random.int(0, index);
      const value = keys[index];

      if (value !== undefined && keys[other] !== undefined) {
        keys[index] = keys[other];
        keys[other] = value;
      }
    }

    const entries = keys
      .slice(0, length)
      .map((key): readonly [string, LiteralValue] => [key, createLiteral(random)]);

    const expression = `TypedMap.of({ ${entries
      .map(([key, value]) => `${JSON.stringify(key)}: ${literalText(value)}`)
      .join(", ")} })`;

    return { expression, check: checkTypedMap(entries) };
  });

const createTrieCases = (random: Random, count: number): DrawingCase[] =>
  Array.from({ length: count }, () => {
    const length = random.int(0, 12);
    const words: string[] = [];
    const alphabet = ["a", "b", "c", "x", "界"];

    for (let index = 0; index < length; index += 1) {
      const wordLength = random.int(1, 5);
      let word = "";

      for (let position = 0; position < wordLength; position += 1) {
        word += random.sample(alphabet);
      }

      if (random.int(0, 15) === 0) {
        word = "";
      }

      words.push(word);
    }

    const expression = `Trie.of(${words.map((word) => JSON.stringify(word)).join(", ")})`;

    return { expression, check: checkTrie(words) };
  });

const createGraphCases = (random: Random, count: number): DrawingCase[] =>
  Array.from({ length: count }, () => {
    const vertexCount = random.int(0, 10);
    const vertices = Array.from({ length: vertexCount }, (_, index) => `v${index}`);
    const adjacency = new Map<string, readonly string[]>();

    for (const vertex of vertices) {
      const targetCount = vertexCount === 0 ? 0 : random.int(0, Math.min(10, vertexCount + 2));
      const targets = Array.from({ length: targetCount }, () => random.sample(vertices));

      adjacency.set(vertex, targets);
    }

    const record = Object.fromEntries(adjacency);
    const expression = `Graph.from(${JSON.stringify(record)})`;
    const runtime = Graph.from(record);
    const runtimeVertices = runtime.vertices();

    const runtimeAdjacency = new Map(
      runtimeVertices.map((vertex) => [vertex, runtime.neighbors(vertex)] as const)
    );

    return { expression, check: checkGraph(runtimeVertices, runtimeAdjacency) };
  });

const createMatrixCases = (random: Random, count: number): DrawingCase[] =>
  Array.from({ length: count }, () => {
    const roll = random.int(0, 24);

    if (roll === 0) {
      const runtime = Matrix.of([]);

      return { expression: "Matrix.of([])", check: checkMatrix(runtime) };
    }

    const large = roll === 1;
    const rowCount = large ? 9 : random.int(1, 3);
    const columnCount = large ? 9 : random.int(1, 3);

    const data = Array.from({ length: rowCount }, () =>
      Array.from({ length: columnCount }, () => random.int(-5, 5))
    );

    const transpose = random.int(0, 2) === 0;

    const expression = transpose
      ? `Matrix.of(${JSON.stringify(data)}).transpose()`
      : `Matrix.of(${JSON.stringify(data)})`;

    const runtime = transpose ? Matrix.of(data).transpose() : Matrix.of(data);

    return { expression, check: checkMatrix(runtime) };
  });

const createMutableCases = (
  random: Random,
  count: number
): { readonly stack: DrawingCase[]; readonly queue: DrawingCase[] } => {
  const itemTypes = ["number", "string", "boolean", "1", '"a"', "2n"];
  const stack: DrawingCase[] = [];
  const queue: DrawingCase[] = [];

  for (let index = 0; index < count; index += 1) {
    const stackType = random.sample(itemTypes);
    const queueType = random.sample(itemTypes);

    stack.push({
      expression: `new MutableStack<${stackType}>()`,
      check: checkMutable("MutableStack", stackType),
    });
    queue.push({
      expression: `new MutableQueue<${queueType}>()`,
      check: checkMutable("MutableQueue", queueType),
    });
  }

  return { stack, queue };
};

export const createRandomDrawingCases = (): readonly DrawingCase[] => {
  const random = createRandom(20_260_101);
  const count = 200;
  const mutable = createMutableCases(random, count);

  return [
    ...createSequenceCases(random, "Stack", count),
    ...createSequenceCases(random, "Queue", count),
    ...createSequenceCases(random, "List", count),
    ...createHeapCases(random, count),
    ...createOrderedSetCases(random, count),
    ...createBitsCases(random, count),
    ...createTypedMapCases(random, count),
    ...createTrieCases(random, count),
    ...createGraphCases(random, count),
    ...createMatrixCases(random, count),
    ...mutable.stack,
    ...mutable.queue,
  ];
};
