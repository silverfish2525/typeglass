import { FieldTable } from "../internal/field-table";
import type { Rejected } from "../types/literal";

const dictionaryToken: unique symbol = Symbol("Dictionary");

/**
 * An immutable persistent map with keys compared like JavaScript `Map` keys.
 *
 * Keys use SameValueZero, so `NaN` matches `NaN`, `-0` matches `0`, and object keys match by
 * identity. A stored `undefined` is distinguished from a missing key with {@link Dictionary.has}.
 * Iteration order is first insertion; a key that was deleted and added again may keep its old
 * position or move to the end when a compaction rebuilds the table. Entries are stored in a
 * persistent 32-way radix tree, so updates copy one tree path
 * and the shared key index only when a branch adds a key. `get` and `has` take O(1) expected
 * time, `from` takes O(n) time and space for `n` entries, and iteration takes time in the number
 * of live entries. A chain of `set` or `delete` operations is amortized O(1) expected time; one
 * that compacts takes O(n) time and space for `n` live entries. The map never changes after
 * creation, so iteration never observes mutation.
 *
 * @typeParam K - Key type. Covariant because the map is immutable and reads widen safely.
 * @typeParam V - Value type. Covariant because the map is immutable and reads widen safely.
 */
export class Dictionary<
  out K = Rejected<"Write the key type: Dictionary.empty<string, number>()">,
  out V = Rejected<"Write the value type: Dictionary.empty<string, number>()">,
