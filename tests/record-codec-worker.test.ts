import { Worker } from "node:worker_threads";

import { describe, expect, it } from "vite-plus/test";

import { recordCodec } from "../src/threads/record-codec";

interface Row {
  readonly kind: "add" | "remove";
  readonly id: number;
  readonly amount: number;
  readonly done: boolean;
}

const workerSource = `
  import { parentPort } from "node:worker_threads";

  parentPort.on("message", (message) => parentPort.postMessage(message, [message.buffer]));
`;

const workerUrl = new URL(`data:text/javascript,${encodeURIComponent(workerSource)}`);

describe("record codec worker", () => {
  it("sends records to a worker and back in under half a second", async () => {
    const schema = {
      kind: ["add", "remove"],
      id: "integer",
      amount: "number",
      done: "boolean",
    } as const;

    const codec = recordCodec(schema);

    const records: readonly Row[] = [
      { kind: "add", id: 1, amount: 1.5, done: false },
      { kind: "remove", id: 2, amount: -0, done: true },
    ];

    const start = performance.now();
    const packed = codec.pack(records);

    const worker = new Worker(workerUrl);

    try {
      const receivedResult = Promise.withResolvers<Float64Array>();
      worker.once("error", receivedResult.reject);
      worker.once("message", receivedResult.resolve);
      worker.postMessage(packed, [packed.buffer]);
      const received = await receivedResult.promise;

      const elapsed = performance.now() - start;

      expect(codec.unpack(received)).toStrictEqual(records);
      expect(elapsed).toBeLessThan(500);
    } finally {
      await worker.terminate();
    }
  });
});
