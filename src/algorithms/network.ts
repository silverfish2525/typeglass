import { at, read } from "../internal/array";
import { DisjointSet } from "../mutable/disjoint-set";
import type { Checked, IsOpenKey, IsUnion, Rejected } from "../types/literal";

/** A connection between two vertices. */
export interface Edge<V> {
  readonly from: V;
  readonly to: V;
  readonly weight: number;
}

type VertexOf<E extends Edge<unknown>> = E["from" | "to"];

type IsNegative<W extends number> = W extends number
  ? `${W}` extends `-${string}`
    ? true
    : false
  : never;

/** Whether no literal weight can be negative. A dynamic weight can be. */
type AllPositive<W extends number> =
  true extends IsNegative<W> ? false : true extends IsOpenKey<`${W}`> ? false : true;

/** Without negative weights there is no negative cycle, so the result always exists. */
type Distances<E extends Edge<unknown>> =
  AllPositive<E["weight"]> extends true
    ? ReadonlyMap<VertexOf<E>, number>
    : ReadonlyMap<VertexOf<E>, number> | undefined;

type ValidCapacity<W extends number> =
  true extends IsNegative<W> ? Rejected<"A capacity must not be negative."> : unknown;

type ValidSink<Source, Sink> = true extends IsUnion<Source> | IsUnion<Sink>
  ? never
  : [Source, Sink] extends [bigint | boolean | number | string, Source]
    ? true extends IsOpenKey<`${Source & (bigint | boolean | number | string)}`>
      ? never
      : Rejected<"Source and sink must differ.">
    : never;

/**
 * Minimum spanning forest (Kruskal): undirected, stable ties. Returns a frozen outer array holding
 * the caller's edge objects, which are not frozen. O(E log E).
 */
export const minimumSpanningForest = <const E extends Edge<unknown>>(
  edges: readonly E[]
): readonly E[] => {
  for (const edge of edges) {
    if (Number.isNaN(edge.weight)) {
      throw new RangeError("Edge weight must not be NaN");
    }
  }

  const sorted = edges.toSorted((left, right) => left.weight - right.weight);
  const groups = DisjointSet.from<unknown>([]);
  const forest: E[] = [];

  for (const edge of sorted) {
    groups.add(edge.from);
    groups.add(edge.to);

    if (groups.union(edge.from, edge.to)) {
      forest.push(edge);
    }
  }

  return Object.freeze(forest);
};

/**
 * Shortest distances from `source` (Bellman-Ford), or `undefined` for a reachable negative cycle.
 * Only reachable vertices are present. A weight of `Infinity` means no edge. Throws `RangeError`
 * for a NaN or `-Infinity` weight. Negative cycles are found reliably while distances are safe
 * integers, or while weights are large enough that adding one changes the distance. Time O(V E).
 */
export function shortestDistances<const E extends Edge<unknown>>(
  edges: readonly E[],
  source: NoInfer<VertexOf<E>>
): Distances<E>;
export function shortestDistances<V>(
  edges: readonly Edge<V>[],
  source: V
): ReadonlyMap<V, number> | undefined {
  const vertices = new Set<V>([source]);

  for (const edge of edges) {
    if (Number.isNaN(edge.weight) || edge.weight === Number.NEGATIVE_INFINITY) {
      throw new RangeError("Edge weight must not be NaN or negative infinity");
    }

    vertices.add(edge.from);
    vertices.add(edge.to);
  }

  const distances = new Map<V, number>([[source, 0]]);

  const relax = (edge: Edge<V>): boolean => {
    if (edge.weight === Number.POSITIVE_INFINITY) {
      return false;
    }

    const from = distances.get(edge.from);

    if (from === undefined) {
      return false;
    }

    const next = from + edge.weight;
    const current = distances.get(edge.to);

    if (current !== undefined && current <= next) {
      return false;
    }

    distances.set(edge.to, next);

    return true;
  };

  for (let pass = 1; pass < vertices.size; pass += 1) {
    let changed = false;

    for (const edge of edges) {
      changed = relax(edge) || changed;
    }

    if (!changed) {
      return distances;
    }
  }

  for (const edge of edges) {
    if (relax(edge)) {
      return undefined;
    }
  }

  return distances;
}

/**
 * Maximum flow (Dinic): weight is capacity, parallel edges add, infinite path returns Infinity.
 * Throws RangeError for source equal to sink or a negative or NaN capacity. Time O(V^2 E).
 */
