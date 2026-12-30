import { appendRadix, buildRadix, readRadix, setRadix } from "./radix";
import type { RadixTree } from "./radix";

const token: unique symbol = Symbol("FieldTable");
const EMPTY: unique symbol = Symbol("FieldTable empty");

type Slot<Value> = Value | typeof EMPTY;

/**
 * An immutable value table for maps with many fields.
 *
 * Keys share an append-only slot map, guarded by a per-version count, and values live in a
 * persistent 32-way radix tree. A visible update copies one root-to-leaf path in O(1) small
 * arrays. A table with more deleted than live slots is rebuilt when a key is added, so that it
 * stays in proportion to its live fields. Adding a new key appends its slot to the shared map when this version is newest, or
 * copies the map in O(n) otherwise. `from` builds all leaves and inner levels in O(n).
 *
 * @typeParam Key - Key type, compared with JavaScript Map SameValueZero semantics.
 * @typeParam Value - Stored value type.
 */
export class FieldTable<Key, Value> {
  readonly #slots: Map<Key, number>;
  readonly #count: number;
  readonly #live: number;
  readonly #tree: RadixTree<Slot<Value>>;

  constructor(
    key: typeof token,
    slots: Map<Key, number>,
    count: number,
    live: number,
    tree: RadixTree<Slot<Value>>
  ) {
    if (key !== token) {
      throw new TypeError("FieldTable must be created with FieldTable.from");
    }

    this.#slots = slots;
    this.#count = count;
    this.#live = live;
    this.#tree = tree;
  }

  /**
   * Build a table from key-value pairs in O(n) time and space. Duplicate keys keep their first
   * position and the last value.
   *
   * @param entries - Key-value pairs to store in order.
   * @returns A shared table over the pairs.
   */
  static from<Key, Value>(entries: readonly (readonly [Key, Value])[]): FieldTable<Key, Value> {
    const slots = new Map<Key, number>();
    const values: Slot<Value>[] = [];

    for (const [key, value] of entries) {
      const existing = slots.get(key);

      if (existing === undefined) {
        slots.set(key, values.length);
        values.push(value);
      } else {
        values[existing] = value;
      }
    }

    return new FieldTable<Key, Value>(
      token,
      slots,
      values.length,
      values.length,
      buildRadix<Slot<Value>>(values)
    );
  }

  /**
   * Number of live entries in this version.
   *
   * @returns The count of visible entries, including entries storing `undefined`.
   */
  get size(): number {
    return this.#live;
  }

  /**
   * Read a visible slot. Absent, deleted and out-of-range keys return `undefined`.
   *
   * @param key - Field name to read.
   * @returns The stored value, or `undefined`.
   */
  get(key: Key): Value | undefined {
    const slot = this.#visible(key);

    if (slot === undefined) {
      return undefined;
    }

    const value = this.#read(slot);

    return value === EMPTY ? undefined : value;
  }

  /**
   * Test whether a visible slot holds a value, including a stored `undefined`. O(1) expected.
   *
   * @param key - Field name to test.
   * @returns `true` when the field exists in this version.
   */
  has(key: Key): boolean {
    const slot = this.#visible(key);

    return slot !== undefined && this.#read(slot) !== EMPTY;
  }

  /**
   * Store a value at an existing visible slot or append a new slot. Copies one radix path for a
   * visible slot, and copies the shared slot map only when another version already appended.
   *
   * @param key - Field name to set.
   * @param value - Value to store.
   * @returns A new table sharing unchanged slots and nodes.
   */
  set<Next>(key: Key, value: Next): FieldTable<Key, Value | Next> {
    const slot = this.#slots.get(key);

    if (slot !== undefined && slot < this.#count) {
      const tree = setRadix<Slot<Value | Next>>(this.#tree, slot, value);
      const live = this.#live + (this.#read(slot) === EMPTY ? 1 : 0);

      return new FieldTable<Key, Value | Next>(token, this.#slots, this.#count, live, tree);
    }

    // Without this, a map that keeps adding and removing different keys would grow forever.
    if (this.#count > 2 * this.#live + 32) {
      return this.#compact().set(key, value);
    }

    let slots = this.#slots;

    if (slots.size !== this.#count) {
      const copy = new Map<Key, number>();

      for (const [existing, existingSlot] of slots) {
        if (existingSlot < this.#count) {
          copy.set(existing, existingSlot);
        }
      }

      slots = copy;
    }

    const nextSlot = this.#count;
    slots.set(key, nextSlot);

    const tree = appendRadix<Slot<Value | Next>>(this.#tree, nextSlot, value);

    return new FieldTable<Key, Value | Next>(token, slots, nextSlot + 1, this.#live + 1, tree);
  }

  /**
   * Mark a visible slot deleted. An absent or already deleted key returns this same table.
   *
   * @param key - Field name to delete.
   * @returns A new table with the slot marked empty, or this table.
   */
  delete(key: Key): FieldTable<Key, Value> {
    const slot = this.#visible(key);

    if (slot === undefined || this.#read(slot) === EMPTY) {
      return this;
    }

    const tree = setRadix<Slot<Value>>(this.#tree, slot, EMPTY);

    return new FieldTable<Key, Value>(token, this.#slots, this.#count, this.#live - 1, tree);
  }

  /**
   * Iterate live entries in first-insertion slot order. The iterator is lazy and reads this
   * immutable version only; a key deleted and added again may keep its old position.
   *
   * @returns An iterator over live key-value pairs.
   */
  *entries(): IterableIterator<readonly [Key, Value], undefined, unknown> {
    for (const [key, slot] of this.#slots) {
      if (slot < this.#count) {
        const value = this.#read(slot);

        if (value !== EMPTY) {
          yield [key, value];
        }
      }
    }
  }

  #read(slot: number): Slot<Value> {
    return readRadix(this.#tree, slot);
  }

  /** The same live fields without the deleted slots. */
  #compact(): FieldTable<Key, Value> {
    const entries: (readonly [Key, Value])[] = [];

    for (const [key, slot] of this.#slots) {
      const value = slot < this.#count ? this.#read(slot) : EMPTY;

      if (value !== EMPTY) {
        entries.push([key, value]);
      }
    }

    return FieldTable.from(entries);
  }

  #visible(key: Key): number | undefined {
    const slot = this.#slots.get(key);

    return slot === undefined || slot >= this.#count ? undefined : slot;
  }
}
