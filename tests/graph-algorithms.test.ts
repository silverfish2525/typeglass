// oxlint-disable typescript/no-unsafe-enum-assignment -- Tests exercise enum and plain spellings.
import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import {
  distancesFrom,
  findCycle,
  shortestPath,
  stronglyConnectedComponents,
  topologicalSort,
} from "../src/algorithms/graph";
import { allDistances } from "../src/entries/all-distances";
import { Graph } from "../src/persistent/graph";
import type { AnyGraph } from "../src/persistent/graph";
import type { Acyclic } from "../src/types/reachability";

type Adjacency = Readonly<Record<string, readonly string[]>>;

declare enum EnumAlgoRoute {
  Home = "home",
  Help = "help",
}

// oxlint-disable-next-line vitest/require-hook -- Tests install the runtime values of ambient enums.
Object.assign(globalThis, {
  EnumAlgoRoute: { Home: "home", Help: "help" },
});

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

const pathAdjacency = (count: number): Record<string, string[]> => {
  const adjacency: Record<string, string[]> = {};

  for (let index = 0; index < count; index += 1) {
    adjacency[`v${index}`] = index + 1 < count ? [`v${index + 1}`] : [];
  }

  return adjacency;
};

const cycleAdjacency = (count: number): Record<string, string[]> => {
  const adjacency: Record<string, string[]> = {};

  for (let index = 0; index < count; index += 1) {
    adjacency[`v${index}`] = [`v${(index + 1) % count}`];
  }

  return adjacency;
};

const buildRandomAdjacency = (random: () => number, count: number): Record<string, string[]> => {
  const adjacency: Record<string, string[]> = {};

  for (let index = 0; index < count; index += 1) {
    const targets: string[] = [];
    const targetCount = count === 0 ? 0 : randomInt(random, 4);

    for (let edge = 0; edge < targetCount; edge += 1) {
      targets.push(`v${randomInt(random, count)}`);
    }

    adjacency[`v${index}`] = targets;
  }

  return adjacency;
};

const buildShuffledAdjacency = (random: () => number, count: number): Record<string, string[]> => {
  const names = Array.from({ length: count }, (_, index) => `v${index}`);

  for (let index = names.length - 1; index > 0; index -= 1) {
    const swap = randomInt(random, index + 1);
    const current = names[index];
    const other = names[swap];

    if (current !== undefined && other !== undefined) {
      names[index] = other;
      names[swap] = current;
    }
  }

  const adjacency: Record<string, string[]> = {};

  for (const name of names) {
    const targets: string[] = [];
    const targetCount = count === 0 ? 0 : randomInt(random, 4);

    for (let edge = 0; edge < targetCount; edge += 1) {
      const target = names[randomInt(random, count)];

      if (target !== undefined) {
        targets.push(target);
      }
    }

    adjacency[name] = targets;
  }

  return adjacency;
};

const checkRandomComponentMemberOrder = (seed: number, trials: number): readonly string[] => {
  const random = createRandom(seed);
  const mismatches: string[] = [];
  let grouped = 0;

  for (let trial = 0; trial < trials; trial += 1) {
    const count = 1 + randomInt(random, 8);
    const adjacency = buildShuffledAdjacency(random, count);
    const vertices = Object.keys(adjacency);
    const position = new Map(vertices.map((vertex, index) => [vertex, index]));
    const label = `member order trial ${String(trial)} ${JSON.stringify(adjacency)}`;
    const components = stronglyConnectedComponents(Graph.from(adjacency));

    for (const component of components) {
      if (component.length > 1) {
        grouped += 1;
      }

      for (let index = 1; index < component.length; index += 1) {
        const previous = component[index - 1];
        const current = component[index];
        const previousPosition = previous === undefined ? undefined : position.get(previous);
        const currentPosition = current === undefined ? undefined : position.get(current);

        if (
          previousPosition === undefined ||
          currentPosition === undefined ||
          currentPosition <= previousPosition
        ) {
          mismatches.push(
            `${label}: component ${JSON.stringify(component)} is not in vertex insertion order`
          );
          break;
        }
      }
    }
  }

  if (grouped === 0) {
    mismatches.push("random graphs produced no multi-vertex component");
  }

  return mismatches;
};

const edgeKey = (from: string, to: string): string => `${from}\u0000${to}`;

const referenceDistances = (
  vertices: readonly string[],
  adjacency: Adjacency,
  weight?: (from: string, to: string) => number
): number[][] => {
  const ids = new Map(vertices.map((vertex, index) => [vertex, index]));
  const size = vertices.length;

  const distances = Array.from({ length: size }, (_row, row) =>
    Array.from({ length: size }, (_column, column) =>
      row === column ? 0 : Number.POSITIVE_INFINITY
    )
  );

  for (let row = 0; row < size; row += 1) {
    const from = vertices[row];

    if (from === undefined) {
      continue;
    }

    for (const to of adjacency[from] ?? []) {
      const column = ids.get(to);

      if (column === undefined) {
        continue;
      }

      const cost = weight === undefined ? 1 : weight(from, to);
      const current = distances[row]?.[column] ?? Number.POSITIVE_INFINITY;

      if (cost < current) {
        const rowDistances = distances[row];

        if (rowDistances !== undefined) {
          rowDistances[column] = cost;
        }
      }
    }
  }

  for (let middle = 0; middle < size; middle += 1) {
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        const rowDistances = distances[row];
        const middleDistances = distances[middle];

        if (rowDistances === undefined || middleDistances === undefined) {
          continue;
        }

        const throughMiddle =
          (rowDistances[middle] ?? Number.POSITIVE_INFINITY) +
          (middleDistances[column] ?? Number.POSITIVE_INFINITY);

        if (throughMiddle < (rowDistances[column] ?? Number.POSITIVE_INFINITY)) {
          rowDistances[column] = throughMiddle;
        }
      }
    }
  }

  return distances;
};

const hasCycle = (vertices: readonly string[], adjacency: Adjacency): boolean => {
  const distances = referenceDistances(vertices, adjacency);

  for (let row = 0; row < vertices.length; row += 1) {
    const from = vertices[row];

    if (from === undefined) {
      continue;
    }

    for (const to of adjacency[from] ?? []) {
      const column = vertices.indexOf(to);

      if (column === -1) {
        continue;
      }

      if ((distances[column]?.[row] ?? Number.POSITIVE_INFINITY) !== Number.POSITIVE_INFINITY) {
        return true;
      }
    }
  }

  return false;
};

const isPathValid = (
  adjacency: Adjacency,
  path: readonly [string, ...string[]],
  from: string,
  to: string,
  weight?: (from: string, to: string) => number
): number | undefined => {
  if (path[0] !== from || path.at(-1) !== to) {
    return undefined;
  }

  let cost = 0;

  for (let index = 0; index + 1 < path.length; index += 1) {
    const source = path[index];
    const target = path[index + 1];

    if (source === undefined || target === undefined) {
      return undefined;
    }

    if (!(adjacency[source] ?? []).includes(target)) {
      return undefined;
    }

    cost += weight === undefined ? 1 : weight(source, target);
  }

  return cost;
};

