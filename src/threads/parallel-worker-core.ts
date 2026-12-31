import * as graph from "./jobs/graph";
import * as matrix from "./jobs/matrix";
import * as nearest from "./jobs/nearest";
import * as words from "./jobs/words";
import { buffersOf, describeError, listen, makeFrame, parseFrame } from "./parallel-protocol";
import type { EventPort, FrameData } from "./parallel-protocol";

interface WorkerScope {
  readonly Array?: unknown;
  readonly process?: {
    readonly getBuiltinModule?: (
      name: string
    ) => { readonly parentPort?: EventPort | null } | undefined;
  };
  readonly self?: EventPort;
}

export const workerPort = (scope: WorkerScope): EventPort | undefined => {
  const parentPort =
    scope.process?.getBuiltinModule?.("node:worker_threads")?.parentPort ?? undefined;

  return parentPort ?? scope.self;
};

const runPart = (kind: string, shared: FrameData, part: FrameData): FrameData => {
  if (kind === "matrix") {
    return matrix.run(shared, part);
  }

  if (kind === "graph") {
    return graph.run(shared, part);
  }

  if (kind === "words") {
    return words.run(shared, part);
  }

  if (kind === "nearest") {
    return nearest.run(shared, part);
  }

  throw new TypeError(`Unknown parallel job kind ${kind}`);
};

export const attachWorker = (port: EventPort): void => {
  let shared: { readonly kind: string; readonly job: number; readonly data: FrameData } | null =
    null;

  port.postMessage(makeFrame("hello", 0, 0), []);
  listen(port, {
    message: (raw) => {
      const frame = parseFrame(raw);

      if (frame.part < 0) {
        shared = {
          kind: frame.kind,
          job: frame.job,
          data: { ints: frame.ints, floats: frame.floats, texts: frame.texts },
        };

        return;
      }

      if (shared === null) {
        throw new Error("Parallel worker received a part before its shared data");
      }

      if (shared.kind !== frame.kind || shared.job !== frame.job) {
        throw new TypeError("Parallel part does not match the shared frame");
      }

      try {
        const data = runPart(frame.kind, shared.data, frame);
        port.postMessage(makeFrame(frame.kind, frame.job, frame.part, data), buffersOf(data));
      } catch (error) {
        const reply = { ints: [], floats: [], texts: [describeError(error)] };
        port.postMessage(makeFrame("error", frame.job, frame.part, reply), []);
      }
    },
  });
};
