import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { read } from "../src/internal/array";
import { MutableTrie } from "../src/mutable/trie";

const createRandom = (seed: number): (() => number) => {
  let state = Math.abs(seed) % 2_147_483_647;

  if (state === 0) {
    state = 1;
  }

  return () => {
    state = (state * 48_271) % 2_147_483_647;

    return state / 2_147_483_647;
  };
};

const randomInt = (random: () => number, bound: number): number => Math.floor(random() * bound);

const longestIn = (words: ReadonlySet<string>, text: string): string | undefined => {
  let found: string | undefined = undefined;

  for (const word of words) {
    if (text.startsWith(word) && (found === undefined || word.length > found.length)) {
      found = word;
    }
  }

  return found;
};

const runModel = (): string[] => {
  const pool = ["", "a", "b", "aa", "ab", "ba", "abc", "\uD83D", "\uDE00", "😀"];
  const random = createRandom(20_261_231);
  const words = new Set<string>();
  const trie = new MutableTrie();
  const failures: string[] = [];

  for (let step = 0; step < 1200; step += 1) {
    const action = randomInt(random, 8);
    const word = read(pool, randomInt(random, pool.length));
    const text = word + read(pool, randomInt(random, pool.length));

    if (action === 0) {
      trie.add(word);
      words.add(word);
    } else if (action === 1) {
      if (trie.delete(word) !== words.delete(word)) {
        failures.push(`delete ${JSON.stringify(word)} at ${step}`);
      }
    } else if (action === 2) {
      if (trie.has(word) !== words.has(word)) {
        failures.push(`has ${JSON.stringify(word)} at ${step}`);
      }
    } else if (action === 3) {
      const expected = [...words].some((stored) => stored.startsWith(word));

      if (trie.hasPrefix(word) !== expected) {
        failures.push(`hasPrefix ${JSON.stringify(word)} at ${step}`);
      }
    } else if (action === 4) {
      const expected = [...words].filter((stored) => stored.startsWith(word)).length;

      if (trie.countPrefix(word) !== expected) {
        failures.push(`countPrefix ${JSON.stringify(word)} at ${step}`);
      }
    } else if (action === 5) {
      if (trie.longestPrefixOf(text) !== longestIn(words, text)) {
        failures.push(`longestPrefixOf ${JSON.stringify(text)} at ${step}`);
      }
    } else if (action === 6) {
      const expected = [...words].toSorted();
      const prefixed = expected.filter((stored) => stored.startsWith(word));

      if (JSON.stringify([...trie]) !== JSON.stringify(expected)) {
        failures.push(`iterate at ${step}`);
      }

      if (JSON.stringify([...trie.withPrefix(word)]) !== JSON.stringify(prefixed)) {
        failures.push(`withPrefix ${JSON.stringify(word)} at ${step}`);
      }
    } else {
      trie.clear();
      words.clear();
    }

    if (trie.size !== words.size) {
      failures.push(`size ${trie.size} at ${step}`);
    }
  }

  return failures;
};

