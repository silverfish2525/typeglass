import { read } from "../../internal/array";
import { KdTree, readKdTree } from "../../persistent/kd-tree";
import { at, check, countMatches, splitRanges } from "../parallel-protocol";
import type { FrameData, Split } from "../parallel-protocol";

export const limit = { value: 5000 };

interface NearestInput {
  readonly tree: KdTree<readonly number[], unknown>;
  readonly points: readonly (readonly number[])[];
  readonly count: number;
}

type Hit = readonly [readonly number[], unknown, number];

let cached: {
  readonly shared: FrameData;
  readonly tree: KdTree<readonly number[], number>;
} | null = null;

export const split = (input: NearestInput, parts: number): Split => {
  const data = readKdTree(input.tree);
  const { width } = data;
  const pointCount = data.points.length;

  return {
    shared: {
      ints: [new Int32Array([width, pointCount, input.count])],
      floats: [Float64Array.from(data.points.flat())],
      texts: [],
    },
    parts: splitRanges(input.points.length, parts).map(([start, queryCount]) => ({
      ints: [new Int32Array([queryCount])],
      floats: [Float64Array.from(input.points.slice(start, start + queryCount).flat())],
      texts: [],
    })),
  };
};

export const run = (shared: FrameData, part: FrameData): FrameData => {
  const meta = read(shared.ints, 0);
  const width = at(meta, 0);
  const pointCount = at(meta, 1);

  if (cached === null || cached.shared !== shared) {
    const coordinates = read(shared.floats, 0);
    const entries: (readonly [readonly number[], number])[] = [];

    for (let index = 0; index < pointCount; index += 1) {
      const point: number[] = [];

      for (let axis = 0; axis < width; axis += 1) {
        point.push(at(coordinates, index * width + axis));
      }

      entries.push([point, index]);
    }

    cached = { shared, tree: KdTree.from(entries) };
  }

  const count = at(meta, 2);
  const queryCount = at(read(part.ints, 0), 0);
  const queries = read(part.floats, 0);
  const perQuery = Math.min(count, pointCount);
  const total = queryCount * perQuery;
  const counts = new Int32Array(queryCount);
  const entries = new Int32Array(total);
  const distances = new Float64Array(total);
  let cursor = 0;

  for (let index = 0; index < queryCount; index += 1) {
    const point: number[] = [];

    for (let axis = 0; axis < width; axis += 1) {
      point.push(at(queries, index * width + axis));
    }

    const hits = cached.tree.nearestMany(point, count);
    counts[index] = hits.length;

    for (const [, entry, distance] of hits) {
      entries[cursor] = entry;
      distances[cursor] = distance;
      cursor += 1;
    }
  }

  return { ints: [counts, entries], floats: [distances], texts: [] };
};

export const join = (
  input: NearestInput,
  replies: readonly FrameData[]
): readonly (readonly Hit[])[] => {
  const data = readKdTree(input.tree);
  const pointCount = data.points.length;
  const perQuery = Math.min(input.count, pointCount);
  const result: (readonly Hit[])[] = [];
  const ranges = splitRanges(input.points.length, replies.length);

  for (const [partIndex, reply] of replies.entries()) {
    check(
      reply.ints.length === 2 && reply.floats.length === 1 && reply.texts.length === 0,
      "Parallel nearest reply has the wrong shape"
    );
    const counts = read(reply.ints, 0);
    const entries = read(reply.ints, 1);
    const distances = read(reply.floats, 0);
    const [, queryCount] = read(ranges, partIndex);
    check(counts.length === queryCount, "Parallel nearest reply has the wrong count length");
    check(entries.length === distances.length, "Parallel nearest arrays differ in length");
    countMatches(counts, entries.length, 1, "Parallel nearest", perQuery);
    let cursor = 0;

    for (let local = 0; local < queryCount; local += 1) {
      const hits: Hit[] = [];

      for (let pointIndex = 0; pointIndex < perQuery; pointIndex += 1) {
        const entry = at(entries, cursor);
        const distance = at(distances, cursor);
        cursor += 1;
        check(entry >= 0 && entry < pointCount, "Parallel nearest entry is outside the tree");
        check(Number.isFinite(distance) && distance >= 0, "Parallel nearest distance is invalid");
        hits.push(Object.freeze([read(data.points, entry), read(data.values, entry), distance]));
      }

      result.push(Object.freeze(hits));
    }
  }

  return Object.freeze(result);
};
