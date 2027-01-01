import { compareNumbers } from "../comparator";
import { at, read } from "../internal/array";
import { IndexedHeap } from "../mutable/indexed-heap";
import type { AnyGraph, AnyVertex, Graph, VertexArgument } from "../persistent/graph";
import type { IsClosedKeys, NameLookup } from "../types/fields";
import type { Acyclic } from "../types/reachability";
import type { ReachabilityOf, WeightOf } from "./all-distances";

type Adjacency = Readonly<Record<string, readonly string[]>>;

type TopologicalSortOf<S> =
  S extends Graph<infer A, infer Keys>
    ? IsClosedKeys<Keys> extends true
      ? A extends unknown
        ? TopologicalSortResult<A>
        : never
      : readonly string[] | undefined
    : never;

type FindCycleOf<S> =
  S extends Graph<infer A, infer Keys>
    ? IsClosedKeys<Keys> extends true
      ? A extends unknown
        ? FindCycleResult<A>
        : never
      : CycleTuple<string> | undefined
    : never;

/** Known names keep the exact path type; an open graph widens paths for non-literal names. */
type NamedPath<S, From extends string, To extends string, Result> =
  S extends Graph<infer A, infer Keys>
    ? NameLookup<
        A,
        Keys,
        From,
        NameLookup<A, Keys, To, Result, PathValue<string> | undefined>,
        PathValue<string> | undefined
      >
    : never;

type ShortestPathOf<S, From extends string, To extends string> =
  S extends Graph<infer A, infer _Keys>
    ? NamedPath<S, From, To, ShortestPathResult<A, From, To>>
    : never;

type WeightedShortestPathOf<S, From extends string, To extends string> =
  S extends Graph<infer A, infer _Keys>
    ? NamedPath<S, From, To, WeightedShortestPathResult<A, From, To>>
    : never;

type ComponentsOf<S> = readonly (readonly [AnyVertex<S>, ...AnyVertex<S>[]])[];

type CycleTuple<V extends string> = readonly [V, ...V[]];

export interface PathValue<V extends string> {
  readonly path: readonly [V, ...V[]];
  readonly distance: number;
}

type WeightFn<V extends string> = (from: V, to: V) => number;

type TopologicalSortResult<G extends Adjacency> =
  Acyclic<G> extends infer Result
    ? [Result] extends [true]
      ? readonly (keyof G & string)[]
      : [Result] extends [false]
        ? undefined
        : readonly (keyof G & string)[] | undefined
    : never;

type FindCycleResult<G extends Adjacency> =
  Acyclic<G> extends infer Result
    ? [Result] extends [true]
      ? undefined
      : [Result] extends [false]
        ? CycleTuple<keyof G & string>
        : CycleTuple<keyof G & string> | undefined
    : never;

type ShortestPathFor<G extends Adjacency, From extends string, To extends string> =
  ReachabilityOf<G, From, To> extends infer Result
    ? [Result] extends [never]
      ? PathValue<keyof G & string> | undefined
      : [Result] extends [true]
        ? PathValue<keyof G & string>
        : [Result] extends [false]
          ? undefined
          : PathValue<keyof G & string> | undefined
    : never;

type ShortestPathResult<
  G extends Adjacency,
  From extends string,
  To extends string,
> = G extends unknown ? ShortestPathFor<G, From, To> : never;

type WeightedShortestPathFor<G extends Adjacency, From extends string, To extends string> =
  ReachabilityOf<G, From, To> extends infer Result
    ? [Result] extends [never]
      ? PathValue<keyof G & string> | undefined
      : [Result] extends [false]
        ? undefined
        : PathValue<keyof G & string> | undefined
    : never;

type WeightedShortestPathResult<
  G extends Adjacency,
  From extends string,
  To extends string,
> = G extends unknown ? WeightedShortestPathFor<G, From, To> : never;

interface Snapshot<V extends string> {
  readonly names: readonly V[];
  readonly ids: ReadonlyMap<string, number>;
  readonly next: readonly (readonly number[])[];
}

