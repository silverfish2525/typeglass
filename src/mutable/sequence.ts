import { read } from "../internal/array";
import type { Rejected, Writes } from "../types/literal";

interface TreapNode<T> {
  value: T;
  priority: number;
  size: number;
  reversed: boolean;
  left: TreapNode<T> | null;
  right: TreapNode<T> | null;
}

const nodeSize = <T>(node: TreapNode<T> | null): number => (node === null ? 0 : node.size);

const refresh = <T>(node: TreapNode<T>): void => {
  node.size = 1 + nodeSize(node.left) + nodeSize(node.right);
};

const push = <T>(node: TreapNode<T>): void => {
  if (!node.reversed) {
    return;
  }

  const { left, right } = node;
  node.left = right;
  node.right = left;

  if (left !== null) {
    left.reversed = !left.reversed;
  }

  if (right !== null) {
    right.reversed = !right.reversed;
  }

  node.reversed = false;
};

const split = <T>(
  node: TreapNode<T> | null,
  count: number
): readonly [TreapNode<T> | null, TreapNode<T> | null] => {
  if (node === null) {
    return [null, null];
  }

  push(node);
  const leftSize = nodeSize(node.left);

  if (count <= leftSize) {
    const [first, rest] = split(node.left, count);
    node.left = rest;
    refresh(node);

    return [first, node];
  }

  const [first, rest] = split(node.right, count - leftSize - 1);
  node.right = first;
  refresh(node);

  return [node, rest];
};

const join = <T>(left: TreapNode<T> | null, right: TreapNode<T> | null): TreapNode<T> | null => {
  if (left === null) {
    return right;
  }

  if (right === null) {
    return left;
  }

  if (left.priority > right.priority) {
    push(left);
    left.right = join(left.right, right);
    refresh(left);

    return left;
  }

  push(right);
  right.left = join(left, right.left);
  refresh(right);

  return right;
};

const createWalker = <T>(root: TreapNode<T> | null): (() => TreapNode<T> | null) => {
  const stack: TreapNode<T>[] = [];
  let current = root;

  return (): TreapNode<T> | null => {
    while (current !== null) {
      push(current);
      stack.push(current);
      current = current.left;
    }

    const node = stack.pop();

    if (node === undefined) {
      return null;
    }

    current = node.right;

    return node;
  };
};

const iterate = function* <T>(
  root: TreapNode<T> | null,
  changed: () => boolean
): IterableIterator<T, undefined, unknown> {
  const advance = createWalker(root);

  for (;;) {
    if (changed()) {
      throw new Error("Sequence changed during iteration");
    }

    const node = advance();

    if (node === null) {
      return;
    }

    yield node.value;
  }
};

// oxlint-disable-next-line vitest/require-hook -- The shared priority stream is library runtime state, not test setup.
let state = 1_234_567;

const nextPriority = (): number => {
  state ^= state << 13;
  state ^= state >>> 17;
  state ^= state << 5;
  state >>>= 0;

  return state;
};

const build = <T>(values: Iterable<T>): TreapNode<T> | null => {
  const stack: TreapNode<T>[] = [];

  for (const value of values) {
    const node: TreapNode<T> = {
      value,
      priority: nextPriority(),
      size: 1,
      reversed: false,
      left: null,
      right: null,
    };

    let last: TreapNode<T> | null = null;

    while (stack.length > 0) {
      const top = read(stack, stack.length - 1);

      if (top.priority > node.priority) {
        break;
      }

      stack.pop();
      refresh(top);
      last = top;
    }

    node.left = last;

    if (stack.length > 0) {
      read(stack, stack.length - 1).right = node;
    }

    stack.push(node);
  }

  let root: TreapNode<T> | null = null;

  while (stack.length > 0) {
    const node = read(stack, stack.length - 1);
    stack.pop();
    refresh(node);
    root = node;
  }

  return root;
};

const requireIndex = (index: number, size: number, allowEnd: boolean): void => {
  if (!Number.isInteger(index) || index < 0 || index > size - (allowEnd ? 0 : 1)) {
    throw new RangeError("Sequence index out of range");
  }
};

const requireRange = (start: number, end: number, size: number): void => {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > size ||
    start > end
  ) {
    throw new RangeError("Sequence range out of range");
  }
};

