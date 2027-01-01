import { toItems } from "../internal/array";
import { ReachIndex } from "../internal/reach-index";
import { plainKeys } from "../internal/record";
import type {
  AcceptsName,
  FieldKeys,
  IsClosedKeys,
  NameLookup,
  SourceFields,
} from "../types/fields";
import type { IsDynamicName, IsOpenKey, IsUnion, Meet, Settle } from "../types/literal";
import type { Reachability } from "../types/reachability";

type Adjacency = Readonly<Record<string, readonly string[]>>;

type Neighbors<L extends readonly string[]> = L extends string[]
  ? readonly L[number][]
  : Readonly<L>;

/** A required singleton slot proves membership even if another slot is uncertain. */
type Matches<L extends readonly string[], V extends string> = {
  [I in keyof L]: [Settle<L[I], string>] extends [V] ? ([V] extends [L[I]] ? true : false) : false;
};

type Includes<L extends readonly string[], V extends string> = V extends string
  ? [L[number]] extends [never]
    ? false
    : true extends IsOpenKey<V>
      ? boolean
      : [`${V}` & `${L[number]}`] extends [never]
        ? false
        : number extends L["length"]
          ? boolean
          : true extends Matches<L, V>[number]
            ? true
            : boolean
  : never;

type Edge<L extends readonly string[], V extends string> = L extends readonly string[]
  ? Includes<Neighbors<L>, V>
  : never;

/** An open dictionary can omit the source even when all of its stored lists contain the target. */
type HasEdgeAlt<A extends Adjacency, From extends string, To extends string> = [From] extends [
  keyof A & string,
]
  ? Edge<A[From], To> extends false
    ? false
    : true extends IsOpenKey<From>
      ? boolean
      : [A] extends [Required<Pick<A, From & keyof A>>]
        ? Edge<A[From], To>
        : boolean
  : false;

type HasEdgeFor<A extends Adjacency, From extends string, To extends string> = A extends unknown
  ? From extends unknown
    ? To extends unknown
      ? HasEdgeAlt<A, From, To>
      : never
    : never
  : never;

/** A `__proto__` key may be missing at runtime, so the graph cannot rely on the rest of its keys. */
type GraphKeysOne<A extends Adjacency> = "__proto__" extends keyof A
  ? PropertyKey
  : FieldKeys<SourceFields<A>>;

type GraphKeys<A extends Adjacency> = A extends unknown ? GraphKeysOne<A> : never;

/** Every alternative must name the targets of its own edges. */
type HasKnownTargets<A extends Adjacency> = A extends unknown
  ? [A[keyof A][number]] extends [keyof SourceFields<A> & string]
    ? true
    : false
  : never;

/** A graph whose vertex names are not known here. */
export type AnyGraph = Graph<Adjacency, PropertyKey>;

/** A closed key set names its vertices; an open one can contain any string. */
type AnyVertexOf<Keys extends PropertyKey> =
  IsClosedKeys<Keys> extends true ? Extract<Keys, string> : string;

type VertexBox<S> = S extends Graph<infer _A, infer Keys> ? [AnyVertexOf<Keys>] : never;

/** The vertices that every possible graph has. */
export type SharedVertex<S> =
  IsUnion<S> extends true
    ? string & Meet<VertexBox<S>>
    : S extends Graph<infer _A, infer Keys>
      ? string & AnyVertexOf<Keys>
      : never;

/** The vertices that any possible graph has. */
export type AnyVertex<S> = S extends Graph<infer _A, infer Keys> ? AnyVertexOf<Keys> : never;

/** Whether a graph may have keys outside the ones named in its type. */
export type IsOpenGraph<S> =
  S extends Graph<infer _A, infer Keys> ? (IsClosedKeys<Keys> extends true ? false : true) : true;

type NeighborsFor<A extends Adjacency, K extends string> = A extends unknown
  ? K extends unknown
    ? [K] extends [keyof A & string]
      ? Neighbors<A[K & keyof A]>
      : never
    : never
  : never;

type GraphNeighbors<S, K extends string> =
  S extends Graph<infer A, infer Keys>
    ? NameLookup<A, Keys, K, NeighborsFor<A, Settle<K, keyof A & string>>, readonly string[]>
    : never;

type ReachabilityFor<
  A extends Adjacency,
  From extends string,
  To extends string,
> = A extends unknown
  ? From extends unknown
    ? To extends unknown
      ? [From] extends [keyof A & string]
        ? [To] extends [keyof A & string]
          ? Reachability<
              A,
              Settle<From & keyof A & string, keyof A & string>,
              Settle<To & keyof A & string, keyof A & string>
            >
          : false
        : false
      : never
    : never
  : never;

type GraphCanReach<S, From extends string, To extends string> =
  S extends Graph<infer A, infer Keys>
    ? NameLookup<
        A,
        Keys,
        From,
        NameLookup<A, Keys, To, ReachabilityFor<A, From, To>, boolean>,
        boolean
      >
    : never;

