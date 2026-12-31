import type { Rejected, Widen, Writes } from "../types/literal";

interface LfuNode<K, V> {
  key: K;
  value: V;
  bucket: LfuBucket<K, V>;
  previous: LfuNode<K, V> | null;
  next: LfuNode<K, V> | null;
}

interface LfuBucket<K, V> {
  uses: number;
  head: LfuNode<K, V> | null;
  tail: LfuNode<K, V> | null;
  previous: LfuBucket<K, V> | null;
  next: LfuBucket<K, V> | null;
}

const appendNode = <K, V>(bucket: LfuBucket<K, V>, node: LfuNode<K, V>): void => {
  node.bucket = bucket;
  node.previous = bucket.tail;
  node.next = null;

  if (bucket.tail === null) {
    bucket.head = node;
  } else {
    bucket.tail.next = node;
  }

  bucket.tail = node;
};

/**
 * A bounded mutable map that evicts the least frequently used entry, breaking ties by evicting
 * the least recently used entry among equals.
 *
 * Every operation runs in O(1) expected time using one hash map, a doubly linked list of buckets
 * in ascending use count, and a doubly linked list of nodes in each bucket. The first bucket is
 * always the next to be evicted, so eviction never searches for the smallest count. A use moves
 * the node to the bucket with one more use and makes it the most recent node there. Key equality
 * follows `Map` SameValueZero. A stored `undefined` is distinguished from a missing key with
 * {@link LfuCache.has}.
 *
 * @typeParam K - Key type. Invariant because keys are both accepted and yielded.
 * @typeParam V - Value type. Invariant because values are both accepted and yielded.
 */
export class LfuCache<
  in out K = Rejected<"Write the key type: new LfuCache<string, number>()">,
  in out V = Rejected<"Write the value type: new LfuCache<string, number>()">,
