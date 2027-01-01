import { BitSet } from "./mutable/bit-set";
import { BloomFilter } from "./mutable/bloom-filter";
import { MutableDeque } from "./mutable/deque";
import { DisjointSet } from "./mutable/disjoint-set";
import { FenwickTree } from "./mutable/fenwick-tree";
import { MutableHeap } from "./mutable/heap";
import { IndexedHeap } from "./mutable/indexed-heap";
import { MutableIntervalMap } from "./mutable/interval-map";
import { LazySegmentTree } from "./mutable/lazy-segment-tree";
import { LfuCache } from "./mutable/lfu-cache";
import { LruCache } from "./mutable/lru-cache";
import { MutableMultiMap } from "./mutable/multi-map";
import { MutableMultiSet } from "./mutable/multi-set";
import { MutableOrderedMap } from "./mutable/ordered-map";
import { MutableOrderedSet } from "./mutable/ordered-set";
import { MutableQueue } from "./mutable/queue";
import { SegmentTree } from "./mutable/segment-tree";
import { MutableSequence } from "./mutable/sequence";
import { MutableStack } from "./mutable/stack";
import { MutableTrie } from "./mutable/trie";
import { Bits } from "./persistent/bits";
import { Dictionary } from "./persistent/dictionary";
import { Graph } from "./persistent/graph";
import { Heap } from "./persistent/heap";
import { KdTree } from "./persistent/kd-tree";
import { List } from "./persistent/list";
import { Matrix } from "./persistent/matrix";
import { OrderedSet } from "./persistent/ordered-set";
import { Queue } from "./persistent/queue";
import { Rope } from "./persistent/rope";
import { SparseTable } from "./persistent/sparse-table";
import { Stack } from "./persistent/stack";
import { SuffixArray } from "./persistent/suffix-array";
import { Trie } from "./persistent/trie";
import { TypedMap, readTypedMap } from "./persistent/typed-map";
import { WordMatcher, readWords } from "./persistent/word-matcher";

/** @internal */
export interface InspectOptions {
  readonly colors?: boolean | undefined;
  readonly depth?: number | null | undefined;
  readonly maxArrayLength?: number | null | undefined;
  readonly maxStringLength?: number | null | undefined;
}

/** @internal */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Node passes any stored value to inspect.
export type Inspector = (value: unknown, options: InspectOptions) => string;

/** @internal */
export type InspectMethod = (
  // oxlint-disable-next-line anti-slop/no-object-parameters -- Node calls a custom inspect method with the inspected object as this.
  this: object,
  depth: number | null,
  options: InspectOptions,
  inspect: Inspector
) => string;

type Value = object | string | number | boolean | bigint | symbol | null | undefined;

type Result = readonly [number | undefined, object | string] | string;

type ListLike = Iterable<Value> & { readonly size: number };

type MapLike = Iterable<readonly [Value, Value, Value?]> & { readonly size: number };

interface HeapLike {
  readonly size: number;
  readonly tryPop: () => readonly [Value, HeapLike] | undefined;
}

interface Context {
  readonly name: string;
  readonly limit: number;
  readonly options: InspectOptions;
  readonly inspect: Inspector;
  readonly depth: number | null;
}

interface Row {
  readonly type: { readonly prototype: object };
  readonly name: string;
  // oxlint-disable-next-line typescript/method-signature-style, anti-slop/no-object-parameters -- Method parameters compare bivariantly so each row keeps its class type.
  content(value: object, context: Context): Result;
}

const symbol = Symbol.for("nodejs.util.inspect.custom");
const active = new WeakSet<object>();
const identifier = /^[A-Za-z_$][\w$]*$/u;

const row = <Type extends object>(
  type: { readonly prototype: Type },
  name: string,
  content: (value: Type, context: Context) => Result
): Row => ({
  type,
  name,
  content(value: Type, context: Context): Result {
    return content(value, context);
  },
});

const collect = <Item>(items: Iterable<Item>, limit: number): Item[] =>
  Iterator.from(items)
    .take(Number.isNaN(limit) ? Infinity : Math.max(0, Math.ceil(limit)))
    .toArray();

const block = (name: string, size: number, parts: readonly string[], more: number): string => {
  const body = parts.join(", ");
  const tail = more > 0 ? `${body.length > 0 ? `${body}, ` : ""}... ${more} more items` : body;

  return `${name}(${size}) {${tail.length > 0 ? ` ${tail} ` : ""}}`;
};

const childInspectOptions = (
  context: Context
): Omit<InspectOptions, "depth"> & { readonly depth: number | null } => ({
  ...context.options,
  depth: context.depth === null ? null : context.depth - 1,
});

