import stringWidth from "string-width";

export interface GraphVertex {
  readonly name: string;
  readonly targets: readonly string[] | null;
  readonly moreTargets?: number;
}

export type Contents =
  | { readonly items: readonly string[]; readonly more: number }
  | { readonly itemType: string };

export type HeapOrder = "smallest" | "largest";

interface BoxRow {
  readonly top: string;
  readonly middle: string;
  readonly bottom: string;
  readonly centers: readonly number[];
  readonly width: number;
}

interface HeapLayout {
  readonly positions: number[];
  readonly maxLevel: number;
}

interface StackModel {
  readonly kind: "stack";
  readonly label?: string;
  readonly contents: Contents;
}

interface QueueModel {
  readonly kind: "queue";
  readonly label?: string;
  readonly contents: Contents;
}

interface HeapModel {
  readonly kind: "heap";
  readonly order: HeapOrder;
  readonly contents: Contents;
}

interface ListModel {
  readonly kind: "list";
  readonly contents: Contents;
}

interface OrderedSetModel {
  readonly kind: "ordered-set";
  readonly order: HeapOrder;
  readonly contents: Contents;
}

type TypedMapModel =
  | {
      readonly kind: "typed-map";
      readonly entries: readonly { readonly name: string; readonly value: string }[];
      readonly more: number;
      readonly maybeMore?: boolean;
    }
  | {
      readonly kind: "typed-map";
      readonly keyType: "string" | "number" | "unknown";
      readonly itemType: string;
    };

interface TrieModel {
  readonly kind: "trie";
  readonly words: readonly string[];
  readonly more: number;
  readonly mayAlsoHold?: string;
}

interface BitsModel {
  readonly kind: "bits";
  readonly on: readonly number[];
  readonly offCount: number;
  readonly unknown: readonly number[];
}

type GraphModel =
  | {
      readonly kind: "graph";
      readonly vertices: readonly GraphVertex[];
      readonly more: number;
      readonly maybeMore?: boolean;
    }
  | { readonly kind: "graph"; readonly itemType: string };

