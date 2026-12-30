import { read } from "../../internal/array";
import { WordMatcher, readWords } from "../../persistent/word-matcher";
import { at, check, countMatches, splitRanges } from "../parallel-protocol";
import type { FrameData, Split } from "../parallel-protocol";

export const limit = { value: 200_000 };

interface WordsInput {
  readonly matcher: WordMatcher;
  readonly texts: readonly string[];
}

interface WordMatch {
  readonly word: string;
  readonly start: number;
  readonly end: number;
}

let cached: {
  readonly shared: FrameData;
  readonly matcher: WordMatcher;
  readonly index: ReadonlyMap<string, number>;
} | null = null;

export const split = (input: WordsInput, parts: number): Split => {
  const words = readWords(input.matcher);

  return {
    shared: { ints: [], floats: [], texts: words },
    parts: splitRanges(input.texts.length, parts).map(([start, count]) => ({
      ints: [new Int32Array([start])],
      floats: [],
      texts: input.texts.slice(start, start + count),
    })),
  };
};

export const run = (shared: FrameData, part: FrameData): FrameData => {
  if (cached === null || cached.shared !== shared) {
    const matcher = WordMatcher.from(shared.texts);
    const index = new Map<string, number>();

    for (const [position, word] of shared.texts.entries()) {
      index.set(word, position);
    }

    cached = { shared, matcher, index };
  }

  const start = at(read(part.ints, 0), 0);
  const counts = new Int32Array(part.texts.length);
  const triples: number[] = [];

  for (const [local, text] of part.texts.entries()) {
    let count = 0;

    for (const match of cached.matcher.matches(text)) {
      triples.push(start + local, cached.index.get(match.word) ?? 0, match.start);
      count += 1;
    }

    counts[local] = count;
  }

  return { ints: [counts, Int32Array.from(triples)], floats: [], texts: [] };
};

export const join = (
  input: WordsInput,
  replies: readonly FrameData[]
): readonly (readonly WordMatch[])[] => {
  const words = readWords(input.matcher);
  const { texts } = input;
  const result: (readonly WordMatch[])[] = [];
  const ranges = splitRanges(texts.length, replies.length);

  for (const [partIndex, reply] of replies.entries()) {
    check(
      reply.floats.length === 0 && reply.texts.length === 0 && reply.ints.length === 2,
      "Parallel words reply has the wrong shape"
    );
    const counts = read(reply.ints, 0);
    const matches = read(reply.ints, 1);
    const [start, count] = read(ranges, partIndex);
    check(counts.length === count, "Parallel words reply has the wrong text count");
    check(matches.length % 3 === 0, "Parallel words matches are invalid");
    countMatches(counts, matches.length, 3, "Parallel word");
    let cursor = 0;

    for (let local = 0; local < count; local += 1) {
      const textIndex = start + local;
      const text = read(texts, textIndex);
      const list: WordMatch[] = [];

      for (let matchIndex = 0; matchIndex < at(counts, local); matchIndex += 1) {
        const textNumber = at(matches, cursor);
        const wordNumber = at(matches, cursor + 1);
        const position = at(matches, cursor + 2);
        cursor += 3;
        check(textNumber === textIndex, "Parallel word match text is outside its part");
        const word = words[wordNumber];
        check(word !== undefined, "Parallel word match word is outside the matcher");
        check(
          position >= 0 && position + word.length <= text.length,
          "Parallel word match position is invalid"
        );
        list.push({ word, start: position, end: position + word.length });
      }

      result.push(Object.freeze(list));
    }
  }

  return Object.freeze(result);
};
