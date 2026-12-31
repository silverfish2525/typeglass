import { read, toItems } from "../internal/array";
import type {
  Checked,
  Guaranteed,
  IsOpenKey,
  IsUnion,
  IsUntyped,
  Rejected,
  Settle,
} from "../types/literal";

type EmptyWord<Word extends string> = Word extends string
  ? IsUntyped<Word> extends true
    ? false
    : IsOpenKey<Word> extends true
      ? false
      : "" extends Word
        ? true
        : false
  : false;

type HasEmptyWord<Words extends readonly string[]> =
  true extends EmptyWord<Words[number]> ? true : false;

type ValidWords<Words extends readonly string[]> =
  HasEmptyWord<Words> extends true ? Rejected<"WordMatcher words must not be empty."> : never;

type WordListProblem<Words extends readonly string[]> = [ValidWords<Words>] extends [never]
  ? never
  : readonly ValidWords<Words>[];

type LengthAtMost<
  Text extends string,
  Count extends readonly unknown[] = [],
> = Text extends `${infer _Head}${infer Rest}`
  ? Count["length"] extends 64
    ? false
    : LengthAtMost<Rest, readonly [...Count, unknown]>
  : true;

type ContainsAny<Words extends string, Text extends string> = true extends (
  Words extends string ? (Text extends `${string}${Words}${string}` ? true : false) : never
)
  ? true
  : false;

/** A text that no possible word is in never matches. One with a word that is surely there does. */
type HasMatch<Words extends string, Known extends string, Text extends string> = true extends
  | IsUntyped<Words>
  | IsUntyped<Text>
  | IsOpenKey<Text>
  | IsUnion<Text>
  ? boolean
  : LengthAtMost<Text> extends true
    ? ContainsAny<Known, Text> extends true
      ? true
      : true extends IsOpenKey<Words> | ContainsAny<Words, Text>
        ? boolean
        : false
    : boolean;

type MatcherHas<S, Text extends string> =
  S extends WordMatcher<infer Words extends string, infer Known extends string>
    ? HasMatch<Words, Known, Settle<Text, string>>
    : never;

const NO_WORD = -1;

interface MatcherNode {
  readonly next: Map<string, number>;
  word: number;
  output: number;
  fail: number;
}

const matcherToken: unique symbol = Symbol("WordMatcher");

/** @internal */
// oxlint-disable-next-line import/no-mutable-exports, init-declarations -- Filled by the class static block.
export let readWords: (matcher: WordMatcher) => readonly string[];

/**
 * Aho-Corasick matcher for finding many fixed words in a text at once.
 *
 * Building takes O(total word length) time and space; scanning takes O(text length + matches).
 * `has` returns an exact literal answer for a literal text of up to 64 UTF-16 code units when
 * every word is a closed literal, and `boolean` for unions, dynamic strings, brands and `any`.
 */
export class WordMatcher<Words extends string = string, Known extends string = never> {
  /** Possible words may widen. Words that are surely there may only be forgotten. */
  declare readonly "~evidence"?: readonly [Words, (known: Known) => void];
  readonly #words: readonly Words[];
  readonly #nodes: readonly MatcherNode[];

  static {
    readWords = (matcher: WordMatcher): readonly string[] => matcher.#words;
  }

