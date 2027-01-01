import type { Comparator } from "../comparator";
import { read } from "../internal/array";
import { requireRealOrder } from "../internal/natural-order";
import type { Writes } from "../types/literal";
import { MutableOrderedMap } from "./ordered-map";

interface KeyEntry<K> {
  readonly key: K;
  readonly id: number;
}

const LOW_ID = Number.NEGATIVE_INFINITY;
const HIGH_ID = Number.POSITIVE_INFINITY;

const probe = <K>(key: K, id: number): KeyEntry<K> => ({ key, id });

const keyComparator =
  <K>(compare: Comparator<K>): Comparator<KeyEntry<K>> =>
  (left, right) => {
    const order = compare(left.key, right.key);

    return order === 0 ? left.id - right.id : order;
  };

/**
 * A mutable sorted multimap that keeps multiple values per key in insertion order.
 *
 * Keys are ordered by the supplied {@link Comparator}, and repeated entries for one key are
 * ordered by an increasing internal id. The comparator must be deterministic and define a total
 * order. A given function must not change the collection while it runs. `add`, `has`, `count`, and `first` run in
 * O(log n) time. `getAll` runs in O(log n + k) time for `k` values, `delete` in O(log n + k) time
 * for `k` entries for a key, and `deleteAll` in O(log n + k log n) time for `k` removed entries
 * (an unsuccessful `deleteAll` still takes O(log n) time). `keys` and iteration run in O(n) time
 * and O(h) space for tree height `h`. `clear` and `size` are O(1). Iteration yields readonly
 * `[key, value]` pairs sorted by key and then insertion order. Mutating the map during iteration
 * invalidates the iterator.
 *
 * @typeParam K - Key type. Invariant because keys are both accepted and yielded by the map.
 * @typeParam V - Value type. Invariant because values are both accepted and yielded by the map.
 */
