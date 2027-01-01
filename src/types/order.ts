import type { Direction } from "../comparator";
import type { Digit, IsPlainNumberLiteral, UnsignedIntegerLess } from "./integer";
import type { IsOpenKey, IsUnion } from "./literal";

type Whole<S extends string> = S extends `${infer Digits}.${string}` ? Digits : S;

type Fraction<S extends string> = S extends `${string}.${infer Digits}` ? Digits : "";

/** Validate a digit run, capped at 256 digits. */
type BoundedDigits<S extends string, Count extends 0[] = []> = S extends ""
  ? true
  : Count["length"] extends 256
    ? false
    : S extends `${infer _Digit extends Digit}${infer Rest}`
      ? BoundedDigits<Rest, [...Count, 0]>
      : false;

/** After an optional minus sign, one nonempty run of decimal digits. */
type IsSignedDigits<S extends string> = S extends `-${infer Digits}`
  ? Digits extends ""
    ? false
    : BoundedDigits<Digits>
  : S extends ""
    ? false
    : BoundedDigits<S>;

/** Digits after the point compare like words, because the shorter spelling has no trailing zero. */
type UnsignedBefore<A extends string, B extends string> = `${A}${B}` extends `${string}.${string}`
  ? Whole<A> extends Whole<B>
    ? Before<Fraction<A>, Fraction<B>>
    : UnsignedIntegerLess<Whole<A>, Whole<B>>
  : UnsignedIntegerLess<A, B>;

type NumberBefore<
  A extends number | bigint,
  B extends number | bigint,
> = `${A}` extends `-${infer Left}`
  ? `${B}` extends `-${infer Right}`
    ? UnsignedBefore<Right, Left>
    : true
  : `${B}` extends `-${string}`
    ? false
    : UnsignedBefore<`${A}`, `${B}`>;

type IsUnsignedDecimal<S extends string> = S extends `${infer Digits}.${infer Rest}`
  ? Digits extends ""
    ? false
    : Rest extends ""
      ? false
      : BoundedDigits<Digits> extends true
        ? BoundedDigits<Rest>
        : false
  : false;

/** Exponents, brands, template patterns and Infinity have no plain spelling, so they stay unordered. */
type IsPlainNumber<N extends number> =
  IsPlainNumberLiteral<N> extends true
    ? `${N}` extends `${bigint}`
      ? IsSignedDigits<`${N}`>
      : `${N}` extends `-${infer Digits}`
        ? IsUnsignedDecimal<Digits>
        : IsUnsignedDecimal<`${N}`>
    : false;

/** The wide bigint type is not a literal, and brands or long literals fall back. */
type IsPlainBigInt<N extends bigint> = bigint extends N ? false : IsSignedDigits<`${N}`>;

export type OrderLimit = 1024;

export type Scalar = number | string | bigint;

export type Run = readonly Scalar[];

/** The supported characters in ascending UTF-16 code unit order. */
type Alphabet =
  " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~";

type SortableWord<S extends string, Depth extends 0[] = []> = S extends ""
  ? true
  : Depth["length"] extends 64
    ? false
    : S extends `${infer H}${infer Tail}`
      ? Alphabet extends `${string}${H}${string}`
        ? SortableWord<Tail, [...Depth, 0]>
        : false
      : false;

type Before<A extends Scalar, B extends Scalar> = A extends number
  ? B extends number
    ? NumberBefore<A, B>
    : false
  : A extends bigint
    ? B extends bigint
      ? NumberBefore<A, B>
      : false
    : A extends `${infer H}${infer Tail}`
      ? B extends `${infer K}${infer Rest}`
        ? H extends K
          ? Before<Tail, Rest>
          : Alphabet extends `${string}${H}${string}${K}${string}`
            ? true
            : false
        : false
      : true;

type Precedes<A extends Scalar, B extends Scalar, D extends Direction> = D extends "ascending"
  ? Before<A, B>
  : Before<B, A>;

/** Finish the next block in a fresh merge so a long interleaving stays below the recursion limit. */
type Merge<
  A extends Run,
  B extends Run,
  Unique extends boolean,
  D extends Direction,
  Out extends Run = readonly [],
> = Out["length"] extends 512
  ? readonly [...Out, ...Merge<A, B, Unique, D>]
  : A extends readonly [infer X extends Scalar, ...infer XS extends Scalar[]]
    ? B extends readonly [infer Y extends Scalar, ...infer YS extends Scalar[]]
      ? X extends Y
        ? Merge<XS, Unique extends true ? YS : B, Unique, D, readonly [...Out, X]>
        : Precedes<Y, X, D> extends true
          ? Merge<A, YS, Unique, D, readonly [...Out, Y]>
          : Merge<XS, B, Unique, D, readonly [...Out, X]>
      : readonly [...Out, ...A]
    : readonly [...Out, ...B];

