import { read } from "../internal/array";
import type {
  Checked,
  IsOpenKey,
  IsUnion,
  IsUntyped,
  Meet,
  ViewEvidence,
  Writes,
} from "../types/literal";

/**
 * Keep a value only when its type names exactly one value. A wide type, a union, an object type or a
 * branded string can stand for several, so none of them proves that a given value is present.
 */
type CertainValue<Value> =
  true extends IsUnion<Value>
    ? never
    : [Value] extends [null | undefined]
      ? Value
      : [Value] extends [bigint | boolean | number | string]
        ? IsOpenKey<`${Value}`> extends true
          ? never
          : Value
        : never;

/** Each fixed slot holding one concrete literal proves that literal is present. */
type Guaranteed<Input extends readonly unknown[]> = number extends Input["length"]
  ? never
  : true extends IsUnion<Input>
    ? never
    : Extract<{ [Index in keyof Input]: CertainValue<Input[Index]> }[number], Input[number]>;

/** A known query cannot be absent; any other query, including any, can. */
type FindResult<Element, Known extends Element, Query> =
  IsUntyped<Query> extends true
    ? Element | undefined
    : [Query] extends [Known]
      ? Element
      : Element | undefined;

const token: unique symbol = Symbol("DisjointSet");

/** Evidence shared by every set and any view that keeps its evidence. */
interface DisjointSetView<T, Known extends T> {
  readonly "~evidence"?: readonly [T, (item: T) => T, (known: Known) => void];
}

/** What every possible set accepts. */
type SetItem<S> = Meet<S extends DisjointSetView<infer T, infer _Known> ? [T] : never>;

type SetFind<S, Query> =
  S extends DisjointSetView<infer T, infer Known> ? FindResult<T, Known, Query & T> : never;

/**
 * A mutable union-find over elements identified by SameValueZero equality, like `Map`.
 *
 * Elements are added once and never removed, so the `Known` evidence stays true. Union by size
 * with path halving makes every find or union amortized O(α(n)) time.
 *
 * @typeParam T - Element type. Invariant, so wider aliases cannot accept new elements.
 * @typeParam Known - Elements certainly present.
 */
export class DisjointSet<in out T, Known extends T = never> implements Iterable<T> {
  /** Phantom evidence, never set at runtime. A stronger `Known` claim is rejected. */
  declare readonly "~evidence"?: readonly [T, (item: T) => T, (known: Known) => void];
  /** Phantom write evidence, never set at runtime. */
  declare readonly "~writes"?: (item: T) => T;
  readonly #ids: Map<T, number> = new Map<T, number>();
  readonly #values: T[] = [];
  readonly #parents: number[] = [];
  readonly #sizes: number[] = [];
  #groups = 0;

  constructor(key: typeof token) {
    if (key !== token) {
      throw new TypeError("Use DisjointSet.of or DisjointSet.from");
    }
  }

  /**
   * Number of elements present.
   * @remarks Time O(1), Space O(1).
   */
  get size(): number {
    return this.#values.length;
  }

  /**
   * Number of groups.
   * @remarks Time O(1), Space O(1).
   */
  get count(): number {
    return this.#groups;
  }

  /**
   * Add one element as its own group if it is not already present.
   * @param value - Element to add.
   * @returns `true` when `value` was new.
   * @remarks Amortized time O(1), space O(1).
   */
  add(this: Writes<T>, value: T): boolean;
  add(value: T): boolean {
    if (this.#ids.get(value) !== undefined) {
      return false;
    }

    const id = this.#values.length;

    this.#ids.set(value, id);
    this.#values.push(value);
    this.#parents.push(id);
    this.#sizes.push(1);
    this.#groups += 1;

    return true;
  }

  /**
   * Test whether an element is present.
   * @param value - Element to look up.
   * @returns `true` when `value` is present.
   * @remarks Time O(1), Space O(1).
   */
  has(value: T): boolean {
    return this.#ids.has(value);
  }

