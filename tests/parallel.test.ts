// oxlint-disable oxc/no-async-await, typescript/no-explicit-any, promise/avoid-new, vitest/no-conditional-in-test, vitest/no-hooks, vitest/require-top-level-describe, vitest/consistent-test-it, no-await-in-loop, unicorn/consistent-function-scoping -- The randomized model and shared hooks cover all job kinds.
// oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type, only-throw-error, no-throw-literal, typescript/no-unsafe-assignment, typescript/no-unsafe-member-access, typescript/no-unsafe-call, typescript/no-unsafe-return, typescript/no-unsafe-argument, typescript/consistent-type-assertions, typescript/no-invalid-void-type, eslint/require-unicode-regexp, promise/prefer-await-to-then, promise/always-return -- Worker doubles and type assertions are checked by the tests themselves.
import { afterEach, beforeEach, describe, expect, expectTypeOf, it } from "vite-plus/test";

import { distancesFrom, shortestPath } from "../src/algorithms/graph";
import { allDistances as directDistances } from "../src/entries/all-distances";
import type { DistanceTable } from "../src/entries/all-distances";
import { KdTree } from "../src/entries/kd-tree";
import { Matrix } from "../src/entries/matrix";
import { WordMatcher } from "../src/entries/word-matcher";
import { at } from "../src/internal/array";
import { Graph } from "../src/persistent/graph";
import type { AnyGraph } from "../src/persistent/graph";
import * as graphJob from "../src/threads/jobs/graph";
import * as matrixJob from "../src/threads/jobs/matrix";
import * as nearestJob from "../src/threads/jobs/nearest";
import * as wordsJob from "../src/threads/jobs/words";
import { createPool } from "../src/threads/parallel";
import type {
  AbortSignalLike,
  JobOptions,
  ParallelPool,
  WorkerLike,
} from "../src/threads/parallel";
import {
  PARALLEL_PROTOCOL,
  PARALLEL_VERSION,
  describeError,
  listen,
  makeFrame,
  parseFrame,
} from "../src/threads/parallel-protocol";
import type { EventPort, Frame, Listener } from "../src/threads/parallel-protocol";
import { attachWorker, workerPort } from "../src/threads/parallel-worker-core";

const DEFAULTS = {
  matrix: matrixJob.limit.value,
  graph: graphJob.limit.value,
  words: wordsJob.limit.value,
  points: nearestJob.limit.value,
};

const createInProcessWorker = (mode: "on" | "listener" = "listener"): WorkerLike => {
  const channel = new MessageChannel();
  attachWorker(channel.port2);
  channel.port2.start();

  if (mode === "on") {
    return {
      postMessage: (message, transfer) => {
        channel.port1.postMessage(message, transfer);
      },
      on: (type, listener) => {
        if (type === "message") {
          channel.port1.addEventListener("message", (event) => {
            listener(event.data);
          });
        } else if (type === "error") {
          channel.port1.addEventListener("error", (event) => {
            listener(event);
          });
        }

        channel.port1.start();
      },
      off: () => undefined,
      terminate: () => {
        channel.port1.close();
        channel.port2.close();
      },
    };
  }

  return {
    postMessage: (message, transfer) => {
      channel.port1.postMessage(message, transfer);
    },
    addEventListener: (type, listener) => {
      if (type === "message") {
        channel.port1.addEventListener("message", (event) => {
          listener(event);
        });
      } else if (type === "error") {
        channel.port1.addEventListener("error", (event) => {
          listener(event);
        });
      }

      channel.port1.start();
    },
    removeEventListener: () => undefined,
    terminate: () => {
      channel.port1.close();
      channel.port2.close();
    },
  };
};

const pools: ParallelPool[] = [];

const track = (pool: ParallelPool): ParallelPool => {
  pools.push(pool);

  return pool;
};

const inProcessPool = (threads: number, mode: "on" | "listener" = "listener"): ParallelPool =>
  track(createPool({ threads, createWorker: () => createInProcessWorker(mode) }));

beforeEach(() => {
  matrixJob.limit.value = 1;
  graphJob.limit.value = 1;
  wordsJob.limit.value = 1;
  nearestJob.limit.value = 1;
});