> implements Iterable<readonly [K, V]> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: [K, V]) => [K, V];
  readonly #capacity: number;
  readonly #nodes = new Map<K, LfuNode<K, V>>();
  #first: LfuBucket<K, V> | null = null;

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
   * @param entries - Source entries, passed to `from` in the given order.
   * @returns A new cache restricted to the inferred key union.
   * @throws RangeError when `capacity` is not a positive safe integer.
   * @remarks Time O(n), Space O(capacity).
   */
  static of<const K, V>(
    capacity: number,
    ...entries: readonly (readonly [K, V])[]
  ): LfuCache<K, Widen<V>>;
  static of<K, V>(capacity: number, ...entries: readonly (readonly [K, V])[]): LfuCache<K, V> {
    return LfuCache.from<K, V>(entries, capacity);
  }

  /**
   * Build a cache by setting each entry in iteration order. Setting a key again counts as a use,
   * and when the cache is full the least used entry is evicted, with the oldest of equally used
   * entries going first. For example, with capacity 2 the entries `["a", 1]`, `["a", 2]`, `["b", 3]`
   * and `["c", 4]` leave `["c", 4]` and `["a", 2]`, because the repeated `"a"` has two uses while
   * `"b"` is the oldest of the entries with one.
   * @typeParam K - Key type.
   * @typeParam V - Value type.
   * @param entries - Source entries, set one after another in iteration order.
   * @param capacity - Positive safe integer maximum entry count.
   * @returns A new cache containing at most `capacity` entries.
   * @throws RangeError when `capacity` is not a positive safe integer.
   * @remarks Time O(n), Space O(capacity).
   */
  static from<K, V>(entries: Iterable<readonly [K, V]>, capacity: number): LfuCache<K, V> {
    const cache = new LfuCache<K, V>(capacity);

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
    return this.#nodes.size;
  }

  /**
   * Read a value and count its key as used.
   * @param key - Key to look up.
   * @returns The stored value, or `undefined` when absent.
   * @remarks Time O(1) expected, Space O(1).
   */
  get(key: K): V | undefined {
    const node = this.#nodes.get(key);

    if (node === undefined) {
      return undefined;
    }

    this.#touch(node);

    return node.value;
  }

  /**
   * Read a value without counting a use.
   * @param key - Key to look up.
   * @returns The stored value, or `undefined` when absent.
   * @remarks Time O(1) expected, Space O(1).
   */
  peek(key: K): V | undefined {
    const node = this.#nodes.get(key);

    return node === undefined ? undefined : node.value;
  }

  /**
   * Test whether a key is present without counting a use.
   * @param key - Key to look up.
   * @returns `true` when the key is stored.
   * @remarks Time O(1) expected, Space O(1).
   */
  has(key: K): boolean {
    return this.#nodes.has(key);
  }

  /**
   * Read the use count of a key without counting a use.
   * @param key - Key to inspect.
   * @returns The number of recorded uses, or `0` when absent.
   * @remarks Time O(1) expected, Space O(1).
   */
  frequency(key: K): number {
    const node = this.#nodes.get(key);

    return node === undefined ? 0 : node.bucket.uses;
  }

  /**
   * Insert or update an entry and count its key as used.
   * @param key - Key to insert or update.
   * @param value - Value to store.
   * @returns The evicted least frequent entry, or `undefined` when nothing was evicted.
   * @remarks Time O(1) expected, Space O(1) plus one tuple when an entry is evicted. Updating an
   * existing key never evicts. A new key at full capacity evicts before it is inserted.
   */
  set(this: Writes<[K, V]>, key: K, value: V): readonly [K, V] | undefined;
  set(key: K, value: V): readonly [K, V] | undefined {
    const existing = this.#nodes.get(key);

    if (existing !== undefined) {
      existing.value = value;
      this.#touch(existing);

      return undefined;
    }

    const evicted = this.#nodes.size === this.#capacity ? this.#evict() : undefined;
    const first = this.#first;
    const bucket = first?.uses === 1 ? first : this.#createBucket(1, null, first);

    const node: LfuNode<K, V> = {
      key,
      value,
      bucket,
      previous: null,
      next: null,
    };

    this.#nodes.set(key, node);
    appendNode(bucket, node);

    return evicted;
  }

  /**
   * Remove an entry without counting a use.
   * @param key - Key to remove.
   * @returns `true` when an entry was removed, `false` when the key was absent.
   * @remarks Time O(1) expected, Space O(1).
   */
  delete(key: K): boolean {
    const node = this.#nodes.get(key);

    if (node === undefined) {
      return false;
    }

    this.#nodes.delete(key);
    this.#unlinkNode(node);

    return true;
  }

  /**
   * Remove every entry and release stored references.
   * @remarks Time O(n), Space O(1).
   */
  clear(): void {
    this.#nodes.clear();
    this.#first = null;
  }

  /**
   * Read the entry that would be evicted next without counting a use.
   * @returns The least frequent entry, and the least recent among equals, or `undefined` when
   * empty.
   * @remarks Time O(1) expected, Space O(1) plus one tuple.
   */
  leastRecent(): readonly [K, V] | undefined {
    if (this.#first === null) {
      return undefined;
    }

    const node = this.#first.head;

    if (node === null) {
      return undefined;
    }

    const entry: readonly [K, V] = [node.key, node.value];

    return entry;
  }

  /**
   * Iterate live from the next entry to be evicted to the last, in ascending use count and from
   * least to most recently used within a bucket.
   * @returns An iterator over entries in eviction order.
   * @remarks Creating the iterator is O(1). Consuming it is O(k) time for k yielded entries, at
   * most the size when iteration started, and O(1) space. Each step allocates a tuple. Changing
   * the cache during iteration leaves the remaining sequence unspecified.
   */
  *[Symbol.iterator](): IterableIterator<readonly [K, V], undefined, unknown> {
    let remaining = this.#nodes.size;
    let bucket = this.#first;
    let node = bucket === null ? null : bucket.head;

    while (remaining > 0 && node !== null) {
      remaining -= 1;

      const entry: readonly [K, V] = [node.key, node.value];
      const { next } = node;

      if (next === null) {
        bucket = bucket === null ? null : bucket.next;
        node = bucket === null ? null : bucket.head;
      } else {
        node = next;
      }

      yield entry;
    }
  }

  #createBucket(
    uses: number,
    previous: LfuBucket<K, V> | null,
    next: LfuBucket<K, V> | null
  ): LfuBucket<K, V> {
    const bucket: LfuBucket<K, V> = {
      uses,
      head: null,
      tail: null,
      previous,
      next,
    };

    if (previous === null) {
      this.#first = bucket;
    } else {
      previous.next = bucket;
    }

    if (next !== null) {
      next.previous = bucket;
    }

    return bucket;
  }

  #removeBucket(bucket: LfuBucket<K, V>): void {
    const { previous } = bucket;
    const { next } = bucket;

    if (previous === null) {
      this.#first = next;
    } else {
      previous.next = next;
    }

    if (next !== null) {
      next.previous = previous;
    }

    bucket.previous = null;
    bucket.next = null;
  }

  #unlinkNode(node: LfuNode<K, V>): void {
    const { bucket } = node;
    const { previous } = node;
    const { next } = node;

    if (previous === null) {
      bucket.head = next;
    } else {
      previous.next = next;
    }

    if (next === null) {
      bucket.tail = previous;
    } else {
      next.previous = previous;
    }

    node.previous = null;
    node.next = null;

    if (bucket.head === null) {
      this.#removeBucket(bucket);
    }
  }

  #touch(node: LfuNode<K, V>): void {
    const current = node.bucket;
    const { next } = current;

    const target =
      next?.uses === current.uses + 1 ? next : this.#createBucket(current.uses + 1, current, next);

    this.#unlinkNode(node);
    appendNode(target, node);
  }

  #evict(): readonly [K, V] {
    if (this.#first === null) {
      throw new RangeError("Empty cache");
    }

    const node = this.#first.head;

    if (node === null) {
      throw new RangeError("Empty cache");
    }

    const entry: readonly [K, V] = [node.key, node.value];

    this.#nodes.delete(node.key);
    this.#unlinkNode(node);

    return entry;
  }
}
