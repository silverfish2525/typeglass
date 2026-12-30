import type { AddIntegers } from "../types/decimal";
import type { UnsignedIntegerLess } from "../types/integer";
import type { IsOpenKey, Rejected } from "../types/literal";

interface ReverseChain<Value> {
  node?: SequenceNode<Value>;
}

/** One immutable link in a persistent sequence. */
export interface SequenceNode<Value> {
  readonly value: Value;
  readonly next: SequenceNode<Value> | undefined;
  /** Number of nodes from here to the end. */
  readonly size: number;
  /** A later node chosen so that any offset is O(log n) hops away. */
  readonly jump: SequenceNode<Value> | undefined;
}

/**
 * Prepend in O(1). Two equal adjacent jumps merge into one, which is skew-binary counting.
 * See Myers, "An applicative random-access stack", 1983.
 */
export const cons = <Value>(value: Value, next?: SequenceNode<Value>): SequenceNode<Value> => {
  if (next === undefined) {
    return { value, next, size: 1, jump: undefined };
  }

  const { jump } = next;

  const merges = jump !== undefined && next.size - jump.size === jump.size - (jump.jump?.size ?? 0);

  return { value, next, size: next.size + 1, jump: merges ? jump.jump : next };
};

/** The element union described by a tuple type. */
export type ItemOf<Items extends readonly unknown[]> = Items[number];

/** The shapes that remain after a check. A guaranteed item sits where the next removal reads. */
export type Occupied<
  Items extends readonly unknown[],
  Dynamic extends readonly unknown[],
> = Items extends readonly [] ? never : [] extends Items ? Dynamic : Items;

/** Reject a receiver that can be empty, explaining how to check it first. */
export type Filled<Items extends readonly unknown[], Message extends string> = [] extends Items
  ? Rejected<Message>
  : unknown;

/** Dynamic collections can miss, fixed nonempty tuples always yield a value. */
export type ReadValue<Items extends readonly unknown[], Value> = Items extends readonly []
  ? undefined
  : [] extends Items
    ? Value | undefined
    : Value;

/** An optional tuple slot may be absent rather than filled with undefined. */
export type Append<Items extends readonly unknown[], Value> =
  Items extends Required<Items> ? readonly [...Items, Value] : readonly [...ItemOf<Items>[], Value];

/** A required suffix is exact even when the earlier items came from an iterable. */
export type LastItem<Items extends readonly unknown[]> = Items extends readonly [
  ...infer _Rest,
  infer Last,
]
  ? Last
  : ItemOf<Items>;

/** The stack tuple after removing the top item. */
export type DropLast<Items extends readonly unknown[]> = Items extends readonly []
  ? readonly []
  : Items extends readonly [...infer Rest, unknown]
    ? readonly [...Rest]
    : readonly ItemOf<Items>[];

/** The front item of a queue tuple, or every possible item when no required head is known. */
export type FirstItem<Items extends readonly unknown[]> = Items extends readonly [
  infer First,
  ...unknown[],
]
  ? First
  : ItemOf<Items>;

/** The queue tuple after removing its front item. */
export type DropFirst<Items extends readonly unknown[]> = Items extends readonly []
  ? readonly []
  : Items extends readonly [unknown, ...infer Rest]
    ? Rest extends readonly unknown[]
      ? readonly [...Rest]
      : readonly []
    : readonly ItemOf<Items>[];

/** Reverse a linked chain by building fresh nodes that share the stored values. */
export const reverse = <Value>(
  node: SequenceNode<Value> | undefined
): SequenceNode<Value> | undefined => {
  let current = node;
  const reversed: ReverseChain<Value> = {};

  while (current !== undefined) {
    reversed.node = cons(current.value, reversed.node);
    current = current.next;
  }

  return reversed.node;
};

/** Preserve fixed, readonly positions. Mutable input can already have changed length. */
export type Snapshot<A extends readonly unknown[]> = A extends unknown[]
  ? readonly A[number][]
  : readonly [...A];

type Octet = [unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown];

/** Build only powers of two that fit in the input. tsrs cannot represent a tuple of 10,000 entries. */
type Blocks<
  A extends readonly unknown[],
  Part extends unknown[] = Octet,
  Out extends unknown[][] = [],
> = A extends readonly [...Part, ...unknown[]]
  ? Part["length"] extends 8192
    ? [Part, ...Out]
    : Blocks<A, [...Part, ...Part], [Part, ...Out]>
  : Out;

type ReverseLeaf<
  A extends readonly unknown[],
  Acc extends readonly unknown[] = readonly [],
> = A extends readonly [infer First, ...infer Rest]
  ? ReverseLeaf<Rest, readonly [First, ...Acc]>
  : Acc;