type MatrixModel =
  | {
      readonly kind: "matrix";
      readonly rows: number;
      readonly cols: number;
      /** `null` when calculating the cells would take too long. */
      readonly cells: readonly (readonly string[])[] | null;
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

const drawingWidth = 70;
const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const controlCharacter = /[\p{Cc}\u2028\u2029]/gu;

/** JSON has the short escapes, such as \n, but leaves some control characters as they are. */
const escapeControl = (character: string): string => {
  const escaped = JSON.stringify(character).slice(1, -1);

  return escaped === character
    ? `\\u${(character.codePointAt(0) ?? 0).toString(16).padStart(4, "0")}`
    : escaped;
};

const escapeText = (text: string): string => text.replaceAll(controlCharacter, escapeControl);

/** Quote a name that edge space, a leading quote, a comma, an arrow or a backslash would merge into drawing syntax. */
const needsQuotes = /^$|^\s|^"|\s$|, |→|\\/u;

const quoteName = (name: string): string => (needsQuotes.test(name) ? JSON.stringify(name) : name);

/** Show text on one line, cut to the limit. */
const formatText = (text: string, limit: number): string => {
  let shown = "";
  let shortened = "";
  let width = 0;

  for (const { segment } of graphemeSegmenter.segment(text)) {
    const escaped = escapeText(segment);
    width += stringWidth(escaped);

    if (width > limit) {
      return `${shortened}…`;
    }

    shown += escaped;

    if (width < limit) {
      shortened = shown;
    }
  }

  return shown;
};

const centerText = (text: string, width: number): string => {
  const remaining = Math.max(0, width - stringWidth(text));
  const left = Math.floor(remaining / 2);

  return `${" ".repeat(left)}${text}${" ".repeat(remaining - left)}`;
};

const fitHeading = (before: string, text: string, after: string): string => {
  const width = Math.max(0, drawingWidth - stringWidth(before) - stringWidth(after));

  return `${before}${formatText(text, width)}${after}`;
};

const fitLabels = (
  texts: readonly string[],
  measure: (labels: readonly string[]) => number
): readonly string[] => {
  let low = 0;
  let high = drawingWidth;

  while (low < high) {
    const limit = Math.ceil((low + high) / 2);
    const labels = texts.map((text) => formatText(text, limit));

    if (measure(labels) <= drawingWidth) {
      low = limit;
    } else {
      high = limit - 1;
    }
  }

  return texts.map((text) => formatText(text, low));
};

const pushMore = (lines: string[], more: number, indent: string): void => {
  if (more > 0) {
    lines.push(`${indent}… ${more} more`);
  }
};

const pushMaybeMore = (lines: string[], maybeMore: boolean | undefined): void => {
  if (maybeMore === true) {
    lines.push("  … maybe more");
  }
};

const placeCentered = (
  entries: readonly { readonly text: string; readonly center: number }[]
): string => {
  let line = "";
  let cursor = 0;

  for (const entry of entries) {
    const start = Math.max(cursor, entry.center - Math.floor(stringWidth(entry.text) / 2));

    line += `${" ".repeat(start - cursor)}${entry.text}`;
    cursor = start + stringWidth(entry.text);
  }

  return line;
};

const renderBoxRow = (
  labels: readonly string[],
  mode: "grid" | "open" | "separate",
  connectors: readonly string[] = []
): BoxRow => {
  if (mode === "open") {
    const core = labels.join("  │  ");
    const innerWidth = labels.length === 0 ? 9 : stringWidth(core) + 2;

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
    const innerWidths = labels.map((label) => stringWidth(label) + 2);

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
      width: stringWidth(top),
    };
  }

  const slotWidth = Math.max(1, ...labels.map((label) => stringWidth(label))) + 2;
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

const stackBoxIndent = 5;
const stackTopSuffix = " ← top";
const stackControl = "push ↓  ↑ pop";

const drawStack = (model: StackModel): string => {
  const lines: string[] = [];
  const name = model.label ?? "Stack";
  const { contents } = model;
  const hasItems = "items" in contents;

  const items = hasItems
    ? fitLabels(contents.items, (labels) => {
        const innerWidth =
          labels.length === 0 ? 9 : Math.max(...labels.map((text) => stringWidth(text))) + 2;

        const boxLine = stackBoxIndent + 1 + innerWidth + 1;

        return labels.length === 0 ? boxLine : boxLine + stringWidth(stackTopSuffix);
      })
    : [];

  const more = hasItems ? contents.more : 0;

  lines.push(
    hasItems
      ? `${name}, last in is first out:`
      : fitHeading(`${name}, holds `, contents.itemType, ":")
  );

  const innerWidth =
    items.length === 0 ? 9 : Math.max(...items.map((text) => stringWidth(text))) + 2;

  const boxWidth = innerWidth + 2;
  const controlWidth = stringWidth(stackControl);

  const controlIndent =
    boxWidth >= controlWidth
      ? stackBoxIndent + Math.floor((boxWidth - controlWidth) / 2)
      : Math.max(0, stackBoxIndent + boxWidth - controlWidth);

  lines.push(`${" ".repeat(controlIndent)}${stackControl}`);

  if (items.length === 0) {
    lines.push(`${" ".repeat(stackBoxIndent)}│${" ".repeat(innerWidth)}│`);
  } else {
    for (const [index, text] of items.toReversed().entries()) {
      const suffix = index === 0 ? stackTopSuffix : "";
      lines.push(`${" ".repeat(stackBoxIndent)}│${centerText(text, innerWidth)}│${suffix}`);
    }
  }

  lines.push(`${" ".repeat(stackBoxIndent)}└${"─".repeat(innerWidth)}┘`);
  pushMore(lines, more, " ".repeat(stackBoxIndent));

  return lines.join("\n");
};

const queuePrefix = "  out ←  ";
const queueSuffix = "   ← in";

const drawQueue = (model: QueueModel): string => {
  const lines: string[] = [];
  const name = model.label ?? "Queue";
  const { contents } = model;
  const hasItems = "items" in contents;

  const items = hasItems
    ? fitLabels(contents.items, (labels) => {
        const row = renderBoxRow(labels, "open");

        return stringWidth(queuePrefix) + 1 + stringWidth(row.middle) + stringWidth(queueSuffix);
      })
    : [];

  const more = hasItems ? contents.more : 0;
  const row = renderBoxRow(items, "open");
  const indent = " ".repeat(queuePrefix.length);

  lines.push(
    hasItems ? `${name}:` : fitHeading(`${name}, holds `, contents.itemType, ":"),
    `${indent}${row.top}`,
    `${queuePrefix} ${row.middle}${queueSuffix}`,
    `${indent}${row.bottom}`
  );
  pushMore(lines, more, indent);

  return lines.join("\n");
};

const layoutHeap = (labels: readonly string[]): HeapLayout => {
  const unit = Math.max(1, ...labels.map((label) => stringWidth(label))) + 3;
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

const heapBaseIndent = "      ";

const heapWidth = (labels: readonly string[]): number => {
  const { positions, maxLevel } = layoutHeap(labels);
  let width = 0;

  for (let level = 0; level <= maxLevel; level += 1) {
    width = Math.max(
      width,
      heapBaseIndent.length + stringWidth(renderHeapLevel(labels, positions, level))
    );
  }

  return width;
};

const drawHeap = (model: HeapModel): string => {
  const title = model.order === "smallest" ? "Heap, smallest first" : "Heap, largest first";
  const lines: string[] = [`${title}:`];
  const { contents } = model;
  const items = "items" in contents ? contents : { items: [], more: 0 };
  const labels = items.items.length === 0 ? [] : fitLabels(items.items, heapWidth);
  const baseIndent = heapBaseIndent;

  if (labels.length === 0) {
    pushMore(lines, items.more, baseIndent);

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

  pushMore(lines, items.more, baseIndent);

  return lines.join("\n");
};

const drawList = (model: ListModel): string => {
  const baseIndent = "  ";
  const lines: string[] = [];
  const { contents } = model;

  if ("itemType" in contents) {
    lines.push(fitHeading("List, holds ", contents.itemType, ":"), ...emptyBoxLines(baseIndent));

    return lines.join("\n");
  }

  lines.push("List:");

  if (contents.items.length === 0) {
    pushMore(lines, contents.more, baseIndent);

    return lines.join("\n");
  }

  const labels = fitLabels(
    contents.items,
    (items) => stringWidth(baseIndent) + renderBoxRow(items, "grid").width
  );

  lines.push(...gridBoxLines(labels, baseIndent, true));
  pushMore(lines, contents.more, baseIndent);

  return lines.join("\n");
};

const drawOrderedSet = (model: OrderedSetModel): string => {
  const baseIndent = "  ";

  const title =
    model.order === "smallest" ? "OrderedSet, smallest first" : "OrderedSet, largest first";

  const lines: string[] = [];
  const { contents } = model;

  if ("itemType" in contents) {
    lines.push(
      fitHeading(`${title}, holds `, contents.itemType, ":"),
      ...emptyBoxLines(baseIndent)
    );

    return lines.join("\n");
  }

  lines.push(`${title}:`);

  if (contents.items.length === 0) {
    pushMore(lines, contents.more, baseIndent);

    return lines.join("\n");
  }

  const labels = fitLabels(
    contents.items,
    (items) => stringWidth(baseIndent) + renderBoxRow(items, "grid").width
  );

  lines.push(...gridBoxLines(labels, baseIndent, false));
  pushMore(lines, contents.more, baseIndent);

  return lines.join("\n");
};

const drawTypedMap = (model: TypedMapModel): string => {
  if ("itemType" in model) {
    return fitHeading("TypedMap, holds ", model.itemType, ` under ${model.keyType} keys:`);
  }

  const { entries, more, maybeMore } = model;

  if (entries.length === 0) {
    const lines = [more > 0 || maybeMore === true ? "TypedMap:" : "TypedMap, empty:"];

    pushMore(lines, more, "  ");
    pushMaybeMore(lines, maybeMore);

    return lines.join("\n");
  }

  const rawNames = entries.map((entry) => quoteName(entry.name));
  const rawValues = entries.map((entry) => entry.value);

  const labels = fitLabels([...rawNames, ...rawValues], (items) => {
    const names = items.slice(0, rawNames.length);
    const values = items.slice(rawNames.length);
    const nameWidth = Math.max(...names.map((name) => stringWidth(name)));
    const valueWidth = Math.max(...values.map((value) => stringWidth(value)));

    return 2 + nameWidth + 3 + valueWidth;
  });

  const names = labels.slice(0, rawNames.length);
  const values = labels.slice(rawNames.length);
  const nameWidth = Math.max(...names.map((name) => stringWidth(name)));
  const lines = ["TypedMap:"];

  for (const [index, name] of names.entries()) {
    const paddedName = `${name}${" ".repeat(Math.max(0, nameWidth - stringWidth(name)))}`;

    lines.push(`  ${paddedName} │ ${values[index] ?? ""}`);
  }

  pushMore(lines, more, "  ");
  pushMaybeMore(lines, maybeMore);

  return lines.join("\n");
};

interface TrieNode {
  readonly segment: string;
  readonly wordEnd: boolean;
  readonly children: readonly TrieNode[];
}

const sharedPrefix = ([first = "", ...others]: readonly string[]): string => {
  let length = 0;

  for (const character of first) {
    const start = length;

    if (!others.every((word) => word.startsWith(character, start))) {
      break;
    }

    length = start + character.length;
  }

  return first.slice(0, length);
};

/** Each level splits the words, so the depth depends on their number and not on their length. */
const buildTrie = (words: readonly string[]): TrieNode => {
  const segment = sharedPrefix(words);
  const rests = words.map((word) => word.slice(segment.length));

  const groups = Map.groupBy(
    rests.filter((rest) => rest !== ""),
    (rest) => rest.codePointAt(0)
  );

  return {
    segment,
    wordEnd: rests.includes(""),
    children: Array.from(groups.values(), (group) => buildTrie(group)),
  };
};

const trieLabel = (node: TrieNode, linePrefix: string): string => {
  const end = node.wordEnd ? "·" : "";
  const width = Math.max(0, drawingWidth - stringWidth(linePrefix) - stringWidth(end));

  return `${formatText(quoteName(node.segment), width)}${end}`;
};

const drawTrie = (model: TrieModel): string => {
  const title = "Trie (· marks the end of a word):";
  const lines = [title];

  if (model.mayAlsoHold !== undefined) {
    const prefix = "  may also hold ";
    const width = Math.max(0, drawingWidth - stringWidth(prefix));
    lines.push(`${prefix}${formatText(model.mayAlsoHold, width)}`);
  }

  if (model.words.length === 0) {
    pushMore(lines, model.more, "  ");

    return lines.join("\n");
  }

  const root = buildTrie(model.words);
  const baseIndent = "  ";

  const renderChildren = (nodes: readonly TrieNode[], prefix: string): void => {
    for (const [index, node] of nodes.entries()) {
      const last = index === nodes.length - 1;
      const linePrefix = `${baseIndent}${prefix}${last ? "└─ " : "├─ "}`;
      lines.push(`${linePrefix}${trieLabel(node, linePrefix)}`);
      renderChildren(node.children, `${prefix}${last ? "   " : "│  "}`);
    }
  };

  if (root.segment.length > 0) {
    lines.push(`${baseIndent}${trieLabel(root, baseIndent)}`);
  } else if (root.wordEnd) {
    lines.push(`${baseIndent}·`);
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

const edgeKey = (from: string, to: string): string => JSON.stringify([from, to]);

const longestSimplePath = (vertices: readonly GraphVertex[]): readonly string[] => {
  const names = vertices.map((vertex) => vertex.name);
  const known = new Set(names);
  const targets = new Map<string, readonly string[]>();

  for (const vertex of vertices) {
    targets.set(
      vertex.name,
      (vertex.targets ?? []).filter((target) => known.has(target))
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
      (path.length === best.length && JSON.stringify(path) < JSON.stringify(best))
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

const graphTargetSuffix = (vertex: GraphVertex): string => {
  const moreTargets = vertex.moreTargets ?? 0;

  if (moreTargets <= 0) {
    return "";
  }

  return `, … ${moreTargets} more`;
};

const drawGraphList = (
  vertices: readonly GraphVertex[],
  more: number,
  maybeMore: boolean | undefined
): string => {
  const lines = ["Graph:"];

  for (const vertex of vertices) {
    if (vertex.targets === null) {
      const [name] = fitLabels(
        [quoteName(vertex.name)],
        (labels) => stringWidth("  ") + stringWidth(labels[0] ?? "") + stringWidth(" → ?")
      );

      lines.push(`  ${name} → ?`);
      continue;
    }

    if (vertex.targets.length === 0) {
      const [name] = fitLabels(
        [quoteName(vertex.name)],
        (labels) => stringWidth("  ") + stringWidth(labels[0] ?? "")
      );

      lines.push(`  ${name}`);
      continue;
    }

    const labels = fitLabels(
      [quoteName(vertex.name), ...vertex.targets.map((name) => quoteName(name))],
      (items) => {
        const [name, ...targets] = items;

        return (
          stringWidth("  ") +
          stringWidth(name ?? "") +
          stringWidth(" → ") +
          stringWidth(targets.join(", ")) +
          stringWidth(graphTargetSuffix(vertex))
        );
      }
    );

    const [name, ...targets] = labels;

    lines.push(`  ${name ?? ""} → ${targets.join(", ")}${graphTargetSuffix(vertex)}`);
  }

  pushMore(lines, more, "  ");
  pushMaybeMore(lines, maybeMore);

  return lines.join("\n");
};

const fitsGraphPicture = (vertices: readonly GraphVertex[], more: number): boolean => {
  if (more > 0 || vertices.length > 6) {
    return false;
  }

  let edgeCount = 0;
  const seenEdges = new Set<string>();

  for (const vertex of vertices) {
    if (vertex.targets === null || (vertex.moreTargets ?? 0) > 0) {
      return false;
    }

    for (const target of vertex.targets) {
      const key = edgeKey(vertex.name, target);

      if (seenEdges.has(key)) {
        return false;
      }

      seenEdges.add(key);
      edgeCount += 1;

      if (edgeCount > 8) {
        return false;
      }
    }
  }

  return true;
};

const drawGraph = (model: GraphModel): string => {
  if ("itemType" in model) {
    return fitHeading("Graph, holds ", model.itemType, ":");
  }

  const { vertices, more, maybeMore } = model;

  if (maybeMore === true || !fitsGraphPicture(vertices, more)) {
    return drawGraphList(vertices, more, maybeMore);
  }

  const edges: { readonly from: string; readonly to: string }[] = [];

  for (const vertex of vertices) {
    for (const target of vertex.targets ?? []) {
      edges.push({ from: vertex.name, to: target });
    }
  }

  const path = longestSimplePath(vertices);

  if (path.length < 3) {
    return drawGraphList(vertices, more, maybeMore);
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

  const labels = fitLabels(
    path.map((name) => quoteName(name)),
    (pathLabels) => 2 + renderBoxRow(pathLabels, "separate", connectors).width
  );

  const row = renderBoxRow(labels, "separate", connectors);
  const lines = ["Graph:", `  ${row.top}`, `  ${row.middle}`, `  ${row.bottom}`];
  const remaining = edges.filter((edge) => !represented.has(edgeKey(edge.from, edge.to)));

  if (remaining.length > 0) {
    const edgeLabels = fitLabels(
      remaining.map((edge) => `${quoteName(edge.from)} → ${quoteName(edge.to)}`),
      (items) => stringWidth("  also: ") + stringWidth(items.join(", "))
    );

    lines.push(`  also: ${edgeLabels.join(", ")}`);
  }

  const connected = new Set(edges.flatMap((edge) => [edge.from, edge.to]));

  const unconnectedNames = vertices.flatMap((vertex) =>
    connected.has(vertex.name) ? [] : [vertex.name]
  );

  if (unconnectedNames.length > 0) {
    const unconnected = fitLabels(
      unconnectedNames.map((name) => quoteName(name)),
      (items) => stringWidth("  unconnected: ") + stringWidth(items.join(", "))
    );

    lines.push(`  unconnected: ${unconnected.join(", ")}`);
  }

  return lines.join("\n");
};

const drawMatrix = (model: MatrixModel): string => {
  const title = `Matrix ${model.rows ?? "?"} × ${model.cols ?? "?"}`;

  if ("itemType" in model) {
    return fitHeading(`${title}, holds `, model.itemType, ":");
  }

  if (model.cells === null) {
    return title;
  }

  const lines = [`${title}:`];
  const rawRows = model.cells;
  const columnCount = Math.max(0, ...rawRows.map((row) => row.length));
  const rawCells = rawRows.flat();

  const widthsFor = (labels: readonly string[]): number[] => {
    const widths = Array.from({ length: columnCount }, () => 1);
    let offset = 0;

    for (const row of rawRows) {
      for (let column = 0; column < row.length; column += 1) {
        const text = labels[offset] ?? "·";

        widths[column] = Math.max(widths[column] ?? 1, stringWidth(text));
        offset += 1;
      }
    }

    return widths;
  };

  const labels = fitLabels(rawCells, (items) => {
    const widths = widthsFor(items);

    const innerWidth =
      columnCount === 0
        ? 0
        : widths.reduce((sum, width) => sum + width, 0) + 2 * (columnCount - 1) + 2;

    return innerWidth + 4;
  });

  const columnWidths = widthsFor(labels);

  const innerWidth =
    columnCount === 0
      ? 0
      : columnWidths.reduce((sum, width) => sum + width, 0) + 2 * (columnCount - 1) + 2;

  lines.push(`  ┌${" ".repeat(innerWidth)}┐`);

  let offset = 0;

  for (const row of rawRows) {
    const rowLabels = labels.slice(offset, offset + row.length);

    offset += row.length;

    const formatted: string[] = [];

    for (let column = 0; column < columnCount; column += 1) {
      const text = rowLabels[column] ?? "·";
      const width = columnWidths[column] ?? 1;

      formatted.push(`${" ".repeat(Math.max(0, width - stringWidth(text)))}${text}`);
    }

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