afterEach(() => {
  for (const pool of pools.splice(0)) {
    pool.close();
  }

  matrixJob.limit.value = DEFAULTS.matrix;
  graphJob.limit.value = DEFAULTS.graph;
  wordsJob.limit.value = DEFAULTS.words;
  nearestJob.limit.value = DEFAULTS.points;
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

const sameEntries = (
  left: ReadonlyMap<string, number>,
  right: ReadonlyMap<string, number>
): void => {
  const leftEntries = [...left.entries()].toSorted((a, b) => a[0].localeCompare(b[0]));
  const rightEntries = [...right.entries()].toSorted((a, b) => a[0].localeCompare(b[0]));

  expect(leftEntries).toStrictEqual(rightEntries);
};

const checkGraph = (
  graph: AnyGraph,
  table: DistanceTable<any>,
  weight?: (from: string, to: string) => number
): void => {
  expect(table.vertices).toStrictEqual(graph.vertices());

  for (const from of graph.vertices()) {
    const actual = table.distancesFrom(from);
    let previous = Number.NEGATIVE_INFINITY;

    for (const distance of actual.values()) {
      expect(distance).toBeGreaterThanOrEqual(previous);

      previous = distance;
    }

    sameEntries(actual, distancesFrom(graph, from, weight));

    for (const to of graph.vertices()) {
      const expected =
        weight === undefined
          ? shortestPath(graph, from, to)?.distance
          : shortestPath(graph, from, to, weight)?.distance;

      expect(table.distance(from, to)).toBe(expected);
    }
  }
};

interface FakeOutcome {
  readonly message?: unknown;
  readonly error?: Error;
}

const fakeWorker = (
  options: {
    readonly hello?: unknown;
    readonly respond?: (part: Frame) => FakeOutcome | undefined;
    readonly onMessage?: () => void;
  } = {}
): WorkerLike => {
  const listeners = new Map<string, Listener[]>();
  const pending: unknown[] = [];

  const addListener = (type: string, listener: Listener): void => {
    const list = listeners.get(type) ?? [];

    list.push(listener);
    listeners.set(type, list);
  };

  const emit = (type: string, value: unknown): void => {
    const current = listeners.get(type) ?? [];

    for (const listener of current) {
      listener(value);
    }
  };

  const deliver = (data: unknown): void => {
    const current = listeners.get("message");

    if (current === undefined || current.length === 0) {
      pending.push(data);
    } else {
      emit("message", data);
    }
  };

  const hello = options.hello === undefined ? makeFrame("hello", 0, 0) : options.hello;
  queueMicrotask(() => {
    deliver(hello);
  });

  return {
    postMessage: (message) => {
      options.onMessage?.();
      const frame = parseFrame(message);

      if (frame.part < 0) {
        return;
      }

      const outcome = options.respond?.(frame);

      if (outcome?.message !== undefined) {
        const reply = outcome.message;
        queueMicrotask(() => {
          deliver(reply);
        });
      } else if (outcome?.error !== undefined) {
        const { error } = outcome;
        queueMicrotask(() => {
          emit("error", error);
        });
      }
    },
    on: (type, listener) => {
      addListener(type, listener);

      if (type === "message") {
        for (const item of pending.splice(0)) {
          listener(item);
        }
      }
    },
    off: (type, listener) => {
      const list = listeners.get(type);

      if (list !== undefined) {
        const position = list.indexOf(listener);

        if (position !== -1) {
          list.splice(position, 1);
        }
      }
    },
    terminate: () => undefined,
  };
};

type JobKind = "matrix" | "graph" | "words" | "nearest";

const filteringWorker = (blocked: JobKind): WorkerLike => {
  const channel = new MessageChannel();
  attachWorker(channel.port2);
  channel.port2.start();
  let emit: ((data: unknown) => void) | null = null;
  const pending: unknown[] = [];
  channel.port1.addEventListener("message", (event) => {
    if (emit === null) {
      pending.push(event.data);
    } else {
      emit(event.data);
    }
  });
  channel.port1.start();

  return {
    postMessage: (message, transfer) => {
      const frame = parseFrame(message);

      if (frame.part >= 0 && frame.kind === blocked) {
        const reply = makeFrame("error", frame.job, frame.part, {
          ints: [],
          floats: [],
          texts: ["job exploded"],
        });

        queueMicrotask(() => emit?.(reply));
      } else {
        channel.port1.postMessage(message, transfer);
      }
    },
    on: (type, listener) => {
      if (type === "message") {
        emit = listener;

        for (const item of pending.splice(0)) {
          listener(item);
        }
      }
    },
    off: () => undefined,
    terminate: () => {
      channel.port1.close();
      channel.port2.close();
    },
  };
};

const countingSignal = (): {
  readonly signal: AbortSignalLike;
  readonly listeners: () => number;
  readonly abort: (reason: unknown) => void;
} => {
  const active = new Set<() => void>();
  let aborted = false;
  let reason: unknown = undefined;

  return {
    signal: {
      get aborted() {
        return aborted;
      },
      get reason() {
        return reason;
      },
      addEventListener: (_type, listener) => {
        active.add(listener);
      },
      removeEventListener: (_type, listener) => {
        active.delete(listener);
      },
    },
    listeners: () => active.size,
    abort: (nextReason) => {
      aborted = true;
      reason = nextReason;

      for (const listener of active) {
        listener();
      }
    },
  };
};

const throwingRemovalSignal = (): {
  readonly signal: AbortSignalLike;
  readonly listeners: () => number;
  readonly abort: (reason: unknown) => void;
} => {
  const active = new Set<() => void>();
  let aborted = false;
  let reason: unknown = undefined;

  return {
    signal: {
      get aborted() {
        return aborted;
      },
      get reason() {
        return reason;
      },
      addEventListener: (_type, listener) => {
        active.add(listener);
      },
      removeEventListener: (_type, listener) => {
        active.delete(listener);
        throw new Error("remove failed");
      },
    },
    listeners: () => active.size,
    abort: (nextReason) => {
      aborted = true;
      reason = nextReason;

      for (const listener of active) {
        listener();
      }
    },
  };
};

const collectUnhandled = async (action: () => Promise<void>): Promise<readonly unknown[]> => {
  const unhandled: unknown[] = [];

  const record = (reason: unknown): void => {
    unhandled.push(reason);
  };

  const recordEvent = (event: unknown): void => {
    if (typeof event === "object" && event !== null && "reason" in event) {
      record(event.reason);
    } else {
      record(event);
    }
  };

  const node =
    typeof process === "object" &&
    typeof process.on === "function" &&
    typeof process.off === "function";

  // SAFETY: The browser fallback only runs when the Node process guard above is false.
  const browserTarget = globalThis as typeof globalThis & {
    readonly addEventListener: (type: string, listener: (event: unknown) => void) => void;
    readonly removeEventListener: (type: string, listener: (event: unknown) => void) => void;
  };

  if (node) {
    process.on("unhandledRejection", record);
  } else {
    browserTarget.addEventListener("unhandledrejection", recordEvent);
  }

  try {
    await action();
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  } finally {
    if (node) {
      process.off("unhandledRejection", record);
    } else {
      browserTarget.removeEventListener("unhandledrejection", recordEvent);
    }
  }

  return unhandled;
};

const settleAll = async <Value>(
  promises: readonly Promise<Value>[]
): Promise<readonly PromiseSettledResult<Value>[]> => {
  let timer: ReturnType<typeof setTimeout> | undefined = undefined;

  try {
    return await Promise.race([
      Promise.allSettled(promises),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error("Timed out waiting for pooled jobs"));
        }, 200);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

const settledRejection = (result: PromiseSettledResult<unknown> | undefined): unknown => {
  if (result?.status !== "rejected") {
    throw new Error("Expected a rejected job");
  }

  return result.reason;
};

const settledValue = <Value>(result: PromiseSettledResult<Value> | undefined): Value => {
  if (result?.status !== "fulfilled") {
    throw new Error("Expected a fulfilled job");
  }

  return result.value;
};

describe("parallel pool", () => {
  it("runs all four jobs with 1, 2, 3 and 8 threads against normal methods", async () => {
    const random = createRandom(8_131_337);
    const words = ["a", "ab", "b", "ba", "aba"];
    const matcher = WordMatcher.from(words);

    for (const threads of [1, 2, 3, 8]) {
      const pool = inProcessPool(threads, threads % 2 === 0 ? "listener" : "on");

      for (let trial = 0; trial < 3; trial += 1) {
        const rows = 1 + randomInt(random, 5);
        const inner = 1 + randomInt(random, 4);
        const cols = 1 + randomInt(random, 4);

        const left = Matrix.from(
          Array.from({ length: rows }, () =>
            Array.from({ length: inner }, () => randomInt(random, 10) - 5)
          )
        );

        const right = Matrix.from(
          Array.from({ length: inner }, () =>
            Array.from({ length: cols }, () => randomInt(random, 10) - 5)
          )
        );

        const expected = left.multiply(right);
        const actual = await pool.multiply(left, right);

        for (let row = 0; row < rows; row += 1) {
          for (let column = 0; column < cols; column += 1) {
            expect(actual.tryGet(row, column)).toBe(expected.tryGet(row, column));
          }
        }

        const vertices = 2 + randomInt(random, 6);
        const names = Array.from({ length: vertices }, (_value, index) => `v${index}`);
        const adjacency: Record<string, string[]> = {};

        for (const name of names) {
          adjacency[name] = Array.from(
            { length: randomInt(random, 3) },
            () => names[randomInt(random, vertices)] ?? "v0"
          );
        }

        if (trial === 1 && names.length > 2) {
          adjacency[names[0] ?? "v0"] = [names[1] ?? "v1"];
          adjacency[names[2] ?? "v2"] = [];
        }

        const graph = Graph.from(adjacency);
        checkGraph(graph, await pool.allDistances(graph));

        const weighted = await pool.allDistances(graph, (from, to) =>
          from.length + to.length === 4 ? 0 : (from.length * 2 + to.length) % 4
        );

        checkGraph(graph, weighted, (from, to) =>
          from.length + to.length === 4 ? 0 : (from.length * 2 + to.length) % 4
        );

        const texts = Array.from({ length: 1 + randomInt(random, 5) }, () => {
          let text = "";

          for (let index = 0; index < randomInt(random, 8); index += 1) {
            text += "ab"[randomInt(random, 2)] ?? "a";
          }

          return text;
        });

        const found = await pool.findWords(matcher, texts);

        for (let index = 0; index < texts.length; index += 1) {
          const text = texts[index] ?? "";

          expect(found[index]).toStrictEqual([...matcher.matches(text)]);
          expect(Object.isFrozen(found[index])).toBe(true);
        }

        expect(Object.isFrozen(found)).toBe(true);

        const width = 1 + randomInt(random, 3);

        const points = Array.from({ length: 1 + randomInt(random, 8) }, () =>
          Array.from({ length: width }, () => randomInt(random, 8) - 4)
        );

        const tree = KdTree.from(points.map((point, index) => [point, `p${index}`]));

        const queries = Array.from({ length: 1 + randomInt(random, 8) }, () =>
          Array.from({ length: width }, () => randomInt(random, 8) - 4)
        );

        const count = randomInt(random, 5);
        const nearest = await pool.nearest(tree, queries, count);

        for (let index = 0; index < queries.length; index += 1) {
          expect(nearest[index]).toStrictEqual(tree.nearestMany(queries[index] ?? [], count));
        }
      }
    }
  });

  it("handles empty work, equal points, extra threads, functions and small local jobs", async () => {
    const pool = inProcessPool(8);
    const zero = await pool.multiply(Matrix.zeros(2, 0), Matrix.zeros(0, 3));

    expect(zero.rows).toBe(2);
    expect(zero.cols).toBe(3);

    const noRows = await pool.multiply(Matrix.zeros(0, 3), Matrix.zeros(3, 2));

    expect(noRows.rows).toBe(0);
    expect(noRows.cols).toBe(2);

    const matcher = WordMatcher.of("he", "she");
    const noTexts = await pool.findWords(matcher, []);

    expect(noTexts).toStrictEqual([]);
    expect(Object.isFrozen(noTexts)).toBe(true);

    const tree = KdTree.from([
      [[0, 0], () => 1],
      [[0, 0], () => 2],
    ]);

    const noPoints = await pool.nearest(tree, [], 2);

    expect(noPoints).toStrictEqual([]);
    expect(Object.isFrozen(noPoints)).toBe(true);

    const nearest = await pool.nearest(
      tree,
      [
        [0, 0],
        [0, 0],
      ],
      2
    );

    expect(nearest[0]?.[0]?.[2]).toBe(0);
    expect(nearest[0]?.[0]?.[1]).toBe(tree.nearestMany([0, 0], 2)[0]?.[1]);
    expect(nearest[0]?.[0]?.[1]).toBeTypeOf("function");
    expect(nearest[1]).toStrictEqual(nearest[0]);

    const oneRow = Matrix.from([[3]]);
    const single = await pool.multiply(oneRow, Matrix.from([[4]]));

    expect(single.get(0, 0)).toBe(12);

    const oneText = await pool.findWords(matcher, ["ushers"]);

    expect(oneText[0]).toStrictEqual([...matcher.matches("ushers")]);

    const emptyGraph = Graph.from({});
    const emptyTable = await pool.allDistances(emptyGraph);

    expect(emptyTable.vertices).toStrictEqual([]);

    const countingPool = track(
      createPool({
        threads: 2,
        createWorker: () => createInProcessWorker(),
      })
    );

    await expect(
      countingPool.multiply(Matrix.from([[1]]), Matrix.from([[2]]))
    ).resolves.toBeDefined();

    matrixJob.limit.value = DEFAULTS.matrix;
    graphJob.limit.value = DEFAULTS.graph;
    wordsJob.limit.value = DEFAULTS.words;
    nearestJob.limit.value = DEFAULTS.points;
    let created = 0;

    const localPool = track(
      createPool({
        threads: 4,
        createWorker: () => {
          created += 1;

          return createInProcessWorker();
        },
      })
    );

    await localPool.multiply(Matrix.from([[1, 2]]), Matrix.from([[3], [4]]));
    await localPool.allDistances(Graph.from({ a: ["b"], b: [] }));
    await localPool.findWords(matcher, ["ushers"]);
    await localPool.nearest(tree, [[0, 0]], 1);

    expect(created).toBe(0);

    const zeroThreads = track(
      createPool({
        threads: 0,
        createWorker: () => {
          created += 1;

          return createInProcessWorker();
        },
      })
    );

    matrixJob.limit.value = 1;
    wordsJob.limit.value = 1;
    await zeroThreads.multiply(Matrix.from([[1]]), Matrix.from([[2]]));
    await zeroThreads.findWords(matcher, ["ushers"]);

    expect(created).toBe(0);
  });

  it("checks weights, missing vertices, zero and infinite weights", async () => {
    const pool = inProcessPool(3);
    const graph = Graph.from({ a: ["b", "c"], b: ["c", "d"], c: [], d: ["d"] });

    const table = await pool.allDistances(graph, (from, to) => {
      if (from === "a" && to === "b") {
        return 0;
      }

      if (from === "b" && to === "c") {
        return Number.POSITIVE_INFINITY;
      }

      return 2;
    });

    expect(table.distance("a", "b")).toBe(0);
    expect(table.distance("a", "c")).toBe(2);
    expect(table.distance("a", "d")).toBe(2);
    expect(table.distance("d", "a")).toBeUndefined();
    expect(table.distancesFrom("d").has("a")).toBe(false);
    await expect(pool.allDistances(graph, () => Number.NaN)).rejects.toThrow(RangeError);
    await expect(pool.allDistances(graph, () => -1)).rejects.toThrow(RangeError);
    await expect(
      pool.allDistances(graph, () => {
        // oxlint-disable-next-line no-throw-literal, only-throw-error, typescript/only-throw-error -- The pool must turn a thrown non-Error into an Error.
        throw "bad weight";
      })
    ).rejects.toThrow(/bad weight/u);

    const calls: string[] = [];
    const edges = 5;
    await pool.allDistances(graph, (from, to) => {
      calls.push(`${from}>${to}`);

      return 1;
    });

    expect(calls).toHaveLength(edges);

    const openAdjacency: Record<string, readonly string[]> = { a: ["b"], b: [] };
    const openGraph = Graph.from(openAdjacency);
    const openTable = await pool.allDistances(openGraph);

    expect(openTable.distancesFrom("missing").size).toBe(0);
    expect(openTable.distance("missing", "a")).toBeUndefined();
  });

  it("matches distancesFrom with the synchronous allDistances function", () => {
    const random = createRandom(9_711_313);

    expect(directDistances).toBeTypeOf("function");

    for (let trial = 0; trial < 12; trial += 1) {
      const count = 1 + randomInt(random, 8);
      const names = Array.from({ length: count }, (_value, index) => `v${index}`);
      const adjacency: Record<string, string[]> = {};

      for (const name of names) {
        adjacency[name] = Array.from(
          { length: randomInt(random, 3) },
          () => names[randomInt(random, count)] ?? "v0"
        );
      }

      if (trial % 3 === 0) {
        adjacency[names[0] ?? "v0"] = [];
      }

      const graph = Graph.from(adjacency);
      checkGraph(graph, directDistances(graph));

      const weight = (from: string, to: string): number => {
        if (trial % 4 === 0) {
          if (from === "v0") {
            return 0;
          }

          return Number.POSITIVE_INFINITY;
        }

        return (from.length + to.length) % 4;
      };

      checkGraph(graph, directDistances(graph, weight), weight);
    }
  });

  it("orders equal distances in distancesFrom by the order of vertices", () => {
    const graph = Graph.from({ source: ["d", "b", "c"], b: [], c: [], d: [] });
    const table = directDistances(graph);

    expect([...table.distancesFrom("source").keys()]).toStrictEqual(["source", "b", "c", "d"]);
  });

  it("runs several jobs at once and keeps a failing job separate", async () => {
    const pool = inProcessPool(2);

    const [matrixResult, graphResult, wordResult, nearestResult] = await Promise.all([
      pool.multiply(
        Matrix.from([
          [1, 2],
          [3, 4],
        ]),
        Matrix.from([[5], [6]])
      ),
      pool.allDistances(Graph.from({ a: ["b"], b: [] })),
      pool.findWords(WordMatcher.of("ab"), ["zab"]),
      pool.nearest(KdTree.from([[[0], "zero"]]), [[1]], 1),
    ]);

    expect(matrixResult.get(0, 0)).toBe(17);
    expect(graphResult.distance("a", "b")).toBe(1);
    expect(wordResult[0]?.[0]?.word).toBe("ab");
    expect(nearestResult[0]?.[0]?.[1]).toBe("zero");

    const failingPool = track(
      createPool({ threads: 1, createWorker: () => filteringWorker("words") })
    );

    const [good, bad] = await Promise.allSettled([
      failingPool.multiply(Matrix.from([[2]]), Matrix.from([[3]])),
      failingPool.findWords(WordMatcher.of("a"), ["a"]),
    ]);

    expect(good.status).toBe("fulfilled");
    expect(bad.status).toBe("rejected");

    const after = await failingPool.multiply(Matrix.from([[4]]), Matrix.from([[5]]));

    expect(after.get(0, 0)).toBe(20);
  });

  it("rejects already aborted jobs with the exact reason before splitting or starting workers", async () => {
    const reason = { cancelled: "already" };
    const controller = new AbortController();
    controller.abort(reason);
    const { signal } = controller;
    let created = 0;

    const pool = track(
      createPool({
        threads: 1,
        createWorker: () => {
          created += 1;

          return createInProcessWorker();
        },
      })
    );

    const left = Matrix.from([
      [1, 2],
      [3, 4],
    ]);

    const right = Matrix.from([[5], [6]]);
    const graph = Graph.from({ a: ["b"], b: [] });
    const matcher = WordMatcher.of("a");
    const tree = KdTree.from([[[0], "zero"]]);

    const badLeft: Matrix = Matrix.zeros(2, 3);
    const badRight: Matrix = Matrix.zeros(4, 2);

    await expect(pool.multiply(badLeft, badRight, { signal })).rejects.toBe(reason);
    await expect(pool.multiply(left, right, { signal })).rejects.toBe(reason);
    await expect(pool.allDistances(graph, { signal })).rejects.toBe(reason);
    await expect(pool.allDistances(graph, undefined, { signal })).rejects.toBe(reason);
    await expect(pool.allDistances(graph, () => 1, { signal })).rejects.toBe(reason);
    await expect(pool.findWords(matcher, ["a"], { signal })).rejects.toBe(reason);
    await expect(pool.nearest(tree, [[0]], 1, { signal })).rejects.toBe(reason);
    expect(created).toBe(0);

    const localPool = track(
      createPool({
        threads: 0,
        createWorker: () => {
          created += 1;

          return createInProcessWorker();
        },
      })
    );

    await expect(
      localPool.multiply(Matrix.from([[1]]), Matrix.from([[2]]), { signal })
    ).rejects.toBe(reason);
    await expect(localPool.allDistances(graph, { signal })).rejects.toBe(reason);
    await expect(localPool.findWords(matcher, ["a"], { signal })).rejects.toBe(reason);
    await expect(localPool.nearest(tree, [[0]], 1, { signal })).rejects.toBe(reason);
    expect(created).toBe(0);

    const stringReason = "plain string reason";
    const stringController = new AbortController();
    stringController.abort(stringReason);

    await expect(pool.multiply(left, right, { signal: stringController.signal })).rejects.toBe(
      stringReason
    );
  });

  it("rejects when the weight aborts during the synchronous split", async () => {
    const reason = { cancelled: "during split" };
    const aborting = countingSignal();
    let created = 0;

    const pool = track(
      createPool({
        threads: 1,
        createWorker: () => {
          created += 1;

          return createInProcessWorker();
        },
      })
    );

    const graph = Graph.from({ a: ["b", "c"], b: ["d"], c: ["d"], d: [] });
    let calls = 0;

    await expect(
      pool.allDistances(
        graph,
        () => {
          if (calls === 0) {
            calls += 1;
            aborting.abort(reason);
          }

          return 1;
        },
        { signal: aborting.signal }
      )
    ).rejects.toBe(reason);
    expect(calls).toBe(1);
    expect(created).toBe(0);
    expect(aborting.listeners()).toBe(0);
  });

  it("aborts a running job at once while keeping workers and other jobs", async () => {
    const reason = { cancelled: "running" };
    const controller = new AbortController();
    let posts = 0;
    let terminates = 0;
    let firstJob = -1;

    const pool = track(
      createPool({
        threads: 1,
        createWorker: () => {
          const base = createInProcessWorker();

          return {
            ...base,
            postMessage: (message, transfer) => {
              const frame = parseFrame(message);
              base.postMessage(message, transfer);

              if (frame.part >= 0 && firstJob === -1) {
                firstJob = frame.job;
              }

              if (frame.part >= 0 && frame.job === firstJob) {
                posts += 1;

                if (posts === 1) {
                  controller.abort(reason);
                }
              }
            },
            terminate: () => {
              terminates += 1;
              void base.terminate?.();
            },
          };
        },
      })
    );

    const aborted = pool.multiply(
      Matrix.from([
        [1, 0],
        [0, 1],
        [2, 0],
        [0, 2],
      ]),
      Matrix.from([[1], [1]]),
      { signal: controller.signal }
    );

    const other = pool.multiply(Matrix.from([[4]]), Matrix.from([[5]]));

    await expect(aborted).rejects.toBe(reason);
    expect(posts).toBe(1);
    expect(terminates).toBe(0);

    const product = await other;

    expect(product.get(0, 0)).toBe(20);
    expect(posts).toBe(1);
    expect(terminates).toBe(0);
  });

  it("removes the abort listener on every settlement and for a long-lived signal", async () => {
    const success = countingSignal();
    const pool = inProcessPool(1);
    const left = Matrix.from([[2]]);
    const right = Matrix.from([[3]]);
    const graph = Graph.from({ a: ["b"], b: [] });
    const matcher = WordMatcher.of("a");
    const tree = KdTree.from([[[0], "zero"]]);

    const matrixJobResult = pool.multiply(left, right, { signal: success.signal });

    expect(success.listeners()).toBe(1);
    await expect(matrixJobResult).resolves.toBeDefined();
    expect(success.listeners()).toBe(0);

    await pool.allDistances(graph, { signal: success.signal });

    expect(success.listeners()).toBe(0);

    const explicitUndefined = await pool.allDistances(graph, undefined, {
      signal: success.signal,
    });

    expect(explicitUndefined.distance("a", "b")).toBe(1);
    expect(success.listeners()).toBe(0);

    await pool.allDistances(graph, () => 1, { signal: success.signal });

    expect(success.listeners()).toBe(0);

    await pool.findWords(matcher, ["a"], { signal: success.signal });

    expect(success.listeners()).toBe(0);

    await pool.nearest(tree, [[0]], 1, { signal: success.signal });

    expect(success.listeners()).toBe(0);

    const aborting = countingSignal();

    const abortPool = track(
      createPool({
        threads: 1,
        createWorker: () => fakeWorker(),
      })
    );

    const abortedJob = abortPool.findWords(matcher, ["a"], { signal: aborting.signal });

    expect(aborting.listeners()).toBe(1);

    aborting.abort("stop");

    await expect(abortedJob).rejects.toBe("stop");
    expect(aborting.listeners()).toBe(0);

    const workerError = countingSignal();

    const failingPool = track(
      createPool({ threads: 1, createWorker: () => filteringWorker("words") })
    );

    await expect(
      failingPool.findWords(matcher, ["a"], { signal: workerError.signal })
    ).rejects.toThrow(/job exploded/u);
    expect(workerError.listeners()).toBe(0);

    const closing = countingSignal();
    const started = Promise.withResolvers<void>();

    const closePool = track(
      createPool({
        threads: 1,
        createWorker: () => fakeWorker({ onMessage: () => started.resolve() }),
      })
    );

    const closedJob = closePool.findWords(matcher, ["a"], { signal: closing.signal });

    await started.promise;

    expect(closing.listeners()).toBe(1);

    closePool.close();

    await expect(closedJob).rejects.toThrow(/closed/u);
    expect(closing.listeners()).toBe(0);

    const fatal = countingSignal();

    const fatalPool = track(
      createPool({
        threads: 1,
        createWorker: () => {
          throw new Error("no worker here");
        },
      })
    );

    await expect(fatalPool.multiply(left, right, { signal: fatal.signal })).rejects.toThrow(
      /no worker here.*createWorker/u
    );
    expect(fatal.listeners()).toBe(0);

    const joinError = countingSignal();

    const joinPool = track(
      createPool({
        threads: 1,
        createWorker: () =>
          fakeWorker({
            respond: (part) => ({
              message: makeFrame(part.kind, part.job, part.part, {
                ints: [],
                floats: [],
                texts: [],
              }),
            }),
          }),
      })
    );

    await expect(joinPool.multiply(left, right, { signal: joinError.signal })).rejects.toThrow(
      Error
    );
    expect(joinError.listeners()).toBe(0);

    const longLived = countingSignal();

    const longPool = track(
      createPool({
        threads: 1,
        createWorker: () =>
          fakeWorker({
            respond: (part) => ({
              message: makeFrame(part.kind, part.job, part.part, {
                ints: [],
                floats: [new Float64Array([6])],
                texts: [],
              }),
            }),
          }),
      })
    );

    for (let index = 0; index < 1000; index += 1) {
      const result = await longPool.multiply(left, right, { signal: longLived.signal });

      expect(result.get(0, 0)).toBe(6);
    }

    expect(longLived.listeners()).toBe(0);
  });

  it("settles two jobs when abort listener removal throws during abort and stays usable", async () => {
    const unhandled = await collectUnhandled(async () => {
      const aborting = throwingRemovalSignal();
      const pool = track(inProcessPool(1));

      const aborted = pool.multiply(
        Matrix.from([
          [1, 2],
          [3, 4],
        ]),
        Matrix.from([[5], [6]]),
        { signal: aborting.signal }
      );

      const other = pool.multiply(Matrix.from([[2]]), Matrix.from([[3]]));

      expect(() => {
        aborting.abort("stop");
      }).not.toThrow();

      const results = await settleAll([
        (async () => {
          await aborted;

          return 0;
        })(),
        (async () => {
          const product = await other;

          return product.get(0, 0);
        })(),
      ]);

      expect(results[0]?.status).toBe("rejected");
      expect(settledRejection(results[0])).toBe("stop");
      expect(results[1]?.status).toBe("fulfilled");
      expect(settledValue(results[1])).toBe(6);
      expect(aborting.listeners()).toBe(0);

      const afterAbort = await pool.multiply(Matrix.from([[4]]), Matrix.from([[5]]));

      expect(afterAbort.get(0, 0)).toBe(20);
    });

    expect(unhandled).toStrictEqual([]);
  });

  it("settles two jobs when abort listener removal throws on success and stays usable", async () => {
    const unhandled = await collectUnhandled(async () => {
      const finishing = throwingRemovalSignal();
      const pool = track(inProcessPool(1));

      const results = await settleAll([
        (async () => {
          const product = await pool.multiply(Matrix.from([[2]]), Matrix.from([[3]]), {
            signal: finishing.signal,
          });

          return product.get(0, 0);
        })(),
        (async () => {
          const product = await pool.multiply(Matrix.from([[4]]), Matrix.from([[5]]));

          return product.get(0, 0);
        })(),
      ]);

      expect(results[0]?.status).toBe("fulfilled");
      expect(results[1]?.status).toBe("fulfilled");
      expect(settledValue(results[0])).toBe(6);
      expect(settledValue(results[1])).toBe(20);
      expect(finishing.listeners()).toBe(0);

      const afterSuccess = await pool.multiply(Matrix.from([[3]]), Matrix.from([[7]]));

      expect(afterSuccess.get(0, 0)).toBe(21);
    });

    expect(unhandled).toStrictEqual([]);
  });

  it("settles two jobs and stops the worker when abort listener removal throws on close", async () => {
    const unhandled = await collectUnhandled(async () => {
      const closing = throwingRemovalSignal();
      let stopped = 0;

      const pool = track(
        createPool({
          threads: 1,
          createWorker: () => {
            const base = fakeWorker();

            return {
              ...base,
              terminate: () => {
                stopped += 1;
                void base.terminate?.();
              },
            };
          },
        })
      );

      const first = (async () => {
        await pool.findWords(WordMatcher.of("a"), ["ba"], { signal: closing.signal });

        return "first";
      })();

      const second = (async () => {
        await pool.findWords(WordMatcher.of("b"), ["ab"]);

        return "second";
      })();

      expect(() => {
        pool.close();
      }).not.toThrow();

      const results = await settleAll([first, second]);

      for (const result of results) {
        expect(result.status).toBe("rejected");
        expect(String(settledRejection(result))).toMatch(/closed/u);
      }

      expect(closing.listeners()).toBe(0);
      expect(stopped).toBe(1);

      const after = track(inProcessPool(1));
      const afterClose = await after.multiply(Matrix.from([[3]]), Matrix.from([[4]]));

      expect(afterClose.get(0, 0)).toBe(12);
    });

    expect(unhandled).toStrictEqual([]);
  });

  it("fails through the returned promise when abort registration throws before storing", async () => {
    const unhandled = await collectUnhandled(async () => {
      let created = 0;

      const pool = track(
        createPool({
          threads: 1,
          createWorker: () => {
            created += 1;

            return fakeWorker();
          },
        })
      );

      const signal: AbortSignalLike = {
        aborted: false,
        reason: undefined,
        addEventListener: () => {
          throw new Error("attach failed");
        },
        removeEventListener: () => undefined,
      };

      await expect(pool.findWords(WordMatcher.of("a"), ["ba"], { signal })).rejects.toThrow(
        "attach failed"
      );
      expect(created).toBe(0);

      pool.close();

      const after = track(inProcessPool(1));
      const afterRegistration = await after.multiply(Matrix.from([[3]]), Matrix.from([[4]]));

      expect(afterRegistration.get(0, 0)).toBe(12);
    });

    expect(unhandled).toStrictEqual([]);
  });

  it("ignores a stored abort listener after registration throws and keeps the pool usable", async () => {
    const unhandled = await collectUnhandled(async () => {
      let stored: (() => void) | undefined = undefined;
      let aborted = false;
      let reason: unknown = undefined;
      let created = 0;

      const signal: AbortSignalLike = {
        get aborted() {
          return aborted;
        },
        get reason() {
          return reason;
        },
        addEventListener: (_type, listener) => {
          stored = listener;
          throw new Error("stored then failed");
        },
        removeEventListener: () => undefined,
      };

      const pool = track(
        createPool({
          threads: 1,
          createWorker: () => {
            created += 1;

            return createInProcessWorker();
          },
        })
      );

      await expect(pool.findWords(WordMatcher.of("a"), ["ba"], { signal })).rejects.toThrow(
        "stored then failed"
      );
      expect(stored).toBeTypeOf("function");
      expect(created).toBe(0);

      aborted = true;
      reason = { late: true };

      expect(() => {
        stored?.();
      }).not.toThrow();

      const result = await pool.findWords(WordMatcher.of("a"), ["ba"]);

      expect(result[0]).toStrictEqual([...WordMatcher.of("a").matches("ba")]);
      expect(created).toBe(1);

      pool.close();
    });

    expect(unhandled).toStrictEqual([]);
  });

  it("queues no tasks when abort registration aborts synchronously and keeps the pool usable", async () => {
    const unhandled = await collectUnhandled(async () => {
      const reason = { during: "attach" };
      let aborted = false;
      let currentReason: unknown = undefined;
      let removed = 0;
      let created = 0;

      const signal: AbortSignalLike = {
        get aborted() {
          return aborted;
        },
        get reason() {
          return currentReason;
        },
        addEventListener: (_type, listener) => {
          aborted = true;
          currentReason = reason;
          listener();
        },
        removeEventListener: () => {
          removed += 1;
        },
      };

      const pool = track(
        createPool({
          threads: 1,
          createWorker: () => {
            created += 1;

            return createInProcessWorker();
          },
        })
      );

      await expect(pool.findWords(WordMatcher.of("a"), ["ba"], { signal })).rejects.toBe(reason);
      expect(created).toBe(0);
      expect(removed).toBe(1);

      const result = await pool.findWords(WordMatcher.of("a"), ["ba"]);

      expect(result[0]).toStrictEqual([...WordMatcher.of("a").matches("ba")]);
      expect(created).toBe(1);

      pool.close();
    });

    expect(unhandled).toStrictEqual([]);
  });

  it("fails a job without an unhandled rejection when aborted throws after registration", async () => {
    const unhandled = await collectUnhandled(async () => {
      let stored: (() => void) | undefined = undefined;
      let created = 0;

      const signal: AbortSignalLike = {
        get aborted() {
          if (stored !== undefined) {
            throw new Error("aborted getter failed");
          }

          return false;
        },
        reason: "late abort",
        addEventListener: (_type, listener) => {
          stored = listener;
        },
        removeEventListener: () => undefined,
      };

      const pool = track(
        createPool({
          threads: 1,
          createWorker: () => {
            created += 1;

            return fakeWorker();
          },
        })
      );

      await expect(pool.findWords(WordMatcher.of("a"), ["ba"], { signal })).rejects.toThrow(
        "aborted getter failed"
      );
      expect(created).toBe(0);

      const callStored = (): void => {
        stored?.();
      };

      expect(callStored).not.toThrow();

      pool.close();
    });

    expect(unhandled).toStrictEqual([]);
  });

  it("does not queue failed registration tasks on a pool that stays open", async () => {
    const postedJobs = new Set<number>();

    const pool = track(
      createPool({
        threads: 1,
        createWorker: () => {
          const base = createInProcessWorker();

          return {
            ...base,
            postMessage: (message, transfer) => {
              const frame = parseFrame(message);

              if (frame.part >= 0) {
                postedJobs.add(frame.job);
              }

              base.postMessage(message, transfer);
            },
          };
        },
      })
    );

    const signal: AbortSignalLike = {
      aborted: false,
      reason: undefined,
      addEventListener: () => {
        throw new Error("attach failed");
      },
      removeEventListener: () => undefined,
    };

    await expect(pool.findWords(WordMatcher.of("a"), ["ba"], { signal })).rejects.toThrow(
      "attach failed"
    );

    const result = await pool.findWords(WordMatcher.of("a"), ["ba"]);

    expect(result[0]).toStrictEqual([...WordMatcher.of("a").matches("ba")]);
    expect(postedJobs.size).toBe(1);
  });

  it("settles a job when signal registration closes the pool, preferring abort reasons", async () => {
    const unhandled = await collectUnhandled(async () => {
      let created = 0;
      let listeners = 0;

      const closingPool = track(
        createPool({
          threads: 1,
          createWorker: () => {
            created += 1;

            return createInProcessWorker();
          },
        })
      );

      const closingSignal: AbortSignalLike = {
        aborted: false,
        reason: undefined,
        addEventListener: () => {
          listeners += 1;
          closingPool.close();
        },
        removeEventListener: () => {
          listeners -= 1;
        },
      };

      const closed = await settleAll([
        closingPool.findWords(WordMatcher.of("a"), ["ba"], { signal: closingSignal }),
      ]);

      expect(String(settledRejection(closed[0]))).toMatch(/closed/u);
      expect(created).toBe(0);
      expect(listeners).toBe(0);

      const reason = { cancelled: "during registration" };
      let aborted = false;
      let currentReason: unknown = undefined;
      let abortListeners = 0;
      let abortCreated = 0;

      const abortingPool = track(
        createPool({
          threads: 1,
          createWorker: () => {
            abortCreated += 1;

            return createInProcessWorker();
          },
        })
      );

      const abortingSignal: AbortSignalLike = {
        get aborted() {
          return aborted;
        },
        get reason() {
          return currentReason;
        },
        addEventListener: (_type, listener) => {
          abortListeners += 1;
          abortingPool.close();
          aborted = true;
          currentReason = reason;
          listener();
        },
        removeEventListener: () => {
          abortListeners -= 1;
        },
      };

      const abortResults = await settleAll([
        abortingPool.findWords(WordMatcher.of("a"), ["ba"], { signal: abortingSignal }),
      ]);

      expect(settledRejection(abortResults[0])).toBe(reason);
      expect(abortCreated).toBe(0);
      expect(abortListeners).toBe(0);

      const healthy = track(inProcessPool(1));
      const product = await healthy.multiply(Matrix.from([[4]]), Matrix.from([[5]]));

      expect(product.get(0, 0)).toBe(20);
      await expect(healthy.findWords(WordMatcher.of("a"), ["ba"])).resolves.toStrictEqual([
        Object.freeze([...WordMatcher.of("a").matches("ba")]),
      ]);
    });

    expect(unhandled).toStrictEqual([]);
  });

  it("settles a job when a worker breaks during signal registration and keeps other pools usable", async () => {
    const unhandled = await collectUnhandled(async () => {
      let breakWorker: (reason: unknown) => void = () => undefined;

      const brokenPool = track(
        createPool({
          threads: 1,
          createWorker: () => {
            const base = fakeWorker({
              respond: (part) => ({
                message: makeFrame(part.kind, part.job, part.part, {
                  ints: [],
                  floats: [new Float64Array([6])],
                  texts: [],
                }),
              }),
            });

            return {
              ...base,
              on: (type, listener) => {
                if (type === "error") {
                  breakWorker = listener;
                }

                base.on?.(type, listener);
              },
            };
          },
        })
      );

      const warm = await brokenPool.multiply(Matrix.from([[2]]), Matrix.from([[3]]));

      expect(warm.get(0, 0)).toBe(6);

      let listeners = 0;

      const breakingSignal: AbortSignalLike = {
        aborted: false,
        reason: undefined,
        addEventListener: () => {
          listeners += 1;
          breakWorker(new Error("worker broke during registration"));
        },
        removeEventListener: () => {
          listeners -= 1;
        },
      };

      const broken = await settleAll([
        brokenPool.findWords(WordMatcher.of("a"), ["ba"], { signal: breakingSignal }),
      ]);

      expect(String(settledRejection(broken[0]))).toMatch(/worker broke during registration/u);
      expect(listeners).toBe(0);

      const healthy = track(inProcessPool(1));
      const product = await healthy.multiply(Matrix.from([[3]]), Matrix.from([[4]]));

      expect(product.get(0, 0)).toBe(12);
      await expect(healthy.findWords(WordMatcher.of("a"), ["ba"])).resolves.toStrictEqual([
        Object.freeze([...WordMatcher.of("a").matches("ba")]),
      ]);
    });

    expect(unhandled).toStrictEqual([]);
  });

  it("ignores aborts after settlement and keeps the pool usable after close or abort", async () => {
    const controller = new AbortController();
    const pool = inProcessPool(1);

    const settled = pool.multiply(Matrix.from([[2]]), Matrix.from([[3]]), {
      signal: controller.signal,
    });

    const product = await settled;

    expect(product.get(0, 0)).toBe(6);

    controller.abort("late");

    await expect(settled).resolves.toBe(product);

    const afterSettle = await pool.multiply(Matrix.from([[2]]), Matrix.from([[3]]));

    expect(afterSettle.get(0, 0)).toBe(6);

    const aborting = countingSignal();
    const started = Promise.withResolvers<void>();

    const abortPool = track(
      createPool({
        threads: 1,
        createWorker: () => fakeWorker({ onMessage: () => started.resolve() }),
      })
    );

    const running = abortPool.findWords(WordMatcher.of("a"), ["a"], {
      signal: aborting.signal,
    });

    await started.promise;
    aborting.abort("stop");

    await expect(running).rejects.toBe("stop");
    expect(aborting.listeners()).toBe(0);
    expect(() => abortPool.close()).not.toThrow();
    expect(() => abortPool.close()).not.toThrow();
    await expect(abortPool.findWords(WordMatcher.of("a"), ["a"])).rejects.toThrow(/closed/u);
  });

  it("prefers an already aborted signal over a closed or failed pool", async () => {
    const reason = { cancelled: "before closed" };
    const controller = new AbortController();
    controller.abort(reason);
    const closedPool = inProcessPool(1);

    closedPool.close();

    await expect(closedPool.multiply(Matrix.from([[1]]), Matrix.from([[2]]))).rejects.toThrow(
      /closed/u
    );
    await expect(
      closedPool.multiply(Matrix.from([[1]]), Matrix.from([[2]]), { signal: controller.signal })
    ).rejects.toBe(reason);

    const failedPool = track(
      createPool({
        threads: 1,
        createWorker: () => {
          throw new Error("no worker here");
        },
      })
    );

    await expect(failedPool.multiply(Matrix.from([[1]]), Matrix.from([[2]]))).rejects.toThrow(
      /no worker here/u
    );
    await expect(failedPool.multiply(Matrix.from([[1]]), Matrix.from([[2]]))).rejects.toThrow(
      /no worker here/u
    );
    await expect(
      failedPool.multiply(Matrix.from([[1]]), Matrix.from([[2]]), { signal: controller.signal })
    ).rejects.toBe(reason);
  });

  it("closes open jobs and rejects later jobs", async () => {
    const started = Promise.withResolvers<void>();

    const pool = track(
      createPool({
        threads: 1,
        createWorker: () => fakeWorker({ onMessage: () => started.resolve() }),
      })
    );

    const job = pool.multiply(Matrix.from([[1]]), Matrix.from([[2]]));
    await started.promise;
    pool.close();

    await expect(job).rejects.toThrow(/closed/u);
    await expect(pool.multiply(Matrix.from([[1]]), Matrix.from([[2]]))).rejects.toThrow(/closed/u);

    const disposed = track(inProcessPool(1));

    expect(disposed[Symbol.dispose]).toBeTypeOf("function");

    disposed[Symbol.dispose]();

    await expect(disposed.findWords(WordMatcher.of("a"), ["a"])).rejects.toThrow(/closed/u);
  });

  it("fails all open jobs and removes abort listeners when a worker send throws", async () => {
    const unhandled = await collectUnhandled(async () => {
      const left = Matrix.from([[2]]);
      const right = Matrix.from([[3]]);
      const warmResults: number[] = [];

      for (const warm of [false, true]) {
        for (const failure of ["shared", "part"] as const) {
          let failing = !warm;
          const signals = [countingSignal(), countingSignal(), countingSignal()];

          const pool = track(
            createPool({
              threads: 1,
              createWorker: () => {
                const base = fakeWorker({
                  respond: (part) => ({
                    message: makeFrame(part.kind, part.job, part.part, {
                      ints: [],
                      floats: [new Float64Array([6])],
                      texts: [],
                    }),
                  }),
                });

                return {
                  ...base,
                  postMessage: (message, transfer) => {
                    const frame = parseFrame(message);

                    if (failing && (failure === "shared" ? frame.part < 0 : frame.part >= 0)) {
                      throw new Error("send failed");
                    }

                    base.postMessage(message, transfer);
                  },
                };
              },
            })
          );

          if (warm) {
            const first = await pool.multiply(left, right);

            warmResults.push(first.get(0, 0));
            failing = true;
          }

          const jobs = signals.map(
            async (entry) => await pool.multiply(left, right, { signal: entry.signal })
          );

          const results = await settleAll(jobs);

          const reasons = results.map((result) => {
            expect(result.status).toBe("rejected");

            if (result.status !== "rejected") {
              throw new Error("Expected every job to reject");
            }

            expect(String(result.reason)).toMatch(/send failed/u);

            return result.reason;
          });

          for (const signal of signals) {
            expect(signal.listeners()).toBe(0);
          }

          expect(new Set(reasons).size).toBe(1);
          await expect(pool.multiply(left, right)).rejects.toBe(reasons[0]);
        }
      }

      expect(warmResults).toStrictEqual([6, 6]);
    });

    expect(unhandled).toStrictEqual([]);
  });

  it("terminates every worker when one terminate throws", async () => {
    const stopped: number[] = [];
    const disposed: number[] = [];
    let created = 0;

    const pool = track(
      createPool({
        threads: 2,
        createWorker: () => {
          const id = created;

          created += 1;

          return {
            postMessage: () => undefined,
            on: () => undefined,
            off: () => {
              disposed.push(id);
            },
            terminate: () => {
              stopped.push(id);

              if (id === 0) {
                throw new Error("stop threw");
              }
            },
          };
        },
      })
    );

    const signal = countingSignal();
    const job = pool.findWords(WordMatcher.of("x"), ["y"], { signal: signal.signal });

    expect(() => pool.close()).not.toThrow();
    expect(() => pool[Symbol.dispose]()).not.toThrow();
    await expect(job).rejects.toThrow(/closed/u);
    expect(signal.listeners()).toBe(0);
    expect(new Set(disposed)).toStrictEqual(new Set([0, 1]));
    expect(new Set(stopped)).toStrictEqual(new Set([0, 1]));
  });

  it("terminates every worker without an unhandled rejection when one terminate rejects", async () => {
    const unhandled = await collectUnhandled(async () => {
      const stopped: number[] = [];
      let started = 0;

      const pool = track(
        createPool({
          threads: 2,
          createWorker: () => {
            const id = started;

            started += 1;

            return {
              postMessage: () => undefined,
              on: () => undefined,
              off: () => undefined,
              terminate: async () => {
                stopped.push(id);
                await Promise.resolve();

                if (id === 0) {
                  throw new Error("stop rejected");
                }

                return 0;
              },
            };
          },
        })
      );

      const signal = countingSignal();
      const job = pool.findWords(WordMatcher.of("x"), ["y"], { signal: signal.signal });

      expect(() => pool.close()).not.toThrow();
      expect(() => pool[Symbol.dispose]()).not.toThrow();
      await expect(job).rejects.toThrow(/closed/u);
      expect(signal.listeners()).toBe(0);
      expect(stopped).toHaveLength(2);
    });

    expect(unhandled).toStrictEqual([]);
  });

  it("continues cleanup of other workers when listener removal throws", async () => {
    const unhandled = await collectUnhandled(async () => {
      const disposed: number[] = [];
      const stopped: number[] = [];
      let created = 0;

      const pool = track(
        createPool({
          threads: 2,
          createWorker: () => {
            const id = created;

            created += 1;

            return {
              postMessage: () => undefined,
              on: () => undefined,
              off: () => {
                disposed.push(id);

                if (id === 0) {
                  throw new Error("off failed");
                }
              },
              terminate: () => {
                stopped.push(id);
              },
            };
          },
        })
      );

      const signal = countingSignal();
      const job = pool.findWords(WordMatcher.of("x"), ["y"], { signal: signal.signal });

      expect(() => pool.close()).not.toThrow();
      expect(() => pool[Symbol.dispose]()).not.toThrow();
      await expect(job).rejects.toThrow(/closed/u);
      expect(signal.listeners()).toBe(0);
      expect(new Set(disposed)).toStrictEqual(new Set([0, 1]));
      expect(new Set(stopped)).toStrictEqual(new Set([0, 1]));
    });

    expect(unhandled).toStrictEqual([]);
  });

  it("fails open jobs when a broken worker cannot remove its listeners", async () => {
    const listeners = new Map<string, (event: unknown) => void>();

    const pool = track(
      createPool({
        threads: 1,
        createWorker: () => ({
          postMessage: () => undefined,
          on: (type, listener) => {
            listeners.set(type, listener);
          },
          off: () => {
            throw new Error("off failed");
          },
        }),
      })
    );

    const job = pool.findWords(WordMatcher.of("x"), ["y"]);

    listeners.get("error")?.(new Error("worker broke"));

    await expect(job).rejects.toThrow(/worker broke/u);
  });

  it("handles failing termination when the pool closes during startup", async () => {
    const unhandled = await collectUnhandled(async () => {
      for (const mode of ["reject", "throw"] as const) {
        let stopped = 0;
        const holder: { pool?: ParallelPool } = {};

        const pool = track(
          createPool({
            threads: 1,
            createWorker: () => {
              holder.pool?.close();

              const terminate =
                mode === "reject"
                  ? async (): Promise<number> => {
                      stopped += 1;
                      await Promise.resolve();

                      throw new Error("startup rejected");
                    }
                  : (): void => {
                      stopped += 1;

                      throw new Error("startup threw");
                    };

              return {
                postMessage: () => undefined,
                on: () => undefined,
                off: () => undefined,
                terminate,
              };
            },
          })
        );

        holder.pool = pool;

        const signal = countingSignal();
        const job = pool.findWords(WordMatcher.of("x"), ["y"], { signal: signal.signal });

        await expect(job).rejects.toThrow(/closed/u);
        expect(signal.listeners()).toBe(0);
        expect(stopped).toBe(1);
      }
    });

    expect(unhandled).toStrictEqual([]);
  });

  it("rejects bad thread counts at runtime and compile time", () => {
    const negative = 0 - 1;
    const fractional = 1 / 2;

    expect(() => createPool({ threads: negative })).toThrow(RangeError);
    expect(() => createPool({ threads: fractional })).toThrow(RangeError);
    expect(() => createPool({ threads: Number.NaN })).toThrow(RangeError);
    expect(() => createPool({ threads: Number.POSITIVE_INFINITY })).toThrow(RangeError);

    const invalidThreads = (): void => {
      // @ts-expect-error -- A negative thread count is rejected
      void createPool({ threads: -1 });
      // @ts-expect-error -- A fractional thread count is rejected
      void createPool({ threads: 1.5 });
    };

    expect(invalidThreads).toBeTypeOf("function");
  });

  it("rejects garbage results for every checked field", async () => {
    const matrix = async (reply: (part: Frame) => unknown): Promise<void> => {
      const pool = track(
        createPool({
          threads: 1,
          createWorker: () => fakeWorker({ respond: (part) => ({ message: reply(part) }) }),
        })
      );

      await expect(pool.multiply(Matrix.from([[1]]), Matrix.from([[2]]))).rejects.toThrow(Error);
    };

    const graph = async (reply: (part: Frame) => unknown): Promise<void> => {
      const pool = track(
        createPool({
          threads: 1,
          createWorker: () => fakeWorker({ respond: (part) => ({ message: reply(part) }) }),
        })
      );

      await expect(pool.allDistances(Graph.from({ a: ["b"], b: [] }))).rejects.toThrow(Error);
    };

    const words = async (reply: (part: Frame) => unknown): Promise<void> => {
      const pool = track(
        createPool({
          threads: 1,
          createWorker: () => fakeWorker({ respond: (part) => ({ message: reply(part) }) }),
        })
      );

      await expect(pool.findWords(WordMatcher.of("a"), ["a"])).rejects.toThrow(Error);
    };

    const nearest = async (reply: (part: Frame) => unknown): Promise<void> => {
      const pool = track(
        createPool({
          threads: 1,
          createWorker: () => fakeWorker({ respond: (part) => ({ message: reply(part) }) }),
        })
      );

      await expect(pool.nearest(KdTree.from([[[0], "a"]]), [[0]], 1)).rejects.toThrow(Error);
    };

    const replyFrame = (
      part: Frame,
      kind: string,
      ints: readonly unknown[],
      floats: readonly unknown[],
      texts: readonly unknown[] = []
    ): Record<string, unknown> => ({
      protocol: PARALLEL_PROTOCOL,
      version: PARALLEL_VERSION,
      kind,
      job: part.job,
      part: part.part,
      ints,
      floats,
      texts,
    });

    await matrix(() => "garbage");
    await matrix((part) => ({
      ...replyFrame(part, "matrix", [], [new Float64Array(1)]),
      protocol: "wrong",
    }));
    await matrix((part) => ({
      ...replyFrame(part, "matrix", [], [new Float64Array(1)]),
      version: "9.9.9",
    }));
    await matrix((part) =>
      replyFrame({ ...part, part: part.part + 50 }, "matrix", [], [new Float64Array(1)])
    );
    await matrix((part) => replyFrame(part, "graph", [], [new Float64Array(1)]));
    await matrix((part) => replyFrame(part, "matrix", [], [new Int32Array(1)]));
    await matrix((part) => replyFrame(part, "matrix", [new Int32Array(0)], [new Float64Array(1)]));
    await matrix((part) => replyFrame(part, "matrix", [], []));
    await matrix((part) => replyFrame(part, "matrix", [], [new Float64Array(2)]));
    await matrix((part) => replyFrame(part, "matrix", [], [new Float64Array(0)]));

    await graph((part) => replyFrame(part, "graph", [], [new Float64Array(2).fill(Number.NaN)]));
    await graph((part) => replyFrame(part, "graph", [], [new Float64Array(1)]));
    await graph((part) => replyFrame(part, "graph", [], [new Int32Array(4)]));
    await graph((part) => replyFrame(part, "graph", [new Int32Array(0)], [new Float64Array(2)]));
    await graph((part) => replyFrame(part, "words", [], [new Float64Array(2)]));

    await words((part) => replyFrame(part, "words", [new Int32Array(1)], []));
    await words((part) => replyFrame(part, "words", [new Int32Array(2), new Int32Array(0)], []));
    await words((part) => replyFrame(part, "words", [new Int32Array([1]), new Int32Array(0)], []));
    await words((part) =>
      replyFrame(part, "words", [new Int32Array([1]), new Int32Array([0, 5, 0])], [])
    );
    await words((part) =>
      replyFrame(part, "words", [new Int32Array([1]), new Int32Array([1, 0, 0])], [])
    );
    await words((part) =>
      replyFrame(part, "words", [new Int32Array([1]), new Int32Array([0, 0, 5])], [])
    );
    await words((part) => replyFrame(part, "words", [new Int32Array([-1]), new Int32Array(0)], []));
    await words((part) =>
      replyFrame(part, "words", [new Int32Array([1]), new Float64Array(3)], [])
    );
    await words((part) =>
      replyFrame(part, "words", [new Int32Array([1]), new Int32Array(0)], [new Float64Array(1)])
    );

    await nearest((part) => replyFrame(part, "nearest", [new Int32Array(1)], []));
    await nearest((part) =>
      replyFrame(
        part,
        "nearest",
        [new Int32Array([1, 0]), new Int32Array(0)],
        [new Float64Array(0)]
      )
    );
    await nearest((part) =>
      replyFrame(
        part,
        "nearest",
        [new Int32Array([1]), new Int32Array([0])],
        [new Float64Array([Number.NaN])]
      )
    );
    await nearest((part) =>
      replyFrame(
        part,
        "nearest",
        [new Int32Array([1]), new Int32Array([3])],
        [new Float64Array([1])]
      )
    );
    await nearest((part) =>
      replyFrame(
        part,
        "nearest",
        [new Int32Array([1]), new Int32Array([0])],
        [new Float64Array([-1])]
      )
    );
    await nearest((part) =>
      replyFrame(
        part,
        "nearest",
        [new Int32Array([0]), new Int32Array([0])],
        [new Float64Array([1])]
      )
    );
    await nearest((part) =>
      replyFrame(
        part,
        "nearest",
        [new Int32Array([1]), new Int32Array([0, 1])],
        [new Float64Array([1, 2])]
      )
    );
    await nearest((part) =>
      replyFrame(part, "nearest", [new Float64Array(1), new Int32Array(0)], [new Float64Array(0)])
    );
    await nearest((part) =>
      replyFrame(part, "nearest", [new Int32Array([1]), new Int32Array([0])], [new Float64Array(2)])
    );
  });

  it("rejects replies that do not match their own part size", async () => {
    const reply = (
      part: Frame,
      ints: readonly unknown[],
      floats: readonly unknown[],
      texts: readonly unknown[] = []
    ): Record<string, unknown> => ({
      protocol: PARALLEL_PROTOCOL,
      version: PARALLEL_VERSION,
      kind: part.kind,
      job: part.job,
      part: part.part,
      ints,
      floats,
      texts,
    });

    const check = async (
      job: (pool: ParallelPool) => Promise<unknown>,
      build: (part: Frame, size: number) => Record<string, unknown>
    ): Promise<void> => {
      for (const sizes of [
        [3, 1],
        [1, 3],
      ]) {
        let call = 0;

        const pool = track(
          createPool({
            threads: 1,
            createWorker: () =>
              fakeWorker({
                respond: (part) => {
                  const size = sizes[call] ?? 0;
                  call += 1;

                  return { message: build(part, size) };
                },
              }),
          })
        );

        await expect(job(pool)).rejects.toThrow(Error);
      }
    };

    await check(
      async (pool) => await pool.multiply(Matrix.from([[1], [2], [3], [4]]), Matrix.from([[1]])),
      (part, size) => reply(part, [], [new Float64Array(size)])
    );
    await check(
      async (pool) => await pool.allDistances(Graph.from({ a: [], b: [], c: [], d: [] })),
      (part, size) => reply(part, [], [new Float64Array(size)])
    );
    await check(
      async (pool) => await pool.findWords(WordMatcher.of("a"), ["b", "b", "b", "b"]),
      (part, size) => reply(part, [new Int32Array(size), new Int32Array(0)], [])
    );
    await check(
      async (pool) => await pool.nearest(KdTree.from([[[0], "a"]]), [[0], [0], [0], [0]], 1),
      (part, size) =>
        reply(
          part,
          [new Int32Array(size).fill(1), new Int32Array(size)],
          [new Float64Array(size).fill(1)]
        )
    );
  });

  it("rejects another protocol version and workers that cannot start", async () => {
    const versionPool = track(
      createPool({
        threads: 1,
        createWorker: () =>
          fakeWorker({
            hello: { ...makeFrame("hello", 0, 0), version: "0.0.0-other" },
          }),
      })
    );

    await expect(versionPool.findWords(WordMatcher.of("a"), ["a"])).rejects.toThrow(/version/u);
    await expect(versionPool.findWords(WordMatcher.of("a"), ["a"])).rejects.toThrow(/version/u);

    const startPool = track(
      createPool({
        threads: 1,
        createWorker: () => {
          throw new Error("no worker here");
        },
      })
    );

    await expect(startPool.multiply(Matrix.from([[1]]), Matrix.from([[2]]))).rejects.toThrow(
      /no worker here.*createWorker/u
    );
    await expect(startPool.multiply(Matrix.from([[1]]), Matrix.from([[2]]))).rejects.toThrow(
      /createWorker/u
    );

    const errorPool = track(
      createPool({
        threads: 1,
        createWorker: () => ({
          postMessage: () => undefined,
          on: (type, listener) => {
            if (type === "error") {
              queueMicrotask(() => {
                listener(new Error("worker lost"));
              });
            }
          },
          off: () => undefined,
        }),
      })
    );

    await expect(errorPool.multiply(Matrix.from([[1]]), Matrix.from([[2]]))).rejects.toThrow(
      /worker lost.*createWorker/u
    );
  });

  it("refuses malformed greeting and idle garbage", async () => {
    const badHello = track(
      createPool({
        threads: 1,
        createWorker: () =>
          fakeWorker({ hello: { ...makeFrame("hello", 0, 0), protocol: "other" } }),
      })
    );

    await expect(badHello.findWords(WordMatcher.of("a"), ["a"])).rejects.toThrow(/protocol/u);

    const helloFirst = track(
      createPool({
        threads: 1,
        createWorker: () =>
          fakeWorker({
            hello: makeFrame("error", 0, 0, { ints: [], floats: [], texts: ["x"] }),
          }),
      })
    );

    await expect(helloFirst.findWords(WordMatcher.of("a"), ["a"])).rejects.toThrow(/greet/u);
  });
});

describe("parallel protocol and validation", () => {
  it("parses a frame and rejects every malformed field", () => {
    const valid = makeFrame("matrix", 1, 2, {
      ints: [new Int32Array([1, 2])],
      floats: [new Float64Array([3.5])],
      texts: ["word"],
    });

    expect(parseFrame(valid)).toStrictEqual(valid);
    expect(parseFrame(makeFrame("hello", 0, 0)).kind).toBe("hello");
    expect(parseFrame(makeFrame("error", 1, 2, { ints: [], floats: [], texts: ["x"] })).kind).toBe(
      "error"
    );

    const invalid: unknown[] = [
      null,
      "x",
      [],
      {},
      { ...valid, protocol: "other" },
      { ...valid, protocol: 1 },
      { ...valid, version: "other" },
      { ...valid, version: 1 },
      { ...valid, kind: "" },
      { ...valid, kind: 1 },
      { ...valid, job: -1 },
      { ...valid, job: 1.5 },
      { ...valid, part: -2 },
      { ...valid, part: "0" },
      { ...valid, ints: "x" },
      { ...valid, ints: [new Float64Array(1)] },
      { ...valid, floats: "x" },
      { ...valid, floats: [new Int32Array(1)] },
      { ...valid, texts: "x" },
      { ...valid, texts: [1] },
    ];

    for (const value of invalid) {
      expect(() => parseFrame(value)).toThrow(Error);
    }

    const inherited = Object.setPrototypeOf({ protocol: PARALLEL_PROTOCOL }, valid);

    expect(() => parseFrame(inherited)).toThrow(Error);
  });

  it("covers protocol helpers and worker port resolution", () => {
    const onCalls: string[] = [];

    const onPort: EventPort = {
      postMessage: () => undefined,
      on: (type) => {
        onCalls.push(type);
      },
      off: () => undefined,
    };

    const noop = (): void => undefined;
    listen(onPort, { message: noop, error: noop });
    listen(onPort, { message: noop });

    expect(onCalls).toStrictEqual(["message", "error", "message"]);

    const events: unknown[] = [];
    const addListeners: ((event: unknown) => void)[] = [];

    const addPort: EventPort = {
      postMessage: () => undefined,
      addEventListener: (type, next) => {
        if (type === "message" || type === "error") {
          addListeners.push(next);
        }
      },
      removeEventListener: () => undefined,
    };

    listen(addPort, {
      message: (data) => {
        events.push(data);
      },
      error: (reason) => {
        events.push(reason);
      },
    });
    listen(addPort, { message: noop });

    expect(addListeners).toHaveLength(3);

    const [messageListener, errorListener, secondMessage] = addListeners;
    messageListener?.({ data: 1 });
    messageListener?.(2);
    errorListener?.({ message: "bad" });

    expect(secondMessage).toBeTypeOf("function");

    expect(events).toStrictEqual([1, 2, { message: "bad" }]);
    expect(() => listen({ postMessage: noop }, { message: noop })).toThrow(Error);

    expect(describeError(new Error("e"))).toBe("e");
    expect(describeError("s")).toBe("s");
    expect(describeError({ message: "m" })).toBe("m");
    expect(describeError({ message: 1 })).toBe("[object Object]");
    expect(describeError(7)).toBe("7");

    const selfPort: EventPort = { postMessage: noop };
    const parentPort: EventPort = { postMessage: noop };

    expect(
      workerPort({ process: { getBuiltinModule: () => ({ parentPort }) }, self: selfPort })
    ).toBe(parentPort);
    expect(
      workerPort({ process: { getBuiltinModule: () => ({ parentPort: null }) }, self: selfPort })
    ).toBe(selfPort);
    expect(workerPort({ self: selfPort })).toBe(selfPort);
    expect(workerPort({})).toBeUndefined();
  });

  it("describes a worker error event without a message", () => {
    expect(describeError({ type: "error" })).toBe("the worker file could not be loaded");
  });

  it("removes listeners when disposed and rejects missing frame entries", () => {
    const noop = (): void => undefined;
    const added = new Map<string, number>();
    const removed = new Map<string, number>();

    const port: EventPort = {
      postMessage: noop,
      addEventListener: (type) => {
        added.set(type, (added.get(type) ?? 0) + 1);
      },
      removeEventListener: (type) => {
        removed.set(type, (removed.get(type) ?? 0) + 1);
      },
    };

    const cleanup = listen(port, { message: noop, error: noop, exit: noop, messageerror: noop });

    expect([...added.keys()]).toStrictEqual(["message", "error", "messageerror"]);
    expect([...added.values()]).toStrictEqual([1, 1, 1]);

    cleanup();

    expect([...removed.keys()]).toStrictEqual(["message", "error", "messageerror"]);
    expect([...removed.values()]).toStrictEqual([1, 1, 1]);

    const onTypes: string[] = [];
    const offTypes: string[] = [];

    const onPort: EventPort = {
      postMessage: noop,
      on: (type) => {
        onTypes.push(type);
      },
      off: (type) => {
        offTypes.push(type);
      },
    };

    const cleanupOn = listen(onPort, {
      message: noop,
      error: noop,
      exit: noop,
      messageerror: noop,
    });

    expect(onTypes).toStrictEqual(["message", "error", "exit", "messageerror"]);

    cleanupOn();

    expect(offTypes).toStrictEqual(["message", "error", "exit", "messageerror"]);

    expect(() => at(new Int32Array(0), 0)).toThrow("Missing typed array element");
  });

  it("rejects invalid worker parts and missing count validation", async () => {
    const capture: { listener?: (value: unknown) => void } = {};
    const posted: unknown[] = [];

    const port: EventPort = {
      postMessage: (message) => {
        posted.push(message);
      },
      on: (type, next) => {
        if (type === "message") {
          capture.listener = next;
        }
      },
      off: () => undefined,
    };

    attachWorker(port);

    expect(posted).toHaveLength(1);

    const send = capture.listener;

    expect(send).toBeDefined();

    expect(() => send?.("bad")).toThrow(Error);

    const pool = inProcessPool(1);
    const badLeft: Matrix = Matrix.zeros(2, 3);
    const badRight: Matrix = Matrix.zeros(4, 2);

    await expect(pool.multiply(badLeft, badRight)).rejects.toThrow(RangeError);

    const dynamicTree: KdTree<readonly number[], string> = KdTree.from([[[0], "a"]]);
    const negative = 0 - 1;
    const fractional = 1 / 2;

    await expect(pool.nearest(dynamicTree, [[0]], negative)).rejects.toThrow(RangeError);
    await expect(pool.nearest(dynamicTree, [[0]], fractional)).rejects.toThrow(RangeError);
    await expect(pool.nearest(dynamicTree, [[0, 0]], 1)).rejects.toThrow(RangeError);
    await expect(pool.nearest(dynamicTree, [[]], 1)).rejects.toThrow(RangeError);
    await expect(pool.nearest(dynamicTree, [[Number.NaN]], 1)).rejects.toThrow(RangeError);
    await expect(pool.nearest(dynamicTree, [[Number.POSITIVE_INFINITY]], 1)).rejects.toThrow(
      RangeError
    );

    const empty = Graph.from({});
    const emptyTable = await pool.allDistances(empty);

    expect(emptyTable.vertices).toStrictEqual([]);

    const defaultPool = track(createPool());

    expect(defaultPool).toBeDefined();
  });

  it("fails the job and pool when unref throws at the first or last part, warm or cold", async () => {
    const responses = (part: Frame): FakeOutcome => ({
      message: makeFrame(part.kind, part.job, part.part, {
        ints: [new Int32Array([0]), new Int32Array([])],
        floats: [],
        texts: [],
      }),
    });

    for (const warm of [false, true]) {
      for (const partNumber of [1, 2] as const) {
        const unhandled = await collectUnhandled(async () => {
          let unrefCalls = 0;
          let throwAt = Number.POSITIVE_INFINITY;
          let stopped = 0;

          const pool = track(
            createPool({
              threads: 1,
              createWorker: () => {
                const base = fakeWorker({ respond: responses });

                return {
                  ...base,
                  unref: () => {
                    unrefCalls += 1;

                    if (unrefCalls === throwAt) {
                      throw new Error("unref failed");
                    }
                  },
                  terminate: () => {
                    stopped += 1;
                    void base.terminate?.();
                  },
                };
              },
            })
          );

          const texts = ["aa", "bb"];

          if (warm) {
            await pool.findWords(WordMatcher.of("x"), texts);
            unrefCalls = 0;
          }

          throwAt = partNumber;
          const results = await settleAll([pool.findWords(WordMatcher.of("x"), texts)]);

          expect(results[0]?.status).toBe("rejected");
          expect(String(settledRejection(results[0]))).toMatch(/unref failed/u);
          expect(stopped).toBe(1);
          await expect(pool.findWords(WordMatcher.of("x"), texts)).rejects.toThrow(/unref failed/u);
          expect(unrefCalls).toBeGreaterThanOrEqual(partNumber);
        });

        expect(unhandled).toStrictEqual([]);
      }
    }
  });

  it("tracks refs, idle garbage and multi-part failure cleanup", async () => {
    let refs = 0;
    let unrefs = 0;

    const trackedPool = track(
      createPool({
        threads: 1,
        createWorker: () => {
          const base = createInProcessWorker();

          return {
            ...base,
            ref: () => {
              refs += 1;
            },
            unref: () => {
              unrefs += 1;
            },
          };
        },
      })
    );

    await trackedPool.multiply(Matrix.from([[2]]), Matrix.from([[3]]));

    expect(refs).toBeGreaterThan(0);
    expect(unrefs).toBeGreaterThan(0);

    const multiPool = track(
      createPool({
        threads: 1,
        createWorker: () => filteringWorker("matrix"),
      })
    );

    await expect(multiPool.multiply(Matrix.from([[1], [2]]), Matrix.from([[3]]))).rejects.toThrow(
      /job exploded/
    );

    const after = await multiPool.findWords(WordMatcher.of("a"), ["a"]);

    expect(after[0]?.[0]?.word).toBe("a");

    const syncErrorPool = track(
      createPool({
        threads: 2,
        createWorker: () => ({
          postMessage: () => undefined,
          on: (type, next) => {
            if (type === "error") {
              return next(new Error("sync failure"));
            }

            return undefined;
          },
          off: () => undefined,
        }),
      })
    );

    await expect(syncErrorPool.findWords(WordMatcher.of("a"), ["a"])).rejects.toThrow(
      /sync failure.*createWorker/u
    );
  });

  it("rejects closed pools on local and threaded jobs with default cutoffs", async () => {
    matrixJob.limit.value = DEFAULTS.matrix;
    graphJob.limit.value = DEFAULTS.graph;
    wordsJob.limit.value = DEFAULTS.words;
    nearestJob.limit.value = DEFAULTS.points;
    let created = 0;

    const pool = track(
      createPool({
        threads: 1,
        createWorker: () => {
          created += 1;

          return createInProcessWorker();
        },
      })
    );

    const tree = KdTree.from([[[0], "a"]]);

    pool.close();

    await expect(pool.multiply(Matrix.from([[1]]), Matrix.from([[2]]))).rejects.toThrow(/closed/u);
    await expect(pool.allDistances(Graph.from({ a: [] }))).rejects.toThrow(/closed/u);
    await expect(pool.findWords(WordMatcher.of("a"), ["a"])).rejects.toThrow(/closed/u);
    await expect(pool.nearest(tree, [[0]], 1)).rejects.toThrow(/closed/u);
    expect(created).toBe(0);

    let failedCreated = 0;

    const failed = track(
      createPool({
        threads: 1,
        createWorker: () => {
          failedCreated += 1;

          throw new Error("worker down");
        },
      })
    );

    await expect(
      failed.findWords(WordMatcher.of("a"), ["a".repeat(DEFAULTS.words + 1)])
    ).rejects.toThrow(/worker down/u);
    await expect(failed.multiply(Matrix.from([[1]]), Matrix.from([[2]]))).rejects.toThrow(
      /worker down/u
    );
    expect(failedCreated).toBe(1);
  });

  it("does not start workers when a graph weight closes the pool", async () => {
    graphJob.limit.value = DEFAULTS.graph;
    const adjacency: Record<string, string[]> = {};

    for (let index = 0; index < 1600; index += 1) {
      adjacency[String(index)] = [String(index)];
    }

    let created = 0;

    const pool = track(
      createPool({
        threads: 1,
        createWorker: () => {
          created += 1;

          return createInProcessWorker();
        },
      })
    );

    await expect(
      pool.allDistances(Graph.from(adjacency), () => {
        pool.close();

        return 1;
      })
    ).rejects.toThrow(/closed/u);
    expect(created).toBe(0);
  });

  it("fails the pool on messageerror and removes worker listeners on disposal", async () => {
    const listeners = new Map<string, Set<Listener>>();
    let offCalls = 0;

    const worker: WorkerLike = {
      postMessage: (message) => {
        const frame = parseFrame(message);

        if (frame.part >= 0) {
          queueMicrotask(() => {
            for (const listener of listeners.get("messageerror") ?? []) {
              listener(new Error("bad message"));
            }
          });
        }
      },
      on: (type, listener) => {
        const set = listeners.get(type) ?? new Set<Listener>();

        set.add(listener);
        listeners.set(type, set);

        if (type === "message") {
          queueMicrotask(() => {
            listener(makeFrame("hello", 0, 0));
          });
        }
      },
      off: (type, listener) => {
        offCalls += 1;
        listeners.get(type)?.delete(listener);
      },
      terminate: () => undefined,
    };

    const pool = track(createPool({ threads: 1, createWorker: () => worker }));

    await expect(pool.findWords(WordMatcher.of("a"), ["a"])).rejects.toThrow(
      /could not be deserialized/u
    );
    expect(offCalls).toBeGreaterThan(0);

    for (const set of listeners.values()) {
      expect(set.size).toBe(0);
    }

    const closing = new Map<string, Set<Listener>>();

    const closingWorker: WorkerLike = {
      postMessage: () => undefined,
      on: (type, listener) => {
        const set = closing.get(type) ?? new Set<Listener>();

        set.add(listener);
        closing.set(type, set);
      },
      off: (type, listener) => {
        closing.get(type)?.delete(listener);
      },
      terminate: () => undefined,
    };

    const closingPool = track(createPool({ threads: 1, createWorker: () => closingWorker }));
    const pending = closingPool.findWords(WordMatcher.of("a"), ["a"]);

    closingPool.close();

    await expect(pending).rejects.toThrow(/closed/u);

    for (const set of closing.values()) {
      expect(set.size).toBe(0);
    }
  });

  it("uses dispatch snapshots when joins run after caller changes", async () => {
    const pool = inProcessPool(1);
    const matcher = WordMatcher.of("ab");
    const texts = ["ab"];
    const wordsResult = pool.findWords(matcher, texts);

    texts[0] = "";
    texts.push("ab");
    const found = await wordsResult;

    expect(found).toHaveLength(1);
    expect(found[0]).toStrictEqual([...matcher.matches("ab")]);

    const tree = KdTree.from([
      [[0], "origin"],
      [[5], "far"],
    ]);

    const queries: (readonly [number])[] = [[0], [5]];
    const nearestResult = pool.nearest(tree, queries, 1);

    queries.length = 0;
    const nearest = await nearestResult;

    expect(nearest).toHaveLength(2);
    expect(nearest[0]?.[0]?.[1]).toBe("origin");
    expect(nearest[1]?.[0]?.[1]).toBe("far");
  });

  it("clamps nearest counts larger than the tree before encoding", async () => {
    const pool = inProcessPool(1);
    const tree = KdTree.from([[[0], "a"]]);
    const points: (readonly [number])[] = [[0], [1]];
    const result = await pool.nearest(tree, points, 2 ** 32);

    expect(result).toStrictEqual(points.map((point) => tree.nearestMany(point, 2 ** 32)));
  });

  it("searches the coordinate copy in local and threaded paths and returns original points", async () => {
    const original = [0];

    const tree = KdTree.from([
      [original, "A"],
      [[5], "B"],
    ]);

    original[0] = 10;
    const query = [0];
    const local = tree.nearest(query);

    expect(local[1]).toBe("A");
    expect(local[2]).toBe(0);
    expect(local[0]).toBe(original);

    const pool = inProcessPool(1);
    const threaded = await pool.nearest(tree, [query], 1);

    expect(threaded[0]?.[0]?.[1]).toBe("A");
    expect(threaded[0]?.[0]?.[2]).toBe(0);
    expect(threaded[0]?.[0]?.[0]).toBe(original);
  });

  it("matches brute force with extreme coordinates locally and in workers", async () => {
    const pool = inProcessPool(1);
    const extremes = [0, 1e-200, -1e-200, 1e180, 2e180, -2e180, 5, -5];
    const random = createRandom(7_123_456);

    const points: (readonly [readonly number[], string])[] = [
      [[2e180, 0], "far"],
      [[1e180, 0], "near"],
    ];

    for (let index = 0; index < 12; index += 1) {
      const point = Array.from({ length: 2 }, () =>
        random() < 0.4
          ? (extremes[randomInt(random, extremes.length)] ?? 0)
          : randomInt(random, 21) - 10
      );

      points.push([point, `p${String(index)}`]);
    }

    const tree = KdTree.from(points);
    const count = 4;

    const queries = Array.from({ length: 14 }, () => [
      random() < 0.5
        ? (extremes[randomInt(random, extremes.length)] ?? 0)
        : randomInt(random, 21) - 10,
      random() < 0.5
        ? (extremes[randomInt(random, extremes.length)] ?? 0)
        : randomInt(random, 21) - 10,
    ]);

    const threaded = await pool.nearest(tree, queries, count);

    for (const [queryIndex, query] of queries.entries()) {
      const local = tree.nearestMany(query, count);

      const expected = points
        .map(([point, value], index) => ({
          index,
          value,
          distance: Math.hypot(
            (point[0] ?? 0) - (query[0] ?? 0),
            (point[1] ?? 0) - (query[1] ?? 0)
          ),
        }))
        .toSorted((left, right) => left.distance - right.distance || left.index - right.index)
        .slice(0, count);

      const fromWorker = threaded[queryIndex] ?? [];

      expect(fromWorker).toHaveLength(expected.length);

      for (const [hitIndex, wanted] of expected.entries()) {
        const localHit = local[hitIndex];
        const workerHit = fromWorker[hitIndex];
        const actualDistance = localHit?.[2] ?? 0;
        const tolerance = Math.max(wanted.distance * 1e-12, wanted.distance === 0 ? 0 : 1e-300);
        const point = points.find(([, value]) => value === localHit?.[1]);

        expect(point).toBeDefined();
        expect(workerHit?.[1]).toBe(localHit?.[1]);
        expect(workerHit?.[2]).toBe(localHit?.[2]);
        expect(actualDistance > 0 || wanted.distance === 0).toBe(true);
        expect(Math.abs(actualDistance - wanted.distance)).toBeLessThanOrEqual(tolerance);

        const brutePoint = point?.[0];

        const bruteDistance = Math.hypot(
          (brutePoint?.[0] ?? 0) - (query[0] ?? 0),
          (brutePoint?.[1] ?? 0) - (query[1] ?? 0)
        );

        expect(Math.abs(bruteDistance - wanted.distance)).toBeLessThanOrEqual(tolerance);
      }
    }
  });

  it("accepts overflowing distances on both sides of the nearest limit", async () => {
    const pool = inProcessPool(1);

    nearestJob.limit.value = 5000;

    const tree = KdTree.from([
      [[-1.7e308], "far"],
      [[-1e308], "near"],
    ]);

    const single = KdTree.from([[[-1.7e308], "only"]]);
    const query: readonly [number] = [1.7e308];

    for (const length of [1, 4999, 5000, 5001]) {
      const queries = Array.from({ length }, () => query);
      const only = await pool.nearest(single, queries, 1);

      expect(only).toHaveLength(length);

      for (const hits of only) {
        expect(hits).toStrictEqual(single.nearestMany(query, 1));
        expect(hits[0]?.[2]).toBe(Number.POSITIVE_INFINITY);
      }

      const result = await pool.nearest(tree, queries, 2);
      const expected = tree.nearestMany(query, 2);

      expect(result).toHaveLength(length);

      for (const hits of result) {
        expect(hits).toStrictEqual(expected);
        expect(hits[0]?.[1]).toBe("near");
        expect(hits[0]?.[2]).toBe(Number.POSITIVE_INFINITY);
        expect(hits[1]?.[1]).toBe("far");
      }
    }
  });

  it("keeps NaN, Infinity and negative zero through the matrix and graph jobs", async () => {
    const pool = inProcessPool(1);
    const cases: readonly (readonly number[])[] = [[Number.NaN], [Number.POSITIVE_INFINITY], [-0]];

    for (const [value] of cases) {
      const left = Matrix.from([[value ?? 0]]);
      const right = Matrix.from([[1]]);
      const local = left.multiply(right);
      const threaded = await pool.multiply(left, right);

      expect(Object.is(threaded.get(0, 0), local.get(0, 0))).toBe(true);
    }

    const graph = Graph.from({ a: ["b", "c"], b: ["c"], c: [] });

    const weight = (from: string, to: string): number => {
      if (from === "a" && to === "b") {
        return -0;
      }

      return from === "b" && to === "c" ? Number.POSITIVE_INFINITY : 1;
    };

    const table = await pool.allDistances(graph, weight);
    const localTable = directDistances(graph, weight);

    for (const from of graph.vertices()) {
      for (const to of graph.vertices()) {
        expect(Object.is(table.distance(from, to), localTable.distance(from, to))).toBe(true);
      }
    }

    expect(table.distance("a", "b")).toBe(0);
    expect(table.distance("a", "c")).toBe(1);
    expect(table.distance("b", "c")).toBeUndefined();
  });

  it("checks stale worker frames and validates each job's frames", () => {
    const replies: Frame[] = [];
    let send: Listener = () => undefined;

    const port: EventPort = {
      postMessage: (message) => {
        replies.push(message);
      },
      on: (type, listener) => {
        if (type === "message") {
          send = listener;
        }
      },
      off: () => undefined,
    };

    attachWorker(port);

    expect(() => send(makeFrame("matrix", 2, 0))).toThrow(/before its shared data/u);

    const secondPort: EventPort = {
      postMessage: () => undefined,
      on: (type, listener) => {
        if (type === "message") {
          send = listener;
        }
      },
      off: () => undefined,
    };

    attachWorker(secondPort);
    send(makeFrame("matrix", 1, -1));

    expect(() => send(makeFrame("matrix", 2, 0))).toThrow(/does not match/u);
    expect(() => send(makeFrame("words", 1, 0))).toThrow(/does not match/u);

    const frame = (
      ints: readonly Int32Array[],
      floats: readonly Float64Array[] = [],
      texts: readonly string[] = []
    ) => ({ ints, floats, texts });

    expect(() =>
      matrixJob.run(
        frame([new Int32Array([1, 1])]),
        frame([new Int32Array([1])], [new Float64Array(1)])
      )
    ).toThrow(/number of views/u);
    expect(() =>
      matrixJob.run(
        frame([new Int32Array([1])], [new Float64Array(1)]),
        frame([new Int32Array([1])], [new Float64Array(1)])
      )
    ).toThrow(/dimensions/u);
    expect(() =>
      matrixJob.run(
        frame([new Int32Array([-1, 1])], [new Float64Array(0)]),
        frame([new Int32Array([0])], [new Float64Array(0)])
      )
    ).toThrow(/dimensions/u);
    expect(() =>
      matrixJob.run(
        frame([new Int32Array([1, 1])], [new Float64Array(2)]),
        frame([new Int32Array([1])], [new Float64Array(1)])
      )
    ).toThrow(/length/u);

    expect(() =>
      graphJob.run(frame([new Int32Array([0, 0])]), frame([new Int32Array([0, 0])]))
    ).toThrow(/number of views/u);
    expect(() =>
      graphJob.run(frame([new Int32Array([1]), new Int32Array(0)]), frame([new Int32Array([0, 0])]))
    ).toThrow(/offsets/u);
    expect(() =>
      graphJob.run(
        frame([new Int32Array([0, 0]), new Int32Array(0)], [new Float64Array(1)]),
        frame([new Int32Array([0, 0])])
      )
    ).toThrow(/weights/u);
    expect(() =>
      graphJob.run(
        frame([new Int32Array([0, 0]), new Int32Array(0)]),
        frame([new Int32Array([1, 1])])
      )
    ).toThrow(/range/u);

    expect(() =>
      wordsJob.run(frame([new Int32Array(1)], [], ["a"]), frame([new Int32Array([0])], [], ["a"]))
    ).toThrow(/number of views/u);
    expect(() =>
      wordsJob.run(
        { ints: [], floats: [], texts: ["a"] },
        { ints: [new Int32Array(0)], floats: [], texts: ["a"] }
      )
    ).toThrow(/dimensions/u);
    expect(() =>
      wordsJob.run(
        { ints: [], floats: [], texts: ["a"] },
        { ints: [new Int32Array([-1])], floats: [], texts: ["a"] }
      )
    ).toThrow(/start/u);

    expect(() =>
      nearestJob.run(
        frame([new Int32Array([1, 1])], [new Float64Array(1)]),
        frame([new Int32Array([1])], [new Float64Array(1)])
      )
    ).toThrow(/dimensions/u);
    expect(() =>
      nearestJob.run(
        frame([new Int32Array([1, 1, 1])], [new Float64Array(0)]),
        frame([new Int32Array([1])], [new Float64Array(1)])
      )
    ).toThrow(/length/u);
    expect(() =>
      nearestJob.run(
        frame([new Int32Array([1, 1, 1])], [new Float64Array(1)]),
        frame([new Int32Array([1])], [new Float64Array(0)])
      )
    ).toThrow(/length/u);
  });
});

const typeTests = (pool: ParallelPool): void => {
  const left = Matrix.of([
    [1, 2],
    [3, 4],
  ]);

  const right = Matrix.of([
    [5, 6],
    [7, 8],
  ]);

  const product = left.multiply(right);

  expectTypeOf(pool.multiply(left, right)).toEqualTypeOf<Promise<typeof product>>();

  // @ts-expect-error -- left columns and right rows differ
  void pool.multiply(Matrix.zeros(2, 3), Matrix.zeros(4, 2));

  const adjacency: {
    readonly a: readonly ["b"];
    readonly b: readonly ["c"];
    readonly c: readonly [];
    readonly d: readonly [];
  } = { a: ["b"], b: ["c"], c: [], d: [] };

  const closed = Graph.from(adjacency);
  const table = pool.allDistances(closed);

  expectTypeOf(table).toEqualTypeOf<Promise<DistanceTable<typeof closed, false>>>();
  expectTypeOf(directDistances(closed)).toEqualTypeOf<DistanceTable<typeof closed, false>>();
  expectTypeOf(directDistances(closed, () => 1)).toEqualTypeOf<
    DistanceTable<typeof closed, true>
  >();
  expectTypeOf(directDistances(closed).distance("a", "b")).toEqualTypeOf<number>();
  expectTypeOf(directDistances(closed).distance("a", "d")).toEqualTypeOf<undefined>();
  expectTypeOf(directDistances(closed, () => 1).distance("a", "b")).toEqualTypeOf<
    number | undefined
  >();
  expectTypeOf(directDistances(closed, () => 1).distance("a", "d")).toEqualTypeOf<undefined>();

  const direct = (): void => {
    void table.then((value) => {
      expectTypeOf(value.distance("a", "b")).toEqualTypeOf<number>();
      expectTypeOf(value.distance("a", "d")).toEqualTypeOf<undefined>();
      expectTypeOf(value.distancesFrom("a")).toEqualTypeOf<
        ReadonlyMap<"a" | "b" | "c" | "d", number>
      >();
    });
  };

  expect(direct).toBeTypeOf("function");

  const weighted = pool.allDistances(closed, () => 1);

  expectTypeOf(weighted).toEqualTypeOf<Promise<DistanceTable<typeof closed, true>>>();

  const weightedDirect = (): void => {
    void weighted.then((value) => {
      expectTypeOf(value.distance("a", "b")).toEqualTypeOf<number | undefined>();
      expectTypeOf(value.distance("a", "d")).toEqualTypeOf<undefined>();
    });
  };

  expect(weightedDirect).toBeTypeOf("function");

  const maybeVertex: "b" | "d" = Math.random() > 0.5 ? "b" : "d";

  const eitherTable = async (): Promise<void> => {
    const value = await table;

    expectTypeOf(value.distance("a", maybeVertex)).toEqualTypeOf<number | undefined>();
  };

  expect(eitherTable).toBeTypeOf("function");

  const openAdjacency: Record<string, readonly string[]> = {};
  const open = Graph.from(openAdjacency);
  const openTable = pool.allDistances(open);

  const openDirect = (): void => {
    void openTable.then((value) => {
      expectTypeOf(value.distance("x", "y")).toEqualTypeOf<number | undefined>();
    });
  };

  expect(openDirect).toBeTypeOf("function");

  const closedDirect = async (): Promise<void> => {
    const value = await pool.allDistances(closed);
    // @ts-expect-error -- unknown vertices are rejected on a closed graph
    void value.distance("a", "z");
  };

  expect(closedDirect).toBeTypeOf("function");

  const matcher = WordMatcher.of("he", "she");

  expectTypeOf(pool.findWords(matcher, ["ushers"])).toEqualTypeOf<
    Promise<readonly (readonly { word: "he" | "she"; start: number; end: number }[])[]>
  >();

  // @ts-expect-error -- texts must be strings
  void pool.findWords(matcher, [1]);

  const tree = KdTree.from([[[0, 0], "origin"]]);

  expectTypeOf(pool.nearest(tree, [[1, 2]], 1)).toEqualTypeOf<
    Promise<readonly (readonly (readonly [readonly [number, number], string, number])[])[]>
  >();

  // @ts-expect-error -- query point length must match the tree point length
  void pool.nearest(tree, [[1, 2, 3]], 1);

  const anyValue: any = left;
  const dynamicMatrixForAny: Matrix = left;

  expectTypeOf(pool.multiply(anyValue, right)).toEqualTypeOf<
    ReturnType<typeof pool.multiply<typeof dynamicMatrixForAny, typeof right>>
  >();

  const anyMatcher: any = matcher;

  expectTypeOf(pool.findWords(anyMatcher, ["x"])).toEqualTypeOf<
    Promise<readonly (readonly { word: string; start: number; end: number }[])[]>
  >();

  const anyTree: any = tree;

  expectTypeOf(pool.nearest(anyTree, [[1]], 1)).toEqualTypeOf<
    Promise<readonly (readonly (readonly [readonly number[], unknown, number])[])[]>
  >();

  const anyGraph: any = closed;

  const anyGraphDirect = async (): Promise<void> => {
    const value = await pool.allDistances(anyGraph);

    expectTypeOf(value.distance("a", "b")).toEqualTypeOf<number | undefined>();
  };

  expect(anyGraphDirect).toBeTypeOf("function");

  const dynamicMatrix: Matrix = left;
  const dynamicProduct = dynamicMatrix.multiply(right);

  expectTypeOf(pool.multiply(dynamicMatrix, right)).toEqualTypeOf<Promise<typeof dynamicProduct>>();

  const dynamicMatcher: WordMatcher = matcher;

  expectTypeOf(pool.findWords(dynamicMatcher, ["x"])).toEqualTypeOf<
    Promise<readonly (readonly { word: string; start: number; end: number }[])[]>
  >();

  const dynamicTree: KdTree<readonly number[], unknown> = KdTree.from([[[0, 0], "origin"]]);

  expectTypeOf(pool.nearest(dynamicTree, [[1, 2]], 1)).toEqualTypeOf<
    Promise<readonly (readonly (readonly [readonly number[], unknown, number])[])[]>
  >();

  const abortController = new AbortController();
  const { signal } = abortController;
  const options: JobOptions = { signal: undefined };

  expectTypeOf(pool.multiply(left, right, { signal })).toEqualTypeOf<Promise<typeof product>>();
  expectTypeOf(pool.multiply(left, right, { signal: undefined })).toEqualTypeOf<
    Promise<typeof product>
  >();
  expectTypeOf(pool.multiply(left, right, options)).toEqualTypeOf<Promise<typeof product>>();
  expectTypeOf(pool.allDistances(closed, { signal })).toEqualTypeOf<
    Promise<DistanceTable<typeof closed>>
  >();
  expectTypeOf(pool.allDistances(closed, options)).toEqualTypeOf<
    Promise<DistanceTable<typeof closed>>
  >();
  expectTypeOf(pool.allDistances(closed, undefined, { signal })).toEqualTypeOf<
    Promise<DistanceTable<typeof closed, false>>
  >();
  expectTypeOf(pool.allDistances(closed, undefined, options)).toEqualTypeOf<
    Promise<DistanceTable<typeof closed, false>>
  >();

  const callableOptions: JobOptions = Object.assign(() => Number.POSITIVE_INFINITY, { signal });

  expectTypeOf(pool.allDistances(closed, callableOptions)).toEqualTypeOf<
    Promise<DistanceTable<typeof closed>>
  >();
  expectTypeOf(pool.allDistances(closed, undefined, callableOptions)).toEqualTypeOf<
    Promise<DistanceTable<typeof closed, false>>
  >();
  expectTypeOf(pool.allDistances(closed, () => 1, { signal })).toEqualTypeOf<
    Promise<DistanceTable<typeof closed, true>>
  >();
  expectTypeOf(pool.findWords(matcher, ["ushers"], { signal: undefined })).toEqualTypeOf<
    Promise<readonly (readonly { word: "he" | "she"; start: number; end: number }[])[]>
  >();
  expectTypeOf(pool.nearest(tree, [[1, 2]], 1, { signal })).toEqualTypeOf<
    Promise<readonly (readonly (readonly [readonly [number, number], string, number])[])[]>
  >();

  // @ts-expect-error -- misspelled option name
  void pool.multiply(left, right, { singal: signal });
};

it("keeps result types as exact as the normal methods", () => {
  const pool = createPool({ threads: 0 });

  try {
    expect(typeTests).toBeTypeOf("function");
  } finally {
    pool.close();
  }
});
