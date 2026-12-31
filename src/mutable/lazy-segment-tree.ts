import { read } from "../internal/array";
import type { SizeOf, ValidBoundary, ValidRange, ValidSlot } from "../types/bounds";
import type { Checked, Widen, Writes } from "../types/literal";

interface LazyTreeRules<T, U> {
  readonly combine: (left: T, right: T) => T;
  readonly identity: T;
  readonly apply: (update: U, value: T, length: number) => T;
  readonly compose: (newer: U, older: U) => U;
}

const lazyTreeToken: unique symbol = Symbol("LazySegmentTree");

const NONE: unique symbol = Symbol("LazySegmentTree.none");

const check = (value: number, maximum: number): void => {
  if (value % 1 !== 0 || value < 0 || value > maximum) {
    throw new RangeError("Index outside the lazy segment tree");
  }
};

/**
 * A mutable lazy segment tree for associative range-combine and range-update operations.
 *
 * Range updates and range queries both take O(log n) time. Updates are stored on covered nodes and
 * pushed down only along visited paths, so storage is O(n). Padded leaves are never counted in the
 * length passed to `apply` and never receive updates.
 *
 * @typeParam T - Stored value type. Invariant because writes accept values of this type.
 * @typeParam U - Pending update type. Invariant because newer updates compose with older ones.
 * @typeParam N - Item count, literal for fixed readonly tuples and `number` otherwise.
 *
 * If one of the given functions throws, the content is unspecified, so build a new tree. A given
 * function must not change the collection while it runs.
 */