export class MutableMultiMap<in out K, in out V> implements Iterable<readonly [K, V]> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: [K, V]) => [K, V];
  readonly #compare: Comparator<K>;
  readonly #map: MutableOrderedMap<KeyEntry<K>, V>;
  #nextId = 0;

  /**
   * Create a sorted multimap using `compare` for key ordering.
   *
   * @param compare - Total order used for every key comparison.
   * @param entries - Optional initial entries, added in iteration order.
   * @remarks Time O(m log m), Space O(m) for `m` initial entries.
   */
  constructor(compare: Comparator<K>, entries?: Iterable<readonly [K, V]>) {
    requireRealOrder(compare);
    this.#compare = compare;
    this.#map = new MutableOrderedMap<KeyEntry<K>, V>(keyComparator(compare));

    if (entries !== undefined) {
      for (const entry of entries) {
        this.add(entry[0], entry[1]);
      }
    }
  }

  /**
   * Build a sorted multimap from entries and a comparator.
   *
   * @typeParam K - Key type.
   * @typeParam V - Value type.
   * @param entries - Entries to add in iteration order.
   * @param compare - Total order used for every key comparison.
   * @returns A new multimap containing `entries`.
   * @remarks Time O(m log m), Space O(m) for `m` entries.
   */
  static from<K, V>(
    entries: Iterable<readonly [K, V]>,
    compare: Comparator<K>
  ): MutableMultiMap<K, V> {
    return new MutableMultiMap(compare, entries);
  }

  /**
   * Number of stored entries, including repeated keys.
   *
   * @remarks Time O(1), Space O(1).
   */
  get size(): number {
    return this.#map.size;
  }

  /**
   * Add one entry, keeping insertion order among equal keys.
   *
   * @param key - Key to add.
   * @param value - Value to store.
   * @returns This multimap, for chaining.
   * @remarks Time O(log n), Space O(1).
   */
  add(this: Writes<[K, V]>, key: K, value: V): this;
  add(key: K, value: V): this {
    this.#map.set(probe(key, this.#nextId), value);
    this.#nextId += 1;

    return this;
  }

  /**
   * Test whether any entry with an equal key is stored.
   *
   * @param key - Key to look up.
   * @returns `true` when at least one equal key is present.
   * @remarks Time O(log n), Space O(1).
   */
  has(key: K): boolean {
    const entry = this.#map.lowerBound(probe(key, LOW_ID));

    return entry !== undefined && this.#compare(entry[0].key, key) === 0;
  }

  /**
   * Count entries with a key equal to `key`.
   *
   * @param key - Key to count.
   * @returns The number of entries for `key`.
   * @remarks Time O(log n), Space O(1). Finds the slice between two rank lookups.
   */
  count(key: K): number {
    return this.#map.rank(probe(key, HIGH_ID)) - this.#map.rank(probe(key, LOW_ID));
  }

  /**
   * Read every value stored for a key, in insertion order.
   *
   * @param key - Key to look up.
   * @returns A frozen array of values, or an empty frozen array when absent.
   * @remarks Time O(log n + k) for `k` values, Space O(k).
   */
  getAll(key: K): readonly V[] {
    const values: V[] = [];
    const lower = probe(key, LOW_ID);
    const upper = probe(key, HIGH_ID);

    for (const entry of this.#map.range(lower, upper)) {
      values.push(entry[1]);
    }

    return Object.freeze(values);
  }

  /**
   * Read the oldest value stored for a key.
   *
   * @param key - Key to look up.
   * @returns The first value for `key`, or `undefined` when the key is absent.
   * @remarks Time O(log n), Space O(1).
   */
  first(key: K): V | undefined {
    const entry = this.#map.lowerBound(probe(key, LOW_ID));

    if (entry === undefined || this.#compare(entry[0].key, key) !== 0) {
      return undefined;
    }

    return entry[1];
  }

  /**
   * Remove every entry whose key equals `key`.
   *
   * @param key - Key to remove.
   * @returns The number of removed entries.
   * @remarks Time O(k log n) for `k` removed entries, Space O(1). When the comparator throws, the
   * part already done stays.
   */
  deleteAll(key: K): number {
    const lower = probe(key, LOW_ID);
    let removed = 0;
    let entry = this.#map.lowerBound(lower);

    while (entry !== undefined && this.#compare(entry[0].key, key) === 0) {
      this.#map.delete(entry[0]);
      removed += 1;
      entry = this.#map.lowerBound(lower);
    }

    return removed;
  }

  /**
   * Remove the oldest entry for `key` whose value is the same by `Object.is`.
   *
   * @param key - Key to look up.
   * @param value - Value to match with `Object.is`.
   * @returns `true` when an entry was removed, `false` when none matched.
   * @remarks Time O(log n + k) for `k` entries for `key`, Space O(1).
   */
  delete(key: K, value: V): boolean {
    const lower = probe(key, LOW_ID);
    const upper = probe(key, HIGH_ID);

    for (const [keyEntry, stored] of this.#map.range(lower, upper)) {
      if (Object.is(stored, value)) {
        return this.#map.delete(keyEntry);
      }
    }

    return false;
  }

  /**
   * Iterate lazily over each distinct key once, sorted by the comparator.
   *
   * @returns A lazy ascending iterator of distinct keys.
   * @remarks Time O(n), Space O(h) for tree height `h`. Mutating during iteration gives
   * unspecified results.
   */
  *keys(): IterableIterator<K, undefined, unknown> {
    const previous: K[] = [];

    for (const [entry] of this.#map) {
      if (previous.length === 0 || this.#compare(read(previous, 0), entry.key) !== 0) {
        previous[0] = entry.key;
        yield entry.key;
      }
    }
  }

  /**
   * Remove every entry.
   *
   * @remarks Time O(1), Space O(1). Invalidates active iterators.
   */
  clear(): void {
    this.#map.clear();
  }

  /**
   * Iterate lazily over entries sorted by key and then by insertion order.
   *
   * @returns A lazy ascending iterator of readonly entries.
   * @remarks Time O(n), Space O(h) for tree height `h`. Mutating during iteration gives
   * unspecified results.
   */
  *[Symbol.iterator](): IterableIterator<readonly [K, V], undefined, unknown> {
    for (const [entry, value] of this.#map) {
      const pair: readonly [K, V] = [entry.key, value];

      yield pair;
    }
  }
}
