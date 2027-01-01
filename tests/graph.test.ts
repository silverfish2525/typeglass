// oxlint-disable typescript/no-unsafe-enum-assignment -- Tests exercise enum and plain spellings.
import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { findCycle, topologicalSort } from "../src/algorithms/graph";
import { read } from "../src/internal/array";
import { ReachIndex } from "../src/internal/reach-index";
import type { IndexNode } from "../src/internal/reach-index";
import { Graph } from "../src/persistent/graph";

declare enum EnumGraphRoute {
  Home = "home",
  Help = "help",
}

// oxlint-disable-next-line vitest/require-hook -- Tests install the runtime values of ambient enums.
Object.assign(globalThis, {
  EnumGraphRoute: { Home: "home", Help: "help" },
});

interface VertexPair {
  readonly from: string;
  readonly to: string;
}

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

const naiveCanReach = (
  adjacency: Readonly<Record<string, readonly string[]>>,
  from: string,
  to: string
): boolean => {
  if (!Object.hasOwn(adjacency, from) || !Object.hasOwn(adjacency, to)) {
    return false;
  }

  if (from === to) {
    return true;
  }

  const seen = new Set<string>([from]);
  const pending = [from];

  for (const vertex of pending) {
    const targets = adjacency[vertex];

    if (targets === undefined) {
      continue;
    }

    for (const target of targets) {
      if (target === to) {
        return true;
      }

      if (!seen.has(target)) {
        seen.add(target);
        pending.push(target);
      }
    }
  }

  return false;
};

const naiveHasEdge = (
  adjacency: Readonly<Record<string, readonly string[]>>,
  from: string,
  to: string
): boolean => {
  if (!Object.hasOwn(adjacency, from)) {
    return false;
  }

  const targets = adjacency[from];

  return targets?.includes(to) ?? false;
};

const allPairs = (adjacency: Readonly<Record<string, readonly string[]>>): VertexPair[] => {
  const vertices = Object.keys(adjacency);
  const pairs: VertexPair[] = [];

  for (const from of vertices) {
    for (const to of vertices) {
      pairs.push({ from, to });
    }
  }

  return pairs;
};

const buildRandomDigraph = (seed: number, trial: number): Record<string, string[]> => {
  const random = createRandom(seed + trial * 101);
  const count = 1 + randomInt(random, 40);
  const dense = trial % 2 === 1;
  const adjacency: Record<string, string[]> = {};

  for (let index = 0; index < count; index += 1) {
    const targets: string[] = [];
    const targetCount = dense ? randomInt(random, count + 1) : randomInt(random, 4);

    for (let edge = 0; edge < targetCount; edge += 1) {
      targets.push(`v${randomInt(random, count)}`);
    }

    if (random() < 0.2) {
      targets.push(`v${index}`);
    }

    if (targets.length > 0 && random() < 0.2) {
      targets.push(read(targets, 0));
    }

    adjacency[`v${index}`] = targets;
  }

  return adjacency;
};

const buildStructuredDigraphs = (): Record<string, string[]>[] => {
  const random = createRandom(77);
  const dag: Record<string, string[]> = {};

  for (let index = 0; index < 14; index += 1) {
    const targets: string[] = [];

    for (let next = index + 1; next < 14; next += 1) {
      if (random() < 0.25) {
        targets.push(`v${next}`);
      }
    }

    dag[`v${index}`] = targets;
  }

  const cycle: Record<string, string[]> = {};
  const cycleCount = 17;

  for (let index = 0; index < cycleCount; index += 1) {
    cycle[`v${index}`] = [`v${(index + 1) % cycleCount}`];
  }

  const smallCycles: Record<string, string[]> = {};
  const groupCount = 8;
  const groupSize = 3;

  for (let group = 0; group < groupCount; group += 1) {
    for (let member = 0; member < groupSize; member += 1) {
      const index = group * groupSize + member;
      const targets = [`v${group * groupSize + ((member + 1) % groupSize)}`];

      if (member === groupSize - 1 && group + 1 < groupCount) {
        targets.push(`v${(group + 1) * groupSize}`);
      }

      smallCycles[`v${index}`] = targets;
    }
  }

  const disconnected: Record<string, string[]> = {};

  for (let index = 0; index < 16; index += 1) {
    disconnected[`v${index}`] = [`v${(index + 2) % 16}`];
  }

  disconnected["v10"] = [];
  disconnected["v11"] = [];

  const selfLoops: Record<string, string[]> = {};

  for (let index = 0; index < 8; index += 1) {
    selfLoops[`v${index}`] = [`v${index}`];
  }

  selfLoops["v0"] = ["v0", "v1", "v1", "v0"];
  selfLoops["v1"] = ["v1", "v2"];

  const duplicates: Record<string, string[]> = {};
  const duplicateCount = 12;

  for (let index = 0; index < duplicateCount; index += 1) {
    const target = `v${(index + 3) % duplicateCount}`;
    duplicates[`v${index}`] = [target, target, `v${(index + 1) % duplicateCount}`, target];
  }

  return [dag, cycle, smallCycles, disconnected, selfLoops, duplicates];
};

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

