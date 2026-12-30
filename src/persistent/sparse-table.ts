import { read } from "../internal/array";
import type { SizeOf, ValidBoundary, ValidRange, ValidSlot } from "../types/bounds";
import type { Checked, Widen } from "../types/literal";

const sparseTableToken: unique symbol = Symbol("SparseTable");

const check = (value: number, maximum: number): void => {
  if (value % 1 !== 0 || value < 0 || value > maximum) {
    throw new RangeError("Index outside the sparse table");
  }
};

/**
 * An immutable sparse table for associative, idempotent range queries in O(1) time.
 *
 * Use operations where combining a value with itself changes nothing, such as min, max, or gcd.
 * A sum is not idempotent: the two overlapping windows count shared items twice and give wrong
 * answers. Use FenwickTree for sums, or SegmentTree for other associative operations.
 *
 * Building takes O(n log n) time and space. The table never changes after construction, so its
 * arrays and input snapshot cannot be affected by later mutations.
 *
 * @typeParam T - Stored value type.
 * @typeParam N - Item count, literal for fixed readonly tuples and `number` otherwise.
 */
export class SparseTable<in out T, out N extends number = number> {
  readonly #levels: T[][];
  readonly #combine: (left: T, right: T) => T;
  readonly #size: N;

  constructor(
    key: typeof sparseTableToken,
    items: readonly T[],
    combine: (left: T, right: T) => T,
    size: N
  ) {
    if (key !== sparseTableToken) {
      throw new TypeError("Use SparseTable.from");
    }

    const levels: T[][] = [];
    const base: T[] = [];

    for (let index = 0; index < size; index += 1) {
      base.push(read(items, index));
    }

    levels.push(base);

    let span = 1;

    while (span * 2 <= size) {
      const previous = read(levels, levels.length - 1);
      const length = size - span * 2 + 1;
      const level: T[] = [];

      for (let index = 0; index < length; index += 1) {
        level.push(combine(read(previous, index), read(previous, index + span)));
      }

      levels.push(level);
      span *= 2;
    }

    this.#levels = levels;
    this.#combine = combine;
    this.#size = size;
  }

  /**
   * Build the levels of 2^k windows in O(n log n) time and space.
   * @param items - Values in order; the table keeps a snapshot.
   * @param combine - Associative, idempotent operation such as min, max, or gcd.
   * @remarks T widens literal element types so reads stay plain values.
   */
  static from<const Items extends readonly [unknown, ...unknown[]], T = Widen<Items[number]>>(
    items: Items & readonly NoInfer<T>[],
    combine: (left: T, right: T) => T
  ): SparseTable<T, SizeOf<Items>>;
  static from<const Items extends readonly unknown[], T>(
    items: Items & readonly T[],
    combine: (left: T, right: T) => T
  ): SparseTable<T, SizeOf<Items>>;
  static from<T>(items: readonly T[], combine: (left: T, right: T) => T): SparseTable<T> {
    return new SparseTable<T>(sparseTableToken, items, combine, items.length);
  }

  /**
   * Number of stored items.
   * @remarks Time O(1), Space O(1).
   */
  get size(): N {
    return this.#size;
  }

  /**
   * Read one item.
   * @param index - Integer position inside the table.
   * @remarks Time O(1), Space O(1). Throws RangeError for a dynamic index outside the table.
   */
  at<const Index extends number>(index: Checked<ValidSlot<"SparseTable", N, Index>, Index>): T;
  at(index: number): T {
    check(index, this.#size - 1);

    return read(read(this.#levels, 0), index);
  }

  /**
   * Combine the half-open range [start, end), defaulting to the whole table.
   * @param start - Inclusive start, default 0.
   * @param end - Exclusive end, default size.
   * @remarks Time O(1), Space O(1). Two overlapping power-of-two windows are combined left first.
   * An empty range returns undefined because there is no identity. Invalid bounds or a reversed
   * range throw RangeError.
   */
  query(): T | undefined;
  query<const Start extends number>(
    start: Checked<ValidBoundary<"SparseTable", N, Start>, Start>
  ): T | undefined;
  query<const Start extends number, const End extends number>(
    start: Checked<ValidBoundary<"SparseTable", N, Start>, Start>,
    end: Checked<ValidBoundary<"SparseTable", N, End> | ValidRange<"SparseTable", Start, End>, End>
  ): T | undefined;
  query(start?: number, end?: number): T | undefined {
    const from = start ?? 0;
    const to = end ?? this.#size;

    check(from, to);
    check(to, this.#size);

    if (from === to) {
      return undefined;
    }

    const length = to - from;
    const level = 31 - Math.clz32(length);
    const span = 2 ** level;
    const row = read(this.#levels, level);
    const left = read(row, from);
    const right = read(row, to - span);

    return this.#combine(left, right);
  }

  /**
   * Return the stored items in order as a frozen array.
   * @remarks Time O(n), Space O(n).
   */
  toArray(): readonly T[] {
    return Object.freeze([...read(this.#levels, 0)]);
  }
}
