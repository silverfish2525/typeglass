export interface Item {
  readonly text: string;
}

export interface GraphVertex {
  readonly name: string;
  readonly targets: readonly string[];
}

interface SequenceItems {
  readonly items: readonly Item[];
  readonly more: number;
}

interface SequenceUnknown {
  readonly itemType: string;
}

export type HeapOrder = "smallest" | "largest";

type StackModel = { readonly kind: "stack"; readonly label?: string } & (
  | SequenceItems
  | SequenceUnknown
);

type QueueModel = { readonly kind: "queue"; readonly label?: string } & (
  | SequenceItems
  | SequenceUnknown
);

type HeapModel = { readonly kind: "heap"; readonly order: HeapOrder } & SequenceItems;

type ListModel = { readonly kind: "list" } & (SequenceItems | SequenceUnknown);

type OrderedSetModel = { readonly kind: "ordered-set"; readonly order: HeapOrder } & (
  | SequenceItems
  | SequenceUnknown
);

type TypedMapModel =
  | {
      readonly kind: "typed-map";
      readonly entries: readonly { readonly name: string; readonly value: string }[];
      readonly more: number;
    }
  | { readonly kind: "typed-map"; readonly itemType: string };

type TrieModel =
  | { readonly kind: "trie"; readonly words: readonly string[]; readonly more: number }
  | {
      readonly kind: "trie";
      readonly words: readonly string[];
      readonly more: number;
      readonly mayAlsoHold: string;
    };

interface BitsModel {
  readonly kind: "bits";
  readonly on: readonly number[];
  readonly offCount: number;
  readonly unknown: readonly number[];
}

type GraphModel =
  | { readonly kind: "graph"; readonly vertices: readonly GraphVertex[]; readonly more: number }
  | { readonly kind: "graph"; readonly itemType: string };

type MatrixModel =
  | {
      readonly kind: "matrix";
      readonly rows: number;
      readonly cols: number;
      readonly cells: readonly (readonly string[])[];
    }
  | {
      readonly kind: "matrix";
      readonly rows: number;
      readonly cols: number;
      readonly sizeOnly: true;
    }
  | {
      readonly kind: "matrix";
      readonly rows: number | null;
      readonly cols: number | null;
      readonly itemType: string;
    };

export type StructureModel =
  | StackModel
  | QueueModel
  | HeapModel
  | GraphModel
  | MatrixModel
  | ListModel
  | OrderedSetModel
  | TypedMapModel
  | TrieModel
  | BitsModel;

const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const widePattern =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6\u{20000}-\u{3FFFD}]/u;

const zeroPattern = /^(?:\p{Mark}|\p{Cf}|\uFE00-\uFE0F|\u20E3)+$/u;

const graphemeWidth = (segment: string): number => {
  if (segment === "\u200D" || zeroPattern.test(segment)) {
    return 0;
  }

  if (widePattern.test(segment) || segment.includes("\u20E3")) {
    return 2;
  }

  let width = 0;

  for (const character of segment) {
    if (!zeroPattern.test(character)) {
      width += 1;
    }
  }

  return width;
};

export const displayWidth = (text: string): number => {
  let width = 0;

  for (const { segment } of graphemeSegmenter.segment(text)) {
    width += graphemeWidth(segment);
  }

  return width;
};

export const escapeText = (text: string): string => text.replaceAll("```", "\\`\\`\\`");

const truncateText = (text: string, limit: number): string => {
  if (displayWidth(text) <= limit) {
    return text;
  }

  const target = Math.max(0, limit - 1);
  let result = "";
  let width = 0;

  for (const { segment } of graphemeSegmenter.segment(text)) {
    const segmentWidth = graphemeWidth(segment);

    if (width + segmentWidth > target) {
      break;
    }

    result += segment;
    width += segmentWidth;
  }

  return `${result}…`;
};

const centerText = (text: string, width: number): string => {
  const remaining = Math.max(0, width - displayWidth(text));
  const left = Math.floor(remaining / 2);

  return `${" ".repeat(left)}${text}${" ".repeat(remaining - left)}`;
};

