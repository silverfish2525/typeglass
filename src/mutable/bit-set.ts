import type { ValidBoundary, ValidSize, ValidSlot } from "../types/bounds";
import type { Checked, Settle } from "../types/literal";

/** Bitwise operators read 32-bit integers, so a larger index would not advance. */
const MAX_SIZE = 2_147_483_647;

const bitSetToken: unique symbol = Symbol("BitSet");

const wordAt = (words: Uint32Array, index: number): number => Number(words[index]);

const checkSize = (size: number): void => {
  if (!Number.isInteger(size) || size < 0 || size > MAX_SIZE) {
    throw new RangeError("Invalid BitSet size");
  }
};

const checkIndex = (maximum: number, index: number): void => {
  if (!Number.isInteger(index) || index < 0 || index > maximum) {
    throw new RangeError("Invalid BitSet index");
  }
};

const popcount = (word: number): number => {
  let value = word >>> 0;
  value -= (value >>> 1) & 1_431_655_765;
  value = (value & 858_993_459) + ((value >>> 2) & 858_993_459);
  value = (value + (value >>> 4)) & 252_645_135;

  return (value * 16_843_009) >>> 24;
};

/**
 * A mutable fixed-size bit set over integers 0 through size - 1, stored in 32-bit words.
 *
 * `size` is the fixed range and `count` is the number of members. Point operations are O(1),
 * whole-set operations are O(size / 32), and iteration yields members in ascending order.
 * Iteration reads live state: members added after the current position are seen, and later
 * members deleted during iteration are skipped.
 *
 * @typeParam N - The fixed range size, literal when constructed with a literal size.
 */
export class BitSet<out N extends number = number> implements Iterable<number> {
  readonly #size: N;
  readonly #words: Uint32Array;
  #count: number;

  constructor(key: typeof bitSetToken, size: N, words: Uint32Array, count: number) {
    if (key !== bitSetToken) {
      throw new TypeError("Use BitSet.empty or BitSet.from");
    }

    this.#size = size;
    this.#words = words;
    this.#count = count;
  }

  /**
   * Create an empty bit set covering `0` through `size - 1`.
   * @param size - Number of positions in the fixed range.
   * @remarks Time O(1), Space O(size / 32). Invalid runtime sizes throw RangeError.
   */
  static empty<const N extends number>(
    size: Checked<ValidSize<"BitSet", N>, N>
  ): BitSet<Settle<N, number>>;
  static empty(size: number): BitSet {
    checkSize(size);

    return new BitSet(bitSetToken, size, new Uint32Array(Math.ceil(size / 32)), 0);
  }

  /**
   * Create a bit set from members inside the fixed range.
   * @param size - Number of positions in the fixed range.
   * @param members - Initial member indexes; duplicates are allowed.
   * @remarks Time O(m), Space O(size / 32+ m) for m members. Invalid runtime sizes or members throw
   * RangeError.
   */
  static from<const N extends number>(
    size: Checked<ValidSize<"BitSet", N>, N>,
    members: Iterable<number>
  ): BitSet<Settle<N, number>>;
  static from(size: number, members: Iterable<number>): BitSet {
    checkSize(size);

    const bits = new BitSet(bitSetToken, size, new Uint32Array(Math.ceil(size / 32)), 0);

    for (const member of members) {
      bits.add(member);
    }

    return bits;
  }

  /**
   * Number of positions in the fixed range.
   * @remarks Time O(1), Space O(1).
   */
  get size(): N {
    return this.#size;
  }

  /**
   * Number of members currently set.
   * @remarks Time O(1), Space O(1).
   */
  get count(): number {
    return this.#count;
  }