> implements Iterable<readonly [K, V]> {
  /**
   * Phantom key and value evidence, never set at runtime. Without it, TypeScript accepts an
   * instance under a stronger claim.
   */
  declare readonly "~evidence"?: readonly [K, V];
  readonly #table: FieldTable<K, V>;

  constructor(key: typeof dictionaryToken, table: FieldTable<K, V>) {
    if (key !== dictionaryToken) {
      throw new TypeError(
        "Dictionary instances must be created with Dictionary.empty or Dictionary.from"
      );
    }

    this.#table = table;
  }

  /**
   * Build the empty dictionary.
   *
   * @typeParam K - Key type.
   * @typeParam V - Value type.
   * @returns An empty dictionary with no entries.
   * @remarks Time O(1), Space O(1).
   */
  static empty<
    K = Rejected<"Write the key type: Dictionary.empty<string, number>()">,
    V = Rejected<"Write the value type: Dictionary.empty<string, number>()">,
  >(): Dictionary<K, V> {
    return new Dictionary<K, V>(dictionaryToken, FieldTable.from<K, V>([]));
  }

  /**
   * Build a dictionary from entries in iteration order. A repeated key keeps its first position
   * and the last value.
   *
   * @typeParam K - Key type.
   * @typeParam V - Value type.
   * @param entries - Source key-value pairs.
   * @returns A dictionary containing the final value for each key.
   * @remarks Time O(n), Space O(n).
   */
  static from<
    K = Rejected<"Write the key type: Dictionary.empty<string, number>()">,
    V = Rejected<"Write the value type: Dictionary.empty<string, number>()">,
  >(entries: Iterable<readonly [K, V]>): Dictionary<K, V> {
    return new Dictionary<K, V>(dictionaryToken, FieldTable.from<K, V>(entries));
  }

  /**
   * Number of live entries, including entries storing `undefined`.
   *
   * @remarks Time O(1), Space O(1).
   */
  get size(): number {
    return this.#table.size;
  }

  /**
   * Read the value stored for `key`.
   *
   * @param key - Key to look up.
   * @returns The stored value, or `undefined` when absent. Use {@link Dictionary.has} to
   * distinguish a stored `undefined`.
   * @remarks Time O(1) expected, Space O(1).
   */
  get(key: K): V | undefined {
    return this.#table.get(key);
  }

  /**
   * Test whether `key` holds an entry, including one whose value is `undefined`.
   *
   * @param key - Key to test.
   * @returns `true` when the key exists in this version.
   * @remarks Time O(1) expected, Space O(1).
   */
  has(key: K): boolean {
    return this.#table.has(key);
  }

  /**
   * Return a dictionary with `key` set to `value`.
   *
   * Returns this same instance when the key already exists and its stored value is the same by
   * `Object.is`. Otherwise copies one radix path and shares unchanged entries.
   *
   * @param key - Key to set.
   * @param value - Value to store.
   * @returns A new dictionary, or this dictionary when the stored value is unchanged.
   * @remarks Time O(1) expected, Space O(1) path copy plus the slot map when adding a new key
   * from an older branch.
   */
  set(key: K, value: V): Dictionary<K, V> {
    const next = this.#table.set(key, value);

    return next === this.#table ? this : new Dictionary<K, V>(dictionaryToken, next);
  }

  /**
   * Remove a key. An absent or already deleted key returns this same instance. Deleting all keys
   * leaves at most the compaction slack of slots, not the historical slot count.
   *
   * @param key - Key to remove.
   * @returns A new dictionary without `key`, or this dictionary when absent.
   * @remarks Time amortized O(1) expected for a chain of deletes. A single delete that compacts
   * takes O(n) time and O(n) space for `n` live entries; other deletes take O(1) expected time
   * and O(1) path-copy space.
   */
  delete(key: K): Dictionary<K, V> {
    const next = this.#table.delete(key);

    return next === this.#table ? this : new Dictionary<K, V>(dictionaryToken, next);
  }

  /**
   * Derive the value for `key` and store the result.
   *
   * @param key - Key to update.
   * @param change - Callback receiving the current value, or `undefined` when absent.
   * @returns A new dictionary with the returned value stored, or this dictionary when unchanged.
   * @remarks Time O(1) expected, Space O(1) path copy.
   */
  update(key: K, change: (value: V | undefined) => V): Dictionary<K, V> {
    return this.set(key, change(this.#table.get(key)));
  }

  /**
   * Merge entries in iteration order, so a later duplicate wins. Existing keys keep their
   * positions and new keys are appended.
   *
   * @param entries - Entries to set.
   * @returns A dictionary containing both the entries from this dictionary and `entries`.
   * @remarks Time O(m) expected for `m` entries, Space O(m) path copies.
   */
  merge(entries: Iterable<readonly [K, V]>): Dictionary<K, V> {
    return Dictionary.#mergeEntries(this, entries);
  }

  /**
   * Iterate keys in first-insertion order.
   *
   * @returns A lazy iterator over keys.
   * @remarks The iterator is O(1) to create and O(live) to consume in the number of live
   * entries; it never mutates this version.
   */
  *keys(): IterableIterator<K, undefined, unknown> {
    for (const [key] of this.#table.entries()) {
      yield key;
    }
  }

  /**
   * Iterate values in first-insertion key order.
   *
   * @returns A lazy iterator over values.
   * @remarks The iterator is O(1) to create and O(live) to consume in the number of live
   * entries; it never mutates this version.
   */
  *values(): IterableIterator<V, undefined, unknown> {
    for (const [, value] of this.#table.entries()) {
      yield value;
    }
  }

  /**
   * Iterate entries in first-insertion order.
   *
   * @returns A lazy iterator over readonly key-value pairs.
   * @remarks The iterator is O(1) to create and O(live) to consume in the number of live
   * entries; it never mutates this version.
   */
  *entries(): IterableIterator<readonly [K, V], undefined, unknown> {
    for (const entry of this.#table.entries()) {
      yield entry;
    }
  }

  /**
   * Iterate entries in first-insertion order, matching {@link Dictionary.entries}.
   *
   * @returns A lazy iterator over readonly key-value pairs.
   * @remarks The iterator is O(1) to create and O(live) to consume in the number of live
   * entries; it never mutates this version.
   */
  [Symbol.iterator](): IterableIterator<readonly [K, V], undefined, unknown> {
    return this.entries();
  }

  /**
   * Copy the entries into a mutable native `Map`.
   *
   * @returns A new `Map` with the same entries and iteration order.
   * @remarks Time O(n), Space O(n). Later changes to the returned map do not affect this
   * dictionary.
   */
  toMap(): Map<K, V> {
    return new Map(this.#table.entries());
  }

  static #mergeEntries<Key, Value>(
    base: Dictionary<Key, Value>,
    entries: Iterable<readonly [Key, Value]>
  ): Dictionary<Key, Value> {
    let result = base;

    for (const entry of entries) {
      result = result.set(entry[0], entry[1]);
    }

    return result;
  }
}
