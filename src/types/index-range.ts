import type { CanonicalDigits, IsPlainNumberLiteral, UnsignedIntegerLess } from "./integer";
import type { IsUnion, Settle } from "./literal";

/**
 * A dimension whose type is one exact numeric literal, not `number`, a union, or `never`.
 */
export type SingleDimension<Dimension extends number> = [Dimension] extends [never]
  ? never
  : number extends Dimension
    ? never
    : IsPlainNumberLiteral<Dimension> extends true
      ? true extends IsUnion<Dimension>
        ? never
        : Dimension
      : never;

/**
 * The canonical decimal digits of a single literal dimension, or `never` for `number` and unions.
 */
export type StaticDimensionDigits<Dimension extends number> = [SingleDimension<Dimension>] extends [
  never,
]
  ? never
  : CanonicalDigits<`${SingleDimension<Dimension>}`>;

/** Build 0 through Size - 1 with a tail-recursive tuple accumulator. */
type IndexRange<
  Size extends number,
  Count extends readonly 0[] = readonly [],
  Values extends readonly number[] = readonly [],
> = Count["length"] extends Size
  ? Values[number]
  : IndexRange<Size, readonly [...Count, 0], readonly [...Values, Count["length"]]>;

/** Whether a dimension is a single literal from 0 through 256. */
type SmallDimension<Size extends number> = [StaticDimensionDigits<Size>] extends [never]
  ? false
  : UnsignedIntegerLess<StaticDimensionDigits<Size>, "257"> extends true
    ? true
    : false;

/** The cached union of valid indices for a small literal dimension. */
export type IndexUnion<Size extends number> =
  SmallDimension<Size> extends true ? IndexRange<Size> : never;

/** Whether an index is plain, unbranded `number` rather than a literal, brand or `any`. */
type IsBroadNumber<Value extends number> =
  number extends Settle<Value, number>
    ? [keyof Value] extends [keyof number]
      ? true
      : false
    : false;

/** The guard that accepts only a dynamic index for a small literal dimension. */
export type IndexGuard<Size extends number, Index extends number> =
  SmallDimension<Size> extends true ? (IsBroadNumber<Index> extends true ? unknown : never) : never;