type GraphHasEdge<S, From extends string, To extends string> =
  S extends Graph<infer A, infer Keys>
    ? NameLookup<A, Keys, From, NameLookup<A, Keys, To, HasEdgeFor<A, From, To>, boolean>, boolean>
    : never;

type GraphFields<S> = S extends Graph<infer A, infer _Keys> ? A : never;

/** Whether a name is accepted for a lookup on every possible graph in S. */
type GraphAcceptsName<S, Name extends string> =
  S extends Graph<infer A, infer Keys> ? AcceptsName<A, Keys, Name> : false;

type AllClosedGraphs<S> =
  S extends Graph<infer _A, infer Keys> ? (IsClosedKeys<Keys> extends true ? true : false) : false;

type GraphVertexGuard<S, Name extends string> =
  false extends AllClosedGraphs<S> ? never : IsDynamicName<Name> extends true ? unknown : never;

/**
 * A declared name, or another accepted name. The declared names of several possible graphs are the
 * shared ones, and listing them first reports a typo against the real choices.
 */
export type VertexArgument<S, Name extends string> =
  | (keyof GraphFields<S> & string)
  | (false extends GraphAcceptsName<S, Name> ? never : Name);

/**
 * Building the index costs about as much as this many full searches. Waiting until searches have
 * cost the same keeps the total within about twice the best choice, whatever queries follow.
 */
const INDEX_COST = 16;

/**
 * Below this out-degree a linear scan stays cheaper than hashing, and the per-query counter is not
 * worth updating.
 */
const EDGE_INDEX_MIN = 16;

/**
 * Building a target set costs roughly this many scanned entries. Waiting until scans have cost
 * the same keeps total work within about twice the best choice.
 */
const EDGE_INDEX_COST = 4;

interface VertexNode {
  readonly targets: readonly string[];
  /** The same edges as targets, resolved once so a search never hashes a vertex name. */
  next: readonly VertexNode[];
  /** The last search that reached this vertex. */
  mark: number;
  /** Scanned entries charged to this vertex. */
  scans: number;
  /** The targets of a long list, built lazily after scans paid for it. */
  members: ReadonlySet<string> | undefined;
}

const hasEdgeIndexed = (node: VertexNode, to: string): boolean => {
  const { targets } = node;

  if (targets.length <= EDGE_INDEX_MIN) {
    return targets.includes(to);
  }

  const { members } = node;

  if (members !== undefined) {
    return members.has(to);
  }

  const position = targets.indexOf(to);
  node.scans += position === -1 ? targets.length : position + 1;

  if (node.scans >= targets.length * EDGE_INDEX_COST) {
    node.members = new Set(targets);
  }

  return position !== -1;
};

const construct: unique symbol = Symbol("Graph");

/**
 * Immutable directed graph. Each vertex owns a frozen snapshot of its outgoing edges. Neighbor
 * names are resolved to vertex nodes once during construction.
 */
export class Graph<const A extends Adjacency, Keys extends PropertyKey = FieldKeys<A>> {
  /**
   * Phantom graph-shape evidence, never set at runtime. Without it, TypeScript accepts an instance
   * under a stronger claim.
   */
  declare readonly "~evidence"?: readonly [A, Keys];
  readonly #vertices: ReadonlyMap<string, VertexNode>;
  readonly #order: readonly string[];
  readonly #budget: number;
  #searches = 0;
  #work = 0;
  #index: ReachIndex | undefined;

  constructor(key: typeof construct, vertices: ReadonlyMap<string, VertexNode>) {
    if (key !== construct) {
      throw new TypeError("Use a Graph factory");
    }

    this.#vertices = vertices;
    this.#order = Object.freeze([...vertices.keys()]);
    let edges = 0;

    for (const node of vertices.values()) {
      edges += node.next.length;
    }

    this.#budget = INDEX_COST * (vertices.size + edges);
  }

  /**
   * Build in O(V + E) time and space. Requires a plain record with enumerable string fields and
   * throws `TypeError` otherwise. Checks the combined destination union once, then validates
   * dynamic input.
   */
  static from<const A extends Adjacency>(
    adjacency: A & (false extends HasKnownTargets<A> ? never : unknown)
  ): Graph<SourceFields<A>, GraphKeys<A>>;
  static from(adjacency: Adjacency): Graph<Adjacency, PropertyKey> {
    const vertices = new Map<string, VertexNode>();

    for (const vertex of plainKeys(adjacency, "Graph")) {
      const targets = adjacency[vertex];

      if (targets === undefined) {
        throw new TypeError("Expected a list of outgoing edges");
      }

      vertices.set(vertex, {
        targets: Object.freeze(toItems(targets)),
        next: [],
        mark: 0,
        scans: 0,
        members: undefined,
      });
    }

    const resolve = (target: string): VertexNode => {
      const node = vertices.get(target);

      if (node === undefined) {
        throw new RangeError(`Unknown target vertex: ${target}`);
      }

      return node;
    };

    for (const node of vertices.values()) {
      node.next = node.targets.map(resolve);
    }

    return new Graph<Adjacency, PropertyKey>(construct, vertices);
  }

