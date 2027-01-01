// oxlint-disable vitest/no-conditional-in-test -- Randomized matches compare against a simple double loop.
// oxlint-disable typescript/no-explicit-any -- The any guard is part of the public type contract.

import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { WordMatcher } from "../src/entries/word-matcher";

const bracket = (word: string): string => `[${word}]`;

type BrandedString = string & { readonly brand?: "id" };

declare enum EnumMatchWord {
  Admin = "admin",
  Alpha = "alpha",
  Empty = "",
}

declare enum EnumMatchOther {
  Admin = "admin",
  Boss = "boss",
}

// oxlint-disable-next-line vitest/require-hook -- Tests install the runtime values of ambient enums.
Object.assign(globalThis, {
  EnumMatchWord: { Admin: "admin", Alpha: "alpha", Empty: "" },
  EnumMatchOther: { Admin: "admin", Boss: "boss" },
});

const brandString = (value: string): BrandedString => value;

const textValue = (value: string): string => value;
const numberText = (value: `${number}`): `${number}` => value;
const bigintText = (value: `${bigint}`): `${bigint}` => value;
const booleanText = (value: `${boolean}`): `${boolean}` => value;

const naiveMatches = (
  text: string,
  words: readonly string[]
): { word: string; start: number; end: number }[] => {
  const unique = [...new Set(words)];
  const found: { word: string; start: number; end: number }[] = [];

  for (const word of unique) {
    for (let start = 0; start + word.length <= text.length; start += 1) {
      if (text.startsWith(word, start)) {
        found.push({ word, start, end: start + word.length });
      }
    }
  }

  return found.toSorted(
    (left, right) => left.end - right.end || right.word.length - left.word.length
  );
};

const naiveReplace = (
  text: string,
  words: readonly string[],
  replacement: (word: string) => string
): string => {
  const unique = [...new Set(words)];
  const parts: string[] = [];
  let index = 0;

  while (index < text.length) {
    let chosen = "";

    for (const word of unique) {
      if (text.startsWith(word, index) && word.length > chosen.length) {
        chosen = word;
      }
    }

    if (chosen.length > 0) {
      parts.push(replacement(chosen));
      index += chosen.length;
    } else {
      parts.push(text.charAt(index));
      index += 1;
    }
  }

  return parts.join("");
};

const indexOfMatches = (
  text: string,
  words: readonly string[]
): { word: string; start: number; end: number }[] => {
  const unique = [...new Set(words)];
  const found: { word: string; start: number; end: number }[] = [];

  for (const word of unique) {
    let start = text.indexOf(word);

    while (start !== -1) {
      found.push({ word, start, end: start + word.length });
      start = text.indexOf(word, start + 1);
    }
  }

  return found.toSorted(
    (left, right) => left.end - right.end || right.word.length - left.word.length
  );
};

const isCallable = (value: unknown): value is () => void => typeof value === "function";

const exposeGarbageCollector = (): (() => void) | undefined => {
  if (typeof process === "undefined") {
    return undefined;
  }

  const v8 = process.getBuiltinModule("node:v8");
  const vm = process.getBuiltinModule("node:vm");

  v8.setFlagsFromString("--expose-gc");
  const candidate: unknown = vm.runInNewContext("gc");

  if (!isCallable(candidate)) {
    return undefined;
  }

  return () => {
    candidate();
  };
};

const checkAgainstIndexOf = (words: readonly string[], text: string, failures: string[]): void => {
  const matcher = WordMatcher.from(words);
  const expected = indexOfMatches(text, words);
  const actual = [...matcher.matches(text)];
  const label = `${JSON.stringify(words)} in ${JSON.stringify(text)}`;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${label}: matches ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
  }

  if (JSON.stringify(matcher.first(text)) !== JSON.stringify(expected[0])) {
    failures.push(
      `${label}: first ${JSON.stringify(matcher.first(text))} != ${JSON.stringify(expected[0])}`
    );
  }

  if (matcher.has(text) !== expected.length > 0) {
    failures.push(`${label}: has mismatch`);
  }

  const replaced = matcher.replace(text, bracket);
  const wanted = naiveReplace(text, words, bracket);

  if (replaced !== wanted) {
    failures.push(`${label}: replace ${JSON.stringify(replaced)} != ${JSON.stringify(wanted)}`);
  }
};

