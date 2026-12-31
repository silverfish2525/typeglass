import { read } from "../internal/array";
import type { Rejected, Widen, Writes } from "../types/literal";

/** Marks the end of a list. No slot has this number. */
const NONE = -1;

const EMPTY: unique symbol = Symbol("empty");

type Slot<T> = T | typeof EMPTY;

/** Read a used slot. The marker keeps a stored undefined apart from a released slot. */
const occupied = <T>(items: readonly Slot<T>[], index: number): T => {
  const item = read(items, index);

  if (item === EMPTY) {
    throw new RangeError("Unoccupied cache slot");
  }

  return item;
};

/**
 * A bounded mutable map that evicts the least recently used entry.
 *
 * Every operation runs in O(1) expected time using one hash map and parallel slot arrays. Slots
 * are reused and cleared, so removed keys and values can be collected. Key equality follows
 * `Map` SameValueZero. A stored `undefined` is distinguished from a missing key with
 * {@link LruCache.has}.
 *
 * @typeParam K - Key type. Invariant because keys are both accepted and yielded.
 * @typeParam V - Value type. Invariant because values are both accepted and yielded.
 */
export class LruCache<
  in out K = Rejected<"Write the key type: new LruCache<string, number>()">,
  in out V = Rejected<"Write the value type: new LruCache<string, number>()">,
