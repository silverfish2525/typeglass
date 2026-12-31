import { computeGraphRows, makeTable, snapshotGraph } from "../../algorithms/all-distances";
import type { DistanceTable } from "../../algorithms/all-distances";
import { read } from "../../internal/array";
import type { AnyGraph } from "../../persistent/graph";
import { at, check, checkViews, sizeAt, splitRanges } from "../parallel-protocol";
import type { FrameData, Split } from "../parallel-protocol";

export const limit = { value: 5_000_000 };

interface GraphInput {
  readonly graph: AnyGraph;
  readonly weight?: ((from: string, to: string) => number) | undefined;
}

interface GraphSnapshot {
  readonly names: readonly string[];
}

export const split = (input: GraphInput, parts: number): Split<GraphSnapshot> => {
  const names = input.graph.vertices();
  const { offsets, targets, weights } = snapshotGraph(input.graph, input.weight);
  const count = offsets.length - 1;

  return {
    shared: { ints: [offsets, targets], floats: weights === null ? [] : [weights], texts: [] },
    parts: splitRanges(count, parts).map(([start, partCount]) => ({
      ints: [new Int32Array([start, partCount])],
      floats: [],
      texts: [],
    })),
    snapshot: { names },
  };
};

export const run = (shared: FrameData, part: FrameData): FrameData => {
  check(
    shared.ints.length === 2 &&
      (shared.floats.length === 0 || shared.floats.length === 1) &&
      shared.texts.length === 0,
    "Parallel graph shared data has the wrong number of views"
  );
  checkViews(part, "Parallel graph part", 1, 0, 0);
  const offsets = read(shared.ints, 0);
  const targets = read(shared.ints, 1);
  const vertices = offsets.length - 1;

  check(
    vertices >= 0 && at(offsets, vertices) === targets.length,
    "Parallel graph offsets are invalid"
  );
  let previous = 0;

  for (let index = 0; index <= vertices; index += 1) {
    const value = at(offsets, index);

    check(value >= previous && value <= targets.length, "Parallel graph offsets are invalid");
    previous = value;
  }

  const weights = shared.floats.length === 0 ? null : read(shared.floats, 0);

  if (weights !== null) {
    check(weights.length === targets.length, "Parallel graph weights do not match targets");
  }

  const meta = read(part.ints, 0);
  const invalid = "Parallel graph part dimensions are invalid";

  check(meta.length === 2, invalid);
  const start = sizeAt(meta, 0, invalid);
  const partCount = sizeAt(meta, 1, invalid);

  check(start + partCount <= vertices, "Parallel graph part range is invalid");
  const rows = computeGraphRows(offsets, targets, weights, start, partCount);

  return { ints: [], floats: [rows], texts: [] };
};

export const join = (snapshot: GraphSnapshot, replies: readonly FrameData[]): DistanceTable => {
  const { names } = snapshot;
  const count = names.length;
  const rows = new Float64Array(count * count);
  const ranges = splitRanges(count, replies.length);

  for (const [index, reply] of replies.entries()) {
    check(
      reply.ints.length === 0 && reply.texts.length === 0 && reply.floats.length === 1,
      "Parallel graph reply has the wrong shape"
    );
    const part = read(reply.floats, 0);
    const [start, partCount] = read(ranges, index);
    check(part.length === partCount * count, "Parallel graph reply has the wrong length");

    for (const value of part) {
      check(!Number.isNaN(value), "Parallel graph reply contains NaN");
    }

    rows.set(part, start * count);
  }

  return makeTable(names, rows);
};