describe("wordMatcher", () => {
  it("finds words inside words and overlapping matches in order", () => {
    const matcher = WordMatcher.of("he", "she", "hers", "his");

    expect([...matcher.matches("ushers")]).toStrictEqual([
      { word: "she", start: 1, end: 4 },
      { word: "he", start: 2, end: 4 },
      { word: "hers", start: 2, end: 6 },
    ]);
    expect(matcher.first("ushers")).toStrictEqual({ word: "she", start: 1, end: 4 });
    expect(matcher.has("ushers")).toBe(true);
    expect(matcher.has("xyz")).toBe(false);
    expect(matcher.first("xyz")).toBeUndefined();
    expect([...matcher.matches("xyz")]).toStrictEqual([]);

    expect([...WordMatcher.of("aa").matches("aaaa")]).toStrictEqual([
      { word: "aa", start: 0, end: 2 },
      { word: "aa", start: 1, end: 3 },
      { word: "aa", start: 2, end: 4 },
    ]);
    expect([...WordMatcher.of("aba").matches("ababa")]).toStrictEqual([
      { word: "aba", start: 0, end: 3 },
      { word: "aba", start: 2, end: 5 },
    ]);
    expect([...WordMatcher.of("a", "a").matches("aa")]).toStrictEqual([
      { word: "a", start: 0, end: 1 },
      { word: "a", start: 1, end: 2 },
    ]);
  });

  it("replaces leftmost matches, longest at the same start, without overlaps", () => {
    const matcher = WordMatcher.of("he", "she", "her", "hers");

    expect(matcher.replace("ushers", (word) => word.toUpperCase())).toBe("uSHErs");
    expect(WordMatcher.of("a", "ab", "abc").replace("abcab", (word) => `(${word})`)).toBe(
      "(abc)(ab)"
    );
    expect(WordMatcher.of("ab", "bc").replace("abc", (word) => `(${word})`)).toBe("(ab)c");
    expect(WordMatcher.of("he", "she").replace("she", (word) => `(${word})`)).toBe("(she)");
    expect(WordMatcher.of("ab").replace("xyz", (word) => `(${word})`)).toBe("xyz");
    expect(WordMatcher.of("ab").replace("", (word) => `(${word})`)).toBe("");
  });

  it("accepts dynamic strings and rejects empty words at runtime", () => {
    const dynamicEmpty = textValue("");
    const dynamicWords: string[] = ["a", ""];

    expect(() => WordMatcher.of(dynamicEmpty)).toThrow(RangeError);
    expect(() => WordMatcher.from(dynamicWords)).toThrow(RangeError);
    expect(WordMatcher.of(dynamicEmpty.length > 0 ? "a" : "b").has("b")).toBe(true);
    expect(WordMatcher.from(["a", "ab"]).has("zab")).toBe(true);
  });

  it("matches random texts against a double loop", () => {
    let state = 135_792_468;

    const random = (limit: number): number => {
      state = (state * 48_271) % 2_147_483_647;

      return state % limit;
    };

    const failures: string[] = [];

    for (let round = 0; round < 200; round += 1) {
      const wordSet = new Set<string>();

      for (const count = 1 + random(4); wordSet.size < count;) {
        let word = "";

        for (let index = 0; index < 1 + random(3); index += 1) {
          word += random(2) === 0 ? "a" : "b";
        }

        wordSet.add(word);
      }

      const words = [...wordSet];
      let text = "";

      for (let index = 0; index < random(20); index += 1) {
        text += random(2) === 0 ? "a" : "b";
      }

      const matcher = WordMatcher.from(words);
      const expected = naiveMatches(text, words);
      const actual = [...matcher.matches(text)];
      const label = `${JSON.stringify(text)} with ${JSON.stringify(words)}`;

      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        failures.push(`${label}: matches ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
      }

      if (matcher.first(text)?.word !== expected[0]?.word) {
        failures.push(`${label}: first mismatch`);
      }

      if (matcher.has(text) !== expected.length > 0) {
        failures.push(`${label}: has mismatch`);
      }

      const replaced = matcher.replace(text, bracket);
      const expectedReplaced = naiveReplace(text, words, bracket);

      if (replaced !== expectedReplaced) {
        failures.push(
          `${label}: replace ${JSON.stringify(replaced)} != ${JSON.stringify(expectedReplaced)}`
        );
      }
    }

    expect(failures).toStrictEqual([]);
  });

  it("builds suffix-heavy words in linear memory", () => {
    const n = 256;
    const suffix = "a".repeat(n);
    const words = Array.from({ length: n }, (_value, index) => suffix.slice(index));

    for (let index = 0; index < n; index += 1) {
      words.push(String.fromCodePoint(256 + index) + suffix);
    }

    const gc = exposeGarbageCollector();

    gc?.();
    const before = gc === undefined ? 0 : process.memoryUsage().heapUsed;
    const matcher = WordMatcher.from(words);

    gc?.();

    const used = gc === undefined ? 0 : process.memoryUsage().heapUsed - before;

    expect(used).toBeLessThan(32 * 1024 * 1024);
    expect(matcher.has(suffix)).toBe(true);
    expect(matcher.has(String.fromCodePoint(256) + suffix)).toBe(true);
    expect([...matcher.matches(suffix)]).toHaveLength(32_896);
  });

  it("matches, finds, tests and replaces suffix-heavy and surrogate words against indexOf", () => {
    const failures: string[] = [];

    const explicitWords = [
      "a",
      "ba",
      "cba",
      "ab",
      "bab",
      "\u{1F600}",
      "a\u{1F600}",
      "\u{1F600}a",
      "\u{1F600}\u{1F600}",
      "\uDE00",
      "\uDE00a",
    ];

    const explicitTexts = [
      "",
      "abcba",
      "abababa",
      "a\u{1F600}a\u{1F600}a",
      "\u{1F600}\u{1F600}a\uDE00",
      "cbabab",
    ];

    for (const text of explicitTexts) {
      checkAgainstIndexOf(explicitWords, text, failures);
    }

    let state = 94_613_751;

    const random = (limit: number): number => {
      state = (state * 48_271) % 2_147_483_647;

      return state % limit;
    };

    const tokens = ["a", "b", "\u{1F600}"];

    for (let round = 0; round < 250; round += 1) {
      const wordSet = new Set<string>();
      const wordCount = 1 + random(4);

      while (wordSet.size < wordCount) {
        let word = "";
        const length = 1 + random(3);

        for (let index = 0; index < length; index += 1) {
          word += tokens[random(tokens.length)] ?? "a";
        }

        wordSet.add(word);

        const suffix = word.slice(1);

        if (suffix.length > 0 && random(2) === 0) {
          wordSet.add(suffix);
        }
      }

      const words = [...wordSet];
      let text = "";
      const textLength = random(14);

      for (let index = 0; index < textLength; index += 1) {
        text += tokens[random(tokens.length)] ?? "a";
      }

      checkAgainstIndexOf(words, text, failures);
    }

    expect(failures).toStrictEqual([]);
  });
});

describe("wordMatcher types", () => {
  it("infers literal word unions and exact has answers", () => {
    const matcher = WordMatcher.of("he", "she");
    const dynamicText = textValue("she said");
    const unionText: "he" | "nope" = Math.random() > 0.5 ? "he" : "nope";
    const loose: any = "he";

    const longText = "123456789012345678901234567890123456789012345678901234567890he1234";

    expectTypeOf(matcher.matches("")).toEqualTypeOf<
      IterableIterator<{ word: "he" | "she"; start: number; end: number }, undefined, unknown>
    >();
    expectTypeOf(matcher.has("he said")).toEqualTypeOf<true>();
    expectTypeOf(matcher.has("xyz")).toEqualTypeOf<false>();
    expectTypeOf(matcher.has("")).toEqualTypeOf<false>();
    expectTypeOf(matcher.has(longText)).toEqualTypeOf<boolean>();
    expectTypeOf(matcher.has(unionText)).toEqualTypeOf<boolean>();
    expectTypeOf(matcher.has(dynamicText)).toEqualTypeOf<boolean>();
    expectTypeOf(matcher.has(brandString("he"))).toEqualTypeOf<boolean>();
    expectTypeOf(matcher.has(loose)).toEqualTypeOf<boolean>();
    expectTypeOf(WordMatcher.from(dynamicWords()).has("he")).toEqualTypeOf<boolean>();

    expect(matcher.has("he said")).toBe(true);
    expect(matcher.has("xyz")).toBe(false);
    expect(matcher.has("")).toBe(false);
    expect(matcher.has(longText)).toBe(true);
    expect(matcher.has(unionText)).toBe(unionText === "he");
    expect(matcher.has(dynamicText)).toBe(true);
    expect(matcher.has(brandString("he"))).toBe(true);
    expect(matcher.has(loose)).toBe(true);
  });

  it("keeps open numeric, bigint and boolean texts as booleans", () => {
    const matcher = WordMatcher.of("-1", "a", "true");

    expectTypeOf(matcher.has(numberText("-1"))).toEqualTypeOf<boolean>();
    expectTypeOf(matcher.has(bigintText("-1"))).toEqualTypeOf<boolean>();
    expectTypeOf(matcher.has(booleanText("true"))).toEqualTypeOf<boolean>();
    expectTypeOf(WordMatcher.of("1").has("-1")).toEqualTypeOf<true>();
    expectTypeOf(WordMatcher.of("-1").has("-1a")).toEqualTypeOf<true>();
    expectTypeOf(WordMatcher.of("a").has(numberText("-1"))).toEqualTypeOf<boolean>();

    expect([
      matcher.has(numberText("-1")),
      matcher.has(bigintText("-1")),
      matcher.has(booleanText("true")),
      WordMatcher.of("1").has("-1"),
      WordMatcher.of("-1").has("-1a"),
    ]).toStrictEqual([true, true, true, true, true]);
  });

  it("rejects empty literal words at compile time", () => {
    // @ts-expect-error -- WordMatcher.of rejects an empty literal word.
    expect(() => WordMatcher.of("")).toThrow(RangeError);
    // @ts-expect-error -- WordMatcher.from rejects an empty literal word.
    expect(() => WordMatcher.from(["a", ""])).toThrow(RangeError);
  });
});

const dynamicWords = (): string[] => ["he"];

describe("wordMatcher mutable inputs", () => {
  it("does not promise membership for mutable tuples or arrays", () => {
    const mutable: ["apple"] = ["apple"];
    const unpopped = WordMatcher.from(mutable);

    expectTypeOf(unpopped.has("apple")).toEqualTypeOf<boolean>();

    // @ts-expect-error -- a mutable tuple may already be empty
    const unpoppedGuarantee: true = unpopped.has("apple");

    expect(unpoppedGuarantee).toBe(true);
    expect(unpopped.has("apple")).toBe(true);

    mutable.pop();

    const popped = WordMatcher.from(mutable);

    // @ts-expect-error -- the popped tuple is empty
    const hasApple: true = popped.has("apple");

    expect(hasApple).toBe(false);
    expect(popped.has("apple")).toBe(false);

    expectTypeOf(popped.has("apple")).toEqualTypeOf<boolean>();

    const readonlyTuple: readonly ["apple"] = ["apple"];
    const exact = WordMatcher.from(readonlyTuple);

    expectTypeOf(exact.has("apple")).toEqualTypeOf<true>();

    const guaranteed: true = exact.has("apple");

    expect(guaranteed).toBe(true);

    const mutableArray: string[] = ["apple"];
    const fromArray = WordMatcher.from(mutableArray);

    expectTypeOf(fromArray.has("apple")).toEqualTypeOf<boolean>();

    expect(fromArray.has("apple")).toBe(true);
  });
});

describe("word matcher string enum spellings", () => {
  it("matches enum and plain spellings in enum-only matchers", () => {
    const matcher = WordMatcher.of(EnumMatchWord.Admin, EnumMatchWord.Alpha);

    expectTypeOf(matcher.has("admin")).toEqualTypeOf<true>();
    expectTypeOf(matcher.has(EnumMatchOther.Admin)).toEqualTypeOf<true>();
    expectTypeOf(matcher.has(EnumMatchOther.Boss)).toEqualTypeOf<false>();
    expectTypeOf(matcher.has("xyz")).toEqualTypeOf<false>();

    expect([
      matcher.has("admin"),
      matcher.has(EnumMatchOther.Admin),
      matcher.has(EnumMatchOther.Boss),
      matcher.has("xyz"),
      matcher.first(EnumMatchOther.Admin),
    ]).toStrictEqual([true, true, false, false, { word: "admin", start: 0, end: 5 }]);

    // @ts-expect-error -- an unrelated spelling is absent
    const wrong: true = matcher.has(EnumMatchOther.Boss);

    expect([wrong]).toStrictEqual([false]);
  });
});