const list = (value: ListLike, context: Context): Result => {
  const items = collect(value, context.limit);
  items.length = value.size;

  return [value.size, items];
};

const setValue = (value: ListLike, context: Context, total: number = value.size): string => {
  const shown = collect(value, context.limit);
  const child = childInspectOptions(context);
  const parts = shown.map((item) => context.inspect(item, child));

  return block(context.name, value.size, parts, total - shown.length);
};

const mapValue = (value: MapLike, context: Context): string => {
  const shown = collect(value, context.limit);
  const child = childInspectOptions(context);

  const parts = shown.map((entry) => {
    const key = entry.length === 3 ? [entry[0], entry[1]] : entry[0];
    const item = entry.length === 3 ? entry[2] : entry[1];

    return `${context.inspect(key, child)} => ${context.inspect(item, child)}`;
  });

  return block(context.name, value.size, parts, value.size - shown.length);
};

const keyText = (key: string, child: InspectOptions, inspect: Inspector): string => {
  if (key === "__proto__") {
    return "['__proto__']";
  }

  if (identifier.test(key)) {
    return key;
  }

  return inspect(key, child);
};

const record = (
  name: string,
  size: number | undefined,
  total: number,
  entries: Iterable<readonly [string, unknown]>,
  context: Context
): Result => {
  const shown = collect(entries, context.limit);

  if (total <= shown.length) {
    return [size, Object.fromEntries(shown)];
  }

  const child = childInspectOptions(context);

  const parts = shown.map(
    ([key, item]) => `${keyText(key, child, context.inspect)}: ${context.inspect(item, child)}`
  );

  const label = size === undefined ? name : `${name}(${size})`;

  return `${label} { ${parts.length > 0 ? `${parts.join(", ")}, ` : ""}... ${total - shown.length} more items }`;
};

const graph = (
  value: {
    readonly vertices: () => readonly string[];
    readonly neighbors: (vertex: string) => readonly string[];
  },
  context: Context
): Result => {
  const vertices = value.vertices();

  const entries = vertices
    .slice(0, context.limit)
    .map((vertex): readonly [string, readonly string[]] => [vertex, value.neighbors(vertex)]);

  return record(context.name, vertices.length, vertices.length, entries, context);
};

const heap = (value: HeapLike, context: Context): Result => {
  const items: Value[] = [];
  let rest: HeapLike = value;

  while (items.length < context.limit) {
    const popped = rest.tryPop();

    if (popped === undefined) {
      break;
    }

    const [item, next] = popped;
    items.push(item);
    rest = next;
  }

  items.length = value.size;

  return [value.size, items];
};

const sparse = (
  value: { readonly size: number; readonly at: (index: number) => Value },
  context: Context
): Result => {
  const items = Array.from({ length: Math.min(value.size, context.limit) }, (_item, index) =>
    value.at(index)
  );

  items.length = value.size;

  return [value.size, items];
};

const bits = (value: { readonly toArray: () => readonly number[] }, context: Context): string => {
  const all = value.toArray();
  const body = all.slice(0, context.limit).join(", ");
  const more = all.length - Math.min(all.length, context.limit);

  return `${context.name}(${body}${more > 0 ? `${body.length > 0 ? ", " : ""}... ${more} more items` : ""})`;
};

const rope = (
  value: {
    readonly length: number;
    readonly toString: () => string;
    readonly slice: (start: number, end?: number) => { readonly toString: () => string };
  },
  context: Context
): string => {
  const raw = context.options.maxStringLength;
  const max = raw === undefined || raw === null || raw === Infinity ? 10_000 : Math.max(0, raw);
  const text = max >= value.length ? value.toString() : value.slice(0, max).toString();
  const more = value.length - text.length;

  return `${context.name}(${value.length}) ${context.inspect(text, { ...context.options, depth: context.depth })}${more > 0 ? `... ${more} more characters` : ""}`;
};

const matrix = (
  value: {
    readonly rows: number;
    readonly cols: number;
    readonly tryGet: (row: number, col: number) => number | undefined;
  },
  context: Context
): string => {
  const rows = Math.min(value.rows, context.limit, 100);
  const cols = Math.min(value.cols, context.limit, 100);
  const label = `${context.name}(${value.rows} x ${value.cols})`;

  if (rows === 0 || cols === 0) {
    return `${label} []`;
  }

  const child = childInspectOptions(context);

  const values = Array.from({ length: rows }, (_item, matrixRow) =>
    Array.from({ length: cols }, (_cell, col) => value.tryGet(matrixRow, col))
  );

  const widths = Array.from({ length: cols }, (_item, col) =>
    Math.max(...values.map((matrixRow) => String(matrixRow[col]).length))
  );

  const lines = values.map(
    (matrixRow) =>
      `  ${matrixRow.map((cell, col) => context.inspect(cell, child).padStart(widths[col] ?? 0)).join(", ")}${value.cols > cols ? ", ..." : ""}`
  );

  const moreRows = value.rows - rows;
  const moreCols = value.cols - cols;

  if (moreRows > 0) {
    lines.push(`  ... ${moreRows} more ${moreRows === 1 ? "row" : "rows"}`);
  }

  if (moreCols > 0) {
    lines.push(`  ... ${moreCols} more ${moreCols === 1 ? "column" : "columns"}`);
  }

  return `${label} [\n${lines.join("\n")}\n]`;
};

