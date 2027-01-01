// oxlint-disable vitest/no-conditional-in-test -- Randomized suffixes compare against a naive model.

import { describe, expect, it } from "vite-plus/test";

import { SuffixArray } from "../src/persistent/suffix-array";

const naiveIndexes = (text: string, pattern: string): readonly number[] => {
  if (pattern.length === 0) {
    return Array.from({ length: text.length + 1 }, (_, index) => index);
  }

  const positions: number[] = [];

  for (let index = 0; index + pattern.length <= text.length; index += 1) {
    if (text.slice(index, index + pattern.length) === pattern) {
      positions.push(index);
    }
  }

  return positions;
};

const naiveRepeat = (text: string): string => {
  let best = "";

  for (let start = 0; start < text.length; start += 1) {
    for (let length = 1; start + length <= text.length; length += 1) {
      const candidate = text.slice(start, start + length);

      if (!text.includes(candidate, start + 1)) {
        continue;
      }

      if (
        candidate.length > best.length ||
        (candidate.length === best.length && candidate < best)
      ) {
        best = candidate;
      }
    }
  }

  return best;
};

const check = (text: string, failures: string[]): void => {
  const array = SuffixArray.from(text);

  const expected = ["", "a", "b", "ab", "ba", "aa", "bb", "aba", "banana", "😀", "😀😀", "a😀b"];

  if (array.size !== text.length) {
    failures.push(`${JSON.stringify(text)}: size ${array.size} != ${text.length}`);
  }

  for (const pattern of expected) {
    const positions = naiveIndexes(text, pattern);
    const actual = array.indexesOf(pattern);
    const label = `${JSON.stringify(text)} pattern ${JSON.stringify(pattern)}`;

    if (
      actual.length !== positions.length ||
      actual.some((value, index) => value !== positions[index])
    ) {
      failures.push(`${label}: indexes ${JSON.stringify(actual)} != ${JSON.stringify(positions)}`);
    }

    if (!Object.isFrozen(actual)) {
      failures.push(`${label}: indexes are not frozen`);
    }

    if (array.count(pattern) !== positions.length) {
      failures.push(`${label}: count ${array.count(pattern)} != ${positions.length}`);
    }

    if (array.has(pattern) !== positions.length > 0) {
      failures.push(`${label}: has mismatch`);
    }
  }

  if (array.longestRepeat() !== naiveRepeat(text)) {
    failures.push(
      `${JSON.stringify(text)}: longestRepeat ${JSON.stringify(array.longestRepeat())} != ${JSON.stringify(naiveRepeat(text))}`
    );
  }
};

describe("suffixArray", () => {
  it("handles small fixed texts including empty, unary, banana and emoji", () => {
    const failures: string[] = [];

    for (const text of ["", "a", "aaaa", "banana", "😀", "😀😀a😀", "abbaab"]) {
      check(text, failures);
    }

    expect(failures).toStrictEqual([]);
    expect(SuffixArray.from("abbaab").longestRepeat()).toBe("ab");
  });

  it("matches indexOf loops on random binary texts", () => {
    let state = 246_813_579;

    const random = (limit: number): number => {
      state = (state * 48_271) % 2_147_483_647;

      return state % limit;
    };

    const failures: string[] = [];

    for (let round = 0; round < 250; round += 1) {
      const textLength = random(24);
      let text = "";

      for (let index = 0; index < textLength; index += 1) {
        text += random(2) === 0 ? "a" : "b";
      }

      const array = SuffixArray.from(text);

      for (let query = 0; query < 8; query += 1) {
        const patternLength = random(6);
        let pattern = "";

        for (let index = 0; index < patternLength; index += 1) {
          pattern += random(2) === 0 ? "a" : "b";
        }

        const expected = naiveIndexes(text, pattern);
        const actual = array.indexesOf(pattern);
        const label = `${JSON.stringify(text)} / ${JSON.stringify(pattern)}`;

        if (
          actual.length !== expected.length ||
          actual.some((value, index) => value !== expected[index])
        ) {
          failures.push(`${label}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
        }

        if (!Object.isFrozen(actual)) {
          failures.push(`${label}: result not frozen`);
        }

        for (let index = 1; index < actual.length; index += 1) {
          if ((actual[index] ?? 0) <= (actual[index - 1] ?? 0)) {
            failures.push(`${label}: result not ascending`);
            break;
          }
        }

        if (array.count(pattern) !== expected.length) {
          failures.push(`${label}: count ${array.count(pattern)} != ${expected.length}`);
        }

        if (array.has(pattern) !== expected.length > 0) {
          failures.push(`${label}: has mismatch`);
        }
      }

      const repeat = array.longestRepeat();
      const expectedRepeat = naiveRepeat(text);

      if (repeat !== expectedRepeat) {
        failures.push(
          `${JSON.stringify(text)}: longestRepeat ${JSON.stringify(repeat)} != ${JSON.stringify(expectedRepeat)}`
        );
      }
    }

    expect(failures).toStrictEqual([]);
  });

  it("builds 200,000 equal characters in normal time", () => {
    const text = "a".repeat(200_000);
    const array = SuffixArray.from(text);

    expect(array.size).toBe(200_000);
    expect(array.count("a")).toBe(200_000);
    expect(array.count("aa")).toBe(199_999);
    expect(array.count("b")).toBe(0);
    expect(array.count("")).toBe(200_001);
    expect(array.indexesOf("b")).toStrictEqual([]);
    expect(array.indexesOf("")).toHaveLength(200_001);
    expect(array.longestRepeat()).toBe("a".repeat(199_999));
  });
});
