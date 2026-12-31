import { read } from "../../internal/array";
import { KdTree, readKdTree } from "../../persistent/kd-tree";
import type { KdTreeData } from "../../persistent/kd-tree";
import { at, check, checkViews, countMatches, sizeAt, splitRanges } from "../parallel-protocol";
import type { FrameData, Split } from "../parallel-protocol";

export const limit = { value: 5000 };

interface NearestInput {
  readonly tree: KdTree<readonly number[], unknown>;
  readonly points: readonly (readonly number[])[];
  readonly count: number;
}

interface NearestSnapshot {
  readonly data: KdTreeData;
  readonly queryCount: number;
  readonly count: number;
}

type Hit = readonly [readonly number[], unknown, number];

let cached: {
  readonly shared: FrameData;
  readonly tree: KdTree<readonly number[], number>;
} | null = null;

export const split = (input: NearestInput, parts: number): Split<NearestSnapshot> => {
  const data = readKdTree(input.tree);
  const { width } = data;
  const pointCount = data.points.length;
  const count = Math.min(input.count, pointCount);
  const queryCount = input.points.length;

  return {
    shared: {
      ints: [new Int32Array([width, pointCount, count])],
      floats: [Float64Array.from(data.coords.flat())],
      texts: [],
    },
    parts: splitRanges(queryCount, parts).map(([start, partCount]) => ({
      ints: [new Int32Array([partCount])],
      floats: [Float64Array.from(input.points.slice(start, start + partCount).flat())],
      texts: [],
    })),
    snapshot: { data, queryCount, count },
  };
};

export const run = (shared: FrameData, part: FrameData): FrameData => {
  checkViews(shared, "Parallel nearest shared data", 1, 1, 0);
  checkViews(part, "Parallel nearest part", 1, 1, 0);
  const meta = read(shared.ints, 0);
  const invalid = "Parallel nearest dimensions are invalid";

  check(meta.length === 3, invalid);
  const width = sizeAt(meta, 0, invalid);
  const pointCount = sizeAt(meta, 1, invalid);
  const count = sizeAt(meta, 2, invalid);
  const coordinates = read(shared.floats, 0);

  check(
    coordinates.length === width * pointCount,
    "Parallel nearest coordinates have the wrong length"
  );

  const partMeta = read(part.ints, 0);

  check(partMeta.length === 1, "Parallel nearest part dimensions are invalid");
  const queryCount = sizeAt(partMeta, 0, "Parallel nearest part dimensions are invalid");
  const queries = read(part.floats, 0);

  check(queries.length === width * queryCount, "Parallel nearest queries have the wrong length");

  if (cached === null || cached.shared !== shared) {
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
  snapshot: NearestSnapshot,
  replies: readonly FrameData[]
): readonly (readonly Hit[])[] => {
  const { data, queryCount, count } = snapshot;
  const pointCount = data.points.length;
  const perQuery = Math.min(count, pointCount);
  const result: (readonly Hit[])[] = [];
  const ranges = splitRanges(queryCount, replies.length);

  for (const [partIndex, reply] of replies.entries()) {
    check(
      reply.ints.length === 2 && reply.floats.length === 1 && reply.texts.length === 0,
      "Parallel nearest reply has the wrong shape"
    );
    const counts = read(reply.ints, 0);
    const entries = read(reply.ints, 1);
    const distances = read(reply.floats, 0);
    const [, partQueryCount] = read(ranges, partIndex);
    check(counts.length === partQueryCount, "Parallel nearest reply has the wrong count length");
    check(entries.length === distances.length, "Parallel nearest arrays differ in length");
    countMatches(counts, entries.length, 1, "Parallel nearest", perQuery);
    let cursor = 0;

    for (let local = 0; local < partQueryCount; local += 1) {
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
