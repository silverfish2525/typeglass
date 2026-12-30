import { read } from "../internal/array";
import {
  appendLeaf,
  buildRadix,
  iterateRadix,
  readLeaf,
  readRadix,
  setRadix,
  truncateRadix,
} from "../internal/radix";
import type { RadixTree } from "../internal/radix";
import type {
  Append,
  At,
  DropLast,
  Filled,
  ItemOf,
  LastItem,
  Occupied,
  ReadValue,
  Snapshot,
} from "../internal/sequence";
import type { CanonicalDigits, UnsignedIntegerLess } from "../types/integer";
import type { Checked, IsOpenKey, IsUnion, IsUntyped } from "../types/literal";

/** Distribute over alternatives so the removed value stays paired with its own remainder. */
type Removal<A extends readonly unknown[]> = A extends readonly []
  ? never
  : A extends readonly unknown[]
    ? readonly [LastItem<A>, List<DropLast<A>>]
    : never;

type BadIndex<I extends number> =
  IsUntyped<I> extends true
    ? false
    : number extends I
      ? false
      : `${I}` extends `-${string}` | `${string}.${string}` | `${string}e${string}`
        ? true
        : `${I}` extends `${bigint}`
          ? UnsignedIntegerLess<"9007199254740991", CanonicalDigits<`${I}`>> extends true
            ? true
            : false
          : true;

type FixedEmpty<A extends readonly unknown[]> =
  IsUntyped<A> extends true ? false : [A["length"]] extends [0] ? true : false;

type FitsLength<I extends number, Length extends number> = true extends (
  Length extends number
    ? UnsignedIntegerLess<CanonicalDigits<`${I}`>, CanonicalDigits<`${Length}`>> extends true
      ? true
      : false
    : never
)
  ? true
  : false;

type OutsideIndex<A extends readonly unknown[], I extends number> =
  IsUntyped<A> extends true
    ? false
    : number extends A["length"]
      ? false
      : true extends (
            I extends number ? (FitsLength<I, A["length"]> extends true ? false : true) : never
          )
        ? true
        : false;

type IsDynamicIndex<I extends number> =
  IsUntyped<I> extends true
    ? true
    : number extends I
      ? true
      : true extends IsOpenKey<`${I}`>
        ? true
        : false;

type InvalidWithIndex<A extends readonly unknown[], I extends number> =
  IsDynamicIndex<I> extends true
    ? FixedEmpty<A>
    : true extends BadIndex<I>
      ? true
      : OutsideIndex<A, I>;

type AnyInvalidWithIndex<
  A extends readonly unknown[],
  I extends number,
> = A extends readonly unknown[] ? (InvalidWithIndex<A, I> extends true ? true : false) : false;

type ValidWithIndex<A extends readonly unknown[], I extends number> =
  false extends AnyInvalidWithIndex<A, I>
    ? never
    : "List.with index must be a nonnegative integer inside the list size.";

type WidenAllSlots<A extends readonly unknown[], Value> = {
  readonly [K in keyof A]: A[K] | Value;
};

type WidenIndexedSlots<A extends readonly unknown[], I extends number, Value> = {
  readonly [K in keyof A]: K extends `${I}` ? A[K] | Value : A[K];
};

type ReplaceIndexedSlot<A extends readonly unknown[], I extends number, Value> = {
  readonly [K in keyof A]: K extends `${I}` ? Value : A[K];
};

type IsDynamicList<A extends readonly unknown[]> =
  IsUntyped<A> extends true ? true : number extends A["length"] ? true : false;

type WithValueMember<A extends readonly unknown[], I extends number, Value> =
  IsDynamicIndex<I> extends true
    ? WidenAllSlots<A, Value>
    : IsDynamicList<A> extends true
      ? WidenAllSlots<A, Value>
      : true extends IsUnion<I>
        ? WidenIndexedSlots<A, I, Value>
        : ReplaceIndexedSlot<A, I, Value>;

type WithValue<A extends readonly unknown[], I extends number, Value> = A extends readonly unknown[]
  ? WithValueMember<A, I, Value>
  : never;

type ItemsIn<S> = S extends List<infer Items extends readonly unknown[]> ? Items : never;

type NonEmptyList<S> =
  S extends List<infer Items extends readonly unknown[]>
    ? Items extends readonly []
      ? never
      : List<Occupied<Items, readonly [...ItemOf<Items>[], ItemOf<Items>]>>
    : never;

