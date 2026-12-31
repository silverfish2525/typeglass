import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { maximumFlow, minimumSpanningForest, shortestDistances } from "../src/algorithms/network";
import type { Edge } from "../src/algorithms/network";
import { read } from "../src/internal/array";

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

const edge = <V>(from: V, to: V, weight: number): Edge<V> => ({ from, to, weight });

const findRoot = (parent: ReadonlyMap<number, number>, vertex: number): number => {
  let current = vertex;

  for (;;) {
    const next = parent.get(current);

    if (next === undefined || next === current) {
      return current;
    }

    current = next;
  }
};

const labelsOf = (parent: ReadonlyMap<number, number>, vertices: readonly number[]): number[] => {
  const labels = new Map<number, number>();

  return vertices.map((vertex) => {
    const root = findRoot(parent, vertex);
    const found = labels.get(root);

    if (found !== undefined) {
      return found;
    }

    const label = labels.size;

    labels.set(root, label);

    return label;
  });
};

const partitionOf = (vertices: readonly number[], edges: readonly Edge<number>[]): number[] => {
  const parent = new Map<number, number>();

  for (const vertex of vertices) {
    parent.set(vertex, vertex);
  }

  for (const item of edges) {
    const left = findRoot(parent, item.from);
    const right = findRoot(parent, item.to);

    if (left !== right) {
      parent.set(left, right);
    }
  }

  return labelsOf(parent, vertices);
};

const bruteForest = (vertices: readonly number[], edges: readonly Edge<number>[]): number => {
  const base = partitionOf(vertices, edges);
  let best = Number.POSITIVE_INFINITY;

  for (let mask = 0; mask < 2 ** edges.length; mask += 1) {
    const parent = new Map<number, number>();

    for (const vertex of vertices) {
      parent.set(vertex, vertex);
    }

    let total = 0;
    let acyclic = true;

    for (let index = 0; index < edges.length; index += 1) {
      if (Math.floor(mask / 2 ** index) % 2 === 0) {
        continue;
      }

      const item = read(edges, index);
      const left = findRoot(parent, item.from);
      const right = findRoot(parent, item.to);

      if (left === right) {
        acyclic = false;
        break;
      }

      parent.set(left, right);
      total += item.weight;
    }

    if (acyclic) {
      const labels = labelsOf(parent, vertices);

      if (labels.every((label, index) => label === read(base, index))) {
        best = Math.min(best, total);
      }
    }
  }

  return best;
};

const sameDistances = (
  actual: ReadonlyMap<number, number> | undefined,
  expected: ReadonlyMap<number, number> | undefined
): boolean => {
  if (actual === undefined || expected === undefined) {
    return actual === expected;
  }

  if (actual.size !== expected.size) {
    return false;
  }

  for (const [vertex, distance] of expected) {
    if (actual.get(vertex) !== distance) {
      return false;
    }
  }

  return true;
};

const floydWarshall = (
  vertices: readonly number[],
  edges: readonly Edge<number>[],
  source: number
): ReadonlyMap<number, number> | undefined => {
  const size = vertices.length;

  const table = Array.from({ length: size }, (_row, row) =>
    Array.from({ length: size }, (_column, column) =>
      row === column ? 0 : Number.POSITIVE_INFINITY
    )
  );

  for (const item of edges) {
    const row = read(table, item.from);

    if (item.weight < read(row, item.to)) {
      row[item.to] = item.weight;
    }
  }

  for (let middle = 0; middle < size; middle += 1) {
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        const rowValues = read(table, row);

        const through = read(rowValues, middle) + read(read(table, middle), column);

        if (through < read(rowValues, column)) {
          rowValues[column] = through;
        }
      }
    }
  }

  const distances = new Map<number, number>();
  const sourceRow = read(table, source);

  for (let vertex = 0; vertex < size; vertex += 1) {
    const distance = read(sourceRow, vertex);

    if (distance < Number.POSITIVE_INFINITY) {
      if (read(read(table, vertex), vertex) < 0) {
        return undefined;
      }

      distances.set(vertex, distance);
    }
  }

  return distances;
};

const bruteFlow = (
  vertices: readonly number[],
  edges: readonly Edge<number>[],
  source: number,
  sink: number
): number => {
  const others = vertices.filter((vertex) => vertex !== source && vertex !== sink);
  let best = Number.POSITIVE_INFINITY;

  for (let mask = 0; mask < 2 ** others.length; mask += 1) {
    const side = new Set<number>([source]);

    for (let index = 0; index < others.length; index += 1) {
      if (Math.floor(mask / 2 ** index) % 2 === 1) {
        side.add(read(others, index));
      }
    }

    let capacity = 0;

    for (const item of edges) {
      if (side.has(item.from) && !side.has(item.to)) {
        capacity += item.weight;
      }
    }

    best = Math.min(best, capacity);
  }

  return best;
};

