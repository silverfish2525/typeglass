import type { Comparator } from "../comparator";
import type { Writes } from "../types/literal";
import { MutableOrderedMap } from "./ordered-map";

const pairWithUndefined = function* <K>(values: Iterable<K>): Iterable<readonly [K, undefined]> {
  for (const value of values) {
    yield [value, undefined];
  }
};

const memberOf = <K>(entry: readonly [K, undefined] | undefined): K | undefined =>
  entry === undefined ? undefined : entry[0];

/**
 * A mutable ordered set backed by {@link MutableOrderedMap}.
 *
 * Values are ordered by the supplied {@link Comparator}: a negative comparison places the left
 * value first, zero means the values are the same member, and a positive comparison places the
 * right value first. The comparator must be deterministic and define a total order for the values
 * stored in the set; inserting values that compare inconsistently gives unspecified ordering and
 * structure. A given function must not change the collection while it runs.
 *
 * Point operations (`add`, `delete`, `rank`, `at`) run in O(log n) time. For a built-in comparator,
 * `has` uses the underlying map's hash index in O(1) time once lookups exceed the set size; the
 * index is built once at a minimum size of 32 values, holds one hash entry per item, and is dropped
 * after writes since the last lookup exceed the size. `clear` runs in O(1) time, and `size` reads
 * the cached subtree count in O(1) time. Iteration happens in ascending value order. Iterators are
 * lazy and invalidated by mutation: changing the set while an iterator is active gives unspecified
 * results. Value equality is always `compare(value, other) === 0`, never JavaScript `===`.
 *
 * @typeParam K - Member type. Invariant because members are both accepted and yielded by the set.
 */