const snapshot = (graph: AnyGraph): Snapshot<string> => {
  const names = graph.vertices();
  const ids = new Map<string, number>();

  for (const name of names) {
    ids.set(name, ids.size);
  }

  const next: (readonly number[])[] = [];

  for (const name of names) {
    const targets: readonly string[] = graph.neighbors(name);
    const row: number[] = [];

    for (const target of targets) {
      const id = ids.get(target);

      if (id === undefined) {
        throw new RangeError(`Unknown target vertex: ${target}`);
      }

      row.push(id);
    }

    next.push(row);
  }

  return { names, ids, next };
};

const toTuple = <V extends string>(values: readonly V[]): readonly [V, ...V[]] => {
  const [first, ...rest] = values;

  if (first === undefined) {
    throw new RangeError("Expected a non-empty sequence");
  }

  const result: readonly [V, ...V[]] = [first, ...rest];

  return Object.freeze(result);
};

const kahn = <V extends string>(data: Snapshot<V>): readonly V[] | undefined => {
  const count = data.names.length;
  const indegree = new Int32Array(count);

  for (const targets of data.next) {
    for (const target of targets) {
      indegree[target] = at(indegree, target) + 1;
    }
  }

  const queue: number[] = [];

  for (let vertex = 0; vertex < count; vertex += 1) {
    if (at(indegree, vertex) === 0) {
      queue.push(vertex);
    }
  }

  for (let head = 0; head < queue.length; head += 1) {
    const vertex = read(queue, head);

    for (const target of read(data.next, vertex)) {
      const remaining = at(indegree, target) - 1;

      indegree[target] = remaining;

      if (remaining === 0) {
        queue.push(target);
      }
    }
  }

  if (queue.length !== count) {
    return undefined;
  }

  return Object.freeze(queue.map((vertex) => read(data.names, vertex)));
};

const traceCycle = <V extends string>(
  data: Snapshot<V>,
  parents: Int32Array,
  vertex: number,
  target: number
): readonly [V, ...V[]] => {
  const reversed: V[] = [];
  let current = vertex;

  while (current !== target) {
    reversed.push(read(data.names, current));
    const parent = at(parents, current);

    if (parent === -1) {
      throw new RangeError("Missing DFS parent");
    }

    current = parent;
  }

  const cycle: V[] = [read(data.names, target)];

  for (let index = reversed.length - 1; index >= 0; index -= 1) {
    cycle.push(read(reversed, index));
  }

  return toTuple(cycle);
};

const findOneCycle = <V extends string>(data: Snapshot<V>): readonly [V, ...V[]] | undefined => {
  const count = data.names.length;
  // 0 is unvisited, 1 is on the current DFS path, and 2 is finished.
  const state = new Uint8Array(count);
  const parents = new Int32Array(count).fill(-1);
  const vertices: number[] = [];
  const edges: number[] = [];

  for (let root = 0; root < count; root += 1) {
    if (at(state, root) !== 0) {
      continue;
    }

    state[root] = 1;
    vertices.push(root);
    edges.push(0);

    while (vertices.length > 0) {
      const top = vertices.length - 1;
      const vertex = read(vertices, top);
      const edge = read(edges, top);
      const targets = read(data.next, vertex);

      if (edge >= targets.length) {
        state[vertex] = 2;
        vertices.pop();
        edges.pop();
        continue;
      }

      edges[top] = edge + 1;
      const target = read(targets, edge);
      const targetState = at(state, target);

      if (targetState === 0) {
        parents[target] = vertex;
        state[target] = 1;
        vertices.push(target);
        edges.push(0);
      } else if (targetState === 1) {
        return traceCycle(data, parents, vertex, target);
      }
    }
  }

  return undefined;
};

interface Search {
  /** Reached vertices with their final distance, nearest first. */
  readonly distances: Map<string, number>;
  readonly parents: Map<string, string>;
}

