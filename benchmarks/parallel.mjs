/**
 * How much the four heavy jobs gain from several worker threads.
 *
 * Usage: node parallel.mjs
 */
import { availableParallelism } from "node:os";

import { allDistances } from "../dist/all-distances.js";
import { Graph } from "../dist/graph.js";
import { KdTree } from "../dist/kd-tree.js";
import { Matrix } from "../dist/matrix.js";
import { createPool } from "../dist/parallel.js";
import { WordMatcher } from "../dist/word-matcher.js";

const THREAD_COUNTS = [2, 4, 8];
const REPEATS = 3;

const createRandom = (seed) => {
  let state = seed;

  return (limit) => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;

    return (state >>> 0) % limit;
  };
};

const random = createRandom(1);
const makeMatrix = (size) =>
  Matrix.from(Array.from({ length: size }, () => Array.from({ length: size }, () => random(10))));
const left = makeMatrix(1000);
const right = makeMatrix(1000);

const edges = {};
const vertexCount = 2000;

for (let index = 0; index < vertexCount; index += 1) {
  const from = `v${index}`;
  edges[from] = Array.from({ length: 5 }, () => `v${random(vertexCount)}`);
}

const graph = Graph.from(edges);
const weight = (from, to) => 1 + ((from.length + to.length) % 3);

const letters = "abcdefghij";
const wordCount = 1000;
const textCount = 2000;
const textLength = 5000;
const words = Array.from({ length: wordCount }, () =>
  Array.from({ length: 4 + random(5) }, () => letters[random(letters.length)]).join("")
);
const matcher = WordMatcher.from(words);
const texts = Array.from({ length: textCount }, () =>
  Array.from({ length: textLength }, () => letters[random(letters.length)]).join("")
);

const pointCount = 100_000;
const coordinate = () => random(1_000_000) / 1_000_000;
const points = Array.from({ length: pointCount }, () => [coordinate(), coordinate(), coordinate()]);
const tree = KdTree.from(points.map((point, index) => [point, index]));

const jobs = [
  ["multiply 1,000 x 1,000", () => left.multiply(right), (pool) => pool.multiply(left, right)],
  ["all distances, 2,000 vertices", () => allDistances(graph), (pool) => pool.allDistances(graph)],
  [
    "the same with weights",
    () => allDistances(graph, weight),
    (pool) => pool.allDistances(graph, weight),
  ],
  [
    "1,000 words in 10 MB of text",
    () => texts.map((text) => [...matcher.matches(text)]),
    (pool) => pool.findWords(matcher, texts),
  ],
  [
    "nearest 10 of 100,000 points",
    () => points.map((point) => tree.nearestMany(point, 10)),
    (pool) => pool.nearest(tree, points, 10),
  ],
];

const median = async (run) => {
  const times = [];

  for (let index = 0; index < REPEATS; index += 1) {
    const start = performance.now();
    await run();
    times.push(performance.now() - start);
  }

  return times.toSorted((leftTime, rightTime) => leftTime - rightTime)[REPEATS >> 1];
};

console.log(
  `Median of ${REPEATS} runs, with a warm-up run for each pool (${availableParallelism()} cores)`
);

for (const [name, normal, parallel] of jobs) {
  const normalTime = await median(normal);
  const gains = [];

  for (const threads of THREAD_COUNTS) {
    const pool = createPool({ threads });

    try {
      await parallel(pool);
      const time = await median(() => parallel(pool));

      gains.push(`${threads} threads ${time.toFixed(0)} ms ${(normalTime / time).toFixed(1)}x`);
    } finally {
      pool.close();
    }
  }

  console.log(`${name.padEnd(32)} normal ${normalTime.toFixed(0)} ms | ${gains.join(" | ")}`);
}