const formatItem = (item: Item): string => escapeText(truncateText(item.text, 16));

const pushMore = (lines: string[], more: number, indent: string): void => {
  if (more > 0) {
    lines.push(`${indent}… ${more} more`);
  }
};

const placeCentered = (
  entries: readonly { readonly text: string; readonly center: number }[]
): string => {
  let line = "";
  let cursor = 0;

  for (const entry of entries) {
    const start = Math.max(cursor, entry.center - Math.floor(displayWidth(entry.text) / 2));

    line += `${" ".repeat(start - cursor)}${entry.text}`;
    cursor = start + displayWidth(entry.text);
  }

  return line;
};

const renderBoxRow = (
  labels: readonly string[],
  mode: "grid" | "open" | "separate",
  connectors: readonly string[] = []
) => {
  if (mode === "open") {
    const core = labels.join("  │  ");
    const innerWidth = labels.length === 0 ? 9 : displayWidth(core) + 2;

    const border = (left: string, right: string): string =>
      `${left}${"─".repeat(innerWidth)}${right}`;

    return {
      top: border("┌", "┐"),
      middle: labels.length === 0 ? " ".repeat(innerWidth) : ` ${core} `,
      bottom: border("└", "┘"),
      centers: [],
      width: innerWidth + 2,
    };
  }

  if (mode === "separate") {
    const innerWidths = labels.map((label) => displayWidth(label) + 2);

    const box = (label: string, index: number, left: string, right: string): string =>
      left === "│"
        ? `│${centerText(label, innerWidths[index] ?? 0)}│`
        : `${left}${"─".repeat(innerWidths[index] ?? 0)}${right}`;

    const gap = "   ";
    const top = labels.map((label, index) => box(label, index, "┌", "┐")).join(gap);

    const middle = labels
      .map((label, index) =>
        index === 0
          ? box(label, index, "│", "│")
          : `${connectors[index - 1] ?? gap}${box(label, index, "│", "│")}`
      )
      .join("");

    return {
      top,
      middle,
      bottom: labels.map((label, index) => box(label, index, "└", "┘")).join(gap),
      centers: [],
      width: displayWidth(top),
    };
  }

  const slotWidth = Math.max(1, ...labels.map((label) => displayWidth(label))) + 2;
  const segment = "─".repeat(slotWidth);

  return {
    top: `┌${labels.map(() => segment).join("┬")}┐`,
    middle: `│${labels.map((label) => centerText(label, slotWidth)).join("│")}│`,
    bottom: `└${labels.map(() => segment).join("┴")}┘`,
    centers: labels.map((_, index) => 1 + Math.floor(slotWidth / 2) + index * (slotWidth + 1)),
    width: 1 + labels.length * (slotWidth + 1),
  };
};

const gridBoxLines = (
  labels: readonly string[],
  baseIndent: string,
  withIndexes: boolean
): string[] => {
  const row = renderBoxRow(labels, "grid");

  const lines = [
    `${baseIndent}${row.top}`,
    `${baseIndent}${row.middle}`,
    `${baseIndent}${row.bottom}`,
  ];

  if (withIndexes) {
    lines.push(
      placeCentered(
        labels.map((_, index) => ({
          text: String(index),
          center: baseIndent.length + (row.centers[index] ?? 0),
        }))
      )
    );
  }

  return lines;
};

const emptyBoxLines = (baseIndent: string): string[] => gridBoxLines([""], baseIndent, false);