export class MutableOrderedSet<in out K> implements Iterable<K> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: K) => K;
  readonly #entries: MutableOrderedMap<K, undefined>;

  /**
   * Create an ordered set using `compare` for value ordering.
   *
   * Construction sorts `m` values once and links them into a balanced tree: O(m log m)
   * comparisons, or O(m) when the values are already sorted. Without `values`, construction takes
   * O(1) time. Equal values compare equal under `compare`; the first equal value is kept.
   *
   * @param compare - Total order used for every value comparison.
   * @param values - Optional initial values.
   */
  constructor(compare: Comparator<K>, values?: Iterable<K>) {
    this.#entries = new MutableOrderedMap<K, undefined>(
      compare,
      values === undefined ? undefined : pairWithUndefined(values)
    );
  }

  /**
   * Build an ordered set from values and a comparator.
   *
   * Construction sorts `m` values once and links them into a balanced tree in O(m log m)
   * comparisons, or O(m) when already sorted. Equal values are kept once, with the first equal
   * value kept.
   *
   * @typeParam K - Member type.
   * @param items - Values to insert in iteration order.
   * @param compare - Total order used for every value comparison.
   * @returns A new set containing `items`.
   */
  static from<K>(items: Iterable<K>, compare: Comparator<K>): MutableOrderedSet<K> {
    return new MutableOrderedSet(compare, items);
  }

  /**
   * Number of values in the set.
   *
   * Reads the cached subtree count in O(1) time.
   *
   * @returns The member count.
   */
  get size(): number {
    return this.#entries.size;
  }

  /**
   * Remove every value.
   *
   * Runs in O(1) time and invalidates active iterators.
   */
  clear(): void {
    this.#entries.clear();
  }

  /**
   * Test whether a value is present using the set's comparator.
   *
   * Runs in O(log n) time, or in O(1) time once the underlying map has built its hash index.
   *
   * @param value - Value to look up.
   * @returns `true` when a value comparing equal is present.
   */
  has(value: K): boolean {
    return this.#entries.has(value);
  }

  /**
   * Remove a value.
   *
   * Runs in O(log n) time and restores tree balance with rotations.
   *
   * @param value - Value to remove.
   * @returns `true` when a value was removed, `false` when it was absent.
   */
  delete(value: K): boolean {
    return this.#entries.delete(value);
  }

  /**
   * Insert a value when no equal value is present.
   *
   * Runs in O(log n) time and restores tree balance with rotations. Keeps the underlying map's hash
   * index exact when present.
   *
   * @param value - Value to insert.
   * @returns This set, for chaining.
   */
  add(this: Writes<K>, value: K): this;
  add(value: K): this {
    this.#entries.set(value, undefined);

    return this;
  }

  /**
   * Read the smallest member.
   *
   * Runs in O(log n) time by following the underlying tree from the root.
   *
   * @returns The first member, or `undefined` when the set is empty.
   */
  first(): K | undefined {
    return memberOf(this.#entries.first());
  }

  /**
   * Read the largest member.
   *
   * Runs in O(log n) time by following the underlying tree from the root.
   *
   * @returns The last member, or `undefined` when the set is empty.
   */
  last(): K | undefined {
    return memberOf(this.#entries.last());
  }

  /**
   * Find the first member greater than or equal to `value` under the set's comparator.
   *
   * Runs in O(log n) time with one comparator call per tree level and does not touch the hash
   * index.
   *
   * @param value - Lower member bound.
   * @returns The first matching member, or `undefined` when none qualifies.
   */
  lowerBound(value: K): K | undefined {
    return memberOf(this.#entries.lowerBound(value));
  }

  /**
   * Find the first member strictly greater than `value` under the set's comparator.
   *
   * Runs in O(log n) time with one comparator call per tree level and does not touch the hash
   * index.
   *
   * @param value - Exclusive lower member bound.
   * @returns The first matching member, or `undefined` when none qualifies.
   */
  upperBound(value: K): K | undefined {
    return memberOf(this.#entries.upperBound(value));
  }

  /**
   * Find the last member less than or equal to `value` under the set's comparator.
   *
   * Runs in O(log n) time with one comparator call per tree level and does not touch the hash
   * index.
   *
   * @param value - Inclusive upper member bound.
   * @returns The last matching member, or `undefined` when none qualifies.
   */
  floor(value: K): K | undefined {
    return memberOf(this.#entries.floor(value));
  }

  /**
   * Find the last member strictly less than `value` under the set's comparator.
   *
   * Runs in O(log n) time with one comparator call per tree level and does not touch the hash
   * index.
   *
   * @param value - Exclusive upper member bound.
   * @returns The last matching member, or `undefined` when none qualifies.
   */
  lower(value: K): K | undefined {
    return memberOf(this.#entries.lower(value));
  }

  /**
   * Iterate lazily over values in ascending order.
   *
   * Each step yields one value in O(1) amortized time after O(h) setup memory for tree height h.
   * Mutating the set during iteration gives unspecified results.
   *
   * @returns A lazy ascending iterator of values.
   */
  [Symbol.iterator](): IterableIterator<K, undefined, unknown> {
    return this.#entries.keys();
  }

  /**
   * Return the same lazy ascending value iterator as `[Symbol.iterator]`.
   *
   * @returns A lazy ascending iterator of values.
   */
  sorted(): IterableIterator<K, undefined, unknown> {
    return this[Symbol.iterator]();
  }

  /**
   * Return the same lazy ascending value iterator as `[Symbol.iterator]`.
   *
   * @returns A lazy ascending iterator of values.
   */
  values(): IterableIterator<K, undefined, unknown> {
    return this[Symbol.iterator]();
  }

  /**
   * Count values strictly less than a value, which is its lower-bound insertion index.
   *
   * Runs in O(log n) time. When an equal value exists, returns that value's zero-based sorted
   * index.
   *
   * @param value - Value whose lower bound to compute.
   * @returns The number of values comparing less than `value`.
   */
  rank(value: K): number {
    return this.#entries.rank(value);
  }

  /**
   * Read the value at a zero-based sorted index.
   *
   * Runs in O(log n) time using subtree counts. Negative, fractional, and out-of-range indexes
   * return `undefined`.
   *
   * @param index - Zero-based position in ascending value order.
   * @returns The value at `index`, or `undefined` when out of range.
   */
  at(index: number): K | undefined {
    const entry = this.#entries.at(index);

    if (entry === undefined) {
      return undefined;
    }

    return entry[0];
  }

  /**
   * Lazily iterate over values in the lower-inclusive, upper-exclusive range `[lower, upper)`.
   *
   * Seeks to the lower bound in O(log n) time, then yields at most `k` values in O(log n + k) total
   * time with O(h) stack memory. Returns an empty iterator when `lower >= upper`. Bounds are
   * compared with the set's comparator; values equal to `lower` are included and values equal to
   * `upper` are excluded. Mutating the set during iteration gives unspecified results.
   *
   * @param lower - Inclusive lower value bound.
   * @param upper - Exclusive upper value bound.
   * @returns A lazy ascending iterator of values in the range.
   */
  *range(lower: K, upper: K): IterableIterator<K, undefined, unknown> {
    for (const entry of this.#entries.range(lower, upper)) {
      yield entry[0];
    }
  }
}
