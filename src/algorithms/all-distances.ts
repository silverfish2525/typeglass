import { compareNumbers } from "../comparator";
import { missingTypedValue, read } from "../internal/array";
import { IndexedHeap } from "../mutable/indexed-heap";
import type { AnyGraph, AnyVertex, Graph, VertexArgument } from "../persistent/graph";
import type { FieldKeys, NameLookup } from "../types/fields";
import type { IsUntyped, Settle } from "../types/literal";
import type { Reachability } from "../types/reachability";

type Adjacency = Readonly<Record<string, readonly string[]>>;

export type WeightOf<S> = (from: AnyVertex<S>, to: AnyVertex<S>) => number;

/** Reachability between two names; an open key set allows non-literal names and widens them. */
export type ReachabilityOf<
  G extends Adjacency,
  From extends string,
  To extends string,
  Keys extends PropertyKey = FieldKeys<G>,
> = true extends IsUntyped<From> | IsUntyped<To>
  ? boolean
  : G extends unknown
    ? NameLookup<
        G,
        Keys,
        From,
        NameLookup<
          G,
          Keys,
          To,
          Reachability<G, Settle<From, keyof G & string>, Settle<To, keyof G & string>>,
          boolean
        >,
        boolean
      >
    : never;

type AdjacencyOf<S extends AnyGraph> = S extends Graph<infer A, infer _Keys> ? A : never;

type GraphKeysOf<S extends AnyGraph> = S extends Graph<infer _A, infer Keys> ? Keys : PropertyKey;

type TableKey<S extends AnyGraph> = IsUntyped<S> extends true ? string : AnyVertex<S>;

type DistanceOf<
  S extends AnyGraph,
  From extends string,
  To extends string,
  Weighted extends boolean,
> =
  IsUntyped<S> extends true
    ? number | undefined
    : ReachabilityOf<AdjacencyOf<S>, From, To, GraphKeysOf<S>> extends infer Result
      ? [Result] extends [never]
        ? number | undefined
        : [Result] extends [false]
          ? undefined
          : [Result] extends [true]
            ? Weighted extends false
              ? number
              : number | undefined
            : number | undefined
      : never;

export interface DistanceTable<S extends AnyGraph = AnyGraph, Weighted extends boolean = boolean> {
  readonly vertices: readonly TableKey<S>[];
  readonly distance: <const From extends string, const To extends string>(
    from: VertexArgument<S, From>,
    to: VertexArgument<S, To>
  ) => DistanceOf<S, From, To, Weighted>;
  /** Return distances to reachable vertices, nearest first; equal distances follow the order of `vertices`. */
  readonly distancesFrom: <const From extends string>(
    from: VertexArgument<S, From>
  ) => ReadonlyMap<TableKey<S>, number>;
}

export interface GraphSnapshot {
  readonly offsets: Int32Array;
  readonly targets: Int32Array;
  readonly weights: Float64Array | null;
}

/**
 * The same as `at` in internal/array. Engines optimize a function for the array types it sees. The
 * shared one sees more of them, which makes the loop below a third slower.
 */
const at = (view: Float64Array | Int32Array | Uint8Array, index: number): number =>
  view[index] ?? missingTypedValue();

type WeightFn = (from: string, to: string) => number;

export const snapshotGraph = (graph: AnyGraph, weight?: WeightFn): GraphSnapshot => {
  const names = graph.vertices();
  const count = names.length;
  const ids = new Map<string, number>();

  for (let index = 0; index < count; index += 1) {
    ids.set(read(names, index), index);
  }

  const offsets = new Int32Array(count + 1);
  const targetList: number[] = [];
  const weightList: number[] = [];

  for (let index = 0; index < count; index += 1) {
    offsets[index] = targetList.length;
    const name = read(names, index);

    for (const target of graph.neighbors(name)) {
      const id = ids.get(target);

      if (id === undefined) {
        throw new RangeError(`Unknown target vertex: ${target}`);
      }

      targetList.push(id);

      if (weight !== undefined) {
        const cost = weight(name, target);

        if (Number.isNaN(cost) || cost < 0) {
          throw new RangeError("Edge weight must be a non-negative number");
        }

        weightList.push(cost);
      }
    }
  }

  offsets[count] = targetList.length;

  return {
    offsets,
    targets: Int32Array.from(targetList),
    weights: weight === undefined ? null : Float64Array.from(weightList),
  };
};