const drawStack = (model: StackModel): string => {
  const lines: string[] = [];
  const name = model.label ?? "Stack";
  const hasItems = "items" in model;
  const items = hasItems ? model.items.map(formatItem) : [];
  const more = hasItems ? model.more : 0;

  lines.push(
    hasItems ? `${name}, last in is first out:` : `${name}, holds ${escapeText(model.itemType)}:`
  );

  const innerWidth =
    items.length === 0 ? 9 : Math.max(...items.map((text) => displayWidth(text))) + 2;

  const boxIndent = 5;
  const control = "push ↓  ↑ pop";
  const boxWidth = innerWidth + 2;
  const controlWidth = displayWidth(control);

  const controlIndent =
    boxWidth >= controlWidth
      ? boxIndent + Math.floor((boxWidth - controlWidth) / 2)
      : Math.max(0, boxIndent + boxWidth - controlWidth);

  lines.push(`${" ".repeat(controlIndent)}${control}`);

  if (items.length === 0) {
    lines.push(`${" ".repeat(boxIndent)}│${" ".repeat(innerWidth)}│`);
  } else {
    for (const [index, text] of items.toReversed().entries()) {
      const suffix = index === 0 ? " ← top" : "";
      lines.push(`${" ".repeat(boxIndent)}│${centerText(text, innerWidth)}│${suffix}`);
    }
  }

  lines.push(`${" ".repeat(boxIndent)}└${"─".repeat(innerWidth)}┘`);
  pushMore(lines, more, " ".repeat(boxIndent));

  return lines.join("\n");
};

const drawQueue = (model: QueueModel): string => {
  const lines: string[] = [];
  const name = model.label ?? "Queue";
  const hasItems = "items" in model;
  const items = hasItems ? model.items.map(formatItem) : [];
  const more = hasItems ? model.more : 0;
  const row = renderBoxRow(items, "open");
  const prefix = "  out ←  ";
  const indent = " ".repeat(prefix.length);

  lines.push(
    hasItems ? `${name}:` : `${name}, holds ${escapeText(model.itemType)}:`,
    `${indent}${row.top}`,
    `${prefix} ${row.middle}   ← in`,
    `${indent}${row.bottom}`
  );
  pushMore(lines, more, indent);

  return lines.join("\n");
};

const layoutHeap = (labels: readonly string[]) => {
  const unit = Math.max(1, ...labels.map((label) => displayWidth(label))) + 3;
  const positions: number[] = [];
  let nextLeaf = 0;

  const place = (index: number): number => {
    const leftIndex = index * 2 + 1;
    const rightIndex = index * 2 + 2;

    if (leftIndex >= labels.length) {
      const position = nextLeaf;
      nextLeaf += unit;
      positions[index] = position;

      return position;
    }

    const left = place(leftIndex);
    const right = rightIndex < labels.length ? place(rightIndex) : left;
    const position = Math.floor((left + right) / 2);
    positions[index] = position;

    return position;
  };

  place(0);

  return { positions, maxLevel: Math.floor(Math.log2(labels.length)) };
};

const renderHeapLevel = (
  labels: readonly string[],
  positions: readonly number[],
  level: number
): string => {
  const startIndex = 2 ** level - 1;
  const endIndex = Math.min(labels.length, 2 ** (level + 1) - 1);
  const entries: { text: string; center: number }[] = [];

  for (let index = startIndex; index < endIndex; index += 1) {
    entries.push({ text: labels[index] ?? "", center: positions[index] ?? 0 });
  }

  return placeCentered(entries);
};

const renderHeapConnectors = (
  labels: readonly string[],
  positions: readonly number[],
  level: number
): string => {
  const startIndex = 2 ** level - 1;
  const endIndex = Math.min(labels.length, 2 ** (level + 1) - 1);
  const cells: string[] = [];

  for (let index = startIndex; index < endIndex; index += 1) {
    const leftIndex = index * 2 + 1;
    const rightIndex = index * 2 + 2;

    if (leftIndex >= labels.length) {
      continue;
    }

    const parent = positions[index] ?? 0;
    const left = positions[leftIndex] ?? 0;

    if (rightIndex < labels.length) {
      const right = positions[rightIndex] ?? left;

      for (let column = left; column <= right; column += 1) {
        cells[column] = "─";
      }

      cells[left] = "┌";
      cells[right] = "┐";
      cells[parent] = "┴";
    } else {
      cells[parent] = "│";
    }
  }

  return Array.from({ length: cells.length }, (_value, column) => cells[column] ?? " ")
    .join("")
    .trimEnd();
};

