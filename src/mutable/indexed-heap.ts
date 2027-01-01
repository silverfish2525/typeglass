import type { Comparator } from "../comparator";
import { read } from "../internal/array";
import { requireRealOrder } from "../internal/natural-order";
import type { Widen, Writes } from "../types/literal";

const EMPTY: unique symbol = Symbol("empty");

type Slot<T> = T | typeof EMPTY;

/** Read a live slot. The marker separates a stored undefined from a released slot. */
const occupied = <T>(items: readonly Slot<T>[], slot: number): T => {
  const item = read(items, slot);

  if (item === EMPTY) {
    throw new RangeError("Empty slot");
  }

  return item;
};

/**
 * A mutable indexed min-priority queue ordered by a comparator on priorities.
 *
 * Keys are unique under SameValueZero equality, like Map. Each key owns one priority in a reusable
 * slot, so updating or removing a key costs O(log n) without stale entries. Sifting moves only
 * slot numbers, not keys or priorities. Every operation calls the comparator before any mutation,
 * so a throw leaves an existing heap unchanged. Iteration order is unspecified. A given function
 * must not change the collection while it runs.
 */
export class IndexedHeap<in out K, in out P> implements Iterable<readonly [K, P]> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: [K, P]) => [K, P];
  readonly #slots = new Map<K, number>();
  #keys: Slot<K>[] = [];
  #priorities: Slot<P>[] = [];
  #heap: number[] = [];
  #positions: number[] = [];
  #free: number[] = [];
  readonly #compare: Comparator<P>;

  /**
   * Create an empty heap.
   * @param compare - Total order that keeps the smallest priority at the root.
   * @remarks Time O(1), Space O(1).
   */
  constructor(compare: Comparator<P>) {
    requireRealOrder(compare);
    this.#compare = compare;
  }

  /**
   * Number of entries currently stored.
   * @remarks Time O(1), Space O(1).
   */
  get size(): number {
    return this.#slots.size;
  }

  /**
   * Test whether a key is present using SameValueZero equality.
   * @param key - Key to look up.
   * @returns `true` when the key is present.
   * @remarks Time O(1) expected, Space O(1).
   */
  has(key: K): boolean {
    return this.#slots.has(key);
  }

  /**
   * Read the priority for a key.
   * @param key - Key to look up.
   * @returns The stored priority, or `undefined` when absent or stored as `undefined`.
   * @remarks Time O(1) expected, Space O(1). Use {@link has} to distinguish absence from a
   * stored `undefined`.
   */
  get(key: K): P | undefined {
    const slot = this.#slots.get(key);

    return slot === undefined ? undefined : occupied(this.#priorities, slot);
  }

  /**
   * Insert or update a key and keep the heap property.
   * @param key - Key to insert or update.
   * @param priority - New priority for the key.
   * @returns This heap.
   * @remarks Time O(log n) worst, Space O(1) amortized. The comparator runs before any change;
   * a throw leaves the heap unchanged.
   */
  set(this: Writes<[K, P]>, key: K, priority: P): this;
  set(key: K, priority: P): this {
    const slot = this.#slots.get(key);

    if (slot === undefined) {
      this.#insert(key, priority);

      return this;
    }

    const index = read(this.#positions, slot);
    const order = this.#compare(priority, occupied(this.#priorities, slot));

    if (order < 0) {
      this.#siftUp(index, slot, priority);
    } else if (order > 0) {
      this.#siftDown(index, slot, priority, this.#heap.length);
    } else {
      this.#priorities[slot] = priority;
    }

    return this;
  }

  /**
   * Insert a missing key or lower an existing priority only when it sorts strictly first.
   * @param key - Key to insert or relax.
   * @param priority - Candidate priority.
   * @returns `true` when the key was inserted or its priority changed.
   * @remarks Time O(log n) worst, Space O(1) amortized. A throw from the comparator leaves the
   * heap unchanged.
   */
  improve(this: Writes<[K, P]>, key: K, priority: P): boolean;
  improve(key: K, priority: P): boolean {
    const slot = this.#slots.get(key);

    if (slot === undefined) {
      this.#insert(key, priority);

      return true;
    }

    if (this.#compare(priority, occupied(this.#priorities, slot)) >= 0) {
      return false;
    }

    this.#siftUp(read(this.#positions, slot), slot, priority);

    return true;
  }

  /**
   * Return the key and priority at the root without removing them.
   * @returns The smallest pair, or `undefined` when the heap is empty.
   * @remarks Time O(1), Space O(1).
   */
  peek(): readonly [K, P] | undefined {
    if (this.#heap.length === 0) {
      return undefined;
    }

    const slot = read(this.#heap, 0);

    return [occupied(this.#keys, slot), occupied(this.#priorities, slot)];
  }

  /**
   * Remove and return the smallest entry.
   * @returns The smallest key and priority, or `undefined` when the heap is empty.
   * @remarks Time O(log n) worst, Space O(1). The hole walks to a leaf and then sifts up, using
   * about log2(n) + O(1) comparisons on average. A throw leaves the heap unchanged.
   */
  pop(): readonly [K, P] | undefined {
    const count = this.#heap.length;

    if (count === 0) {
      return undefined;
    }

    const topSlot = read(this.#heap, 0);
    const topKey = occupied(this.#keys, topSlot);
    const topPriority = occupied(this.#priorities, topSlot);
    const size = count - 1;
    const lastSlot = read(this.#heap, size);
    const lastPriority = occupied(this.#priorities, lastSlot);

    this.#siftDown(0, lastSlot, lastPriority, size);
    this.#heap.pop();
    this.#keys[topSlot] = EMPTY;
    this.#priorities[topSlot] = EMPTY;
    this.#free.push(topSlot);
    this.#slots.delete(topKey);

    return [topKey, topPriority];
  }

  /**
   * Remove a key.
   * @param key - Key to remove.
   * @returns `true` when the key was present and removed.
   * @remarks Time O(log n) worst, Space O(1). A throw from the comparator leaves the heap
   * unchanged.
   */
  delete(key: K): boolean {
    const slot = this.#slots.get(key);

    if (slot === undefined) {
      return false;
    }

    const index = read(this.#positions, slot);
    const lastIndex = this.#heap.length - 1;

    if (index === lastIndex) {
      this.#heap.pop();
      this.#keys[slot] = EMPTY;
      this.#priorities[slot] = EMPTY;
      this.#free.push(slot);
      this.#slots.delete(key);

      return true;
    }

    const lastSlot = read(this.#heap, lastIndex);
    const lastPriority = occupied(this.#priorities, lastSlot);

    if (
      index > 0 &&
      this.#compare(
        lastPriority,
        occupied(this.#priorities, read(this.#heap, Math.floor((index - 1) / 2)))
      ) < 0
    ) {
      this.#siftUp(index, lastSlot, lastPriority);
    } else {
      this.#siftDown(index, lastSlot, lastPriority, lastIndex);
    }

    this.#heap.pop();
    this.#keys[slot] = EMPTY;
    this.#priorities[slot] = EMPTY;
    this.#free.push(slot);
    this.#slots.delete(key);

    return true;
  }

  /**
   * Remove every entry and release stored references.
   * @remarks Time O(n), Space O(1).
   */
  clear(): void {
    this.#slots.clear();
    this.#keys = [];
    this.#priorities = [];
    this.#heap = [];
    this.#positions = [];
    this.#free = [];
  }

  /**
   * Iterate over all entries in unspecified order.
   * @returns An iterator over the stored key and priority pairs.
   * @remarks Creating the iterator is O(1); consuming it is O(n) time and O(1) space. The
   * iterator reads live state, so mutating the heap during iteration leaves the remaining
   * sequence unspecified.
   */
  *[Symbol.iterator](): IterableIterator<readonly [K, P], undefined, unknown> {
    for (const slot of this.#slots.values()) {
      yield [occupied(this.#keys, slot), occupied(this.#priorities, slot)];
    }
  }

  /**
   * Build a heap from entries while keeping literal keys and a wide priority type.
   * @param compare - Total order that keeps the smallest priority at the root.
   * @param entries - Source entries. A repeated key keeps its last priority.
   * @returns A new heap restricted to the inferred key union.
   * @remarks Time O(n), Space O(n). A throw from the comparator aborts construction.
   */
  static of<const K, P>(
    compare: Comparator<Widen<P>>,
    ...entries: readonly (readonly [K, P])[]
  ): IndexedHeap<K, Widen<P>>;
  static of<K, P>(
    compare: Comparator<P>,
    ...entries: readonly (readonly [K, P])[]
  ): IndexedHeap<K, P> {
    return IndexedHeap.from<K, P>(entries, compare);
  }

  /**
   * Build a heap from key and priority pairs with bottom-up heapify.
   * @param entries - Source entries. A repeated key keeps its last priority.
   * @param compare - Total order that keeps the smallest priority at the root.
   * @returns A new heap containing the entries.
   * @remarks Time O(n), Space O(n). A throw from the comparator aborts construction.
   */
  static from<K, P>(entries: Iterable<readonly [K, P]>, compare: Comparator<P>): IndexedHeap<K, P> {
    const heap = new IndexedHeap<K, P>(compare);

    for (const [key, priority] of new Map(entries)) {
      const slot = heap.#keys.length;

      heap.#slots.set(key, slot);
      heap.#keys.push(key);
      heap.#priorities.push(priority);
      heap.#positions.push(slot);
      heap.#heap.push(slot);
    }

    for (let index = Math.floor(heap.#heap.length / 2) - 1; index >= 0; index -= 1) {
      const slot = read(heap.#heap, index);
      heap.#siftDown(index, slot, occupied(heap.#priorities, slot), heap.#heap.length);
    }

    return heap;
  }

  #insert(key: K, priority: P): void {
    const slot = this.#free.at(-1) ?? this.#keys.length;

    this.#siftUp(this.#heap.length, slot, priority);
    this.#free.pop();
    this.#keys[slot] = key;
    this.#slots.set(key, slot);
  }

  #siftUp(from: number, slot: number, priority: P): void {
    const heap = this.#heap;
    const priorities = this.#priorities;
    let destination = from;

    while (destination > 0) {
      const parent = Math.floor((destination - 1) / 2);

      if (this.#compare(priority, occupied(priorities, read(heap, parent))) >= 0) {
        break;
      }

      destination = parent;
    }

    const positions = this.#positions;
    let current = from;

    while (current !== destination) {
      const parent = Math.floor((current - 1) / 2);
      const parentSlot = read(heap, parent);
      heap[current] = parentSlot;
      positions[parentSlot] = current;
      current = parent;
    }

    heap[destination] = slot;
    positions[slot] = destination;
    priorities[slot] = priority;
  }

  #siftDown(from: number, slot: number, priority: P, size: number): void {
    const heap = this.#heap;
    const priorities = this.#priorities;
    let destination = from;
    let child = destination * 2 + 1;

    while (child < size) {
      const right = child + 1;

      if (
        right < size &&
        this.#compare(
          occupied(priorities, read(heap, right)),
          occupied(priorities, read(heap, child))
        ) < 0
      ) {
        child = right;
      }

      destination = child;
      child = destination * 2 + 1;
    }

    while (
      destination > from &&
      this.#compare(priority, occupied(priorities, read(heap, destination))) < 0
    ) {
      destination = Math.floor((destination - 1) / 2);
    }

    this.#moveDown(from, destination, slot);
    priorities[slot] = priority;
  }

  #moveDown(start: number, to: number, slot: number): void {
    const heap = this.#heap;
    const positions = this.#positions;
    let current = to;
    let carry = read(heap, current);

    while (current !== start) {
      const parent = Math.floor((current - 1) / 2);
      const parentSlot = read(heap, parent);
      heap[parent] = carry;
      positions[carry] = parent;
      current = parent;
      carry = parentSlot;
    }

    heap[to] = slot;
    positions[slot] = to;
  }
}
