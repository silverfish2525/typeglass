import type { Comparator, Direction, NaturalComparator } from "../comparator";
import { compareBigInts, compareNumbers, compareStrings } from "../comparator";
import { toItems } from "../internal/array";
import { requireRealOrder } from "../internal/natural-order";
import type { Checked, Meet, ViewEvidence, Widen } from "../types/literal";
import type { BuiltInOrder, IsKnownDirection, PossibleOrder, Run, Scalar } from "../types/order";

interface Branch<T> {
  readonly value: T;
  readonly rank: number;
  readonly left: Branch<T> | null;
  readonly right: Branch<T> | null;
}

const leaf = <T>(value: T): Branch<T> => ({ value, rank: 1, left: null, right: null });

const meld = <T>(
  first: Branch<T> | null,
  second: Branch<T> | null,
  compare: Comparator<T>
): Branch<T> | null => {
  if (first === null) {
    return second;
  }

  if (second === null) {
    return first;
  }

  const swap = compare(first.value, second.value) > 0;
  const root = swap ? second : first;
  const merged = meld(root.right, swap ? first : second, compare);
  const leftRank = root.left?.rank ?? 0;
  const rightRank = merged?.rank ?? 0;

  return leftRank < rightRank
    ? { value: root.value, left: merged, right: root.left, rank: leftRank + 1 }
    : { value: root.value, left: root.left, right: merged, rank: rightRank + 1 };
};

type Minimum<T, Values extends readonly T[]> = Values extends readonly [
  infer First extends T,
  ...(readonly T[]),
]
  ? First
  : Values[number];

type RestHeap<T, Values extends readonly T[], Order extends Direction> = Values extends readonly [
  T,
  ...infer Tail extends T[],
]
  ? Heap<T, Tail extends [] ? false : [] extends Tail ? boolean : true, readonly [...Tail], Order>
  : Heap<T, boolean, readonly Values[number][], Order>;

type Popped<T, Values extends readonly T[], Order extends Direction> = Values extends readonly T[]
  ? readonly [Minimum<T, Values>, RestHeap<T, Values, Order>]
  : never;

type Pushed<
  T,
  Values extends readonly T[],
  V extends T,
  D extends Direction,
> = number extends Values["length"]
  ? readonly (Values[number] | V)[]
  : Values extends Required<Values>
    ? IsKnownDirection<D> extends true
      ? readonly [...Values, V] extends infer Input extends Run
        ? BuiltInOrder<Input, D, true> extends infer Sorted extends readonly T[]
          ? Sorted
          : readonly T[]
        : readonly T[]
      : PossibleOrder<readonly [...Values, V], Values[number] | V>
    : readonly (Values[number] | V)[];

type HasItems<Items extends readonly unknown[]> = Items extends readonly []
  ? false
  : [] extends Items
    ? boolean
    : true;

/** A mutable input can change length after its type was written. */
type IsDynamic<Items extends readonly unknown[]> = Items extends unknown[]
  ? true
  : number extends Items["length"]
    ? true
    : false;

type FromItems<T, Items extends readonly T[]> =
  true extends IsDynamic<Items>
    ? Heap<T, boolean, readonly Items[number][]>
    : Heap<T, HasItems<Items>, PossibleOrder<Items>>;

type FromSorted<T, Items extends readonly unknown[], D extends Direction> =
  true extends IsDynamic<Items>
    ? Heap<T, boolean, readonly (Items[number] & T)[], D>
    : BuiltInOrder<Extract<Items, Run>, D> extends infer Sorted extends readonly T[]
      ? Heap<T, HasItems<Items>, Sorted, D>
      : Heap<T>;

/** Evidence shared by every heap and any view that keeps its evidence. */
interface HeapView<
  T,
  NonEmpty extends boolean,
  Values extends readonly T[],
  Order extends Direction,
> {
  readonly "~evidence"?: readonly [T, (item: T) => T, NonEmpty, Values, Order];
}

/** Erased evidence shared by every heap result, including a union of receivers. */
interface AnyHeapView {
  readonly "~evidence"?: readonly [
    unknown,
    // oxlint-disable-next-line anti-slop/no-unknown-returns -- The erased view accepts any item type.
    (item: never) => unknown,
    boolean,
    readonly unknown[],
    Direction,
  ];
}