const drawHeap = (model: HeapModel): string => {
  const title = model.order === "smallest" ? "Heap, smallest first" : "Heap, largest first";
  const lines: string[] = [`${title}:`];
  const labels = model.items.map(formatItem);
  const baseIndent = "      ";

  if (labels.length === 0) {
    pushMore(lines, model.more, baseIndent);

    return lines.join("\n");
  }

  const { positions, maxLevel } = layoutHeap(labels);

  for (let level = 0; level <= maxLevel; level += 1) {
    const rendered = renderHeapLevel(labels, positions, level);

    if (rendered.length > 0) {
      lines.push(`${baseIndent}${rendered}`);
    }

    if (level < maxLevel) {
      const connectors = renderHeapConnectors(labels, positions, level);

      if (connectors.length > 0) {
        lines.push(`${baseIndent}${connectors}`);
      }
    }
  }

  pushMore(lines, model.more, baseIndent);

  return lines.join("\n");
};

const drawList = (model: ListModel): string => {
  const baseIndent = "  ";
  const lines: string[] = [];

  if ("itemType" in model) {
    lines.push(`List, holds ${escapeText(model.itemType)}:`, ...emptyBoxLines(baseIndent));

    return lines.join("\n");
  }

  lines.push("List:");

  if (model.items.length === 0) {
    return lines.join("\n");
  }

  lines.push(...gridBoxLines(model.items.map(formatItem), baseIndent, true));
  pushMore(lines, model.more, baseIndent);

  return lines.join("\n");
};

const drawOrderedSet = (model: OrderedSetModel): string => {
  const baseIndent = "  ";

  const title =
    model.order === "smallest" ? "OrderedSet, smallest first" : "OrderedSet, largest first";

  const lines: string[] = [];

  if ("itemType" in model) {
    lines.push(`${title}, holds ${escapeText(model.itemType)}:`, ...emptyBoxLines(baseIndent));

    return lines.join("\n");
  }

  lines.push(`${title}:`);

  if (model.items.length === 0) {
    return lines.join("\n");
  }

  lines.push(...gridBoxLines(model.items.map(formatItem), baseIndent, false));
  pushMore(lines, model.more, baseIndent);

  return lines.join("\n");
};

const drawTypedMap = (model: TypedMapModel): string => {
  if ("itemType" in model) {
    return `TypedMap, holds ${escapeText(model.itemType)}:`;
  }

  if (model.entries.length === 0) {
    return "TypedMap, empty:";
  }

  const names = model.entries.map((entry) => escapeText(truncateText(entry.name, 16)));
  const values = model.entries.map((entry) => escapeText(truncateText(entry.value, 16)));
  const nameWidth = Math.max(...names.map((name) => displayWidth(name)));
  const lines = ["TypedMap:"];

  for (const [index, name] of names.entries()) {
    const paddedName = `${name}${" ".repeat(Math.max(0, nameWidth - displayWidth(name)))}`;

    lines.push(`  ${paddedName} │ ${values[index] ?? ""}`);
  }

  pushMore(lines, model.more, "  ");

  return lines.join("\n");
};

interface TrieNode {
  readonly segment: string;
  wordEnd: boolean;
  readonly children: TrieNode[];
}

const buildTrie = (words: readonly string[]): TrieNode => {
  const root: TrieNode = {
    segment: "",
    wordEnd: false,
    children: [],
  };

  for (const word of words) {
    let node = root;

    for (const character of word) {
      let child = node.children.find((candidate) => candidate.segment === character);

      if (child === undefined) {
        child = { segment: character, wordEnd: false, children: [] };
        node.children.push(child);
      }

      node = child;
    }

    node.wordEnd = true;
  }

  const compress = (node: TrieNode): TrieNode => {
    const children = node.children.map((child) => compress(child));

    if (children.length === 1 && !node.wordEnd) {
      const [only] = children;

      if (only !== undefined) {
        return {
          segment: node.segment + only.segment,
          wordEnd: only.wordEnd,
          children: only.children,
        };
      }
    }

    return { segment: node.segment, wordEnd: node.wordEnd, children };
  };

  return compress(root);
};

