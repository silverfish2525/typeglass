// oxlint-disable unicorn/prefer-code-point -- SuffixArray positions and comparisons are UTF-16 code units.
// oxlint-disable unicorn/no-new-array -- Counting sort needs dense pre-sized number arrays.

import { read } from "../internal/array";

interface RankedSuffixes {
  readonly suffixes: number[];
  readonly ranks: number[];
  readonly classes: number;
}

const sortFirstCharacters = (text: string): RankedSuffixes => {
  const size = text.length;
  let maxCode = 0;

  for (let index = 0; index < size; index += 1) {
    maxCode = Math.max(maxCode, text.charCodeAt(index));
  }

  const counts = new Array<number>(maxCode + 1).fill(0);

  for (let index = 0; index < size; index += 1) {
    const code = text.charCodeAt(index);
    counts[code] = (counts[code] ?? 0) + 1;
  }

  let running = 0;

  for (let code = 0; code <= maxCode; code += 1) {
    const count = counts[code] ?? 0;
    counts[code] = running;
    running += count;
  }

  const suffixes = new Array<number>(size);

  for (let index = 0; index < size; index += 1) {
    const code = text.charCodeAt(index);
    const position = counts[code] ?? 0;
    suffixes[position] = index;
    counts[code] = position + 1;
  }

  const ranks = new Array<number>(size).fill(0);
  let classes = 0;

  for (let index = 0; index < size; index += 1) {
    const current = read(suffixes, index);

    if (index > 0 && text.charCodeAt(read(suffixes, index - 1)) !== text.charCodeAt(current)) {
      classes += 1;
    }

    ranks[current] = classes;
  }

  return { suffixes, ranks, classes: classes + 1 };
};

const radixPass = (
  order: readonly number[],
  ranks: readonly number[],
  classes: number
): number[] => {
  const size = order.length;
  const buckets = new Array<number>(classes).fill(0);

  for (let index = 0; index < size; index += 1) {
    const rank = read(ranks, index);
    buckets[rank] = (buckets[rank] ?? 0) + 1;
  }

  let running = 0;

  for (let rank = 0; rank < classes; rank += 1) {
    const count = buckets[rank] ?? 0;
    buckets[rank] = running;
    running += count;
  }

  const suffixes = new Array<number>(size);

  for (let index = 0; index < size; index += 1) {
    const start = read(order, index);
    const rank = read(ranks, start);
    const target = buckets[rank] ?? 0;
    suffixes[target] = start;
    buckets[rank] = target + 1;
  }

  return suffixes;
};

const nextRanks = (
  suffixes: readonly number[],
  ranks: readonly number[],
  width: number
): RankedSuffixes => {
  const size = suffixes.length;
  const updated = new Array<number>(size).fill(0);
  updated[read(suffixes, 0)] = 0;
  let classes = 1;

  for (let index = 1; index < size; index += 1) {
    const current = read(suffixes, index);
    const previous = read(suffixes, index - 1);
    const currentSecond = current + width < size ? read(ranks, current + width) : -1;
    const previousSecond = previous + width < size ? read(ranks, previous + width) : -1;

    if (read(ranks, current) !== read(ranks, previous) || currentSecond !== previousSecond) {
      classes += 1;
    }

    updated[current] = classes - 1;
  }

  return { suffixes: [...suffixes], ranks: updated, classes };
};

const buildSuffixes = (text: string): readonly number[] => {
  const size = text.length;

  if (size === 0) {
    return [];
  }

  let ranked = sortFirstCharacters(text);
  const order = new Array<number>(size);
  let width = 1;

  while (width < size && ranked.classes < size) {
    let position = 0;

    for (let index = size - width; index < size; index += 1) {
      order[position] = index;
      position += 1;
    }

    for (let index = 0; index < size; index += 1) {
      const suffix = read(ranked.suffixes, index);

      if (suffix >= width) {
        order[position] = suffix - width;
        position += 1;
      }
    }

    const sorted = radixPass(order, ranked.ranks, ranked.classes);
    ranked = nextRanks(sorted, ranked.ranks, width);
    width *= 2;
  }

  return ranked.suffixes;
};

