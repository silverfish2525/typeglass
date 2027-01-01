import type { Comparator } from "../comparator";
import { read } from "../internal/array";
import { requireRealOrder } from "../internal/natural-order";
import type { Writes } from "../types/literal";

const INDEX_MINIMUM_SIZE = 32;

class AvlNode<K, V> {
  key: K;
  value: V;
  left: AvlNode<K, V> | null = null;
  right: AvlNode<K, V> | null = null;
  parent: AvlNode<K, V> | null = null;
  height = 1;
  size = 1;

  constructor(key: K, value: V) {
    this.key = key;
    this.value = value;
  }
}

const heightOf = <K, V>(node: AvlNode<K, V> | null): number => (node === null ? 0 : node.height);

const sizeOf = <K, V>(node: AvlNode<K, V> | null): number => (node === null ? 0 : node.size);

const refreshNode = <K, V>(node: AvlNode<K, V>): void => {
  node.height = 1 + Math.max(heightOf(node.left), heightOf(node.right));
  node.size = 1 + sizeOf(node.left) + sizeOf(node.right);
};

const rightmost = <K, V>(node: AvlNode<K, V>): AvlNode<K, V> => {
  let current = node;

  while (current.right !== null) {
    current = current.right;
  }

  return current;
};

const linkBalanced = <K, V>(
  nodes: readonly AvlNode<K, V>[],
  start: number,
  end: number,
  parent: AvlNode<K, V> | null
): AvlNode<K, V> | null => {
  if (start >= end) {
    return null;
  }

  const middle = Math.floor((start + end) / 2);
  const node = read(nodes, middle);
  node.parent = parent;
  node.left = linkBalanced(nodes, start, middle, node);
  node.right = linkBalanced(nodes, middle + 1, end, node);
  refreshNode(node);

  return node;
};

/** Sort whole nodes. A native sort never passes a bare undefined key to the comparator. */
const buildTree = <K, V>(
  entries: Iterable<readonly [K, V]>,
  compare: Comparator<K>
): AvlNode<K, V> | null => {
  const nodes: AvlNode<K, V>[] = [];

  for (const entry of entries) {
    nodes.push(new AvlNode(entry[0], entry[1]));
  }

  nodes.sort((left, right) => compare(left.key, right.key));

  let count = 0;

  for (const node of nodes) {
    const previous = count === 0 ? undefined : read(nodes, count - 1);

    if (previous !== undefined && compare(previous.key, node.key) === 0) {
      // The stable sort keeps the first key and the last value, exactly as repeated set calls do.
      previous.value = node.value;
    } else {
      nodes[count] = node;
      count += 1;
    }
  }

  return linkBalanced(nodes, 0, count, null);
};

const iterate = function* <K, V, T>(
  root: AvlNode<K, V> | null,
  project: (node: AvlNode<K, V>) => T
): IterableIterator<T, undefined, unknown> {
  const stack: AvlNode<K, V>[] = [];
  let current = root;

  for (;;) {
    while (current !== null) {
      stack.push(current);
      current = current.left;
    }

    const node = stack.pop();

    if (node === undefined) {
      return;
    }

    yield project(node);
    current = node.right;
  }
};

const qualifiesByOrder = (order: number, greater: boolean, inclusive: boolean): boolean => {
  if (greater) {
    return inclusive ? order >= 0 : order > 0;
  }

  return inclusive ? order <= 0 : order < 0;
};

const entryOf = <K, V>(node: AvlNode<K, V> | null): readonly [K, V] | undefined => {
  if (node === null) {
    return undefined;
  }

  const entry: readonly [K, V] = [node.key, node.value];

  return entry;
};

const fillIndex = <K, V>(node: AvlNode<K, V> | null, index: Map<K, V>): void => {
  if (node !== null) {
    fillIndex(node.left, index);
    index.set(node.key, node.value);
    fillIndex(node.right, index);
  }
};