const buildExploreDigraphs = (): Record<string, string[]>[] => {
  const random = createRandom(999);
  const graphs: Record<string, string[]>[] = [];

  for (let trial = 0; trial < 300; trial += 1) {
    const count = 5 + randomInt(random, 20);
    const adjacency: Record<string, string[]> = {};

    for (let index = 0; index < count; index += 1) {
      const targets: string[] = [];
      const targetCount = Math.floor(random() * count * 0.4);

      for (let edge = 0; edge < targetCount; edge += 1) {
        targets.push(`v${randomInt(random, count)}`);
      }

      adjacency[`v${index}`] = targets;
    }

    graphs.push(adjacency);
  }

  return graphs;
};

const verifyThreePasses = (adjacency: Readonly<Record<string, readonly string[]>>): boolean => {
  const graph = Graph.from(adjacency);
  const pairs = allPairs(adjacency);
  const expected = pairs.map((pair) => naiveCanReach(adjacency, pair.from, pair.to));

  for (let pass = 0; pass < 3; pass += 1) {
    const actual = pairs.map((pair) => graph.canReach(pair.from, pair.to));

    expect(actual).toStrictEqual(expected);
  }

  return true;
};

describe("graph reachability", () => {
  it("matches a naive search on random sparse and dense digraphs", () => {
    for (let trial = 0; trial < 24; trial += 1) {
      expect(verifyThreePasses(buildRandomDigraph(2026, trial))).toBe(true);
    }
  });

  it("matches a naive search across many small random digraphs", () => {
    for (const adjacency of buildExploreDigraphs()) {
      expect(verifyThreePasses(adjacency)).toBe(true);
    }
  });

  it("matches a naive search on structured digraphs", () => {
    for (const adjacency of buildStructuredDigraphs()) {
      expect(verifyThreePasses(adjacency)).toBe(true);
    }
  });

  it("keeps answers identical before and after building the index", () => {
    const adjacency = pathAdjacency(40);
    const graph = Graph.from(adjacency);
    const last = "v39";

    expect(graph.canReach("v0", last)).toBe(true);

    for (let query = 0; query < 5; query += 1) {
      expect(graph.canReach("v0", last)).toBe(true);
    }

    for (const pair of allPairs(adjacency)) {
      expect(graph.canReach(pair.from, pair.to)).toBe(naiveCanReach(adjacency, pair.from, pair.to));
    }

    expect(graph.canReach("unknown", "v0")).toBe(false);
    expect(graph.canReach("v0", "unknown")).toBe(false);
  });

  it("rejects unknown vertices in the internal index", () => {
    const dangling: IndexNode = { next: [] };
    const leaf: IndexNode = { next: [] };
    const root: { next: IndexNode[] } = { next: [leaf] };
    const index = new ReachIndex([root, leaf]);

    expect(index.canReach(root, leaf)).toBe(true);
    expect(index.canReach(root, dangling)).toBe(false);
    expect(index.canReach(dangling, root)).toBe(false);
    expect(() => new ReachIndex([root])).toThrow(RangeError);
  });

  it("handles a 200,000-vertex path iteratively", () => {
    const count = 200_000;
    const graph = Graph.from(pathAdjacency(count));
    const last = `v${count - 1}`;

    expect(graph.canReach("v0", last)).toBe(true);
    expect(graph.canReach("v0", last)).toBe(true);
    expect(graph.canReach("v0", last)).toBe(true);
    expect(graph.canReach(last, "v0")).toBe(false);
  });

  it("handles a 200,000-vertex cycle iteratively", () => {
    const count = 200_000;
    const graph = Graph.from(cycleAdjacency(count));
    const last = `v${count - 1}`;

    expect(graph.canReach("v0", last)).toBe(true);
    expect(graph.canReach("v0", last)).toBe(true);
    expect(graph.canReach("v0", last)).toBe(true);
    expect(graph.canReach(last, "v0")).toBe(true);
  });
});

