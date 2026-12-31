import { toItems } from "../internal/array";
import { cons, deepestFirst, nodeAt, reverse } from "../internal/sequence";
import type {
  Append,
  At,
  DropLast,
  Filled,
  ItemOf,
  LastItem,
  Occupied,
  ReadValue,
  Reversed,
  SequenceNode,
  Snapshot,
} from "../internal/sequence";
import type { Checked } from "../types/literal";

/** Distribute over alternatives so the removed value stays paired with its own remainder. */
type Removal<A extends readonly unknown[]> = A extends readonly []
  ? never
  : A extends readonly unknown[]
    ? readonly [LastItem<A>, Stack<DropLast<A>>]
    : never;

/** Tuples of each possible stack in a receiver union; the conditional distributes over a union. */
type ItemsIn<S> = S extends Stack<infer Items> ? Items : never;

type NarrowedStack<S> =
  S extends Stack<infer Items>
    ? [Occupied<Items, readonly [...ItemOf<Items>[], ItemOf<Items>]>] extends [never]
      ? never
      : Stack<Occupied<Items, readonly [...ItemOf<Items>[], ItemOf<Items>]>>
    : never;

const stackToken: unique symbol = Symbol("Stack");

interface StackChain<Value> {
  node?: SequenceNode<Value>;
}

/**
 * An immutable persistent last-in, first-out stack whose tuple type describes its contents from
 * bottom to top.
 *
 * `push`, `pop`, `peek` and `size` are O(1). Each node carries a skew-binary jump pointer
 * (Myers, 1983), so `at` is O(log n) time and O(1) space. `of` and `from` build `n` linked nodes
 * in O(n) time. Old stacks share their untouched tail nodes with newer stacks and are never
 * mutated. Every item counts toward `size`, including a stored `undefined`.
 */
export class Stack<Items extends readonly unknown[]> implements Iterable<ItemOf<Items>> {
  /**
   * Phantom tuple evidence, never set at runtime. Without it, TypeScript accepts an instance under
   * a stronger claim.
   */
  declare readonly "~evidence"?: Items;
  readonly #node: SequenceNode<ItemOf<Items>> | undefined;
  readonly #size: number;