export const maximumFlow = <
  const E extends Edge<unknown>,
  const Source extends VertexOf<E>,
  const Sink extends VertexOf<E>,
>(
  edges: readonly (E & { readonly weight: ValidCapacity<E["weight"]> })[],
  source: Source,
  sink: Checked<ValidSink<Source, Sink>, Sink>
): number => {
  for (const edge of edges) {
    if (Number.isNaN(edge.weight) || edge.weight < 0) {
      throw new RangeError("Edge capacity must be a non-negative number");
    }
  }

  const ids = new Map<VertexOf<E>, number>();

  const idOf = (vertex: VertexOf<E>): number => {
    const id = ids.get(vertex) ?? ids.size;
    ids.set(vertex, id);

    return id;
  };

  const sourceId = idOf(source);
  const sinkId = idOf(sink);

  if (sourceId === sinkId) {
    throw new RangeError("Source and sink must differ");
  }

  for (const edge of edges) {
    idOf(edge.from);
    idOf(edge.to);
  }

  const count = ids.size;
  const adjacency: number[][] = Array.from({ length: count }, () => []);
  const targets: number[] = [];
  const capacities: number[] = [];

  for (const edge of edges) {
    const from = idOf(edge.from);
    const to = idOf(edge.to);
    read(adjacency, from).push(targets.length);
    targets.push(to);
    capacities.push(edge.weight);
    read(adjacency, to).push(targets.length);
    targets.push(from);
    capacities.push(0);
  }

  const levels = (): number[] => {
    const level = Array.from({ length: count }, () => -1);
    const queue = [sourceId];
    level[sourceId] = 0;

    for (let head = 0; head < queue.length; head += 1) {
      const vertex = read(queue, head);

      for (const edgeIndex of read(adjacency, vertex)) {
        const target = read(targets, edgeIndex);

        if (read(capacities, edgeIndex) > 0 && read(level, target) === -1) {
          level[target] = read(level, vertex) + 1;
          queue.push(target);
        }
      }
    }

    return level;
  };

  const pushPath = (level: readonly number[], nextEdge: number[]): number => {
    const vertices = [sourceId];
    const path: number[] = [];
    const bottlenecks = [Number.POSITIVE_INFINITY];

    while (vertices.length > 0) {
      const vertex = read(vertices, vertices.length - 1);

      if (vertex === sinkId) {
        const pushed = read(bottlenecks, bottlenecks.length - 1);

        if (pushed === Number.POSITIVE_INFINITY) {
          return pushed;
        }

        for (const edgeIndex of path) {
          const reverse = edgeIndex % 2 === 0 ? edgeIndex + 1 : edgeIndex - 1;

          capacities[edgeIndex] = read(capacities, edgeIndex) - pushed;
          capacities[reverse] = read(capacities, reverse) + pushed;
        }

        return pushed;
      }

      const row = read(adjacency, vertex);
      let position = read(nextEdge, vertex);
      let advanced = false;

      while (position < row.length) {
        const edgeIndex = read(row, position);
        const target = read(targets, edgeIndex);

        if (read(capacities, edgeIndex) > 0 && read(level, target) === read(level, vertex) + 1) {
          vertices.push(target);
          path.push(edgeIndex);
          bottlenecks.push(
            Math.min(read(bottlenecks, bottlenecks.length - 1), read(capacities, edgeIndex))
          );
          advanced = true;
          break;
        }

        position += 1;
      }

      nextEdge[vertex] = position;

      if (advanced) {
        continue;
      }

      if (vertices.length === 1) {
        break;
      }

      vertices.pop();
      path.pop();
      bottlenecks.pop();
      const parent = read(vertices, vertices.length - 1);
      nextEdge[parent] = read(nextEdge, parent) + 1;
    }

    return 0;
  };

  let total = 0;

  for (;;) {
    const level = levels();

    if (read(level, sinkId) === -1) {
      return total;
    }

    const nextEdge = Array.from({ length: count }, () => 0);

    for (let pushed = pushPath(level, nextEdge); pushed > 0; pushed = pushPath(level, nextEdge)) {
      if (pushed === Number.POSITIVE_INFINITY) {
        return pushed;
      }

      total += pushed;

      if (total === Number.POSITIVE_INFINITY) {
        return total;
      }
    }
  }
};

/**
 * Maximum bipartite matching (Hopcroft-Karp) over allowed pairs, without recursion.
 * Returns the chosen input pairs in first input order of their left side, wrapped in a frozen
 * outer array; the input pair objects themselves stay the caller's and are not frozen.
 * Time O(E sqrt(V)), Space O(V + E). Pairs are ordered by left values on the left and right values
 * on the right, so the same value may appear on both sides.
 */