  /**
   * Test whether a position is a member.
   * @param index - Position to check.
   * @returns `true` when set; a dynamic index outside the range returns `false`.
   * @remarks Time O(1), Space O(1).
   */
  has<const Index extends number>(index: Checked<ValidSlot<"BitSet", N, Index>, Index>): boolean;
  has(index: number): boolean {
    const size: number = this.#size;

    if (!Number.isInteger(index) || index < 0 || index >= size) {
      return false;
    }

    const word = wordAt(this.#words, index >>> 5);
    const mask = (1 << (index & 31)) >>> 0;

    return (word & mask) !== 0;
  }

  /**
   * Add a position as a member.
   * @param index - Position to set.
   * @returns This set, for chaining.
   * @remarks Time O(1), Space O(1). Invalid dynamic indexes throw RangeError.
   */
  add<const Index extends number>(index: Checked<ValidSlot<"BitSet", N, Index>, Index>): this;
  add(index: number): this {
    checkIndex(this.#size - 1, index);

    const words = this.#words;
    const wordIndex = index >>> 5;
    const mask = (1 << (index & 31)) >>> 0;
    const word = wordAt(words, wordIndex);

    if ((word & mask) === 0) {
      words[wordIndex] = (word | mask) >>> 0;
      this.#count += 1;
    }

    return this;
  }

  /**
   * Remove a position from the members.
   * @param index - Position to clear.
   * @returns `true` when the position was a member and is now removed.
   * @remarks Time O(1), Space O(1). Invalid dynamic indexes throw RangeError.
   */
  delete<const Index extends number>(index: Checked<ValidSlot<"BitSet", N, Index>, Index>): boolean;
  delete(index: number): boolean {
    checkIndex(this.#size - 1, index);

    const words = this.#words;
    const wordIndex = index >>> 5;
    const mask = (1 << (index & 31)) >>> 0;
    const word = wordAt(words, wordIndex);

    if ((word & mask) === 0) {
      return false;
    }

    words[wordIndex] = (word & ~mask) >>> 0;
    this.#count -= 1;

    return true;
  }

  /**
   * Flip membership of a position.
   * @param index - Position to toggle.
   * @returns This set, for chaining.
   * @remarks Time O(1), Space O(1). Invalid dynamic indexes throw RangeError.
   */
  toggle<const Index extends number>(index: Checked<ValidSlot<"BitSet", N, Index>, Index>): this;
  toggle(index: number): this {
    checkIndex(this.#size - 1, index);

    const words = this.#words;
    const wordIndex = index >>> 5;
    const mask = (1 << (index & 31)) >>> 0;
    const word = wordAt(words, wordIndex);

    if ((word & mask) === 0) {
      words[wordIndex] = (word | mask) >>> 0;
      this.#count += 1;
    } else {
      words[wordIndex] = (word & ~mask) >>> 0;
      this.#count -= 1;
    }

    return this;
  }

  /**
   * Remove every member.
   * @remarks Time O(size / 32), Space O(1).
   */
  clear(): void {
    this.#words.fill(0);
    this.#count = 0;
  }

  /**
   * Add every position in the fixed range, clearing unused tail bits of the last word.
   * @remarks Time O(size / 32), Space O(1).
   */
  fill(): void {
    const words = this.#words;
    const size: number = this.#size;
    words.fill(4_294_967_295);

    const remainder = size % 32;

    if (remainder !== 0) {
      words[words.length - 1] = (4_294_967_295 >>> (32 - remainder)) >>> 0;
    }

    this.#count = size;
  }

  /**
   * Find the first member at or after `from`.
   * @param from - Inclusive starting position, from 0 through size.
   * @returns The first member index, or `undefined` when none exists.
   * @remarks Time O(number of skipped words + 1), Space O(1). Invalid dynamic bounds throw
   * RangeError.
   */
  next<const From extends number>(
    from: Checked<ValidBoundary<"BitSet", N, From>, From>
  ): number | undefined;
  next(from: number): number | undefined {
    return this.#next(from);
  }

  #next(from: number): number | undefined {
    const size: number = this.#size;

    checkIndex(size, from);

    if (from >= size) {
      return undefined;
    }

    const words = this.#words;
    let wordIndex = from >>> 5;
    let word = (wordAt(words, wordIndex) & (~0 << (from & 31))) >>> 0;

    while (word === 0) {
      wordIndex += 1;

      if (wordIndex >= words.length) {
        return undefined;
      }

      word = wordAt(words, wordIndex);
    }

    const lowest = (word & -word) >>> 0;
    const bit = 31 - Math.clz32(lowest);

    return wordIndex * 32 + bit;
  }

  /**
   * Add every member of another bit set to this set.
   * @param other - Set with the same size.
   * @returns This set, for chaining.
   * @remarks Time O(size / 32), Space O(1). Different sizes throw RangeError.
   */
  unionWith(other: BitSet): this {
    this.#requireSameSize(other);

    const words = this.#words;
    const otherWords = other.#words;
    let count = 0;

    for (let index = 0; index < words.length; index += 1) {
      const word = (wordAt(words, index) | wordAt(otherWords, index)) >>> 0;
      words[index] = word;
      count += popcount(word);
    }

    this.#count = count;

    return this;
  }

  /**
   * Keep only members also present in another bit set.
   * @param other - Set with the same size.
   * @returns This set, for chaining.
   * @remarks Time O(size / 32), Space O(1). Different sizes throw RangeError.
   */
  intersectWith(other: BitSet): this {
    this.#requireSameSize(other);

    const words = this.#words;
    const otherWords = other.#words;
    let count = 0;

    for (let index = 0; index < words.length; index += 1) {
      const word = (wordAt(words, index) & wordAt(otherWords, index)) >>> 0;
      words[index] = word;
      count += popcount(word);
    }

    this.#count = count;

    return this;
  }

  /**
   * Remove members also present in another bit set.
   * @param other - Set with the same size.
   * @returns This set, for chaining.
   * @remarks Time O(size / 32), Space O(1). Different sizes throw RangeError.
   */
  differenceWith(other: BitSet): this {
    this.#requireSameSize(other);

    const words = this.#words;
    const otherWords = other.#words;
    let count = 0;

    for (let index = 0; index < words.length; index += 1) {
      const word = (wordAt(words, index) & ~wordAt(otherWords, index)) >>> 0;
      words[index] = word;
      count += popcount(word);
    }

    this.#count = count;

    return this;
  }

  /**
   * Keep members present in exactly one of this set and another bit set.
   * @param other - Set with the same size.
   * @returns This set, for chaining.
   * @remarks Time O(size / 32), Space O(1). Different sizes throw RangeError.
   */
  symmetricDifferenceWith(other: BitSet): this {
    this.#requireSameSize(other);

    const words = this.#words;
    const otherWords = other.#words;
    let count = 0;

    for (let index = 0; index < words.length; index += 1) {
      const word = (wordAt(words, index) ^ wordAt(otherWords, index)) >>> 0;
      words[index] = word;
      count += popcount(word);
    }

    this.#count = count;

    return this;
  }

  /**
   * Test whether every member of this set is a member of another bit set.
   * @param other - Set whose membership is checked.
   * @remarks Time O(size / 32), Space O(1). Sizes may differ.
   */
  isSubsetOf(other: BitSet): boolean {
    const words = this.#words;
    const otherWords = other.#words;

    for (let index = 0; index < words.length; index += 1) {
      const otherWord = index < otherWords.length ? wordAt(otherWords, index) : 0;

      if ((wordAt(words, index) & ~otherWord) !== 0) {
        return false;
      }
    }

    return true;
  }

  /**
   * Test whether the two sets share at least one member.
   * @param other - Set to compare with.
   * @remarks Time O(min(size, other.size) / 32), Space O(1). Sizes may differ.
   */
  intersects(other: BitSet): boolean {
    const words = this.#words;
    const otherWords = other.#words;
    const length = Math.min(words.length, otherWords.length);

    for (let index = 0; index < length; index += 1) {
      if ((wordAt(words, index) & wordAt(otherWords, index)) !== 0) {
        return true;
      }
    }

    return false;
  }

  /**
   * Test whether two sets have the same size and exactly the same members.
   * @param other - Set to compare with.
   * @remarks Time O(size / 32), Space O(1). Different sizes return `false`.
   */
  equals(other: BitSet): boolean {
    if (this.#size !== other.#size || this.#count !== other.#count) {
      return false;
    }

    const words = this.#words;
    const otherWords = other.#words;

    for (let index = 0; index < words.length; index += 1) {
      if (wordAt(words, index) !== wordAt(otherWords, index)) {
        return false;
      }
    }

    return true;
  }

  /**
   * Copy this set into an independent set with the same size and members.
   * @remarks Time O(size / 32), Space O(size / 32).
   */
  clone(): BitSet<N> {
    return new BitSet<N>(bitSetToken, this.#size, new Uint32Array(this.#words), this.#count);
  }

  /**
   * Iterate over members in ascending order.
   * @remarks Creating an iterator is O(1); consuming it is O(size / 32 + k) for k members.
   * Iteration reads live state: members added after the current position are yielded, and later
   * members deleted during iteration are skipped.
   */
  *[Symbol.iterator](): IterableIterator<number, undefined, unknown> {
    let index = this.#next(0);

    while (index !== undefined) {
      yield index;
      index = this.#next(index + 1);
    }
  }

  #requireSameSize(other: BitSet): void {
    if (this.#size !== other.#size) {
      throw new RangeError("BitSet sizes differ");
    }
  }
}
