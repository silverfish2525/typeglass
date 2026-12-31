import type { IsOpenKey, IsUntyped } from "./literal";

/**
 * Whether a number type is one plain numeric literal rather than a union, `number`, a numeric enum,
 * or a branded subtype of `number`.
 */
export type IsPlainNumberLiteral<Value extends number> = Value extends number
  ? IsUntyped<Value> extends true
    ? false
    : number extends Value
      ? false
      : true extends IsOpenKey<`${Value}`>
        ? false
        : true
  : never;

/**
 * The single decimal digit alphabet used for bounded literal bounds checks.
 */
export type Digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";

/**
 * The digits smaller than a given decimal digit.
 */
type DigitsBefore<Value extends Digit> = Value extends "0"
  ? never
  : Value extends "1"
    ? "0"
    : Value extends "2"
      ? "0" | "1"
      : Value extends "3"
        ? "0" | "1" | "2"
        : Value extends "4"
          ? "0" | "1" | "2" | "3"
          : Value extends "5"
            ? "0" | "1" | "2" | "3" | "4"
            : Value extends "6"
              ? "0" | "1" | "2" | "3" | "4" | "5"
              : Value extends "7"
                ? "0" | "1" | "2" | "3" | "4" | "5" | "6"
                : Value extends "8"
                  ? "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7"
                  : Value extends "9"
                    ? "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8"
                    : never;

/**
 * Whether one decimal digit is smaller than another.
 */
type DigitLess<Left extends Digit, Right extends Digit> =
  Left extends DigitsBefore<Right> ? true : false;

/**
 * Whether a string is a sequence of decimal digits.
 */
type IsDigits<Value extends string> = Value extends ""
  ? true
  : Value extends `${Digit}${infer Rest}`
    ? IsDigits<Rest>
    : false;

/**
 * Keep a string only when it is the canonical non-negative integer spelling of a number literal.
 */
export type CanonicalDigits<Value extends string> = IsDigits<Value> extends true ? Value : never;

/** Measure each operand independently. The compiler can reuse this across comparisons. */
type Width<
  S extends string,
  Acc extends 0[] = [],
> = S extends `${infer _A}${infer _B}${infer _C}${infer _D}${infer Rest}`
  ? Width<Rest, [...Acc, 0, 0, 0, 0]>
  : S extends `${infer _}${infer Rest}`
    ? Width<Rest, [...Acc, 0]>
    : Acc;

/** Skip common blocks before comparing the first unequal digit. */
type Lex<
  A extends string,
  B extends string,
> = A extends `${infer W}${infer X}${infer Y}${infer Z}${infer Rest}`
  ? B extends `${W}${X}${Y}${Z}${infer Remaining}`
    ? Lex<Rest, Remaining>
    : SameLengthDigitsLess<A, B>
  : SameLengthDigitsLess<A, B>;

/**
 * Compare equal-length decimal integer strings lexicographically.
 */
type SameLengthDigitsLess<
  Left extends string,
  Right extends string,
> = Left extends `${infer LeftHead extends Digit}${infer LeftRest}`
  ? Right extends `${infer RightHead extends Digit}${infer RightRest}`
    ? LeftHead extends RightHead
      ? SameLengthDigitsLess<LeftRest, RightRest>
      : DigitLess<LeftHead, RightHead>
    : false
  : false;

/**
 * Whether one canonical non-negative decimal integer string is strictly less than another.
 */
export type UnsignedIntegerLess<Left extends string, Right extends string> =
  Width<Left> extends Width<Right>
    ? Lex<Left, Right>
    : Width<Right> extends [...Width<Left>, ...0[]]
      ? true
      : false;
