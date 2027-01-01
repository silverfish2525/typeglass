import type { Comparator, Direction, NaturalComparator } from "../comparator";
import { compareBigInts, compareNumbers, compareStrings, isSameOrder } from "../comparator";
import { read, toItems } from "../internal/array";
import { requireRealOrder } from "../internal/natural-order";
import type { At } from "../internal/sequence";
import type { Checked, Meet, Primitive, Rejected, ViewEvidence, Widen } from "../types/literal";
import type { DistinctOrder, Scalar } from "../types/order";
import type { AddValue, CombinedValues, DeleteValue, HasValue } from "../types/set-algebra";

const INDEX_MINIMUM_SIZE = 32;

interface Branch<T> {
  readonly value: T;
  readonly left: Branch<T> | null;
  readonly right: Branch<T> | null;
  readonly height: number;
  readonly size: number;
}

type Split<T> = readonly [Branch<T> | null, boolean, Branch<T> | null];

/** Two known directions must agree. An unknown one is checked at runtime. */
type SameOrder<D extends Direction, E extends Direction> = [D & E] extends [never]
  ? Rejected<`Cannot combine different orders: ${D} and ${E}`>
  : never;

/** Sort fixed inputs under a recorded order. A mutable input only fixes the possible members. */
type SortedValues<
  T extends Scalar,
  Items extends readonly unknown[],
  D extends Direction,
> = Items extends readonly Scalar[]
  ? Items extends unknown[]
    ? readonly (Items[number] & T)[]
    : DistinctOrder<Items, T, D>
  : readonly T[];

/** Evidence shared by every ordered set and any view that keeps its evidence. */
interface SetView<T, Values extends readonly T[], Order extends Direction> {
  readonly "~evidence"?: readonly [T, (item: T) => T, Values, Order];
}

/** Erased evidence shared by every ordered set result, including a union of receivers. */
interface AnySetView {
  readonly "~evidence"?: readonly [
    unknown,
    // oxlint-disable-next-line anti-slop/no-unknown-returns -- The erased view accepts any item type.
    (item: never) => unknown,
    readonly unknown[],
    Direction,
  ];
}

/** What every possible set accepts. An argument for one of several sets must fit them all. */
type SetItem<S> = Meet<S extends SetView<infer T, infer _V, infer _D> ? [T] : never>;

/** An item of the active set. A result distributes over a union of possible receivers. */
type SetResult<S> = S extends SetView<infer T, infer _V, infer _D> ? T : never;

type SetValues<S> =
  S extends SetView<infer T, infer V, infer _D> ? (V extends readonly T[] ? V : never) : never;

type SetAt<S, I extends number> =
  S extends SetView<infer T, infer V, infer _D>
    ? V extends readonly T[]
      ? At<V, I>
      : never
    : never;

type SetHas<S, Query> =
  S extends SetView<infer T, infer V, infer D>
    ? V extends readonly T[]
      ? HasValue<V, Query, D>
      : never
    : never;

type SetAdd<S, Value> =
  S extends SetView<infer T, infer V, infer D>
    ? V extends readonly T[]
      ? OrderedSet<T, AddValue<T, V, Value & T, D>, D>
      : never
    : never;

type SetDelete<S, Value> =
  S extends SetView<infer T, infer V, infer D>
    ? V extends readonly T[]
      ? OrderedSet<T, DeleteValue<T, V, Value & T, D>, D>
      : never
    : never;

type SetPairGuard<S, Other> =
  S extends SetView<infer T, infer _V, infer D>
    ? [ViewEvidence<Other>] extends [never]
      ? Other extends SetView<infer U, infer _W, infer E>
        ? [T, U] extends [U, T]
          ? SameOrder<D, E>
          : Rejected<"Cannot combine ordered sets with different element types">
        : Rejected<"Expected an OrderedSet">
      : ViewEvidence<Other>
    : never;

type SetCombined<S, Other, Operation extends "union" | "intersection" | "difference"> =
  S extends SetView<infer T, infer V, infer D>
    ? Other extends SetView<infer _U, infer W, infer E>
      ? V extends readonly T[]
        ? W extends readonly T[]
          ? OrderedSet<T, CombinedValues<Operation, T, V, W, D & E>, D & E>
          : never
        : never
      : never
    : never;