export const maximumMatching = <const Pairs extends readonly (readonly [unknown, unknown])[]>(
  pairs: Pairs
): readonly Pairs[number][] => {
  const leftIds = new Map<Pairs[number][0], number>();
  const rightIds = new Map<Pairs[number][1], number>();
  const adjacency: (readonly [number, Pairs[number]])[][] = [];

  for (const pair of pairs) {
    // oxlint-disable-next-line eslint/prefer-destructuring -- Reading positions must not run a pair's iterator.
    const leftValue = pair[0];
    // oxlint-disable-next-line eslint/prefer-destructuring -- Reading positions must not run a pair's iterator.
    const rightValue = pair[1];
    const left = leftIds.get(leftValue);
    const leftId = left ?? leftIds.size;

    if (left === undefined) {
      leftIds.set(leftValue, leftId);
      adjacency.push([]);
    }

    const right = rightIds.get(rightValue);
    const rightId = right ?? rightIds.size;

    if (right === undefined) {
      rightIds.set(rightValue, rightId);
    }

    const entry: readonly [number, Pairs[number]] = [rightId, pair];
    read(adjacency, leftId).push(entry);
  }

  const leftCount = leftIds.size;
  const rightCount = rightIds.size;
  const matchLeft = new Int32Array(leftCount).fill(-1);
  const matchRight = new Int32Array(rightCount).fill(-1);
  const matchedPair: (Pairs[number] | undefined)[] = Array.from({ length: leftCount });
  const infinity = leftCount + 1;
  const distance = new Int32Array(leftCount);

  const bfs = (): number => {
    const queue: number[] = [];

    for (let left = 0; left < leftCount; left += 1) {
      if (at(matchLeft, left) === -1) {
        distance[left] = 0;
        queue.push(left);
      } else {
        distance[left] = infinity;
      }
    }

    let shortest = infinity;

    for (let head = 0; head < queue.length; head += 1) {
      const left = read(queue, head);
      const level = at(distance, left);

      if (level + 1 > shortest) {
        continue;
      }

      for (const [right] of read(adjacency, left)) {
        const next = at(matchRight, right);

        if (next === -1) {
          shortest = Math.min(shortest, level + 1);
        } else if (at(distance, next) === infinity) {
          distance[next] = level + 1;
          queue.push(next);
        }
      }
    }

    return shortest;
  };

  const augment = (root: number, shortest: number): boolean => {
    const lefts: number[] = [root];
    const positions: number[] = [0];
    const via: (readonly [number, Pairs[number]])[] = [];

    while (lefts.length > 0) {
      const top = lefts.length - 1;
      const left = read(lefts, top);
      const edges = read(adjacency, left);
      let position = read(positions, top);
      let descended = false;

      while (position < edges.length) {
        const edge = read(edges, position);
        position += 1;
        positions[top] = position;
        const [right, pair] = edge;
        const matched = at(matchRight, right);

        if (matched === -1) {
          if (at(distance, left) + 1 !== shortest) {
            continue;
          }

          matchLeft[left] = right;
          matchRight[right] = left;
          matchedPair[left] = pair;

          for (let index = top - 1; index >= 0; index -= 1) {
            const parent = read(lefts, index);
            const [parentRight, parentPair] = read(via, index);

            matchLeft[parent] = parentRight;
            matchRight[parentRight] = parent;
            matchedPair[parent] = parentPair;
          }

          return true;
        }

        if (at(distance, matched) === at(distance, left) + 1) {
          via.push(edge);
          lefts.push(matched);
          positions.push(0);
          descended = true;
          break;
        }
      }

      if (descended) {
        continue;
      }

      distance[left] = infinity;
      lefts.pop();
      positions.pop();

      if (lefts.length > 0) {
        via.pop();
      }
    }

    return false;
  };

  for (;;) {
    const shortest = bfs();

    if (shortest === infinity) {
      break;
    }

    for (let left = 0; left < leftCount; left += 1) {
      if (at(matchLeft, left) === -1) {
        augment(left, shortest);
      }
    }
  }

  const result: Pairs[number][] = [];

  for (let left = 0; left < leftCount; left += 1) {
    const pair = matchedPair[left];

    if (pair !== undefined) {
      result.push(pair);
    }
  }

  return Object.freeze(result);
};