const mutualComponents = (
  vertices: readonly string[],
  distances: readonly (readonly number[])[]
): readonly (readonly string[])[] => {
  const indexOf = new Map(vertices.map((vertex, index) => [vertex, index]));
  const assigned = new Set<string>();
  const groups: (readonly string[])[] = [];

  for (const vertex of vertices) {
    if (assigned.has(vertex)) {
      continue;
    }

    const row = indexOf.get(vertex);

    if (row === undefined) {
      continue;
    }

    const group: string[] = [];

    for (const other of vertices) {
      const column = indexOf.get(other);

      if (column === undefined) {
        continue;
      }

      const forward = distances[row]?.[column] ?? Number.POSITIVE_INFINITY;
      const backward = distances[column]?.[row] ?? Number.POSITIVE_INFINITY;

      if (forward !== Number.POSITIVE_INFINITY && backward !== Number.POSITIVE_INFINITY) {
        assigned.add(other);
        group.push(other);
      }
    }

    groups.push(group);
  }

  return groups;
};

const sameGroups = (
  actual: readonly (readonly string[])[],
  expected: readonly (readonly string[])[]
): boolean => {
  if (actual.length !== expected.length) {
    return false;
  }

  const expectedSets = new Set(expected.map((group) => [...group].toSorted().join("\u0000")));
  const actualSets = actual.map((group) => [...group].toSorted().join("\u0000"));

  return actualSets.every((group) => expectedSets.has(group));
};

const checkOrderResult = (
  graph: Graph<Adjacency>,
  adjacency: Adjacency,
  vertices: readonly string[],
  cyclic: boolean,
  label: string,
  mismatches: string[]
): void => {
  const order = topologicalSort(graph);

  if (order === undefined) {
    if (!cyclic) {
      mismatches.push(`${label}: topologicalSort returned undefined for a DAG`);
    }

    return;
  }

  if (cyclic) {
    mismatches.push(`${label}: topologicalSort returned an order for a cycle`);
  }

  if (order.length !== vertices.length || new Set(order).size !== vertices.length) {
    mismatches.push(`${label}: topologicalSort is not a permutation: ${JSON.stringify(order)}`);
  }

  const position = new Map(order.map((vertex, index) => [vertex, index]));

  for (const vertex of vertices) {
    if (!position.has(vertex)) {
      mismatches.push(`${label}: topologicalSort is missing ${vertex}`);
    }

    for (const target of adjacency[vertex] ?? []) {
      if ((position.get(vertex) ?? 0) >= (position.get(target) ?? -1)) {
        mismatches.push(`${label}: topologicalSort puts ${target} before ${vertex}`);
      }
    }
  }
};

const checkCycleResult = (
  graph: Graph<Adjacency>,
  adjacency: Adjacency,
  cyclic: boolean,
  label: string,
  mismatches: string[]
): void => {
  const cycle = findCycle(graph);

  if (cycle === undefined) {
    if (cyclic) {
      mismatches.push(`${label}: findCycle missed a cycle`);
    }

    return;
  }

  if (!cyclic) {
    mismatches.push(`${label}: findCycle reported a cycle in a DAG`);
  }

  if (new Set(cycle).size !== cycle.length) {
    mismatches.push(`${label}: findCycle repeated a vertex: ${JSON.stringify(cycle)}`);
  }

  if (cycle.length > 1 && cycle[0] === cycle.at(-1)) {
    mismatches.push(`${label}: findCycle repeated the first vertex at the end`);
  }

  for (let index = 0; index < cycle.length; index += 1) {
    const source = cycle[index];
    const target = cycle[(index + 1) % cycle.length];

    if (
      source === undefined ||
      target === undefined ||
      !(adjacency[source] ?? []).includes(target)
    ) {
      mismatches.push(`${label}: findCycle has a broken edge at ${String(index)}`);
    }
  }
};

const checkComponentResult = (
  graph: Graph<Adjacency>,
  adjacency: Adjacency,
  vertices: readonly string[],
  distances: readonly (readonly number[])[],
  label: string,
  mismatches: string[]
): void => {
  const components = stronglyConnectedComponents(graph);
  const expectedGroups = mutualComponents(vertices, distances);

  if (!sameGroups(components, expectedGroups)) {
    mismatches.push(
      `${label}: components ${JSON.stringify(components)} !== ${JSON.stringify(expectedGroups)}`
    );
  }

  const componentIndex = new Map<string, number>();

  for (const [index, component] of components.entries()) {
    for (const vertex of component) {
      componentIndex.set(vertex, index);
    }
  }

  for (const vertex of vertices) {
    for (const target of adjacency[vertex] ?? []) {
      const fromComponent = componentIndex.get(vertex);
      const toComponent = componentIndex.get(target);

      if (
        fromComponent !== undefined &&
        toComponent !== undefined &&
        fromComponent !== toComponent &&
        fromComponent >= toComponent
      ) {
        mismatches.push(`${label}: components put ${target} before ${vertex}`);
      }
    }
  }
};

const checkDistanceMap = (
  actual: ReadonlyMap<string, number>,
  vertices: readonly string[],
  expectedRow: readonly number[],
  label: string,
  mismatches: string[]
): void => {
  const ids = new Map(vertices.map((vertex, index) => [vertex, index]));
  let previous = -1;

  for (const [vertex, distance] of actual) {
    const column = ids.get(vertex);

    if (column === undefined) {
      mismatches.push(`${label}: distancesFrom has unknown ${vertex}`);
      continue;
    }

    if (distance !== expectedRow[column]) {
      mismatches.push(
        `${label}: distancesFrom[${vertex}] ${String(distance)} !== ${String(expectedRow[column])}`
      );
    }

    if (distance < previous) {
      mismatches.push(`${label}: distancesFrom is out of distance order`);
    }

    previous = distance;
  }

  for (let column = 0; column < vertices.length; column += 1) {
    const expected = expectedRow[column] ?? Number.POSITIVE_INFINITY;
    const vertex = vertices[column];

    if (vertex === undefined) {
      continue;
    }

    if (expected === Number.POSITIVE_INFINITY) {
      if (actual.has(vertex)) {
        mismatches.push(`${label}: distancesFrom reached unreachable ${vertex}`);
      }
    } else if (!actual.has(vertex)) {
      mismatches.push(`${label}: distancesFrom missed ${vertex}`);
    }
  }
};

const checkUnweightedDistances = (
  graph: Graph<Adjacency>,
  adjacency: Adjacency,
  vertices: readonly string[],
  distances: readonly (readonly number[])[],
  label: string,
  mismatches: string[]
): void => {
  for (let sourceIndex = 0; sourceIndex < vertices.length; sourceIndex += 1) {
    const from = vertices[sourceIndex];

    if (from === undefined) {
      continue;
    }

    const expectedRow = distances[sourceIndex] ?? [];

    checkDistanceMap(distancesFrom(graph, from), vertices, expectedRow, label, mismatches);

    for (let column = 0; column < vertices.length; column += 1) {
      const to = vertices[column];

      if (to === undefined) {
        continue;
      }

      const expected = expectedRow[column] ?? Number.POSITIVE_INFINITY;
      const result = shortestPath(graph, from, to);

      if (expected === Number.POSITIVE_INFINITY) {
        if (result !== undefined) {
          mismatches.push(`${label}: shortestPath(${from}, ${to}) should be undefined`);
        }
      } else if (result === undefined) {
        mismatches.push(`${label}: shortestPath(${from}, ${to}) is missing`);
      } else {
        const cost = isPathValid(adjacency, result.path, from, to);

        if (cost !== result.distance || cost !== expected) {
          mismatches.push(
            `${label}: shortestPath(${from}, ${to}) distance ${String(result.distance)} !== ${String(expected)}`
          );
        }
      }
    }
  }
};

