import { read } from "../internal/array";
import type { Rejected, Writes } from "../types/literal";

const EMPTY = Symbol("empty");

type Slot<T> = T | typeof EMPTY;

/** Capacities stay powers of two, so a bit mask wraps an index. */
const MINIMUM_CAPACITY = 8;

/**
 * Create a buffer. The one marker makes engines treat the array as one of any values from the
 * start. An array of only small numbers would change its internal kind later, which is slow.
 */
const createSlots = <T>(capacity: number): Slot<T>[] => {
  const slots: Slot<T>[] = [EMPTY];
  slots.length = capacity;

  return slots;
};

/**
 * A double-ended queue backed by a power-of-two circular buffer. Indexes wrap with a bit mask
 * over the power-of-two capacity.
 *
 * Operations at either end are amortized O(1), and indexed access is O(1).
 * Negative indices count from the back of the deque.
 */
export class MutableDeque<
  in out T = Rejected<"Write the item type: new MutableDeque<number>()">,
> implements Iterable<T> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: T) => T;
  #buffer: Slot<T>[] = createSlots<T>(MINIMUM_CAPACITY);
  #head = 0;
  #count = 0;

  /**
   * Number of items currently stored.
   * @remarks Time O(1), Space O(1).
   */
  get size(): number {
    return this.#count;
  }

  /**
   * Add an item to the front of the deque.
   * @param value - Item to add.
   * @remarks Time O(1) amortized, O(n) temporary space on resize.
   */
  pushFront(this: Writes<T>, value: T): void;
  pushFront(value: T): void {
    if (this.#count === this.#buffer.length) {
      this.#grow();
    }

    const capacity = this.#buffer.length;
    this.#head = (this.#head - 1) & (capacity - 1);
    this.#buffer[this.#head] = value;
    this.#count += 1;
  }

  /**
   * Add an item to the back of the deque.
   * @param value - Item to add.
   * @remarks Time O(1) amortized, O(n) temporary space on resize.
   */
  pushBack(this: Writes<T>, value: T): void;
  pushBack(value: T): void {
    if (this.#count === this.#buffer.length) {
      this.#grow();
    }

    const capacity = this.#buffer.length;
    this.#buffer[(this.#head + this.#count) & (capacity - 1)] = value;
    this.#count += 1;
  }

  /**
   * Remove and return the front item.
   * @returns The removed item, or `undefined` when the deque is empty.
   * @remarks Time O(1) amortized, O(n) temporary space on resize.
   */
  popFront(): T | undefined {
    if (this.#count === 0) {
      return undefined;
    }

    const capacity = this.#buffer.length;
    const value = this.#slotAt(this.#head);
    this.#buffer[this.#head] = EMPTY;
    this.#head = (this.#head + 1) & (capacity - 1);
    this.#count -= 1;
    this.#shrinkIfSparse();

    return value;
  }

  /**
   * Remove and return the back item.
   * @returns The removed item, or `undefined` when the deque is empty.
   * @remarks Time O(1) amortized, O(n) temporary space on resize.
   */
  popBack(): T | undefined {
    if (this.#count === 0) {
      return undefined;
    }

    const index = (this.#head + this.#count - 1) & (this.#buffer.length - 1);
    const value = this.#slotAt(index);
    this.#buffer[index] = EMPTY;
    this.#count -= 1;
    this.#shrinkIfSparse();

    return value;
  }

  /**
   * Look up the item at an index without removing it.
   * @param index - Zero-based position; negative values count from the back.
   * @returns The item at `index`, or `undefined` when the index is not an integer or is out of range.
   * @remarks Time O(1), Space O(1).
   */
  at(index: number): T | undefined {
    if (!Number.isInteger(index)) {
      return undefined;
    }

    const normalized = index < 0 ? index + this.#count : index;

    if (normalized < 0 || normalized >= this.#count) {
      return undefined;
    }

    const physical = (this.#head + normalized) & (this.#buffer.length - 1);

    return this.#slotAt(physical);
  }

  /**
   * Alias for {@link MutableDeque.at}.
   * @param index - Zero-based position; negative values count from the back.
   * @returns The item at `index`, or `undefined` when the index is not an integer or is out of range.
   * @remarks Time O(1), Space O(1).
   */
  get(index: number): T | undefined {
    return this.at(index);
  }

  /**
   * Remove every item and release stored references.
   * @remarks Time O(1), Space O(1).
   */
  clear(): void {
    this.#buffer = createSlots<T>(MINIMUM_CAPACITY);
    this.#head = 0;
    this.#count = 0;
  }

  /**
   * Iterate from front to back.
   * @returns An iterator over the stored items in order.
   * @remarks Creating the iterator is O(1); consuming it is O(n) time and O(1) space. The
   * iterator reads live state, so mutating the deque during iteration leaves the remaining
   * sequence unspecified.
   */
  *[Symbol.iterator](): IterableIterator<T, undefined, unknown> {
    for (let offset = 0; offset < this.#count; offset += 1) {
      const physical = (this.#head + offset) & (this.#buffer.length - 1);
      yield this.#slotAt(physical);
    }
  }

  /** Restrict future writes to the inferred literal union. Use from for an open element type. */
  static of<const Items extends readonly [unknown, ...unknown[]]>(
    ...items: Items
  ): MutableDeque<Items[number]> {
    return MutableDeque.from<Items[number]>(items);
  }

  /**
   * Build a deque by pushing each item onto the back in iteration order.
   * @param items - Source items.
   * @returns A new deque containing the items from front to back.
   * @remarks Time O(n) amortized, Space O(n).
   */
  static from<T>(items: Iterable<T>): MutableDeque<T> {
    const deque = new MutableDeque<T>();

    for (const item of items) {
      deque.pushBack(item);
    }

    return deque;
  }

  /** Double the buffer in place. Only the items that wrapped around to the start have to move. */
  #grow(): void {
    const buffer = this.#buffer;
    const capacity = buffer.length;
    buffer.length = capacity * 2;

    for (let index = 0; index < this.#head; index += 1) {
      buffer[capacity + index] = this.#slotAt(index);
      buffer[index] = EMPTY;
    }
  }

  #shrinkIfSparse(): void {
    const buffer = this.#buffer;
    const capacity = buffer.length;

    if (capacity > MINIMUM_CAPACITY && this.#count * 4 <= capacity) {
      const end = this.#head + this.#count;
      const items = buffer.slice(this.#head, end);
      this.#buffer = end > capacity ? [...items, ...buffer.slice(0, end - capacity)] : items;
      this.#buffer.length = capacity / 2;
      this.#head = 0;
    }
  }

  #slotAt(index: number): T {
    const slot = read(this.#buffer, index);

    if (slot === EMPTY) {
      throw new RangeError("Unoccupied deque slot");
    }

    return slot;
  }
}