  constructor(key: typeof stackToken, node: SequenceNode<ItemOf<Items>> | undefined, size: number) {
    if (key !== stackToken) {
      throw new TypeError("Stack instances must be created with Stack.of or Stack.from");
    }

    this.#node = node;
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

  /** Read in iteration order. Negative indices start at the end. O(log n) time and O(1) space. */
  at<S extends Stack<readonly unknown[]>, const I extends number>(
    this: S,
    index: I
  ): At<ItemsIn<S>, I>;
  at(index: number): ItemOf<Items> | undefined {
    const position = index < 0 ? this.#size + index : index;

    if (!Number.isInteger(index) || position < 0 || position >= this.#size) {
      return undefined;
    }

    return nodeAt(this.#node, this.#size - 1 - position);
  }

  /** Return a frozen snapshot in bottom-to-top order in O(n). */
  toArray<S extends Stack<readonly unknown[]>>(this: S): readonly [...ItemsIn<S>];
  toArray(): readonly ItemOf<Items>[] {
    return Object.freeze(this.#snapshot());
  }

  #snapshot(): ItemOf<Items>[] {
    const values: ItemOf<Items>[] = [];
    values.length = this.#size;
    let index = this.#size;
    let current = this.#node;

    while (current !== undefined) {
      index -= 1;
      values[index] = current.value;
      current = current.next;
    }

    return values;
  }

  /** Reverse all links in O(n), preserving this version. */
  reverse<S extends Stack<readonly unknown[]>>(this: S): Stack<Reversed<ItemsIn<S>>>;
  reverse(): Stack<Reversed<Items>> | Stack<readonly ItemOf<Items>[]> {
    return new Stack<readonly ItemOf<Items>[]>(stackToken, reverse(this.#node), this.#size);
  }

  /**
   * Add an item as the new top of the stack.
   * @param value - Item to place on top.
   * @returns A new stack sharing the previous nodes, with `value` appended to the tuple type.
   * @remarks Time O(1), Space O(1).
   */
  push<S extends Stack<readonly unknown[]>, const Value>(
    this: S,
    value: Value
  ): Stack<Append<ItemsIn<S>, Value>>;
  push<Value>(value: Value): Stack<readonly (ItemOf<Items> | Value)[]> {
    const node = cons<ItemOf<Items> | Value>(value, this.#node);

    return new Stack<readonly (ItemOf<Items> | Value)[]>(stackToken, node, this.#size + 1);
  }

  /**
   * Return the top item of a statically non-empty stack.
   * @returns The exact last tuple item.
   * @throws {RangeError} If an invalid empty stack reaches the implementation.
   * @remarks Time O(1), Space O(1). Empty stacks reject this call at compile time through `this`.
   */
  peek<S extends Stack<readonly unknown[]>>(
    this: Checked<
      Filled<ItemsIn<S>, "This stack may be empty. Check isNonEmpty() or use tryPeek().">,
      S
    >
  ): LastItem<ItemsIn<S>>;
  peek(): ItemOf<Items> {
    const node = this.#node;

    if (node === undefined) {
      throw new RangeError("Cannot peek an empty stack");
    }

    return node.value;
  }

  /**
   * Remove the top item from a statically non-empty stack.
   * @returns A pair of the removed exact last tuple item and the remaining stack.
   * @throws {RangeError} If an invalid empty stack reaches the implementation.
   * @remarks Time O(1), Space O(1). The remaining stack shares its nodes with this stack.
   */
  pop<S extends Stack<readonly unknown[]>>(
    this: Checked<
      Filled<ItemsIn<S>, "This stack may be empty. Check isNonEmpty() or use tryPop().">,
      S
    >
  ): Removal<ItemsIn<S>>;
  pop(): readonly [ItemOf<Items>, Stack<readonly ItemOf<Items>[]>] {
    const node = this.#node;

    if (node === undefined) {
      throw new RangeError("Cannot pop an empty stack");
    }

    return [node.value, this.#remainder(node.next)];
  }

  /** Narrow a stack whose length is unknown before direct access. */
  isNonEmpty<S extends Stack<readonly unknown[]>>(this: S): this is NarrowedStack<S>;
  isNonEmpty(): this is Stack<Occupied<Items, readonly [...ItemOf<Items>[], ItemOf<Items>]>> {
    return this.#size > 0;
  }

  /**
   * Return the top item without requiring a statically non-empty stack.
   * @returns The top item, or `undefined` when empty or when the top item itself is `undefined`.
   * @remarks Time O(1), Space O(1). Check `size` to distinguish an empty stack from a stored
   * `undefined` value.
   */
  tryPeek<S extends Stack<readonly unknown[]>>(
    this: S
  ): ReadValue<ItemsIn<S>, LastItem<ItemsIn<S>>>;
  tryPeek(): ItemOf<Items> | undefined {
    const node = this.#node;

    return node === undefined ? undefined : node.value;
  }

  /**
   * Remove the top item without requiring a statically non-empty stack.
   * @returns The removed item and remaining stack, or `undefined` only when empty. A stored `undefined` still produces a pair.
   * @remarks Time O(1), Space O(1).
   */
  tryPop<S extends Stack<readonly unknown[]>>(this: S): ReadValue<ItemsIn<S>, Removal<ItemsIn<S>>>;
  tryPop(): readonly [ItemOf<Items>, Stack<readonly ItemOf<Items>[]>] | undefined {
    const node = this.#node;

    if (node === undefined) {
      return undefined;
    }

    return [node.value, this.#remainder(node.next)];
  }

  /**
   * Iterate from the bottom of the stack to the top, matching tuple order.
   * @returns A lazy iterator over all stored items in bottom-to-top order.
   * @remarks The first item takes O(log n) time, a full pass O(n), and the buffer holds at most
   * 1,024 items. Iteration does not mutate the stack.
   */
  [Symbol.iterator](): IterableIterator<ItemOf<Items>, undefined, unknown> {
    return deepestFirst<ItemOf<Items>>(this.#node, this.#size);
  }

  /**
   * Build the empty stack with the known empty `readonly []` tuple type.
   * @returns An empty stack.
   * @remarks Time O(1), Space O(1). `peek` and `pop` are compile-time errors on its type.
   */
  static empty(): Stack<readonly []> {
    return new Stack<readonly []>(stackToken, undefined, 0);
  }

  /**
   * Build a stack from positional items, preserving literal values and readonly tuple shape.
   * @param items - Items from bottom to top.
   * @returns A stack with the exact `readonly` tuple type of `items`.
   * @remarks Time O(n), Space O(n).
   */
  static of<const Items extends readonly unknown[]>(...items: Items): Stack<Items> {
    const chain: StackChain<ItemOf<Items>> = {};

    for (const item of items) {
      chain.node = cons(item, chain.node);
    }

    return new Stack<Items>(stackToken, chain.node, items.length);
  }

  /**
   * Build a stack from an arbitrary iterable.
   * @param items - Items from bottom to top in iteration order.
   * @returns Fixed readonly tuple positions are preserved. For arbitrary iterables direct `peek`/`pop` are rejected because the
   * input length is unknown, and `tryPeek`/`tryPop` are available instead.
   * @remarks Time O(n), Space O(n).
   */
  static from<const A extends readonly unknown[]>(items: A): Stack<Snapshot<A>>;
  static from<T>(items: Iterable<T>): Stack<readonly T[]>;
  static from<T>(items: Iterable<T>): Stack<readonly T[]> {
    const chain: StackChain<T> = {};
    const values = toItems(items);

    for (const item of values) {
      chain.node = cons(item, chain.node);
    }

    return new Stack<readonly T[]>(stackToken, chain.node, values.length);
  }

  #remainder(node: SequenceNode<ItemOf<Items>> | undefined): Stack<readonly ItemOf<Items>[]> {
    return new Stack<readonly ItemOf<Items>[]>(stackToken, node, this.#size - 1);
  }
}