/**
 * A mutable ordered map backed by an AVL tree with subtree size counts.
 *
 * Keys are ordered by the supplied {@link Comparator}: the left key comes first when it compares
 * negative, zero means the keys are the same key, and a positive comparison puts the right key
 * first. The comparator must be deterministic and define a total order for the keys stored in the
 * map; inserting keys that compare inconsistently gives unspecified ordering and structure. A
 * given function must not change the collection while it runs.
 *
 * `set`, `delete`, `rank`, and `at` run in O(log n) time. For a built-in comparator, `get` and `has`
 * search the tree until their lookup count exceeds the current size, then use a hash index in O(1)
 * time. The index is built once at a minimum size of 32 entries, holds one hash entry per item, and
 * is dropped when writes since the last lookup exceed the size. `clear` runs in O(1) time, and
 * `size` reads the cached subtree count in O(1) time. Iteration happens in ascending key order.
 * Iterators are lazy and invalidated by mutation: changing the map while an iterator is active
 * gives unspecified results. Key equality is always `compare(key, other) === 0`, never JavaScript
 * `===`.
 *
 * @typeParam K - Key type. Invariant because keys are both accepted and yielded by the map.
 * @typeParam V - Value type. Invariant because values are both accepted and yielded by the map.
 */
export class MutableOrderedMap<in out K, in out V> implements Iterable<readonly [K, V]> {
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: [K, V]) => [K, V];
  readonly #compare: Comparator<K>;
  #root: AvlNode<K, V> | null = null;
  #last: AvlNode<K, V> | null = null;
  #index: Map<K, V> | undefined = undefined;
  #lookups = 0;
  #writes = 0;

  /**
   * Create an ordered map using `compare` for key ordering.
   *
   * Construction sorts `m` entries once and links them into a balanced tree: O(m log m)
   * comparisons, or O(m) when the entries are already sorted. Without `entries`, construction
   * takes O(1) time. When keys compare equal, the first key is kept and the last value wins,
   * matching repeated `set` calls.
   *
   * @param compare - Total order used for every key comparison.
   * @param entries - Optional initial entries, including readonly tuples.
   */
  constructor(compare: Comparator<K>, entries?: Iterable<readonly [K, V]>) {
    this.#compare = compare;

    if (!requireRealOrder(compare)) {
      this.#lookups = Number.NEGATIVE_INFINITY;
    }

    if (entries !== undefined) {
      this.#root = buildTree(entries, compare);

      if (this.#root !== null) {
        this.#last = rightmost(this.#root);
      }
    }
  }

  /**
   * Build an ordered map from entries and a comparator.
   *
   * Accepts mutable or readonly tuples. Construction sorts `m` entries once and links them into a
   * balanced tree in O(m log m) comparisons, or O(m) when already sorted. Equal keys keep the
   * first key and the last value.
   *
   * @typeParam K - Key type.
   * @typeParam V - Value type.
   * @param items - Entries to insert in iteration order.
   * @param compare - Total order used for every key comparison.
   * @returns A new map containing `items`.
   */
  static from<K, V>(
    items: Iterable<readonly [K, V]>,
    compare: Comparator<K>
  ): MutableOrderedMap<K, V> {
    return new MutableOrderedMap(compare, items);
  }

  /**
   * Number of entries in the map.
   *
   * Reads the root subtree count in O(1) time.
   *
   * @returns The entry count.
   */
  get size(): number {
    return sizeOf(this.#root);
  }

  /**
   * Remove every entry.
   *
   * Runs in O(1) time, drops the hash index, and invalidates active iterators.
   */
  clear(): void {
    this.#root = null;
    this.#last = null;
    this.#index = undefined;
    this.#writes = 0;

    if (this.#lookups > Number.NEGATIVE_INFINITY) {
      this.#lookups = 0;
    }
  }

  /**
   * Test whether a key is present using the map's comparator.
   *
   * Runs in O(log n) time, or in O(1) time once the hash index exists. For a built-in comparator,
   * the first lookup that pushes tree lookups past the current size (at least 32 entries) builds
   * the index, which costs one hash entry per item.
   *
   * @param key - Key to look up.
   * @returns `true` when a key comparing equal is present.
   */
  has(key: K): boolean {
    const index = this.#index;

    if (index !== undefined) {
      this.#writes = 0;

      return index.has(key);
    }

    if (this.#writes !== 0) {
      this.#writes = 0;
    }

    this.#lookups += 1;

    if (this.#lookups > INDEX_MINIMUM_SIZE) {
      this.#checkLookups();
    }

    return this.#findNode(key) !== null;
  }

  /**
   * Look up the value stored for a key using the map's comparator.
   *
   * Runs in O(log n) time, or in O(1) time once the hash index exists. A stored `undefined` and a
   * missing key both return `undefined`; use {@link MutableOrderedMap.has} to distinguish them.
   *
   * @param key - Key to look up.
   * @returns The stored value, or `undefined` when the key is absent.
   */
  get(key: K): V | undefined {
    const index = this.#index;

    if (index !== undefined) {
      this.#writes = 0;

      return index.get(key);
    }

    if (this.#writes !== 0) {
      this.#writes = 0;
    }

    this.#lookups += 1;

    if (this.#lookups > INDEX_MINIMUM_SIZE) {
      this.#checkLookups();
    }

    const node = this.#findNode(key);

    if (node === null) {
      return undefined;
    }

    return node.value;
  }

  /**
   * Insert a key and value, or overwrite the value of an equal key.
   *
   * Runs in O(log n) time and restores tree balance with rotations. Existing key identity is kept
   * when an equal key already exists. The hash index, when present, is updated after the tree.
   *
   * @param key - Key to insert or find.
   * @param value - Value to store.
   * @returns This map, for chaining.
   */
  set(this: Writes<[K, V]>, key: K, value: V): this;
  set(key: K, value: V): this {
    const compare = this.#compare;
    const last = this.#last;

    if (last === null) {
      const node = new AvlNode(key, value);
      this.#root = node;
      this.#last = node;
    } else {
      const order = compare(key, last.key);

      if (order === 0) {
        last.value = value;
      } else if (order > 0) {
        const node = new AvlNode(key, value);
        node.parent = last;
        last.right = node;
        this.#last = node;
        this.#rebalanceUp(last, 1);
      } else {
        this.#insertFromRoot(key, value);
      }
    }

    if (this.#index !== undefined) {
      this.#index.set(key, value);
    }

    this.#noteWrite();

    return this;
  }

  /**
   * Remove a key and its value.
   *
   * Runs in O(log n) time and restores tree balance with rotations. When the hash index exists and
   * lacks the key, returns `false` without searching the tree.
   *
   * @param key - Key to remove.
   * @returns `true` when a key was removed, `false` when it was absent.
   */
  delete(key: K): boolean {
    const index = this.#index;

    if (index !== undefined && !index.has(key)) {
      return false;
    }

    const target = this.#findNode(key);

    if (target === null) {
      return false;
    }

    if (target.left !== null && target.right !== null) {
      this.#replaceNode(target, target.left, target.right);
    } else {
      const { parent } = target;

      if (target === this.#last) {
        this.#last = target.left === null ? parent : rightmost(target.left);
      }

      this.#replaceChild(target, target.left ?? target.right);
      this.#rebalanceUp(parent, -1);
    }

    if (index !== undefined) {
      index.delete(key);
    }

    this.#noteWrite();

    return true;
  }

  /**
   * Read the entry with the smallest key.
   *
   * Runs in O(log n) time by following left children from the root.
   *
   * @returns The first readonly entry, or `undefined` when the map is empty.
   */
  first(): readonly [K, V] | undefined {
    let current = this.#root;

    while (current !== null && current.left !== null) {
      current = current.left;
    }

    return entryOf(current);
  }

  /**
   * Read the entry with the largest key.
   *
   * Runs in O(1) time using the cached highest node.
   *
   * @returns The last readonly entry, or `undefined` when the map is empty.
   */
  last(): readonly [K, V] | undefined {
    return entryOf(this.#last);
  }

  /**
   * Find the first entry whose key is greater than or equal to `key`.
   *
   * Runs in O(log n) time with one comparator call per tree level and does not touch the hash
   * index. Order follows the map's comparator, so a reversed comparator searches in reverse.
   *
   * @param key - Lower key bound.
   * @returns The first matching readonly entry, or `undefined` when none qualifies.
   */
  lowerBound(key: K): readonly [K, V] | undefined {
    return entryOf(this.#search(key, true, true));
  }

  /**
   * Find the first entry whose key is strictly greater than `key`.
   *
   * Runs in O(log n) time with one comparator call per tree level and does not touch the hash
   * index.
   *
   * @param key - Exclusive lower key bound.
   * @returns The first matching readonly entry, or `undefined` when none qualifies.
   */
  upperBound(key: K): readonly [K, V] | undefined {
    return entryOf(this.#search(key, true, false));
  }

  /**
   * Find the last entry whose key is less than or equal to `key`.
   *
   * Runs in O(log n) time with one comparator call per tree level and does not touch the hash
   * index.
   *
   * @param key - Inclusive upper key bound.
   * @returns The last matching readonly entry, or `undefined` when none qualifies.
   */
  floor(key: K): readonly [K, V] | undefined {
    return entryOf(this.#search(key, false, true));
  }

  /**
   * Find the last entry whose key is strictly less than `key`.
   *
   * Runs in O(log n) time with one comparator call per tree level and does not touch the hash
   * index.
   *
   * @param key - Exclusive upper key bound.
   * @returns The last matching readonly entry, or `undefined` when none qualifies.
   */
  lower(key: K): readonly [K, V] | undefined {
    return entryOf(this.#search(key, false, false));
  }

  /**
   * Iterate lazily over entries in ascending key order.
   *
   * Each step allocates a readonly `[key, value]` tuple. The iterator walks the tree with an
   * explicit stack, taking O(h) memory for tree height h and O(1) amortized time per entry.
   * Mutating the map during iteration gives unspecified results.
   *
   * @returns A lazy ascending iterator of readonly entries.
   */
  [Symbol.iterator](): IterableIterator<readonly [K, V], undefined, unknown> {
    return iterate(this.#root, (node): readonly [K, V] => [node.key, node.value]);
  }

  /**
   * Return the same lazy ascending entry iterator as `[Symbol.iterator]`.
   *
   * @returns A lazy ascending iterator of readonly entries.
   */
  sorted(): IterableIterator<readonly [K, V], undefined, unknown> {
    return this[Symbol.iterator]();
  }

  /**
   * Return the same lazy ascending entry iterator as `[Symbol.iterator]`.
   *
   * @returns A lazy ascending iterator of readonly entries.
   */
  entries(): IterableIterator<readonly [K, V], undefined, unknown> {
    return this[Symbol.iterator]();
  }

  /**
   * Iterate lazily over keys in ascending order.
   *
   * Mutating the map during iteration gives unspecified results.
   *
   * @returns A lazy ascending iterator of keys.
   */
  keys(): IterableIterator<K, undefined, unknown> {
    return iterate(this.#root, (node) => node.key);
  }

  /**
   * Iterate lazily over values in ascending key order.
   *
   * Mutating the map during iteration gives unspecified results.
   *
   * @returns A lazy ascending iterator of values.
   */
  values(): IterableIterator<V, undefined, unknown> {
    return iterate(this.#root, (node) => node.value);
  }

  /**
   * Count keys strictly less than a key, which is its lower-bound insertion index.
   *
   * Runs in O(log n) time. When an equal key exists, returns that key's zero-based sorted index.
   *
   * @param key - Key whose lower bound to compute.
   * @returns The number of keys comparing less than `key`.
   */
  rank(key: K): number {
    let current = this.#root;
    let count = 0;

    while (current !== null) {
      const order = this.#compare(key, current.key);

      if (order <= 0) {
        current = current.left;
      } else {
        count += 1 + sizeOf(current.left);
        current = current.right;
      }
    }

    return count;
  }

  /**
   * Read the entry at a zero-based sorted index.
   *
   * Runs in O(log n) time using subtree counts. Negative, fractional, and out-of-range indexes
   * return `undefined`.
   *
   * @param index - Zero-based position in ascending key order.
   * @returns The readonly entry at `index`, or `undefined` when out of range.
   */
  at(index: number): readonly [K, V] | undefined {
    if (!Number.isInteger(index) || index < 0 || index >= this.size) {
      return undefined;
    }

    let current = this.#root;
    let remaining = index;

    while (current !== null) {
      const leftSize = sizeOf(current.left);

      if (remaining < leftSize) {
        current = current.left;
      } else if (remaining === leftSize) {
        const entry: readonly [K, V] = [current.key, current.value];

        return entry;
      } else {
        remaining -= leftSize + 1;
        current = current.right;
      }
    }

    return undefined;
  }

  /**
   * Lazily iterate over entries whose keys lie in the lower-inclusive, upper-exclusive range
   * `[lower, upper)`.
   *
   * Seeks to the lower bound in O(log n) time, then yields at most `k` entries in O(log n + k)
   * total time with O(h) stack memory. Returns an empty iterator when `lower >= upper`. Bounds are
   * compared with the map's comparator; keys equal to `lower` are included and keys equal to
   * `upper` are excluded. Mutating the map during iteration gives unspecified results.
   *
   * @param lower - Inclusive lower key bound.
   * @param upper - Exclusive upper key bound.
   * @returns A lazy ascending iterator of readonly entries in the range.
   */
  *range(lower: K, upper: K): IterableIterator<readonly [K, V], undefined, unknown> {
    if (this.#compare(lower, upper) >= 0) {
      return;
    }

    const stack: AvlNode<K, V>[] = [];
    let current = this.#root;

    while (current !== null) {
      if (this.#compare(current.key, lower) >= 0) {
        stack.push(current);
        current = current.left;
      } else {
        current = current.right;
      }
    }

    for (;;) {
      const node = stack.pop();

      if (node === undefined) {
        return;
      }

      if (this.#compare(node.key, upper) >= 0) {
        return;
      }

      const entry: readonly [K, V] = [node.key, node.value];

      yield entry;

      let next = node.right;

      while (next !== null) {
        stack.push(next);
        next = next.left;
      }
    }
  }

  #search(key: K, greater: boolean, inclusive: boolean): AvlNode<K, V> | null {
    let current = this.#root;
    let best: AvlNode<K, V> | null = null;

    while (current !== null) {
      const order = this.#compare(current.key, key);

      if (qualifiesByOrder(order, greater, inclusive)) {
        best = current;
        current = greater ? current.left : current.right;
      } else {
        current = greater ? current.right : current.left;
      }
    }

    return best;
  }

  #findNode(key: K): AvlNode<K, V> | null {
    let current = this.#root;

    while (current !== null) {
      const order = this.#compare(key, current.key);

      if (order === 0) {
        return current;
      }

      current = order < 0 ? current.left : current.right;
    }

    return null;
  }

  #insertFromRoot(key: K, value: V): void {
    const compare = this.#compare;
    let current = this.#root;

    while (current !== null) {
      const order = compare(key, current.key);

      if (order === 0) {
        current.value = value;

        return;
      }

      const next = order < 0 ? current.left : current.right;

      if (next === null) {
        const node = new AvlNode(key, value);
        node.parent = current;

        if (order < 0) {
          current.left = node;
        } else {
          current.right = node;
        }

        this.#rebalanceUp(current, 1);

        return;
      }

      current = next;
    }
  }

  #replaceChild(node: AvlNode<K, V>, replacement: AvlNode<K, V> | null): void {
    const { parent } = node;

    if (replacement !== null) {
      replacement.parent = parent;
    }

    if (parent === null) {
      this.#root = replacement;
    } else if (parent.left === node) {
      parent.left = replacement;
    } else {
      parent.right = replacement;
    }
  }

  #rotateLeft(node: AvlNode<K, V>): AvlNode<K, V> {
    const pivot = node.right;

    if (pivot === null) {
      return node;
    }

    const inner = pivot.left;
    node.right = inner;

    if (inner !== null) {
      inner.parent = node;
    }

    this.#replaceChild(node, pivot);
    pivot.left = node;
    node.parent = pivot;
    refreshNode(node);
    refreshNode(pivot);

    return pivot;
  }

  #rotateRight(node: AvlNode<K, V>): AvlNode<K, V> {
    const pivot = node.left;

    if (pivot === null) {
      return node;
    }

    const inner = pivot.right;
    node.left = inner;

    if (inner !== null) {
      inner.parent = node;
    }

    this.#replaceChild(node, pivot);
    pivot.right = node;
    node.parent = pivot;
    refreshNode(node);
    refreshNode(pivot);

    return pivot;
  }

  #fixBalance(node: AvlNode<K, V>, balance: number): AvlNode<K, V> {
    if (balance > 1) {
      const { left } = node;

      if (left !== null && heightOf(left.left) < heightOf(left.right)) {
        this.#rotateLeft(left);
      }

      return this.#rotateRight(node);
    }

    const { right } = node;

    if (right !== null && heightOf(right.right) < heightOf(right.left)) {
      this.#rotateRight(right);
    }

    return this.#rotateLeft(node);
  }

  #rebalanceUp(start: AvlNode<K, V> | null, delta: 1 | -1): void {
    let node = start;

    while (node !== null) {
      node.size += delta;
      const oldHeight = node.height;
      const balance = heightOf(node.left) - heightOf(node.right);
      let current: AvlNode<K, V> = node;

      if (balance > 1 || balance < -1) {
        current = this.#fixBalance(node, balance);
      } else {
        node.height = 1 + Math.max(heightOf(node.left), heightOf(node.right));
      }

      node = current.parent;

      if (current.height === oldHeight) {
        break;
      }
    }

    while (node !== null) {
      node.size += delta;
      node = node.parent;
    }
  }

  #replaceNode(target: AvlNode<K, V>, left: AvlNode<K, V>, right: AvlNode<K, V>): void {
    let successor = right;
    let successorParent = target;

    while (successor.left !== null) {
      successorParent = successor;
      successor = successor.left;
    }

    const successorRight = successor.right;

    if (successorParent === target) {
      target.right = successorRight;
    } else {
      successorParent.left = successorRight;

      if (successorRight !== null) {
        successorRight.parent = successorParent;
      }
    }

    const start = successorParent === target ? successor : successorParent;

    this.#replaceChild(target, successor);
    successor.left = left;
    left.parent = successor;
    successor.right = target.right;

    if (successor.right !== null) {
      successor.right.parent = successor;
    }

    successor.height = target.height;
    successor.size = target.size;
    this.#rebalanceUp(start, -1);
  }

  #buildIndex(): Map<K, V> {
    const index = new Map<K, V>();

    fillIndex(this.#root, index);

    return index;
  }

  #checkLookups(): void {
    const size = sizeOf(this.#root);

    if (this.#lookups > size && size >= INDEX_MINIMUM_SIZE) {
      this.#index = this.#buildIndex();
      this.#lookups = 0;
    }
  }

  #noteWrite(): void {
    if (this.#lookups === Number.NEGATIVE_INFINITY) {
      return;
    }

    if (this.#index === undefined && this.#lookups === 0) {
      return;
    }

    this.#writes += 1;

    if (this.#writes > this.size) {
      this.#index = undefined;
      this.#lookups = 0;
      this.#writes = 0;
    }
  }
}