  /**
   * Test whether a vertex exists and narrow a dynamic name to the known vertices.
   *
   * Returns a type predicate only for a dynamic name on a closed vertex set. An open dictionary
   * or a finite literal name returns plain `boolean`. Runs in O(1) time.
   *
   * @param vertex - Vertex name to test.
   * @returns `true` when the graph contains `vertex`.
   */
  hasVertex<S extends AnyGraph, const Name extends string>(
    this: S,
    vertex: Name & GraphVertexGuard<S, Name>
  ): vertex is Name & AnyVertex<S> & GraphVertexGuard<S, Name>;
  hasVertex(vertex: string): boolean;
  hasVertex(vertex: string): boolean {
    return this.#vertices.has(vertex);
  }

  /**
   * Return the vertices in insertion order as one frozen array shared between calls.
   * Runs in O(1) time.
   *
   * @returns Frozen vertices in the order they were supplied to {@link Graph.from}.
   */
  vertices<S extends AnyGraph>(this: S): readonly AnyVertex<S>[];
  vertices(): readonly string[] {
    return this.#order;
  }

  /**
   * Return the original neighbor order, including repeated edges, in O(1). An open graph accepts
   * known names and non-literal strings; unknown literals are rejected.
   */
  neighbors<S extends AnyGraph, const K extends string>(
    this: S,
    vertex: VertexArgument<S, K>
  ): GraphNeighbors<S, K>;
  neighbors(vertex: string): readonly string[] {
    const node = this.#vertices.get(vertex);

    if (node === undefined) {
      throw new RangeError(`Unknown vertex: ${vertex}`);
    }

    return node.targets;
  }

  /**
   * Test whether a directed path of zero or more edges reaches `to` from `from`.
   *
   * The identical existing vertex is reachable from itself by a zero-length path. Unknown literal
   * vertices are rejected at compile time; an open graph accepts non-literal strings and widens
   * them to `boolean`; missing dynamic vertices return `false`. Traversal is iterative over edges resolved once at
   * construction, visits each vertex and edge at most once in O(V + E) time, and returns early
   * once `to` is found. Each node records the current search number, so marks need no clearing
   * and the search needs O(V) space only for the pending list. Once searches have cost about
   * as much as an index, the next query builds an O(V + E) time and space reachability index once and
   * later queries use its component order, interval labels, tree check, and pruned search.
   * Closed literal graphs resolve to
   * `true` or `false` through a bounded type-level search
   * over query-vertex unions; open or uncertain graphs and searches that exhaust the type-level
   * budget widen to `boolean`.
   *
   * @param from - Source vertex.
   * @param to - Target vertex.
   * @returns `true` when `to` is reachable from `from`, `false` otherwise, or `boolean` when the
   * graph's shape or query budget cannot be resolved statically.
   */
  canReach<S extends AnyGraph, const From extends string, const To extends string>(
    this: S,
    from: VertexArgument<S, From>,
    to: VertexArgument<S, To>
  ): GraphCanReach<S, From, To>;
  canReach(from: string, to: string): boolean {
    const source = this.#vertices.get(from);
    const goal = this.#vertices.get(to);

    if (source === undefined || goal === undefined) {
      return false;
    }

    if (source === goal) {
      return true;
    }

    if (this.#index !== undefined) {
      return this.#index.canReach(source, goal);
    }

    if (this.#work > this.#budget) {
      return this.#useIndex(source, goal);
    }

    return this.#search(source, goal);
  }

  #useIndex(source: VertexNode, goal: VertexNode): boolean {
    this.#index = new ReachIndex([...this.#vertices.values()]);

    return this.#index.canReach(source, goal);
  }

  #search(source: VertexNode, goal: VertexNode): boolean {
    // A fresh number invalidates every earlier mark. No callback can start a nested search.
    this.#searches += 1;
    const search = this.#searches;
    source.mark = search;
    const pending = [source];
    let work = this.#work;

    for (const node of pending) {
      const nexts = node.next;
      work += 1 + nexts.length;

      for (const next of nexts) {
        if (next === goal) {
          this.#work = work;

          return true;
        }

        if (next.mark !== search) {
          next.mark = search;
          pending.push(next);
        }
      }
    }

    this.#work = work;

    return false;
  }

  /**
   * Check an outgoing edge. Short or rarely queried lists scan in O(out-degree); a long list
   * builds an O(out-degree) target set once earlier scans have cost about as much, then answers
   * in O(1) expected time. Literal tuples can prove the answer; open graphs accept non-literal
   * strings and reject unknown literals.
   */
  hasEdge<S extends AnyGraph, const From extends string, const To extends string>(
    this: S,
    from: VertexArgument<S, From>,
    to: VertexArgument<S, To>
  ): GraphHasEdge<S, From, To>;
  hasEdge(from: string, to: string): boolean {
    const node = this.#vertices.get(from);

    if (node === undefined) {
      return false;
    }

    return hasEdgeIndexed(node, to);
  }
}
