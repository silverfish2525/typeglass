import type {
  AndWords,
  Bit,
  BitAt,
  BitIndex,
  Count,
  EqualWords,
  FromNumber,
  Full,
  IsEmptyWord,
  JoinWords,
  Members,
  NotWords,
  OrWords,
  SetBit,
  SubsetWords,
  ToggleBit,
  ValidFrom,
  Value,
  Word,
  XorWords,
  Zero,
} from "../types/bits";
import type { Checked, IsUntyped } from "../types/literal";

const bitsToken: unique symbol = Symbol("Bits");

const BIT_INDEXES: readonly BitIndex[] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26,
  27, 28, 29, 30, 31,
];

const isBitIndex = (value: number): value is BitIndex =>
  Number.isInteger(value) && value >= 0 && value < 32;

const checkIndex = (value: number): BitIndex => {
  if (!isBitIndex(value)) {
    throw new RangeError("Bit index must be a whole number from 0 to 31");
  }

  return value;
};

function readValue<W extends Word>(value: number): Value<W>;
function readValue(value: number): number {
  return value;
}

function readCount<W extends Word>(value: number): Count<W>;
function readCount(value: number): number {
  return value;
}

type OfIndexes<Indexes extends readonly BitIndex[], Acc extends Word = Zero> =
  IsUntyped<Indexes> extends true
    ? Word
    : number extends Indexes["length"]
      ? Word
      : Indexes extends readonly [
            infer Head extends BitIndex,
            ...infer Rest extends readonly BitIndex[],
          ]
        ? OfIndexes<Rest, SetBit<Acc, Head, true>>
        : Acc;

/** The word of a set. When it can be one of several sets, a bit is known only if all agree. */
type WordIn<Source> = JoinWords<Source extends Bits<infer Known> ? Known : never>;

/**
 * An immutable set of 32 bits backed by one unsigned 32-bit number.
 *
 * `W` is a readonly tuple of 32 bit types, each `true`, `false` or `boolean` when unknown.
 * Every update returns a new `Bits`; old values are never mutated.
 */
export class Bits<out W extends Word = Word> implements Iterable<BitIndex> {
  /** Phantom bit tuple evidence, never set at runtime. */
  declare readonly "~evidence"?: W;
  readonly #value: number;

  constructor(key: typeof bitsToken, value: number) {
    if (key !== bitsToken) {
      throw new TypeError("Bits instances must be created with a Bits factory");
    }

    this.#value = value >>> 0;
  }

  /** Build the empty set with all 32 bits known `false`. */
  static empty(): Bits<Zero> {
    return new Bits<Zero>(bitsToken, 0);
  }

  /** Build the full set with all 32 bits known `true`. */
  static full(): Bits<Full> {
    return new Bits<Full>(bitsToken, 4_294_967_295);
  }

  /** Build a set from bit indexes, preserving literal and union index facts. */
  static of<const Indexes extends readonly BitIndex[]>(
    ...indexes: Indexes
  ): Bits<OfIndexes<Indexes>>;
  static of(...indexes: readonly BitIndex[]): Bits {
    let value = 0;

    for (const index of indexes) {
      checkIndex(index);
      value = (value | (1 << index)) >>> 0;
    }

    return new Bits(bitsToken, value);
  }

  /** Build a set from an unsigned 32-bit whole number. */
  static from<const N extends number>(value: Checked<ValidFrom<N>, N>): Bits<FromNumber<N>>;
  static from(value: number): Bits {
    if (!Number.isInteger(value) || value < 0 || value > 4_294_967_295) {
      throw new RangeError("Bits.from requires a whole number from 0 to 4294967295");
    }

    return new Bits(bitsToken, value >>> 0);
  }

  /** Narrow a dynamic number to a bit index. */
  static isIndex(value: number): value is BitIndex {
    return isBitIndex(value);
  }

