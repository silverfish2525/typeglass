import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { shortestPath } from "../src/algorithms/graph";
import { findPath } from "../src/algorithms/search";
import { read } from "../src/internal/array";
import { Graph } from "../src/persistent/graph";

interface Cell {
  readonly x: number;
  readonly y: number;
}

type Neighbor<State> = readonly [State, number];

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
const loose = (value: number): any => value;

const cycleNeighbors = (state: string): readonly Neighbor<string>[] => {
  if (state === "a") {
    return [["b", 1]];
  }

  if (state === "b") {
    return [["a", 1]];
  }

  return [];
};

const zeroNeighbors = (state: number): readonly Neighbor<number>[] => {
  if (state === 0) {
    return [
      [1, 0],
      [2, 5],
    ];
  }

  if (state === 1) {
    return [[2, 0]];
  }

  return [];
};

const gridNeighbors = (cell: Cell): readonly Neighbor<Cell>[] => [
  [{ x: cell.x + 1, y: cell.y }, 1],
  [{ x: cell.x - 1, y: cell.y }, 1],
  [{ x: cell.x, y: cell.y + 1 }, 1],
  [{ x: cell.x, y: cell.y - 1 }, 1],
];

const gridGoal = (cell: Cell): boolean => cell.x === 2 && cell.y === 2;
const gridEstimate = (cell: Cell): number => Math.abs(cell.x - 2) + Math.abs(cell.y - 2);
const gridKey = (cell: Cell): string => `${String(cell.x)},${String(cell.y)}`;

const reopenedNeighbors = (state: string): readonly Neighbor<string>[] => {
  if (state === "A") {
    return [
      ["B", 100],
      ["Y", 1],
    ];
  }

  if (state === "Y") {
    return [["B", 1]];
  }

  if (state === "B") {
    return [["G", 1000]];
  }

  return [];
};

const reopenedEstimate = (state: string): number => {
  if (state === "Y") {
    return 1001;
  }

  return 0;
};

const chainNeighbors = (state: number): Iterable<Neighbor<number>> => {
  if (state < 5) {
    return [[state + 1, 1]];
  }

  return [];
};

const textNeighbors = (state: string): readonly Neighbor<string>[] => {
  if (state === "a") {
    return [["b", 1]];
  }

  return [];
};

const textGoal = (state: string): boolean => state === "b";

const incrementNeighbors = (state: number): readonly Neighbor<number>[] => [[state + 1, 1]];

const nextIdNeighbors = (state: {
  readonly id: number;
}): readonly Neighbor<{ readonly id: number }>[] => [[{ id: state.id + 1 }, 1]];

const nextIdGoal = (state: { readonly id: number }): boolean => state.id === 1;

const nextIdKey = (state: { readonly id: number }): number => state.id;

const generatorNeighbors = function* (state: number): Iterable<Neighbor<number>> {
  yield [state + 1, 1];
};

const immediateGoal = (state: number): boolean => state === 5;
const zeroGoal = (state: number): boolean => state === 2;
const missingGoal = (state: string): boolean => state === "z";
const reopenedGoal = (state: string): boolean => state === "G";
const chainGoal = (state: number): boolean => state === 5;
const twoGoal = (state: number): boolean => state === 2;
const threeGoal = (state: number): boolean => state === 3;
const oneGoal = (state: number): boolean => state === 1;

const negativeCostNeighbors = (): readonly Neighbor<number>[] => [[1, -1]];
const nanCostNeighbors = (): readonly Neighbor<number>[] => [[1, Number.NaN]];

const runRandomGraphModel = (): string[] => {
  const mismatches: string[] = [];
  const random = createRandom(20_241_301);

  for (let trial = 0; trial < 120; trial += 1) {
    const count = 1 + randomInt(random, 7);
    const vertices = Array.from({ length: count }, (_value, index) => `v${String(index)}`);
    const adjacency: Record<string, string[]> = {};
    const weights = new Map<string, number>();
    const edges = randomInt(random, 12);

    for (const vertex of vertices) {
      adjacency[vertex] = [];
    }

    for (let edge = 0; edge < edges; edge += 1) {
      const from = read(vertices, randomInt(random, vertices.length));
      const to = read(vertices, randomInt(random, vertices.length));
      const targets = adjacency[from];

      if (targets !== undefined && !targets.includes(to)) {
        targets.push(to);
        weights.set(`${from}|${to}`, randomInt(random, 6));
      }
    }

    const source = read(vertices, randomInt(random, vertices.length));
    const target = read(vertices, randomInt(random, vertices.length));
    const graph = Graph.from(adjacency);
    const weight = (from: string, to: string): number => weights.get(`${from}|${to}`) ?? 0;
    const expected = shortestPath(graph, source, target, weight);

    const actual = findPath({
      start: source,
      isGoal: (state) => state === target,
      neighbors: (state) =>
        (adjacency[state] ?? []).map((next) => [next, weight(state, next)] as const),
    });

    if (expected === undefined) {
      if (actual !== undefined) {
        mismatches.push(`unexpected path ${JSON.stringify({ source, target, actual })}`);
      }

      continue;
    }

    if (actual === undefined || actual.cost !== expected.distance) {
      mismatches.push(
        `cost ${JSON.stringify({ source, target, expected: expected.distance, actual: actual?.cost })}`
      );
      continue;
    }

    const { path } = actual;
    let total = 0;
    let valid = path[0] === source && path.at(-1) === target;

    for (let index = 0; index < path.length - 1; index += 1) {
      const from = read(path, index);
      const to = read(path, index + 1);
      const edge = weights.get(`${from}|${to}`);

      if (edge === undefined) {
        valid = false;
        break;
      }

      total += edge;
    }

    if (!valid || total !== actual.cost) {
      mismatches.push(`path ${JSON.stringify({ source, target, path, total })}`);
    }
  }

  return mismatches;
};

