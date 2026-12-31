import { read } from "../../internal/array";
import { buildMatrix, readMatrix } from "../../persistent/matrix";
import type { Matrix } from "../../persistent/matrix";
import { check, checkViews, sizeAt, splitRanges } from "../parallel-protocol";
import type { FrameData, Split } from "../parallel-protocol";

export const limit = { value: 8_000_000 };

interface MatrixInput {
  readonly left: Matrix;
  readonly right: Matrix;
}

interface MatrixSnapshot {
  readonly rows: number;
  readonly cols: number;
}

let cached: { readonly shared: FrameData; readonly right: Matrix } | null = null;

export const split = (input: MatrixInput, parts: number): Split<MatrixSnapshot> => {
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
    snapshot: { rows: left.rows, cols },
  };
};

export const run = (shared: FrameData, part: FrameData): FrameData => {
  checkViews(shared, "Parallel matrix shared data", 1, 1, 0);
  checkViews(part, "Parallel matrix part", 1, 1, 0);
  const meta = read(shared.ints, 0);
  const partMeta = read(part.ints, 0);
  const invalid = "Parallel matrix dimensions are invalid";

  check(meta.length === 2, invalid);
  const inner = sizeAt(meta, 0, invalid);
  const cols = sizeAt(meta, 1, invalid);
  const rightData = read(shared.floats, 0);

  check(rightData.length === inner * cols, "Parallel matrix right data has the wrong length");
  check(partMeta.length === 1, "Parallel matrix part dimensions are invalid");
  const count = sizeAt(partMeta, 0, "Parallel matrix part dimensions are invalid");
  const leftData = read(part.floats, 0);

  check(leftData.length === count * inner, "Parallel matrix left data has the wrong length");

  if (cached === null || cached.shared !== shared) {
    const right = buildMatrix(inner, cols, rightData);

    cached = { shared, right };
  }

  const left = buildMatrix(count, inner, leftData);
  const result = left.multiply(cached.right);

  return { ints: [], floats: [readMatrix(result)], texts: [] };
};

export const join = (snapshot: MatrixSnapshot, replies: readonly FrameData[]): Matrix => {
  const { rows, cols } = snapshot;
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
