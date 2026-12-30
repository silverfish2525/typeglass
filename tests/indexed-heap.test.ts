import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { compareNumbers, compareStrings, reverseOrder } from "../src/comparator";
import type { Comparator } from "../src/comparator";
import { read } from "../src/internal/array";
import { IndexedHeap } from "../src/mutable/indexed-heap";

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

const compareOptional: Comparator<number | undefined> = (left, right) => {
  if (left === right) {
    return 0;
  }

  if (left === undefined) {
    return 1;
  }

  if (right === undefined) {
    return -1;
  }

  return compareNumbers(left, right);
};

const entryStrings = (heap: IndexedHeap<string, number>): string[] =>
  [...heap].map(([key, priority]) => `${key}:${priority}`).toSorted();

const drainPriorities = <K>(heap: IndexedHeap<K, number>): number[] => {
  const priorities: number[] = [];
  let popped = heap.pop();

  while (popped !== undefined) {
    priorities.push(popped[1]);
    popped = heap.pop();
  }

  return priorities;
};

const modelMinimum = (model: ReadonlyMap<number | undefined, number>): number | undefined => {
  let best: number | undefined = undefined;

  for (const priority of model.values()) {
    if (best === undefined || priority < best) {
      best = priority;
    }
  }

  return best;
};

const checkImprove = (
  heap: IndexedHeap<number | undefined, number>,
  model: Map<number | undefined, number>,
  key: number | undefined,
  priority: number,
  step: number,
  failures: string[]
): void => {
  const old = model.get(key);

  if (old === undefined) {
    model.set(key, priority);

    if (!heap.improve(key, priority)) {
      failures.push(`improve mismatch at step ${step}`);
    }

    return;
  }

  const expected = priority < old;

  if (expected) {
    model.set(key, priority);
  }

  if (heap.improve(key, priority) !== expected) {
    failures.push(`improve mismatch at step ${step}`);
  }
};

const checkPop = (
  heap: IndexedHeap<number | undefined, number>,
  model: Map<number | undefined, number>,
  step: number,
  failures: string[]
): void => {
  const minimum = modelMinimum(model);
  const popped = heap.pop();

  if (minimum === undefined) {
    if (popped !== undefined) {
      failures.push(`pop mismatch at step ${step}`);
    }

    return;
  }

  if (popped === undefined || !Object.is(popped[1], minimum) || model.get(popped[0]) !== minimum) {
    failures.push(`pop mismatch at step ${step}`);

    return;
  }

  model.delete(popped[0]);
};

const checkPeek = (
  heap: IndexedHeap<number | undefined, number>,
  model: Map<number | undefined, number>,
  step: number,
  failures: string[]
): void => {
  const minimum = modelMinimum(model);
  const peeked = heap.peek();

  if (minimum === undefined) {
    if (peeked !== undefined) {
      failures.push(`peek mismatch at step ${step}`);
    }

    return;
  }

  if (peeked === undefined || !Object.is(peeked[1], minimum) || model.get(peeked[0]) !== minimum) {
    failures.push(`peek mismatch at step ${step}`);
  }
};

const checkIteration = (
  heap: IndexedHeap<number | undefined, number>,
  model: Map<number | undefined, number>,
  step: number,
  failures: string[]
): void => {
  const seen = new Set<number | undefined>();

  for (const [entryKey, entryPriority] of heap) {
    if (seen.has(entryKey) || model.get(entryKey) !== entryPriority) {
      failures.push(`iteration mismatch at step ${step}`);
    }

    seen.add(entryKey);
  }

  if (seen.size !== model.size) {
    failures.push(`iteration size mismatch at step ${step}`);
  }
};

const drainModel = (
  heap: IndexedHeap<number | undefined, number>,
  model: Map<number | undefined, number>,
  failures: string[]
): void => {
  let popped = heap.pop();

  while (popped !== undefined) {
    const minimum = modelMinimum(model);

    if (
      minimum === undefined ||
      !Object.is(popped[1], minimum) ||
      model.get(popped[0]) !== minimum
    ) {
      failures.push("final drain mismatch");
    } else {
      model.delete(popped[0]);
    }

    popped = heap.pop();
  }

  if (heap.pop() !== undefined || heap.peek() !== undefined || model.size > 0) {
    failures.push("final empty mismatch");
  }
};

