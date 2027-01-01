import { read, toItems } from "../internal/array";
import { cons, nodeAt } from "../internal/sequence";
import type {
  Append,
  At,
  DropFirst,
  Filled,
  FirstItem,
  ItemOf,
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
    ? readonly [FirstItem<A>, Queue<DropFirst<A>>]
    : never;

/** Tuples of each possible queue in a receiver union; the conditional distributes over a union. */
type ItemsIn<S> = S extends Queue<infer Items> ? Items : never;

type NarrowedQueue<S> =
  S extends Queue<infer Items>
    ? [Occupied<Items, readonly [ItemOf<Items>, ...ItemOf<Items>[]]>] extends [never]
      ? never
      : Queue<Occupied<Items, readonly [ItemOf<Items>, ...ItemOf<Items>[]]>>
    : never;

/** A larger ratio moves items less often, but leaves fewer removals to pay for each move. */
const MAX_RATIO = 32;

const queueToken: unique symbol = Symbol("Queue");

interface ChainBuild<Value> {
  head?: SequenceNode<Value>;
}

const chainOf = <Value>(items: readonly Value[]): SequenceNode<Value> | undefined => {
  const chain: ChainBuild<Value> = {};

  for (let index = items.length - 1; index >= 0; index -= 1) {
    chain.head = cons(read(items, index), chain.head);
  }

  return chain.head;
};

const dropNode = <Value>(head: SequenceNode<Value>, offset: number): SequenceNode<Value> => {
  const target = head.size - offset;
  let node = head;

  while (node.size > target) {
    const { jump, next } = node;

    if (jump !== undefined && jump.size >= target) {
      node = jump;
    } else if (next === undefined) {
      return node;
    } else {
      node = next;
    }
  }

  return node;
};

const reverseSlice = <Value>(node: SequenceNode<Value>, length: number): SequenceNode<Value> => {
  if (length === 1) {
    return node;
  }

  let head = cons(node.value);
  let current = node.next;
  let remaining = length - 1;

  while (current !== undefined && remaining > 0) {
    head = cons(current.value, head);
    current = current.next;
    remaining -= 1;
  }

  return head;
};

/** Copy the first `length` items of a chain onto another chain. */
const prependSlice = <Value>(
  node: SequenceNode<Value> | undefined,
  length: number,
  tail: SequenceNode<Value>
): SequenceNode<Value> => {
  const values: Value[] = [];
  let current = node;

  while (current !== undefined && values.length < length) {
    values.push(current.value);
    current = current.next;
  }

  let head = tail;

  for (let index = values.length - 1; index >= 0; index -= 1) {
    head = cons(read(values, index), head);
  }

  return head;
};

/**
 * An immutable persistent first-in, first-out queue whose tuple type describes its contents from
 * front to back.
 *
 * The queue keeps a front chain and a back chain in reverse order, both with jump pointers.
 * `enqueue` and `reverse` take O(1), `at` O(log n), `toArray` and iteration O(n). A removal takes
 * O(1) amortized from either end, because it moves half of the back over before the front runs out. Every version that starts from the same old one shares that move. Only versions created
 * exactly at the point where it becomes due repeat it. Every item counts toward `size`, including
 * stored `undefined`.
 */
export class Queue<Items extends readonly unknown[]> implements Iterable<ItemOf<Items>> {
  declare readonly "~evidence"?: Items;
  readonly #front: SequenceNode<ItemOf<Items>> | undefined;
  readonly #frontSize: number;
  readonly #back: SequenceNode<ItemOf<Items>> | undefined;
  readonly #backSize: number;
  /** This queue with its items moved between the two chains, once an operation needed that. */
  #memo: Queue<readonly ItemOf<Items>[]> | undefined;

  constructor(
    key: typeof queueToken,
    front: SequenceNode<ItemOf<Items>> | undefined,
    frontSize: number,
    back: SequenceNode<ItemOf<Items>> | undefined,
    backSize: number
  ) {
    if (key !== queueToken) {
      throw new TypeError("Queue instances must be created with Queue.of or Queue.from");
    }

    this.#front = front;
    this.#frontSize = frontSize;
    this.#back = back;
    this.#backSize = backSize;
  }

  /**
   * Number of items stored, including stored `undefined` values.
   * @returns The exact tuple length for a fixed tuple, or the runtime count otherwise.
   * @remarks Time O(1), Space O(1).
   */
  get size(): Items["length"] {
    return this.#frontSize + this.#backSize;
  }

  /**
   * Read in iteration order. Negative indices start at the end.
   * @param index - Zero-based position, or a negative index from the end.
   * @returns The item at that position, or `undefined` when out of range.
   * @remarks Time O(log n), Space O(1).
   */
  at<S extends Queue<readonly unknown[]>, const I extends number>(
    this: S,
    index: I
  ): At<ItemsIn<S>, I>;
  at(index: number): ItemOf<Items> | undefined {
    const total = this.#frontSize + this.#backSize;
    const position = index < 0 ? total + index : index;

    if (!Number.isInteger(index) || position < 0 || position >= total) {
      return undefined;
    }

    if (position < this.#frontSize) {
      return nodeAt(this.#front, position);
    }

    return nodeAt(this.#back, this.#backSize - 1 - (position - this.#frontSize));
  }

  /**
   * Return a frozen FIFO snapshot.
   * @returns A frozen array of every item from front to back.
   * @remarks Time O(n), Space O(n).
   */
  toArray<S extends Queue<readonly unknown[]>>(this: S): readonly [...ItemsIn<S>];
  toArray(): readonly ItemOf<Items>[] {
    const total = this.#frontSize + this.#backSize;
    const values: ItemOf<Items>[] = [];
    values.length = total;
    let position = 0;
    let node = this.#front;
    let remaining = this.#frontSize;

    while (node !== undefined && remaining > 0) {
      values[position] = node.value;
      position += 1;
      node = node.next;
      remaining -= 1;
    }

    let end = total;

    node = this.#back;
    remaining = this.#backSize;

    while (node !== undefined && remaining > 0) {
      end -= 1;
      values[end] = node.value;
      node = node.next;
      remaining -= 1;
    }

    return Object.freeze(values);
  }

  /**
   * Reverse the queue.
   * @returns A new queue with the same items in reverse order.
   * @remarks Time O(1), Space O(1). Swaps the front and back slices by reference.
   */
  reverse<S extends Queue<readonly unknown[]>>(this: S): Queue<Reversed<ItemsIn<S>>>;
  reverse(): Queue<Reversed<Items>> | Queue<readonly ItemOf<Items>[]> {
    return new Queue<readonly ItemOf<Items>[]>(
      queueToken,
      this.#back,
      this.#backSize,
      this.#front,
      this.#frontSize
    );
  }

  /**
   * Add an item to the back of the queue.
   * @param value - Item to enqueue.
   * @returns A new queue with `value` appended to the tuple type.
   * @remarks Time O(1) amortized, Space O(1) amortized. Rebalances first when the back size is
   * greater than 32 * (front size + 1).
   */
  enqueue<S extends Queue<readonly unknown[]>, const Value>(
    this: S,
    value: Value
  ): Queue<Append<ItemsIn<S>, Value>>;
  enqueue<Value>(value: Value): Queue<readonly (ItemOf<Items> | Value)[]> {
    const back = this.#back;
    const source = back !== undefined && this.#isLopsided() ? this.#moveHalf(back) : this;

    if (source.#frontSize + source.#backSize === 0) {
      return new Queue<readonly (ItemOf<Items> | Value)[]>(
        queueToken,
        cons<ItemOf<Items> | Value>(value),
        1,
        undefined,
        0
      );
    }

    return new Queue<readonly (ItemOf<Items> | Value)[]>(
      queueToken,
      source.#front,
      source.#frontSize,
      cons<ItemOf<Items> | Value>(value, source.#back),
      source.#backSize + 1
    );
  }

  /**
   * Return the front item of a statically non-empty queue.
   * @returns The exact first tuple item.
   * @throws {RangeError} If an invalid empty queue reaches the implementation.
   * @remarks Time O(1) when the front slice holds an item. When the front is empty, as after
   * `reverse()`, a non-empty queue reads the oldest item from the back chain in O(log n) time.
   * Repeated peeks repeat that walk without moving items or caching the result.
   */
  peek<S extends Queue<readonly unknown[]>>(
    this: Checked<
      Filled<ItemsIn<S>, "This queue may be empty. Check isNonEmpty() or use tryPeek().">,
      S
    >
  ): FirstItem<ItemsIn<S>>;
  peek(): ItemOf<Items> {
    const value = this.tryPeek();

    if (value === undefined && this.size === 0) {
      throw new RangeError("Cannot peek an empty queue");
    }

    return value;
  }

  /**
   * Remove the front item from a statically non-empty queue.
   * @returns A pair of the removed exact first tuple item and the remaining queue.
   * @throws {RangeError} If an invalid empty queue reaches the implementation.
   * @remarks Time O(1) amortized even when an old version is reused. A reused version pays for
   * moving items once.
   */
  dequeue<S extends Queue<readonly unknown[]>>(
    this: Checked<
      Filled<ItemsIn<S>, "This queue may be empty. Check isNonEmpty() or use tryDequeue().">,
      S
    >
  ): Removal<ItemsIn<S>>;
  dequeue(): readonly [ItemOf<Items>, Queue<readonly ItemOf<Items>[]>] {
    const result = this.#removeFront();

    if (result === undefined) {
      throw new RangeError("Cannot dequeue an empty queue");
    }

    return result;
  }

  /** Narrow a queue whose length is unknown before direct access. */
  isNonEmpty<S extends Queue<readonly unknown[]>>(this: S): this is NarrowedQueue<S>;
  isNonEmpty(): this is Queue<Occupied<Items, readonly [ItemOf<Items>, ...ItemOf<Items>[]]>> {
    return this.#frontSize + this.#backSize > 0;
  }

  /**
   * Return the front item without requiring a statically non-empty queue.
   * @returns The front item, or `undefined` when empty or when the front item itself is
   * `undefined`; check `size` to distinguish the two cases.
   * @remarks Time O(1) when the front slice holds an item. When the front is empty, as after
   * `reverse()`, a non-empty queue reads the oldest item from the back chain in O(log n) time.
   * Repeated peeks repeat that walk without moving items or caching the result.
   */
  tryPeek<S extends Queue<readonly unknown[]>>(
    this: S
  ): ReadValue<ItemsIn<S>, FirstItem<ItemsIn<S>>>;
  tryPeek(): ItemOf<Items> | undefined {
    if (this.#frontSize > 0) {
      return this.#front?.value;
    }

    // The oldest item is the deepest one of the back chain.
    return nodeAt(this.#back, this.#backSize - 1);
  }

  /**
   * Remove the front item without requiring a statically non-empty queue.
   * @returns The removed item and remaining queue, or `undefined` only when empty. A stored
   * `undefined` still produces a pair.
   * @remarks Time O(1) amortized even for reused old versions. A reused version pays for
   * moving items once.
   */
  tryDequeue<S extends Queue<readonly unknown[]>>(
    this: S
  ): ReadValue<ItemsIn<S>, Removal<ItemsIn<S>>>;
  tryDequeue(): readonly [ItemOf<Items>, Queue<readonly ItemOf<Items>[]>] | undefined {
    return this.#removeFront();
  }

  /**
   * Iterate from the front of the queue to the back, matching tuple order.
   * @returns A lazy iterator over all stored items in FIFO order.
   * @remarks The front part streams without allocation. A back part, if any, is copied once when the
   * iterator reaches it, in O(n) time and space. Iteration does not mutate the queue.
   */
  *[Symbol.iterator](): IterableIterator<ItemOf<Items>, undefined, unknown> {
    const total = this.#frontSize + this.#backSize;
    let node = this.#front;
    let remaining = this.#frontSize;

    while (node !== undefined && remaining > 0) {
      yield node.value;
      node = node.next;
      remaining -= 1;
    }

    if (this.#frontSize === total) {
      return;
    }

    const values = this.toArray();

    for (let position = this.#frontSize; position < values.length; position += 1) {
      yield read(values, position);
    }
  }

  /**
   * Build the empty queue with the known empty `readonly []` tuple type.
   * @returns An empty queue.
   * @remarks Time O(1), Space O(1). `peek` and `dequeue` are compile-time errors on its type.
   */
  static empty(): Queue<readonly []> {
    return new Queue<readonly []>(queueToken, undefined, 0, undefined, 0);
  }

  /**
   * Build a queue from positional items, preserving literal values and readonly tuple shape.
   * @param items - Items from front to back.
   * @returns A queue with the exact `readonly` tuple type of `items`.
   * @remarks Time O(n), Space O(n).
   */
  static of<const Items extends readonly unknown[]>(...items: Items): Queue<Items> {
    return new Queue<Items>(queueToken, chainOf<ItemOf<Items>>(items), items.length, undefined, 0);
  }

  /**
   * Build a queue from an arbitrary iterable.
   * @param items - Items from front to back in iteration order.
   * @returns Fixed readonly tuple positions are preserved. For arbitrary iterables direct
   * `peek`/`dequeue` are rejected because the input length is unknown, and `tryPeek`/`tryDequeue`
   * are available instead.
   * @remarks Time O(n), Space O(n).
   */
  static from<const A extends readonly unknown[]>(items: A): Queue<Snapshot<A>>;
  static from<T>(items: Iterable<T>): Queue<readonly T[]>;
  static from<T>(items: Iterable<T>): Queue<readonly T[]> {
    const values = toItems(items);

    return new Queue<readonly T[]>(queueToken, chainOf(values), values.length, undefined, 0);
  }

  /** Whether the front would run out long before the back does. */
  #isLopsided(): boolean {
    return this.#backSize > MAX_RATIO * (this.#frontSize + 1);
  }

  /**
   * Move the older half of the back to the front. Moving only half leaves work for a caller that
   * also takes items from the other end. The result is kept, so every version that starts from
   * this one shares it.
   */
  #moveHalf(back: SequenceNode<ItemOf<Items>>): Queue<readonly ItemOf<Items>[]> {
    if (this.#memo === undefined) {
      const keep = Math.floor(this.#backSize / 2);
      const moved = this.#backSize - keep;
      const older = reverseSlice(dropNode(back, keep), moved);

      this.#memo = new Queue<readonly ItemOf<Items>[]>(
        queueToken,
        prependSlice(this.#front, this.#frontSize, older),
        this.#frontSize + moved,
        keep === 0 ? undefined : back,
        keep
      );
    }

    return this.#memo;
  }

  #removeFront(): readonly [ItemOf<Items>, Queue<readonly ItemOf<Items>[]>] | undefined {
    const back = this.#back;
    const isDue = back !== undefined && (this.#frontSize === 0 || this.#isLopsided());
    const source = isDue ? this.#moveHalf(back) : this;
    const front = source.#front;

    if (front === undefined) {
      return undefined;
    }

    const frontSize = source.#frontSize - 1;

    return [
      front.value,
      new Queue<readonly ItemOf<Items>[]>(
        queueToken,
        frontSize === 0 ? undefined : front.next,
        frontSize,
        source.#back,
        source.#backSize
      ),
    ];
  }
}