const construct: unique symbol = Symbol("OrderedSet");

const qualifiesByOrder = (order: number, greater: boolean, inclusive: boolean): boolean => {
  if (greater) {
    return inclusive ? order >= 0 : order > 0;
  }

  return inclusive ? order <= 0 : order < 0;
};

const heightOf = <T>(node: Branch<T> | null): number => (node === null ? 0 : node.height);

const sizeOf = <T>(node: Branch<T> | null): number => (node === null ? 0 : node.size);

const makeNode = <T>(value: T, left: Branch<T> | null, right: Branch<T> | null): Branch<T> => ({
  value,
  left,
  right,
  height: 1 + Math.max(heightOf(left), heightOf(right)),
  size: 1 + sizeOf(left) + sizeOf(right),
});

const rotateLeft = <T>(node: Branch<T>): Branch<T> => {
  const pivot = node.right;

  if (pivot === null) {
    return node;
  }

  return makeNode(pivot.value, makeNode(node.value, node.left, pivot.left), pivot.right);
};

const rotateRight = <T>(node: Branch<T>): Branch<T> => {
  const pivot = node.left;

  if (pivot === null) {
    return node;
  }

  return makeNode(pivot.value, pivot.left, makeNode(node.value, pivot.right, node.right));
};

const rebalance = <T>(node: Branch<T>): Branch<T> => {
  const balance = heightOf(node.left) - heightOf(node.right);

  if (node.left !== null && balance > 1) {
    const { left } = node;

    if (heightOf(left.left) < heightOf(left.right)) {
      return rotateRight(makeNode(node.value, rotateLeft(left), node.right));
    }

    return rotateRight(node);
  }

  if (node.right !== null && balance < -1) {
    const { right } = node;

    if (heightOf(right.right) < heightOf(right.left)) {
      return rotateLeft(makeNode(node.value, node.left, rotateRight(right)));
    }

    return rotateLeft(node);
  }

  return node;
};

const insertNode = <T>(node: Branch<T> | null, value: T, compare: Comparator<T>): Branch<T> => {
  if (node === null) {
    return makeNode(value, null, null);
  }

  const order = compare(value, node.value);

  if (order === 0) {
    return node;
  }

  if (order < 0) {
    const nextLeft = insertNode(node.left, value, compare);

    if (nextLeft === node.left) {
      return node;
    }

    return rebalance(makeNode(node.value, nextLeft, node.right));
  }

  const nextRight = insertNode(node.right, value, compare);

  if (nextRight === node.right) {
    return node;
  }

  return rebalance(makeNode(node.value, node.left, nextRight));
};

const removeMin = <T>(node: Branch<T>): readonly [T, Branch<T> | null] => {
  if (node.left === null) {
    return [node.value, node.right];
  }

  const [minimum, nextLeft] = removeMin(node.left);

  return [minimum, rebalance(makeNode(node.value, nextLeft, node.right))];
};

const removeMax = <T>(node: Branch<T>): readonly [T, Branch<T> | null] => {
  if (node.right === null) {
    return [node.value, node.left];
  }

  const [maximum, nextRight] = removeMax(node.right);

  return [maximum, rebalance(makeNode(node.value, node.left, nextRight))];
};

const removeNode = <T>(
  node: Branch<T> | null,
  value: T,
  compare: Comparator<T>
): Branch<T> | null => {
  if (node === null) {
    return null;
  }

  const order = compare(value, node.value);

  if (order < 0) {
    const nextLeft = removeNode(node.left, value, compare);

    if (nextLeft === node.left) {
      return node;
    }

    return rebalance(makeNode(node.value, nextLeft, node.right));
  }

  if (order > 0) {
    const nextRight = removeNode(node.right, value, compare);

    if (nextRight === node.right) {
      return node;
    }

    return rebalance(makeNode(node.value, node.left, nextRight));
  }

  if (node.left === null) {
    return node.right;
  }

  if (node.right === null) {
    return node.left;
  }

  const [successor, nextRight] = removeMin(node.right);

  return rebalance(makeNode(successor, node.left, nextRight));
};

