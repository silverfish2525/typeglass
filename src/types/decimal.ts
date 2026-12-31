import type { Digit, IsPlainNumberLiteral, UnsignedIntegerLess } from "./integer";
import type { IsUnion } from "./literal";

declare const arithmeticWidened: unique symbol;

interface Widened {
  readonly [arithmeticWidened]: true;
}

type Units = [
  [],
  [0],
  [0, 0],
  [0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
];

type Ten = [...Units[9], 0];

type Reverse<S extends string, Out extends string = ""> = S extends `${infer D}${infer Rest}`
  ? Reverse<Rest, `${D}${Out}`>
  : Out;

type Trim<S extends string> = S extends `0${infer Rest}` ? Trim<Rest> : S extends "" ? "0" : S;

type First<S extends string> = S extends `${infer D extends Digit}${string}` ? D : "0";

type Tail<S extends string> = S extends `${string}${infer R}` ? R : "";

type Step<
  X extends Digit,
  Y extends Digit,
  C extends 0 | 1,
  Minus extends boolean,
> = Minus extends true
  ? Units[X] extends [...Units[Y], ...Units[C], ...infer R]
    ? [R["length"], 0]
    : [...Ten, ...Units[X]] extends [...Units[Y], ...Units[C], ...infer R]
      ? [R["length"], 1]
      : never
  : [...Units[X], ...Units[Y], ...Units[C]] extends [...Ten, ...infer R]
    ? [R["length"], 1]
    : [[...Units[X], ...Units[Y], ...Units[C]]["length"], 0];

/** Read the least significant digits first. Subtraction requires A >= B. */
type DigitColumns<
  A extends string,
  B extends string,
  Minus extends boolean,
  Carry extends 0 | 1 = 0,
  Out extends string = "",
> = `${A}${B}` extends ""
  ? Trim<`${Carry}${Out}`>
  : Step<First<A>, First<B>, Carry, Minus> extends [infer D extends number, infer C extends 0 | 1]
    ? DigitColumns<Tail<A>, Tail<B>, Minus, C, `${D}${Out}`>
    : never;

type Combine<A extends string, B extends string, Minus extends boolean = false> = DigitColumns<
  Reverse<A>,
  Reverse<B>,
  Minus
>;

type RepeatUnits<A extends unknown[], B extends unknown[], Out extends unknown[] = []> = B extends [
  unknown,
  ...infer R,
]
  ? RepeatUnits<A, R, [...Out, ...A]>
  : Out;

type PartialProduct<
  A extends string,
  D extends Digit,
  Carry extends Digit = "0",
  Out extends string = "",
> = A extends ""
  ? Trim<`${Carry}${Out}`>
  : `${[...RepeatUnits<Units[First<A>], Units[D]>, ...Units[Carry]]["length"] & number}` extends infer P extends
        string
    ? P extends `${infer C extends Digit}${infer R extends Digit}`
      ? PartialProduct<Tail<A>, D, C, `${R}${Out}`>
      : PartialProduct<Tail<A>, D, "0", `${P}${Out}`>
    : never;

type DigitProduct<
  A extends string,
  B extends string,
  Sum extends string = "0",
> = B extends `${infer D extends Digit}${infer Rest}`
  ? DigitProduct<
      A,
      Rest,
      Sum extends "0"
        ? PartialProduct<A, D>
        : D extends "0"
          ? `${Sum}0`
          : Combine<`${Sum}0`, PartialProduct<A, D>>
    >
  : Sum;

type Abs<N extends number> = `${N}` extends `-${infer S}` ? S : `${N}`;

type Negative<N extends number> = `${N}` extends `-${string}` ? true : false;

type Safe<S extends string> = UnsignedIntegerLess<S, "9007199254740992">;

type Exact<N extends number> =
  IsPlainNumberLiteral<N> extends true
    ? true extends IsUnion<N>
      ? false
      : `${N}` extends `${bigint}`
        ? Safe<Abs<N>>
        : false
    : false;

type Encode<S extends string, Neg extends boolean> = S extends "0"
  ? 0
  : Safe<S> extends true
    ? `${Neg extends true ? "-" : ""}${S}` extends `${infer V extends number}`
      ? V
      : Widened
    : Widened;

export type AddIntegers<A extends number, B extends number> = false extends Exact<A> | Exact<B>
  ? Widened
  : A extends 0
    ? B
    : B extends 0
      ? A
      : Negative<A> extends Negative<B>
        ? Encode<Combine<Abs<A>, Abs<B>>, Negative<A>>
        : UnsignedIntegerLess<Abs<A>, Abs<B>> extends true
          ? Encode<Combine<Abs<B>, Abs<A>, true>, Negative<B>>
          : Encode<Combine<Abs<A>, Abs<B>, true>, Negative<A>>;

export type MultiplyIntegers<A extends number, B extends number> = false extends Exact<A> | Exact<B>
  ? Widened
  : A extends 0
    ? 0
    : B extends 0
      ? 0
      : A extends 1
        ? B
        : B extends 1
          ? A
          : Encode<
              Abs<B> extends Digit
                ? PartialProduct<Reverse<Abs<A>>, Abs<B>>
                : Abs<A> extends Digit
                  ? PartialProduct<Reverse<Abs<B>>, Abs<A>>
                  : DigitProduct<Reverse<Abs<A>>, Abs<B>>,
              Negative<A> extends Negative<B> ? false : true
            >;

type Successors = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** Advance a non-negative integer index. Carry only through the trailing nines. */
type Increment<S extends string, Digits extends string = ""> = S extends `9${infer Rest}`
  ? Increment<Rest, `0${Digits}`>
  : S extends `${infer D extends Exclude<Digit, "9">}${infer TailDigits}`
    ? `${Reverse<TailDigits>}${Successors[D]}${Digits}`
    : `1${Digits}`;

export type NextIndex<N extends number> =
  IsPlainNumberLiteral<N> extends true
    ? true extends IsUnion<N>
      ? number
      : Increment<Reverse<`${N}`>> extends `${infer Next extends number}`
        ? Next
        : never
    : number;