const range = (count: number): number[] => Array.from({ length: count }, (_, index) => index);

const randomEdges = (
  random: () => number,
  vertices: readonly number[],
  maxEdges: number,
  minWeight: number,
  maxWeight: number
): Edge<number>[] => {
  const edges: Edge<number>[] = [];
  const count = randomInt(random, maxEdges + 1);

  for (let index = 0; index < count; index += 1) {
    edges.push(
      edge(
        read(vertices, randomInt(random, vertices.length)),
        read(vertices, randomInt(random, vertices.length)),
        minWeight + randomInt(random, maxWeight - minWeight + 1)
      )
    );
  }

  return edges;
};

const runMstModel = (): string[] => {
  const random = createRandom(20_261_232);
  const failures: string[] = [];

  for (let trial = 0; trial < 80; trial += 1) {
    const vertices = range(1 + randomInt(random, 5));
    const edges = randomEdges(random, vertices, 7, -4, 4);
    const forest = minimumSpanningForest(edges);
    const actual = forest.reduce((sum, item) => sum + item.weight, 0);
    const expected = bruteForest(vertices, edges);

    if (actual !== expected || !Object.isFrozen(forest)) {
      failures.push(`mst ${JSON.stringify(edges)}: ${actual} != ${expected}`);
    }
  }

  return failures;
};

const runShortestModel = (): string[] => {
  const random = createRandom(20_261_233);
  const failures: string[] = [];

  for (let trial = 0; trial < 120; trial += 1) {
    const vertices = range(1 + randomInt(random, 5));
    const edges = randomEdges(random, vertices, 8, -4, 4);
    const source = read(vertices, randomInt(random, vertices.length));
    const actual = shortestDistances(edges, source);
    const expected = floydWarshall(vertices, edges, source);

    if (!sameDistances(actual, expected)) {
      failures.push(
        `shortest ${JSON.stringify({ edges, source })}: ${JSON.stringify(
          actual === undefined ? undefined : [...actual]
        )}`
      );
    }
  }

  return failures;
};

const runFlowModel = (): string[] => {
  const random = createRandom(20_261_234);
  const failures: string[] = [];

  for (let trial = 0; trial < 100; trial += 1) {
    const count = 2 + randomInt(random, 4);
    const vertices = range(count);
    const edges = randomEdges(random, vertices, 8, 0, 5);
    const source = 0;
    const sink = count - 1;
    const actual = maximumFlow(edges, source, sink);
    const expected = bruteFlow(vertices, edges, source, sink);

    if (actual !== expected) {
      failures.push(`flow ${JSON.stringify(edges)}: ${actual} != ${expected}`);
    }
  }

  return failures;
};

const noEdges: readonly Edge<string>[] = [];