const fillRow = (
  offsets: Int32Array,
  targets: Int32Array,
  weights: Float64Array | null,
  rows: Float64Array,
  base: number,
  source: number,
  queue: Int32Array,
  heap: IndexedHeap<number, number>,
  seen: Uint8Array
): void => {
  rows[base + source] = 0;

  if (weights === null) {
    let head = 0;
    let tail = 1;
    queue[0] = source;

    while (head < tail) {
      const vertex = at(queue, head);
      head += 1;
      const next = at(rows, base + vertex) + 1;
      const end = at(offsets, vertex + 1);

      for (let edge = at(offsets, vertex); edge < end; edge += 1) {
        const target = at(targets, edge);

        if (at(rows, base + target) === Number.POSITIVE_INFINITY) {
          rows[base + target] = next;
          queue[tail] = target;
          tail += 1;
        }
      }
    }

    return;
  }

  seen.fill(0);
  heap.set(source, 0);

  for (let entry = heap.pop(); entry !== undefined; entry = heap.pop()) {
    const [vertex, distance] = entry;
    seen[vertex] = 1;
    rows[base + vertex] = distance;
    const end = at(offsets, vertex + 1);

    for (let edge = at(offsets, vertex); edge < end; edge += 1) {
      const total = distance + at(weights, edge);
      const target = at(targets, edge);

      if (total < Number.POSITIVE_INFINITY && seen[target] === 0) {
        heap.improve(target, total);
      }
    }
  }
};

export const computeGraphRows = (
  offsets: Int32Array,
  targets: Int32Array,
  weights: Float64Array | null,
  start: number,
  count: number
): Float64Array => {
  const vertices = offsets.length - 1;
  const rows = new Float64Array(count * vertices);
  rows.fill(Number.POSITIVE_INFINITY);
  const queue = new Int32Array(vertices);
  const heap = new IndexedHeap<number, number>(compareNumbers);
  const seen = new Uint8Array(vertices);

  for (let source = start; source < start + count; source += 1) {
    fillRow(
      offsets,
      targets,
      weights,
      rows,
      (source - start) * vertices,
      source,
      queue,
      heap,
      seen
    );
  }

  return rows;
};

export const makeTable = (names: readonly string[], rows: Float64Array): DistanceTable => {
  const count = names.length;
  const ids = new Map<string, number>();

  for (let index = 0; index < count; index += 1) {
    ids.set(read(names, index), index);
  }

  function distance<const From extends string, const To extends string>(
    from: VertexArgument<AnyGraph, From>,
    to: VertexArgument<AnyGraph, To>
  ): DistanceOf<AnyGraph, From, To, boolean>;
  function distance(from: string, to: string): number | undefined {
    const source = ids.get(from);
    const target = ids.get(to);

    if (source === undefined || target === undefined) {
      return undefined;
    }

    const value = rows[source * count + target];

    return value !== undefined && Number.isFinite(value) ? value : undefined;
  }

  function distancesFrom<const From extends string>(
    from: VertexArgument<AnyGraph, From>
  ): ReadonlyMap<TableKey<AnyGraph>, number>;
  function distancesFrom(from: string): ReadonlyMap<string, number> {
    const map = new Map<string, number>();
    const source = ids.get(from);

    if (source === undefined) {
      return map;
    }

    const entries: { index: number; value: number }[] = [];
    const base = source * count;

    for (let index = 0; index < count; index += 1) {
      const value = rows[base + index];

      if (value !== undefined && Number.isFinite(value)) {
        entries.push({ index, value });
      }
    }

    entries.sort((left, right) => left.value - right.value || left.index - right.index);

    for (const entry of entries) {
      const name = names[entry.index];

      if (name !== undefined) {
        map.set(name, entry.value);
      }
    }

    return map;
  }

  return { vertices: names, distance, distancesFrom };
};

export function allDistances<S extends AnyGraph>(
  graph: S,
  weight?: undefined
): DistanceTable<S, false>;
export function allDistances<S extends AnyGraph>(
  graph: S,
  weight: WeightOf<S>
): DistanceTable<S, true>;
export function allDistances<S extends AnyGraph>(
  graph: S,
  weight: WeightOf<S> | undefined
): DistanceTable<S>;
export function allDistances(graph: AnyGraph, weight?: WeightFn): DistanceTable {
  const names = graph.vertices();
  const { offsets, targets, weights } = snapshotGraph(graph, weight);

  return makeTable(names, computeGraphRows(offsets, targets, weights, 0, names.length));
}