const checkWeightedDistances = (
  graph: Graph<Adjacency>,
  adjacency: Adjacency,
  vertices: readonly string[],
  distances: readonly (readonly number[])[],
  weight: (from: string, to: string) => number,
  label: string,
  mismatches: string[]
): void => {
  for (let sourceIndex = 0; sourceIndex < vertices.length; sourceIndex += 1) {
    const from = vertices[sourceIndex];

    if (from === undefined) {
      continue;
    }

    const expectedRow = distances[sourceIndex] ?? [];

    checkDistanceMap(distancesFrom(graph, from, weight), vertices, expectedRow, label, mismatches);

    for (let column = 0; column < vertices.length; column += 1) {
      const to = vertices[column];

      if (to === undefined) {
        continue;
      }

      const expected = expectedRow[column] ?? Number.POSITIVE_INFINITY;
      const result = shortestPath(graph, from, to, weight);

      if (expected === Number.POSITIVE_INFINITY) {
        if (result !== undefined) {
          mismatches.push(`${label}: weighted shortestPath(${from}, ${to}) should be undefined`);
        }
      } else if (result === undefined) {
        mismatches.push(`${label}: weighted shortestPath(${from}, ${to}) is missing`);
      } else {
        const cost = isPathValid(adjacency, result.path, from, to, weight);

        if (cost !== result.distance || cost !== expected) {
          mismatches.push(
            `${label}: weighted shortestPath(${from}, ${to}) ${String(result.distance)} !== ${String(expected)}`
          );
        }
      }
    }
  }
};

const checkRandomMismatches = (seed: number, trials: number): readonly string[] => {
  const random = createRandom(seed);
  const mismatches: string[] = [];

  for (let trial = 0; trial < trials; trial += 1) {
    const count = randomInt(random, 8);
    const adjacency = buildRandomAdjacency(random, count);
    const vertices = Object.keys(adjacency);
    const graph = Graph.from(adjacency);
    const distances = referenceDistances(vertices, adjacency);
    const cyclic = hasCycle(vertices, adjacency);
    const label = `trial ${String(trial)} ${JSON.stringify(adjacency)}`;

    checkOrderResult(graph, adjacency, vertices, cyclic, label, mismatches);
    checkCycleResult(graph, adjacency, cyclic, label, mismatches);
    checkComponentResult(graph, adjacency, vertices, distances, label, mismatches);
    checkUnweightedDistances(graph, adjacency, vertices, distances, label, mismatches);
  }

  return mismatches;
};

const checkWeightedMismatches = (seed: number, trials: number): readonly string[] => {
  const random = createRandom(seed);
  const mismatches: string[] = [];
  const weightChoices = [0, 0, 1, 2, 5, Number.POSITIVE_INFINITY];

  for (let trial = 0; trial < trials; trial += 1) {
    const count = 1 + randomInt(random, 6);
    const adjacency = buildRandomAdjacency(random, count);
    const vertices = Object.keys(adjacency);
    const weights = new Map<string, number>();

    for (const vertex of vertices) {
      for (const target of adjacency[vertex] ?? []) {
        weights.set(
          edgeKey(vertex, target),
          weightChoices[randomInt(random, weightChoices.length)] ?? 1
        );
      }
    }

    const weight = (from: string, to: string): number =>
      weights.get(edgeKey(from, to)) ?? Number.POSITIVE_INFINITY;

    const graph = Graph.from(adjacency);
    const distances = referenceDistances(vertices, adjacency, weight);
    const label = `weighted trial ${String(trial)} ${JSON.stringify(adjacency)} ${JSON.stringify([...weights])}`;

    checkWeightedDistances(graph, adjacency, vertices, distances, weight, label, mismatches);
  }

  return mismatches;
};

const defined = <T>(value: T | undefined): T => {
  if (value === undefined) {
    throw new Error("Expected a defined value");
  }

  return value;
};

const pairWeights = (
  entries: readonly (readonly [string, number])[]
): ((from: string, to: string) => number) => {
  const weights = new Map(entries);

  return (from, to) => weights.get(`${from}>${to}`) ?? Number.POSITIVE_INFINITY;
};

const countingWeight =
  (
    entries: ReadonlyMap<string, number>,
    counter: { calls: number }
  ): ((from: string, to: string) => number) =>
  (from, to) => {
    counter.calls += 1;

    return entries.get(`${from}>${to}`) ?? 5;
  };

const infiniteWeight = (): number => Number.POSITIVE_INFINITY;

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any, so its effect on inference needs a test.
const loose = (value: string): any => value;

const branded = (value: string): string & { readonly brand?: "id" } => value;

const textValue = (value: string): string => value;

const buildChain = (count: number): Record<string, string[]> => {
  const adjacency: Record<string, string[]> = {};

  for (let index = 0; index < count; index += 1) {
    adjacency[`v${index}`] = index + 1 < count ? [`v${index + 1}`] : [];
  }

  return adjacency;
};

const openNeighbors = (
  graph: Graph<{ a: readonly [] }, PropertyKey>,
  name: string
): readonly string[] => (graph.hasVertex(name) ? graph.neighbors(name) : []);

const chooseReachable = (flag: boolean): "a" | "b" => (flag ? "a" : "b");

const chooseMixed = (flag: boolean): "a" | "d" => (flag ? "a" : "d");

describe("graph.vertices", () => {
  it("returns the frozen insertion order shared between calls", () => {
    const graph = Graph.from({ c: ["a"], a: [], b: ["c"] });
    const vertices = graph.vertices();

    expect(vertices).toStrictEqual(["c", "a", "b"]);
    expect(graph.vertices()).toBe(vertices);
    expect(Object.isFrozen(vertices)).toBe(true);

    expectTypeOf(vertices).toEqualTypeOf<readonly ("c" | "a" | "b")[]>();
    expectTypeOf(Graph.from({ a: [] }).vertices()).toEqualTypeOf<readonly "a"[]>();
  });
});