/** Visit vertices nearest first, and stop at the target. Every edge costs one. */
const searchByEdges = (graph: AnyGraph, source: string, target?: string): Search => {
  const distances = new Map([[source, 0]]);
  const parents = new Map<string, string>();

  // The loop also visits entries that it adds.
  for (const [vertex, distance] of distances) {
    if (vertex === target) {
      break;
    }

    for (const next of graph.neighbors(vertex)) {
      if (!distances.has(next)) {
        distances.set(next, distance + 1);
        parents.set(next, vertex);
      }
    }
  }

  return { distances, parents };
};

/** Dijkstra: visit vertices nearest first, and stop at the target. */
const searchByWeight = (
  graph: AnyGraph,
  weight: WeightFn<string>,
  source: string,
  target?: string
): Search => {
  const distances = new Map<string, number>();
  const parents = new Map<string, string>();
  const heap = new IndexedHeap<string, number>(compareNumbers).set(source, 0);

  for (let entry = heap.pop(); entry !== undefined; entry = heap.pop()) {
    const [vertex, distance] = entry;
    distances.set(vertex, distance);

    if (vertex === target) {
      break;
    }

    for (const next of graph.neighbors(vertex)) {
      const cost = weight(vertex, next);

      if (Number.isNaN(cost) || cost < 0) {
        throw new RangeError("Edge weight must be a non-negative number");
      }

      const total = distance + cost;

      if (total < Number.POSITIVE_INFINITY && !distances.has(next) && heap.improve(next, total)) {
        parents.set(next, vertex);
      }
    }
  }

  return { distances, parents };
};

const search = (
  graph: AnyGraph,
  weight: WeightFn<string> | undefined,
  source: string,
  target?: string
): Search =>
  weight === undefined
    ? searchByEdges(graph, source, target)
    : searchByWeight(graph, weight, source, target);

interface TarjanResult {
  readonly component: Int32Array;
  readonly count: number;
}

const pushTarjanVertex = (
  vertex: number,
  discovery: number,
  index: Int32Array,
  low: Int32Array,
  stack: number[],
  onStack: Uint8Array,
  vertices: number[],
  edges: number[]
): void => {
  index[vertex] = discovery;
  low[vertex] = discovery;
  stack.push(vertex);
  onStack[vertex] = 1;
  vertices.push(vertex);
  edges.push(0);
};

const closeTarjanComponent = (
  vertex: number,
  stack: number[],
  onStack: Uint8Array,
  component: Int32Array,
  componentCount: number
): number => {
  let member = -1;

  while (member !== vertex) {
    member = read(stack, stack.length - 1);
    stack.pop();
    onStack[member] = 0;
    component[member] = componentCount;
  }

  return componentCount + 1;
};

const relaxLow = (
  low: Int32Array,
  vertex: number,
  target: number,
  index: Int32Array,
  onStack: Uint8Array
): void => {
  if (at(onStack, target) === 1) {
    const targetIndex = at(index, target);

    if (targetIndex < at(low, vertex)) {
      low[vertex] = targetIndex;
    }
  }
};

const propagateLow = (vertices: number[], low: Int32Array, vertexLow: number): void => {
  if (vertices.length > 0) {
    const parent = read(vertices, vertices.length - 1);

    if (vertexLow < at(low, parent)) {
      low[parent] = vertexLow;
    }
  }
};