const badGoal = () =>
  findPath({
    start: 1,
    // @ts-expect-error -- The callback cannot change the state type.
    isGoal: (state: string) => state === "x",
    neighbors: () => [],
  });

const badNeighbor = () =>
  findPath({
    start: 1,
    isGoal: () => false,
    // @ts-expect-error -- A neighbor must keep the widened state type.
    neighbors: () => [["x", 1]],
  });

describe("findPath", () => {
  it("finds paths in finite, zero-cost, infinite and reopened searches", () => {
    const immediate = findPath({
      start: 5,
      isGoal: immediateGoal,
      neighbors: () => [],
    });

    expect(immediate).toStrictEqual({ path: [5], cost: 0 });
    expect(Object.isFrozen(immediate?.path)).toBe(true);

    const noPath = findPath({
      start: "a",
      isGoal: missingGoal,
      neighbors: cycleNeighbors,
    });

    expect(noPath).toBeUndefined();

    const zeroCost = findPath({
      start: 0,
      isGoal: zeroGoal,
      neighbors: zeroNeighbors,
    });

    expect(zeroCost).toStrictEqual({ path: [0, 1, 2], cost: 0 });

    const grid = findPath({
      start: { x: 0, y: 0 },
      isGoal: gridGoal,
      neighbors: gridNeighbors,
      estimate: gridEstimate,
      key: gridKey,
    });

    expect(grid?.cost).toBe(4);
    expect(grid?.path.length).toBe(5);

    const reopened = findPath({
      start: "A",
      isGoal: reopenedGoal,
      neighbors: reopenedNeighbors,
      estimate: reopenedEstimate,
    });

    expect(reopened).toStrictEqual({ path: ["A", "Y", "B", "G"], cost: 1002 });
  });

  it("enforces the expansion limit and rejects invalid costs and estimates", () => {
    expect(
      findPath({ start: 0, isGoal: chainGoal, neighbors: chainNeighbors, limit: 0 })
    ).toBeUndefined();
    expect(
      findPath({ start: 0, isGoal: chainGoal, neighbors: chainNeighbors, limit: 4 })
    ).toBeUndefined();
    expect(
      findPath({ start: 0, isGoal: chainGoal, neighbors: chainNeighbors, limit: 5 })
    ).toStrictEqual({
      path: [0, 1, 2, 3, 4, 5],
      cost: 5,
    });

    expect(() =>
      findPath({
        start: 0,
        isGoal: oneGoal,
        neighbors: negativeCostNeighbors,
      })
    ).toThrow(RangeError);
    expect(() =>
      findPath({
        start: 0,
        isGoal: oneGoal,
        neighbors: nanCostNeighbors,
      })
    ).toThrow(RangeError);
    expect(() =>
      findPath({
        start: 0,
        isGoal: oneGoal,
        neighbors: () => [],
        estimate: () => -1,
      })
    ).toThrow(RangeError);
    expect(() =>
      findPath({
        start: 0,
        isGoal: oneGoal,
        neighbors: () => [],
        estimate: () => Number.NaN,
      })
    ).toThrow(RangeError);

    const generator = findPath({
      start: 1,
      isGoal: twoGoal,
      neighbors: generatorNeighbors,
    });

    expect(generator).toStrictEqual({ path: [1, 2], cost: 1 });
  });

  it("matches Dijkstra on random non-negative graphs", () => {
    expect(runRandomGraphModel()).toStrictEqual([]);
  });

  it("widens start state types and keeps callbacks fixed", () => {
    const result = findPath({
      start: 1,
      isGoal: threeGoal,
      neighbors: incrementNeighbors,
    });

    expectTypeOf(result).toEqualTypeOf<
      { path: readonly [number, ...number[]]; cost: number } | undefined
    >();

    const text = findPath({
      start: "a",
      isGoal: textGoal,
      neighbors: textNeighbors,
    });

    expectTypeOf(text).toEqualTypeOf<
      { path: readonly [string, ...string[]]; cost: number } | undefined
    >();

    const dynamicStart = Math.trunc(1);

    const dynamic = findPath({
      start: dynamicStart,
      isGoal: twoGoal,
      neighbors: incrementNeighbors,
    });

    const looseStart = findPath({
      start: loose(1),
      isGoal: () => false,
      neighbors: () => [],
    });

    const objectResult = findPath({
      start: { id: 0 },
      isGoal: nextIdGoal,
      neighbors: nextIdNeighbors,
      key: nextIdKey,
    });

    expectTypeOf(dynamic).toEqualTypeOf<
      { path: readonly [number, ...number[]]; cost: number } | undefined
    >();
    expectTypeOf(looseStart).toEqualTypeOf<
      { path: readonly [unknown, ...unknown[]]; cost: number } | undefined
    >();
    expectTypeOf(objectResult?.path[0]).toEqualTypeOf<{ id: number } | undefined>();
    expectTypeOf(objectResult?.cost).toEqualTypeOf<number | undefined>();

    expect([badGoal, badNeighbor]).toHaveLength(2);
  });

  it("reads neighbor pair slots by position instead of their iterator", () => {
    const pair: readonly [string, number] = ["goal", 1];

    Object.assign(pair, {
      [Symbol.iterator]() {
        return [2, 1].values();
      },
    });

    const result = findPath({
      start: "start",
      isGoal: (state) => state !== "start",
      neighbors: () => [pair],
    });

    expect(result).toStrictEqual({ path: ["start", "goal"], cost: 1 });
  });
});
