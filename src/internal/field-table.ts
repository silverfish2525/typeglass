import { appendRadix, buildRadix, readRadix, setRadix } from "./radix";
import type { RadixTree } from "./radix";

const token: unique symbol = Symbol("FieldTable");
const EMPTY: unique symbol = Symbol("FieldTable empty");

/** Compact once the allocated slots outgrow twice the live entries plus a small slack. */
const needsCompact = (count: number, live: number): boolean => count > 2 * live + 32;

/**
 * Versions share one slot map, so an old version would keep every key added later in memory.
 * Copying the map at 0 and at 64, 256, 1024 and so on limits that to about four times its own keys
 * and still costs O(1) for each added key on average.
 */
const isSlotCopyPoint = (count: number): boolean =>
  count === 0 || (count >= 64 && Number.isInteger(Math.log2(count) / 2));

/** Copy the first `count` slots. A map iterates in insertion order, which is the slot order. */
const copySlots = <Key>(slots: ReadonlyMap<Key, number>, count: number): Map<Key, number> => {
  const copy = new Map<Key, number>();

  for (const [key, slot] of slots) {
    if (slot >= count) {
      break;
    }

    copy.set(key, slot);
  }

  return copy;
};

type Slot<Value> = Value | typeof EMPTY;

/**
 * An immutable value table for maps with many fields.
 *
 * Keys share an append-only slot map, guarded by a per-version count, and values live in a
 * persistent 32-way radix tree. A visible update copies one root-to-leaf path in O(1) small
 * arrays. A table whose allocated slots exceed twice its live entries plus 32 is rebuilt when a
 * new key is added or a delete crosses that bound, so it stays in proportion to its live fields.
 * Adding a new key appends its slot to the shared map, copying at geometric checkpoints and when
 * another version is newer. `from` builds all leaves and inner levels in O(n).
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
  static from<Key, Value>(entries: Iterable<readonly [Key, Value]>): FieldTable<Key, Value> {
    const slots = new Map<Key, number>();
    const values: Slot<Value>[] = [];

    for (const entry of entries) {
      // oxlint-disable-next-line eslint/prefer-destructuring -- Reading positions must not run an entry's iterator.
      const key = entry[0];
      // oxlint-disable-next-line eslint/prefer-destructuring -- Reading positions must not run an entry's iterator.
      const value = entry[1];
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
   * Store a value at an existing visible slot or append a new slot. Returns this table when the
   * visible value is already the same by `Object.is`. Copies one radix path for a changed visible
   * slot, and copies the shared slot map only when another version already appended or at a
   * geometric copy point.
   *
   * @param key - Field name to set.
   * @param value - Value to store.
   * @returns A new table sharing unchanged slots and nodes.
   */
  // oxlint-disable-next-line typescript/prefer-return-this-type -- Setting a new key widens the value type.
  set<Next>(key: Key, value: Next): FieldTable<Key, Value | Next> {
    const slot = this.#slots.get(key);

    if (slot !== undefined && slot < this.#count) {
      const current = this.#read(slot);

      if (current !== EMPTY && Object.is(current, value)) {
        return this;
      }

      const tree = setRadix<Slot<Value | Next>>(this.#tree, slot, value);
      const live = this.#live + (current === EMPTY ? 1 : 0);

      return new FieldTable<Key, Value | Next>(token, this.#slots, this.#count, live, tree);
    }

    // Without this, a map that keeps adding and removing different keys would grow forever.
    if (needsCompact(this.#count, this.#live)) {
      return this.#compact().set(key, value);
    }

    let slots = this.#slots;

    if (slots.size !== this.#count || isSlotCopyPoint(this.#count)) {
      slots = copySlots(slots, this.#count);
    }

    const nextSlot = this.#count;
    slots.set(key, nextSlot);

    const tree = appendRadix<Slot<Value | Next>>(this.#tree, nextSlot, value);

    return new FieldTable<Key, Value | Next>(token, slots, nextSlot + 1, this.#live + 1, tree);
  }

  /**
   * Mark a visible slot deleted. An absent or already deleted key returns this same table.
   * A chain of deletes is amortized O(1) expected time; a delete that crosses the compaction
   * bound rebuilds the table in O(n) time and space for `n` live entries. Older versions keep
   * their own slots and are not changed.
   *
   * @param key - Field name to delete.
   * @returns A new table with the slot marked empty, or this table.
   */
  delete(key: Key): FieldTable<Key, Value> {
    const slot = this.#visible(key);

    if (slot === undefined || this.#read(slot) === EMPTY) {
      return this;
    }

    const live = this.#live - 1;
    const tree = setRadix<Slot<Value>>(this.#tree, slot, EMPTY);

    if (needsCompact(this.#count, live)) {
      return this.#compact(tree);
    }

    return new FieldTable<Key, Value>(token, this.#slots, this.#count, live, tree);
  }

  /**
   * Iterate live entries in first-insertion slot order. The table keeps at most twice as many
   * slots as live entries plus 32, so iteration scans O(live) slots and takes time in the number
   * of live entries. The iterator is lazy and reads this immutable version only; a key deleted
   * and added again may keep its old position, or moves to the end when a compaction rebuilt the
   * table.
   *
   * @returns An iterator over live key-value pairs.
   */
  *entries(): IterableIterator<readonly [Key, Value], undefined, unknown> {
    for (const [key, slot] of this.#slots) {
      if (slot >= this.#count) {
        break;
      }

      const value = this.#read(slot);

      if (value !== EMPTY) {
        yield [key, value];
      }
    }
  }

  /** @internal */
  retainedSlots(): number {
    return this.#slots.size;
  }

  #read(slot: number): Slot<Value> {
    return readRadix(this.#tree, slot);
  }

  /** The same live fields without the deleted slots. */
  #compact(tree: RadixTree<Slot<Value>> = this.#tree): FieldTable<Key, Value> {
    const entries: (readonly [Key, Value])[] = [];

    for (const [key, slot] of this.#slots) {
      if (slot >= this.#count) {
        break;
      }

      const value = readRadix(tree, slot);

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