type Halves<
  T extends Run,
  Block extends Scalar[] = [Scalar],
  Levels extends Scalar[][] = [],
> = T extends readonly [...Block, ...Scalar[]]
  ? Block["length"] extends OrderLimit
    ? [Block, ...Levels]
    : Halves<T, [...Block, ...Block], [Block, ...Levels]>
  : Levels;

type Sort<
  A extends Run,
  Unique extends boolean,
  D extends Direction,
  Levels extends Scalar[][] = Halves<A>,
> = A extends readonly [] | readonly [Scalar]
  ? A
  : Levels extends [infer Block extends Scalar[], ...infer Smaller extends Scalar[][]]
    ? A extends readonly [...Block, ...infer Rest extends Scalar[]]
      ? A extends readonly [...infer Head extends Scalar[], ...Rest]
        ? Merge<Sort<Head, Unique, D, Smaller>, Sort<Rest, Unique, D, Smaller>, Unique, D>
        : never
      : Sort<A, Unique, D, Smaller>
    : A;

/** Merge two sorted, duplicate-free tuples that follow the same direction. */
export type MergeDistinct<A extends Run, B extends Run, D extends Direction> = Merge<A, B, true, D>;

/** Mark each slot that is not one plain number or one sortable string. */
export type InvalidSlots<Items extends Run> = {
  [I in keyof Items]: [Items[I]] extends [never]
    ? true
    : true extends IsUnion<Items[I]>
      ? true
      : Items[I] extends string
        ? IsOpenKey<Items[I]> extends true
          ? true
          : SortableWord<Items[I]> extends true
            ? false
            : true
        : Items[I] extends number
          ? IsPlainNumber<Items[I] & number> extends true
            ? false
            : true
          : Items[I] extends bigint
            ? IsPlainBigInt<Items[I] & bigint> extends true
              ? false
              : true
            : true;
};

/** A direction is known only when the comparator recorded exactly one. */
export type IsKnownDirection<D> = IsUnion<D> extends true ? false : true;

/** Balanced merge sort keeps the type stack shallow for already ordered inputs. */
type LiteralOrder<
  Items extends Run,
  D extends Direction,
  Unique extends boolean = false,
  Insert extends boolean = false,
> = number extends Items["length"]
  ? Run
  : true extends IsUnion<Items> | IsUnion<Items["length"]> | IsUnion<D>
    ? Run
    : UnsignedIntegerLess<`${OrderLimit}`, `${Items["length"]}`> extends true
      ? Run
      : true extends InvalidSlots<Items>[number]
        ? Run
        : Insert extends true
          ? Items extends readonly [...infer Sorted extends Scalar[], infer Last extends Scalar]
            ? Merge<Sorted, readonly [Last], false, D>
            : Items
          : Sort<Items, Unique, D>;

/** Whether two different string types among the items share one spelling. */
export type HasAlias<Items extends readonly unknown[]> = {
  [Key in Extract<Items[number], string> as `${Key}`]: Key;
} extends infer Buckets
  ? true extends {
      [Key in keyof Buckets]: true extends IsUnion<Buckets[Key]> ? true : false;
    }[keyof Buckets]
    ? true
    : false
  : never;

/** Sort and remove duplicates. Fall back to a dynamic list of the possible members. */
export type DistinctOrder<
  Items extends Run,
  Member extends Scalar,
  D extends Direction = "ascending",
> =
  true extends HasAlias<Items>
    ? readonly (Items[number] & Member)[]
    : LiteralOrder<Items, D, true> extends infer Sorted extends Run
      ? number extends Sorted["length"]
        ? readonly (Items[number] & Member)[]
        : Sorted extends readonly Member[]
          ? Sorted
          : readonly Member[]
      : readonly Member[];

/** With an opaque comparator, each remaining position can hold any input member. */
export type PossibleOrder<Items extends readonly unknown[], Member = Items[number]> = {
  readonly [I in keyof Items]: Member;
};

export type BuiltInOrder<Items extends Run, D extends Direction, Insert extends boolean = false> =
  LiteralOrder<Items, D, false, Insert> extends infer Sorted extends Run
    ? number extends Sorted["length"]
      ? PossibleOrder<Items>
      : Sorted
    : PossibleOrder<Items>;
