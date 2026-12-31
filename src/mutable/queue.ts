import type { Rejected, Writes } from "../types/literal";
import { MutableDeque } from "./deque";

/**
 * A first-in, first-out queue built on {@link MutableDeque}.
 *
 * Enqueue, dequeue and peek are amortized O(1), and removed slots release their references.
 */
export class MutableQueue<
  in out T = Rejected<"Write the item type: new MutableQueue<number>()">,
> implements Iterable<T> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: T) => T;
  readonly #items: MutableDeque<T> = new MutableDeque<T>();

  /**
   * Number of items currently stored.
   * @remarks Time O(1), Space O(1).
   */
  get size(): number {
    return this.#items.size;
  }

  /**
   * Add an item to the back of the queue.
   * @param value - Item to add.
   * @remarks Time O(1) amortized, O(n) temporary space on resize.
   */
  enqueue(this: Writes<T>, value: T): void;
  enqueue(value: T): void {
    this.#items.pushBack(value);
  }

  /**
   * Remove and return the front item.
   * @returns The removed item, or `undefined` when the queue is empty.
   * @remarks Time O(1) amortized, O(n) temporary space on resize.
   */
  dequeue(): T | undefined {
    return this.#items.popFront();
  }

  /**
   * Return the front item without removing it.
   * @returns The front item, or `undefined` when the queue is empty.
   * @remarks Time O(1), Space O(1).
   */
  peek(): T | undefined {
    return this.#items.at(0);
  }

  /**
   * Remove every item and release stored references.
   * @remarks Time O(1), Space O(1).
   */
  clear(): void {
    this.#items.clear();
  }

  /**
   * Iterate from the front of the queue to the back (FIFO order).
   * @returns An iterator over the stored items in dequeue order.
   * @remarks Creating the iterator is O(1); consuming it is O(n) time and O(1) space. The
   * iterator reads live state, so mutating the queue during iteration leaves the remaining
   * sequence unspecified.
   */
  [Symbol.iterator](): IterableIterator<T, undefined, unknown> {
    return this.#items[Symbol.iterator]();
  }

  /** Restrict future writes to the inferred literal union. Use from for an open element type. */
  static of<const Items extends readonly [unknown, ...unknown[]]>(
    ...items: Items
  ): MutableQueue<Items[number]> {
    return MutableQueue.from<Items[number]>(items);
  }

  /**
   * Build a queue by enqueuing each item in iteration order.
   * @param items - Source items, enqueued from first to last.
   * @returns A new queue whose front is the first source item.
   * @remarks Time O(n) amortized, Space O(n).
   */
  static from<T>(items: Iterable<T>): MutableQueue<T> {
    const queue = new MutableQueue<T>();

    for (const item of items) {
      queue.enqueue(item);
    }

    return queue;
  }
}