  constructor(key: typeof matcherToken, words: readonly Words[]) {
    if (key !== matcherToken) {
      throw new TypeError("WordMatcher instances must be created with WordMatcher.of or from");
    }

    const list = toItems(words);

    for (const word of list) {
      if (word.length === 0) {
        throw new RangeError("WordMatcher words must not be empty");
      }
    }

    const unique = [...new Set(list)];
    const nodes: MatcherNode[] = [{ next: new Map(), word: NO_WORD, output: NO_WORD, fail: 0 }];

    for (let id = 0; id < unique.length; id += 1) {
      const word = read(unique, id);
      let node = 0;

      for (let position = 0; position < word.length; position += 1) {
        const char = word.charAt(position);
        const current = read(nodes, node);
        let child = current.next.get(char);

        if (child === undefined) {
          child = nodes.length;
          current.next.set(char, child);
          nodes.push({ next: new Map(), word: NO_WORD, output: NO_WORD, fail: 0 });
        }

        node = child;
      }

      read(nodes, node).word = id;
    }

    const queue = [...read(nodes, 0).next.values()];
    let head = 0;

    while (head < queue.length) {
      const state = read(queue, head);
      head += 1;
      const current = read(nodes, state);

      for (const [char, child] of current.next) {
        let fallback = current.fail;

        while (fallback !== 0 && !read(nodes, fallback).next.has(char)) {
          fallback = read(nodes, fallback).fail;
        }

        const target = read(nodes, fallback).next.get(char);
        const childNode = read(nodes, child);
        childNode.fail = target ?? 0;
        const failure = read(nodes, childNode.fail);
        childNode.output = failure.word === NO_WORD ? failure.output : childNode.fail;

        queue.push(child);
      }
    }

    this.#words = unique;
    this.#nodes = nodes;
  }

  /** Build a matcher from words. An empty word throws `RangeError`. */
  static of<const Words extends readonly string[]>(
    ...words: Checked<WordListProblem<Words>, Words>
  ): WordMatcher<Words[number], Guaranteed<Words>>;
  static of(...words: readonly string[]): WordMatcher {
    return new WordMatcher(matcherToken, words);
  }

  /** Build a matcher from a list of words. An empty word throws `RangeError`. */
  static from<const Words extends readonly string[]>(
    words: Checked<ValidWords<Words>, Words>
  ): WordMatcher<Words[number], Guaranteed<Words>>;
  static from(words: readonly string[]): WordMatcher {
    return new WordMatcher(matcherToken, words);
  }

  /** Lazily yield every match ordered by end, with longer words first at the same end. */
  *matches(
    text: string
  ): IterableIterator<{ word: Words; start: number; end: number }, undefined, unknown> {
    let state = 0;

    for (let index = 0; index < text.length; index += 1) {
      const char = text.charAt(index);

      while (state !== 0 && !read(this.#nodes, state).next.has(char)) {
        state = read(this.#nodes, state).fail;
      }

      state = read(this.#nodes, state).next.get(char) ?? 0;
      const end = index + 1;
      const node = read(this.#nodes, state);
      let output = node.word === NO_WORD ? node.output : state;

      while (output !== NO_WORD) {
        const outputNode = read(this.#nodes, output);
        const word = read(this.#words, outputNode.word);
        const { output: nextOutput } = outputNode;

        yield { word, start: end - word.length, end };
        output = nextOutput;
      }
    }
  }

  /** Return the first match, or `undefined` when there is none. */
  first(text: string): { word: Words; start: number; end: number } | undefined {
    const result = this.matches(text).next();

    return result.done === true ? undefined : result.value;
  }

  /** Whether any word occurs in `text`. */
  has<S extends WordMatcher, const Text extends string>(this: S, text: Text): MatcherHas<S, Text>;
  has(text: string): boolean {
    return this.first(text) !== undefined;
  }

  /** Replace leftmost matches, choosing the longest word at the same start, without overlaps. */
  replace(text: string, replacement: (word: Words) => string): string {
    const longest = new Map<number, Words>();

    for (const match of this.matches(text)) {
      const current = longest.get(match.start);

      if (current === undefined || match.word.length > current.length) {
        longest.set(match.start, match.word);
      }
    }

    const parts: string[] = [];
    let index = 0;

    while (index < text.length) {
      const word = longest.get(index);

      if (word === undefined) {
        parts.push(text.charAt(index));
        index += 1;
      } else {
        parts.push(replacement(word));
        index += word.length;
      }
    }

    return parts.join("");
  }
}