/**
 * A mutable implicit treap: a list where changes anywhere, also of whole ranges, take expected
 * O(log n) time. Positions are implicit in subtree sizes, priorities come from one shared xorshift
 * stream with a fixed seed, and reversal is lazy. Construction from an iterable is
 * O(n); modifying methods are expected O(log n); `size` and `clear` are O(1), and `toArray` is
 * O(n). Indexes are zero based except negative `at`, which counts from the end. Ranges are half
 * open, `at` and `delete` return `undefined` outside, and writes throw RangeError for wrong
 * positions. Iteration walks in order without copying, using expected O(log n) stack, and throws
 * an `Error` on the next step when the sequence changed during iteration.
 *
 * @typeParam T - Item type. Invariant because items are both accepted and yielded.
 */
export class MutableSequence<
  in out T = Rejected<"Write the item type: new MutableSequence<number>()">,
> implements Iterable<T> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: T) => T;
  #root: TreapNode<T> | null = null;
  #changes = 0;

  /**
   * Create a sequence from an iterable in order, in O(n) time and space.
   * @param items - Optional initial items, from first to last.
   */
  constructor(items?: Iterable<T>) {
    if (items !== undefined) {
      this.#root = build(items);
    }
  }

  /**
   * Number of items, read in O(1) time.
   * @returns The item count.
   */
  get size(): number {
    return nodeSize(this.#root);
  }

  /**
   * Build a sequence from an iterable in O(n) time.
   * @typeParam T - Item type.
   * @param items - Source items from first to last.
   * @returns A new sequence containing `items`.
   */
  static from<T>(items: Iterable<T>): MutableSequence<T> {
    return new MutableSequence<T>(items);
  }

  /** Restrict future writes to the inferred literal union. Use from for an open element type. */
  static of<const Items extends readonly [unknown, ...unknown[]]>(
    ...items: Items
  ): MutableSequence<Items[number]> {
    return MutableSequence.from<Items[number]>(items);
  }

  /**
   * Read the item at a position; negative values count from the end.
   * @param index - Zero-based position.
   * @returns The item, or `undefined` for a non-integer or out-of-range index.
   * @remarks Expected time O(log n), Space O(1).
   */
  at(index: number): T | undefined {
    if (!Number.isInteger(index)) {
      return undefined;
    }

    const position = index < 0 ? index + this.size : index;

    if (position < 0 || position >= this.size) {
      return undefined;
    }

    const node = this.#nodeAt(position);

    return node === null ? undefined : node.value;
  }

  /**
   * Replace the item at a position in `[0, size)`.
   * @param index - Zero-based position.
   * @param value - New item.
   * @returns This sequence, for chaining.
   * @remarks Expected time O(log n). Throws RangeError for a wrong position.
   */
  set(this: Writes<T>, index: number, value: T): this;
  set(index: number, value: T): this {
    requireIndex(index, this.size, false);
    const node = this.#nodeAt(index);

    if (node !== null) {
      node.value = value;
      this.#changes += 1;
    }

    return this;
  }

  /**
   * Add one item at the end.
   * @param value - Item to add.
   * @returns This sequence, for chaining.
   * @remarks Expected time O(log n).
   */
  push(this: Writes<T>, value: T): this;
  push(value: T): this {
    return this.insert(this.size, value);
  }

  /**
   * Insert items starting at a position in `[0, size]`.
   * @param index - Position; `size` appends and `0` prepends.
   * @param values - Items to insert in argument order.
   * @returns This sequence, for chaining.
   * @remarks Expected time O(log n + values.length). Throws RangeError for a wrong position.
   */
  insert(this: Writes<T>, index: number, ...values: T[]): this;
  insert(index: number, ...values: T[]): this {
    requireIndex(index, this.size, true);

    if (values.length === 0) {
      return this;
    }

    const [before, after] = split(this.#root, index);
    this.#root = join(join(before, build(values)), after);
    this.#changes += 1;

    return this;
  }

  /**
   * Remove and return the item at a position.
   * @param index - Zero-based position.
   * @returns The removed item, or `undefined` for a non-integer or out-of-range index.
   * @remarks Expected time O(log n).
   */
  delete(index: number): T | undefined {
    if (!Number.isInteger(index) || index < 0 || index >= this.size) {
      return undefined;
    }

    const [before, rest] = split(this.#root, index);
    const [removed, after] = split(rest, 1);
    this.#root = join(before, after);
    this.#changes += 1;

    return removed === null ? undefined : removed.value;
  }

  /**
   * Remove the half-open range `[start, end)`.
   * @param start - Inclusive lower position.
   * @param end - Exclusive upper position.
   * @returns The number of removed items, or `0` for an empty range.
   * @remarks Expected time O(log n). Throws RangeError for a wrong range or `start > end`.
   */
  deleteRange(start: number, end: number): number {
    requireRange(start, end, this.size);
    const count = end - start;

    if (count === 0) {
      return 0;
    }

    const [before, rest] = split(this.#root, start);
    const [, after] = split(rest, count);
    this.#root = join(before, after);
    this.#changes += 1;

    return count;
  }

  /**
   * Cut the half-open range `[start, end)` and insert it at `to`, a position without the range.
   * @param start - Inclusive lower position.
   * @param end - Exclusive upper position.
   * @param to - Position in `[0, size - (end - start)]` in the list without the range.
   * @returns This sequence, for chaining.
   * @remarks Expected time O(log n). Throws RangeError for a wrong position or range.
   */
  move(start: number, end: number, to: number): this {
    requireRange(start, end, this.size);
    const count = end - start;

    requireIndex(to, this.size - count, true);

    if (count === 0) {
      return this;
    }

    const [before, rest] = split(this.#root, start);
    const [middle, after] = split(rest, count);
    const [left, right] = split(join(before, after), to);
    this.#root = join(join(left, middle), right);
    this.#changes += 1;

    return this;
  }

  /**
   * Reverse the half-open range `[start, end)` lazily.
   * @param start - Inclusive lower position, default `0`.
   * @param end - Exclusive upper position, default `size`.
   * @returns This sequence, for chaining.
   * @remarks Expected time O(log n). Throws RangeError for a wrong range or `start > end`.
   */
  reverse(start?: number, end?: number): this {
    const from = start ?? 0;
    const until = end ?? this.size;
    requireRange(from, until, this.size);

    if (until - from <= 1) {
      return this;
    }

    const [before, rest] = split(this.#root, from);
    const [middle, after] = split(rest, until - from);

    if (middle !== null) {
      middle.reversed = !middle.reversed;
    }

    this.#root = join(join(before, middle), after);
    this.#changes += 1;

    return this;
  }

  /**
   * Cut the sequence after a position in `[0, size]`.
   * @param index - Position where the second part starts.
   * @returns A new sequence owning the items from `index` to the end.
   * @remarks Expected time O(log n). Throws RangeError for a wrong position.
   */
  splitOff(index: number): MutableSequence<T> {
    requireIndex(index, this.size, true);
    const [first, second] = split(this.#root, index);
    this.#root = first;
    this.#changes += 1;

    const result = new MutableSequence<T>();
    result.#root = second;

    return result;
  }

  /**
   * Move every item of another sequence to the end of this one.
   * @param other - Source sequence, empty afterwards.
   * @returns This sequence, for chaining.
   * @remarks Expected time O(log n). Appending the same sequence throws TypeError.
   */
  append(this: Writes<T>, other: MutableSequence<T>): this;
  append(other: MutableSequence<T>): this {
    if (other === this) {
      throw new TypeError("Cannot append a sequence to itself");
    }

    if (other.#root !== null) {
      // All priorities come from one random stream that is independent of position, so joining
      // Two treaps in heap order keeps both balanced without rebalancing.
      this.#root = join(this.#root, other.#root);
      other.#root = null;
      other.#changes += 1;
      this.#changes += 1;
    }

    return this;
  }

  /** Remove every item in O(1) time and invalidate active iterators. */
  clear(): void {
    this.#root = null;
    this.#changes += 1;
  }

  /**
   * Copy the items into a new array in order.
   * @returns A new array in sequence order.
   * @remarks Time O(n), Space O(n).
   */
  toArray(): T[] {
    const items: T[] = [];
    const advance = createWalker(this.#root);

    for (;;) {
      const node = advance();

      if (node === null) {
        return items;
      }

      items.push(node.value);
    }
  }

  /**
   * Iterate over items in order without copying.
   * @returns A lazy iterator; changing the sequence throws on the next step.
   * @remarks Expected O(log n) stack space and O(n) total time.
   */
  [Symbol.iterator](): IterableIterator<T, undefined, unknown> {
    const changes = this.#changes;

    return iterate(this.#root, () => this.#changes !== changes);
  }

  #nodeAt(index: number): TreapNode<T> | null {
    let current = this.#root;
    let remaining = index;

    while (current !== null) {
      push(current);
      const leftSize = nodeSize(current.left);

      if (remaining < leftSize) {
        current = current.left;
      } else if (remaining === leftSize) {
        return current;
      } else {
        remaining -= leftSize + 1;
        current = current.right;
      }
    }

    return null;
  }
}