const table: readonly Row[] = [
  row(BitSet, "BitSet", (value, context) => setValue(value, context, value.count)),
  row(Bits, "Bits", bits),
  row(BloomFilter, "BloomFilter", (value) => [
    undefined,
    { bits: value.bitCount, hashes: value.hashCount },
  ]),
  row(Dictionary, "Dictionary", mapValue),
  row(DisjointSet, "DisjointSet", (value) => [value.size, { groups: value.count }]),
  row(FenwickTree, "FenwickTree", (value) => [value.size, { total: value.sum() }]),
  row(Graph, "Graph", graph),
  row(Heap, "Heap", heap),
  row(IndexedHeap, "IndexedHeap", mapValue),
  row(KdTree, "KdTree", list),
  row(
    LazySegmentTree,
    "LazySegmentTree",
    (value: { readonly size: number; readonly query: () => Value }) => [
      value.size,
      { root: value.query() },
    ]
  ),
  row(LfuCache, "LfuCache", mapValue),
  row(List, "List", list),
  row(LruCache, "LruCache", mapValue),
  row(Matrix, "Matrix", matrix),
  row(MutableDeque, "MutableDeque", list),
  row(MutableHeap, "MutableHeap", list),
  row(MutableIntervalMap, "MutableIntervalMap", mapValue),
  row(MutableMultiMap, "MutableMultiMap", list),
  row(MutableMultiSet, "MutableMultiSet", list),
  row(MutableOrderedMap, "MutableOrderedMap", mapValue),
  row(MutableOrderedSet, "MutableOrderedSet", setValue),
  row(MutableQueue, "MutableQueue", list),
  row(MutableSequence, "MutableSequence", list),
  row(MutableStack, "MutableStack", list),
  row(MutableTrie, "MutableTrie", setValue),
  row(OrderedSet, "OrderedSet", setValue),
  row(Queue, "Queue", list),
  row(Rope, "Rope", rope),
  row(SegmentTree, "SegmentTree", list),
  row(SparseTable, "SparseTable", sparse),
  row(Stack, "Stack", list),
  row(SuffixArray, "SuffixArray", (value) => [
    value.size,
    { longestRepeat: value.longestRepeat() },
  ]),
  row(Trie, "Trie", (value, context) => {
    const words: readonly string[] = value.prefix("");

    return setValue(
      { size: words.length, [Symbol.iterator]: () => words[Symbol.iterator]() },
      context
    );
  }),
  row<TypedMap<object, PropertyKey>>(TypedMap, "TypedMap", (value, context) => {
    const data = readTypedMap(value);

    return record("TypedMap", undefined, data.size, data.entries, context);
  }),
  row<WordMatcher>(WordMatcher, "WordMatcher", (value, context) => {
    const words = readWords(value);

    return setValue(
      { size: words.length, [Symbol.iterator]: () => words[Symbol.iterator]() },
      context
    );
  }),
];

for (const entry of table) {
  Object.defineProperty(entry.type.prototype, symbol, {
    configurable: true,
    enumerable: false,
    writable: true,
    // oxlint-disable-next-line anti-slop/no-object-parameters -- Node calls the hook with the inspected instance as this.
    value(this: object, depth: number | null, options: InspectOptions, inspect: Inspector): string {
      if (depth !== null && depth < 0) {
        return `[${entry.name}]`;
      }

      if (active.has(this)) {
        return "[Circular]";
      }

      active.add(this);

      try {
        const raw = options.maxArrayLength;
        const limit = raw === null || raw === Infinity ? Infinity : (raw ?? 100);
        const result = entry.content(this, { name: entry.name, limit, options, inspect, depth });

        if (typeof result === "string") {
          return result;
        }

        const [size, plain] = result;
        const label = size === undefined ? entry.name : `${entry.name}(${size})`;

        return `${label} ${inspect(plain, { ...options, depth })}`;
      } finally {
        active.delete(this);
      }
    },
  });
}
