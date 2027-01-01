import type { Comparator } from "../comparator";
import { requireRealOrder } from "../internal/natural-order";
import type { Writes } from "../types/literal";
import { MutableOrderedSet } from "./ordered-set";

interface Entry<T> {
  readonly value: T;
  readonly id: number;
}

const LOW_ID = Number.NEGATIVE_INFINITY;
const HIGH_ID = Number.POSITIVE_INFINITY;

const probe = <T>(value: T, id: number): Entry<T> => ({ value, id });

const entryComparator =
  <T>(compare: Comparator<T>): Comparator<Entry<T>> =>
  (left, right) => {
    const order = compare(left.value, right.value);

    return order === 0 ? left.id - right.id : order;
  };

/**
 * A mutable sorted multiset that keeps duplicate values in insertion order.
 *
 * Values are ordered by the supplied {@link Comparator}, and equal values are kept once per
 * insertion, ordered by an increasing internal id. The comparator must be deterministic and define
 * a total order. A given function must not change the collection while it runs. `add`, `has`,
 * `count`, `delete`, `at`,
 * `rank`, `first`, `last`, `lowerBound`, `upperBound`, `floor`, and `lower` run in O(log n) time.
 * `deleteAll` runs in O(log n + k log n) time for `k` removed values (an unsuccessful `deleteAll`
 * still takes O(log n) time), and `range` runs in O(log n + k) time for `k` yielded values.
 * `clear` runs in O(1) time, and `size` is O(1). Iteration is lazy and yields values in ascending
 * comparator order, with equal values in insertion order, in O(n) time and O(h) space for tree
 * height `h`. Mutating the set during iteration invalidates the iterator.
 *
 * @typeParam T - Member type. Invariant because members are both accepted and yielded by the set.
 */
