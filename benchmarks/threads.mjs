/**
 * What it costs to send records to another thread, and what several threads gain.
 *
 * Usage: node threads.mjs
 */
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker } from "node:worker_threads";

import { recordCodec } from "../dist/record-codec.js";

const jobs = recordCodec({
  kind: ["add", "remove"],
  id: "integer",
  amount: "number",
  done: "boolean",
});

const createRecord = (id) => ({
  kind: id % 3 === 0 ? "remove" : "add",
  id,
  amount: id * 0.5,
  done: id % 2 === 1,
});

/** Work that the engine cannot skip. */
const compute = (rounds, seed) => {
  let value = seed;

  for (let round = 0; round < rounds; round += 1) {
    value = (Math.imul(value, 1_103_515_245) + 12_345) & 0x7f_ff_ff_ff;
  }

  return value;
};

const process = (records, rounds) => {
  let total = 0;

  for (const { amount, id, kind } of records) {
    total += (kind === "add" ? amount : -amount) + (compute(rounds, id) & 1);
  }

  return total;
};

if (isMainThread) {
  const workers = Array.from({ length: 8 }, () => new Worker(new URL(import.meta.url)));
  const answer = (worker) => new Promise((resolve) => worker.once("message", resolve));

  const send = async (records, { packed, rounds, size, threads }) => {
    const used = workers.slice(0, threads);
    const start = performance.now();

    for (let first = 0, turn = 0; first < records.length; first += size, turn += 1) {
      const part = records.slice(first, first + size);
      const worker = used[turn % threads];

      if (packed) {
        const data = jobs.pack(part);
        worker.postMessage({ data, rounds }, [data.buffer]);
      } else {
        worker.postMessage({ data: part, rounds });
      }
    }

    const answers = used.map(answer);

    for (const worker of used) {
      worker.postMessage("total");
    }

    const total = (await Promise.all(answers)).reduce((sum, part) => sum + part, 0);

    return { time: performance.now() - start, total };
  };

  const median = async (run) => {
    const results = [];

    for (let index = 0; index < 7; index += 1) {
      results.push(await run());
    }

    return results.toSorted((left, right) => left.time - right.time)[3];
  };

  const many = Array.from({ length: 500_000 }, (_, id) => createRecord(id));
  const expected = process(many, 0);
  console.log(`Sending records with four fields, ns for each (${availableParallelism()} cores)`);

  for (const [name, packed, size, count] of [
    ["objects, one by one", false, 1, 100_000],
    ["objects, 1,000 at a time", false, 1000, 500_000],
    ["recordCodec, 100 at a time", true, 100, 500_000],
    ["recordCodec, 1,000 at a time", true, 1000, 500_000],
  ]) {
    const records = many.slice(0, count);
    const { time, total } = await median(() =>
      send(records, { packed, rounds: 0, size, threads: 1 })
    );

    if (count === many.length && total !== expected) {
      throw new Error(`${name}: wrong total`);
    }

    console.log(`  ${name}: ${((time / count) * 1e6).toFixed(0)}`);
  }

  console.log("Work for each record, and how much faster several threads are");

  for (const [rounds, count] of [
    [100, 200_000],
    [1000, 100_000],
    [10_000, 16_000],
    [100_000, 2000],
  ]) {
    const records = many.slice(0, count);

    const one = await median(async () => {
      const start = performance.now();
      const total = process(records, rounds);

      return { time: performance.now() - start, total };
    });

    const gains = [];

    for (const threads of [2, 4, 8]) {
      const size = Math.max(1, Math.min(1000, Math.floor(count / 64)));
      const { time, total } = await median(() =>
        send(records, { packed: true, rounds, size, threads })
      );

      if (total !== one.total) {
        throw new Error("wrong total");
      }

      gains.push(`${threads} threads ${(one.time / time).toFixed(1)}x`);
    }

    console.log(`  ${((one.time / count) * 1000).toFixed(1)} us: ${gains.join(", ")}`);
  }

  await Promise.all(workers.map((worker) => worker.terminate()));
} else {
  let sum = 0;

  parentPort.on("message", (message) => {
    if (message === "total") {
      parentPort.postMessage(sum);
      sum = 0;
    } else {
      const { data, rounds } = message;
      sum += process(Array.isArray(data) ? data : jobs.unpack(data), rounds);
    }
  });
}