const buildLcp = (text: string, suffixes: readonly number[]): readonly number[] => {
  const size = text.length;
  const order = new Array<number>(size).fill(0);

  for (let index = 0; index < size; index += 1) {
    order[read(suffixes, index)] = index;
  }

  const lcp = new Array<number>(size).fill(0);
  let matched = 0;

  for (let index = 0; index < size; index += 1) {
    const rank = read(order, index);

    if (rank === 0) {
      matched = 0;
      continue;
    }

    const other = read(suffixes, rank - 1);

    while (
      index + matched < size &&
      other + matched < size &&
      text.charCodeAt(index + matched) === text.charCodeAt(other + matched)
    ) {
      matched += 1;
    }

    lcp[rank] = matched;

    if (matched > 0) {
      matched -= 1;
    }
  }

  return lcp;
};

const compareSuffix = (text: string, position: number, pattern: string): number => {
  const remaining = text.length - position;
  const limit = Math.min(pattern.length, remaining);

  for (let index = 0; index < limit; index += 1) {
    const left = text.charCodeAt(position + index);
    const right = pattern.charCodeAt(index);

    if (left !== right) {
      return left < right ? -1 : 1;
    }
  }

  return pattern.length <= remaining ? 0 : -1;
};

const suffixArrayToken: unique symbol = Symbol("SuffixArray");

/**
 * A suffix array over one fixed text for fast substring search.
 *
 * Building sorts suffixes by prefix doubling with counting sort in O(n log n) time and builds
 * the LCP array with Kasai's algorithm in O(n). Queries binary-search the array in O(m log n)
 * time for a pattern of length m. Positions are UTF-16 code units.
 */
export class SuffixArray {
  readonly #text: string;
  readonly #suffixes: readonly number[];
  readonly #lcp: readonly number[];

  constructor(
    key: typeof suffixArrayToken,
    text: string,
    suffixes: readonly number[],
    lcp: readonly number[]
  ) {
    if (key !== suffixArrayToken) {
      throw new TypeError("SuffixArray instances must be created with SuffixArray.from");
    }

    this.#text = text;
    this.#suffixes = suffixes;
    this.#lcp = lcp;
  }

  /** Build a suffix array for `text`. */
  static from(text: string): SuffixArray {
    const suffixes = buildSuffixes(text);

    return new SuffixArray(suffixArrayToken, text, suffixes, buildLcp(text, suffixes));
  }

  /** Number of suffixes, equal to the text length. */
  get size(): number {
    return this.#suffixes.length;
  }

  /** Count occurrences of `pattern`. An empty pattern matches `length + 1` positions. */
  count(pattern: string): number {
    if (pattern.length === 0) {
      return this.#text.length + 1;
    }

    return this.#upper(pattern) - this.#lower(pattern);
  }

  /** Return occurrence offsets of `pattern` in ascending order. */
  indexesOf(pattern: string): readonly number[] {
    if (pattern.length === 0) {
      const positions: number[] = [];

      for (let index = 0; index <= this.#text.length; index += 1) {
        positions.push(index);
      }

      return Object.freeze(positions);
    }

    const start = this.#lower(pattern);
    const end = this.#upper(pattern);

    if (start === end) {
      return Object.freeze([]);
    }

    const positions: number[] = [];

    for (let index = start; index < end; index += 1) {
      positions.push(read(this.#suffixes, index));
    }

    return Object.freeze(positions.toSorted((left, right) => left - right));
  }

  /** Whether `pattern` occurs at least once. */
  has(pattern: string): boolean {
    return this.count(pattern) > 0;
  }

  /** Longest substring that occurs at least twice, or `""` if none. */
  longestRepeat(): string {
    let longest = 0;
    let start = 0;

    for (let index = 1; index < this.#lcp.length; index += 1) {
      const length = read(this.#lcp, index);

      if (length > longest) {
        longest = length;
        start = read(this.#suffixes, index - 1);
      }
    }

    return longest === 0 ? "" : this.#text.slice(start, start + longest);
  }

  #lower(pattern: string): number {
    let low = 0;
    let high = this.#suffixes.length;

    while (low < high) {
      const middle = Math.floor((low + high) / 2);

      if (compareSuffix(this.#text, read(this.#suffixes, middle), pattern) < 0) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }

    return low;
  }

  #upper(pattern: string): number {
    let low = 0;
    let high = this.#suffixes.length;

    while (low < high) {
      const middle = Math.floor((low + high) / 2);

      if (compareSuffix(this.#text, read(this.#suffixes, middle), pattern) <= 0) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }

    return low;
  }
}
