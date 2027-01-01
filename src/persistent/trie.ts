import { read } from "../internal/array";
import type {
  Guaranteed,
  IsDynamicName,
  IsOpenKey,
  IsOpenKeySet,
  IsUnion,
  Settle,
} from "../types/literal";
import type { DistinctOrder } from "../types/order";

type HasWord<Words extends string, Known extends string, Query extends string> = true extends
  | IsOpenKey<Words>
  | IsOpenKey<Query>
  ? boolean
  : [`${Query}` & `${Words}`] extends [never]
    ? false
    : [Query] extends [Known]
      ? true
      : boolean;

/** The fixed text at the start of a pattern, or empty when a placeholder comes first. */
type FixedPrefix<P extends string, Out extends string = ""> = P extends `${infer Head}${infer Tail}`
  ? IsOpenKey<Head> extends true
    ? Out
    : FixedPrefix<Tail, `${Out}${Head}`>
  : Out;

/** A failed match proves absence only for a closed prefix or text the fixed pattern prefix excludes. */
type MatchesOne<W extends string, P extends string> = W extends `${P}${string}`
  ? W
  : IsOpenKey<P> extends true
    ? W extends `${FixedPrefix<P>}${string}`
      ? W
      : never
    : never;

/** A branded prefix is some string we cannot spell, so it can match every word. */
type Matches<W extends string, P extends string> = W extends unknown
  ? P extends unknown
    ? W extends string
      ? IsOpenKey<W> extends true
        ? W
        : MatchesOne<W, P>
      : never
    : never
  : never;

type IsCertain<S extends string> = true extends IsUnion<S> | IsOpenKey<S> ? false : true;

type WordGuard<Words extends string, Text extends string> =
  IsOpenKeySet<Words> extends false
    ? IsDynamicName<Text> extends true
      ? [keyof Text] extends [keyof string]
        ? unknown
        : never
      : never
    : never;

type CertainSlots<List extends readonly string[]> = {
  [I in keyof List]: IsCertain<List[I]>;
};

/** Every slot must name one word. An annotation can widen a slot to a union. */
type IsExact<List extends readonly string[]> = number extends List["length"]
  ? false
  : true extends IsUnion<List> | IsUnion<List["length"]>
    ? false
    : false extends CertainSlots<List>[number]
      ? false
      : true;

/** Finish the last 512 slots in a fresh walk so a full tuple stays below the recursion limit. */
type SelectPrefix<
  List extends readonly unknown[],
  P extends string,
  Out extends readonly string[] = readonly [],
> = List extends readonly [infer Word extends string, ...infer Rest]
  ? Rest["length"] extends 512
    ? readonly [
        ...Out,
        ...(Word extends `${P}${string}` ? readonly [Word] : readonly []),
        ...SelectPrefix<Rest, P>,
      ]
    : SelectPrefix<Rest, P, Word extends `${P}${string}` ? readonly [...Out, Word] : Out>
  : Out;

type NonEmptyList<Word extends string> = readonly [Word, ...Word[]];

/** One guaranteed match proves that the first position is occupied. */
type PrefixList<Words extends string, Known extends string, Prefix extends string> = [
  Matches<Words, Prefix>,
] extends [never]
  ? readonly []
  : IsCertain<Prefix> extends true
    ? [Extract<Known, `${Prefix}${string}`>] extends [never]
      ? readonly Matches<Words, Prefix>[]
      : NonEmptyList<Matches<Words, Prefix>>
    : readonly Matches<Words, Prefix>[];

type PrefixedWords<
  Words extends string,
  Known extends string,
  Sorted extends readonly string[],
  Prefix extends string,
> = [IsExact<Sorted>, IsCertain<Prefix>] extends [true, true]
  ? SelectPrefix<Sorted, Prefix>
  : PrefixList<Words, Known, Prefix>;

/** Find the first position from start where the test holds. Matches must form a suffix. */
const firstIndex = (
  words: readonly string[],
  start: number,
  test: (word: string) => boolean
): number => {
  let low = start;
  let high = words.length;

  while (low < high) {
    const middle = Math.floor((low + high) / 2);

    if (test(read(words, middle))) {
      high = middle;
    } else {
      low = middle + 1;
    }
  }

  return low;
};

/** Possible words of each member of a receiver union. */
type TrieWords<S> = S extends Trie<infer Words, infer _Known, infer _Sorted> ? Words : never;

