import type { Direction } from "../comparator";
import type { UnsignedIntegerLess } from "./integer";
import type { IsUnion } from "./literal";
import type {
  HasAlias,
  InvalidSlots,
  IsKnownDirection,
  MergeDistinct,
  OrderLimit,
  Run,
  Scalar,
} from "./order";

/**
 * Whether every slot names exactly one member. An annotation can widen a slot to a union, and then
 * the tuple no longer says which member the set holds.
 */
type IsExact<Values> = [Values] extends [Run]
  ? number extends Values["length"]
    ? false
    : true extends IsUnion<Values> | IsUnion<Values["length"]> | InvalidSlots<Values>[number]
      ? false
      : true
  : false;

type SelectMembers<
  Left extends Run,
  Members extends Scalar,
  Include extends boolean,
  Acc extends Run = readonly [],
> = Left extends readonly [infer Head extends Scalar, ...infer Rest extends Scalar[]]
  ? (Head extends Members ? true : false) extends Include
    ? Rest["length"] extends 512
      ? readonly [...Acc, Head, ...SelectMembers<Rest, Members, Include>]
      : SelectMembers<Rest, Members, Include, readonly [...Acc, Head]>
    : Rest["length"] extends 512
      ? readonly [...Acc, ...SelectMembers<Rest, Members, Include>]
      : SelectMembers<Rest, Members, Include, Acc>
  : Acc;

type MergeWithinLimit<Left extends Run, Right extends Run, D extends Direction> =
  MergeDistinct<Left, Right, D> extends infer Result extends Run
    ? UnsignedIntegerLess<`${OrderLimit}`, `${Result["length"]}`> extends true
      ? Run
      : Result
    : Run;

type Operation = "union" | "intersection" | "difference";

type Combine<
  Op extends Operation,
  Left extends Run,
  Right extends Run,
  D extends Direction,
> = Op extends "union"
  ? MergeWithinLimit<Left, Right, D>
  : SelectMembers<Left, Right[number], Op extends "intersection" ? true : false>;

/**
 * The members that can remain. Equal members may differ under a custom comparator, so an
 * intersection can take its representative from either side.
 */
type Remaining<
  Op extends Operation,
  Left extends readonly unknown[],
  Right extends readonly unknown[],
> = readonly (Op extends "difference" ? Left[number] : Left[number] | Right[number])[];

type IsEmpty<Values> = [Values] extends [readonly []] ? true : false;

/** An empty side decides the result under every comparator. */
type CombineEmpty<
  Op extends Operation,
  Left extends readonly unknown[],
  Right extends readonly unknown[],
> = Op extends "union"
  ? IsEmpty<Left> extends true
    ? Right
    : Left
  : Op extends "difference"
    ? Left
    : readonly [];

/** Compute set algebra on two exact tuples in a known order. Otherwise keep the possible members. */
export type CombinedValues<
  Op extends Operation,
  T,
  Left extends readonly T[],
  Right extends readonly T[],
  D extends Direction,
> = true extends IsEmpty<Left> | IsEmpty<Right>
  ? CombineEmpty<Op, Left, Right> extends infer Result extends readonly T[]
    ? Result
    : readonly T[]
  : true extends HasAlias<readonly [Left[number], Right[number]]>
    ? Remaining<Op, Left, Right>
    : false extends IsExact<Left> | IsExact<Right> | IsKnownDirection<D>
      ? Remaining<Op, Left, Right>
      : Combine<Op, Extract<Left, Run>, Extract<Right, Run>, D> extends infer Result extends
            readonly T[]
        ? Result
        : readonly T[];

/** Whether the set certainly holds the value. A comparator always finds a value equal to itself. */
type IsMember<Values extends readonly unknown[], Value> = [
  IsExact<Values>,
  IsExact<readonly [Value]>,
  Value,
] extends [true, true, Values[number]]
  ? true
  : false;

export type AddValue<T, Values extends readonly T[], Value extends T, D extends Direction> =
  IsMember<Values, Value> extends true
    ? Values
    : CombinedValues<"union", T, Values, readonly [Value], D>;

/** Removing a certain member leaves the others in place, whatever the order is. */
export type DeleteValue<
  T,
  Values extends readonly T[],
  Value extends T,
  D extends Direction,
> = CombinedValues<
  "difference",
  T,
  Values,
  readonly [Value],
  IsMember<Values, Value> extends true ? "ascending" : D
>;

export type HasValue<Values extends readonly unknown[], Query, D extends Direction> =
  IsEmpty<Values> extends true ? false : HasEach<Values, Query, D>;

/** Answer for each possible query. A custom comparator can match a value of another type. */
type HasEach<Values extends readonly unknown[], Query, D extends Direction> = Query extends unknown
  ? IsMember<Values, Query> extends true
    ? true
    : true extends HasAlias<readonly [Values[number], Query]>
      ? boolean
      : false extends IsExact<Values> | IsExact<readonly [Query]> | IsKnownDirection<D>
        ? boolean
        : false
  : never;