  /** Return the group representative, typed without undefined for a known element. */
  find<S extends object, const Query extends SetItem<S>>(
    this: Checked<ViewEvidence<S>, S>,
    value: Query
  ): SetFind<S, Query>;
  find(value: T): T | undefined {
    const id = this.#ids.get(value);

    return id === undefined ? undefined : read(this.#values, this.#root(id));
  }

  /**
   * Merge the groups holding two present elements.
   * @param left - First present element.
   * @param right - Second present element.
   * @returns `true` when two different groups merged.
   * @throws RangeError when either element is absent.
   * @remarks Amortized time O(α(n)), space O(1).
   */
  union(this: Writes<T>, left: T, right: T): boolean;
  union(left: T, right: T): boolean {
    const leftId = this.#ids.get(left);
    const rightId = this.#ids.get(right);

    if (leftId === undefined || rightId === undefined) {
      throw new RangeError("Unknown element");
    }

    let leftRoot = this.#root(leftId);
    let rightRoot = this.#root(rightId);

    if (leftRoot === rightRoot) {
      return false;
    }

    if (read(this.#sizes, leftRoot) < read(this.#sizes, rightRoot)) {
      const swap = leftRoot;

      leftRoot = rightRoot;
      rightRoot = swap;
    }

    this.#parents[rightRoot] = leftRoot;
    this.#sizes[leftRoot] = read(this.#sizes, leftRoot) + read(this.#sizes, rightRoot);
    this.#groups -= 1;

    return true;
  }

  /**
   * Test whether two present elements share a group.
   * @param left - First element.
   * @param right - Second element.
   * @returns `false` when either element is absent.
   * @remarks Amortized time O(α(n)), space O(1).
   */
  connected(left: T, right: T): boolean {
    const leftId = this.#ids.get(left);
    const rightId = this.#ids.get(right);

    return (
      leftId !== undefined && rightId !== undefined && this.#root(leftId) === this.#root(rightId)
    );
  }

  /**
   * Count elements in a group.
   * @param value - Element to inspect.
   * @returns Zero when `value` is absent.
   * @remarks Amortized time O(α(n)), space O(1).
   */
  groupSize(value: T): number {
    const id = this.#ids.get(value);

    return id === undefined ? 0 : read(this.#sizes, this.#root(id));
  }

  /**
   * Return frozen groups in first-insertion order, with members in insertion order.
   * @returns Frozen arrays of elements.
   * @remarks Time O(n α(n)) amortized, space O(n).
   */
  groups(): readonly (readonly T[])[] {
    const byRoot = new Map<number, T[]>();

    for (let id = 0; id < this.#values.length; id += 1) {
      const root = this.#root(id);
      const value = read(this.#values, id);
      const group = byRoot.get(root);

      if (group === undefined) {
        byRoot.set(root, [value]);
      } else {
        group.push(value);
      }
    }

    return Object.freeze([...byRoot.values()].map((group) => Object.freeze(group)));
  }

  /**
   * Iterate all elements in insertion order.
   * @returns An iterator over live storage. Adding during iteration is unspecified.
   * @remarks Creating the iterator is O(1); consuming it is O(n) time and O(1) space.
   */
  [Symbol.iterator](): IterableIterator<T, undefined, unknown> {
    return this.#values[Symbol.iterator]();
  }

  /**
   * Build a set from literal items. Each becomes its own group.
   * @param items - Items to add in order.
   * @returns A set restricted to the literal union of `items`.
   * @remarks Time O(n) amortized, space O(n).
   */
  static of<const Items extends readonly unknown[]>(
    ...items: Items
  ): DisjointSet<Items[number], Guaranteed<Items>> {
    const set = new DisjointSet<Items[number], Guaranteed<Items>>(token);

    for (const item of items) {
      set.add(item);
    }

    return set;
  }

  /**
   * Build a set from an iterable in iteration order.
   * @param items - Source items.
   * @returns A set with an open element type.
   * @remarks Time O(n) amortized, space O(n).
   */
  static from<T>(items: Iterable<T>): DisjointSet<T> {
    const set = new DisjointSet<T>(token);

    for (const item of items) {
      set.add(item);
    }

    return set;
  }

  #root(id: number): number {
    let current = id;

    for (;;) {
      const parent = read(this.#parents, current);

      if (parent === current) {
        return current;
      }

      const grandparent = read(this.#parents, parent);

      this.#parents[current] = grandparent;
      current = grandparent;
    }
  }
}
