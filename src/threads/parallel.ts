import { allDistances as syncAllDistances } from "../algorithms/all-distances";
import type { DistanceTable as PoolDistanceTable, WeightOf } from "../algorithms/all-distances";
import { read } from "../internal/array";
import type { AnyGraph } from "../persistent/graph";
import { readKdTree } from "../persistent/kd-tree";
import type { KdTree } from "../persistent/kd-tree";
import type { Matrix, MatrixMultiply, MultiplyPairGuard } from "../persistent/matrix";
import type { WordMatcher } from "../persistent/word-matcher";
import type { IsPlainNumberLiteral } from "../types/integer";
import type { Checked, IsUntyped } from "../types/literal";
import * as graphJob from "./jobs/graph";
import * as matrixJob from "./jobs/matrix";
import * as nearestJob from "./jobs/nearest";
import * as wordsJob from "./jobs/words";
import {
  buffersOf,
  check,
  describeError,
  listen,
  makeFrame,
  parseFrame,
} from "./parallel-protocol";
import type { FrameData, WorkerLike as PoolWorker, Split } from "./parallel-protocol";

export type { WorkerLike } from "./parallel-protocol";

export type { DistanceTable } from "../algorithms/all-distances";

type ValidThreads<Count extends number> =
  IsUntyped<Count> extends true
    ? unknown
    : number extends Count
      ? unknown
      : IsPlainNumberLiteral<Count> extends true
        ? `${Count}` extends `-${string}` | `${string}.${string}` | `${string}e-${string}`
          ? "Pool threads must be a nonnegative integer"
          : unknown
        : unknown;

/** The parts of a standard `AbortSignal` that a job uses. */
export interface AbortSignalLike {
  readonly aborted: boolean;
  readonly reason: unknown;
  readonly addEventListener: (type: "abort", listener: () => void) => void;
  readonly removeEventListener: (type: "abort", listener: () => void) => void;
}

export interface JobOptions {
  /**
   * An `AbortSignal` that cancels the job; an aborted job rejects with `signal.reason`, as `fetch`
   * does. An already aborted signal rejects before the input is split or a worker starts, including
   * small jobs on the calling thread, which cannot stop once started. Aborting a running job
   * rejects at once, drops waiting parts, and ignores a reply from a part already in a worker; that
   * part finishes in the background without terminating the worker, and other jobs are unaffected.
   * The listener is removed whenever the job settles. An already aborted signal wins over a closed
   * or failed pool; otherwise a closed or failed pool rejects as before.
   */
  readonly signal?: AbortSignalLike | undefined;
}

export interface PoolOptions<Count extends number = number> {
  readonly threads?: Count;
  readonly createWorker?: () => PoolWorker;
}

type WordOf<S> =
  IsUntyped<S> extends true
    ? string
    : S extends WordMatcher<infer Words, infer _Known>
      ? Words
      : never;

export interface WordMatch<Word extends string> {
  word: Word;
  start: number;
  end: number;
}

type TreePoint<S> =
  IsUntyped<S> extends true
    ? readonly number[]
    : S extends KdTree<infer Point extends readonly number[], infer _Value, infer _NonEmpty>
      ? Point
      : never;

type TreeValue<S> =
  IsUntyped<S> extends true
    ? unknown
    : S extends KdTree<infer _Point extends readonly number[], infer Value, infer _NonEmpty>
      ? Value
      : never;

type NearestHit<S> = readonly [TreePoint<S>, TreeValue<S>, number];

type Hit = readonly [readonly number[], unknown, number];

export interface AllDistances {
  /** Find shortest distances from every vertex; `options.signal` cancels the job, see `JobOptions`. */
  <S extends AnyGraph>(
    graph: S,
    weight?: undefined,
    options?: JobOptions
  ): Promise<PoolDistanceTable<S, false>>;
  /** Find weighted shortest distances from every vertex; `options.signal` cancels the job. */
  <S extends AnyGraph>(
    graph: S,
    weight: WeightOf<S>,
    options?: JobOptions
  ): Promise<PoolDistanceTable<S, true>>;
  <S extends AnyGraph>(
    graph: S,
    weight: WeightOf<S> | undefined,
    options?: JobOptions
  ): Promise<PoolDistanceTable<S>>;
  /**
   * Find shortest distances with the options as the second argument. An options object that is also
   * a function counts as a weight, so this form cannot promise a distance for every edge. Pass
   * `undefined` before the options for the exact result.
   */
  <S extends AnyGraph>(graph: S, options: JobOptions): Promise<PoolDistanceTable<S>>;
}