const joinNodes = <T>(left: Branch<T> | null, value: T, right: Branch<T> | null): Branch<T> => {
  const leftHeight = heightOf(left);
  const rightHeight = heightOf(right);

  if (left !== null && left.height > rightHeight + 1) {
    const root = left;

    return rebalance(makeNode(root.value, root.left, joinNodes(root.right, value, right)));
  }

  if (right !== null && right.height > leftHeight + 1) {
    const root = right;

    return rebalance(makeNode(root.value, joinNodes(left, value, root.left), root.right));
  }

  return makeNode(value, left, right);
};

const concatNodes = <T>(left: Branch<T> | null, right: Branch<T> | null): Branch<T> | null => {
  if (left === null) {
    return right;
  }

  if (right === null) {
    return left;
  }

  const leftHeight = heightOf(left);
  const rightHeight = heightOf(right);

  if (leftHeight > rightHeight + 1) {
    return rebalance(makeNode(left.value, left.left, concatNodes(left.right, right)));
  }

  if (rightHeight > leftHeight + 1) {
    return rebalance(makeNode(right.value, concatNodes(left, right.left), right.right));
  }

  const [maximum, rest] = removeMax(left);

  return rebalance(makeNode(maximum, rest, right));
};

const splitNode = <T>(node: Branch<T> | null, value: T, compare: Comparator<T>): Split<T> => {
  if (node === null) {
    return [null, false, null];
  }

  const order = compare(value, node.value);

  if (order === 0) {
    return [node.left, true, node.right];
  }

  if (order < 0) {
    const [less, present, middle] = splitNode(node.left, value, compare);

    return [less, present, joinNodes(middle, node.value, node.right)];
  }

  const [middle, present, greater] = splitNode(node.right, value, compare);

  return [joinNodes(node.left, node.value, middle), present, greater];
};

const unionNodes = <T>(
  left: Branch<T> | null,
  right: Branch<T> | null,
  compare: Comparator<T>
): Branch<T> | null => {
  if (left === null) {
    return right;
  }

  // Versions of one set share subtrees, so an identical subtree needs no traversal.
  if (right === null || left === right) {
    return left;
  }

  if (left.size > right.size) {
    return unionNodes(right, left, compare);
  }

  const [less, , greater] = splitNode(right, left.value, compare);
  const mergedLeft = unionNodes(left.left, less, compare);
  const mergedRight = unionNodes(left.right, greater, compare);

  return mergedLeft === left.left && mergedRight === left.right
    ? left
    : joinNodes(mergedLeft, left.value, mergedRight);
};

const intersectNodes = <T>(
  left: Branch<T> | null,
  right: Branch<T> | null,
  compare: Comparator<T>
): Branch<T> | null => {
  if (left === null || right === null) {
    return null;
  }

  if (left === right) {
    return left;
  }

  if (left.size > right.size) {
    return intersectNodes(right, left, compare);
  }

  const [less, present, greater] = splitNode(right, left.value, compare);
  const mergedLeft = intersectNodes(left.left, less, compare);
  const mergedRight = intersectNodes(left.right, greater, compare);

  if (present) {
    if (mergedLeft === left.left && mergedRight === left.right) {
      return left;
    }

    return joinNodes(mergedLeft, left.value, mergedRight);
  }

  return concatNodes(mergedLeft, mergedRight);
};

const differenceNodes = <T>(
  left: Branch<T> | null,
  right: Branch<T> | null,
  compare: Comparator<T>
): Branch<T> | null => {
  if (left === null || right === null) {
    return left;
  }

  if (left === right) {
    return null;
  }

  const [less, , greater] = splitNode(left, right.value, compare);
  const mergedLeft = differenceNodes(less, right.left, compare);
  const mergedRight = differenceNodes(greater, right.right, compare);

  // Nothing was removed, so keep sharing the original subtree.
  return sizeOf(mergedLeft) + sizeOf(mergedRight) === left.size
    ? left
    : concatNodes(mergedLeft, mergedRight);
};

const fillSet = <T>(node: Branch<T> | null, set: Set<T>): void => {
  if (node !== null) {
    fillSet(node.left, set);
    set.add(node.value);
    fillSet(node.right, set);
  }
};

/** Visit in order. AVL height bounds the recursion at about 1.44 log2(n). */
const appendTo = <T>(values: T[], node: Branch<T> | null): void => {
  if (node !== null) {
    appendTo(values, node.left);
    values.push(node.value);
    appendTo(values, node.right);
  }
};

