import type { Rejected, Writes } from "../types/literal";

/**
 * A last-in, first-out stack backed by a dense array.
 *
 * End operations are amortized O(1) and removed slots release their references.
 */
export class MutableStack<
  in out T = Rejected<"Write the item type: new MutableStack<number>()">,
> implements Iterable<T> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: T) => T;
  readonly #items: T[] = [];

  /**
   * Number of items currently stored.
   * @remarks Time O(1), Space O(1).
   */
  get size(): number {
    return this.#items.length;
  }

  /**
   * Add an item to the top of the stack.
   * @param value - Item to add.
   * @remarks Time O(1) amortized, Space O(1).
   */
  push(this: Writes<T>, value: T): void;
  push(value: T): void {
    this.#items.push(value);
  }

  /**
   * Remove and return the top item.
   * @returns The removed item, or `undefined` when the stack is empty.
   * @remarks Time O(1), Space O(1).
   */
  pop(): T | undefined {
    return this.#items.pop();
  }

  /**
   * Return the top item without removing it.
   * @returns The top item, or `undefined` when the stack is empty.
   * @remarks Time O(1), Space O(1).
   */
  peek(): T | undefined {
    return this.#items.at(-1);
  }

  /**
   * Remove every item and release stored references.
   * @remarks Time O(n), Space O(1).
   */
  clear(): void {
    this.#items.length = 0;
  }

  /**
   * Iterate from the bottom of the stack to the top (push order).
   * @returns An iterator over the stored items in insertion order.
   * @remarks Creating the iterator is O(1); consuming it is O(n) time and O(1) space. The
   * iterator reads live state, so mutating the stack during iteration leaves the remaining
   * sequence unspecified.
   */
  *[Symbol.iterator](): IterableIterator<T, undefined, unknown> {
    yield* this.#items;
  }

  /** Restrict future writes to the inferred literal union. Use from for an open element type. */
  static of<const Items extends readonly [unknown, ...unknown[]]>(
    ...items: Items
  ): MutableStack<Items[number]> {
    return MutableStack.from<Items[number]>(items);
  }

  /**
   * Build a stack by pushing each item in iteration order.
   * @param items - Source items, pushed from first to last.
   * @returns A new stack whose top is the last source item.
   * @remarks Time O(n) amortized, Space O(n).
   */
  static from<T>(items: Iterable<T>): MutableStack<T> {
    const stack = new MutableStack<T>();

    for (const item of items) {
      stack.push(item);
    }

    return stack;
  }
}
