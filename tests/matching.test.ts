import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { maximumMatching } from "../src/algorithms/network";
import { read } from "../src/internal/array";

type Value = string | number;

type Pair = readonly [Value, Value];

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

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any, so its effect on inference needs a test.
const loose = (value: readonly (readonly [string, number])[]): any => value;

const isRepeatedMember = (result: readonly Pair[], first: Pair, second: Pair): boolean =>
  result[0] === first || result[0] === second;

const bruteMaximum = (pairs: readonly Pair[]): number => {
  let best = 0;

  for (let mask = 0; mask < 2 ** pairs.length; mask += 1) {
    const left = new Set<Value>();
    const right = new Set<Value>();
    let count = 0;
    let valid = true;

    for (let index = 0; index < pairs.length; index += 1) {
      if (Math.floor(mask / 2 ** index) % 2 === 0) {
        continue;
      }

      const pair = read(pairs, index);

      if (left.has(pair[0]) || right.has(pair[1])) {
        valid = false;
        break;
      }

      left.add(pair[0]);
      right.add(pair[1]);
      count += 1;
    }

    if (valid) {
      best = Math.max(best, count);
    }
  }

  return best;
};

const runRandomModel = (): string[] => {
  const mismatches: string[] = [];
  const random = createRandom(20_251_301);
  const leftPool: Value[] = ["a", "b", "c", "d", 0, 1, 2];
  const rightPool: Value[] = ["a", "b", "x", "y", 0, 1, 2];
  const pairPool: Pair[] = [];

  for (const left of leftPool) {
    for (const right of rightPool) {
      pairPool.push([left, right]);
    }
  }

  for (let trial = 0; trial < 120; trial += 1) {
    const count = randomInt(random, 9);

    const pairs: Pair[] = Array.from({ length: count }, () =>
      read(pairPool, randomInt(random, pairPool.length))
    );

    const result = maximumMatching(pairs);
    const expected = bruteMaximum(pairs);
    const lefts = new Set<Value>();
    const rights = new Set<Value>();
    const firstIndex = new Map<Value, number>();

    for (const [index, pair] of pairs.entries()) {
      if (!firstIndex.has(pair[0])) {
        firstIndex.set(pair[0], index);
      }
    }

    let previousIndex = -1;
    let order = true;

    for (const pair of result) {
      const index = firstIndex.get(pair[0]);

      if (index === undefined || index <= previousIndex) {
        order = false;
      }

      previousIndex = index ?? previousIndex;
      lefts.add(pair[0]);
      rights.add(pair[1]);

      if (!pairs.includes(pair)) {
        mismatches.push(`reference ${JSON.stringify(pairs)}`);
      }
    }

    if (
      result.length !== expected ||
      lefts.size !== result.length ||
      rights.size !== result.length ||
      !order ||
      !Object.isFrozen(result)
    ) {
      mismatches.push(
        `matching ${JSON.stringify(pairs)}: expected ${String(expected)}, got ${JSON.stringify(result)}`
      );
    }
  }

  return mismatches;
};

const runLongChain = (): string[] => {
  const mismatches: string[] = [];
  const size = 50_000;
  const pairs: (readonly [number, number])[] = [];

  for (let index = 0; index < size - 1; index += 1) {
    pairs.push([index, index + 1], [index, index]);
  }

  pairs.push([size - 1, size - 1], [size - 1, size - 1]);

  const result = maximumMatching(pairs);

  if (result.length !== size) {
    mismatches.push(`chain length ${String(result.length)}`);
  }

  for (let index = 0; index < result.length; index += 1) {
    const pair = read(result, index);

    if (pair[0] !== index || pair[1] !== index) {
      mismatches.push(`chain pair ${String(index)} ${JSON.stringify(pair)}`);
      break;
    }
  }

  return mismatches;
};

// @ts-expect-error -- Pairs must have a left and a right element.
const badLength = () => maximumMatching([["a"]]);

// @ts-expect-error -- Pairs must have exactly two elements.
const badExtra = () => maximumMatching([["a", 1, 2]]);

describe("maximumMatching", () => {
  it("handles empty, repeated, greedy-wrong and shared-side inputs", () => {
    const empty = maximumMatching([]);

    expect(empty).toStrictEqual([]);
    expect(Object.isFrozen(empty)).toBe(true);

    const repeatedA: readonly [string, number] = ["a", 1];
    const repeatedB: readonly [string, number] = ["a", 1];
    const repeated = maximumMatching([repeatedA, repeatedB]);

    expect(repeated).toHaveLength(1);
    expect(isRepeatedMember(repeated, repeatedA, repeatedB)).toBe(true);
    expect(Object.isFrozen(repeated)).toBe(true);

    const greedyWrong: readonly (readonly ["a" | "b", 1 | 2])[] = [
      ["a", 1],
      ["a", 2],
      ["b", 1],
    ];

    const greedy = maximumMatching(greedyWrong);

    expect(greedy).toStrictEqual([
      ["a", 2],
      ["b", 1],
    ]);

    const shared = maximumMatching([
      ["a", "a"],
      ["a", "b"],
      ["b", "a"],
    ]);

    expect(shared).toStrictEqual([
      ["a", "b"],
      ["b", "a"],
    ]);
  });

  it("reads pair slots by position instead of their iterator", () => {
    const pair: readonly [string, number] = ["goal", 1];
    const second: readonly [string, number] = ["goal", 2];

    Object.assign(pair, {
      [Symbol.iterator]() {
        return [2, 1].values();
      },
    });

    const matching = maximumMatching([pair, second]);

    expect(matching).toHaveLength(1);
    expect([pair, second]).toContain(matching[0]);
  });

  it("handles a long chain without recursion", () => {
    expect(runLongChain()).toStrictEqual([]);
  });

  it("matches brute force on random small bipartite graphs", () => {
    expect(runRandomModel()).toStrictEqual([]);
  });

  it("keeps literal pair types and accepts dynamic inputs", () => {
    const literal = maximumMatching([
      ["a", 1],
      ["b", 2],
    ]);

    const pair = [
      ["a", 1],
      ["b", 2],
    ] as const;

    const fromConst = maximumMatching(pair);
    const dynamic: readonly (readonly [string, number])[] = [["a", 1]];

    expectTypeOf(literal).toEqualTypeOf<readonly (readonly ["a", 1] | readonly ["b", 2])[]>();
    expectTypeOf(fromConst).toEqualTypeOf<readonly (readonly ["a", 1] | readonly ["b", 2])[]>();
    expectTypeOf(dynamic).toEqualTypeOf<readonly (readonly [string, number])[]>();
    expectTypeOf(maximumMatching(dynamic)).toEqualTypeOf<readonly (readonly [string, number])[]>();

    expectTypeOf(maximumMatching(loose([["a", 1]]))[0]).toBeAny();

    expect([badLength, badExtra]).toHaveLength(2);
  });
});
