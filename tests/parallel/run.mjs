// oxlint-disable import/no-nodejs-modules, node/no-sync, node/no-top-level-await, no-console, vitest/require-hook, typescript/no-unsafe-assignment, typescript/no-unsafe-member-access, typescript/no-unsafe-call, typescript/no-unsafe-return, typescript/no-unsafe-argument -- This standalone Node test reads package.json and reports its result.
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

import { distancesFrom, shortestPath } from "../../dist/graph-algorithms.js";
import { Graph, KdTree, Matrix, WordMatcher } from "../../dist/index.js";
import { createPool } from "../../dist/parallel.js";
import * as graphJob from "../../dist/threads/jobs/graph.js";
import * as matrixJob from "../../dist/threads/jobs/matrix.js";
import * as nearestJob from "../../dist/threads/jobs/nearest.js";
import * as wordsJob from "../../dist/threads/jobs/words.js";
import { PARALLEL_VERSION } from "../../dist/threads/parallel-protocol.js";

const parsed = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf-8"));
const { version } = parsed;

if (version !== PARALLEL_VERSION) {
  throw new Error(`Parallel version ${PARALLEL_VERSION} does not match package.json ${version}`);
}

const same = (left, right, label) => {
  if (JSON.stringify(left) !== JSON.stringify(right)) {
    throw new Error(`${label}: ${JSON.stringify(left)} !== ${JSON.stringify(right)}`);
  }
};

matrixJob.limit.value = 1;

graphJob.limit.value = 1;

wordsJob.limit.value = 1;

nearestJob.limit.value = 1;

const start = performance.now();
const pool = createPool();

const left = Matrix.from(
  Array.from({ length: 240 }, (_row, row) =>
    Array.from({ length: 120 }, (_column, column) => (row * 7 + column * 3) % 17)
  )
);

const right = Matrix.from(
  Array.from({ length: 120 }, (_row, row) =>
    Array.from({ length: 90 }, (_column, column) => (row + column * 5) % 13)
  )
);

const product = await pool.multiply(left, right);
const expectedProduct = left.multiply(right);

for (let row = 0; row < expectedProduct.rows; row += 1) {
  for (let column = 0; column < expectedProduct.cols; column += 1) {
    if (product.tryGet(row, column) !== expectedProduct.tryGet(row, column)) {
      throw new Error("matrix mismatch");
    }
  }
}

const names = Array.from({ length: 360 }, (_value, index) => `v${index}`);

const adjacency = Object.fromEntries(
  names.map((name, index) => [
    name,
    [names[(index + 1) % names.length], names[(index * 7 + 3) % names.length]],
  ])
);

const graph = Graph.from(adjacency);
const table = await pool.allDistances(graph);
const weight = (from, to) => ((from.length * 3 + to.length) % 5) + 1;
const weighted = await pool.allDistances(graph, weight);

for (const source of names.filter((_name, index) => index % 31 === 0)) {
  const normal = distancesFrom(graph, source);
  const actual = table.distancesFrom(source);
  same(
    [...actual.entries()].toSorted((a, b) => a[0].localeCompare(b[0])),
    [...normal.entries()].toSorted((a, b) => a[0].localeCompare(b[0])),
    `unweighted ${source}`
  );

  for (const target of names.slice(0, 20)) {
    const expected = normal.get(target);

    if (table.distance(source, target) !== expected) {
      throw new Error("distance mismatch");
    }

    const path = shortestPath(graph, source, target, weight);

    if (weighted.distance(source, target) !== path?.distance) {
      throw new Error("weighted distance mismatch");
    }
  }
}

const words = WordMatcher.from(["alpha", "beta", "gamma", "delta", "epsilon", "zeta"]);

const texts = Array.from(
  { length: 420 },
  (_value, index) => "alpha beta gamma delta epsilon zeta ".repeat(40) + String(index)
);

const found = await pool.findWords(words, texts);

for (let index = 0; index < texts.length; index += 1) {
  const expected = [...words.matches(texts[index])].map((hit) => hit.word);
  const actual = found[index].map((hit) => hit.word);

  if (actual.length !== expected.length || actual.some((word, at) => word !== expected[at])) {
    throw new Error("word mismatch");
  }
}

const points = Array.from({ length: 6000 }, (_value, index) => [
  (index * 13) % 97,
  (index * 29) % 89,
  (index * 41) % 83,
]);

const tree = KdTree.from(points.map((point, index) => [point, index]));
const queries = points.slice(0, 480);
const nearest = await pool.nearest(tree, queries, 4);

for (let index = 0; index < queries.length; index += 1) {
  const expected = tree.nearestMany(queries[index], 4);
  const actual = nearest[index];

  if (actual.length !== expected.length) {
    throw new Error("nearest count mismatch");
  }

  for (let hit = 0; hit < expected.length; hit += 1) {
    if (actual[hit][1] !== expected[hit][1] || Math.abs(actual[hit][2] - expected[hit][2]) > 1e-9) {
      throw new Error("nearest mismatch");
    }
  }
}

const alreadyAborted = new AbortController();
const abortReason = { cancelled: true };

alreadyAborted.abort(abortReason);

let alreadyAbortedError = null;

try {
  await pool.multiply(Matrix.from([[1]]), Matrix.from([[2]]), { signal: alreadyAborted.signal });
} catch (error) {
  alreadyAbortedError = error;
}

if (alreadyAbortedError !== abortReason) {
  throw new Error("already aborted job did not reject with its reason");
}

const abortLeft = Matrix.from(
  Array.from({ length: 1200 }, (_row, row) =>
    Array.from({ length: 600 }, (_column, column) => (row * 7 + column * 3) % 17)
  )
);

const abortRight = Matrix.from(
  Array.from({ length: 600 }, (_row, row) =>
    Array.from({ length: 400 }, (_column, column) => (row + column * 5) % 13)
  )
);

const normalStarted = performance.now();
const normalAbortProduct = abortLeft.multiply(abortRight);
const normalDuration = performance.now() - normalStarted;

if (normalAbortProduct.cols !== 400) {
  throw new Error("normal matrix mismatch");
}

const runningController = new AbortController();
const runningReason = "cancel while running";
const runningStarted = performance.now();
const running = pool.multiply(abortLeft, abortRight, { signal: runningController.signal });

await delay(5);

runningController.abort(runningReason);

let runningError = null;

try {
  await running;
} catch (error) {
  runningError = error;
}

const abortedDuration = performance.now() - runningStarted;

if (runningError !== runningReason) {
  throw new Error("running aborted job did not reject with its reason");
}

if (abortedDuration >= normalDuration / 2) {
  throw new Error(
    `aborted job took ${abortedDuration.toFixed(1)}ms; normal job takes ${normalDuration.toFixed(1)}ms`
  );
}

const afterAbort = await pool.multiply(left, right);

for (let row = 0; row < expectedProduct.rows; row += 1) {
  for (let column = 0; column < expectedProduct.cols; column += 1) {
    if (afterAbort.tryGet(row, column) !== expectedProduct.tryGet(row, column)) {
      throw new Error("matrix mismatch after abort");
    }
  }
}

const elapsed = performance.now() - start;

// Catches a pool that hangs. Shared CI machines are several times slower than a laptop.
if (elapsed >= 15_000) {
  throw new Error(`Parallel program took ${elapsed.toFixed(0)}ms`);
}

console.log(`parallel ok in ${elapsed.toFixed(0)}ms`);