const tarjan = <V extends string>(data: Snapshot<V>): TarjanResult => {
  const count = data.names.length;
  const index = new Int32Array(count).fill(-1);
  const low = new Int32Array(count);
  const onStack = new Uint8Array(count);
  const component = new Int32Array(count).fill(-1);
  const stack: number[] = [];
  const vertices: number[] = [];
  const edges: number[] = [];
  let discovery = 0;
  let componentCount = 0;

  for (let root = 0; root < count; root += 1) {
    if (at(index, root) !== -1) {
      continue;
    }

    pushTarjanVertex(root, discovery, index, low, stack, onStack, vertices, edges);
    discovery += 1;

    while (vertices.length > 0) {
      const top = vertices.length - 1;
      const vertex = read(vertices, top);
      const edge = read(edges, top);
      const targets = read(data.next, vertex);

      if (edge < targets.length) {
        edges[top] = edge + 1;
        const target = read(targets, edge);

        if (at(index, target) === -1) {
          pushTarjanVertex(target, discovery, index, low, stack, onStack, vertices, edges);
          discovery += 1;
        } else {
          relaxLow(low, vertex, target, index, onStack);
        }

        continue;
      }

      vertices.pop();
      edges.pop();
      const vertexLow = at(low, vertex);

      if (vertexLow === at(index, vertex)) {
        componentCount = closeTarjanComponent(vertex, stack, onStack, component, componentCount);
      }

      propagateLow(vertices, low, vertexLow);
    }
  }

  return { component, count: componentCount };
};

const groupByComponent = (
  count: number,
  component: Int32Array,
  componentCount: number
): number[][] => {
  const members: number[][] = Array.from({ length: componentCount }, () => []);

  for (let vertex = 0; vertex < count; vertex += 1) {
    read(members, at(component, vertex)).push(vertex);
  }

  return members;
};

const addCondensedEdge = (
  current: number,
  target: number,
  component: Int32Array,
  seen: Int32Array,
  outgoing: number[][]
): void => {
  const targetComponent = at(component, target);

  if (targetComponent === current || at(seen, targetComponent) === current) {
    return;
  }

  seen[targetComponent] = current;
  read(outgoing, current).push(targetComponent);
};

const condense = <V extends string>(
  data: Snapshot<V>,
  component: Int32Array,
  members: readonly (readonly number[])[]
): number[][] => {
  const outgoing: number[][] = Array.from({ length: members.length }, () => []);
  const seen = new Int32Array(members.length).fill(-1);

  for (let current = 0; current < members.length; current += 1) {
    for (const vertex of read(members, current)) {
      for (const target of read(data.next, vertex)) {
        addCondensedEdge(current, target, component, seen, outgoing);
      }
    }
  }

  return outgoing;
};

const orderComponents = (
  count: number,
  members: readonly (readonly number[])[],
  outgoing: readonly (readonly number[])[]
): number[] => {
  const componentCount = members.length;
  const indegree = new Int32Array(componentCount);
  const starts = new Int32Array(count).fill(-1);

  for (let current = 0; current < componentCount; current += 1) {
    starts[read(read(members, current), 0)] = current;

    for (const target of read(outgoing, current)) {
      indegree[target] = at(indegree, target) + 1;
    }
  }

  const order: number[] = [];

  for (let vertex = 0; vertex < count; vertex += 1) {
    const current = at(starts, vertex);

    if (current !== -1 && at(indegree, current) === 0) {
      order.push(current);
    }
  }

  for (let head = 0; head < order.length; head += 1) {
    const current = read(order, head);

    for (const target of read(outgoing, current)) {
      const remaining = at(indegree, target) - 1;

      indegree[target] = remaining;

      if (remaining === 0) {
        order.push(target);
      }
    }
  }

  return order;
};

const componentsOf = <V extends string>(data: Snapshot<V>): readonly (readonly [V, ...V[]])[] => {
  const { component, count: componentCount } = tarjan(data);
  const members = groupByComponent(data.names.length, component, componentCount);
  const outgoing = condense(data, component, members);
  const order = orderComponents(data.names.length, members, outgoing);

  const result = order.map((current) =>
    toTuple(read(members, current).map((vertex) => read(data.names, vertex)))
  );

  return Object.freeze(result);
};

/**
 * Return one topological order with Kahn's algorithm, or `undefined` when a cycle exists.
 *
 * Every vertex precedes its targets. Ties follow vertex insertion order and neighbor order.
 * Runs in O(V + E) time and O(V + E) space without recursion.
 */
