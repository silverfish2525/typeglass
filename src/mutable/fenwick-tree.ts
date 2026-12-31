import type { SizeOf, ValidBoundary, ValidRange, ValidSize, ValidSlot } from "../types/bounds";
import type { IndexGuard, IndexUnion } from "../types/index-range";
import type { Checked, Settle } from "../types/literal";

/** Bitwise operators read 32-bit integers, so a larger index would not advance. */
const MAX_SIZE = 2_147_483_647;

// oxlint-disable-next-line no-bitwise -- The lowest set bit is the Fenwick block length.
const lowbit = (index: number): number => index & -index;

const isNumberArray = (value: readonly number[]): boolean => Array.isArray(value);

const checkIndex = (max: number, index: number): void => {
  if (!Number.isInteger(index) || index < 0 || index > max) {
    throw new RangeError("Invalid index");
  }
};

const fenwickToken: unique symbol = Symbol("FenwickTree");

/**
 * A mutable Fenwick tree over a fixed number of numeric slots, backed by one `Float64Array`.
 *
 * Updates and queries cost O(log n) time. Building costs O(n). Sums are exact while every partial
 * sum is a safe integer; floating-point deltas can drift. Storing `NaN` or an infinity poisons
 * later sums.
 */
export class FenwickTree<out N extends number = number> {
  readonly #size: N;
  readonly #tree: Float64Array;

  constructor(key: typeof fenwickToken, size: N, tree: Float64Array) {
    if (key !== fenwickToken) {
      throw new TypeError("Use FenwickTree.zeros or from");
    }

    this.#size = size;
    this.#tree = tree;
  }

  /**
   * The fixed slot count.
   *
   * @complexity O(1) time and O(1) space.
   */
  get size(): N {
    return this.#size;
  }

  /**
   * Allocates a tree of zero-filled slots.
   *
   * Negative, fractional, non-finite, and unsafe literal sizes are rejected at compile time.
   * Invalid runtime sizes, including unallocatable ones, throw a `RangeError`.
   *
   * @complexity O(n) time and O(n) space.
   */
  static zeros<const N extends number>(
    size: Checked<ValidSize<"FenwickTree", N>, N>
  ): FenwickTree<Settle<N, number>>;
  static zeros(size: number): FenwickTree {
    if (!Number.isInteger(size) || size < 0 || size > MAX_SIZE) {
      throw new RangeError("Invalid FenwickTree size");
    }

    return new FenwickTree(fenwickToken, size, new Float64Array(size + 1));
  }

  /**
   * Builds a tree from slot values in O(n) time.
   *
   * Fixed readonly tuples keep their exact length. Mutable arrays, plain arrays, unions, and
   * dynamic lengths widen to `number`. Non-arrays and non-number slots throw a `TypeError`.
   *
   * @complexity O(n) time and O(n) space.
   */
  static from<const Items extends readonly number[]>(items: Items): FenwickTree<SizeOf<Items>>;
  static from(items: readonly number[]): FenwickTree {
    if (!isNumberArray(items)) {
      throw new TypeError("Invalid FenwickTree input");
    }

    const size = items.length;
    const tree = new Float64Array(size + 1);

    for (let index = 0; index < size; index += 1) {
      const value = items[index];

      if (typeof value !== "number") {
        throw new TypeError("Invalid FenwickTree slot");
      }

      tree[index + 1] = value;
    }

    for (let index = 1; index <= size; index += 1) {
      const parent = index + lowbit(index);

      if (parent <= size) {
        tree[parent] = Number(tree[parent]) + Number(tree[index]);
      }
    }

    return new FenwickTree(fenwickToken, size, tree);
  }