describe("graph algorithms", () => {
  it("sorts acyclic graphs and detects cycles", () => {
    expect(topologicalSort(Graph.from({}))).toStrictEqual([]);
    expect(topologicalSort(Graph.from({ only: [] }))).toStrictEqual(["only"]);
    expect(topologicalSort(Graph.from({ a: ["a"] }))).toBeUndefined();
    expect(topologicalSort(Graph.from({ a: ["b"], b: ["a"] }))).toBeUndefined();
    expect(topologicalSort(Graph.from({ a: ["b", "b"], b: [] }))).toStrictEqual(["a", "b"]);
    expect(topologicalSort(Graph.from({ a: ["b"], b: [], c: ["d"], d: [] }))).toStrictEqual([
      "a",
      "c",
      "b",
      "d",
    ]);
    expect(
      topologicalSort(
        Graph.from({ start: ["left", "right"], left: ["end"], right: ["end"], end: [] })
      )
    ).toStrictEqual(["start", "left", "right", "end"]);

    expect(findCycle(Graph.from({}))).toBeUndefined();
    expect(findCycle(Graph.from({ only: [] }))).toBeUndefined();
    expect(findCycle(Graph.from({ a: ["a"] }))).toStrictEqual(["a"]);
    expect(findCycle(Graph.from({ a: ["b"], b: ["a"] }))).toStrictEqual(["a", "b"]);
    expect(findCycle(Graph.from({ start: ["next"], next: [], a: ["b"], b: ["a"] }))).toStrictEqual([
      "a",
      "b",
    ]);
    expect(findCycle(Graph.from({ a: ["a", "b"], b: ["b"] }))).toStrictEqual(["a"]);
  });

  it("finds shortest paths and distances in unweighted graphs", () => {
    const graph = Graph.from({
      start: ["left", "right"],
      left: ["end"],
      right: ["end"],
      end: [],
      other: ["other"],
    });

    expect(shortestPath(graph, "start", "end")).toStrictEqual({
      path: ["start", "left", "end"],
      distance: 2,
    });
    expect(shortestPath(graph, "start", "start")).toStrictEqual({
      path: ["start"],
      distance: 0,
    });
    expect(shortestPath(graph, "end", "start")).toBeUndefined();
    expect(shortestPath(graph, "other", "start")).toBeUndefined();
    expect(shortestPath(graph, "start", "other")).toBeUndefined();

    expect([...distancesFrom(graph, "start")]).toStrictEqual([
      ["start", 0],
      ["left", 1],
      ["right", 1],
      ["end", 2],
    ]);
    expect([...distancesFrom(graph, "end")]).toStrictEqual([["end", 0]]);
    expect([...distancesFrom(graph, "other")]).toStrictEqual([["other", 0]]);
  });

  it("supports weighted paths, zero weights and Infinity edges", () => {
    const graph = Graph.from({
      start: ["cheap", "direct", "blocked"],
      cheap: ["end"],
      direct: ["end"],
      blocked: ["end"],
      end: [],
    });

    const weight = pairWeights([
      ["start>cheap", 2],
      ["cheap>end", 0],
      ["start>direct", 5],
      ["direct>end", 1],
      ["start>blocked", Number.POSITIVE_INFINITY],
      ["blocked>end", 1],
    ]);

    expect(shortestPath(graph, "start", "end", weight)).toStrictEqual({
      path: ["start", "cheap", "end"],
      distance: 2,
    });
    expect(shortestPath(graph, "start", "start", weight)).toStrictEqual({
      path: ["start"],
      distance: 0,
    });
    expect([...distancesFrom(graph, "start", weight)]).toStrictEqual([
      ["start", 0],
      ["cheap", 2],
      ["end", 2],
      ["direct", 5],
    ]);
    expect([...distancesFrom(graph, "blocked", weight)]).toStrictEqual([
      ["blocked", 0],
      ["end", 1],
    ]);

    const infinite = Graph.from({ a: ["b"], b: [] });

    expect(shortestPath(infinite, "a", "b", infiniteWeight)).toBeUndefined();
    expect([...distancesFrom(infinite, "a", infiniteWeight)]).toStrictEqual([["a", 0]]);
  });

  it("rejects negative and NaN weights and stops a weighted search early", () => {
    const graph = Graph.from({ a: ["b", "c"], b: [], c: ["d"], d: [] });

    expect(() => shortestPath(graph, "a", "b", () => -1)).toThrow(RangeError);
    expect(() => shortestPath(graph, "a", "b", () => Number.NaN)).toThrow(RangeError);
    expect(() => distancesFrom(graph, "a", () => -0.5)).toThrow(RangeError);
    expect(() => distancesFrom(graph, "a", () => Number.NaN)).toThrow(RangeError);

    const counter = { calls: 0 };

    const weight = countingWeight(
      new Map([
        ["a>b", 1],
        ["a>c", 5],
        ["c>d", 5],
      ]),
      counter
    );

    expect(shortestPath(graph, "a", "b", weight)).toStrictEqual({
      path: ["a", "b"],
      distance: 1,
    });
    expect(counter.calls).toBe(2);

    counter.calls = 0;

    const distances = distancesFrom(graph, "a", weight);

    expect(distances.get("d")).toBe(10);
    expect(counter.calls).toBe(3);
  });

  it("handles unknown vertices on open graphs", () => {
    const adjacency: Record<string, string[]> = { a: ["b"], b: [] };
    const graph = Graph.from(adjacency);

    expect(shortestPath(graph, "missing", "a")).toBeUndefined();
    expect(shortestPath(graph, "a", "missing")).toBeUndefined();
    expect(shortestPath(graph, "missing", "missing")).toBeUndefined();
    expect(shortestPath(graph, "missing", "a", () => 1)).toBeUndefined();
    expect([...distancesFrom(graph, "missing")]).toStrictEqual([]);
    expect([...distancesFrom(graph, "missing", () => 1)]).toStrictEqual([]);
  });

  it("uses ordinary maps for special vertex names", () => {
    const graph = Graph.from({
      ["__proto__"]: ["constructor"],
      constructor: ["__proto__"],
      toString: [],
    });

    expect(topologicalSort(graph)).toBeUndefined();
    expect(findCycle(graph)).toStrictEqual(["__proto__", "constructor"]);
    expect(shortestPath(graph, "__proto__", "constructor")).toStrictEqual({
      path: ["__proto__", "constructor"],
      distance: 1,
    });
    expect([...distancesFrom(graph, "constructor")]).toStrictEqual([
      ["constructor", 0],
      ["__proto__", 1],
    ]);
    expect(stronglyConnectedComponents(graph)).toStrictEqual([
      ["__proto__", "constructor"],
      ["toString"],
    ]);
  });

  it("computes strongly connected components in topological order", () => {
    expect(stronglyConnectedComponents(Graph.from({}))).toStrictEqual([]);
    expect(stronglyConnectedComponents(Graph.from({ a: [] }))).toStrictEqual([["a"]]);
    expect(stronglyConnectedComponents(Graph.from({ a: ["a"] }))).toStrictEqual([["a"]]);
    expect(stronglyConnectedComponents(Graph.from({ a: ["b"], b: ["a"] }))).toStrictEqual([
      ["a", "b"],
    ]);
    expect(
      stronglyConnectedComponents(Graph.from({ a: ["b"], b: ["a", "c"], c: [], d: [] }))
    ).toStrictEqual([["a", "b"], ["d"], ["c"]]);
    expect(
      stronglyConnectedComponents(Graph.from({ a: ["b", "b"], b: ["c"], c: ["a"], d: ["c"] }))
    ).toStrictEqual([["d"], ["a", "b", "c"]]);

    const components = stronglyConnectedComponents(Graph.from({ a: ["b"], b: ["a"] }));

    expect(Object.isFrozen(components)).toBe(true);
    expect(Object.isFrozen(components[0])).toBe(true);
  });

  it("orders newly ready components by outgoing edge discovery, not vertex insertion", () => {
    const byInsertion = Graph.from({ a: ["b", "c"], b: [], c: [] });
    const reversedEdges = Graph.from({ a: ["c", "b"], b: [], c: [] });

    expect(byInsertion.vertices()).toStrictEqual(["a", "b", "c"]);
    expect(reversedEdges.vertices()).toStrictEqual(["a", "b", "c"]);
    expect(stronglyConnectedComponents(byInsertion)).toStrictEqual([["a"], ["b"], ["c"]]);
    expect(stronglyConnectedComponents(reversedEdges)).toStrictEqual([["a"], ["c"], ["b"]]);
  });

  it("keeps the members of each component in vertex insertion order on random graphs", () => {
    expect(checkRandomComponentMemberOrder(20_261_230, 300)).toStrictEqual([]);
  });

  it("matches simple references on random graphs and collects mismatches once", () => {
    expect(checkRandomMismatches(20_261_230, 120)).toStrictEqual([]);
  });

  it("matches Floyd-Warshall on random weighted graphs and collects mismatches once", () => {
    expect(checkWeightedMismatches(77, 60)).toStrictEqual([]);
  });

  it("handles a 200,000-vertex chain without recursion", () => {
    const count = 200_000;
    const graph = Graph.from(pathAdjacency(count));
    const last = `v${count - 1}`;

    expect(defined(topologicalSort(graph))).toHaveLength(count);
    expect(findCycle(graph)).toBeUndefined();

    const result = defined(shortestPath(graph, "v0", last));

    expect(result.distance).toBe(count - 1);
    expect(result.path).toHaveLength(count);
    expect(distancesFrom(graph, "v0").size).toBe(count);

    const components = stronglyConnectedComponents(graph);

    expect(components).toHaveLength(count);
    expect(components[0]).toStrictEqual(["v0"]);
    expect(components[count - 1]).toStrictEqual([last]);
  });

  it("reads adjacency array positions instead of their iterators", () => {
    const edges: readonly ["b"] = ["b"];
    Object.assign(edges, {
      [Symbol.iterator]() {
        return [].values();
      },
    });
    const graph = Graph.from({ a: edges, b: [] });

    expect([
      graph.hasEdge("a", "b"),
      graph.canReach("a", "b"),
      graph.neighbors("a"),
      topologicalSort(graph),
      findCycle(graph),
      shortestPath(graph, "a", "b"),
      [...distancesFrom(graph, "a")],
      allDistances(graph).distance("a", "b"),
    ]).toStrictEqual([
      true,
      true,
      ["b"],
      ["a", "b"],
      undefined,
      { path: ["a", "b"], distance: 1 },
      [
        ["a", 0],
        ["b", 1],
      ],
      1,
    ]);
  });

  it("handles a 200,000-vertex cycle without recursion", () => {
    const count = 200_000;
    const graph = Graph.from(cycleAdjacency(count));
    const last = `v${count - 1}`;

    expect(topologicalSort(graph)).toBeUndefined();

    const cycle = defined(findCycle(graph));

    expect(cycle).toHaveLength(count);
    expect(cycle[0]).toBe("v0");
    expect(cycle[count - 1]).toBe(last);

    const result = defined(shortestPath(graph, "v0", last));

    expect(result.distance).toBe(count - 1);
    expect(result.path).toHaveLength(count);
    expect(distancesFrom(graph, "v0").size).toBe(count);

    const components = stronglyConnectedComponents(graph);
    const component = defined(components[0]);

    expect(components).toHaveLength(1);
    expect(component).toHaveLength(count);
    expect(component[0]).toBe("v0");
    expect(component[count - 1]).toBe(last);
  });
});