/** What every possible heap accepts. An argument for one of several heaps must fit them all. */
type HeapItem<S> = Meet<S extends HeapView<infer T, infer _N, infer _V, infer _O> ? [T] : never>;

type HeapFilledFlags<S> =
  S extends Heap<infer _T, infer _N, infer _V, infer _O>
    ? [S] extends [Heap<infer _T2, true, infer _V2, infer _O2>]
      ? true
      : false
    : S extends HeapView<infer _T, infer N, infer _V, infer _O>
      ? N extends true
        ? true
        : false
      : false;

type HeapFilled<S, Message extends string> = [ViewEvidence<S>] extends [never]
  ? false extends HeapFilledFlags<S>
    ? Message
    : never
  : ViewEvidence<S>;

type HeapPush<S, Value> =
  S extends HeapView<infer T, infer _N, infer V, infer O>
    ? V extends readonly T[]
      ? Heap<T, true, Pushed<T, V, Value & T, O>, O>
      : never
    : never;

type HeapPeek<S> =
  S extends HeapView<infer T, infer _N, infer V, infer _O>
    ? V extends readonly T[]
      ? Minimum<T, V>
      : never
    : never;

type HeapPop<S> =
  S extends HeapView<infer T, infer _N, infer V, infer O>
    ? V extends readonly T[]
      ? Popped<T, V, O>
      : never
    : never;

type HeapNarrowed<S> =
  S extends HeapView<infer T, infer N, infer V, infer O>
    ? V extends readonly T[]
      ? N extends false
        ? never
        : Heap<T, true, V, O>
      : never
    : never;

const construct: unique symbol = Symbol("Heap");

/**
 * Persistent leftist min-heap. Updates copy only a logarithmic path.
 * Fixed inputs track remaining size. A built-in comparator also fixes the removal order in the type
 * for numbers, bigints and strings. A custom comparator leaves it unknown, which the Order
 * parameter records as both directions.
 */
export class Heap<
  in out T,
  out NonEmpty extends boolean = boolean,
  Values extends readonly T[] = readonly T[],
  Order extends Direction = Direction,
