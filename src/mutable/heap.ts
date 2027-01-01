import type { Comparator } from "../comparator";
import { read } from "../internal/array";
import { requireRealOrder } from "../internal/natural-order";
import type { Writes } from "../types/literal";

/**
 * A binary min-heap ordered by a comparator.
 *
 * The comparator receives two items and returns a negative number when the left item should
 * come out first, zero when they are equivalent, and a positive number otherwise. The smallest
 * item under that order sits at the root, making `peek` O(1) and `push`/`pop` O(log n). A given
 * function must not change the collection while it runs.
 */
export class MutableHeap<in out T> implements Iterable<T> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: T) => T;
  readonly #items: T[] = [];
  readonly #comparator: Comparator<T>;

  /**
   * Create an empty heap.
   * @param comparator - Total order that keeps the smallest item at the root.
   * @remarks Time O(1), Space O(1).
   */
  constructor(comparator: Comparator<T>) {
    requireRealOrder(comparator);
    this.#comparator = comparator;
  }

  /**
   * Number of items currently stored.
   * @remarks Time O(1), Space O(1).
   */
  get size(): number {
    return this.#items.length;
  }

  /**
   * Add an item to the heap.
   * @param value - Item to add.
   * @remarks Time O(log n), Space O(1).
   */
  push(this: Writes<T>, value: T): void;
  push(value: T): void {
    const items = this.#items;
    const compare = this.#comparator;
    let index = items.length;

    while (index > 0) {
      const parentIndex = (index - 1) >>> 1;
      const parent = read(items, parentIndex);

      if (compare(value, parent) >= 0) {
        break;
      }

      index = parentIndex;
    }

    items.push(value);

    let current = items.length - 1;

    while (current > index) {
      const parentIndex = (current - 1) >>> 1;
      items[current] = read(items, parentIndex);
      current = parentIndex;
    }

    items[index] = value;
  }

  /**
   * Remove and return the smallest item.
   * @returns The smallest item, or `undefined` when the heap is empty.
   * @remarks Time O(log n), Space O(1). The hole walks to a leaf and then sifts up (bottom-up
   * heapsort): about log2(n) + O(1) comparisons on average instead of 2 log2(n).
   */
  pop(): T | undefined {
    const count = this.#items.length;

    if (count === 0) {
      return undefined;
    }

    const top = read(this.#items, 0);

    if (count === 1) {
      this.#items.pop();

      return top;
    }

    const items = this.#items;
    const compare = this.#comparator;
    const last = read(items, count - 1);
    const size = count - 1;
    let leaf = 0;

    for (;;) {
      const leftIndex = leaf * 2 + 1;

      if (leftIndex >= size) {
        break;
      }

      const rightIndex = leftIndex + 1;

      if (rightIndex < size) {
        const left = read(items, leftIndex);
        const right = read(items, rightIndex);

        leaf = compare(right, left) < 0 ? rightIndex : leftIndex;
      } else {
        leaf = leftIndex;
      }
    }

    let destination = leaf;

    while (destination > 0) {
      if (compare(last, read(items, destination)) >= 0) {
        break;
      }

      destination = (destination - 1) >>> 1;
    }

    items.pop();

    let carry = read(items, destination);
    items[destination] = last;
    let current = destination;

    while (current > 0) {
      const parentIndex = (current - 1) >>> 1;
      const parentValue = read(items, parentIndex);
      items[parentIndex] = carry;
      carry = parentValue;
      current = parentIndex;
    }

    return top;
  }

  /**
   * Return the smallest item without removing it.
   * @returns The smallest item, or `undefined` when the heap is empty.
   * @remarks Time O(1), Space O(1).
   */
  peek(): T | undefined {
    return this.#items[0];
  }

  /**
   * Remove every item and release stored references.
   * @remarks Time O(n), Space O(1).
   */
  clear(): void {
    this.#items.length = 0;
  }

  /**
   * Iterate over the internal heap array in level order.
   * @returns An iterator over stored items; the order is not sorted and the root comes first.
   * @remarks Creating the iterator is O(1); consuming it is O(n) time and O(1) space. The
   * iterator reads live state, so mutating the heap during iteration leaves the remaining
   * sequence unspecified.
   */
  *[Symbol.iterator](): IterableIterator<T, undefined, unknown> {
    yield* this.#items;
  }

  /** Restrict future writes to the inferred literal item union. Use from for an open item type. */
  static of<const Items extends readonly [unknown, ...unknown[]]>(
    compare: Comparator<Items[number]>,
    ...items: Items
  ): MutableHeap<Items[number]> {
    return MutableHeap.from<Items[number]>(items, compare);
  }

  /**
   * Build a heap from items with a bottom-up O(n) heapify.
   * @param items - Source items.
   * @param comparator - Total order that keeps the smallest item at the root.
   * @returns A new heap containing the items.
   * @remarks Time O(n), Space O(n).
   */
  static from<T>(items: Iterable<T>, comparator: Comparator<T>): MutableHeap<T> {
    const heap = new MutableHeap<T>(comparator);

    for (const item of items) {
      heap.#items.push(item);
    }

    for (let index = Math.floor(heap.#items.length / 2) - 1; index >= 0; index -= 1) {
      heap.#siftDown(index);
    }

    return heap;
  }

  #siftDown(fromIndex: number): void {
    const size = this.#items.length;
    const node = read(this.#items, fromIndex);
    const firstLeaf = Math.floor(size / 2);
    let index = fromIndex;

    while (index < firstLeaf) {
      let childIndex = index * 2 + 1;
      let child = read(this.#items, childIndex);
      const rightIndex = childIndex + 1;

      if (rightIndex < size) {
        const right = read(this.#items, rightIndex);

        if (this.#comparator(right, child) < 0) {
          childIndex = rightIndex;
          child = right;
        }
      }

      if (this.#comparator(child, node) >= 0) {
        break;
      }

      this.#items[index] = child;
      index = childIndex;
    }

    this.#items[index] = node;
  }
}