describe("graph algorithm types", () => {
  it("infers exact topological and cycle answers for closed small graphs", () => {
    const dag = Graph.from({ a: ["b", "c"], b: ["c"], c: [] });
    const cycle = Graph.from({ a: ["b"], b: ["a"] });
    const self = Graph.from({ a: ["a"] });
    const open: Graph<Adjacency> = Graph.from({ a: ["b"], b: [] });

    const dagOrder = topologicalSort(dag);
    const cycleOrder = topologicalSort(cycle);
    const selfOrder = topologicalSort(self);
    const openOrder = topologicalSort(open);
    const dagCycle = findCycle(dag);
    const cycleCycle = findCycle(cycle);
    const selfCycle = findCycle(self);
    const openCycle = findCycle(open);

    expectTypeOf(dagOrder).toEqualTypeOf<readonly ("a" | "b" | "c")[]>();
    expectTypeOf(cycleOrder).toEqualTypeOf<undefined>();
    expectTypeOf(selfOrder).toEqualTypeOf<undefined>();
    expectTypeOf(openOrder).toEqualTypeOf<readonly string[] | undefined>();
    expectTypeOf(dagCycle).toEqualTypeOf<undefined>();
    expectTypeOf(cycleCycle).toEqualTypeOf<readonly ["a" | "b", ...("a" | "b")[]]>();
    expectTypeOf(selfCycle).toEqualTypeOf<readonly ["a", ..."a"[]]>();
    expectTypeOf(openCycle).toEqualTypeOf<readonly [string, ...string[]] | undefined>();
    expectTypeOf<Acyclic<{ a: readonly ["b"]; b: readonly [] }>>().toEqualTypeOf<true>();
    expectTypeOf<Acyclic<{ a: readonly ["a"] }>>().toEqualTypeOf<false>();
    expectTypeOf<Acyclic<{ a: readonly "b"[] }>>().toEqualTypeOf<boolean>();

    expect(dagOrder).toStrictEqual(["a", "b", "c"]);
    expect(cycleOrder).toBeUndefined();
    expect(openCycle).toBeUndefined();
  });

  it("infers exact shortest-path results for closed small graphs", () => {
    const dag = Graph.from({ a: ["b", "c"], b: ["c"], c: [], d: [] });
    const open: Graph<Adjacency> = Graph.from({ a: ["b"], b: [] });

    const reachable = shortestPath(dag, "a", "c");
    const same = shortestPath(dag, "b", "b");
    const unreachable = shortestPath(dag, "c", "a");
    const openResult = shortestPath(open, "a", "c");
    const weightedReachable = shortestPath(dag, "a", "c", () => 1);
    const weightedUnreachable = shortestPath(dag, "c", "a", () => 1);
    const weightedInfinite = shortestPath(dag, "a", "c", () => Number.POSITIVE_INFINITY);
    const openWeighted = shortestPath(open, "a", "c", () => 1);
    const distances = distancesFrom(dag, "a");
    const components = stronglyConnectedComponents(dag);

    expectTypeOf(reachable).toEqualTypeOf<{
      readonly path: readonly ["a" | "b" | "c" | "d", ...("a" | "b" | "c" | "d")[]];
      readonly distance: number;
    }>();
    expectTypeOf(same).toEqualTypeOf<{
      readonly path: readonly ["a" | "b" | "c" | "d", ...("a" | "b" | "c" | "d")[]];
      readonly distance: number;
    }>();
    expectTypeOf(unreachable).toEqualTypeOf<undefined>();
    expectTypeOf(openResult).toEqualTypeOf<
      { readonly path: readonly [string, ...string[]]; readonly distance: number } | undefined
    >();
    expectTypeOf(weightedReachable).toEqualTypeOf<
      | {
          readonly path: readonly ["a" | "b" | "c" | "d", ...("a" | "b" | "c" | "d")[]];
          readonly distance: number;
        }
      | undefined
    >();
    expectTypeOf(weightedUnreachable).toEqualTypeOf<undefined>();
    expectTypeOf(weightedInfinite).toEqualTypeOf<
      | {
          readonly path: readonly ["a" | "b" | "c" | "d", ...("a" | "b" | "c" | "d")[]];
          readonly distance: number;
        }
      | undefined
    >();
    expectTypeOf(openWeighted).toEqualTypeOf<
      { readonly path: readonly [string, ...string[]]; readonly distance: number } | undefined
    >();
    expectTypeOf(distances).toEqualTypeOf<ReadonlyMap<"a" | "b" | "c" | "d", number>>();
    expectTypeOf(components).toEqualTypeOf<
      readonly (readonly ["a" | "b" | "c" | "d", ...("a" | "b" | "c" | "d")[]])[]
    >();
    expectTypeOf(dag.vertices()).toEqualTypeOf<readonly ("a" | "b" | "c" | "d")[]>();

    const allReach = Graph.from({ a: ["c"], b: ["c"], c: [] });
    const mixed = Graph.from({ a: ["c"], c: [], d: [] });
    // oxlint-disable-next-line typescript/no-unsafe-argument -- An untyped name must not select an exact answer.
    const untypedResult = shortestPath(allReach, loose("a"), "c");
    // oxlint-disable-next-line typescript/no-unsafe-argument -- An untyped name must not select an exact answer.
    const untypedTarget = shortestPath(allReach, "a", loose("c"));

    const unionReachable = shortestPath(allReach, chooseReachable(true), "c");

    const unionMixed = shortestPath(mixed, chooseMixed(true), "c");
    const brandedOpen = shortestPath(open, branded("a"), "c");
    // oxlint-disable-next-line typescript/no-unsafe-argument -- an untyped vertex must still widen the answer
    const untypedDistances = distancesFrom(allReach, loose("a"));

    expectTypeOf(untypedResult).toEqualTypeOf<
      | {
          readonly path: readonly ["a" | "b" | "c", ...("a" | "b" | "c")[]];
          readonly distance: number;
        }
      | undefined
    >();
    expectTypeOf(untypedTarget).toEqualTypeOf<
      | {
          readonly path: readonly ["a" | "b" | "c", ...("a" | "b" | "c")[]];
          readonly distance: number;
        }
      | undefined
    >();
    expectTypeOf(unionReachable).toEqualTypeOf<{
      readonly path: readonly ["a" | "b" | "c", ...("a" | "b" | "c")[]];
      readonly distance: number;
    }>();
    expectTypeOf(unionMixed).toEqualTypeOf<
      | {
          readonly path: readonly ["a" | "c" | "d", ...("a" | "c" | "d")[]];
          readonly distance: number;
        }
      | undefined
    >();
    expectTypeOf(brandedOpen).toEqualTypeOf<
      { readonly path: readonly [string, ...string[]]; readonly distance: number } | undefined
    >();
    expectTypeOf(untypedDistances).toEqualTypeOf<ReadonlyMap<"a" | "b" | "c", number>>();

    // @ts-expect-error -- unknown vertices are rejected on closed graphs
    shortestPath(dag, "missing", "c");
    // @ts-expect-error -- unknown vertices are rejected on closed graphs
    shortestPath(dag, "a", "missing");
    // @ts-expect-error -- unknown vertices are rejected on closed graphs
    distancesFrom(dag, "missing");
    // @ts-expect-error -- the weight must return a number
    shortestPath(dag, "a", "c", () => "heavy");
    // @ts-expect-error -- the weight must return a number
    distancesFrom(dag, "a", () => "heavy");
    // @ts-expect-error -- topologicalSort takes only a graph
    topologicalSort(dag, "a");
    // @ts-expect-error -- findCycle takes only a graph
    findCycle(dag, "a");
  });
});