type ArrayOf<Items extends readonly unknown[]> = Items extends readonly unknown[]
  ? readonly [...Items]
  : never;

const listToken: unique symbol = Symbol("List");

/**
 * An immutable persistent random-access list whose tuple type describes its positions.
 *
 * Items live in a persistent 32-way radix tree plus a tail array of at most 32 items, so `push`,
 * `pop`, `tryPop` and `at(-1)` are O(1) amortized and `at`, `with` and `push` far into a large
 * list take O(log n) time. Old versions share unchanged tree nodes and are never mutated. Every
 * item counts toward `size`, including a stored `undefined`. Iteration is lazy in front-to-back
 * order and does not copy the list; iteration reads only this immutable version.
 */
export class List<Items extends readonly unknown[]> implements Iterable<ItemOf<Items>> {
  /**
   * Phantom tuple evidence, never set at runtime. Without it, TypeScript accepts an instance under
   * a stronger claim.
   */
  declare readonly "~evidence"?: Items;
  readonly #tree: RadixTree<ItemOf<Items>>;
  readonly #tail: readonly ItemOf<Items>[];
  readonly #size: number;

  constructor(
    key: typeof listToken,
    tree: RadixTree<ItemOf<Items>>,
    tail: readonly ItemOf<Items>[],
    size: number
  ) {
    if (key !== listToken) {
      throw new TypeError("List instances must be created with List.empty, List.of or List.from");
    }

    this.#tree = tree;
    this.#tail = tail;
    this.#size = size;
  }

  /**
   * Number of items stored, including stored `undefined` values.
   * @returns The exact tuple length for a fixed tuple, or the runtime count otherwise.
   * @remarks Time O(1), Space O(1).
   */
  get size(): Items["length"] {
    return this.#size;
  }

  /**
   * Read in iteration order. Negative indices start at the end.
   * @param index - Zero-based position, or a negative index from the end.
   * @returns The item at that position, or `undefined` when out of range.
   * @remarks Time O(1) for the tail and O(log n) inside the tree, Space O(1).
   */
  at<S extends List<readonly unknown[]>, const I extends number>(
    this: S,
    index: I
  ): At<ItemsIn<S>, I>;
  at(index: number): ItemOf<Items> | undefined {
    const position = index < 0 ? this.#size + index : index;

    if (!Number.isInteger(index) || position < 0 || position >= this.#size) {
      return undefined;
    }

    return this.#readAt(position);
  }