  /** Read the bit type at an index. */
  has<A extends Bits, const I extends BitIndex>(this: A, index: I): BitAt<WordIn<A>, I>;
  has(index: number): Bit {
    checkIndex(index);

    return ((this.#value >>> index) & 1) === 1;
  }

  /** Set bit `index` to `true`. */
  with<A extends Bits, const I extends BitIndex>(
    this: A,
    index: I
  ): Bits<SetBit<WordIn<A>, I, true>>;
  with(index: number): Bits {
    checkIndex(index);

    return new Bits(bitsToken, (this.#value | (1 << index)) >>> 0);
  }

  /** Clear bit `index`. */
  without<A extends Bits, const I extends BitIndex>(
    this: A,
    index: I
  ): Bits<SetBit<WordIn<A>, I, false>>;
  without(index: number): Bits {
    checkIndex(index);

    return new Bits(bitsToken, (this.#value & ~(1 << index)) >>> 0);
  }

  /** Flip bit `index`. */
  toggle<A extends Bits, const I extends BitIndex>(
    this: A,
    index: I
  ): Bits<ToggleBit<WordIn<A>, I>>;
  toggle(index: number): Bits {
    checkIndex(index);

    return new Bits(bitsToken, (this.#value ^ (1 << index)) >>> 0);
  }

  /** Bitwise union with another set. */
  union<A extends Bits, B extends Bits>(this: A, other: B): Bits<OrWords<WordIn<A>, WordIn<B>>>;
  union(other: Bits): Bits {
    return new Bits(bitsToken, (this.#value | other.#value) >>> 0);
  }

  /** Bitwise intersection with another set. */
  intersection<A extends Bits, B extends Bits>(
    this: A,
    other: B
  ): Bits<AndWords<WordIn<A>, WordIn<B>>>;
  intersection(other: Bits): Bits {
    return new Bits(bitsToken, (this.#value & other.#value) >>> 0);
  }

  /** Bits set here but not in the other set. */
  difference<A extends Bits, B extends Bits>(
    this: A,
    other: B
  ): Bits<AndWords<WordIn<A>, NotWords<WordIn<B>>>>;
  difference(other: Bits): Bits {
    return new Bits(bitsToken, (this.#value & ~other.#value) >>> 0);
  }

  /** Bits set in exactly one of the two sets. */
  symmetricDifference<A extends Bits, B extends Bits>(
    this: A,
    other: B
  ): Bits<XorWords<WordIn<A>, WordIn<B>>>;
  symmetricDifference(other: Bits): Bits {
    return new Bits(bitsToken, (this.#value ^ other.#value) >>> 0);
  }

  /** All bits not set in this set. */
  complement<A extends Bits>(this: A): Bits<NotWords<WordIn<A>>>;
  complement(): Bits {
    return new Bits(bitsToken, ~this.#value >>> 0);
  }

  /** The unsigned 32-bit numeric value. */
  get value(): Value<W> {
    return readValue<W>(this.#value);
  }

  /** Number of set bits. */
  get count(): Count<W> {
    return readCount<W>(this.#count());
  }

  /** Whether no bit is set. */
  isEmpty<A extends Bits>(this: A): IsEmptyWord<WordIn<A>>;
  isEmpty(): boolean {
    return this.#value === 0;
  }

  /** Whether both sets have exactly the same bits. */
  equals<A extends Bits, B extends Bits>(this: A, other: B): EqualWords<WordIn<A>, WordIn<B>>;
  equals(other: Bits): boolean {
    return this.#value === other.#value;
  }

  /** Whether every bit set here is also set in the other set. */
  isSubsetOf<A extends Bits, B extends Bits>(this: A, other: B): SubsetWords<WordIn<A>, WordIn<B>>;
  isSubsetOf(other: Bits): boolean {
    return (this.#value & ~other.#value) >>> 0 === 0;
  }

  /** Set bit indexes in ascending order as a frozen array. */
  toArray<A extends Bits>(this: A): Members<WordIn<A>>;
  toArray(): readonly BitIndex[] {
    const values: BitIndex[] = [];

    for (const index of BIT_INDEXES) {
      if (((this.#value >>> index) & 1) === 1) {
        values.push(index);
      }
    }

    return Object.freeze(values);
  }

  /** Iterate over set bit indexes in ascending order. */
  *[Symbol.iterator](): IterableIterator<BitIndex, undefined, unknown> {
    for (const index of BIT_INDEXES) {
      if (((this.#value >>> index) & 1) === 1) {
        yield index;
      }
    }
  }

  #count(): number {
    let value = this.#value;
    let count = 0;

    while (value !== 0) {
      count += value & 1;
      value >>>= 1;
    }

    return count;
  }
}