export const rejectedClosedDynamic = (): void => {
  const graph = Graph.from({ a: ["b"], b: [] });
  const name = textValue("a");

  // @ts-expect-error -- a closed graph rejects a broad dynamic lookup name
  graph.neighbors(name);
  // @ts-expect-error -- a closed graph rejects a broad dynamic lookup name
  graph.canReach(name, "b");
  // @ts-expect-error -- a closed graph rejects a broad dynamic lookup name
  graph.hasEdge(name, "b");
  // @ts-expect-error -- a closed graph rejects a broad dynamic lookup name
  shortestPath(graph, name, "b");
};

export const rejectedOpenGraph = (): void => {
  const full: { a: readonly []; b: readonly ["b"] } = { a: [], b: ["b"] };
  const view: { a: readonly [] } = full;
  const open = Graph.from(view);

  // @ts-expect-error -- an unknown literal stays an error on an open graph
  open.neighbors("zzz");
  // @ts-expect-error -- an unknown literal stays an error on an open graph
  open.canReach("zzz", "a");
  // @ts-expect-error -- an unknown literal stays an error on an open graph
  open.hasEdge("a", "zzz");
  // @ts-expect-error -- an unknown literal stays an error on an open graph
  shortestPath(open, "zzz", "a");
};

const protoInput = (input: { __proto__: readonly []; a: readonly [] }) => {
  const graph = Graph.from(input);

  expectTypeOf(graph.vertices()).toEqualTypeOf<readonly string[]>();
  expectTypeOf(graph.neighbors("a")).toEqualTypeOf<readonly []>();
  expectTypeOf(topologicalSort(graph)).toEqualTypeOf<readonly string[] | undefined>();

  return graph;
};

describe("open graph keys and numeric spellings", () => {
  it("widens mutable records and keeps named answers exact", () => {
    const full: { a: readonly []; b: readonly ["b"] } = { a: [], b: ["b"] };
    const view: { a: readonly [] } = full;
    const open = Graph.from(view);

    const order = topologicalSort(open);
    const cycle = findCycle(open);
    const components = stronglyConnectedComponents(open);
    const neighbors = open.neighbors("a");
    const reach = open.canReach("a", "a");
    const path = shortestPath(open, "a", "a");

    expectTypeOf(open.vertices()).toEqualTypeOf<readonly string[]>();
    expectTypeOf(order).toEqualTypeOf<readonly string[] | undefined>();
    expectTypeOf(cycle).toEqualTypeOf<readonly [string, ...string[]] | undefined>();
    expectTypeOf(components).toEqualTypeOf<readonly (readonly [string, ...string[]])[]>();
    expectTypeOf(neighbors).toEqualTypeOf<readonly []>();
    expectTypeOf(reach).toEqualTypeOf<true>();
    expectTypeOf(open.hasVertex("a")).toEqualTypeOf<boolean>();
    expectTypeOf(path).toEqualTypeOf<{
      readonly path: readonly ["a", ..."a"[]];
      readonly distance: number;
    }>();

    const dynamicVertex = textValue("b");

    for (const vertex of open.vertices()) {
      open.neighbors(vertex);
    }

    expectTypeOf(open.neighbors(dynamicVertex)).toEqualTypeOf<readonly string[]>();
    expectTypeOf(open.canReach(dynamicVertex, "a")).toEqualTypeOf<boolean>();
    expectTypeOf(open.hasEdge("a", dynamicVertex)).toEqualTypeOf<boolean>();
    expectTypeOf(shortestPath(open, dynamicVertex, "a")).toEqualTypeOf<
      { readonly path: readonly [string, ...string[]]; readonly distance: number } | undefined
    >();

    // @ts-expect-error -- hidden vertices may make the graph cyclic
    const wrongOrder: readonly "a"[] = topologicalSort(Graph.from(view));
    // @ts-expect-error -- hidden vertices appear in the vertex list
    const wrongVertices: readonly "a"[] = Graph.from(view).vertices();

    expect([wrongOrder, wrongVertices]).toStrictEqual([undefined, ["a", "b"]]);
    expect([open.vertices(), order, cycle, components.length]).toStrictEqual([
      ["a", "b"],
      undefined,
      ["b"],
      2,
    ]);
    expect([neighbors, reach, path]).toStrictEqual([[], true, { path: ["a"], distance: 0 }]);
    expect([
      openNeighbors(open, "b"),
      open.neighbors(dynamicVertex),
      open.canReach(dynamicVertex, "a"),
      open.hasEdge("a", dynamicVertex),
    ]).toStrictEqual([["b"], ["b"], false, false]);

    const closed = Graph.from({ a: ["b"], b: [] });

    expectTypeOf(closed.vertices()).toEqualTypeOf<readonly ("a" | "b")[]>();
    expectTypeOf(closed.neighbors("a")).toEqualTypeOf<readonly ["b"]>();
    expectTypeOf(closed.canReach("a", "b")).toEqualTypeOf<true>();

    expect([closed.vertices(), topologicalSort(closed)]).toStrictEqual([
      ["a", "b"],
      ["a", "b"],
    ]);

    const looped = Graph.from(buildChain(4));
    const loopKey = textValue("v0");

    expectTypeOf(looped.vertices()).toEqualTypeOf<readonly string[]>();
    expectTypeOf(looped.neighbors(loopKey)).toEqualTypeOf<readonly string[]>();

    expect([...looped.vertices()].map((vertex) => looped.neighbors(vertex).length)).toStrictEqual([
      1, 1, 1, 0,
    ]);

    expect(looped.canReach(loopKey, "v3")).toBe(true);
  });

  it("uses string spellings for numeric keys and treats __proto__ as open", () => {
    const numeric = Graph.from({ 1: ["2"], 2: [] });

    expectTypeOf(numeric.vertices()).toEqualTypeOf<readonly ("1" | "2")[]>();
    expectTypeOf(numeric.neighbors("1")).toEqualTypeOf<readonly ["2"]>();
    expectTypeOf(numeric.canReach("1", "2")).toEqualTypeOf<true>();
    expectTypeOf(numeric.hasEdge("1", "2")).toEqualTypeOf<true>();

    expect([numeric.vertices(), numeric.neighbors("1"), numeric.canReach("1", "2")]).toStrictEqual([
      ["1", "2"],
      ["2"],
      true,
    ]);

    const computed = Graph.from({ ["__proto__"]: [], a: ["__proto__"] });

    expectTypeOf(computed.vertices()).toEqualTypeOf<readonly string[]>();
    expectTypeOf(computed.neighbors("a")).toEqualTypeOf<readonly ["__proto__"]>();
    expectTypeOf(topologicalSort(computed)).toEqualTypeOf<readonly string[] | undefined>();

    expect([computed.vertices(), computed.neighbors("a")]).toStrictEqual([
      ["__proto__", "a"],
      ["__proto__"],
    ]);

    expect(protoInput).toBeTypeOf("function");
  });
});