export class LazySegmentTree<in out T, in out U, out N extends number = number> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: [T, U]) => [T, U];
  readonly #values: T[];
  readonly #pending: (U | typeof NONE)[];
  readonly #combine: (left: T, right: T) => T;
  readonly #identity: T;
  readonly #applyUpdate: (update: U, value: T, length: number) => T;
  readonly #compose: (newer: U, older: U) => U;
  readonly #size: N;
  readonly #capacity: number;

  constructor(key: typeof lazyTreeToken, items: readonly T[], rules: LazyTreeRules<T, U>, size: N) {
    if (key !== lazyTreeToken) {
      throw new TypeError("Use LazySegmentTree.from");
    }

    this.#combine = rules.combine;
    this.#identity = rules.identity;
    this.#applyUpdate = rules.apply;
    this.#compose = rules.compose;
    this.#size = size;

    let capacity = 1;

    while (capacity < size) {
      capacity *= 2;
    }

    const values: T[] = [];
    values.length = capacity * 2;
    values.fill(rules.identity);

    for (let index = 0; index < size; index += 1) {
      values[capacity + index] = read(items, index);
    }

    for (let node = capacity - 1; node > 0; node -= 1) {
      values[node] = rules.combine(read(values, node * 2), read(values, node * 2 + 1));
    }

    const pending: (U | typeof NONE)[] = [];
    pending.length = capacity * 2;
    pending.fill(NONE);

    this.#values = values;
    this.#pending = pending;
    this.#capacity = capacity;
  }

  /**
   * Build a tree in O(n) time and O(n) space from an array of items.
   * @param items - Initial values in order.
   * @param rules - Combine, identity, apply, and compose functions.
   * @remarks T widens literal element types so later set calls can write them. `apply` receives the
   * number of real items under the node, excluding padding.
   */
  static from<
    const Items extends readonly [unknown, ...unknown[]],
    T = Widen<Items[number]>,
    U = T,
  >(
    items: Items & readonly NoInfer<T>[],
    rules: LazyTreeRules<T, U>
  ): LazySegmentTree<T, U, SizeOf<Items>>;
  static from<const Items extends readonly unknown[], T, U = T>(
    items: Items & readonly T[],
    rules: LazyTreeRules<T, U>
  ): LazySegmentTree<T, U, SizeOf<Items>>;
  static from<T, U>(items: readonly T[], rules: LazyTreeRules<T, U>): LazySegmentTree<T, U> {
    return new LazySegmentTree<T, U>(lazyTreeToken, items, rules, items.length);
  }

  /**
   * Number of stored items.
   * @remarks Time O(1), Space O(1).
   */
  get size(): N {
    return this.#size;
  }

  /**
   * Read one item.
   * @param index - Integer position inside the tree.
   * @remarks Time O(log n), Space O(1). Throws RangeError for a dynamic index outside the tree.
   */
  get<const Index extends number>(index: Checked<ValidSlot<"LazySegmentTree", N, Index>, Index>): T;
  get(index: number): T {
    check(index, this.#size - 1);

    return this.#read(1, 0, this.#capacity, index);
  }

  /**
   * Replace one item in O(log n) time and O(1) extra space.
   * @param index - Integer position inside the tree.
   * @param value - New item.
   * @remarks Pending updates on the path are pushed before the value is replaced.
   */
  set<const Index extends number>(
    this: Writes<[T, U]>,
    index: Checked<ValidSlot<"LazySegmentTree", N, Index>, Index>,
    value: T
  ): this;
  set(index: number, value: T): this {
    check(index, this.#size - 1);
    this.#write(1, 0, this.#capacity, index, value);

    return this;
  }

  /**
   * Apply an update to every item in the half-open range [start, end).
   * @param start - Inclusive start.
   * @param end - Exclusive end.
   * @param update - Update value passed to `apply` and `compose`.
   * @remarks Time O(log n), Space O(1). An empty range does nothing. Invalid bounds or a reversed
   * range throw RangeError.
   */
  update<const Start extends number, const End extends number>(
    this: Writes<[T, U]>,
    start: Checked<ValidBoundary<"LazySegmentTree", N, Start>, Start>,
    end: Checked<
      ValidBoundary<"LazySegmentTree", N, End> | ValidRange<"LazySegmentTree", Start, End>,
      End
    >,
    update: U
  ): this;
  update(start: number, end: number, update: U): this {
    check(start, end);
    check(end, this.#size);

    if (start !== end) {
      this.#update(1, 0, this.#capacity, start, end, update);
    }

    return this;
  }

  /**
   * Combine the half-open range [start, end), defaulting to the whole tree.
   * @param start - Inclusive start, default 0.
   * @param end - Exclusive end, default size.
   * @remarks Time O(log n), Space O(1). An empty range returns the identity. Invalid bounds or a
   * reversed range throw RangeError.
   */
  query(): T;
  query<const Start extends number>(
    start: Checked<ValidBoundary<"LazySegmentTree", N, Start>, Start>
  ): T;
  query<const Start extends number, const End extends number>(
    start: Checked<ValidBoundary<"LazySegmentTree", N, Start>, Start>,
    end: Checked<
      ValidBoundary<"LazySegmentTree", N, End> | ValidRange<"LazySegmentTree", Start, End>,
      End
    >
  ): T;
  query(start?: number, end?: number): T {
    const from = start ?? 0;
    const to = end ?? this.#size;

    check(from, to);
    check(to, this.#size);

    if (from === to) {
      return this.#identity;
    }

    return this.#query(1, 0, this.#capacity, from, to);
  }

  /**
   * Return the current items in order as a frozen array.
   * @remarks Time O(n), Space O(n). Pushes all pending updates to the leaves.
   */
  toArray(): readonly T[] {
    const values: T[] = [];
    this.#collect(1, 0, this.#capacity, values);

    return Object.freeze(values);
  }

  #apply(node: number, update: U, length: number): void {
    if (length <= 0) {
      return;
    }

    this.#values[node] = this.#applyUpdate(update, read(this.#values, node), length);

    if (node < this.#capacity) {
      const existing = read(this.#pending, node);
      this.#pending[node] = existing === NONE ? update : this.#compose(update, existing);
    }
  }

  #push(node: number, left: number, right: number): void {
    if (node >= this.#capacity) {
      return;
    }

    const pending = read(this.#pending, node);

    if (pending === NONE) {
      return;
    }

    const middle = (left + right) / 2;
    const size: number = this.#size;
    const leftLength = Math.max(0, Math.min(middle, size) - left);
    const rightLength = Math.max(0, Math.min(right, size) - middle);

    this.#apply(node * 2, pending, leftLength);
    this.#apply(node * 2 + 1, pending, rightLength);
    this.#pending[node] = NONE;
  }

  #read(node: number, left: number, right: number, index: number): T {
    if (node >= this.#capacity) {
      return read(this.#values, node);
    }

    this.#push(node, left, right);

    const middle = (left + right) / 2;

    return index < middle
      ? this.#read(node * 2, left, middle, index)
      : this.#read(node * 2 + 1, middle, right, index);
  }

  #write(node: number, left: number, right: number, index: number, value: T): void {
    if (node >= this.#capacity) {
      this.#values[node] = value;

      return;
    }

    this.#push(node, left, right);

    const middle = (left + right) / 2;

    if (index < middle) {
      this.#write(node * 2, left, middle, index, value);
    } else {
      this.#write(node * 2 + 1, middle, right, index, value);
    }

    this.#values[node] = this.#combine(
      read(this.#values, node * 2),
      read(this.#values, node * 2 + 1)
    );
  }

  #update(node: number, left: number, right: number, start: number, end: number, update: U): void {
    if (start <= left && right <= end) {
      this.#apply(node, update, right - left);

      return;
    }

    this.#push(node, left, right);

    const middle = (left + right) / 2;

    if (start < middle) {
      this.#update(node * 2, left, middle, start, end, update);
    }

    if (end > middle) {
      this.#update(node * 2 + 1, middle, right, start, end, update);
    }

    this.#values[node] = this.#combine(
      read(this.#values, node * 2),
      read(this.#values, node * 2 + 1)
    );
  }

  #query(node: number, left: number, right: number, start: number, end: number): T {
    if (start <= left && right <= end) {
      return read(this.#values, node);
    }

    this.#push(node, left, right);

    const middle = (left + right) / 2;

    if (end <= middle) {
      return this.#query(node * 2, left, middle, start, end);
    }

    if (start >= middle) {
      return this.#query(node * 2 + 1, middle, right, start, end);
    }

    const leftValue = this.#query(node * 2, left, middle, start, end);
    const rightValue = this.#query(node * 2 + 1, middle, right, start, end);

    return this.#combine(leftValue, rightValue);
  }

  #collect(node: number, left: number, right: number, values: T[]): void {
    if (left >= this.#size) {
      return;
    }

    if (node >= this.#capacity) {
      values.push(read(this.#values, node));

      return;
    }

    this.#push(node, left, right);

    const middle = (left + right) / 2;

    this.#collect(node * 2, left, middle, values);
    this.#collect(node * 2 + 1, middle, right, values);
  }
}
