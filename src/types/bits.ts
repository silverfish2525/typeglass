import type { CanonicalDigits, UnsignedIntegerLess } from "./integer";
import type { IsUnion, IsUntyped, Rejected } from "./literal";

/** One bit: known `true` or `false`, or `boolean` when it is not known. */
export type Bit = boolean;

type Octet<Item> = readonly [Item, Item, Item, Item, Item, Item, Item, Item];

/** A word of 32 bits, indexed from bit 0 to bit 31. */
export type Word = readonly [...Octet<Bit>, ...Octet<Bit>, ...Octet<Bit>, ...Octet<Bit>];

/** The all-zero word. */
export type Zero = readonly [...Octet<false>, ...Octet<false>, ...Octet<false>, ...Octet<false>];

/** The all-one word. */
export type Full = readonly [...Octet<true>, ...Octet<true>, ...Octet<true>, ...Octet<true>];

/** A valid bit index from 0 through 31. */
export type BitIndex =
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17
  | 18
  | 19
  | 20
  | 21
  | 22
  | 23
  | 24
  | 25
  | 26
  | 27
  | 28
  | 29
  | 30
  | 31;

type LooseWord = readonly Bit[];

type BitState<BitValue extends Bit> =
  IsUntyped<BitValue> extends true
    ? 2
    : [BitValue] extends [true]
      ? 1
      : [BitValue] extends [false]
        ? 0
        : 2;

type Normalize<BitValue extends Bit> =
  BitState<BitValue> extends 1 ? true : BitState<BitValue> extends 0 ? false : boolean;

/** Negate a three-state bit. Unknown bits stay `boolean`. */
export type Not<A extends Bit> =
  BitState<A> extends 1 ? false : BitState<A> extends 0 ? true : boolean;

/** A known `true` decides; otherwise an unknown operand stays `boolean`. */
export type Or<A extends Bit, B extends Bit> =
  BitState<A> extends 1
    ? true
    : BitState<B> extends 1
      ? true
      : BitState<A> extends 0
        ? Normalize<B>
        : BitState<B> extends 0
          ? Normalize<A>
          : boolean;

/** A known `false` decides; otherwise an unknown operand stays `boolean`. */
export type And<A extends Bit, B extends Bit> =
  BitState<A> extends 0
    ? false
    : BitState<B> extends 0
      ? false
      : BitState<A> extends 1
        ? Normalize<B>
        : BitState<B> extends 1
          ? Normalize<A>
          : boolean;

/** Exclusive or over three-state bits. */
export type Xor<A extends Bit, B extends Bit> =
  BitState<A> extends 0 ? Normalize<B> : BitState<A> extends 1 ? Not<B> : boolean;

export type OrWords<A extends Word, B extends Word> = ExtractWord<{
  readonly [Key in keyof A]: Key extends keyof B ? Or<A[Key], B[Key]> : never;
}>;

export type AndWords<A extends Word, B extends Word> = ExtractWord<{
  readonly [Key in keyof A]: Key extends keyof B ? And<A[Key], B[Key]> : never;
}>;

export type XorWords<A extends Word, B extends Word> = ExtractWord<{
  readonly [Key in keyof A]: Key extends keyof B ? Xor<A[Key], B[Key]> : never;
}>;

export type NotWords<A extends Word> = ExtractWord<{
  readonly [Key in keyof A]: Not<A[Key]>;
}>;

type AllowedIndexDigits = `${BitIndex}`;

type IndexDigits<I extends number> =
  IsUntyped<I> extends true
    ? never
    : number extends I
      ? never
      : CanonicalDigits<`${I}`> extends infer Digits extends string
        ? [Digits] extends [never]
          ? never
          : [Digits] extends [AllowedIndexDigits]
            ? Digits
            : never
        : never;

type SetOneBit<W extends Word, I extends BitIndex, V extends Bit> = {
  readonly [Key in keyof W]: Key extends `${I}` ? Normalize<V> : Normalize<W[Key]>;
};

type SetUnionBit<W extends Word, I extends BitIndex, V extends Bit> = {
  readonly [Key in keyof W]: Key extends `${I}` ? Normalize<W[Key] | V> : Normalize<W[Key]>;
};

type JoinBits<W extends Word, Model extends LooseWord> = {
  readonly [Key in keyof Model]: Key extends keyof W ? Normalize<W[Key] & Bit> : never;
};

/** Join the words of a union bit by bit: a bit stays known only when all of them agree. */
export type JoinWords<W extends Word> = ExtractWord<JoinBits<W, Word>>;

/** Set one bit, or widen every possible bit to old-or-new for a union or unknown index. */
export type SetBit<W extends Word, I extends number, V extends Bit> = ExtractWord<
  [IndexDigits<I>] extends [never]
    ? Word
    : true extends IsUnion<I>
      ? SetUnionBit<W, I & BitIndex, V>
      : SetOneBit<W, I & BitIndex, V>