const algorithmSource = <const Input>(value: Input): Input => value;

const algorithmWide = (
  value: Record<string, readonly string[]>
): Record<string, readonly string[]> => value;

const algorithmLeft = algorithmSource({ a: ["b"], b: [] });
const algorithmRight = algorithmSource({ a: [], b: [] });
const algorithmCycle = algorithmSource({ a: ["b"], b: ["a"] });

const algorithmGraph = (leftFirst: boolean) =>
  Graph.from(leftFirst ? algorithmLeft : algorithmRight);

const algorithmThreeWaySource = (kind: number) => {
  if (kind === 0) {
    return algorithmLeft;
  }

  if (kind === 1) {
    return algorithmRight;
  }

  return algorithmCycle;
};

const algorithmThreeWay = (kind: number) => Graph.from(algorithmThreeWaySource(kind));

const splitLeft = algorithmSource({ a: ["x"], x: [] });
const splitRight = algorithmSource({ a: ["y"], y: [] });
const splitGraph = (leftFirst: boolean) => Graph.from(leftFirst ? splitLeft : splitRight);

const algorithmOpen = algorithmWide({ a: ["b"], b: [], hidden: ["a"] });
const algorithmClosed = algorithmSource({ a: ["b"], b: [] });

const algorithmMixedSource = (openFirst: boolean) => {
  if (openFirst) {
    return algorithmOpen;
  }

  return algorithmClosed;
};

const algorithmMixed = (openFirst: boolean) => Graph.from(algorithmMixedSource(openFirst));

describe("union graph algorithms", () => {
  it("evaluates each algorithm per alternative and takes the union", () => {
    const reachable = algorithmGraph(true);
    const unreachable = algorithmGraph(false);
    const cyclic = algorithmThreeWay(2);

    expectTypeOf(reachable.canReach("a", "b")).toEqualTypeOf<boolean>();
    expectTypeOf(reachable.hasEdge("a", "b")).toEqualTypeOf<boolean>();
    expectTypeOf(topologicalSort(reachable)).toEqualTypeOf<readonly ("a" | "b")[]>();
    expectTypeOf(findCycle(reachable)).toEqualTypeOf<undefined>();
    expectTypeOf(topologicalSort(algorithmThreeWay(0))).toEqualTypeOf<
      readonly ("a" | "b")[] | undefined
    >();
    expectTypeOf(findCycle(algorithmThreeWay(0))).toEqualTypeOf<
      readonly ["a" | "b", ...("a" | "b")[]] | undefined
    >();
    expectTypeOf(topologicalSort(cyclic)).toEqualTypeOf<readonly ("a" | "b")[] | undefined>();
    expectTypeOf(findCycle(cyclic)).toEqualTypeOf<
      readonly ["a" | "b", ...("a" | "b")[]] | undefined
    >();
    expectTypeOf(shortestPath(reachable, "a", "b")).toEqualTypeOf<
      | {
          readonly path: readonly ["a" | "b", ...("a" | "b")[]];
          readonly distance: number;
        }
      | undefined
    >();
    expectTypeOf(distancesFrom(reachable, "a")).toEqualTypeOf<ReadonlyMap<"a" | "b", number>>();
    expectTypeOf(stronglyConnectedComponents(reachable)).toEqualTypeOf<
      readonly (readonly ["a" | "b", ...("a" | "b")[]])[]
    >();

    expect([reachable.canReach("a", "b"), unreachable.canReach("a", "b")]).toStrictEqual([
      true,
      false,
    ]);
    expect([reachable.hasEdge("a", "b"), unreachable.hasEdge("a", "b")]).toStrictEqual([
      true,
      false,
    ]);
    expect([topologicalSort(reachable), topologicalSort(unreachable)]).toStrictEqual([
      ["a", "b"],
      ["a", "b"],
    ]);
    expect(topologicalSort(cyclic)).toBeUndefined();
    expect(findCycle(reachable)).toBeUndefined();
    expect(findCycle(cyclic)).toStrictEqual(["a", "b"]);
    expect(shortestPath(reachable, "a", "b")).toStrictEqual({ path: ["a", "b"], distance: 1 });
    expect(shortestPath(unreachable, "a", "b")).toBeUndefined();
    expect([...distancesFrom(reachable, "a")]).toStrictEqual([
      ["a", 0],
      ["b", 1],
    ]);
    expect([...distancesFrom(unreachable, "a")]).toStrictEqual([["a", 0]]);
    expect(stronglyConnectedComponents(reachable)).toStrictEqual([["a"], ["b"]]);
    expect(stronglyConnectedComponents(cyclic)).toStrictEqual([["a", "b"]]);
  });

  it("keeps alternative-only vertices in algorithm results", () => {
    const left = splitGraph(true);
    const right = splitGraph(false);

    expectTypeOf(topologicalSort(left)).toEqualTypeOf<
      readonly ("a" | "x")[] | readonly ("a" | "y")[]
    >();
    expectTypeOf(shortestPath(left, "a", "a")).toEqualTypeOf<
      | {
          readonly path: readonly ["a" | "x", ...("a" | "x")[]];
          readonly distance: number;
        }
      | {
          readonly path: readonly ["a" | "y", ...("a" | "y")[]];
          readonly distance: number;
        }
    >();
    expectTypeOf(stronglyConnectedComponents(left)).toEqualTypeOf<
      readonly (readonly ["a" | "x" | "y", ...("a" | "x" | "y")[]])[]
    >();

    expect(topologicalSort(left)).toStrictEqual(["a", "x"]);
    expect(topologicalSort(right)).toStrictEqual(["a", "y"]);
    expect(shortestPath(left, "a", "a")).toStrictEqual({ path: ["a"], distance: 0 });
    expect(shortestPath(right, "a", "a")).toStrictEqual({ path: ["a"], distance: 0 });
    expect(stronglyConnectedComponents(left)).toStrictEqual([["a"], ["x"]]);
    expect(stronglyConnectedComponents(right)).toStrictEqual([["a"], ["y"]]);
  });

  it("widens algorithm answers for an open alternative", () => {
    const openFirst = algorithmMixed(true);
    const closedFirst = algorithmMixed(false);

    expectTypeOf(openFirst.vertices()).toEqualTypeOf<readonly string[]>();
    expectTypeOf(topologicalSort(openFirst)).toEqualTypeOf<readonly string[] | undefined>();
    expectTypeOf(findCycle(openFirst)).toEqualTypeOf<readonly [string, ...string[]] | undefined>();
    expectTypeOf(shortestPath(openFirst, "a", "b")).toEqualTypeOf<
      | {
          readonly path: readonly [string, ...string[]];
          readonly distance: number;
        }
      | {
          readonly path: readonly ["a" | "b", ...("a" | "b")[]];
          readonly distance: number;
        }
      | undefined
    >();
    expectTypeOf(distancesFrom(openFirst, "a")).toEqualTypeOf<ReadonlyMap<string, number>>();
    expectTypeOf(stronglyConnectedComponents(openFirst)).toEqualTypeOf<
      readonly (readonly [string, ...string[]])[]
    >();

    expect(openFirst.vertices()).toStrictEqual(["a", "b", "hidden"]);
    expect(closedFirst.vertices()).toStrictEqual(["a", "b"]);
    expect(topologicalSort(closedFirst)).toStrictEqual(["a", "b"]);
    expect(findCycle(openFirst)).toBeUndefined();
    expect(shortestPath(closedFirst, "a", "b")).toStrictEqual({
      path: ["a", "b"],
      distance: 1,
    });
    expect(distancesFrom(closedFirst, "a").get("b")).toBe(1);
    expect(stronglyConnectedComponents(closedFirst)).toStrictEqual([["a"], ["b"]]);
  });

  it("widens algorithm answers for an empty graph but rejects unknown literals", () => {
    const empty = Graph.from({});
    const table = allDistances(empty);

    expectTypeOf(topologicalSort(empty)).toEqualTypeOf<readonly string[] | undefined>();
    expectTypeOf(findCycle(empty)).toEqualTypeOf<readonly [string, ...string[]] | undefined>();
    expectTypeOf(shortestPath(empty, textValue("a"), textValue("b"))).toEqualTypeOf<
      | {
          readonly path: readonly [string, ...string[]];
          readonly distance: number;
        }
      | undefined
    >();
    expectTypeOf(distancesFrom(empty, textValue("a"))).toEqualTypeOf<ReadonlyMap<string, number>>();
    expectTypeOf(stronglyConnectedComponents(empty)).toEqualTypeOf<
      readonly (readonly [string, ...string[]])[]
    >();
    expectTypeOf(table.vertices).toEqualTypeOf<readonly string[]>();
    expectTypeOf(table.distance(textValue("a"), textValue("b"))).toEqualTypeOf<
      number | undefined
    >();
    expectTypeOf(table.distancesFrom(textValue("a"))).toEqualTypeOf<ReadonlyMap<string, number>>();

    expect(topologicalSort(empty)).toStrictEqual([]);
    expect(findCycle(empty)).toBeUndefined();
    expect(shortestPath(empty, textValue("a"), textValue("b"))).toBeUndefined();
    expect([...distancesFrom(empty, textValue("a"))]).toStrictEqual([]);
    expect(stronglyConnectedComponents(empty)).toStrictEqual([]);
    expect(table.vertices).toStrictEqual([]);
    expect(table.distance(textValue("a"), textValue("b"))).toBeUndefined();
    expect([...table.distancesFrom(textValue("a"))]).toStrictEqual([]);
  });
});