const trieLabel = (node: TrieNode): string =>
  `${escapeText(node.segment)}${node.wordEnd ? "·" : ""}`;

const drawTrie = (model: TrieModel): string => {
  const title = "Trie (· marks the end of a word):";
  const lines = [title];

  if ("mayAlsoHold" in model) {
    lines.push(`  may also hold ${escapeText(model.mayAlsoHold)}`);
  }

  if (model.words.length === 0) {
    return lines.join("\n");
  }

  const words = model.words.map((word) => truncateText(word, 16));
  const root = buildTrie(words);
  const baseIndent = "  ";

  const renderChildren = (nodes: readonly TrieNode[], prefix: string): void => {
    for (const [index, node] of nodes.entries()) {
      const last = index === nodes.length - 1;
      lines.push(`${baseIndent}${prefix}${last ? "└─ " : "├─ "}${trieLabel(node)}`);
      renderChildren(node.children, `${prefix}${last ? "   " : "│  "}`);
    }
  };

  if (root.segment.length > 0) {
    lines.push(`${baseIndent}${trieLabel(root)}`);
  }

  renderChildren(root.children, "");

  pushMore(lines, model.more, baseIndent);

  return lines.join("\n");
};

const formatBitIndexes = (indexes: readonly number[]): string => {
  const shown = indexes.slice(0, 8);
  const text = shown.join(", ");

  return indexes.length > shown.length ? `${text}, … ${indexes.length - shown.length} more` : text;
};

const drawBits = (model: BitsModel): string => {
  const lines = ["Bits:"];

  if (model.on.length > 0) {
    lines.push(`  on: ${formatBitIndexes(model.on)}`);
  }

  if (model.offCount > 0) {
    lines.push(`  off: the other ${model.offCount}`);
  }

  if (model.unknown.length > 0) {
    lines.push(`  unknown: ${formatBitIndexes(model.unknown)}`);
  }

  return lines.join("\n");
};

const edgeKey = (from: string, to: string): string => `${from}\u0000${to}`;

const longestSimplePath = (vertices: readonly GraphVertex[]): readonly string[] => {
  const names = vertices.map((vertex) => vertex.name);
  const known = new Set(names);
  const targets = new Map<string, readonly string[]>();

  for (const vertex of vertices) {
    targets.set(
      vertex.name,
      vertex.targets.filter((target) => known.has(target))
    );
  }

  let best: readonly string[] = [];

  const visit = (path: string[]): void => {
    const last = path.at(-1);

    if (last === undefined) {
      return;
    }

    if (
      path.length > best.length ||
      (path.length === best.length && path.join("\u0000") < best.join("\u0000"))
    ) {
      best = [...path];
    }

    for (const target of targets.get(last) ?? []) {
      if (!path.includes(target)) {
        path.push(target);
        visit(path);
        path.pop();
      }
    }
  };

  for (const name of names) {
    visit([name]);
  }

  return best;
};

const formatVertexName = (name: string): string => escapeText(truncateText(name, 16));

const drawGraphList = (vertices: readonly GraphVertex[], more: number): string => {
  const lines = ["Graph:"];

  for (const vertex of vertices) {
    const name = formatVertexName(vertex.name);
    const targets = vertex.targets.map(formatVertexName).join(", ");

    lines.push(targets.length === 0 ? `  ${name}` : `  ${name} → ${targets}`);
  }

  pushMore(lines, more, "  ");

  return lines.join("\n");
};

