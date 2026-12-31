// oxlint-disable import/no-nodejs-modules -- This worker test runs only in Node.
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
  // oxlint-disable-next-line oxc/no-async-await -- The test waits for the worker reply.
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
      // oxlint-disable-next-line promise/avoid-new -- Worker replies arrive as events.
      const received = await new Promise<Float64Array>((resolve, reject) => {
        worker.once("error", reject);
        worker.once("message", (message: Float64Array) => {
          resolve(message);
        });
        worker.postMessage(packed, [packed.buffer]);
      });

      const elapsed = performance.now() - start;

      expect(codec.unpack(received)).toStrictEqual(records);
      expect(elapsed).toBeLessThan(500);
    } finally {
      await worker.terminate();
    }
  });
});