>;

type ToggleOneBit<W extends Word, I extends BitIndex> = {
  readonly [Key in keyof W]: Key extends `${I}` ? Not<W[Key]> : Normalize<W[Key]>;
};

type ToggleUnionBit<W extends Word, I extends BitIndex> = {
  readonly [Key in keyof W]: Key extends `${I}`
    ? Normalize<W[Key] | Not<W[Key]>>
    : Normalize<W[Key]>;
};

/** Toggle one bit, or make every possible bit of a union or unknown index `boolean`. */
export type ToggleBit<W extends Word, I extends number> = ExtractWord<
  [IndexDigits<I>] extends [never]
    ? Word
    : true extends IsUnion<I>
      ? ToggleUnionBit<W, I & BitIndex>
      : ToggleOneBit<W, I & BitIndex>
>;

/** Read the bit type at one index, or `boolean` for an unknown index. */
export type BitAt<W extends Word, I extends number> = [IndexDigits<I>] extends [never]
  ? boolean
  : I extends BitIndex
    ? W[I]
    : boolean;

interface DoubleTable {
  readonly "0": readonly ["0", "0"];
  readonly "1": readonly ["2", "0"];
  readonly "2": readonly ["4", "0"];
  readonly "3": readonly ["6", "0"];
  readonly "4": readonly ["8", "0"];
  readonly "5": readonly ["0", "1"];
  readonly "6": readonly ["2", "1"];
  readonly "7": readonly ["4", "1"];
  readonly "8": readonly ["6", "1"];
  readonly "9": readonly ["8", "1"];
}

interface NextEvenDigit {
  readonly "0": "1";
  readonly "2": "3";
  readonly "4": "5";
  readonly "6": "7";
  readonly "8": "9";
}

type DoubleDigits<
  Text extends string,
  Carry extends "0" | "1" = "0",
  Out extends string = "",
> = Text extends `${infer Head extends keyof DoubleTable}${infer Rest}`
  ? DoubleDigits<
      Rest,
      DoubleTable[Head][1],
      `${Out}${Carry extends "1"
        ? NextEvenDigit[DoubleTable[Head][0] & keyof NextEvenDigit]
        : DoubleTable[Head][0]}`
    >
  : Carry extends "1"
    ? `${Out}1`
    : Out;

type ReverseText<
  Text extends string,
  Out extends string = "",
> = Text extends `${infer Head}${infer Rest}` ? ReverseText<Rest, `${Head}${Out}`> : Out;

type ValueDigits<W extends LooseWord, Acc extends string = "0"> = W extends readonly [
  ...infer Rest extends LooseWord,
  infer Last extends Bit,
]
  ? ValueDigits<Rest, DoubleDigits<Acc, BitState<Last> extends 1 ? "1" : "0">>
  : Acc;

type ToNumber<Text extends string> = Text extends `${infer N extends number}` ? N : number;

type HasUnknownBit<W extends LooseWord> = W extends readonly [
  infer Head extends Bit,
  ...infer Rest extends LooseWord,
]
  ? BitState<Head> extends 2
    ? true
    : HasUnknownBit<Rest>
  : false;

/** The numeric value when every bit is known, otherwise `number`. */
export type Value<W extends Word> =
  HasUnknownBit<W> extends true ? number : ToNumber<ReverseText<ValueDigits<W>>>;

type CountBits<W extends LooseWord, Acc extends readonly 0[] = readonly []> = W extends readonly [
  infer Head extends Bit,
  ...infer Rest extends LooseWord,
]
  ? BitState<Head> extends 1
    ? CountBits<Rest, readonly [...Acc, 0]>
    : BitState<Head> extends 0
      ? CountBits<Rest, Acc>
      : number
  : Acc["length"];

/** The number of set bits when every bit is known, otherwise `number`. */
export type Count<W extends Word> = HasUnknownBit<W> extends true ? number : CountBits<W>;

type CollectMembers<
  W extends LooseWord,
  Index extends readonly 0[] = readonly [],
  Found extends readonly BitIndex[] = readonly [],
> = W extends readonly [infer Head extends Bit, ...infer Rest extends LooseWord]
  ? CollectMembers<
      Rest,
      readonly [...Index, 0],
      Head extends true ? readonly [...Found, Index["length"] & BitIndex] : Found
    >
  : Found;

/** The set bits in ascending order when every bit is known. */
export type Members<W extends Word> =
  HasUnknownBit<W> extends true ? readonly BitIndex[] : CollectMembers<W>;

interface HalveQuotient {
  readonly "0": "0";
  readonly "1": "0";
  readonly "2": "1";
  readonly "3": "1";
  readonly "4": "2";
  readonly "5": "2";
  readonly "6": "3";
  readonly "7": "3";
  readonly "8": "4";
  readonly "9": "4";
}