describe("mutableTrie", () => {
  it("handles the empty word", () => {
    const trie = new MutableTrie();

    expectTypeOf(trie).toEqualTypeOf<MutableTrie>();

    expect(trie.size).toBe(0);
    expect(trie.has("")).toBe(false);
    expect(trie.hasPrefix("")).toBe(false);
    expect(trie.countPrefix("")).toBe(0);
    expect(trie.longestPrefixOf("abc")).toBeUndefined();
    expect(trie.add("")).toBe(trie);
    expect(trie.size).toBe(1);
    expect(trie.has("")).toBe(true);
    expect(trie.hasPrefix("")).toBe(true);
    expect(trie.countPrefix("")).toBe(1);
    expect(trie.longestPrefixOf("abc")).toBe("");
    expect([...trie]).toStrictEqual([""]);
    expect([...trie.withPrefix("")]).toStrictEqual([""]);
    expect(trie.delete("")).toBe(true);
    expect(trie.size).toBe(0);
    expect(trie.has("")).toBe(false);
    expect(trie.hasPrefix("")).toBe(false);
    expect(trie.delete("")).toBe(false);
  });

  it("tracks words that are prefixes of other words", () => {
    const trie = MutableTrie.from(["app", "apple", "application"]);

    expect(trie.size).toBe(3);
    expect(trie.hasPrefix("app")).toBe(true);
    expect(trie.hasPrefix("appl")).toBe(true);
    expect(trie.hasPrefix("banana")).toBe(false);
    expect(trie.countPrefix("app")).toBe(3);
    expect(trie.countPrefix("appl")).toBe(2);
    expect(trie.countPrefix("x")).toBe(0);
    expect(trie.longestPrefixOf("applesauce")).toBe("apple");
    expect(trie.longestPrefixOf("app")).toBe("app");
    expect(trie.longestPrefixOf("appl")).toBe("app");
    expect(trie.longestPrefixOf("banana")).toBeUndefined();
    expect(trie.add("app").size).toBe(3);
    expect(trie.add("app").countPrefix("app")).toBe(3);
    expect([...trie.withPrefix("app")]).toStrictEqual(["app", "apple", "application"]);
    expect(trie.delete("app")).toBe(true);
    expect(trie.has("app")).toBe(false);
    expect(trie.has("apple")).toBe(true);
    expect(trie.hasPrefix("app")).toBe(true);
    expect(trie.countPrefix("app")).toBe(2);
    expect(trie.size).toBe(2);
    expect(trie.longestPrefixOf("applesauce")).toBe("apple");
    expect(trie.delete("app")).toBe(false);
    expect(trie.delete("apple")).toBe(true);
    expect(trie.hasPrefix("app")).toBe(true);
    expect(trie.countPrefix("app")).toBe(1);
    expect(trie.delete("application")).toBe(true);
    expect(trie.hasPrefix("app")).toBe(false);
    expect(trie.countPrefix("app")).toBe(0);
    expect(trie.size).toBe(0);
  });

  it("stores emoji, lone surrogates and sorts by UTF-16 code unit", () => {
    const words = ["😀", "\uD83D", "\uDE00", "a", "é", "\u0000"];

    for (const word of words) {
      expect(word.length).toBeGreaterThan(0);
    }

    const trie = new MutableTrie(words);

    expect(trie.has("😀")).toBe(true);
    expect(trie.has("\uD83D")).toBe(true);
    expect(trie.has("\uDE00")).toBe(true);
    expect(trie.has("😁")).toBe(false);
    expect(trie.countPrefix("\uD83D")).toBe(2);
    expect(trie.countPrefix("😀")).toBe(1);
    expect(trie.longestPrefixOf("😀x")).toBe("😀");
    expect([...trie]).toStrictEqual([...words].toSorted());
    expect([...trie.withPrefix("\uD83D")]).toStrictEqual(["\uD83D", "😀"]);
  });

  it("handles a word of 100,000 characters without recursion", () => {
    const word = "a".repeat(100_000);
    const trie = new MutableTrie();

    expect(trie.add(word).size).toBe(1);
    expect(trie.has(word)).toBe(true);
    expect(trie.hasPrefix("a".repeat(99_999))).toBe(true);
    expect(trie.countPrefix("a".repeat(50_000))).toBe(1);
    expect(trie.longestPrefixOf(`${word}b`)).toBe(word);
    expect(trie.delete(word)).toBe(true);
    expect(trie.has(word)).toBe(false);
    expect(trie.hasPrefix("a")).toBe(false);
    expect(trie.size).toBe(0);
  });

  it("documents mutation during lazy iteration", () => {
    const trie = new MutableTrie(["a", "b", "c"]);
    const iterator = trie[Symbol.iterator]();

    expect(iterator.next().value).toBe("a");
    expect(trie.delete("b")).toBe(true);
    expect([...iterator]).toStrictEqual(["c"]);

    const lazy = trie.withPrefix("");

    trie.clear();

    expect([...lazy]).toStrictEqual([]);
  });

  it("matches a Set over random operations", () => {
    expect(runModel()).toStrictEqual([]);
  });
});