const runModelCheck = (): string[] => {
  const random = createRandom(20_260_401);

  const keys: readonly (number | undefined)[] = [undefined, Number.NaN, -0, 0, 1, 2, 3, 4, 5, 6, 7];

  const model = new Map<number | undefined, number>();
  const heap = new IndexedHeap<number | undefined, number>(compareNumbers);
  const failures: string[] = [];

  for (let step = 0; step < 20_000; step += 1) {
    const key = read(keys, randomInt(random, keys.length));
    const priority = randomInt(random, 41) - 20;
    const action = randomInt(random, 6);

    if (action === 0) {
      heap.set(key, priority);
      model.set(key, priority);
    } else if (action === 1) {
      checkImprove(heap, model, key, priority, step, failures);
    } else if (action === 2) {
      if (heap.delete(key) !== model.delete(key)) {
        failures.push(`delete mismatch at step ${step}`);
      }
    } else if (action === 3) {
      checkPop(heap, model, step, failures);
    } else if (action === 4) {
      checkPeek(heap, model, step, failures);
    } else {
      if (!Object.is(heap.get(key), model.get(key))) {
        failures.push(`get mismatch at step ${step}`);
      }

      if (heap.has(key) !== model.has(key)) {
        failures.push(`has mismatch at step ${step}`);
      }
    }

    if (heap.size !== model.size) {
      failures.push(`size mismatch at step ${step}`);
    }

    if (step % 100 === 0) {
      checkIteration(heap, model, step, failures);
    }
  }

  drainModel(heap, model, failures);

  return failures;
};

const checkThrows = (
  entries: readonly (readonly [string, number])[],
  operation: (heap: IndexedHeap<string, number>) => void,
  label: string
): string[] => {
  const failures: string[] = [];

  for (let limit = 1; limit <= 12; limit += 1) {
    let calls = 0;
    let failAt = Number.POSITIVE_INFINITY;

    const compare: Comparator<number> = (left, right) => {
      calls += 1;

      if (calls === failAt) {
        throw new Error("comparator failed");
      }

      return compareNumbers(left, right);
    };

    const heap = new IndexedHeap<string, number>(compare);

    for (const [key, priority] of entries) {
      heap.set(key, priority);
    }

    const before = entryStrings(heap);

    calls = 0;
    failAt = limit;
    let threw = false;

    try {
      operation(heap);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== "comparator failed") {
        throw error;
      }

      threw = true;
    }

    if (!threw) {
      break;
    }

    failAt = Number.POSITIVE_INFINITY;

    if (entryStrings(heap).join("|") !== before.join("|")) {
      failures.push(`${label} changed entries at limit ${limit}`);
    }
  }

  return failures;
};

const createFailFirst = (): Comparator<number> => {
  let calls = 0;

  return (left, right) => {
    calls += 1;

    if (calls === 1) {
      throw new Error("comparator failed");
    }

    return compareNumbers(left, right);
  };
};

interface ArmedComparator {
  readonly compare: Comparator<number>;
  readonly arm: () => void;
  readonly disarm: () => void;
}

const createArmedComparator = (): ArmedComparator => {
  let armed = false;

  return {
    compare: (left, right) => {
      if (armed) {
        armed = false;
        throw new Error("comparator failed");
      }

      return compareNumbers(left, right);
    },
    arm: () => {
      armed = true;
    },
    disarm: () => {
      armed = false;
    },
  };
};