> {
  declare readonly "~evidence"?: readonly [T, (item: T) => T, NonEmpty, Values, Order];
  readonly #root: Branch<T> | null;
  readonly #compare: Comparator<T>;
  readonly #size: number;
  readonly #nonEmpty: NonEmpty;

  constructor(
    key: typeof construct,
    root: Branch<T> | null,
    compare: Comparator<T>,
    size: number,
    nonEmpty: NonEmpty
  ) {
    if (key !== construct) {
      throw new TypeError("Use a Heap factory");
    }

    this.#root = root;
    this.#compare = compare;
    this.#size = size;
    this.#nonEmpty = nonEmpty;
  }

  /** Make an empty heap with a total order for arbitrary values. */
  static empty<T, D extends Direction>(
    compare: NaturalComparator<T, D>
  ): Heap<T, false, readonly [], D>;
  static empty<T>(compare: Comparator<T>): Heap<T, false, readonly []>;
  static empty<T>(compare: Comparator<T>): Heap<T, false, readonly []> {
    requireRealOrder(compare);

    return new Heap<T, false, readonly []>(construct, null, compare, 0, false);
  }

  /** Homogeneous numbers, bigints and strings have a built-in order. Use from for custom orders. */
  static of<const N extends readonly [number, ...number[]]>(
    ...values: N
  ): Heap<number, true, BuiltInOrder<N, "ascending">, "ascending">;
  static of<const Input extends readonly [bigint, ...bigint[]]>(
    ...values: Input
  ): Heap<bigint, true, BuiltInOrder<Input, "ascending">, "ascending">;
  static of<const Words extends readonly [string, ...string[]]>(
    ...values: Words
  ): Heap<string, true, BuiltInOrder<Words, "ascending">, "ascending">;
  static of(
    ...values: [number | bigint | string, ...(number | bigint | string)[]]
  ): Heap<number, true> | Heap<bigint, true> | Heap<string, true> {
    if (values.every((item) => typeof item === "number")) {
      const heap = Heap.from(values, compareNumbers);

      if (heap.isNonEmpty()) {
        return heap;
      }
    } else if (values.every((item) => typeof item === "bigint")) {
      const heap = Heap.from(values, compareBigInts);

      if (heap.isNonEmpty()) {
        return heap;
      }
    } else if (values.every((item) => typeof item === "string")) {
      const heap = Heap.from(values, compareStrings);

      if (heap.isNonEmpty()) {
        return heap;
      }
    }

    throw new TypeError("Expected one or more numbers, one or more bigints or one or more strings");
  }

  /** Pairwise melding builds a heap in O(n) time. */
  static from<T extends Scalar, const Items extends readonly unknown[], D extends Direction>(
    items: Items & readonly NoInfer<T>[],
    compare: NaturalComparator<T, D>
  ): FromSorted<T, Items, D>;
  static from<const Items extends readonly unknown[], T = Widen<Items[number]>>(
    items: Items & readonly NoInfer<T>[],
    compare: Comparator<T>
  ): Items extends readonly T[] ? FromItems<T, Items> : Heap<T>;
  static from<T>(items: Iterable<T>, compare: Comparator<T>): Heap<T>;
  static from<T>(items: Iterable<T>, compare: Comparator<T>): Heap<T> {
    requireRealOrder(compare);
    const forest: (Branch<T> | null)[] = [];

    for (const item of toItems(items)) {
      forest.push(leaf(item));
    }

    const size = forest.length;
    let count = size;

    while (count > 1) {
      let next = 0;

      for (let index = 0; index < count; index += 2) {
        forest[next] = meld(
          forest[index] ?? null,
          index + 1 < count ? (forest[index + 1] ?? null) : null,
          compare
        );
        next += 1;
      }

      count = next;
    }

    return new Heap(construct, forest[0] ?? null, compare, size, size > 0);
  }

  get size(): Values["length"] {
    return this.#size;
  }

  /** A literal for known empty and known populated heaps. */
  get nonEmpty(): NonEmpty {
    return this.#nonEmpty;
  }

  /** Narrow a dynamically built heap before direct access. */
  isNonEmpty(): this is Heap<T, true, Values, Order>;
  isNonEmpty<S extends object>(this: Checked<ViewEvidence<S>, S>): this is HeapNarrowed<S>;
  isNonEmpty(): this is Heap<T, true, Values, Order> {
    return this.#nonEmpty;
  }

  /** Insert in O(log n), preserving the original heap. */
  push<S extends object, const Value extends HeapItem<S>>(
    this: Checked<ViewEvidence<S>, S>,
    value: Value
  ): HeapPush<S, Value>;
  push(value: T): AnyHeapView | never {
    return new Heap(
      construct,
      meld(this.#root, leaf(value), this.#compare),
      this.#compare,
      this.#size + 1,
      true
    );
  }

  /** Read the minimum in O(1) after establishing non-emptiness. */
  peek<S extends object>(
    this: Checked<HeapFilled<S, "This heap may be empty. Check isNonEmpty() or use tryPeek().">, S>
  ): HeapPeek<S>;
  peek(): T {
    if (this.#root === null) {
      throw new RangeError("Empty heap");
    }

    return this.#root.value;
  }

  /** Read the minimum without requiring a non-empty heap. */
  tryPeek(): NonEmpty extends true
    ? Minimum<T, Values>
    : NonEmpty extends false
      ? undefined
      : T | undefined;
  tryPeek(): T | undefined {
    return this.#root?.value;
  }

  /** Remove the minimum in O(log n), sharing untouched subtrees. */
  pop<S extends object>(
    this: Checked<HeapFilled<S, "This heap may be empty. Check isNonEmpty() or use tryPop().">, S>
  ): HeapPop<S>;
  pop(): readonly [unknown, AnyHeapView] | never {
    const root = this.#root;

    if (root === null) {
      throw new RangeError("Empty heap");
    }

    const rest = meld(root.left, root.right, this.#compare);

    return [root.value, new Heap(construct, rest, this.#compare, this.#size - 1, rest !== null)];
  }

  tryPop(): NonEmpty extends true
    ? Popped<T, Values, Order>
    : NonEmpty extends false
      ? undefined
      : readonly [T, Heap<T>] | undefined;
  tryPop(this: Heap<T, NonEmpty, Values, Order>): readonly [T, Heap<T>] | undefined {
    return this.isNonEmpty() ? this.pop() : undefined;
  }
}