export {
  allDistances,
  type DistanceTable,
  type ReachabilityOf,
  type WeightOf,
} from "./all-distances";

export function topologicalSort<S extends AnyGraph>(graph: S): TopologicalSortOf<S>;
export function topologicalSort(graph: AnyGraph): readonly string[] | undefined {
  return kahn(snapshot(graph));
}

/**
 * Return the vertices of one directed cycle in edge order, without repeating the first at the end.
 *
 * A self edge returns one vertex. Iterative depth-first search takes O(V + E) time and space.
 */
export function findCycle<S extends AnyGraph>(graph: S): FindCycleOf<S>;
export function findCycle(graph: AnyGraph): readonly [string, ...string[]] | undefined {
  return findOneCycle(snapshot(graph));
}

/**
 * Find the shortest path from `from` to `to`.
 *
 * Without a weight, breadth-first search treats every edge as cost 1. With a weight, Dijkstra's
 * algorithm uses an indexed heap, throws `RangeError` when the weight of a visited edge is
 * negative or NaN, and ignores edges whose weight is `Infinity`. A missing vertex returns
 * `undefined`. Runs in O(V + E) time without a weight, or O((V + E) log V) time with one, and uses
 * O(V + E) space.
 */
export function shortestPath<
  S extends AnyGraph,
  const From extends string,
  const To extends string,
>(graph: S, from: VertexArgument<S, From>, to: VertexArgument<S, To>): ShortestPathOf<S, From, To>;
export function shortestPath<
  S extends AnyGraph,
  const From extends string,
  const To extends string,
>(
  graph: S,
  from: VertexArgument<S, From>,
  to: VertexArgument<S, To>,
  weight: WeightOf<S>
): WeightedShortestPathOf<S, From, To>;
export function shortestPath(
  graph: AnyGraph,
  from: string,
  to: string,
  weight?: WeightFn<string>
): PathValue<string> | undefined {
  if (!graph.hasVertex(from)) {
    return undefined;
  }

  const { distances, parents } = search(graph, weight, from, to);
  const distance = distances.get(to);

  if (distance === undefined) {
    return undefined;
  }

  const reversed = [to];

  for (let step = parents.get(to); step !== undefined; step = parents.get(step)) {
    reversed.push(step);
  }

  return { path: toTuple(reversed.toReversed()), distance };
}

/**
 * Return distances from `from` to every reachable vertex, ordered by increasing distance.
 *
 * The search shares the shortest-path implementation, with breadth-first search by default or
 * Dijkstra's algorithm with a weight. A missing vertex returns an empty map. Runs in O(V + E)
 * time without a weight, or O((V + E) log V) time with one, and uses O(V + E) space.
 */
export function distancesFrom<S extends AnyGraph, const From extends string>(
  graph: S,
  from: VertexArgument<S, From>,
  weight?: WeightOf<S>
): ReadonlyMap<AnyVertex<S>, number>;
export function distancesFrom(
  graph: AnyGraph,
  from: string,
  weight?: WeightFn<string>
): ReadonlyMap<string, number> {
  return graph.hasVertex(from) ? search(graph, weight, from).distances : new Map();
}

/**
 * Partition the vertices into strongly connected components in topological order.
 *
 * Each component comes before every component it can reach, and both levels are frozen.
 * Members of each component follow vertex insertion order, but independent components need not:
 * components with no incoming edges come first in insertion order of their earliest member, and a
 * component that becomes ready is appended when its last predecessor is processed, following the
 * first-seen order of that predecessor's outgoing edges (member order, then neighbor order).
 * Iterative Tarjan traversal takes O(V + E) time and space without recursion.
 */
export function stronglyConnectedComponents<S extends AnyGraph>(graph: S): ComponentsOf<S>;
export function stronglyConnectedComponents(
  graph: AnyGraph
): readonly (readonly [string, ...string[]])[] {
  return componentsOf(snapshot(graph));
}