export interface ParallelPool {
  /** Multiply two matrices. Pass `signal` in `options` to cancel the job; see `JobOptions`. */
  readonly multiply: <S extends Matrix, Other extends Matrix>(
    left: S,
    right: Checked<MultiplyPairGuard<S, Other>, Other>,
    options?: JobOptions
  ) => Promise<MatrixMultiply<S, Other>>;
  readonly allDistances: AllDistances;
  /** Find every word of a matcher in texts. Pass `signal` in `options` to cancel the job; see `JobOptions`. */
  readonly findWords: <S extends WordMatcher>(
    matcher: S,
    texts: readonly string[],
    options?: JobOptions
  ) => Promise<readonly (readonly WordMatch<WordOf<S>>[])[]>;
  /** Answer nearest-point queries on a k-d tree. Pass `signal` in `options` to cancel the job; see `JobOptions`. */
  readonly nearest: <S extends KdTree<readonly number[], unknown>>(
    tree: S,
    points: readonly TreePoint<S>[],
    count: number,
    options?: JobOptions
  ) => Promise<readonly (readonly NearestHit<S>[])[]>;
  readonly close: () => void;
  readonly [Symbol.dispose]: () => void;
}

interface UrlLike {
  readonly href: string;
}

interface NodeThreads {
  readonly Worker?: new (url: UrlLike, options?: { readonly type?: "module" }) => PoolWorker;
}

declare const URL: new (input: string, base: string) => UrlLike;
declare const Worker: new (url: UrlLike, options: { readonly type: "module" }) => PoolWorker;

declare global {
  interface ImportMeta {
    url: string;
  }
}

interface PoolScope {
  readonly Array?: unknown;
  readonly Worker?: unknown;
  readonly navigator?: { readonly hardwareConcurrency?: number };
  readonly process?: { readonly getBuiltinModule?: (name: string) => NodeThreads | undefined };
}

const scope: PoolScope = globalThis;

const defaultThreads = (): number => {
  const reported = scope.navigator?.hardwareConcurrency;

  if (reported === undefined || !Number.isInteger(reported) || reported < 1) {
    return 4;
  }

  return Math.min(reported, 8);
};

const defaultWorker = (): PoolWorker => {
  if (scope.Worker !== undefined) {
    // oxlint-disable-next-line unicorn/relative-url-style -- Bundlers find the worker through this literal relative URL.
    return new Worker(new URL("./parallel-worker.js", import.meta.url), { type: "module" });
  }

  const NodeWorker = scope.process?.getBuiltinModule?.("node:worker_threads")?.Worker;
  check(NodeWorker !== undefined, "No Worker global or node:worker_threads module");

  // oxlint-disable-next-line unicorn/relative-url-style -- Bundlers find the worker through this literal relative URL.
  return new NodeWorker(new URL("./parallel-worker.js", import.meta.url), { type: "module" });
};

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Thrown values from workers and jobs are untrusted.
const errorOf = (value: unknown): Error =>
  value instanceof Error ? value : new Error(describeError(value));

const noop = (): void => undefined;

// oxlint-disable-next-line oxc/no-async-await -- Cleanup awaits termination so a rejection is observed.
const stopWorker = async (item: PoolWorker): Promise<void> => {
  try {
    await item.terminate?.();
  } catch {
    // The worker is given up, and the others still have to stop.
  }
};

// oxlint-disable-next-line only-throw-error -- An abort signal's reason may be any value.
const throwIfAborted = (signal: AbortSignalLike | undefined): void => {
  if (signal?.aborted === true) {
    throw signal.reason;
  }
};

interface PartTask {
  readonly id: number;
  readonly index: number;
  readonly job: OpenJob;
  readonly data: FrameData;
}

interface OpenJob {
  readonly id: number;
  readonly kind: string;
  readonly shared: FrameData;
  readonly parts: readonly FrameData[];
  readonly tasks: PartTask[];
  readonly replies: (FrameData | null)[];
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- An abort signal's reason may be any value.
  readonly fail: (reason: unknown) => void;
  readonly finish: () => void;
  done: boolean;
  received: number;
}

interface WorkerState {
  readonly item: PoolWorker;
  ready: boolean;
  busy: PartTask | undefined;
  disposed: boolean;
  job: number;
  dispose: () => void;
}

class Pool implements ParallelPool {
  readonly #threads: number;
  readonly #makeWorker: () => PoolWorker;
  readonly #queue: PartTask[] = [];
  readonly #openParts = new Map<number, PartTask>();
  #workers: WorkerState[] | null = null;
  #closed = false;
  #fatal: Error | null = null;
  #nextPartId = 0;
  #nextJobId = 0;