interface HalveRemainder {
  readonly "0": "5";
  readonly "1": "5";
  readonly "2": "6";
  readonly "3": "6";
  readonly "4": "7";
  readonly "5": "7";
  readonly "6": "8";
  readonly "7": "8";
  readonly "8": "9";
  readonly "9": "9";
}

type OddDigit = "1" | "3" | "5" | "7" | "9";

type Halve<
  Text extends string,
  Carry extends 0 | 1 = 0,
  Out extends string = "",
> = Text extends `${infer Head extends keyof HalveQuotient}${infer Rest}`
  ? Halve<
      Rest,
      Head extends OddDigit ? 1 : 0,
      `${Out}${Carry extends 1 ? HalveRemainder[Head] : HalveQuotient[Head]}`
    >
  : readonly [Out, Carry];

type ExtractWord<WordValue extends LooseWord> = WordValue extends Word ? WordValue : Word;

type BitsFromDigits<
  Digits extends string,
  Acc extends LooseWord = readonly [],
> = Acc["length"] extends 32
  ? ExtractWord<Acc>
  : Halve<Digits> extends readonly [infer Quotient extends string, infer Carry extends 0 | 1]
    ? BitsFromDigits<Quotient, readonly [...Acc, Carry extends 1 ? true : false]>
    : Word;

type ExactDigits<N extends number> =
  IsUntyped<N> extends true
    ? never
    : number extends N
      ? never
      : true extends IsUnion<N>
        ? never
        : CanonicalDigits<`${N}`> extends infer Digits extends string
          ? [Digits] extends [never]
            ? never
            : UnsignedIntegerLess<Digits, "4294967296"> extends true
              ? Digits
              : never
          : never;

/**
 * Convert a literal whole number from 0 through 4294967295 into its 32 exact bits. Dynamic,
 * union, branded, untyped, fractional and out-of-range numbers become 32 unknown bits.
 */
type FromNumberBits<N extends number> =
  ExactDigits<N> extends infer Digits extends string
    ? [Digits] extends [never]
      ? Word
      : BitsFromDigits<Digits>
    : Word;

export type FromNumber<N extends number> = ExtractWord<FromNumberBits<N>>;

type InvalidLiteral<N extends number> =
  IsUntyped<N> extends true
    ? false
    : N extends number
      ? number extends N
        ? false
        : CanonicalDigits<`${N}`> extends infer Digits extends string
          ? [Digits] extends [never]
            ? `${N}` extends
                | `-${string}`
                | `${string}.${string}`
                | `${string}e${string}`
                | `${string}E${string}`
              ? true
              : false
            : UnsignedIntegerLess<"4294967295", Digits>
          : never
      : never;

/** Reject a literal outside the unsigned 32-bit range; dynamic numbers are checked at runtime. */
export type ValidFrom<N extends number> =
  true extends InvalidLiteral<N>
    ? Rejected<"Bits.from requires a whole number from 0 to 4294967295">
    : unknown;

type IsEmptyResult<W extends Word> = true extends {
  readonly [Key in keyof W]: BitState<W[Key]> extends 1 ? true : false;
}[number]
  ? false
  : true extends {
        readonly [Key in keyof W]: BitState<W[Key]> extends 2 ? true : false;
      }[number]
    ? boolean
    : true;

type IsDifferent<A extends Bit, B extends Bit> = [BitState<A>, BitState<B>] extends [1, 0] | [0, 1]
  ? true
  : false;

/** Equality is decided by any known differing pair; remaining unknowns keep it `boolean`. */
export type EqualWords<A extends Word, B extends Word> = true extends {
  readonly [Key in keyof A]: Key extends keyof B ? IsDifferent<A[Key], B[Key]> : false;
}[number]
  ? false
  : true extends {
        readonly [Key in keyof A]: Key extends keyof B
          ? BitState<A[Key]> extends 2
            ? true
            : BitState<B[Key]> extends 2
              ? true
              : false
          : false;
      }[number]
    ? boolean
    : true;

type ViolatesSubset<A extends Bit, B extends Bit> = [BitState<A>, BitState<B>] extends [1, 0]
  ? true
  : false;

type SatisfiesSubset<A extends Bit, B extends Bit> =
  BitState<A> extends 0 ? true : BitState<B> extends 1 ? true : false;

/** Subset is decided by a known violation, or proved when every position satisfies it. */
export type SubsetWords<A extends Word, B extends Word> = true extends {
  readonly [Key in keyof A]: Key extends keyof B ? ViolatesSubset<A[Key], B[Key]> : false;
}[number]
  ? false
  : false extends {
        readonly [Key in keyof A]: Key extends keyof B ? SatisfiesSubset<A[Key], B[Key]> : false;
      }[number]
    ? boolean
    : true;

/** Exact emptiness for known words, `false` on any known set bit, otherwise `boolean`. */
export type IsEmptyWord<W extends Word> = IsUntyped<W> extends true ? boolean : IsEmptyResult<W>;
