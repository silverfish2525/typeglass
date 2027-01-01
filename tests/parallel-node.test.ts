// oxlint-disable import/no-nodejs-modules, promise/avoid-new, vitest/no-conditional-in-test, oxc/no-async-await -- These worker lifecycle tests use real Node workers.

import Path from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

import { describe, expect, it } from "vite-plus/test";

import { WordMatcher } from "../src/entries/word-matcher";
import { createPool } from "../src/threads/parallel";
import type { AbortSignalLike } from "../src/threads/parallel";
import { PARALLEL_PROTOCOL, PARALLEL_VERSION } from "../src/threads/parallel-protocol";

const BIG_TEXT = "a".repeat(200_001);

const helloSource = `
  import { parentPort } from "node:worker_threads";

  parentPort.postMessage({
    protocol: ${JSON.stringify(PARALLEL_PROTOCOL)},
    version: ${JSON.stringify(PARALLEL_VERSION)},
    kind: "hello",
    job: 0,
    part: 0,
    ints: [],
    floats: [],
    texts: [],
  });
  parentPort.on("message", () => {
    process.exit(0);
  });
`;

describe("parallel node workers", () => {
  it("fails open jobs when a worker exits before hello", async () => {
    const pool = createPool({
      threads: 1,
      createWorker: () => new Worker(new URL("data:text/javascript,export%20%7B%7D")),
    });

    try {
      await expect(pool.findWords(WordMatcher.of("z"), [BIG_TEXT])).rejects.toThrow(
        /worker exited with code 0/u
      );
    } finally {
      pool.close();
    }
  });

  it("fails open jobs when a worker exits while busy", async () => {
    const url = new URL(`data:text/javascript,${encodeURIComponent(helloSource)}`);
    const pool = createPool({ threads: 1, createWorker: () => new Worker(url) });

    try {
      await expect(pool.findWords(WordMatcher.of("z"), [BIG_TEXT])).rejects.toThrow(
        /worker exited with code 0/u
      );
    } finally {
      pool.close();
    }
  });

  it("fails a job with a throwing signal registration, closes it immediately and runs a later job", async () => {
    const unhandled: unknown[] = [];

    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Node reports rejection reasons as unknown values.
    const record = (reason: unknown): void => {
      unhandled.push(reason);
    };

    process.on("unhandledRejection", record);

    const workerUrl = pathToFileURL(Path.resolve(process.cwd(), "dist/parallel-worker.js"));

    const signal: AbortSignalLike = {
      aborted: false,
      reason: undefined,
      addEventListener: () => {
        throw new Error("attach failed");
      },
      removeEventListener: () => undefined,
    };

    let created = 0;

    const pool = createPool({
      threads: 1,
      createWorker: () => {
        created += 1;

        return new Worker(workerUrl);
      },
    });

    try {
      await expect(pool.findWords(WordMatcher.of("z"), [BIG_TEXT], { signal })).rejects.toThrow(
        "attach failed"
      );

      pool.close();

      expect(created).toBe(0);

      const after = createPool({
        threads: 1,
        createWorker: () => new Worker(workerUrl),
      });

      try {
        await expect(after.findWords(WordMatcher.of("z"), [BIG_TEXT])).resolves.toStrictEqual([
          Object.freeze([]),
        ]);
      } finally {
        after.close();
      }

      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    } finally {
      pool.close();
      process.off("unhandledRejection", record);
    }

    expect(unhandled).toStrictEqual([]);
  });

  it("removes listeners from a real worker when the pool closes", async () => {
    const workerUrl = pathToFileURL(Path.resolve(process.cwd(), "dist/parallel-worker.js"));
    const types = ["message", "error", "exit", "messageerror"] as const;
    const workers: Worker[] = [];
    let initial: readonly number[] = [];

    const pool = createPool({
      threads: 1,
      createWorker: () => {
        const worker = new Worker(workerUrl);

        workers.push(worker);
        initial = types.map((type) => worker.listenerCount(type));

        return worker;
      },
    });

    try {
      await expect(pool.findWords(WordMatcher.of("z"), [BIG_TEXT])).resolves.toStrictEqual([
        Object.freeze([]),
      ]);
    } finally {
      pool.close();
      await workers[0]?.terminate();
    }

    expect(workers).toHaveLength(1);
    expect(types.map((type) => workers[0]?.listenerCount(type) ?? 0)).toStrictEqual(initial);
  });
});