const drawGraph = (model: GraphModel): string => {
  if ("itemType" in model) {
    return `Graph, holds ${escapeText(model.itemType)}:`;
  }

  const edges = model.vertices.flatMap((vertex) =>
    vertex.targets.map((target) => ({ from: vertex.name, to: target }))
  );

  const path = longestSimplePath(model.vertices);

  if (model.more > 0 || model.vertices.length > 6 || edges.length > 8 || path.length < 3) {
    return drawGraphList(model.vertices, model.more);
  }

  const edgeSet = new Set(edges.map((edge) => edgeKey(edge.from, edge.to)));
  const represented = new Set<string>();
  const connectors: string[] = [];

  for (let index = 0; index < path.length - 1; index += 1) {
    const from = path[index];
    const to = path[index + 1];

    if (from === undefined || to === undefined) {
      continue;
    }

    const forward = edgeKey(from, to);
    const reverse = edgeKey(to, from);
    const bothWays = edgeSet.has(reverse);
    connectors.push(bothWays ? " ⇄ " : " → ");
    represented.add(forward);

    if (bothWays) {
      represented.add(reverse);
    }
  }

  const row = renderBoxRow(path.map(formatVertexName), "separate", connectors);

  if (2 + row.width > 70) {
    return drawGraphList(model.vertices, model.more);
  }

  const lines = ["Graph:", `  ${row.top}`, `  ${row.middle}`, `  ${row.bottom}`];
  const remaining = edges.filter((edge) => !represented.has(edgeKey(edge.from, edge.to)));

  if (remaining.length > 0) {
    const text = remaining
      .map((edge) => `${formatVertexName(edge.from)} → ${formatVertexName(edge.to)}`)
      .join(", ");

    lines.push(`  also: ${text}`);
  }

  const connected = new Set(edges.flatMap((edge) => [edge.from, edge.to]));

  const unconnected = model.vertices.flatMap((vertex) =>
    connected.has(vertex.name) ? [] : [formatVertexName(vertex.name)]
  );

  if (unconnected.length > 0) {
    lines.push(`  unconnected: ${unconnected.join(", ")}`);
  }

  return lines.join("\n");
};

const drawMatrix = (model: MatrixModel): string => {
  if ("itemType" in model) {
    const rows = model.rows === null ? "?" : String(model.rows);
    const cols = model.cols === null ? "?" : String(model.cols);

    return `Matrix ${rows} × ${cols}, holds ${escapeText(model.itemType)}:`;
  }

  if ("sizeOnly" in model) {
    return `Matrix ${model.rows} × ${model.cols}`;
  }

  const lines = [`Matrix ${model.rows} × ${model.cols}:`];
  const cells = model.cells.map((row) => row.map(escapeText));
  const columnCount = Math.max(0, ...cells.map((row) => row.length));

  const columnWidths = Array.from({ length: columnCount }, (_, column) =>
    Math.max(1, ...cells.map((row) => displayWidth(row[column] ?? "·")))
  );

  const innerWidth =
    columnCount === 0
      ? 0
      : columnWidths.reduce((sum, width) => sum + width, 0) + 2 * (columnCount - 1) + 2;

  lines.push(`  ┌${" ".repeat(innerWidth)}┐`);

  for (const row of cells) {
    const formatted = Array.from({ length: columnCount }, (_, column) => {
      const text = row[column] ?? "·";
      const width = columnWidths[column] ?? 1;

      return `${" ".repeat(Math.max(0, width - displayWidth(text)))}${text}`;
    });

    lines.push(`  │ ${formatted.join("  ")} │`);
  }

  lines.push(`  └${" ".repeat(innerWidth)}┘`);

  if (model.rows > 8 || model.cols > 8) {
    lines.push(`  … ${model.rows} × ${model.cols} in total`);
  }

  return lines.join("\n");
};

export const draw = (model: StructureModel): string => {
  if (model.kind === "stack") {
    return drawStack(model);
  }

  if (model.kind === "queue") {
    return drawQueue(model);
  }

  if (model.kind === "heap") {
    return drawHeap(model);
  }

  if (model.kind === "graph") {
    return drawGraph(model);
  }

  if (model.kind === "matrix") {
    return drawMatrix(model);
  }

  if (model.kind === "list") {
    return drawList(model);
  }

  if (model.kind === "ordered-set") {
    return drawOrderedSet(model);
  }

  if (model.kind === "typed-map") {
    return drawTypedMap(model);
  }

  if (model.kind === "trie") {
    return drawTrie(model);
  }

  return drawBits(model);
};