const collectEdgeMismatches = (
  graph: Graph<Record<string, string[]>>,
  adjacency: Readonly<Record<string, readonly string[]>>,
  pairs: readonly VertexPair[]
): string[] => {
  const mismatches: string[] = [];

  for (const { from, to } of pairs) {
    const actual = graph.hasEdge(from, to);
    const expected = naiveHasEdge(adjacency, from, to);

    if (actual !== expected) {
      mismatches.push(`${from}->${to}: ${String(actual)} !== ${String(expected)}`);
    }
  }

  return mismatches;
};

const namedPairs = (names: readonly string[]): readonly VertexPair[] => {
  const pairs: VertexPair[] = [];

  for (const from of names) {
    for (const to of names) {
      pairs.push({ from, to });
    }

    pairs.push({ from, to: "missing" }, { from, to: "ghost" });
  }

  return pairs;
};

describe("graph edges", () => {
  it("matches a naive model on random graphs before and after indexing", () => {
    const mismatches: string[] = [];

    for (let trial = 0; trial < 40; trial += 1) {
      const adjacency = buildRandomDigraph(404, trial);
      const graph = Graph.from(adjacency);
      const names = [...Object.keys(adjacency), "missing", "ghost"];
      const pairs = namedPairs(names);

      mismatches.push(...collectEdgeMismatches(graph, adjacency, pairs));

      for (let pass = 0; pass < 20; pass += 1) {
        for (const from of Object.keys(adjacency)) {
          graph.hasEdge(from, "missing");
        }
      }

      mismatches.push(...collectEdgeMismatches(graph, adjacency, pairs));
    }

    expect(mismatches).toStrictEqual([]);
  });

  it("matches a naive model on duplicates, self edges, missing targets and 16/17 edges", () => {
    const adjacency: Record<string, string[]> = {};

    for (let index = 0; index < 16; index += 1) {
      adjacency[`v${index}`] = [];
    }

    adjacency["short"] = ["v0", "v1", "v1", "short"];
    adjacency["exact16"] = ["exact16", ...Array.from({ length: 15 }, (_, index) => `v${index}`)];
    adjacency["exact17"] = ["exact17", ...Array.from({ length: 16 }, (_, index) => `v${index}`)];
    adjacency["buildA"] = Array.from({ length: 20 }, (_, index) => `v${index % 5}`);
    adjacency["buildB"] = Array.from({ length: 24 }, (_, index) => `v${index % 6}`);

    const graph = Graph.from(adjacency);
    const names = [...Object.keys(adjacency), "missing", "ghost"];
    const pairs = namedPairs(names);
    const mismatches = collectEdgeMismatches(graph, adjacency, pairs);

    for (let query = 0; query < 4; query += 1) {
      graph.hasEdge("exact17", "missing");
    }

    mismatches.push(...collectEdgeMismatches(graph, adjacency, pairs));

    for (let query = 0; query < 5; query += 1) {
      graph.hasEdge("buildA", "missing");
      graph.hasEdge("buildB", "missing");
    }

    mismatches.push(...collectEdgeMismatches(graph, adjacency, pairs));

    expect(mismatches).toStrictEqual([]);
  });

  it("matches a naive model on a 10,000-edge hub before and after indexing", () => {
    const adjacency: Record<string, string[]> = {};
    const targets: string[] = [];

    for (let index = 0; index < 10_000; index += 1) {
      targets.push(`t${index % 100}`);
    }

    targets[0] = "first";
    targets[1] = "first";
    targets[5000] = "hub";
    targets[9999] = "late";

    adjacency["hub"] = targets;

    for (let index = 0; index < 100; index += 1) {
      adjacency[`t${index}`] = [];
    }

    adjacency["first"] = ["first", "late", "first", "hub"];
    adjacency["late"] = ["hub", "late", "late"];
    adjacency["hub"].push("late", "first", "hub");

    const graph = Graph.from(adjacency);
    const names = [...Object.keys(adjacency), "missing", "ghost"];
    const pairs = namedPairs(names);
    const mismatches = collectEdgeMismatches(graph, adjacency, pairs);

    for (let query = 0; query < 10; query += 1) {
      graph.hasEdge("hub", "missing");
      graph.hasEdge("hub", "late");
      graph.hasEdge("hub", "first");
    }

    mismatches.push(...collectEdgeMismatches(graph, adjacency, pairs));

    expect(mismatches).toStrictEqual([]);
  });
});

