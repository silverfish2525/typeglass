import type { IsOpenKey, IsUnion } from "./literal";

type Adjacency = Readonly<Record<string, readonly string[]>>;

type VertexOf<A extends Adjacency> = keyof A & string;

type HasFixedLength<Value> = Value extends readonly unknown[]
  ? [IsUnion<Value["length"]>] extends [true]
    ? false
    : number extends Value["length"]
      ? false
      : true
  : false;

type IsClosedVertex<Value, Vertices extends string> = [Value] extends [string]
  ? [Value] extends [Vertices]
    ? IsOpenKey<Value> extends true
      ? false
      : IsUnion<Value> extends true
        ? false
        : true
    : false
  : false;

type ClosedTargets<List extends readonly unknown[], Vertices extends string> = {
  [Index in keyof List]: IsClosedVertex<List[Index], Vertices>;
};

type IsClosedEdgeList<List, Vertices extends string> =
  true extends IsUnion<List>
    ? false
    : List extends readonly unknown[]
      ? List extends unknown[]
        ? false
        : HasFixedLength<List> extends true
          ? false extends ClosedTargets<List, Vertices>[number]
            ? false
            : true
          : false
      : false;

type AreEdgesClosed<A extends Adjacency> = [VertexOf<A>] extends [never]
  ? true
  : {
        [Key in VertexOf<A>]: IsClosedEdgeList<A[Key], VertexOf<A>>;
      }[VertexOf<A>] extends true
    ? true
    : false;

type SameType<Left, Right> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- The equal-type test needs a deferred conditional parameter.
  (<T>() => T extends Left ? 1 : 2) extends <T>() => T extends Right ? 1 : 2 ? true : false;

type TargetsOf<A extends Adjacency> = A[keyof A][number] & string;

type IsClosedGraph<A extends Adjacency> =
  true extends IsOpenKey<VertexOf<A>>
    ? false
    : undefined extends A[VertexOf<A>]
      ? false
      : SameType<TargetsOf<A>, `${TargetsOf<A>}`> extends true
        ? AreEdgesClosed<A> extends true
          ? true
          : false
        : SameType<TargetsOf<A>, Extract<VertexOf<A>, TargetsOf<A>>> extends true
          ? AreEdgesClosed<A> extends true
            ? true
            : false
          : false;

type NeighborsOf<A extends Adjacency, Key extends string> = Key extends keyof A
  ? A[Key] extends readonly (infer Target extends string)[]
    ? Target
    : never
  : never;

type NeighborUnion<A extends Adjacency, Keys extends string> = Keys extends string
  ? NeighborsOf<A, Keys>
  : never;

/** Cache visited vertices in batches to avoid rebuilding a growing union at every edge. */
type Walk<
  A extends Adjacency,
  Frontier extends string,
  Target extends string,
  Past extends string,
  Batch extends string = never,
  Depth extends readonly 0[] = [],
> = [Frontier] extends [never]
  ? false
  : [Target] extends [Frontier]
    ? true
    : Depth["length"] extends 128
      ? readonly [Frontier, Past | Batch]
      : Walk<
          A,
          Exclude<Exclude<NeighborUnion<A, Frontier>, Batch | Frontier>, Past>,
          Target,
          Past,
          Batch | Frontier,
          [...Depth, 0]
        >;

type Search<
  A extends Adjacency,
  Frontier extends string,
  Target extends string,
  Visited extends string,
  Depth extends readonly 0[],
> = [Frontier] extends [never]
  ? false
  : Depth["length"] extends 512
    ? boolean
    : Walk<A, Frontier, Target, Visited> extends infer Result
      ? Result extends readonly [infer Next extends string, infer Seen extends string]
        ? Search<A, Next, Target, Seen, [...Depth, 0]>
        : Result
      : never;

type CanReachPair<A extends Adjacency, Source extends string, Target extends string> = [
  Source,
] extends [Target]
  ? true
  : Search<A, Exclude<NeighborUnion<A, Source>, Source>, Target, Source, []>;

/** Resolve graph reachability for literal queries within a bounded, closed search. */
export type Reachability<A extends Adjacency, From extends string, To extends string> =
  IsClosedGraph<A> extends true
    ? From extends string
      ? To extends string
        ? CanReachPair<A, From, To>
        : never
      : never
    : boolean;

/** The vertices that point to at least one vertex of the same set. */
type Blocked<A extends Adjacency, Keys extends string> = {
  [Key in Keys]: [Extract<A[Key][number], Keys>] extends [never] ? never : Key;
}[Keys];

/** Remove the vertices without targets, round by round. What can never be removed has a cycle. */
type Peel<A extends Adjacency, Keys extends string, Depth extends readonly 0[] = []> = [
  Keys,
] extends [never]
  ? true
  : Depth["length"] extends 32
    ? boolean
    : Blocked<A, Keys> extends infer Rest extends string
      ? [Keys] extends [Rest]
        ? false
        : Peel<A, Rest, [...Depth, 0]>
      : never;

/**
 * Whether a graph has no cycle. An open or uncertain graph, or one with a path of more than 32
 * vertices, gives boolean.
 */
export type Acyclic<A extends Adjacency> =
  IsClosedGraph<A> extends true ? Peel<A, VertexOf<A>> : boolean;