export class MutableMultiSet<in out T> implements Iterable<T> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: T) => T;
  readonly #compare: Comparator<T>;
  readonly #entries: MutableOrderedSet<Entry<T>>;
  #nextId = 0;

  /**
   * Create a sorted multiset using `compare` for value ordering.
   *
   * @param compare - Total order used for every value comparison.
   * @param values - Optional initial values, added in iteration order.
   * @remarks Time O(m log m), Space O(m) for `m` initial values.
   */
  constructor(compare: Comparator<T>, values?: Iterable<T>) {
    requireRealOrder(compare);
    this.#compare = compare;
    this.#entries = new MutableOrderedSet<Entry<T>>(entryComparator(compare));

    if (values !== undefined) {
      for (const value of values) {
        this.add(value);
      }
    }
  }

  /**
   * Build a sorted multiset from values and a comparator.
   *
   * @typeParam T - Member type.
   * @param items - Values to add in iteration order.
   * @param compare - Total order used for every value comparison.
   * @returns A new multiset containing `items`.
   * @remarks Time O(m log m), Space O(m) for `m` items.
   */
  static from<T>(items: Iterable<T>, compare: Comparator<T>): MutableMultiSet<T> {
    return new MutableMultiSet(compare, items);
  }

  /**
   * Number of stored values, including duplicates.
   *
   * @remarks Time O(1), Space O(1).
   */
  get size(): number {
    return this.#entries.size;
  }

  /**
   * Add one value, keeping insertion order among equal values.
   *
   * @param value - Value to add.
   * @returns This multiset, for chaining.
   * @remarks Time O(log n), Space O(1).
   */
  add(this: Writes<T>, value: T): this;
  add(value: T): this {
    this.#entries.add(probe(value, this.#nextId));
    this.#nextId += 1;

    return this;
  }

  /**
   * Test whether any equal value is stored.
   *
   * @param value - Value to look up.
   * @returns `true` when at least one equal value is present.
   * @remarks Time O(log n), Space O(1).
   */
  has(value: T): boolean {
    const entry = this.#entries.lowerBound(probe(value, LOW_ID));

    return entry !== undefined && this.#compare(entry.value, value) === 0;
  }

  /**
   * Count stored values equal to `value` under the comparator.
   *
   * @param value - Value to count.
   * @returns The number of equal values.
   * @remarks Time O(log n), Space O(1). Finds the slice between two rank lookups.
   */
  count(value: T): number {
    return this.#entries.rank(probe(value, HIGH_ID)) - this.#entries.rank(probe(value, LOW_ID));
  }

  /**
   * Remove the oldest value equal to `value`.
   *
   * @param value - Value to remove.
   * @returns `true` when a value was removed, `false` when none compared equal.
   * @remarks Time O(log n), Space O(1).
   */
  delete(value: T): boolean {
    const entry = this.#entries.lowerBound(probe(value, LOW_ID));

    if (entry === undefined || this.#compare(entry.value, value) !== 0) {
      return false;
    }

    return this.#entries.delete(entry);
  }

  /**
   * Remove every value equal to `value`.
   *
   * @param value - Value to remove.
   * @returns The number of removed values.
   * @remarks Time O(k log n) for `k` removed values, Space O(1). When the comparator throws, the
   * part already done stays.
   */
  deleteAll(value: T): number {
    const low = probe(value, LOW_ID);
    let removed = 0;
    let entry = this.#entries.lowerBound(low);

    while (entry !== undefined && this.#compare(entry.value, value) === 0) {
      this.#entries.delete(entry);
      removed += 1;
      entry = this.#entries.lowerBound(low);
    }

    return removed;
  }

  /**
   * Read the value at a zero-based sorted index.
   *
   * @param index - Zero-based position, or a negative offset from the end.
   * @returns The value at `index`, or `undefined` when the index is fractional or out of range.
   * @remarks Time O(log n), Space O(1).
   */
  at(index: number): T | undefined {
    if (!Number.isInteger(index)) {
      return undefined;
    }

    const normalized = index < 0 ? this.size + index : index;
    const entry = this.#entries.at(normalized);

    return entry === undefined ? undefined : entry.value;
  }

  /**
   * Count values strictly smaller than `value` under the comparator.
   *
   * @param value - Value whose lower bound to compute.
   * @returns The number of values comparing less than `value`.
   * @remarks Time O(log n), Space O(1).
   */
  rank(value: T): number {
    return this.#entries.rank(probe(value, LOW_ID));
  }

  /**
   * Read the smallest value.
   *
   * @returns The first value, or `undefined` when the multiset is empty.
   * @remarks Time O(log n), Space O(1).
   */
  first(): T | undefined {
    const entry = this.#entries.first();

    return entry === undefined ? undefined : entry.value;
  }

  /**
   * Read the largest value.
   *
   * @returns The last value, or `undefined` when the multiset is empty.
   * @remarks Time O(log n), Space O(1).
   */
  last(): T | undefined {
    const entry = this.#entries.last();

    return entry === undefined ? undefined : entry.value;
  }

  /**
   * Find the first value greater than or equal to `value` under the comparator.
   *
   * @param value - Lower value bound.
   * @returns The first matching value, or `undefined` when none qualifies.
   * @remarks Time O(log n), Space O(1).
   */
  lowerBound(value: T): T | undefined {
    const entry = this.#entries.lowerBound(probe(value, LOW_ID));

    return entry === undefined ? undefined : entry.value;
  }

  /**
   * Find the first value strictly greater than `value` under the comparator.
   *
   * @param value - Exclusive lower value bound.
   * @returns The first matching value, or `undefined` when none qualifies.
   * @remarks Time O(log n), Space O(1).
   */
  upperBound(value: T): T | undefined {
    const entry = this.#entries.upperBound(probe(value, HIGH_ID));

    return entry === undefined ? undefined : entry.value;
  }

  /**
   * Find the last value less than or equal to `value` under the comparator.
   *
   * @param value - Inclusive upper value bound.
   * @returns The last matching value, or `undefined` when none qualifies.
   * @remarks Time O(log n), Space O(1).
   */
  floor(value: T): T | undefined {
    const entry = this.#entries.floor(probe(value, HIGH_ID));

    return entry === undefined ? undefined : entry.value;
  }

  /**
   * Find the last value strictly less than `value` under the comparator.
   *
   * @param value - Exclusive upper value bound.
   * @returns The last matching value, or `undefined` when none qualifies.
   * @remarks Time O(log n), Space O(1).
   */
  lower(value: T): T | undefined {
    const entry = this.#entries.lower(probe(value, LOW_ID));

    return entry === undefined ? undefined : entry.value;
  }

  /**
   * Lazily iterate over values in the lower-inclusive, upper-exclusive range `[lower, upper)`.
   *
   * Bounds use the comparator, so values equal to `lower` are included and values equal to `upper`
   * are excluded. The iterator is empty when `lower >= upper`.
   *
   * @param lower - Inclusive lower value bound.
   * @param upper - Exclusive upper value bound.
   * @returns A lazy ascending iterator of values in the range.
   * @remarks Time O(log n + k) for `k` yielded values, Space O(h) for tree height `h`.
   */
  *range(lower: T, upper: T): IterableIterator<T, undefined, unknown> {
    if (this.#compare(lower, upper) >= 0) {
      return;
    }

    const lowerProbe = probe(lower, LOW_ID);
    const upperProbe = probe(upper, LOW_ID);

    for (const entry of this.#entries.range(lowerProbe, upperProbe)) {
      yield entry.value;
    }
  }

  /**
   * Remove every value.
   *
   * @remarks Time O(1), Space O(1). Invalidates active iterators.
   */
  clear(): void {
    this.#entries.clear();
  }

  /**
   * Iterate lazily over all values in ascending order, equal values in insertion order.
   *
   * @returns A lazy ascending iterator of values.
   * @remarks Time O(n), Space O(h) for tree height `h`. Mutating during iteration gives
   * unspecified results.
   */
  *[Symbol.iterator](): IterableIterator<T, undefined, unknown> {
    for (const entry of this.#entries) {
      yield entry.value;
    }
  }
}