const runThrowChecks = (): string[] => {
  const entries: readonly (readonly [string, number])[] = [
    ["a", 1],
    ["b", 3],
    ["c", 2],
    ["d", 7],
    ["e", 8],
    ["f", 9],
    ["g", 4],
  ];

  const failures = [
    ...checkThrows(
      entries,
      (heap) => {
        heap.set("z", 0);
      },
      "insert set"
    ),
    ...checkThrows(
      entries,
      (heap) => {
        heap.set("g", 0);
      },
      "decrease set"
    ),
    ...checkThrows(
      entries,
      (heap) => {
        heap.set("a", 100);
      },
      "increase set"
    ),
    ...checkThrows(
      entries,
      (heap) => {
        heap.set("a", 1);
      },
      "equal set"
    ),
    ...checkThrows(
      entries,
      (heap) => {
        heap.improve("z", 0);
      },
      "insert improve"
    ),
    ...checkThrows(
      entries,
      (heap) => {
        heap.improve("g", 0);
      },
      "lower improve"
    ),
    ...checkThrows(
      entries,
      (heap) => {
        heap.improve("a", 100);
      },
      "rejected improve"
    ),
    ...checkThrows(
      entries,
      (heap) => {
        heap.delete("d");
      },
      "down delete"
    ),
    ...checkThrows(
      entries,
      (heap) => {
        heap.delete("a");
      },
      "root delete"
    ),
    ...checkThrows(
      entries,
      (heap) => {
        heap.delete("e");
      },
      "last delete"
    ),
    ...checkThrows(
      entries,
      (heap) => {
        heap.pop();
      },
      "pop"
    ),
  ];

  const upEntries: readonly (readonly [string, number])[] = [
    ["r", 1],
    ["b", 10],
    ["c", 2],
    ["d", 11],
    ["e", 12],
    ["f", 3],
    ["g", 4],
  ];

  failures.push(
    ...checkThrows(
      upEntries,
      (heap) => {
        heap.delete("d");
      },
      "up delete"
    )
  );

  let fromThrew = false;

  try {
    IndexedHeap.from<string, number>(
      [
        ["a", 3],
        ["b", 1],
        ["c", 2],
      ],
      createFailFirst()
    );
  } catch (error) {
    fromThrew = error instanceof Error && error.message === "comparator failed";
  }

  if (!fromThrew) {
    failures.push("from did not propagate comparator error");
  }

  const armed = createArmedComparator();
  const heap = new IndexedHeap<string, number>(armed.compare);

  heap.set("a", 1).set("b", 2);
  armed.arm();
  let recoveryThrew = false;

  try {
    heap.set("c", 0);
  } catch (error) {
    recoveryThrew = error instanceof Error && error.message === "comparator failed";
  }

  armed.disarm();

  if (!recoveryThrew || heap.pop()?.[0] !== "a" || heap.pop()?.[0] !== "b") {
    failures.push("heap did not recover after comparator throw");
  }

  return failures;
};

const buildGraph = (
  random: () => number,
  count: number
): {
  readonly adjacency: readonly (readonly [number, number][])[];
  readonly edges: readonly (readonly [number, number, number])[];
} => {
  const edges: (readonly [number, number, number])[] = [];
  const edgeCount = count * 3 + randomInt(random, count * 4 + 1);

  for (let index = 0; index < edgeCount; index += 1) {
    edges.push([randomInt(random, count), randomInt(random, count), randomInt(random, 10)]);
  }

  const adjacency = Array.from({ length: count }, (): [number, number][] => []);

  for (const [from, to, weight] of edges) {
    read(adjacency, from).push([to, weight]);
  }

  return { adjacency, edges };
};

const dijkstra = (count: number, adjacency: readonly (readonly [number, number][])[]): number[] => {
  const distances = Array.from({ length: count }, (): number => Number.POSITIVE_INFINITY);
  distances[0] = 0;
  const heap = new IndexedHeap<number, number>(compareNumbers);

  heap.set(0, 0);
  let top = heap.pop();

  while (top !== undefined) {
    const [vertex, distance] = top;

    for (const [target, weight] of read(adjacency, vertex)) {
      const candidate = distance + weight;
      const known = read(distances, target);

      if (candidate < known) {
        distances[target] = candidate;
        heap.improve(target, candidate);
      }
    }

    top = heap.pop();
  }

  return distances;
};

const bellmanFord = (
  count: number,
  edges: readonly (readonly [number, number, number])[]
): number[] => {
  const distances = Array.from({ length: count }, (): number => Number.POSITIVE_INFINITY);
  distances[0] = 0;

  for (let pass = 0; pass < count - 1; pass += 1) {
    let changed = false;

    for (const [from, to, weight] of edges) {
      const distance = read(distances, from);

      if (distance === Number.POSITIVE_INFINITY) {
        continue;
      }

      const candidate = distance + weight;

      if (candidate < read(distances, to)) {
        distances[to] = candidate;
        changed = true;
      }
    }

    if (!changed) {
      break;
    }
  }

  return distances;
};

