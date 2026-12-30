import { read } from "../../internal/array";
import { buildMatrix, readMatrix } from "../../persistent/matrix";
import type { Matrix } from "../../persistent/matrix";
import { at, check, splitRanges } from "../parallel-protocol";
import type { FrameData, Split } from "../parallel-protocol";

export const limit = { value: 8_000_000 };

interface MatrixInput {
  readonly left: Matrix;
  readonly right: Matrix;
}

let cached: { readonly shared: FrameData; readonly right: Matrix } | null = null;

export const split = (input: MatrixInput, parts: number): Split => {
  const { left, right } = input;
  const inner = left.cols;
  const { cols } = right;

  if (inner !== right.rows) {
    throw new RangeError(
      `Cannot multiply ${left.rows} x ${inner} and ${right.rows} x ${cols} matrices because ${inner} does not equal ${right.rows}.`
    );
  }

  const leftData = readMatrix(left);
  const rightData = readMatrix(right);

  return {
    shared: { ints: [new Int32Array([inner, cols])], floats: [rightData], texts: [] },
    parts: splitRanges(left.rows, parts).map(([start, count]) => ({
      ints: [new Int32Array([count])],
      floats: [new Float64Array(leftData.subarray(start * inner, (start + count) * inner))],
      texts: [],
    })),
  };
};

export const run = (shared: FrameData, part: FrameData): FrameData => {
  if (cached === null || cached.shared !== shared) {
    const right = buildMatrix(
      at(read(shared.ints, 0), 0),
      at(read(shared.ints, 0), 1),
      read(shared.floats, 0)
    );

    cached = { shared, right };
  }

  const left = buildMatrix(
    at(read(part.ints, 0), 0),
    at(read(shared.ints, 0), 0),
    read(part.floats, 0)
  );

  const result = left.multiply(cached.right);

  return { ints: [], floats: [readMatrix(result)], texts: [] };
};

export const join = (input: MatrixInput, replies: readonly FrameData[]): Matrix => {
  const { rows } = input.left;
  const { cols } = input.right;
  const data = new Float64Array(rows * cols);
  const ranges = splitRanges(rows, replies.length);

  for (const [index, reply] of replies.entries()) {
    check(
      reply.ints.length === 0 && reply.texts.length === 0 && reply.floats.length === 1,
      "Parallel matrix reply has the wrong shape"
    );
    const result = read(reply.floats, 0);
    const [start, count] = read(ranges, index);
    check(result.length === count * cols, "Parallel matrix reply has the wrong length");
    data.set(result, start * cols);
  }

  return buildMatrix(rows, cols, data);
};