const graphSource = <const Input>(value: Input): Input => value;
const graphStringKey = (value: string): string => value;

const graphWideSource = (
  value: Record<string, readonly string[]>
): Record<string, readonly string[]> => value;

// oxlint-disable typescript/no-empty-object-type, typescript/ban-types -- Keyless shape tests use the empty object type.
const keylessGraphInput: {} = { a: ["b"], b: [] };

const keylessGraphUnion = (
  flag: boolean
): { readonly a: readonly ["b"]; readonly b: readonly [] } | {} =>
  flag ? { a: ["b"], b: [] } : {};

const graphUnionLeft = graphSource({ a: ["b"], b: [] });
const graphUnionRight = graphSource({ a: [], b: [] });
const graphUnion = (leftFirst: boolean) => Graph.from(leftFirst ? graphUnionLeft : graphUnionRight);

const graphReversed = (rightFirst: boolean) =>
  Graph.from(rightFirst ? graphUnionRight : graphUnionLeft);

const graphSplitLeft = graphSource({ a: ["x"], x: [] });
const graphSplitRight = graphSource({ a: ["y"], y: [] });
const graphSplit = (leftFirst: boolean) => Graph.from(leftFirst ? graphSplitLeft : graphSplitRight);
const graphSplitValue = graphSplit(true);

const graphClosed = Graph.from({ a: ["b"], b: [] });
const graphClosedThird = Graph.from({ a: ["b"], b: [], c: [] });

const graphClosedUnion = (first: boolean, key: string): "a" | "b" | "c" | undefined => {
  const graph = first ? graphClosed : graphClosedThird;

  if (graph.hasVertex(key)) {
    expectTypeOf(key).toEqualTypeOf<"a" | "b" | "c">();

    return key;
  }

  return undefined;
};

const graphMixed = (openFirst: boolean) =>
  Graph.from(
    openFirst
      ? graphWideSource({ a: ["b"], b: [], hidden: ["a"] })
      : graphSource({ a: ["b"], b: [] })
  );

const graphMixedGuard = (openFirst: boolean, key: string): string => {
  const graph = openFirst ? Graph.from(graphWideSource({ x: [] })) : Graph.from({ x: [] });

  if (graph.hasVertex(key)) {
    expectTypeOf(key).toEqualTypeOf<string>();

    // @ts-expect-error -- one receiver is open, so the guard cannot narrow
    const narrowed: "x" = key;

    return narrowed;
  }

  return "";
};

const graphNarrowSplit = (key: string): "a" | "x" | "y" | undefined => {
  if (graphSplitValue.hasVertex(key)) {
    expectTypeOf(key).toEqualTypeOf<"a" | "x" | "y">();

    return key;
  }

  expectTypeOf(key).toEqualTypeOf<string>();

  return undefined;
};

const numericLeft = graphSource({ 1: ["2"], 2: [] });
const numericRight = graphSource({ 1: [], 2: [] });
const numericGraph = (leftFirst: boolean) => Graph.from(leftFirst ? numericLeft : numericRight);