  /**
   * Return a new list with one slot replaced. Literal indices replace that slot's type; union and
   * dynamic indices widen every possible slot to the old or new value type.
   * @param index - Nonnegative index below the list size.
   * @param value - Replacement value.
   * @returns A new list with the same size.
   * @throws {RangeError} When the index is not an integer inside the list.
   * @remarks Time O(1) in the tail and O(log n) inside the tree, Space O(1) path copy.
   */
  with<S extends List<readonly unknown[]>, const I extends number, const Value>(
    this: S,
    index: Checked<ValidWithIndex<ItemsIn<S>, I>, I>,
    value: Value
  ): List<WithValue<ItemsIn<S>, I, Value>>;
  with<Value>(index: number, value: Value): List<readonly (ItemOf<Items> | Value)[]> {
    if (!Number.isInteger(index) || index < 0 || index >= this.#size) {
      throw new RangeError("List index out of range");
    }

    const prefix = this.#size - this.#tail.length;

    if (index < prefix) {
      const tree = setRadix<ItemOf<Items> | Value>(this.#tree, index, value);

      return new List<readonly (ItemOf<Items> | Value)[]>(listToken, tree, this.#tail, this.#size);
    }

    const tail: (ItemOf<Items> | Value)[] = [...this.#tail];
    tail[index - prefix] = value;

    return new List<readonly (ItemOf<Items> | Value)[]>(listToken, this.#tree, tail, this.#size);
  }

  /**
   * Append one item at the back of the list.
   * @param value - Item to append.
   * @returns A new list sharing the previous tree, with `value` appended to the tuple type.
   * @remarks Time O(1) amortized, Space O(1) amortized. Copies the tail array of at most 32
   * items, so an old version is never mutated.
   */
  push<S extends List<readonly unknown[]>, const Value>(
    this: S,
    value: Value
  ): List<Append<ItemsIn<S>, Value>>;
  push<Value>(value: Value): List<readonly (ItemOf<Items> | Value)[]> {
    if (this.#tail.length < 32) {
      const tail: (ItemOf<Items> | Value)[] = [...this.#tail, value];

      return new List<readonly (ItemOf<Items> | Value)[]>(
        listToken,
        this.#tree,
        tail,
        this.#size + 1
      );
    }

    const prefix = this.#size - this.#tail.length;
    const tree = appendLeaf<ItemOf<Items> | Value>(this.#tree, prefix, this.#tail);

    return new List<readonly (ItemOf<Items> | Value)[]>(listToken, tree, [value], this.#size + 1);
  }

  /**
   * Return the last item of a statically non-empty list.
   * @returns The exact last tuple item.
   * @throws {RangeError} If an invalid empty list reaches the implementation.
   * @remarks Time O(1), Space O(1). Empty lists reject this call at compile time through `this`.
   */
  pop<S extends List<readonly unknown[]>>(
    this: Checked<
      Filled<ItemsIn<S>, "This list may be empty. Check isNonEmpty() or use tryPop().">,
      S
    >
  ): Removal<ItemsIn<S>>;
  pop(): readonly [ItemOf<Items>, List<readonly ItemOf<Items>[]>] {
    const result = this.#removeLast();

    if (result === undefined) {
      throw new RangeError("Cannot pop an empty list");
    }

    return result;
  }

  /**
   * Remove the last item without requiring a statically non-empty list.
   * @returns The removed item and remaining list, or `undefined` only when empty. A stored
   * `undefined` still produces a pair.
   * @remarks Time O(1) amortized, Space O(1) amortized.
   */
  tryPop<S extends List<readonly unknown[]>>(this: S): ReadValue<ItemsIn<S>, Removal<ItemsIn<S>>>;
  tryPop(): readonly [ItemOf<Items>, List<readonly ItemOf<Items>[]>] | undefined {
    return this.#removeLast();
  }

  /** Narrow a list whose length is unknown before direct access. */
  isNonEmpty<S extends List<readonly unknown[]>>(this: S): this is NonEmptyList<S> {
    return this.#size > 0;
  }

  /**
   * Concatenate this list with an iterable in iteration order.
   * @param iterable - Items to append after this list's items.
   * @returns A new list containing this list's items followed by `iterable`'s items.
   * @remarks Time O(n + m), Space O(n + m).
   */
  concat<S extends List<readonly unknown[]>, Other>(
    this: S,
    iterable: Iterable<Other>
  ): List<readonly (ItemOf<ItemsIn<S>> | Other)[]>;
  concat<Other>(iterable: Iterable<Other>): List<readonly (ItemOf<Items> | Other)[]> {
    const values: (ItemOf<Items> | Other)[] = [];

    for (const item of this) {
      values.push(item);
    }

    for (const item of iterable) {
      values.push(item);
    }

    return List.#fromValues<readonly (ItemOf<Items> | Other)[]>(values);
  }

  /**
   * Return a slice of the list using the same bounds rules as `Array.prototype.slice`.
   * @param start - Inclusive start index; negative values count from the end.
   * @param end - Exclusive end index; negative values count from the end.
   * @returns A new list over the selected range.
   * @remarks Time O(k log n) for `k` selected items, Space O(k).
   */
  slice<S extends List<readonly unknown[]>>(
    this: S,
    start?: number,
    end?: number
  ): List<readonly ItemOf<ItemsIn<S>>[]>;
  slice(start = 0, end = this.#size): List<readonly ItemOf<Items>[]> {
    const length = this.#size;
    const from = normalizeIndex(start, length);
    const to = normalizeIndex(end, length);
    const values: ItemOf<Items>[] = [];

    for (let index = from; index < to; index += 1) {
      values.push(this.#readAt(index));
    }

    return List.#fromValues<readonly ItemOf<Items>[]>(values);
  }

  /**
   * Return a frozen snapshot in front-to-back order.
   * @returns A frozen array of every item in iteration order.
   * @remarks Time O(n), Space O(n).
   */
  toArray<S extends List<readonly unknown[]>>(this: S): ArrayOf<ItemsIn<S>>;
  toArray(): readonly ItemOf<Items>[] {
    const values: ItemOf<Items>[] = [];
    values.length = this.#size;
    let position = 0;
    const prefix = this.#size - this.#tail.length;

    for (const item of iterateRadix(this.#tree, prefix)) {
      values[position] = item;
      position += 1;
    }

    for (let index = 0; index < this.#tail.length; index += 1) {
      values[position] = read(this.#tail, index);
      position += 1;
    }

    return Object.freeze(values);
  }

  /**
   * Iterate from the front of the list to the back, matching tuple order.
   * @returns A lazy iterator over all stored items in front-to-back order.
   * @remarks Starting is O(1), a full pass is O(n), and iteration does not copy the list or
   * mutate it.
   */
  *[Symbol.iterator](): IterableIterator<ItemOf<Items>, undefined, unknown> {
    const prefix = this.#size - this.#tail.length;

    if (prefix > 0) {
      yield* iterateRadix(this.#tree, prefix);
    }

    for (let index = 0; index < this.#tail.length; index += 1) {
      yield read(this.#tail, index);
    }
  }

  /**
   * Build the empty list with the known empty `readonly []` tuple type.
   * @returns An empty list.
   * @remarks Time O(1), Space O(1). `pop` is a compile-time error on its type.
   */
  static empty(): List<readonly []> {
    return new List<readonly []>(listToken, buildRadix<ItemOf<readonly []>>([]), [], 0);
  }

  /**
   * Build a list from positional items, preserving literal values and readonly tuple shape.
   * @param items - Items from front to back.
   * @returns A list with the exact `readonly` tuple type of `items`.
   * @remarks Time O(n), Space O(n).
   */
  static of<const Items extends readonly unknown[]>(...items: Items): List<Items> {
    return List.#fromValues<Items>(items);
  }

  /**
   * Build a list from an arbitrary iterable.
   * @param items - Items from front to back in iteration order.
   * @returns Fixed readonly tuple positions are preserved. Arbitrary iterables keep their union
   * item type and widen their length.
   * @remarks Time O(n), Space O(n).
   */
  static from<const A extends readonly unknown[]>(items: A): List<Snapshot<A>>;
  static from<T>(items: Iterable<T>): List<readonly T[]>;
  static from<T>(items: Iterable<T>): List<readonly T[]> {
    return List.#fromValues<readonly T[]>([...items]);
  }

  static #fromValues<Items extends readonly unknown[]>(
    values: readonly ItemOf<Items>[]
  ): List<Items> {
    const size = values.length;
    const prefix = size === 0 ? 0 : Math.floor((size - 1) / 32) * 32;
    const tree = buildRadix<ItemOf<Items>>(values.slice(0, prefix));
    const tail = values.slice(prefix);

    return new List<Items>(listToken, tree, tail, size);
  }

  #readAt(position: number): ItemOf<Items> {
    const prefix = this.#size - this.#tail.length;

    if (position < prefix) {
      return readRadix(this.#tree, position);
    }

    return read(this.#tail, position - prefix);
  }

  #removeLast(): readonly [ItemOf<Items>, List<readonly ItemOf<Items>[]>] | undefined {
    if (this.#size === 0) {
      return undefined;
    }

    const tail = this.#tail;
    const lastIndex = tail.length - 1;
    const removed = read(tail, lastIndex);
    const prefix = this.#size - tail.length;

    if (tail.length > 1) {
      return [
        removed,
        new List<readonly ItemOf<Items>[]>(
          listToken,
          this.#tree,
          tail.slice(0, lastIndex),
          this.#size - 1
        ),
      ];
    }

    if (prefix === 0) {
      return [removed, new List<readonly ItemOf<Items>[]>(listToken, this.#tree, [], 0)];
    }

    const nextPrefix = prefix - 32;
    const nextTail = readLeaf(this.#tree, nextPrefix);
    const tree = truncateRadix(this.#tree, nextPrefix);

    return [removed, new List<readonly ItemOf<Items>[]>(listToken, tree, nextTail, this.#size - 1)];
  }
}

const normalizeIndex = (value: number, length: number): number => {
  if (Number.isNaN(value)) {
    return 0;
  }

  const integer = Math.trunc(value);

  if (integer < 0) {
    return Math.max(length + integer, 0);
  }

  return Math.min(integer, length);
};