describe("network", () => {
  it("finds minimum spanning forests with stable ties", () => {
    expect(minimumSpanningForest([])).toStrictEqual([]);
    expect(Object.isFrozen(minimumSpanningForest([]))).toBe(true);

    const first = edge("a", "b", 1);
    const second = edge("a", "b", 1);
    const tied = minimumSpanningForest([first, second]);

    expect(tied).toHaveLength(1);
    expect(tied[0]).toBe(first);
    expect(Object.isFrozen(tied)).toBe(true);

    const self = edge("a", "a", -100);

    const disconnected = minimumSpanningForest([
      self,
      edge("a", "b", 2),
      edge("c", "d", -1),
      edge("d", "e", 0),
    ]);

    expect(disconnected.map((item) => [item.from, item.to])).toStrictEqual([
      ["c", "d"],
      ["d", "e"],
      ["a", "b"],
    ]);

    const left = { name: "left" };
    const right = { name: "right" };
    const objectEdge = edge(left, right, 3);

    expect(minimumSpanningForest([objectEdge])[0]).toBe(objectEdge);
    expect(() => minimumSpanningForest([edge(0, 1, Number.NaN)])).toThrow(RangeError);
  });

  it("finds shortest distances with negative weights and cycles", () => {
    expect(shortestDistances(noEdges, "a")).toStrictEqual(new Map([["a", 0]]));
    expect(shortestDistances([edge("a", "b", 1)], "z")).toStrictEqual(new Map([["z", 0]]));
    expect(
      shortestDistances([edge("a", "b", 5), edge("a", "b", 2), edge("a", "a", 1)], "a")
    ).toStrictEqual(
      new Map([
        ["a", 0],
        ["b", 2],
      ])
    );

    const negative = shortestDistances(
      [edge("a", "b", 4), edge("b", "c", -2), edge("a", "c", 5)],
      "a"
    );

    expect(negative).toStrictEqual(
      new Map([
        ["a", 0],
        ["b", 4],
        ["c", 2],
      ])
    );

    const unreachableCycle = shortestDistances(
      [edge("a", "b", 1), edge("c", "d", -1), edge("d", "c", -1)],
      "a"
    );

    expect(unreachableCycle).toStrictEqual(
      new Map([
        ["a", 0],
        ["b", 1],
      ])
    );
    expect(shortestDistances([edge("a", "a", -1)], "a")).toBeUndefined();
    expect(
      shortestDistances([edge("a", "b", 0), edge("b", "c", -1), edge("c", "b", -1)], "a")
    ).toBeUndefined();
    expect(() => shortestDistances([edge(0, 1, Number.NaN)], 0)).toThrow(RangeError);
    expect(() => shortestDistances([edge(0, 1, Number.NEGATIVE_INFINITY)], 0)).toThrow(RangeError);
    expect(
      shortestDistances([edge("a", "b", Number.POSITIVE_INFINITY), edge("b", "c", 1)], "a")
    ).toStrictEqual(new Map([["a", 0]]));
  });

  it("computes maximum flow with parallel, self and infinite edges", () => {
    expect(maximumFlow(noEdges, "s", "t")).toBe(0);
    expect(maximumFlow([edge(0, 1, 5)], 2, 3)).toBe(0);
    expect(maximumFlow([edge(0, 1, 5)], 0, 3)).toBe(0);
    expect(
      maximumFlow(
        [edge(0, 0, 100), edge(0, 1, 3), edge(0, 1, 2), edge(1, 1, 100), edge(1, 2, 10)],
        0,
        2
      )
    ).toBe(5);
    expect(
      maximumFlow([edge(0, 1, 3), edge(0, 2, 2), edge(1, 2, 1), edge(1, 3, 2), edge(2, 3, 3)], 0, 3)
    ).toBe(5);
    expect(maximumFlow([edge(0, 1, Number.POSITIVE_INFINITY)], 0, 1)).toBe(
      Number.POSITIVE_INFINITY
    );
    expect(
      maximumFlow(
        [edge(0, 1, Number.POSITIVE_INFINITY), edge(1, 2, Number.POSITIVE_INFINITY)],
        0,
        2
      )
    ).toBe(Number.POSITIVE_INFINITY);
    expect(maximumFlow([edge(0, 1, Number.POSITIVE_INFINITY), edge(1, 2, 3)], 0, 2)).toBe(3);
    // @ts-expect-error -- The same vertex twice.
    expect(() => maximumFlow(noEdges, "s", "s")).toThrow(RangeError);
    expect(() => maximumFlow([edge(0, 1, -1)], 0, 1)).toThrow(RangeError);
    expect(() => maximumFlow([edge(0, 1, Number.NaN)], 0, 1)).toThrow(RangeError);
  });

  it("matches brute force over random small graphs", () => {
    expect([...runMstModel(), ...runShortestModel(), ...runFlowModel()]).toStrictEqual([]);
  });
});

describe("vertices that compare like Map keys", () => {
  it("treats NaN as one vertex", () => {
    expect(() => maximumFlow<Edge<number>, number, number>([], Number.NaN, Number.NaN)).toThrow(
      RangeError
    );
  });
});

describe("network types", () => {
  const roads = [
    { from: "a", to: "b", weight: 1 },
    { from: "b", to: "c", weight: 2 },
  ] as const;

  it("rejects a vertex that no edge has", () => {
    // @ts-expect-error -- A misspelled source.
    expect(shortestDistances(roads, "x").size).toBe(1);
    // @ts-expect-error -- A misspelled sink.
    expect(maximumFlow(roads, "a", "x")).toBe(0);
  });

  it("rejects a flow that cannot work", () => {
    // @ts-expect-error -- The same vertex twice.
    expect(() => maximumFlow(roads, "a", "a")).toThrow(RangeError);
    // @ts-expect-error -- A negative capacity.
    expect(() => maximumFlow([{ from: "a", to: "b", weight: -5 }], "a", "b")).toThrow(RangeError);
  });

  it("knows that distances exist when no weight is negative", () => {
    const certain = shortestDistances(roads, "a");
    const uncertain = shortestDistances([{ from: "a", to: "b", weight: -1 }], "a");
    const dynamic: readonly Edge<string>[] = roads;

    expectTypeOf(certain).toEqualTypeOf<ReadonlyMap<"a" | "b" | "c", number>>();
    expectTypeOf(uncertain).toEqualTypeOf<ReadonlyMap<"a" | "b", number> | undefined>();
    expectTypeOf(shortestDistances(dynamic, "any")).toEqualTypeOf<
      ReadonlyMap<string, number> | undefined
    >();

    expect(certain.get("c")).toBe(3);
    expect(uncertain?.get("b")).toBe(-1);
  });

  it("keeps the other fields of an edge", () => {
    const [road] = minimumSpanningForest([{ from: "a", name: "A1", to: "b", weight: 2 }]);

    expectTypeOf(road?.name).toEqualTypeOf<"A1" | undefined>();

    expect(road?.name).toBe("A1");
  });
});
