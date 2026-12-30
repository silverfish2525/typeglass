import type { CanonicalDigits, UnsignedIntegerLess } from "./integer";
import type { IsUnion, IsUntyped, Rejected } from "./literal";

/** A number literal that cannot be a nonnegative safe integer. */
type BadNumberLiteral<Value extends number> =
  IsUntyped<Value> extends true
    ? false
    : Value extends number
      ? number extends Value
        ? false
        : `${Value}` extends `-${string}` | `${string}.${string}` | `${string}e${string}`
          ? true
          : [CanonicalDigits<`${Value}`>] extends [never]
            ? true
            : UnsignedIntegerLess<"9007199254740991", CanonicalDigits<`${Value}`>>
      : never;

/** Whether a size is a single valid literal, so its bounds are known. */
type HasLiteralBounds<Size extends number> =
  IsUntyped<Size> extends true
    ? false
    : number extends Size
      ? false
      : true extends IsUnion<Size>
        ? false
        : true extends BadNumberLiteral<Size>
          ? false
          : true;

type InvalidSize<N extends number> = true extends BadNumberLiteral<N> ? true : false;

/** Reject a literal size that no collection can have. The name appears in the message. */
export type ValidSize<Name extends string, N extends number> =
  true extends InvalidSize<N>
    ? Rejected<`${Name} size must be a nonnegative safe integer literal.`>
    : unknown;

/** Exact readonly tuple lengths stay literal; mutable or dynamic lengths widen. */
export type SizeOf<Items extends readonly unknown[]> =
  IsUntyped<Items> extends true
    ? number
    : Items extends unknown[]
      ? number
      : number extends Items["length"]
        ? number
        : true extends IsUnion<Items>
          ? number
          : Items["length"];

type CompareSlot<Size extends number, Index extends number> = Index extends number
  ? number extends Index
    ? false
    : UnsignedIntegerLess<CanonicalDigits<`${Index}`>, CanonicalDigits<`${Size}`>> extends true
      ? false
      : true
  : never;

type SlotOutOfRange<Size extends number, Index extends number> =
  IsUntyped<Index> extends true
    ? false
    : true extends BadNumberLiteral<Index>
      ? true
      : true extends HasLiteralBounds<Size>
        ? true extends CompareSlot<Size, Index>
          ? true
          : false
        : false;

type CompareBoundary<Size extends number, Index extends number> = Index extends number
  ? number extends Index
    ? false
    : UnsignedIntegerLess<CanonicalDigits<`${Size}`>, CanonicalDigits<`${Index}`>> extends true
      ? true
      : false
  : never;

type BoundaryOutOfRange<Size extends number, Index extends number> =
  IsUntyped<Index> extends true
    ? false
    : true extends BadNumberLiteral<Index>
      ? true
      : true extends HasLiteralBounds<Size>
        ? true extends CompareBoundary<Size, Index>
          ? true
          : false
        : false;

type CompareReversed<Start extends number, End extends number> = End extends number
  ? Start extends number
    ? UnsignedIntegerLess<CanonicalDigits<`${End}`>, CanonicalDigits<`${Start}`>> extends true
      ? true
      : false
    : never
  : never;

type ReversedRange<Start extends number, End extends number> =
  IsUntyped<Start> extends true
    ? false
    : IsUntyped<End> extends true
      ? false
      : true extends BadNumberLiteral<Start>
        ? false
        : true extends BadNumberLiteral<End>
          ? false
          : number extends Start
            ? false
            : number extends End
              ? false
              : true extends IsUnion<Start> | IsUnion<End>
                ? false
                : true extends CompareReversed<Start, End>
                  ? true
                  : false;

/** Reject a literal index of an item that is outside a literal size. */
export type ValidSlot<Name extends string, Size extends number, Index extends number> =
  true extends SlotOutOfRange<Size, Index>
    ? Rejected<`${Name} index must be a nonnegative safe integer below size.`>
    : unknown;

/** Reject a literal range boundary that is outside a literal size. The size itself is allowed. */
export type ValidBoundary<Name extends string, Size extends number, Index extends number> =
  true extends BoundaryOutOfRange<Size, Index>
    ? Rejected<`${Name} boundary must be a nonnegative safe integer at most size.`>
    : unknown;

/** Reject literal boundaries in the wrong order. */
export type ValidRange<Name extends string, Start extends number, End extends number> =
  true extends ReversedRange<Start, End>
    ? Rejected<`${Name} range start must not exceed its end.`>
    : unknown;