describe("union graph sources and mixed guards", () => {
  it("lists every alternative's vertices and merges path answers in both orders", () => {
    const leftFirst = graphUnion(true);
    const rightFirst = graphUnion(false);
    const reversed = graphReversed(true);

    expectTypeOf(leftFirst.vertices()).toEqualTypeOf<readonly ("a" | "b")[]>();
    expectTypeOf(rightFirst.vertices()).toEqualTypeOf<readonly ("a" | "b")[]>();
    expectTypeOf(leftFirst.neighbors("a")).toEqualTypeOf<readonly [] | readonly ["b"]>();
    expectTypeOf(leftFirst.canReach("a", "b")).toEqualTypeOf<boolean>();
    expectTypeOf(leftFirst.hasEdge("a", "b")).toEqualTypeOf<boolean>();
    expectTypeOf(reversed.canReach("a", "b")).toEqualTypeOf<boolean>();

    expect(leftFirst.vertices()).toStrictEqual(["a", "b"]);
    expect([leftFirst.canReach("a", "b"), rightFirst.canReach("a", "b")]).toStrictEqual([
      true,
      false,
    ]);
    expect([leftFirst.hasEdge("a", "b"), rightFirst.hasEdge("a", "b")]).toStrictEqual([
      true,
      false,
    ]);
    expect([leftFirst.neighbors("a"), rightFirst.neighbors("a")]).toStrictEqual([["b"], []]);

    const split = graphSplit(true);
    const splitRight = graphSplit(false);

    expectTypeOf(split.vertices()).toEqualTypeOf<readonly ("a" | "x" | "y")[]>();
    expectTypeOf(split.neighbors("a")).toEqualTypeOf<readonly ["x"] | readonly ["y"]>();

    expect(split.vertices()).toStrictEqual(["a", "x"]);
    expect(splitRight.vertices()).toStrictEqual(["a", "y"]);
    expect([split.neighbors("a"), splitRight.neighbors("a")]).toStrictEqual([["x"], ["y"]]);

    // @ts-expect-error -- x is absent from one alternative
    split.neighbors("x");
    // @ts-expect-error -- y is absent from one alternative
    split.canReach("a", "y");
    // @ts-expect-error -- only the shared name is accepted
    split.hasEdge("a", "x");
  });

  it("narrows dynamic vertices for closed unions and keeps mixed unions wide", () => {
    expect([graphNarrowSplit("x"), graphNarrowSplit("z")]).toStrictEqual(["x", undefined]);
    expect([graphClosedUnion(true, "b"), graphClosedUnion(false, "c")]).toStrictEqual(["b", "c"]);
    expect([graphMixedGuard(true, "x"), graphMixedGuard(false, "x")]).toStrictEqual(["x", "x"]);
  });

  it("keeps vertices, paths and open answers honest when one alternative is open", () => {
    const openFirst = graphMixed(true);
    const closedFirst = graphMixed(false);
    const dynamic = graphStringKey("hidden");

    expectTypeOf(openFirst.vertices()).toEqualTypeOf<readonly string[]>();
    expectTypeOf(closedFirst.vertices()).toEqualTypeOf<readonly string[]>();
    expectTypeOf(openFirst.canReach("a", "b")).toEqualTypeOf<boolean>();
    expectTypeOf(closedFirst.canReach("a", "b")).toEqualTypeOf<boolean>();
    expectTypeOf(openFirst.neighbors("a")).toEqualTypeOf<readonly string[] | readonly ["b"]>();
    expectTypeOf(openFirst.neighbors(dynamic)).toEqualTypeOf<readonly string[]>();
    expectTypeOf(openFirst.hasVertex(dynamic)).toEqualTypeOf<boolean>();

    expect(openFirst.vertices()).toStrictEqual(["a", "b", "hidden"]);
    expect(closedFirst.vertices()).toStrictEqual(["a", "b"]);
    expect([openFirst.canReach("a", "b"), closedFirst.canReach("a", "b")]).toStrictEqual([
      true,
      true,
    ]);
    expect(openFirst.hasVertex("hidden")).toBe(true);
    expect(closedFirst.hasVertex("hidden")).toBe(false);
    expect(openFirst.neighbors(dynamic)).toStrictEqual(["a"]);

    // @ts-expect-error -- hidden is not common to both alternatives
    openFirst.neighbors("hidden");
  });

  it("normalizes numeric names on union graphs", () => {
    const reached = numericGraph(true);
    const missed = numericGraph(false);

    expectTypeOf(reached.vertices()).toEqualTypeOf<readonly ("1" | "2")[]>();
    expectTypeOf(reached.canReach("1", "2")).toEqualTypeOf<boolean>();
    expectTypeOf(reached.hasEdge("1", "2")).toEqualTypeOf<boolean>();

    expect(reached.vertices()).toStrictEqual(["1", "2"]);
    expect([reached.canReach("1", "2"), missed.canReach("1", "2")]).toStrictEqual([true, false]);
    expect([reached.hasEdge("1", "2"), missed.hasEdge("1", "2")]).toStrictEqual([true, false]);
  });

  it("keeps empty and keyless graphs open while rejecting unknown literals", () => {
    const keylessGraph = Graph.from(keylessGraphInput);
    const emptyGraph = Graph.from({});
    const unionGraph = Graph.from(keylessGraphUnion(true));
    const name = graphStringKey;

    expectTypeOf(keylessGraph.vertices()).toEqualTypeOf<readonly string[]>();
    expectTypeOf(keylessGraph.hasVertex(name("a"))).toEqualTypeOf<boolean>();
    expectTypeOf(keylessGraph.neighbors(name("a"))).toEqualTypeOf<readonly string[]>();
    expectTypeOf(keylessGraph.canReach(name("a"), name("b"))).toEqualTypeOf<boolean>();
    expectTypeOf(emptyGraph.vertices()).toEqualTypeOf<readonly string[]>();
    expectTypeOf(emptyGraph.hasVertex(name("missing"))).toEqualTypeOf<boolean>();
    expectTypeOf(emptyGraph.canReach(name("a"), name("b"))).toEqualTypeOf<boolean>();
    expectTypeOf(unionGraph.vertices()).toEqualTypeOf<readonly string[]>();
    expectTypeOf(unionGraph.neighbors(name("a"))).toEqualTypeOf<readonly string[]>();
    expectTypeOf(unionGraph.canReach(name("a"), name("b"))).toEqualTypeOf<boolean>();

    expect(keylessGraph.vertices()).toStrictEqual(["a", "b"]);
    expect(keylessGraph.neighbors(name("a"))).toStrictEqual(["b"]);
    expect(keylessGraph.canReach(name("a"), name("b"))).toBe(true);
    expect(emptyGraph.vertices()).toStrictEqual([]);
    expect(emptyGraph.hasVertex(name("missing"))).toBe(false);
    expect(unionGraph.vertices()).toStrictEqual(["a", "b"]);
    expect(unionGraph.canReach(name("a"), name("b"))).toBe(true);
  });
});