  /** Adds `delta` to one slot in O(log n) time and returns this tree. */
  add<const Index extends number>(
    index: Checked<ValidSlot<"FenwickTree", N, Index>, Index>,
    delta: number
  ): this;
  add(index: number, delta: number): this {
    checkIndex(this.#size - 1, index);
    this.#add(index, delta);

    return this;
  }

  /** Replaces one slot's value in O(log n) time and returns this tree. */
  set<const Index extends number>(
    index: Checked<ValidSlot<"FenwickTree", N, Index>, Index>,
    value: number
  ): this;
  set(index: number, value: number): this {
    checkIndex(this.#size - 1, index);
    const old = this.#prefixAt(index + 1) - this.#prefixAt(index);
    const delta = value - old;

    if (Number.isSafeInteger(old) && Number.isSafeInteger(value) && !Number.isSafeInteger(delta)) {
      this.#replace(index, old, value);
    } else {
      this.#add(index, delta);
    }

    return this;
  }

  /**
   * Test whether a slot index is an integer inside the tree, narrowing a dynamic number to the
   * valid index union for a small literal size.
   *
   * Returns plain `boolean` for a dynamic or larger size, or for a finite literal argument.
   * Runs in O(1) time.
   *
   * @param index - Slot index to test.
   * @returns `true` when `index` is an integer from 0 to `size - 1`.
   */
  hasIndex<const Index extends number>(
    index: Index & IndexGuard<N, Index>
  ): index is Index & IndexUnion<N> & IndexGuard<N, Index>;
  hasIndex(index: number): boolean;
  hasIndex(index: number): boolean {
    const size: number = this.#size;

    return Number.isInteger(index) && index >= 0 && index < size;
  }

  /**
   * Reads one slot in O(log n) time.
   *
   * A literal index outside the tree is rejected at compile time. An invalid dynamic index throws
   * a `RangeError`.
   */
  get<const Index extends number>(
    index: Checked<ValidSlot<"FenwickTree", N, Index>, Index>
  ): number;
  get(index: number): number {
    checkIndex(this.#size - 1, index);

    return this.#prefixAt(index + 1) - this.#prefixAt(index);
  }

  /**
   * Reads one slot in O(log n) time, or returns `undefined` when the index is negative,
   * non-integer, or out of bounds.
   *
   * @param index - Slot index to read.
   * @returns The stored slot value, or `undefined` when outside the tree.
   */
  tryGet(index: number): number | undefined {
    if (!Number.isInteger(index) || index < 0 || index >= this.#size) {
      return undefined;
    }

    return this.#prefixAt(index + 1) - this.#prefixAt(index);
  }

  /**
   * Returns the sum of the half-open range `[start, end)` in O(log n) time.
   *
   * Both bounds default to the whole tree. Invalid bounds or `start > end` throw a `RangeError`.
   * Literal bounds outside `0..size` are rejected at compile time.
   */
  sum<const Start extends number = 0, const End extends number = N>(
    start?: Checked<
      ValidBoundary<"FenwickTree", N, Start> | ValidRange<"FenwickTree", Start, End>,
      Start
    >,
    end?: Checked<ValidBoundary<"FenwickTree", N, End> | ValidRange<"FenwickTree", Start, End>, End>
  ): number;
  sum(start?: number, end?: number): number {
    const size: number = this.#size;
    const from = start ?? 0;
    const to = end ?? size;

    checkIndex(size, from);
    checkIndex(size, to);

    if (from > to) {
      throw new RangeError("Invalid range");
    }

    return this.#prefixAt(to) - this.#prefixAt(from);
  }

  /**
   * Returns the sum of the first `end` slots in O(log n) time.
   *
   * A literal boundary outside `0..size` is rejected at compile time. An invalid dynamic boundary
   * throws a `RangeError`.
   */
  prefix<const End extends number>(end: Checked<ValidBoundary<"FenwickTree", N, End>, End>): number;
  prefix(end: number): number {
    checkIndex(this.#size, end);

    return this.#prefixAt(end);
  }

  /**
   * Returns the smallest count of leading slots whose sum reaches `target` in O(log n) time.
   *
   * Every slot must be nonnegative; a negative slot makes the result meaningless. Returns 0 when
   * `target` is not positive (including `NaN`), and `size + 1` when the total sum never reaches
   * `target`. Non-finite slots poison the result.
   */
  lowerBound(target: number): number {
    if (!(target > 0)) {
      return 0;
    }

    const size: number = this.#size;
    const tree = this.#tree;
    let index = 0;
    let total = 0;
    let step = 1;

    while (step * 2 <= size) {
      step *= 2;
    }

    while (step >= 1) {
      const next = index + step;

      if (next <= size) {
        const block = Number(tree[next]);

        if (total + block < target) {
          index = next;
          total += block;
        }
      }

      step /= 2;
    }

    return index + 1;
  }

  #prefixAt(end: number): number {
    const tree = this.#tree;
    let total = 0;

    for (let index = end; index > 0; index -= lowbit(index)) {
      total += Number(tree[index]);
    }

    return total;
  }

  #add(index: number, delta: number): void {
    const tree = this.#tree;
    const size: number = this.#size;

    for (let cursor = index + 1; cursor <= size; cursor += lowbit(cursor)) {
      tree[cursor] = Number(tree[cursor]) + delta;
    }
  }

  #replace(index: number, old: number, value: number): void {
    const tree = this.#tree;
    const size: number = this.#size;
    const oldValue = BigInt(old);
    const newValue = BigInt(value);

    for (let cursor = index + 1; cursor <= size; cursor += lowbit(cursor)) {
      const current = Number(tree[cursor]);

      tree[cursor] = Number.isInteger(current)
        ? Number(BigInt(current) - oldValue + newValue)
        : current + (value - old);
    }
  }
}