const buildBalanced = <T>(values: readonly T[], start: number, end: number): Branch<T> | null => {
  if (start >= end) {
    return null;
  }

  const middle = Math.floor((start + end) / 2);
  const value = read(values, middle);

  return makeNode(
    value,
    buildBalanced(values, start, middle),
    buildBalanced(values, middle + 1, end)
  );
};

const buildTree = <T>(items: Iterable<T>, compare: Comparator<T>): Branch<T> | null => {
  const values = toItems(items);

  // A native sort moves undefined last without asking the comparator.
  if (values.some((value) => value === undefined)) {
    let root: Branch<T> | null = null;

    for (const value of values) {
      root = insertNode(root, value, compare);
    }

    return root;
  }

  values.sort(compare);

  const unique: T[] = [];

  for (const value of values) {
    if (unique.length === 0 || compare(read(unique, unique.length - 1), value) !== 0) {
      unique.push(value);
    }
  }

  return buildBalanced(unique, 0, unique.length);
};

/**
 * An immutable sorted set with structural sharing and literal-aware numeric inference.
 *
 * `OrderedSet.of(3, 1, 2, 1)` uses `compareNumbers` and preserves a sorted unique readonly tuple
 * of up to 1,024 finite signed integer literals, so `toArray()` is `readonly [1, 2, 3]`, `size` is
 * `3`, `has(2)` is `true`, and `has(4)` is `false`. `OrderedSet.of(3n, 1n, 2n, 1n)` does the same
 * with `compareBigInts` for integer bigint literals of up to 256 digits. Dynamic values, unions,
 * non-finite numbers, very long bigints, custom comparators and larger inputs widen safely to the
 * possible members tuples and `boolean` membership answers without losing runtime ordering.
 *
 * Updates and binary operations are persistent: they allocate only changed paths and share
 * untouched subtrees with the original set. `add` and `delete` take O(log n) time; `at` takes
 * O(log n) time. For a built-in comparator, `has` searches the tree until this instance's lookup
 * count exceeds its size, then uses a lazy hash index in O(1) time. The index is built once at a
 * minimum size of 32 values, holds one hash entry per item, and is owned separately by each
 * instance. `toArray` and iteration take O(n) time and O(h) stack space for tree height `h`.
 * `union`, `intersection` and `difference` use split/join traversal in
 * O(m log(n / m + 1)) time for a smaller set of size `m` and larger set of size `n`, with
 * O(log n) temporary recursion depth. Construction by `from` sorts in O(n log n) time and builds
 * a balanced tree in O(n) time.
 *
 * Values are ordered by the comparator, and comparator equality defines identity. Binary
 * operations require both sets to use the same comparator function reference; combining sets
 * built with different comparator functions throws a `TypeError` to avoid mixing incompatible
 * orders. Comparators must be pure total orders and must not mutate values while they are stored.
 * Iteration yields values in ascending comparator order; the set itself never mutates after
 * construction.
 *
 * @typeParam T - Value type, invariant because values are accepted and yielded by the set.
 * @typeParam Values - Sorted unique value tuple, or `readonly T[]` when the type widens.
 */
export class OrderedSet<
  in out T,
  Values extends readonly T[] = readonly T[],
  Order extends Direction = Direction,