const runGraphChecks = (): string[] => {
  const random = createRandom(99_127);
  const failures: string[] = [];

  for (let trial = 0; trial < 30; trial += 1) {
    const count = 8 + randomInt(random, 15);
    const { adjacency, edges } = buildGraph(random, count);
    const actual = dijkstra(count, adjacency);
    const expected = bellmanFord(count, edges);

    if (actual.join(",") !== expected.join(",")) {
      failures.push(`graph mismatch at trial ${trial}`);
    }
  }

  return failures;
};

describe("indexed heap", () => {
  it("keeps invariant key and priority types", () => {
    const heap = new IndexedHeap<"a" | "b", number>(compareNumbers);

    expectTypeOf(heap).toEqualTypeOf<IndexedHeap<"a" | "b", number>>();
    expectTypeOf(heap.set("a", 1)).toEqualTypeOf<IndexedHeap<"a" | "b", number>>();
    expectTypeOf(heap.improve("b", 2)).toEqualTypeOf<boolean>();
    expectTypeOf(heap.has("a")).toEqualTypeOf<boolean>();
    expectTypeOf(heap.get("a")).toEqualTypeOf<number | undefined>();
    expectTypeOf(heap.peek()).toEqualTypeOf<readonly ["a" | "b", number] | undefined>();
    expectTypeOf(heap.pop()).toEqualTypeOf<readonly ["a" | "b", number] | undefined>();
    expectTypeOf(heap.delete("a")).toEqualTypeOf<boolean>();
    expectTypeOf(heap.size).toEqualTypeOf<number>();
    expectTypeOf(heap.clear()).toBeVoid();
    expectTypeOf(
      IndexedHeap.from<string, number>(
        [
          ["x", 1],
          ["y", 2],
        ],
        compareNumbers
      )
    ).toEqualTypeOf<IndexedHeap<string, number>>();

    for (const [key, priority] of heap) {
      expectTypeOf(key).toEqualTypeOf<"a" | "b">();
      expectTypeOf(priority).toEqualTypeOf<number>();
    }

    heap.set("a", 1).set("b", 2);

    expect(heap.peek()?.[0]).toBe("a");
  });

  it("matches a naive Map model over 20,000 mixed operations", () => {
    expect(runModelCheck()).toStrictEqual([]);
  });

  it("handles duplicate priorities", () => {
    const heap = new IndexedHeap<string, number>(compareNumbers);

    heap.set("a", 1).set("b", 1).set("c", 1).set("d", 1).set("e", 0).set("f", 2);

    expect(heap.pop()).toStrictEqual(["e", 0]);

    const middle = [heap.pop(), heap.pop(), heap.pop(), heap.pop()];

    expect(middle.map((pair) => pair?.[1])).toStrictEqual([1, 1, 1, 1]);
    expect(new Set(middle.map((pair) => pair?.[0]))).toStrictEqual(new Set(["a", "b", "c", "d"]));
    expect(["a", "b", "c", "d"].map((key) => heap.has(key))).toStrictEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(heap.pop()).toStrictEqual(["f", 2]);
    expect(heap.pop()).toBeUndefined();
  });

  it("builds from entries in O(n) and keeps the last duplicate priority", () => {
    const source: readonly (readonly [string, number])[] = [
      ["a", 5],
      ["b", 1],
      ["a", 2],
      ["c", 3],
      ["b", 4],
    ];

    const heap = IndexedHeap.from(source, compareNumbers);

    expect(heap.size).toBe(3);
    expect([heap.get("a"), heap.get("b"), heap.get("c")]).toStrictEqual([2, 4, 3]);
    expect(heap.pop()).toStrictEqual(["a", 2]);
    expect(heap.pop()).toStrictEqual(["c", 3]);
    expect(heap.pop()).toStrictEqual(["b", 4]);
    expect(heap.size).toBe(0);

    const empty = IndexedHeap.from<string, number>([], compareNumbers);

    expect(empty.size).toBe(0);
    expect(empty.peek()).toBeUndefined();
    expect(empty.pop()).toBeUndefined();

    const single = IndexedHeap.from<string, number>([["solo", 7]], compareNumbers);

    expect(single.pop()).toStrictEqual(["solo", 7]);

    const descending = IndexedHeap.from<string, number>(
      [
        ["a", 6],
        ["b", 5],
        ["c", 4],
        ["d", 3],
        ["e", 2],
        ["f", 1],
      ],
      compareNumbers
    );

    expect([...descending].map(([key]) => key).toSorted()).toStrictEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
    ]);
    expect(drainPriorities(descending)).toStrictEqual([1, 2, 3, 4, 5, 6]);
  });

  it("supports reverse orders", () => {
    const heap = new IndexedHeap<string, number>(reverseOrder(compareNumbers));

    heap.set("a", 1).set("b", 5).set("c", 3);

    expect(heap.peek()).toStrictEqual(["b", 5]);
    expect(heap.improve("a", 4)).toBe(true);
    expect(heap.peek()).toStrictEqual(["b", 5]);
    expect(heap.improve("c", 6)).toBe(true);
    expect(heap.peek()).toStrictEqual(["c", 6]);
    expect(heap.improve("a", 2)).toBe(false);
    expect(heap.get("a")).toBe(4);
    expect(heap.pop()).toStrictEqual(["c", 6]);
    expect(heap.pop()).toStrictEqual(["b", 5]);
    expect(heap.pop()).toStrictEqual(["a", 4]);
    expect(heap.pop()).toBeUndefined();

    const words = new IndexedHeap<string, string>(reverseOrder(compareStrings));

    words.set("low", "a").set("high", "z");

    expect(words.peek()).toStrictEqual(["high", "z"]);
    expect(words.pop()).toStrictEqual(["high", "z"]);
  });

  it("supports undefined keys and priorities", () => {
    const heap = new IndexedHeap<string | undefined, number | undefined>(compareOptional);

    heap.set(undefined, undefined);

    expect(heap.size).toBe(1);
    expect(heap.has(undefined)).toBe(true);
    expect(heap.get(undefined)).toBeUndefined();
    expect(heap.peek()).toStrictEqual([undefined, undefined]);
    expect(heap.pop()).toStrictEqual([undefined, undefined]);
    expect(heap.pop()).toBeUndefined();
    expect(heap.peek()).toBeUndefined();

    heap.set("none", undefined).set("some", 2);

    expect(heap.pop()).toStrictEqual(["some", 2]);
    expect(heap.pop()).toStrictEqual(["none", undefined]);
  });

  it("uses SameValueZero key equality like Map", () => {
    const heap = new IndexedHeap<number, number>(compareNumbers);

    heap.set(Number.NaN, 4).set(-0, 2);

    expect(heap.has(Number.NaN)).toBe(true);
    expect(heap.has(0)).toBe(true);

    heap.set(0, 1);

    expect(heap.size).toBe(2);
    expect(heap.get(0)).toBe(1);
    expect(heap.get(-0)).toBe(1);
    expect(heap.get(Number.NaN)).toBe(4);
    expect(heap.delete(-0)).toBe(true);
    expect(heap.has(0)).toBe(false);
    expect(heap.delete(0)).toBe(false);
    expect(heap.pop()).toStrictEqual([Number.NaN, 4]);
    expect(heap.get(Number.NaN)).toBeUndefined();
  });

  it("updates priorities in both directions and handles equal comparisons", () => {
    const heap = new IndexedHeap<string, number>(compareNumbers);

    heap.set("a", 5).set("b", 10).set("c", 15).set("d", 20);

    expect(heap.set("d", 1)).toBe(heap);
    expect(heap.peek()).toStrictEqual(["d", 1]);

    heap.set("d", 100);

    expect(heap.peek()).toStrictEqual(["a", 5]);
    expect(heap.set("a", 5)).toBe(heap);
    expect(heap.get("a")).toBe(5);
    expect(heap.pop()).toStrictEqual(["a", 5]);
    expect(heap.pop()).toStrictEqual(["b", 10]);
    expect(heap.pop()).toStrictEqual(["c", 15]);
    expect(heap.pop()).toStrictEqual(["d", 100]);

    const zeros = new IndexedHeap<string, number>(compareNumbers);

    zeros.set("z", 0);
    zeros.set("z", -0);

    expect(Object.is(zeros.get("z"), -0)).toBe(true);
    expect(zeros.size).toBe(1);
  });

  it("deletes roots, internal keys, last keys, and missing keys", () => {
    const heap = new IndexedHeap<string, number>(compareNumbers);

    heap.set("a", 1).set("b", 2).set("c", 3);

    expect(heap.delete("missing")).toBe(false);
    expect(heap.delete("c")).toBe(true);
    expect(heap.delete("a")).toBe(true);
    expect(heap.pop()).toStrictEqual(["b", 2]);
    expect(heap.delete("b")).toBe(false);

    const rootDelete = new IndexedHeap<string, number>(compareNumbers);

    rootDelete.set("a", 1).set("b", 2).set("c", 3).set("d", 4).set("e", 5);

    expect(rootDelete.delete("a")).toBe(true);
    expect(drainPriorities(rootDelete)).toStrictEqual([2, 3, 4, 5]);

    const upDelete = new IndexedHeap<string, number>(compareNumbers);

    upDelete.set("r", 1).set("b", 10).set("c", 2).set("d", 11).set("e", 12).set("f", 3).set("g", 4);

    expect(upDelete.delete("d")).toBe(true);
    expect(drainPriorities(upDelete)).toStrictEqual([1, 2, 3, 4, 10, 12]);
  });

  it("clears and reuses a heap", () => {
    const heap = new IndexedHeap<string, number>(compareNumbers);

    heap.set("a", 1).set("b", 2);
    heap.clear();

    expect(heap.size).toBe(0);
    expect(heap.peek()).toBeUndefined();
    expect([...heap]).toStrictEqual([]);
    expect(heap.has("a")).toBe(false);
    expect(heap.get("a")).toBeUndefined();

    heap.set("c", 3).set("d", 0);

    expect(heap.pop()).toStrictEqual(["d", 0]);
    expect(heap.pop()).toStrictEqual(["c", 3]);
  });

  it("leaves the heap unchanged when the comparator throws", () => {
    expect(runThrowChecks()).toStrictEqual([]);
  });

  it("matches Bellman-Ford on random graphs", () => {
    expect(runGraphChecks()).toStrictEqual([]);
  });
});

