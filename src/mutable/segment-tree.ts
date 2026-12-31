import { read } from "../internal/array";
import type { SizeOf, ValidBoundary, ValidRange, ValidSlot } from "../types/bounds";
import type { IndexGuard, IndexUnion } from "../types/index-range";
import type { Checked, Widen, Writes } from "../types/literal";

const treeToken: unique symbol = Symbol("SegmentTree");

const check = (value: number, maximum: number): void => {
  if (value % 1 !== 0 || value < 0 || value > maximum) {
    throw new RangeError("Index outside the segment tree");
  }
};

/**
 * A mutable segment tree for any associative operation, combining left to right.
 * Iterative bottom-up storage uses O(n) space; range updates are not supported. A given function
 * must not change the collection while it runs.
 */
export class SegmentTree<in out T, out N extends number = number> implements Iterable<T> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: T) => T;
  readonly #tree: T[];
  readonly #combine: (left: T, right: T) => T;
  readonly #size: N;

  constructor(
    key: typeof treeToken,
    items: readonly T[],
    combine: (left: T, right: T) => T,
    identity: T,
    size: N
  ) {
    if (key !== treeToken) {
      throw new TypeError("Use SegmentTree.from");
    }

    this.#combine = combine;
    this.#size = size;

    let capacity = 1;

    while (capacity < size) {
      capacity *= 2;
    }

    const tree: T[] = [];

    tree.length = capacity * 2;
    tree.fill(identity);

    for (let index = 0; index < items.length; index += 1) {
      tree[capacity + index] = read(items, index);
    }

    for (let index = capacity - 1; index > 0; index -= 1) {
      tree[index] = combine(read(tree, index * 2), read(tree, index * 2 + 1));
    }

    this.#tree = tree;
  }

  /**
   * Build a tree in O(n) time and O(n) space from an array of items.
   * @param items - Initial values in order.
   * @param combine - Associative operation; argument order is left to right.
   * @param identity - Neutral value for combine, also returned by empty queries.
   * @remarks T widens literal element types so later set calls can write them.
   */
  static from<const Items extends readonly [unknown, ...unknown[]], T = Widen<Items[number]>>(
    items: Items & readonly NoInfer<T>[],
    combine: (left: T, right: T) => T,
    identity: T
  ): SegmentTree<T, SizeOf<Items>>;
  static from<const Items extends readonly unknown[], T>(
    items: Items & readonly T[],
    combine: (left: T, right: T) => T,
    identity: T
  ): SegmentTree<T, SizeOf<Items>>;
  static from<T>(
    items: readonly T[],
    combine: (left: T, right: T) => T,
    identity: T
  ): SegmentTree<T> {
    return new SegmentTree<T>(treeToken, items, combine, identity, items.length);
  }

  /**
   * Number of stored items.
   * @remarks Time O(1), Space O(1).
   */
  get size(): N {
    return this.#size;
  }

  /**
   * Test whether a slot index is an integer inside the tree, narrowing a dynamic number to the
   * valid index union for a small literal size.
   *
   * Returns plain `boolean` for a dynamic or larger size, or for a finite literal argument.
   * Runs in O(1) time.
   *
   * @param index - Slot index to test.
   * @returns `true` when `index` is an integer from 0 to `size - 1`.
   */
  hasIndex<const Index extends number>(
    index: Index & IndexGuard<N, Index>
  ): index is Index & IndexUnion<N> & IndexGuard<N, Index>;
  hasIndex(index: number): boolean;
  hasIndex(index: number): boolean {
    const size: number = this.#size;

    return Number.isInteger(index) && index >= 0 && index < size;
  }

  /**
   * Read one item.
   * @param index - Integer position inside the tree.
   * @remarks Time O(1), Space O(1). Throws RangeError for a dynamic index outside the tree.
   */
  get<const Index extends number>(index: Checked<ValidSlot<"SegmentTree", N, Index>, Index>): T;
  get(index: number): T {
    check(index, this.#size - 1);

    return read(this.#tree, this.#tree.length / 2 + index);
  }

  /**
   * Read one item, or return `undefined` when the index is negative, non-integer, or out of
   * bounds.
   * @param index - Position to read.
   * @returns The stored item, or `undefined` when outside the tree.
   * @remarks Time O(1), Space O(1).
   */
  tryGet(index: number): T | undefined {
    if (!Number.isInteger(index) || index < 0 || index >= this.#size) {
      return undefined;
    }

    return read(this.#tree, this.#tree.length / 2 + index);
  }

  /**
   * Replace one item in O(log n) time and O(log n) space.
   * @param index - Integer position inside the tree.
   * @param value - New item.
   * @remarks The tree stays consistent if combine throws because new nodes are computed first.
   */
  set<const Index extends number>(
    this: Writes<T>,
    index: Checked<ValidSlot<"SegmentTree", N, Index>, Index>,
    value: T
  ): this;
  set(index: number, value: T): this {
    check(index, this.#size - 1);

    const tree = this.#tree;
    const combine = this.#combine;
    const draft: T[] = [];
    const leaf = tree.length / 2 + index;
    let node = leaf;
    let current = value;

    while (node > 1) {
      current =
        (node & 1) === 0
          ? combine(current, read(tree, node + 1))
          : combine(read(tree, node - 1), current);
      draft.push(current);
      node >>>= 1;
    }

    tree[leaf] = value;
    node = leaf;

    for (const item of draft) {
      node >>>= 1;
      tree[node] = item;
    }

    return this;
  }

  /**
   * Combine the half-open range [start, end), defaulting to the whole tree.
   * @param start - Inclusive start, default 0.
   * @param end - Exclusive end, default size.
   * @remarks Time O(log n), Space O(1). An empty range returns identity.
   */
  query(): T;
  query<const Start extends number>(
    start: Checked<ValidBoundary<"SegmentTree", N, Start>, Start>
  ): T;
  query<const Start extends number, const End extends number>(
    start: Checked<ValidBoundary<"SegmentTree", N, Start>, Start>,
    end: Checked<ValidBoundary<"SegmentTree", N, End> | ValidRange<"SegmentTree", Start, End>, End>
  ): T;
  query(start?: number, end?: number): T {
    const from = start ?? 0;
    const to = end ?? this.#size;
    const tree = this.#tree;
    const identity = read(tree, 0);

    check(from, to);
    check(to, this.#size);

    if (from === to) {
      return identity;
    }

    const combine = this.#combine;
    const capacity = tree.length / 2;
    let left = from + capacity;
    let right = to + capacity;
    let leftResult = identity;
    let rightResult = identity;

    while (left < right) {
      if ((left & 1) === 1) {
        leftResult = combine(leftResult, read(tree, left));
        left += 1;
      }

      if ((right & 1) === 1) {
        right -= 1;
        rightResult = combine(read(tree, right), rightResult);
      }

      left >>>= 1;
      right >>>= 1;
    }

    return combine(leftResult, rightResult);
  }

  /**
   * Find the largest end where accept(query(start, end)) holds.
   * @param start - Inclusive start, from 0 through size.
   * @param accept - Monotone predicate that must accept the identity.
   * @remarks Time O(log n), Space O(1). Throws RangeError unless accept(identity) is true.
   */
  findEnd<const Start extends number>(
    start: Checked<ValidBoundary<"SegmentTree", N, Start>, Start>,
    accept: (value: T) => boolean
  ): number;
  findEnd(start: number, accept: (value: T) => boolean): number {
    const size: number = this.#size;

    check(start, size);

    const tree = this.#tree;
    const identity = read(tree, 0);

    if (!accept(identity)) {
      throw new RangeError("accept must allow the identity");
    }

    const combine = this.#combine;
    const capacity = tree.length / 2;
    let left = start + capacity;
    let right = capacity * 2;
    let acc = identity;

    let index = 0;

    while (left < right) {
      if ((left & 1) === 1) {
        const candidate = combine(acc, read(tree, left));

        if (!accept(candidate)) {
          index = left;
          break;
        }

        acc = candidate;
        left += 1;
      }

      left >>>= 1;
      right >>>= 1;
    }

    if (index === 0) {
      return size;
    }

    while (index < capacity) {
      index *= 2;

      const next = combine(acc, read(tree, index));

      if (accept(next)) {
        acc = next;
        index += 1;
      }
    }

    return index - capacity;
  }

  /**
   * Iterate over stored items from left to right.
   * @remarks Creating an iterator is O(1); consuming it is O(n) time and O(1) space.
   * Mutation during iteration leaves the remaining order unspecified.
   */
  *[Symbol.iterator](): IterableIterator<T, undefined, unknown> {
    const tree = this.#tree;
    const capacity = tree.length / 2;
    const size: number = this.#size;

    for (let index = 0; index < size; index += 1) {
      yield read(tree, capacity + index);
    }
  }
}