type TrieHas<S, Query extends string> =
  S extends Trie<infer Words, infer Known, infer _Sorted>
    ? HasWord<Words, Known, Settle<Query, string>>
    : never;

type TriePrefix<S, Prefix extends string> =
  S extends Trie<infer Words, infer Known, infer Sorted>
    ? PrefixedWords<Words, Known, Sorted, Settle<Prefix, string>>
    : never;

const token: unique symbol = Symbol("Trie");

/**
 * An immutable prefix index with literal word-set inference.
 *
 * `Trie.of("banana", "apple", "application")` knows its words in sorted order, so `has("apple")` is
 * `true` and `prefix("app")` is `readonly ["apple", "application"]`. Dynamic strings and unions
 * widen instead of claiming a literal answer.
 *
 * Because the words never change, a sorted array and a hash set answer every query a node-based
 * trie can, without one allocation per character. Building m words takes O(m log m) string
 * comparisons and O(m) references. The index shares nothing mutable with callers.
 *
 * @typeParam Words - Union of words that may be stored.
 * @typeParam Known - Words that are certainly stored.
 * @typeParam Sorted - The distinct words in ascending UTF-16 order, when each one is known.
 */
export class Trie<
  Words extends string,
  Known extends string = never,
  Sorted extends readonly string[] = readonly string[],
> {
  /** Possible words may widen. Certain words may only be forgotten, so they sit in input position. */
  declare readonly "~evidence"?: readonly [Words, (known: Known) => void, Sorted];
  readonly #sorted: readonly string[];
  readonly #members: ReadonlySet<string>;

  constructor(key: typeof token, members: ReadonlySet<string>) {
    if (key !== token) {
      throw new TypeError("Trie must be created with Trie.of");
    }

    this.#members = members;
    // oxlint-disable-next-line unicorn/no-array-sort -- The fresh array is private, and the default sort keeps the same UTF-16 order without a comparator.
    this.#sorted = [...members].sort();
  }

  /**
   * Build an index from string words. Duplicate words are stored once.
   *
   * @param words - Words to store. No words produce an empty index.
   * @returns An immutable prefix index.
   */
  static of<const Input extends readonly string[]>(
    ...words: Input
  ): Trie<Input[number], Guaranteed<Input>, DistinctOrder<Input, string>> {
    return new Trie<Input[number], Guaranteed<Input>, DistinctOrder<Input, string>>(
      token,
      new Set(words)
    );
  }

  /**
   * Test exact membership in O(w) for word length `w`. A stored prefix alone is not a member.
   *
   * @param word - Word to look up.
   * @returns A literal answer when the types prove one, otherwise `boolean`.
   */
  has<S extends Trie<string>, const Query extends string>(this: S, word: Query): TrieHas<S, Query>;
  has(word: string): boolean {
    return this.#members.has(word);
  }

  /**
   * Test exact membership and narrow a dynamic string to the known word union.
   *
   * Returns a type predicate only for a dynamic string on a closed word set. An open word set or
   * a finite literal or union returns plain `boolean`. Runs in O(w) for word length `w`.
   *
   * @param text - Word to test.
   * @returns `true` when the index contains `text`.
   */
  hasWord<S extends Trie<string>, const Text extends string>(
    this: S,
    text: Text & WordGuard<TrieWords<S>, Text>
  ): text is Text & TrieWords<S> & WordGuard<TrieWords<S>, Text>;
  hasWord(text: string): boolean;
  hasWord(text: string): boolean {
    return this.#members.has(text);
  }

  /**
   * Return every stored word that starts with a prefix, in ascending UTF-16 order.
   *
   * Two binary searches take O(log m) comparisons for m words, plus O(k) to copy k matches.
   *
   * @param prefix - Prefix to match.
   * @returns A frozen list. Known words and a literal prefix give an exact tuple.
   */
  prefix<S extends Trie<string>, const Prefix extends string>(
    this: S,
    prefix: Prefix
  ): TriePrefix<S, Prefix>;
  prefix(prefix: string): readonly string[] {
    const start = firstIndex(this.#sorted, 0, (word) => word >= prefix);
    const end = firstIndex(this.#sorted, start, (word) => !word.startsWith(prefix));

    return Object.freeze(this.#sorted.slice(start, end));
  }
}
