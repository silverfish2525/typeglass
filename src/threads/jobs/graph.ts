import { computeGraphRows, makeTable, snapshotGraph } from "../../algorithms/all-distances";
import type { DistanceTable } from "../../algorithms/all-distances";
import { read } from "../../internal/array";
import type { AnyGraph } from "../../persistent/graph";
import { at, check, splitRanges } from "../parallel-protocol";
import type { FrameData, Split } from "../parallel-protocol";

export const limit = { value: 5_000_000 };

interface GraphInput {
  readonly graph: AnyGraph;
  readonly weight?: ((from: string, to: string) => number) | undefined;
}

export const split = (input: GraphInput, parts: number): Split => {
  const { offsets, targets, weights } = snapshotGraph(input.graph, input.weight);
  const count = offsets.length - 1;

  return {
    shared: { ints: [offsets, targets], floats: weights === null ? [] : [weights], texts: [] },
    parts: splitRanges(count, parts).map(([start, partCount]) => ({
      ints: [new Int32Array([start, partCount])],
      floats: [],
      texts: [],
    })),
  };
};

export const run = (shared: FrameData, part: FrameData): FrameData => {
  const meta = read(part.ints, 0);

  const rows = computeGraphRows(
    read(shared.ints, 0),
    read(shared.ints, 1),
    shared.floats.length === 0 ? null : read(shared.floats, 0),
    at(meta, 0),
    at(meta, 1)
  );

  return { ints: [], floats: [rows], texts: [] };
};

export const join = (input: GraphInput, replies: readonly FrameData[]): DistanceTable => {
  const names = input.graph.vertices();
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