  constructor(options?: PoolOptions) {
    const threads = options?.threads ?? defaultThreads();

    if (!Number.isInteger(threads) || threads < 0) {
      throw new RangeError("Pool threads must be a nonnegative integer");
    }

    this.#threads = threads;
    this.#makeWorker = options?.createWorker ?? defaultWorker;
  }

  #local(work: number, limit: number): boolean {
    return this.#threads === 0 || work === 0 || work < limit;
  }

  #pending(): Set<OpenJob> {
    return new Set([...this.#queue, ...this.#openParts.values()].map((task) => task.job));
  }

  #failJobs(reason: Error): void {
    const jobs = this.#pending();
    this.#queue.length = 0;
    this.#openParts.clear();

    for (const job of jobs) {
      job.fail(reason);
    }

    this.#stopWorkers();
  }

  #fail(reason: string): void {
    if (this.#closed || this.#fatal !== null) {
      return;
    }

    this.#fatal = new Error(`Parallel worker failed: ${reason}. Check the createWorker option.`);
    this.#failJobs(this.#fatal);
  }

  #stopWorkers(): void {
    for (const worker of this.#workers ?? []) {
      worker.disposed = true;
      worker.dispose();
      void stopWorker(worker.item);
    }

    this.#workers = null;
  }

  #startWorkers(): void {
    const created: WorkerState[] = [];
    this.#workers = created;

    for (let index = 0; index < this.#threads; index += 1) {
      if (this.#stopped()) {
        break;
      }

      const item = this.#makeWorker();

      if (this.#stopped()) {
        void stopWorker(item);
        break;
      }

      const state: WorkerState = {
        item,
        ready: false,
        busy: undefined,
        disposed: false,
        job: -1,
        dispose: noop,
      };

      created.push(state);

      const dispose = listen(item, {
        message: (raw) => {
          this.#message(state, raw);
        },
        error: (reason) => {
          this.#error(state, reason);
        },
        exit: (code) => {
          this.#error(state, `worker exited with code ${describeError(code)}`);
        },
        messageerror: () => {
          this.#messageError(state);
        },
      });

      state.dispose = (): void => {
        try {
          dispose();
        } catch {
          // A worker that cannot remove its listeners must not stop the cleanup of the others.
        }
      };

      if (state.disposed || this.#stopped()) {
        state.dispose();
      }

      if (this.#stopped()) {
        break;
      }
    }
  }

  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Worker errors are untrusted values.
  #error(state: WorkerState, reason: unknown): void {
    if (!this.#closed && !state.disposed) {
      state.disposed = true;
      state.dispose();
      this.#fail(describeError(reason));
    }
  }

  #messageError(state: WorkerState): void {
    this.#error(state, "a worker message could not be deserialized");
  }

  #stopped(): boolean {
    return this.#closed || this.#fatal !== null;
  }

  #ready(signal: AbortSignalLike | undefined): void {
    throwIfAborted(signal);

    if (this.#closed) {
      throw new Error("Parallel pool is closed");
    }

    if (this.#fatal !== null) {
      throw this.#fatal;
    }
  }

  #done(state: WorkerState, task: PartTask): void {
    state.item.unref?.();
    state.busy = undefined;
    this.#openParts.delete(task.id);
  }

  #schedule(): void {
    if (this.#closed || this.#fatal !== null || this.#workers === null) {
      return;
    }

    for (const state of this.#workers) {
      if (state.disposed || !state.ready || state.busy !== undefined) {
        continue;
      }

      const task = this.#queue.shift();

      if (task === undefined) {
        try {
          state.item.unref?.();
        } catch (error) {
          this.#fail(describeError(error));

          return;
        }

        continue;
      }

      state.busy = task;
      const taskJob = task.job;

      try {
        state.item.ref?.();

        if (state.job !== taskJob.id) {
          state.job = taskJob.id;
          const { shared } = taskJob;

          const copied: FrameData = {
            ints: shared.ints.map((view) => new Int32Array(view)),
            floats: shared.floats.map((view) => new Float64Array(view)),
            texts: [...shared.texts],
          };

          state.item.postMessage(
            makeFrame(taskJob.kind, taskJob.id, -1, copied),
            buffersOf(copied)
          );
        }

        state.item.postMessage(
          makeFrame(taskJob.kind, taskJob.id, task.id, task.data),
          buffersOf(task.data)
        );
      } catch (error) {
        this.#fail(describeError(error));

        return;
      }
    }
  }

  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Worker messages are untrusted until parseFrame checks them.
  #message(state: WorkerState, raw: unknown): void {
    if (this.#closed || state.disposed) {
      return;
    }

    try {
      const frame = parseFrame(raw);

      if (!state.ready) {
        check(frame.kind === "hello", "Worker did not greet with the protocol");
        state.ready = true;
        this.#schedule();

        return;
      }

      const task = state.busy;
      check(task !== undefined, "Worker sent a message while idle");
      check(
        frame.job === task.job.id && frame.part === task.id,
        "Parallel worker reply does not match an open part"
      );

      if (task.job.done) {
        this.#done(state, task);
        this.#schedule();

        return;
      }

      if (frame.kind === "error") {
        check(frame.texts.length === 1, "Parallel error reply has the wrong shape");
        this.#done(state, task);
        task.job.fail(new Error(`Parallel worker reported: ${read(frame.texts, 0)}`));
        this.#schedule();

        return;
      }

      check(frame.kind === task.job.kind, "Parallel worker returned the wrong kind");
      this.#done(state, task);
      task.job.replies[task.index] = {
        ints: frame.ints,
        floats: frame.floats,
        texts: frame.texts,
      };
      task.job.received += 1;

      if (task.job.received === task.job.parts.length) {
        task.job.finish();
      }

      this.#schedule();
    } catch (error) {
      this.#fail(describeError(error));
    }
  }

  // oxlint-disable-next-line oxc/no-async-await -- The pool settles promises from worker messages instead of awaiting inside callers.
  async #run<Input, Snapshot, Result>(
    kind: string,
    split: (input: Input, parts: number) => Split<Snapshot>,
    join: (snapshot: Snapshot, replies: readonly FrameData[]) => Result,
    input: Input,
    options?: JobOptions
  ): Promise<Result> {
    const signal = options?.signal;
    const { shared, parts, snapshot } = split(input, this.#threads * 2);

    this.#ready(signal);

    const { promise, resolve, reject } = Promise.withResolvers<Result>();
    const replies: (FrameData | null)[] = parts.map(() => null);
    const jobId = this.#nextJobId;
    this.#nextJobId += 1;
    let detach = noop;

    const open: OpenJob = {
      id: jobId,
      kind,
      shared,
      parts,
      tasks: [],
      replies,
      done: false,
      received: 0,
      fail: (reason) => {
        if (open.done) {
          return;
        }

        open.done = true;
        detach();

        for (const task of open.tasks) {
          this.#openParts.delete(task.id);
          const position = this.#queue.indexOf(task);

          if (position !== -1) {
            this.#queue.splice(position, 1);
          }
        }

        reject(reason);
      },
      finish: () => {
        open.done = true;
        detach();

        try {
          const ordered = replies.map((reply) => {
            check(reply !== null, "Parallel job is missing a reply");

            return reply;
          });

          resolve(join(snapshot, ordered));
        } catch (error) {
          reject(errorOf(error));
        }
      },
    };

    if (signal !== undefined) {
      const onAbort = (): void => {
        open.fail(signal.reason);
      };

      detach = (): void => {
        try {
          signal.removeEventListener("abort", onAbort);
        } catch {
          // A user signal's removal may throw; settling jobs and stopping workers still must finish.
        }
      };

      try {
        signal.addEventListener("abort", onAbort);

        if (signal.aborted) {
          open.fail(signal.reason);
        }
      } catch (error) {
        open.fail(error);
      }
    }

    if (!open.done) {
      for (let index = 0; index < parts.length; index += 1) {
        const taskId = this.#nextPartId;
        this.#nextPartId += 1;

        const task: PartTask = {
          id: taskId,
          index,
          job: open,
          data: read(parts, index),
        };

        open.tasks.push(task);
        this.#openParts.set(task.id, task);
        this.#queue.push(task);
      }

      if (this.#workers === null) {
        try {
          this.#startWorkers();
        } catch (error) {
          this.#fail(describeError(error));
        }
      }

      this.#schedule();
    }

    return await promise;
  }

  multiply<S extends Matrix, Other extends Matrix>(
    left: S,
    right: Checked<MultiplyPairGuard<S, Other>, Other>,
    options?: JobOptions
  ): Promise<MatrixMultiply<S, Other>>;
  // oxlint-disable-next-line oxc/no-async-await -- The pool API returns promises settled by worker messages.
  async multiply(left: Matrix, right: Matrix, options?: JobOptions): Promise<Matrix> {
    this.#ready(options?.signal);

    const { rows } = left;
    const inner = left.cols;
    const { cols } = right;

    if (this.#local(rows * inner * cols, matrixJob.limit.value)) {
      return left.multiply(right);
    }

    return await this.#run("matrix", matrixJob.split, matrixJob.join, { left, right }, options);
  }

  allDistances<S extends AnyGraph>(
    graph: S,
    weight?: undefined,
    options?: JobOptions
  ): Promise<PoolDistanceTable<S, false>>;
  allDistances<S extends AnyGraph>(
    graph: S,
    weight: WeightOf<S>,
    options?: JobOptions
  ): Promise<PoolDistanceTable<S, true>>;
  allDistances<S extends AnyGraph>(
    graph: S,
    weight: WeightOf<S> | undefined,
    options?: JobOptions
  ): Promise<PoolDistanceTable<S>>;
  allDistances<S extends AnyGraph>(graph: S, options: JobOptions): Promise<PoolDistanceTable<S>>;
  // oxlint-disable-next-line oxc/no-async-await -- The pool API returns promises settled by worker messages.
  async allDistances(
    graph: AnyGraph,
    weightOrOptions?: ((from: string, to: string) => number) | JobOptions,
    maybeOptions?: JobOptions
  ): Promise<PoolDistanceTable> {
    const weight = typeof weightOrOptions === "function" ? weightOrOptions : undefined;

    const options =
      typeof weightOrOptions === "function" ? maybeOptions : (maybeOptions ?? weightOrOptions);

    this.#ready(options?.signal);

    const names = graph.vertices();
    const count = names.length;
    let edges = 0;

    for (const name of names) {
      edges += graph.neighbors(name).length;
    }

    if (this.#local(count * (count + edges), graphJob.limit.value)) {
      return syncAllDistances(graph, weight);
    }

    return await this.#run("graph", graphJob.split, graphJob.join, { graph, weight }, options);
  }

  findWords<S extends WordMatcher>(
    matcher: S,
    texts: readonly string[],
    options?: JobOptions
  ): Promise<readonly (readonly WordMatch<WordOf<S>>[])[]>;
  // oxlint-disable-next-line oxc/no-async-await -- The pool API returns promises settled by worker messages.
  async findWords(
    matcher: WordMatcher,
    texts: readonly string[],
    options?: JobOptions
  ): Promise<readonly (readonly WordMatch<string>[])[]> {
    this.#ready(options?.signal);

    let total = 0;

    for (const text of texts) {
      total += text.length;
    }

    if (this.#local(total, wordsJob.limit.value)) {
      const result = texts.map((text) => Object.freeze([...matcher.matches(text)]));

      return Object.freeze(result);
    }

    return await this.#run("words", wordsJob.split, wordsJob.join, { matcher, texts }, options);
  }

  nearest<S extends KdTree<readonly number[], unknown>>(
    tree: S,
    points: readonly TreePoint<S>[],
    count: number,
    options?: JobOptions
  ): Promise<readonly (readonly NearestHit<S>[])[]>;
  // oxlint-disable-next-line oxc/no-async-await -- The pool API returns promises settled by worker messages.
  async nearest(
    tree: KdTree<readonly number[], unknown>,
    points: readonly (readonly number[])[],
    count: number,
    options?: JobOptions
  ): Promise<readonly (readonly Hit[])[]> {
    this.#ready(options?.signal);

    if (!Number.isInteger(count) || count < 0) {
      throw new RangeError("Count must be a nonnegative integer");
    }

    const data = readKdTree(tree);

    for (const point of points) {
      if (point.length === 0 || (data.width > 0 && point.length !== data.width)) {
        throw new RangeError("Invalid point coordinates");
      }

      for (const value of point) {
        if (!Number.isFinite(value)) {
          throw new RangeError("Coordinates must be finite numbers");
        }
      }
    }

    const work = data.points.length === 0 || count === 0 ? 0 : points.length;

    if (this.#local(work, nearestJob.limit.value)) {
      return Object.freeze(points.map((point) => tree.nearestMany(point, count)));
    }

    return await this.#run(
      "nearest",
      nearestJob.split,
      nearestJob.join,
      { tree, points, count },
      options
    );
  }

  close(): void {
    if (this.#closed) {
      return;
    }

    this.#closed = true;
    this.#failJobs(new Error("Parallel pool is closed"));
  }

  [Symbol.dispose](): void {
    this.close();
  }
}

export function createPool<const Count extends number = number>(
  options?: PoolOptions<Count> & ValidThreads<Count>
): ParallelPool;
export function createPool(options?: PoolOptions): ParallelPool {
  return new Pool(options);
}