/** Split each fixed tuple once per level and concatenate its reversed halves in reverse order. */
type ReverseParts<A extends readonly unknown[], Levels extends unknown[][]> = Levels extends [
  infer Part extends unknown[],
  ...infer Smaller extends unknown[][],
]
  ? A extends readonly [...Part, ...infer Rest]
    ? A extends readonly [...infer Head, ...Rest]
      ? readonly [...ReverseParts<Rest, Smaller>, ...ReverseParts<Head, Smaller>]
      : never
    : ReverseParts<A, Smaller>
  : ReverseLeaf<A>;

/** Preserve known elements at both ends of an otherwise variable-length sequence. */
type ReverseOpen<
  A extends readonly unknown[],
  Front extends readonly unknown[] = readonly [],
  Back extends readonly unknown[] = readonly [],
> = 256 extends Front["length"] | Back["length"]
  ? readonly [...Front, ...A[number][], ...Back]
  : A extends readonly [infer First, ...infer Tail]
    ? ReverseOpen<Tail, Front, readonly [First, ...Back]>
    : A extends readonly [...infer Head, infer Last]
      ? ReverseOpen<Head, readonly [...Front, Last], Back>
      : readonly [...Front, ...A[number][], ...Back];

export type Reversed<A extends readonly unknown[]> = A extends readonly unknown[]
  ? number extends A["length"]
    ? ReverseOpen<A>
    : A extends Required<A>
      ? UnsignedIntegerLess<`${A["length"]}`, "10000"> extends true
        ? ReverseParts<A, Blocks<A>>
        : readonly A[number][]
      : readonly A[number][]
  : never;

type VariadicFromEnd<
  A extends readonly unknown[],
  N extends string,
  Count extends readonly 0[] = readonly [0],
> = A extends readonly []
  ? undefined
  : Count["length"] extends 513
    ? A[number] | undefined
    : A extends readonly [...infer Rest, infer Last]
      ? `${Count["length"]}` extends N
        ? Last
        : VariadicFromEnd<Rest, N, readonly [...Count, 0]>
      : A[number] | undefined;

/** Distribute over the possible lengths of tuples with optional trailing slots. */
type FromEnd<
  A extends readonly unknown[],
  I extends number,
  Length extends number = A["length"],
> = Length extends number
  ? AddIntegers<Length, I> extends infer Position extends number
    ? `${Position}` extends keyof A
      ? A[`${Position}`]
      : undefined
    : undefined
  : never;

type IntegerAt<A extends readonly unknown[], I extends number> = `${I}` extends `-${infer N}`
  ? number extends A["length"]
    ? VariadicFromEnd<A, N>
    : FromEnd<A, I>
  : `${I}` extends keyof A
    ? A[`${I}`]
    : number extends A["length"]
      ? A[number] | undefined
      : undefined;

/** Negative indices count from the end. Fractional indices are always misses. */
export type At<A extends readonly unknown[], I extends number> = A extends readonly unknown[]
  ? I extends number
    ? number extends I
      ? A[number] | undefined
      : IsOpenKey<`${I}`> extends true
        ? A[number] | undefined
        : `${I}` extends `${bigint}`
          ? IntegerAt<A, I>
          : undefined
    : never
  : never;

/**
 * Find the node `offset` links after `head` in O(log n) time using the jump links, or `undefined`
 * past the end.
 */
export const nodeFrom = <T>(
  head: SequenceNode<T> | undefined,
  offset: number
): SequenceNode<T> | undefined => {
  const target = (head?.size ?? 0) - offset;
  let node = head;

  while (node !== undefined && node.size > target) {
    const { jump, next }: SequenceNode<T> = node;
    node = jump !== undefined && jump.size >= target ? jump : next;
  }

  return node;
};

/** Read the item `offset` links after `head` in O(log n) time using the jump links, or `undefined` past the end. */
export const nodeAt = <T>(head: SequenceNode<T> | undefined, offset: number): T | undefined =>
  nodeFrom<T>(head, offset)?.value;

/**
 * Yield the first `count` items from deepest to top in O(n) time. The first item takes O(log n)
 * time, and the temporary buffer holds at most 1,024 items.
 */
export const deepestFirst = function* <T>(
  head: SequenceNode<T> | undefined,
  count: number
): IterableIterator<T, undefined, unknown> {
  let remaining = count;
  let block = 32;

  while (remaining > 0) {
    const take = Math.min(block, remaining);
    let current = nodeFrom<T>(head, remaining - take);
    const values: T[] = [];
    values.length = take;

    // Fill from the end, so that the block reads from its deepest item.
    for (let index = take - 1; index >= 0 && current !== undefined; index -= 1) {
      values[index] = current.value;
      current = current.next;
    }

    yield* values;
    remaining -= take;
    block = Math.min(block * 2, 1024);
  }
};
