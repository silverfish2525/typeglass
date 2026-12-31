import type { Comparator } from "../comparator";
import type { Writes } from "../types/literal";
import { MutableOrderedMap } from "./ordered-map";

interface IntervalValue<K, V> {
  readonly end: K;
  readonly value: V;
}

interface Fragment<K, V> {
  readonly start: K;
  readonly end: K;
  readonly value: V;
}

/**
 * A mutable map from non-overlapping half-open ranges of ordered keys to values.
 *
 * Ranges are ordered by the supplied {@link Comparator}, and a range `[start, end)` contains
 * every key `key` with `compare(start, key) <= 0` and `compare(key, end) < 0`. Stored ranges
 * always form the shortest representation: touching ranges with values equal by `Object.is` are
 * joined. `get`, `has`, and `entryAt` run in O(log n) time. `set` and `delete` touch `k` stored
 * ranges and run in O((k + 1) log n) time. Iteration is lazy and follows ascending range order.
 * Mutating the map during iteration gives unspecified results. A given function must not change
 * the collection while it runs.
 *
 * @typeParam K - Key type. Invariant because keys are both accepted and yielded.
 * @typeParam V - Value type. Invariant because values are both accepted and yielded.
 */
export class MutableIntervalMap<in out K, in out V> implements Iterable<readonly [K, K, V]> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: [K, V]) => [K, V];
  readonly #compare: Comparator<K>;
  readonly #ranges: MutableOrderedMap<K, IntervalValue<K, V>>;

  /**
   * Create an interval map using `compare` for key ordering and optional initial entries.
   *
   * Initial entries are applied in order with {@link MutableIntervalMap.set}, so later entries
   * overwrite earlier ones and touching ranges with equal values are joined.
   *
   * @param compare - Total order used for every key comparison.
   * @param entries - Optional initial `[start, end, value]` entries.
   * @throws RangeError when any entry has `start >= end` under `compare`.
   */
  constructor(compare: Comparator<K>, entries?: Iterable<readonly [K, K, V]>) {
    this.#compare = compare;
    this.#ranges = new MutableOrderedMap<K, IntervalValue<K, V>>(compare);

    if (entries !== undefined) {
      for (const entry of entries) {
        this.set(entry[0], entry[1], entry[2]);
      }
    }
  }

  /**
   * Build an interval map from entries and a comparator.
   * @typeParam K - Key type.
   * @typeParam V - Value type.
   * @param entries - Source `[start, end, value]` entries, applied in order.
   * @param compare - Total order used for every key comparison.
   * @returns A new interval map containing the entries.
   * @throws RangeError when any entry has `start >= end` under `compare`.
   */
  static from<K, V>(
    entries: Iterable<readonly [K, K, V]>,
    compare: Comparator<K>
  ): MutableIntervalMap<K, V> {
    return new MutableIntervalMap<K, V>(compare, entries);
  }

  /**
   * Number of stored ranges.
   * @remarks Time O(1), Space O(1).
   */
  get size(): number {
    return this.#ranges.size;
  }

  /**
   * Read the value of the range containing `key`.
   * @param key - Key to look up.
   * @returns The stored value, or `undefined` when no range contains `key`.
   * @remarks Time O(log n), Space O(1). A stored `undefined` is indistinguishable from a missing
   * key here; use {@link MutableIntervalMap.has} to test presence.
   */
  get(key: K): V | undefined {
    const entry = this.#ranges.floor(key);

    if (entry === undefined) {
      return undefined;
    }

    const [, range] = entry;

    return this.#compare(key, range.end) < 0 ? range.value : undefined;
  }

  /**
   * Test whether a range contains `key`.
   * @param key - Key to look up.
   * @returns `true` when a stored range contains `key`.
   * @remarks Time O(log n), Space O(1).
   */
  has(key: K): boolean {
    const entry = this.#ranges.floor(key);

    return entry !== undefined && this.#compare(key, entry[1].end) < 0;
  }

  /**
   * Read the stored range containing `key`.
   * @param key - Key to look up.
   * @returns The readonly `[start, end, value]` range, or `undefined` when absent.
   * @remarks Time O(log n), Space O(1) plus one tuple.
   */
  entryAt(key: K): readonly [K, K, V] | undefined {
    const entry = this.#ranges.floor(key);

    if (entry === undefined) {
      return undefined;
    }

    const [, range] = entry;

    if (this.#compare(key, range.end) >= 0) {
      return undefined;
    }

    const found: readonly [K, K, V] = [entry[0], range.end, range.value];

    return found;
  }

  /**
   * Assign `value` to `[start, end)`, trimming or splitting overlapping ranges and removing
   * covered ranges.
   *
   * Touching ranges with values equal by `Object.is` are joined on both sides, also when the new
   * value matches a trimmed fragment.
   *
   * @param start - Inclusive range start.
   * @param end - Exclusive range end.
   * @param value - Value to store.
   * @returns This map, for chaining.
   * @throws RangeError when `start >= end` under the comparator.
   * @remarks Time O((k + 1) log n) for k stored ranges touched, Space O(k). When the comparator
   * throws, the part already done stays.
   */
  set(this: Writes<[K, V]>, start: K, end: K, value: V): this;
  set(start: K, end: K, value: V): this {
    if (this.#compare(start, end) >= 0) {
      throw new RangeError("Invalid interval");
    }

    const removedKeys: K[] = [];
    const fragments: Fragment<K, V>[] = [];

    this.#collectOverlaps(start, end, removedKeys, fragments);
    this.#removeKeys(removedKeys);
    this.#insertFragments(fragments);

    let mergedStart = start;
    let mergedEnd = end;
    const mergeKeys: K[] = [];
    let left = this.#ranges.floor(mergedStart);

    while (left !== undefined) {
      const [leftStart, leftRange] = left;

      if (this.#compare(leftRange.end, mergedStart) !== 0 || !Object.is(leftRange.value, value)) {
        break;
      }

      mergeKeys.push(leftStart);
      mergedStart = leftStart;
      left = this.#ranges.lower(leftStart);
    }

    let right = this.#ranges.lowerBound(mergedEnd);

    while (right !== undefined) {
      const [rightStart, rightRange] = right;

      if (this.#compare(rightStart, mergedEnd) !== 0 || !Object.is(rightRange.value, value)) {
        break;
      }

      mergeKeys.push(rightStart);
      mergedEnd = rightRange.end;
      right = this.#ranges.lowerBound(mergedEnd);
    }

    this.#removeKeys(mergeKeys);
    this.#ranges.set(mergedStart, { end: mergedEnd, value });

    return this;
  }

  /**
   * Clear `[start, end)`, trimming or splitting overlapping ranges and removing covered ranges.
   * @param start - Inclusive range start.
   * @param end - Exclusive range end.
   * @returns This map, for chaining.
   * @throws RangeError when `start >= end` under the comparator.
   * @remarks Time O((k + 1) log n) for k stored ranges touched, Space O(k). When the comparator
   * throws, the part already done stays.
   */
  delete(start: K, end: K): this {
    if (this.#compare(start, end) >= 0) {
      throw new RangeError("Invalid interval");
    }

    const removedKeys: K[] = [];
    const fragments: Fragment<K, V>[] = [];

    this.#collectOverlaps(start, end, removedKeys, fragments);
    this.#removeKeys(removedKeys);
    this.#insertFragments(fragments);

    return this;
  }

  /**
   * Remove every stored range.
   * @remarks Time O(1), Space O(1).
   */
  clear(): void {
    this.#ranges.clear();
  }

  /**
   * Lazily iterate over stored ranges that overlap `[start, end)`, without trimming them.
   *
   * Yields an empty iterator when `start >= end` under the comparator.
   *
   * @param start - Inclusive query start.
   * @param end - Exclusive query end.
   * @returns A lazy iterator of stored readonly `[start, end, value]` ranges in order.
   * @remarks Seeking is O(log n). Consuming yields k ranges in O(log n + k) time and O(h)
   * stack space for map height h. Mutating the map during iteration gives unspecified results.
   */
  *overlapping(start: K, end: K): IterableIterator<readonly [K, K, V], undefined, unknown> {
    if (this.#compare(start, end) >= 0) {
      return;
    }

    const left = this.#ranges.floor(start);

    if (
      left !== undefined &&
      this.#compare(left[0], start) < 0 &&
      this.#compare(left[1].end, start) > 0
    ) {
      const entry: readonly [K, K, V] = [left[0], left[1].end, left[1].value];

      yield entry;
    }

    for (const [rangeStart, range] of this.#ranges.range(start, end)) {
      const entry: readonly [K, K, V] = [rangeStart, range.end, range.value];

      yield entry;
    }
  }

  /**
   * Iterate lazily over stored ranges in ascending start order.
   * @returns A lazy iterator of readonly `[start, end, value]` ranges.
   * @remarks Iteration is O(k) time for k yielded ranges with O(h) space for map height h, and
   * each step allocates a tuple. Mutating the map during iteration gives unspecified results.
   */
  *[Symbol.iterator](): IterableIterator<readonly [K, K, V], undefined, unknown> {
    for (const [start, range] of this.#ranges) {
      const entry: readonly [K, K, V] = [start, range.end, range.value];

      yield entry;
    }
  }

  #collectOverlaps(start: K, end: K, removedKeys: K[], fragments: Fragment<K, V>[]): void {
    const left = this.#ranges.floor(start);

    if (
      left !== undefined &&
      this.#compare(left[0], start) < 0 &&
      this.#compare(left[1].end, start) > 0
    ) {
      removedKeys.push(left[0]);
      fragments.push({ start: left[0], end: start, value: left[1].value });

      if (this.#compare(left[1].end, end) > 0) {
        fragments.push({ start: end, end: left[1].end, value: left[1].value });
      }
    }

    for (const [key, range] of this.#ranges.range(start, end)) {
      removedKeys.push(key);

      if (this.#compare(range.end, end) > 0) {
        fragments.push({ start: end, end: range.end, value: range.value });
      }
    }
  }

  #removeKeys(keys: readonly K[]): void {
    for (const key of keys) {
      this.#ranges.delete(key);
    }
  }

  #insertFragments(fragments: readonly Fragment<K, V>[]): void {
    for (const fragment of fragments) {
      this.#ranges.set(fragment.start, { end: fragment.end, value: fragment.value });
    }
  }
}