> implements Iterable<readonly [K, V]> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: [K, V]) => [K, V];
  readonly #capacity: number;
  readonly #slots = new Map<K, number>();
  #keys: Slot<K>[] = [];
  #values: Slot<V>[] = [];
  #previous: number[] = [];
  #next: number[] = [];
  #head = NONE;
  #tail = NONE;
  #free = NONE;

  /**
   * Create an empty cache holding at most `capacity` entries.
   * @param capacity - Positive safe integer maximum entry count.
   * @throws RangeError when `capacity` is not a positive safe integer.
   */
  constructor(capacity: number) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) {
      throw new RangeError("Invalid capacity");
    }

    this.#capacity = capacity;
  }

  /**
   * Build a cache from entries while keeping literal keys and a wide value type.
   * @param capacity - Positive safe integer maximum entry count.
   * @param entries - Source entries from least to most recently inserted.
   * @returns A new cache restricted to the inferred key union.
   * @throws RangeError when `capacity` is not a positive safe integer.
   * @remarks Time O(n), Space O(capacity).
   */
  static of<const K, V>(
    capacity: number,
    ...entries: readonly (readonly [K, V])[]
  ): LruCache<K, Widen<V>>;
  static of<K, V>(capacity: number, ...entries: readonly (readonly [K, V])[]): LruCache<K, V> {
    return LruCache.from<K, V>(entries, capacity);
  }

  /**
   * Build a cache by setting each entry in iteration order, so the last entries survive.
   * @typeParam K - Key type.
   * @typeParam V - Value type.
   * @param entries - Source entries from least to most recently inserted.
   * @param capacity - Positive safe integer maximum entry count.
   * @returns A new cache containing the final `capacity` or fewer entries.
   * @throws RangeError when `capacity` is not a positive safe integer.
   * @remarks Time O(n), Space O(capacity).
   */
  static from<K, V>(entries: Iterable<readonly [K, V]>, capacity: number): LruCache<K, V> {
    const cache = new LruCache<K, V>(capacity);

    for (const entry of entries) {
      cache.set(entry[0], entry[1]);
    }

    return cache;
  }

  /**
   * Maximum number of entries the cache can hold.
   * @remarks Time O(1), Space O(1).
   */
  get capacity(): number {
    return this.#capacity;
  }

  /**
   * Number of entries currently stored.
   * @remarks Time O(1), Space O(1).
   */
  get size(): number {
    return this.#slots.size;
  }

  /**
   * Read a value and mark its key as most recently used.
   * @param key - Key to look up.
   * @returns The stored value, or `undefined` when absent.
   * @remarks Time O(1) expected, Space O(1).
   */
  get(key: K): V | undefined {
    const slot = this.#slots.get(key);

    if (slot === undefined) {
      return undefined;
    }

    this.#moveToFront(slot);

    return occupied(this.#values, slot);
  }

  /**
   * Read a value without changing recency.
   * @param key - Key to look up.
   * @returns The stored value, or `undefined` when absent.
   * @remarks Time O(1) expected, Space O(1).
   */
  peek(key: K): V | undefined {
    const slot = this.#slots.get(key);

    return slot === undefined ? undefined : occupied(this.#values, slot);
  }

  /**
   * Test whether a key is present without changing recency.
   * @param key - Key to look up.
   * @returns `true` when the key is stored.
   * @remarks Time O(1) expected, Space O(1).
   */
  has(key: K): boolean {
    return this.#slots.has(key);
  }

  /**
   * Insert or update an entry and mark it as most recently used.
   * @param key - Key to insert or update.
   * @param value - Value to store.
   * @returns The evicted least recent entry, or `undefined` when nothing was evicted.
   * @remarks Time O(1) expected, Space O(1) plus one tuple when an entry is evicted. Updating an
   * existing key never evicts.
   */
  set(this: Writes<[K, V]>, key: K, value: V): readonly [K, V] | undefined;
  set(key: K, value: V): readonly [K, V] | undefined {
    const existing = this.#slots.get(key);

    if (existing !== undefined) {
      this.#values[existing] = value;
      this.#moveToFront(existing);

      return undefined;
    }

    const evicted = this.#slots.size === this.#capacity ? this.#evictLeastRecent() : undefined;

    const slot = this.#allocate();

    this.#slots.set(key, slot);
    this.#keys[slot] = key;
    this.#values[slot] = value;
    this.#previous[slot] = NONE;
    this.#next[slot] = this.#head;

    if (this.#head === NONE) {
      this.#tail = slot;
    } else {
      this.#previous[this.#head] = slot;
    }

    this.#head = slot;

    return evicted;
  }

  /**
   * Remove an entry.
   * @param key - Key to remove.
   * @returns `true` when an entry was removed, `false` when the key was absent.
   * @remarks Time O(1) expected, Space O(1).
   */
  delete(key: K): boolean {
    const slot = this.#slots.get(key);

    if (slot === undefined) {
      return false;
    }

    this.#slots.delete(key);
    this.#remove(slot);

    return true;
  }

  /**
   * Remove every entry and release stored references.
   * @remarks Time O(n), Space O(1).
   */
  clear(): void {
    this.#slots.clear();
    this.#keys = [];
    this.#values = [];
    this.#previous = [];
    this.#next = [];
    this.#head = NONE;
    this.#tail = NONE;
    this.#free = NONE;
  }

  /**
   * Read the least recently used entry without changing recency.
   * @returns The least recent entry, or `undefined` when empty.
   * @remarks Time O(1) expected, Space O(1) plus one tuple.
   */
  leastRecent(): readonly [K, V] | undefined {
    const slot = this.#tail;

    if (slot === NONE) {
      return undefined;
    }

    const entry: readonly [K, V] = [occupied(this.#keys, slot), occupied(this.#values, slot)];

    return entry;
  }

  /**
   * Iterate live from most to least recently used.
   * @returns An iterator over entries in recency order.
   * @remarks Creating the iterator is O(1). Consuming it is O(k) time for k yielded entries, at
   * most the size when iteration started, and O(1) space. Each step allocates a tuple. Changing
   * the cache during iteration leaves the remaining sequence unspecified.
   */
  *[Symbol.iterator](): IterableIterator<readonly [K, V], undefined, unknown> {
    let remaining = this.#slots.size;
    let slot = this.#head;

    while (remaining > 0 && slot !== NONE) {
      remaining -= 1;

      const entry: readonly [K, V] = [occupied(this.#keys, slot), occupied(this.#values, slot)];
      slot = read(this.#next, slot);

      yield entry;
    }
  }

  #allocate(): number {
    const reusable = this.#free;

    if (reusable === NONE) {
      return this.#previous.length;
    }

    this.#free = read(this.#previous, reusable);

    return reusable;
  }

  #moveToFront(slot: number): void {
    if (slot === this.#head) {
      return;
    }

    const previous = read(this.#previous, slot);
    const next = read(this.#next, slot);

    this.#next[previous] = next;

    if (next === NONE) {
      this.#tail = previous;
    } else {
      this.#previous[next] = previous;
    }

    this.#previous[slot] = NONE;
    this.#next[slot] = this.#head;
    this.#previous[this.#head] = slot;
    this.#head = slot;
  }

  #remove(slot: number): void {
    const previous = read(this.#previous, slot);
    const next = read(this.#next, slot);

    if (previous === NONE) {
      this.#head = next;
    } else {
      this.#next[previous] = next;
    }

    if (next === NONE) {
      this.#tail = previous;
    } else {
      this.#previous[next] = previous;
    }

    this.#keys[slot] = EMPTY;
    this.#values[slot] = EMPTY;
    this.#previous[slot] = this.#free;
    this.#free = slot;
  }

  #evictLeastRecent(): readonly [K, V] {
    const slot = this.#tail;
    const key = occupied(this.#keys, slot);
    const value = occupied(this.#values, slot);
    const entry: readonly [K, V] = [key, value];

    this.#slots.delete(key);
    this.#remove(slot);

    return entry;
  }
}