export const rejected = (): void => {
  const heap = new IndexedHeap<"a" | "b", number>(compareNumbers);

  // @ts-expect-error -- closed key set rejects unknown keys
  heap.set("c", 1);
  // @ts-expect-error -- closed key set rejects unknown keys in has
  heap.has("c");
  // @ts-expect-error -- closed key set rejects unknown keys in get
  heap.get("c");
  // @ts-expect-error -- closed key set rejects unknown keys in delete
  heap.delete("c");
  // @ts-expect-error -- closed priority type is fixed
  heap.set("a", "one");
  // @ts-expect-error -- closed priority type is fixed for improve
  heap.improve("a", "one");
  // @ts-expect-error -- invariant key type rejects widening
  const widenedKey: IndexedHeap<string, number> = heap;
  // @ts-expect-error -- invariant key type rejects narrowing
  const narrowedKey: IndexedHeap<"a", number> = heap;
  // @ts-expect-error -- invariant priority type rejects widening
  const widenedPriority: IndexedHeap<"a" | "b", number | string> = heap;
  // @ts-expect-error -- invariant priority type rejects narrowing
  const narrowedPriority: IndexedHeap<"a" | "b", 1> = heap;
  // @ts-expect-error -- entries must be readonly key and priority pairs
  IndexedHeap.from<string, number>([[1, 2]], compareNumbers);
  // @ts-expect-error -- entries need two elements
  IndexedHeap.from<string, number>([["a"]], compareNumbers);

  expect([widenedKey, narrowedKey, widenedPriority, narrowedPriority]).toBeDefined();
};