export const rejectedEmptyGraph = (): void => {
  const empty = Graph.from({});

  // @ts-expect-error -- an empty graph has no known source literal
  shortestPath(empty, "a", textValue("b"));
  // @ts-expect-error -- an empty graph has no known vertex literal
  empty.neighbors("missing");
};

/** Results stay usable while the graph type is still a parameter. */
export const usableInGenericCode = <S extends AnyGraph>(
  graph: S
): { readonly graph: S; readonly components: number } => ({
  graph,
  components: stronglyConnectedComponents(graph).length,
});

describe("enum vertex spellings in graph algorithms", () => {
  it("keeps enum-only and plain graphs exact and widens mixed target spellings", () => {
    const plainGraph = Graph.from({ home: ["help"], help: [] });

    const enumGraph = Graph.from({
      [EnumAlgoRoute.Home]: [EnumAlgoRoute.Help],
      [EnumAlgoRoute.Help]: [],
    });

    const mixedGraph = Graph.from({ home: [EnumAlgoRoute.Help], help: [] });
    const plainTable = allDistances(plainGraph);
    const enumTable = allDistances(enumGraph);
    const mixedTable = allDistances(mixedGraph);
    const path = shortestPath(enumGraph, EnumAlgoRoute.Home, EnumAlgoRoute.Help);

    expectTypeOf(plainTable.distance("home", "help")).toEqualTypeOf<number>();
    expectTypeOf(plainTable.distance("help", "home")).toEqualTypeOf<undefined>();
    expectTypeOf(plainGraph.vertices()).toEqualTypeOf<readonly ("home" | "help")[]>();
    expectTypeOf(enumTable.vertices).toEqualTypeOf<
      readonly (EnumAlgoRoute.Home | EnumAlgoRoute.Help)[]
    >();
    expectTypeOf(
      enumTable.distance(EnumAlgoRoute.Home, EnumAlgoRoute.Help)
    ).toEqualTypeOf<number>();
    expectTypeOf(
      enumTable.distance(EnumAlgoRoute.Help, EnumAlgoRoute.Home)
    ).toEqualTypeOf<undefined>();
    expectTypeOf(topologicalSort(enumGraph)).toEqualTypeOf<
      readonly (EnumAlgoRoute.Home | EnumAlgoRoute.Help)[]
    >();
    expectTypeOf(findCycle(enumGraph)).toEqualTypeOf<undefined>();
    expectTypeOf(mixedTable.distance("home", "help")).toEqualTypeOf<number | undefined>();

    expect([
      plainGraph.vertices(),
      enumGraph.vertices(),
      plainTable.distance("home", "help"),
      plainTable.distance("help", "home"),
      enumTable.distance(EnumAlgoRoute.Home, EnumAlgoRoute.Help),
      enumTable.distance(EnumAlgoRoute.Help, EnumAlgoRoute.Home),
      enumTable.distancesFrom(EnumAlgoRoute.Home).get(EnumAlgoRoute.Help),
      mixedTable.distance("home", "help"),
      path,
      topologicalSort(enumGraph),
      findCycle(enumGraph),
    ]).toStrictEqual([
      ["home", "help"],
      ["home", "help"],
      1,
      undefined,
      1,
      undefined,
      1,
      1,
      { path: ["home", "help"], distance: 1 },
      ["home", "help"],
      undefined,
    ]);

    // @ts-expect-error -- the reachable distance is a number, not undefined
    const wrongDistance: undefined = plainTable.distance("home", "help");
    // @ts-expect-error -- an unreachable pair has no number distance
    const wrongReverse: number = plainTable.distance("help", "home");
    // @ts-expect-error -- a plain query is refused on an enum-only graph
    enumTable.distance("home", "help");
    // @ts-expect-error -- mixed target spellings widen the distance
    const mixedExact: number = mixedTable.distance("home", "help");

    expect([wrongDistance, wrongReverse, mixedExact]).toHaveLength(3);
  });
});