> implements Iterable<T> {
  declare readonly "~evidence"?: readonly [T, (item: T) => T, Values, Order];
  readonly #root: Branch<T> | null;
  readonly #compare: Comparator<T>;
  readonly #size: number;
  readonly #indexable: boolean;
  #index: Set<T> | undefined = undefined;
  #lookups = 0;

  constructor(
    key: typeof construct,
    root: Branch<T> | null,
    compare: Comparator<T>,
    size: number,
    indexable: boolean
  ) {
    if (key !== construct) {
      throw new TypeError("OrderedSet instances must be created with OrderedSet.of, empty or from");
    }

    this.#root = root;
    this.#compare = compare;
    this.#size = size;
    this.#indexable = indexable;

    if (!indexable) {
      this.#lookups = Number.NEGATIVE_INFINITY;
    }
  }

  /**
   * Build a set of numbers, bigints or strings in ascending order.
   *
   * Up to 1,024 literals give an exact sorted tuple without duplicates. That covers plain decimal
   * numbers, integer bigints of up to 256 digits and printable ASCII strings of up to 64
   * characters. Other inputs keep the union of possible members. Runs in O(n log n) time and O(n)
   * space.
   *
   * @param values - Only numbers, only bigints or only strings.
   * @returns A new ordered set.
   */
  static of<const Words extends readonly [string, ...string[]]>(
    ...values: Words
  ): OrderedSet<string, DistinctOrder<Words, string>, "ascending">;
  static of<const Input extends readonly [bigint, ...bigint[]]>(
    ...values: Input
  ): OrderedSet<bigint, DistinctOrder<Input, bigint>, "ascending">;
  static of<const Input extends readonly number[]>(
    ...values: Input
  ): OrderedSet<number, DistinctOrder<Input, number>, "ascending">;
  static of<const Input extends readonly bigint[]>(
    ...values: Input
  ): OrderedSet<bigint, DistinctOrder<Input, bigint>, "ascending">;
  static of(
    ...values: (number | bigint | string)[]
  ): OrderedSet<number> | OrderedSet<bigint> | OrderedSet<string> {
    if (values.every((value) => typeof value === "number")) {
      return OrderedSet.from(values, compareNumbers);
    }

    if (values.every((value) => typeof value === "bigint")) {
      return OrderedSet.from(values, compareBigInts);
    }

    if (values.every((value) => typeof value === "string")) {
      return OrderedSet.from(values, compareStrings);
    }

    throw new TypeError("Expected only numbers, only bigints or only strings");
  }

  /**
   * Build an empty set. A built-in comparator, or its reverse, lets later updates stay exact.
   * Runs in O(1) time and space.
   *
   * @param compare - Total order used for every comparison.
   * @returns An empty ordered set.
   */
  static empty<T, D extends Direction>(
    compare: NaturalComparator<T, D>
  ): OrderedSet<T, readonly [], D>;
  static empty<T>(compare: Comparator<T>): OrderedSet<T, readonly []>;
  static empty<T>(compare: Comparator<T>): OrderedSet<T, readonly []> {
    const indexable = requireRealOrder(compare);

    return new OrderedSet<T, readonly []>(construct, null, compare, 0, indexable);
  }

  /**
   * Build a set from values and a total order. Values that compare equal appear once.
   *
   * Fixed literals with a built-in comparator, or its reverse, give an exact sorted tuple. A custom
   * comparator can impose any order, so the type keeps only the possible members. Runs in
   * O(n log n) time and O(n) space, or O(n) comparisons when the values are already sorted.
   *
   * @param items - Values to insert.
   * @param compare - Total order used for every comparison.
   * @returns A new ordered set.
   */
  static from<T extends Scalar, const Items extends readonly unknown[], D extends Direction>(
    items: Items & readonly NoInfer<T>[],
    compare: NaturalComparator<T, D>
  ): OrderedSet<T, SortedValues<T, Items, D>, D>;
  static from<const Items extends readonly Primitive[], T = Widen<Items[number]>>(
    items: Items & readonly NoInfer<T>[],
    compare: Comparator<T>
  ): OrderedSet<T, readonly (Items[number] & T)[]>;
  static from<T>(items: Iterable<T>, compare: Comparator<T>): OrderedSet<T>;
  static from<T>(items: Iterable<T>, compare: Comparator<T>): OrderedSet<T> {
    const indexable = requireRealOrder(compare);
    const root = buildTree(items, compare);

    return new OrderedSet<T, readonly T[]>(construct, root, compare, sizeOf(root), indexable);
  }

  /**
   * Number of unique values in the set.
   *
   * Returns the exact tuple length literal for bounded finite numeric sets and `number` otherwise.
   * Runs in O(1) time.
   *
   * @returns The unique value count.
   */
  get size(): Values["length"] {
    return this.#size;
  }

  /**
   * Test whether a value is present using the set's comparator.
   *
   * For bounded finite numeric sets and single finite integer literal queries, returns a literal
   * `true` or `false`. Dynamic queries, unions, custom comparators and widened sets return
   * `boolean`. Runs in O(log n) time, or in O(1) time once this instance has built its hash index.
   * For a built-in comparator, the first lookup that pushes this instance's lookup count past its
   * size (at least 32 values) builds the index, which costs one hash entry per item. Derived sets
   * start without an index.
   *
   * @typeParam Query - Query value type inferred from the argument.
   * @param value - Value to look up.
   * @returns Whether an equal value is stored.
   */
  has<S extends object, const Query extends SetItem<S>>(
    this: Checked<ViewEvidence<S>, S>,
    value: Query
  ): SetHas<S, Query>;
  has(value: T): boolean {
    const index = this.#index;

    if (index !== undefined) {
      return index.has(value);
    }

    this.#lookups += 1;

    if (
      this.#lookups > INDEX_MINIMUM_SIZE &&
      this.#size >= INDEX_MINIMUM_SIZE &&
      this.#lookups > this.#size
    ) {
      const built = new Set<T>();

      fillSet(this.#root, built);
      this.#index = built;
      this.#lookups = 0;

      return built.has(value);
    }

    let current = this.#root;

    while (current !== null) {
      const order = this.#compare(value, current.value);

      if (order === 0) {
        return true;
      }

      current = order < 0 ? current.left : current.right;
    }

    return false;
  }

  /**
   * Read the value at a zero-based sorted index.
   *
   * Negative indices count from the back, matching the persisted sequence collections. A literal
   * index into a fixed numeric tuple returns the exact element literal or `undefined` when out of
   * range; dynamic or broad inputs return `T | undefined`. Runs in O(log n) time using subtree
   * counts.
   *
   * @typeParam Index - Index literal or widened number type.
   * @param index - Zero-based position, or a negative offset from the end.
   * @returns The value at `index`, or `undefined` when the index is fractional or out of range.
   */
  at<S extends object, const Index extends number>(
    this: Checked<ViewEvidence<S>, S>,
    index: Index
  ): SetAt<S, Index>;
  at(index: number): T | undefined {
    const normalized = index < 0 ? this.#size + index : index;

    if (!Number.isInteger(index) || normalized < 0 || normalized >= this.#size) {
      return undefined;
    }

    let current = this.#root;
    let remaining = normalized;

    while (current !== null) {
      const leftSize = sizeOf(current.left);

      if (remaining < leftSize) {
        current = current.left;
      } else if (remaining === leftSize) {
        return current.value;
      } else {
        remaining -= leftSize + 1;
        current = current.right;
      }
    }

    return undefined;
  }

  /**
   * Read the smallest value in the set.
   *
   * Returns exactly the type of `at(0)`, so a nonempty fixed tuple yields its first literal and an
   * empty or dynamic set yields `T | undefined`. Runs in O(log n) time.
   *
   * @returns The first value, or `undefined` when the set is empty.
   */
  first<S extends object>(this: Checked<ViewEvidence<S>, S>): SetAt<S, 0>;
  first<V extends readonly T[]>(this: OrderedSet<T, V>): At<V, 0> {
    return this.at(0);
  }

  /**
   * Read the largest value in the set.
   *
   * Returns exactly the type of `at(-1)`, so a nonempty fixed tuple yields its last literal and an
   * empty or dynamic set yields `T | undefined`. Runs in O(log n) time.
   *
   * @returns The last value, or `undefined` when the set is empty.
   */
  last<S extends object>(this: Checked<ViewEvidence<S>, S>): SetAt<S, -1>;
  last<V extends readonly T[]>(this: OrderedSet<T, V>): At<V, -1> {
    return this.at(-1);
  }

  /**
   * Find the first value greater than or equal to `value` under the set's comparator.
   *
   * Runs in O(log n) time with one comparator call per tree level and does not touch the hash
   * index.
   *
   * @param value - Lower value bound.
   * @returns The first matching value, or `undefined` when none qualifies.
   */
  lowerBound<S extends object>(
    this: Checked<ViewEvidence<S>, S>,
    value: SetItem<S>
  ): SetResult<S> | undefined;
  lowerBound(value: T): T | undefined {
    const node = this.#nearest(value, true, true);

    return node === null ? undefined : node.value;
  }

  /**
   * Find the first value strictly greater than `value` under the set's comparator.
   *
   * Runs in O(log n) time with one comparator call per tree level and does not touch the hash
   * index.
   *
   * @param value - Exclusive lower value bound.
   * @returns The first matching value, or `undefined` when none qualifies.
   */
  upperBound<S extends object>(
    this: Checked<ViewEvidence<S>, S>,
    value: SetItem<S>
  ): SetResult<S> | undefined;
  upperBound(value: T): T | undefined {
    const node = this.#nearest(value, true, false);

    return node === null ? undefined : node.value;
  }

  /**
   * Find the last value less than or equal to `value` under the set's comparator.
   *
   * Runs in O(log n) time with one comparator call per tree level and does not touch the hash
   * index.
   *
   * @param value - Inclusive upper value bound.
   * @returns The last matching value, or `undefined` when none qualifies.
   */
  floor<S extends object>(
    this: Checked<ViewEvidence<S>, S>,
    value: SetItem<S>
  ): SetResult<S> | undefined;
  floor(value: T): T | undefined {
    const node = this.#nearest(value, false, true);

    return node === null ? undefined : node.value;
  }

  /**
   * Find the last value strictly less than `value` under the set's comparator.
   *
   * Runs in O(log n) time with one comparator call per tree level and does not touch the hash
   * index.
   *
   * @param value - Exclusive upper value bound.
   * @returns The last matching value, or `undefined` when none qualifies.
   */
  lower<S extends object>(
    this: Checked<ViewEvidence<S>, S>,
    value: SetItem<S>
  ): SetResult<S> | undefined;
  lower(value: T): T | undefined {
    const node = this.#nearest(value, false, false);

    return node === null ? undefined : node.value;
  }

  /**
   * Insert a value, returning a new set that shares untouched subtrees.
   *
   * For bounded finite numeric sets and single finite integer literals, the result tuple remains
   * exact and sorted within the 1,024-value budget; duplicates leave the tuple unchanged. Dynamic
   * values, unions, custom comparators and overflow widen safely to a broad
   * tuple type. Runs in O(log n) time and allocates O(log n) new nodes. Equal values keep the
   * existing stored representative and share the original tree.
   *
   * @typeParam Value - Inserted value type inferred from the argument.
   * @param value - Value to insert.
   * @returns A new set containing `value`.
   */
  add<S extends object, const Value extends SetItem<S>>(
    this: Checked<ViewEvidence<S>, S>,
    value: Value
  ): SetAdd<S, Value>;
  add(value: T): AnySetView | never {
    const root = insertNode(this.#root, value, this.#compare);

    return new OrderedSet<T>(construct, root, this.#compare, sizeOf(root), this.#indexable);
  }

  /**
   * Remove a value, returning a new set that shares untouched subtrees.
   *
   * For bounded finite numeric sets and single finite integer literals, the result tuple remains
   * exact; an absent value leaves the tuple unchanged. Dynamic values, unions, custom comparators
   * and widened sets keep a broad tuple type. Runs in O(log n) time and
   * allocates O(log n) new nodes; an absent value shares the original tree.
   *
   * @typeParam Value - Removed value type inferred from the argument.
   * @param value - Value to remove.
   * @returns A new set without equal values.
   */
  delete<S extends object, const Value extends SetItem<S>>(
    this: Checked<ViewEvidence<S>, S>,
    value: Value
  ): SetDelete<S, Value>;
  delete(value: T): AnySetView | never {
    const root = removeNode(this.#root, value, this.#compare);

    return new OrderedSet<T>(construct, root, this.#compare, sizeOf(root), this.#indexable);
  }

  /**
   * Combine this set with another set using the same comparator.
   *
   * For two bounded finite numeric sets, the result tuple is the exact sorted unique union when
   * within the 1,024-value budget; widened sets, custom comparators and overflow fall back to
   * `readonly T[]`. Throws a `TypeError` when the sets follow different orders.
   * Runs in O(m log(n / m + 1)) time for a smaller set of size `m` and larger set of size `n`,
   * sharing untouched subtrees with both inputs.
   *
   * @typeParam Other - Value tuple type of the other set.
   * @param other - Set to union with this set.
   * @returns A new set containing values present in either input.
   */
  union<S extends object, Other extends object>(
    this: Checked<ViewEvidence<S>, S>,
    other: Other & Checked<SetPairGuard<S, Other>, Other>
  ): SetCombined<S, Other, "union">;
  union(other: OrderedSet<T>): AnySetView | never {
    this.#assertSameCompare(other);
    const root = unionNodes(this.#root, other.#root, this.#compare);

    return new OrderedSet<T>(construct, root, this.#compare, sizeOf(root), this.#indexable);
  }

  /**
   * Keep only values present in both sets using the same comparator.
   *
   * For two bounded finite numeric sets, the result tuple is the exact sorted intersection.
   * Widened sets and custom comparators fall back to `readonly T[]`. Throws a `TypeError` when the
   * sets follow different orders. Known conflicts are compile errors. Runs in O(m log(n / m + 1)) time for a smaller
   * set of size `m` and larger set of size `n`, sharing untouched subtrees.
   *
   * @typeParam Other - Value tuple type of the other set.
   * @param other - Set to intersect with this set.
   * @returns A new set containing values present in both inputs.
   */
  intersection<S extends object, Other extends object>(
    this: Checked<ViewEvidence<S>, S>,
    other: Other & Checked<SetPairGuard<S, Other>, Other>
  ): SetCombined<S, Other, "intersection">;
  intersection(other: OrderedSet<T>): AnySetView | never {
    this.#assertSameCompare(other);
    const root = intersectNodes(this.#root, other.#root, this.#compare);

    return new OrderedSet<T>(construct, root, this.#compare, sizeOf(root), this.#indexable);
  }

  /**
   * Remove values present in another set using the same comparator.
   *
   * For two bounded finite numeric sets, the result tuple is the exact sorted difference.
   * Widened sets and custom comparators fall back to `readonly T[]`. Throws a `TypeError` when the
   * sets follow different orders. Known conflicts are compile errors. Runs in O(m log(n / m + 1)) time for a smaller
   * set of size `m` and larger set of size `n`, sharing subtrees where no values are removed.
   *
   * @typeParam Other - Value tuple type of the other set.
   * @param other - Set whose values are removed from this set.
   * @returns A new set containing values in this set but not in `other`.
   */
  difference<S extends object, Other extends object>(
    this: Checked<ViewEvidence<S>, S>,
    other: Other & Checked<SetPairGuard<S, Other>, Other>
  ): SetCombined<S, Other, "difference">;
  difference(other: OrderedSet<T>): AnySetView | never {
    this.#assertSameCompare(other);
    const root = differenceNodes(this.#root, other.#root, this.#compare);

    return new OrderedSet<T>(construct, root, this.#compare, sizeOf(root), this.#indexable);
  }

  /**
   * Return a frozen sorted snapshot of all values.
   *
   * Creates a fresh array, so mutating attempts cannot affect the set. Runs in O(n) time and
   * space.
   *
   * @returns A frozen readonly sorted array of the values.
   */
  toArray<S extends object>(this: Checked<ViewEvidence<S>, S>): SetValues<S>;
  toArray(): readonly T[] {
    const values: T[] = [];
    appendTo(values, this.#root);

    return Object.freeze(values);
  }

  /**
   * Iterate over values in ascending comparator order.
   *
   * The tree is immutable, so iterators remain valid for their lifetime. Consuming an iterator
   * takes O(n) time and O(h) stack space for tree height `h`; creating it is O(1).
   *
   * @returns A lazy ascending iterator over all values.
   */
  *[Symbol.iterator](): IterableIterator<T, undefined, unknown> {
    const stack: Branch<T>[] = [];
    let current = this.#root;

    for (;;) {
      while (current !== null) {
        stack.push(current);
        current = current.left;
      }

      const node = stack.pop();

      if (node === undefined) {
        return;
      }

      yield node.value;
      current = node.right;
    }
  }

  /**
   * Alias for `[Symbol.iterator]`.
   *
   * @returns A lazy ascending iterator over all values.
   */
  values(): IterableIterator<T, undefined, unknown> {
    return this[Symbol.iterator]();
  }

  #nearest(value: T, greater: boolean, inclusive: boolean): Branch<T> | null {
    let current = this.#root;
    let best: Branch<T> | null = null;

    while (current !== null) {
      const order = this.#compare(current.value, value);

      if (qualifiesByOrder(order, greater, inclusive)) {
        best = current;
        current = greater ? current.left : current.right;
      } else {
        current = greater ? current.right : current.left;
      }
    }

    return best;
  }

  #assertSameCompare(other: OrderedSet<T>): void {
    if (!isSameOrder(this.#compare, other.#compare)) {
      throw new TypeError("Cannot combine ordered sets with different comparators");
    }
  }
}