describe("string enum vertex spellings", () => {
  it("keeps enum-only graphs exact and widens mixed spellings", () => {
    const enumGraph = Graph.from({
      [EnumGraphRoute.Home]: [EnumGraphRoute.Help],
      [EnumGraphRoute.Help]: [],
    });

    const plain = Graph.from({ home: ["help"], help: [] });

    const mixed = Graph.from({
      home: [EnumGraphRoute.Help],
      help: [],
    });

    expectTypeOf(enumGraph.vertices()).toEqualTypeOf<
      readonly (EnumGraphRoute.Home | EnumGraphRoute.Help)[]
    >();
    expectTypeOf(enumGraph.neighbors(EnumGraphRoute.Home)).toEqualTypeOf<
      readonly [EnumGraphRoute.Help]
    >();
    expectTypeOf(
      enumGraph.canReach(EnumGraphRoute.Home, EnumGraphRoute.Help)
    ).toEqualTypeOf<true>();
    expectTypeOf(
      enumGraph.canReach(EnumGraphRoute.Help, EnumGraphRoute.Home)
    ).toEqualTypeOf<false>();
    expectTypeOf(enumGraph.hasEdge(EnumGraphRoute.Home, EnumGraphRoute.Help)).toEqualTypeOf<true>();
    expectTypeOf(
      enumGraph.hasEdge(EnumGraphRoute.Help, EnumGraphRoute.Home)
    ).toEqualTypeOf<false>();
    expectTypeOf(topologicalSort(enumGraph)).toEqualTypeOf<
      readonly (EnumGraphRoute.Home | EnumGraphRoute.Help)[]
    >();
    expectTypeOf(findCycle(enumGraph)).toEqualTypeOf<undefined>();

    expectTypeOf(plain.neighbors("home")).toEqualTypeOf<readonly ["help"]>();
    expectTypeOf(plain.hasEdge("home", "help")).toEqualTypeOf<true>();
    expectTypeOf(plain.hasEdge(EnumGraphRoute.Home, EnumGraphRoute.Help)).toEqualTypeOf<boolean>();

    expectTypeOf(mixed.canReach("home", "help")).toEqualTypeOf<boolean>();
    expectTypeOf(mixed.hasEdge("home", "help")).toEqualTypeOf<boolean>();
    expectTypeOf(topologicalSort(mixed)).toEqualTypeOf<readonly ("home" | "help")[] | undefined>();
    expectTypeOf(findCycle(mixed)).toEqualTypeOf<
      readonly ["home" | "help", ...("home" | "help")[]] | undefined
    >();

    expect([
      enumGraph.vertices(),
      enumGraph.neighbors(EnumGraphRoute.Home),
      enumGraph.canReach(EnumGraphRoute.Home, EnumGraphRoute.Help),
      enumGraph.canReach(EnumGraphRoute.Help, EnumGraphRoute.Home),
      plain.hasEdge(EnumGraphRoute.Home, EnumGraphRoute.Help),
      mixed.canReach("home", "help"),
      mixed.hasEdge("home", "help"),
      topologicalSort(enumGraph),
      findCycle(enumGraph),
    ]).toStrictEqual([
      ["home", "help"],
      ["help"],
      true,
      false,
      true,
      true,
      true,
      ["home", "help"],
      undefined,
    ]);

    const checkVertex = (graph: typeof enumGraph, name: string): string => {
      // oxlint-disable-next-line vitest/no-conditional-in-test -- Checks both guard branches.
      if (graph.hasVertex(name)) {
        const stored: EnumGraphRoute = name;

        return stored;
      }

      expectTypeOf(name).toEqualTypeOf<string>();

      return name;
    };

    expect([checkVertex(enumGraph, "home"), checkVertex(enumGraph, "missing")]).toStrictEqual([
      "home",
      "missing",
    ]);

    // @ts-expect-error -- enum-only reachability is true, not false
    const wrongReach: false = enumGraph.canReach(EnumGraphRoute.Home, EnumGraphRoute.Help);
    // @ts-expect-error -- a plain spelling is refused on an enum-only graph
    enumGraph.hasEdge("home", "help");
    // @ts-expect-error -- a mixed spelling graph gives a wide boolean, not false
    const wrongMixed: false = mixed.canReach("home", "help");
    // @ts-expect-error -- an enum target in a plain graph gives a wide boolean, not false
    const wrongEdge: false = plain.hasEdge(EnumGraphRoute.Home, EnumGraphRoute.Help);
    // @ts-expect-error -- a plain graph keeps its plain neighbor, not an enum member
    const wrongNeighbor: readonly [EnumGraphRoute.Help] = plain.neighbors("home");

    expect([wrongReach, wrongMixed, wrongEdge, wrongNeighbor]).toHaveLength(4);
  });
});

export const rejectedEmptyTargets = (): void => {
  const keylessGraph = Graph.from(keylessGraphInput);
  const emptyGraph = Graph.from({});
  const unionGraph = Graph.from(keylessGraphUnion(true));
  const name = graphStringKey;

  // @ts-expect-error -- a literal neighbor is still a typo on a keyless graph
  keylessGraph.neighbors("missing");
  // @ts-expect-error -- a literal source is still a typo on a keyless graph
  keylessGraph.canReach("a", name("b"));
  // @ts-expect-error -- an empty graph has no known vertex literal
  emptyGraph.neighbors("missing");
  // @ts-expect-error -- a union with a keyless member still rejects unknown literals
  unionGraph.canReach("a", name("b"));
};

export const rejectedVariableTargets = (): void => {
  const misspelled: { a: "typo"[]; b: "a"[] } = { a: [], b: ["a"] };

  // @ts-expect-error -- a target must be a vertex, also when the object comes from a variable
  Graph.from(misspelled);
};
