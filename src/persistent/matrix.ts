import type {
  IndexGuard,
  IndexUnion,
  SingleDimension,
  StaticDimensionDigits,
} from "../types/index-range";
import type { IsPlainNumberLiteral, UnsignedIntegerLess } from "../types/integer";
import type { Checked, IsUnion, IsUntyped, Settle } from "../types/literal";
import type {
  AddMatrixData,
  MatrixCell,
  MultiplyMatrixData,
  Transposed,
} from "../types/matrix-cell";

/**
 * The rows accepted by `Matrix.of` and `Matrix.from`: an outer array-like collection of numeric
 * rows.
 *
 * @group types
 */
type NumberRows = readonly (readonly number[])[];

/** Successful addition proves both dimensions, including any overlap of literal unions. */
type MergedDimension<Left extends number, Right extends number> = Left & Right;

/** Report dimension sets that cannot agree at runtime. */
type EqualDimensions<Left extends number, Right extends number> = [Left & Right] extends [never]
  ? `Cannot multiply: left columns (${Left}) must equal right rows (${Right})`
  : never;

type AddCompatible<
  LeftRows extends number,
  LeftCols extends number,
  RightRows extends number,
  RightCols extends number,
> = [LeftRows & RightRows] extends [never]
  ? `Cannot add: left rows (${LeftRows}) must equal right rows (${RightRows})`
  : [LeftCols & RightCols] extends [never]
    ? `Cannot add: left columns (${LeftCols}) must equal right columns (${RightCols})`
    : never;

/**
 * The length a row can have from its static type. A mutable array or tuple is `number` because its
 * length can change after it is typed; a readonly tuple keeps its exact literal length.
 */
type PossibleRowLength<Row> = Row extends readonly number[]
  ? Row extends number[]
    ? number
    : number extends Row["length"]
      ? number
      : Row["length"]
  : number;

/**
 * A row contributes a fixed column constraint only when every possible member is a readonly tuple
 * with the same single literal length. A union of different lengths or any dynamic member yields
 * `never`, because runtime validation must decide the common length.
 */
type FixedRowLength<Row> =
  number extends PossibleRowLength<Row>
    ? never
    : true extends IsUnion<PossibleRowLength<Row>>
      ? never
      : PossibleRowLength<Row>;

/**
 * Per-position fixed row lengths for a tuple input. Homomorphic mapping preserves the tuple
 * positions, so the union of these values reports conflicting fixed lengths across rows.
 */
type FixedRowLengths<Input extends NumberRows> = {
  readonly [Key in keyof Input]: FixedRowLength<Input[Key]>;
};

/**
 * The union of all fixed row-length constraints in the input.
 */
type FixedRowLengthUnion<Input extends NumberRows> = FixedRowLengths<Input>[number];

/**
 * The outer input only contributes literal dimensions when it is a readonly tuple (not a mutable
 * array, not a plain readonly array with an unknown length, and not a union).
 */
type ReadonlyTupleRows<Input extends NumberRows> = number extends Input["length"]
  ? never
  : IsUnion<Input> extends true
    ? never
    : Input extends (readonly number[])[]
      ? never
      : Input extends readonly []
        ? Input
        : Input extends readonly [readonly number[], ...NumberRows]
          ? Input
          : never;

/**
 * The exact or dynamic row count inferred from an input.
 */
type RowsOf<Input extends NumberRows> = [ReadonlyTupleRows<Input>] extends [never]
  ? number
  : Input["length"];

/**
 * The exact or dynamic column count inferred from an input.
 */
type ColsOf<Input extends NumberRows> = [ReadonlyTupleRows<Input>] extends [never]
  ? number
  : Input extends readonly []
    ? 0
    : [FixedRowLengthUnion<Input>] extends [never]
      ? number
      : true extends IsUnion<FixedRowLengthUnion<Input>>
        ? number
        : number extends FixedRowLengthUnion<Input>
          ? number
          : FixedRowLengthUnion<Input>;

/**
 * Whether the static row tuple contains at least two different fixed row lengths. Such an input
 * cannot be rectangular for any runtime values and is rejected at compile time.
 */
type IsProvablyRagged<Input extends NumberRows> = [ReadonlyTupleRows<Input>] extends [never]
  ? false
  : true extends IsUnion<FixedRowLengthUnion<Input>>
    ? true
    : false;

/**
 * The input guard that rejects a provably ragged readonly tuple while keeping one-argument calls.
 */
type ValidRowsInput<Input extends NumberRows> =
  IsProvablyRagged<Input> extends true ? "All matrix rows must have equal length" : unknown;

/**
 * Whether a single literal index is definitely not a valid array index, such as a negative or
 * fractional literal.
 */
type DefinitelyInvalidIndex<Index extends number> = [SingleDimension<Index>] extends [never]
  ? false
  : `${SingleDimension<Index>}` extends `-${string}` | `${string}.${string}`
    ? true
    : false;

/**
 * Whether a literal index is definitely outside a literal dimension. Dynamic, union and
 * non-canonical bounds stay conservative and return `false`.
 */
type DefinitelyOutOfBounds<Size extends number, Index extends number> = [
  Settle<Size, number>,
] extends [0]
  ? true
  : DefinitelyInvalidIndex<Index> extends true
    ? true
    : [StaticDimensionDigits<Size>] extends [never]
      ? false
      : [StaticDimensionDigits<Index>] extends [never]
        ? false
        : UnsignedIntegerLess<
              StaticDimensionDigits<Index>,
              StaticDimensionDigits<Size>
            > extends true
          ? false
          : true;

/**
 * The parameter guard that rejects provably out-of-bounds literal indices at compile time.
 */
type InvalidDimension<N extends number> = N extends number
  ? number extends N
    ? false
    : IsPlainNumberLiteral<N> extends true
      ? DefinitelyInvalidIndex<N> extends true
        ? true
        : `${N}` extends `${string}e${string}`
          ? true
          : [StaticDimensionDigits<N>] extends [never]
            ? false
            : UnsignedIntegerLess<"9007199254740991", StaticDimensionDigits<N>>
      : false
  : never;

type ValidDimension<N extends number> =
  true extends InvalidDimension<N> ? "Matrix dimensions must be nonnegative safe integers" : never;

type ValidIndex<Size extends number, Index extends number> =
  IsUntyped<Index> extends true
    ? never
    : true extends InvalidDimension<Index>
      ? "Matrix index must be a nonnegative safe integer. Check hasRow/hasCol or use tryGet()."
      : true extends DefinitelyOutOfBounds<Size, Index>
        ? "Matrix index may be outside its axis. Check hasRow/hasCol or use tryGet()."
        : AllKnown<Size, Index> extends false
          ? "Matrix index is not provably inside its axis. Check hasRow/hasCol or use tryGet()."
          : never;

type KnownIndex<Size extends number, Index extends number> = Index extends number
  ? IsPlainNumberLiteral<Index> extends true
    ? [StaticDimensionDigits<Size>] extends [never]
      ? false
      : [StaticDimensionDigits<Index>] extends [never]
        ? false
        : UnsignedIntegerLess<StaticDimensionDigits<Index>, StaticDimensionDigits<Size>>
    : false
  : never;

type AllKnown<Size extends number, Index extends number> = [Index] extends [never]
  ? false
  : false extends KnownIndex<Size, Index>
    ? false
    : true;

/** Mutable or variadic rows cannot establish a permanent positional value. */
/** An any cell would otherwise pass every later test, such as whether all cells are zero. */
type TypedCells<Row extends readonly number[]> = {
  readonly [J in keyof Row]: Settle<Row[J], number>;
};

/** Distribute over row alternatives so a mutable or variable-length arm cannot fix positions. */
type SnapshotRow<Row extends readonly number[]> = Row extends number[]
  ? readonly number[]
  : number extends Row["length"]
    ? readonly number[]
    : TypedCells<Row>;

type Snapshot<Input extends NumberRows> = [ReadonlyTupleRows<Input>] extends [never]
  ? NumberRows
  : {
      readonly [I in keyof Input]: Input[I] extends readonly number[]
        ? SnapshotRow<Input[I]>
        : never;
    };

type Cell<
  R extends number,
  C extends number,
  I extends number,
  J extends number,
  Data extends NumberRows,
> = I extends number
  ? J extends number
    ? true extends
        | DefinitelyOutOfBounds<R, I>
        | DefinitelyOutOfBounds<C, J>
        | InvalidDimension<I>
        | InvalidDimension<J>
      ? undefined
      : false extends KnownIndex<R, I> | KnownIndex<C, J>
        ? MatrixCell<Data, I, J> | undefined
        : MatrixCell<Data, I, J>
    : never
  : never;

const isValidDimension = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

const createZeroedData = (rows: number, cols: number, length: number): Float64Array => {
  try {
    return new Float64Array(length);
  } catch {
    throw new RangeError(`Could not allocate space for a ${rows} x ${cols} matrix.`);
  }
};

const isRowsArray = (value: NumberRows): boolean => Array.isArray(value);

const isNumberRow = (value: readonly number[] | undefined): value is readonly number[] =>
  value !== undefined && Array.isArray(value);

/** Arithmetic loops access dense storage within validated dimensions. */
const readCell = (data: Float64Array, index: number): number => data[index] ?? Number.NaN;

const TILE = 32;

const matrixToken: unique symbol = Symbol("Matrix");

/** @internal */
// oxlint-disable-next-line import/no-mutable-exports, init-declarations -- Filled by the class static block.
export let readMatrix: (matrix: Matrix) => Float64Array;

/** @internal */
// oxlint-disable-next-line import/no-mutable-exports, init-declarations -- Filled by the class static block.
export let buildMatrix: (rows: number, cols: number, data: Float64Array) => Matrix;

type MatrixRowUnion<S> =
  S extends Matrix<infer R, infer _C, infer _D>
    ? R extends number
      ? IndexUnion<R>
      : never
    : never;

type MatrixColUnion<S> =
  S extends Matrix<infer _R, infer C, infer _D>
    ? C extends number
      ? IndexUnion<C>
      : never
    : never;

type MatrixRowGuardFlags<S, Row extends number> =
  S extends Matrix<infer R, infer _C, infer _D>
    ? [IndexGuard<R, Row>] extends [never]
      ? false
      : true
    : never;

type MatrixColGuardFlags<S, Col extends number> =
  S extends Matrix<infer _R, infer C, infer _D>
    ? [IndexGuard<C, Col>] extends [never]
      ? false
      : true
    : never;

type MatrixRowGuard<S, Row extends number> =
  false extends MatrixRowGuardFlags<S, Row> ? never : unknown;

type MatrixColGuard<S, Col extends number> =
  false extends MatrixColGuardFlags<S, Col> ? never : unknown;

type GetRowProblem<S, Row extends number> =
  S extends Matrix<infer R, infer _C, infer _D> ? ValidIndex<R, Row> : never;

type GetColProblem<S, Col extends number> =
  S extends Matrix<infer _R, infer C, infer _D> ? ValidIndex<C, Col> : never;

type MatrixGet<S, Row extends number, Col extends number> =
  S extends Matrix<infer R, infer C, infer D> ? Cell<R, C, Row, Col, D> : never;

type MatrixTranspose<S> =
  S extends Matrix<infer R, infer C, infer D> ? Matrix<C, R, Transposed<D>> : never;

/**
 * The problem itself, but not before the matrix types are known. Without the inference, TypeScript
 * resolves the problem of two type parameters with their constraint and accepts any pair.
 */
type PairProblem<Problem> = Problem extends infer Result ? Result : never;

type AddPairGuard<S, Other> = PairProblem<
  S extends Matrix<infer R, infer C, infer _D>
    ? Other extends Matrix<infer OR, infer OC, infer _OD>
      ? AddCompatible<R, C, OR, OC>
      : never
    : never
>;

type MatrixAdd<S, Other> =
  S extends Matrix<infer R, infer C, infer D>
    ? Other extends Matrix<infer OR, infer OC, infer OD>
      ? Matrix<MergedDimension<R, OR>, MergedDimension<C, OC>, AddMatrixData<D, OD>>
      : never
    : never;

export type MultiplyPairGuard<S, Other> = PairProblem<
  S extends Matrix<infer _R, infer C, infer _D>
    ? Other extends Matrix<infer OR, infer _OC, infer _OD>
      ? EqualDimensions<C, OR>
      : never
    : never
>;

export type MatrixMultiply<S, Other> =
  S extends Matrix<infer R, infer C, infer D>
    ? Other extends Matrix<infer OR, infer OC, infer OD>
      ? Matrix<R, OC, MultiplyMatrixData<C & OR, D, OD>>
      : never
    : never;

/**
 * An immutable dense matrix of numbers backed by one contiguous encapsulated `Float64Array` in
 * row-major order.
 *
 * `Rows` and `Cols` are exact literal dimensions when known and `number` for dynamic dimensions.
 * Instances are created only through validated static factories; their dimensions are immutable
 * and their storage is never exposed or mutated.
 *
 * Construction rejects provably ragged readonly tuples at compile time and throws native
 * `TypeError` or `RangeError` for invalid dynamic input. Operations reject statically impossible
 * calls at compile time and throw a descriptive native error for invalid dynamic calls.
 *
 * @typeParam Rows - Row count, an exact literal or `number`.
 * @typeParam Cols - Column count, an exact literal or `number`.
 * @typeParam Data - Immutable cell values inferred from fixed inputs. Arithmetic preserves provable safe integer cells.
 * @group constructors
 */
export class Matrix<
  const out Rows extends number = number,
  const out Cols extends number = number,
  const out Data extends NumberRows = NumberRows,
> {
  readonly #rows: Rows;
  readonly #cols: Cols;
  readonly #data: Float64Array;

  static {
    readMatrix = (matrix: Matrix): Float64Array => matrix.#data;
    buildMatrix = (rows: number, cols: number, data: Float64Array): Matrix =>
      new Matrix(matrixToken, rows, cols, data);
  }

  constructor(key: typeof matrixToken, rows: Rows, cols: Cols, data: Float64Array) {
    if (key !== matrixToken) {
      throw new TypeError("Use Matrix.of, Matrix.from, or Matrix.zeros to construct a Matrix.");
    }

    this.#rows = rows;
    this.#cols = cols;
    this.#data = data;
  }

  /**
   * The immutable row count.
   *
   * @complexity O(1).
   */
  get rows(): Rows {
    return this.#rows;
  }

  /**
   * The immutable column count.
   *
   * @complexity O(1).
   */
  get cols(): Cols {
    return this.#cols;
  }

  static #build(rows: NumberRows): Matrix {
    if (!isRowsArray(rows)) {
      throw new TypeError("Matrix rows must be an array of numeric rows.");
    }

    const rowCount = rows.length;

    if (rowCount === 0) {
      return new Matrix(matrixToken, 0, 0, new Float64Array(0));
    }

    // oxlint-disable-next-line eslint/prefer-destructuring -- Reading row zero by position avoids the outer array's iterator.
    const firstRow = rows[0];

    if (!isNumberRow(firstRow)) {
      throw new TypeError("Matrix row 0 must be an array.");
    }

    const colCount = firstRow.length;

    for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
      const row = rows[rowIndex];

      if (!isNumberRow(row)) {
        throw new TypeError(`Matrix row ${rowIndex} must be an array.`);
      }

      if (row.length !== colCount) {
        throw new RangeError(
          `Matrix row ${rowIndex} has ${row.length} columns; expected ${colCount}.`
        );
      }
    }

    const total = rowCount * colCount;

    if (!Number.isSafeInteger(total)) {
      throw new RangeError(
        `Matrix dimensions ${rowCount} x ${colCount} must be non-negative safe integers with a safe length.`
      );
    }

    const data = createZeroedData(rowCount, colCount, total);

    for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
      const row = rows[rowIndex];

      if (!isNumberRow(row)) {
        throw new TypeError(`Matrix row ${rowIndex} must be an array.`);
      }

      const offset = rowIndex * colCount;

      for (let columnIndex = 0; columnIndex < colCount; columnIndex += 1) {
        const value = row[columnIndex];

        if (typeof value !== "number") {
          throw new TypeError(`Expected a number at (${rowIndex}, ${columnIndex}).`);
        }

        data[offset + columnIndex] = value;
      }
    }

    return new Matrix(matrixToken, rowCount, colCount, data);
  }

  /**
   * Builds a matrix from readonly rows, preserving exact tuple dimensions.
   *
   * Empty input gives `0 x 0`. Fixed readonly tuples keep their dimensions. Mutable arrays,
   * plain arrays, unions, and dynamic row lengths widen dimensions to `number`. Provably ragged
   * readonly tuples are rejected at compile time. Dynamic ragged input throws a descriptive
   * `RangeError`; non-array input throws a `TypeError`.
   *
   * @complexity O(rows * cols) time and O(rows * cols) space.
   */
  static of<const Input extends NumberRows>(
    rows: Input & ValidRowsInput<Input>
  ): Matrix<RowsOf<Input>, ColsOf<Input>, Snapshot<Input>>;
  static of(rows: NumberRows): Matrix {
    return Matrix.#build(rows);
  }

  /**
   * Alias of `Matrix.of` for dynamic and literal row inputs.
   *
   * Readonly tuples infer exact dimensions, dynamic inputs infer `number` dimensions, provably
   * ragged readonly tuples are rejected at compile time, and dynamic invalid input throws a native
   * error.
   *
   * @complexity O(rows * cols) time and O(rows * cols) space.
   */
  static from<const Input extends NumberRows>(
    rows: Input & ValidRowsInput<Input>
  ): Matrix<RowsOf<Input>, ColsOf<Input>, Snapshot<Input>>;
  static from(rows: NumberRows): Matrix {
    return Matrix.#build(rows);
  }

  /**
   * Allocates a zero-filled matrix with exact dimensions.
   *
   * Zero rows and zero columns are valid and preserved: `Matrix.zeros(0, 3)` is a `0 x 3` matrix
   * and `Matrix.zeros(2, 0)` is a `2 x 0` matrix. Negative, fractional, non-finite, overflowing, or
   * unallocatable dimensions throw a descriptive `RangeError`.
   *
   * @complexity O(rows * cols) time and O(rows * cols) space.
   */
  static zeros<const ZeroRows extends number, const ZeroCols extends number>(
    rows: Checked<ValidDimension<ZeroRows>, ZeroRows>,
    cols: Checked<ValidDimension<ZeroCols>, ZeroCols>
  ): Matrix<ZeroRows, ZeroCols, readonly (readonly 0[])[]>;
  static zeros(rows: number, cols: number): Matrix {
    if (!isValidDimension(rows) || !isValidDimension(cols)) {
      throw new RangeError(
        `Matrix dimensions ${rows} x ${cols} must be non-negative safe integers with a safe length.`
      );
    }

    const length = rows * cols;

    if (!Number.isSafeInteger(length)) {
      throw new RangeError(
        `Matrix dimensions ${rows} x ${cols} must be non-negative safe integers with a safe length.`
      );
    }

    return new Matrix(matrixToken, rows, cols, createZeroedData(rows, cols, length));
  }

  /**
   * Returns a transposed copy without modifying this matrix. Copies work in 32 by 32 tiles.
   *
   * @complexity O(rows * cols) time and O(rows * cols) extra space.
   */
  transpose<S extends Matrix>(this: S): MatrixTranspose<S>;
  transpose(): Matrix {
    const rowCount: number = this.#rows;
    const colCount: number = this.#cols;

    if (this.#data.length === 0) {
      return new Matrix<Cols, Rows, Transposed<Data>>(
        matrixToken,
        this.#cols,
        this.#rows,
        this.#data
      );
    }

    const transposed = new Float64Array(this.#data.length);

    // Square tiles keep both the source rows and the target rows in cache.
    for (let top = 0; top < rowCount; top += TILE) {
      const bottom = Math.min(top + TILE, rowCount);

      for (let start = 0; start < colCount; start += TILE) {
        const end = Math.min(start + TILE, colCount);

        for (let row = top; row < bottom; row += 1) {
          for (let column = start; column < end; column += 1) {
            transposed[column * rowCount + row] = readCell(this.#data, row * colCount + column);
          }
        }
      }
    }

    return new Matrix<Cols, Rows, Transposed<Data>>(
      matrixToken,
      this.#cols,
      this.#rows,
      transposed
    );
  }

  /**
   * Adds another matrix element by element.
   *
   * Statically different exact dimensions are rejected at compile time. Unknown dynamic dimensions
   * are checked at runtime and throw a descriptive `RangeError` on mismatch. The matrix keeps every
   * exact literal dimension either operand constrains. The compiler evaluates requested sums independently of grid size.
   * Uncertain operands and unsafe sums widen to `number`.
   *
   * @complexity O(rows * cols) time and O(rows * cols) extra space.
   */
  add<S extends Matrix, Other extends Matrix>(
    this: S,
    other: Checked<AddPairGuard<S, Other>, Other>
  ): MatrixAdd<S, Other>;
  add(other: Matrix): Matrix {
    const leftRows: number = this.#rows;
    const leftCols: number = this.#cols;
    const rightRows: number = other.#rows;
    const rightCols: number = other.#cols;

    if (leftRows !== rightRows || leftCols !== rightCols) {
      throw new RangeError(
        `Cannot add ${leftRows} x ${leftCols} and ${rightRows} x ${rightCols} matrices.`
      );
    }

    const data = new Float64Array(this.#data.length);

    for (let index = 0; index < data.length; index += 1) {
      data[index] = readCell(this.#data, index) + readCell(other.#data, index);
    }

    return new Matrix(matrixToken, leftRows, leftCols, data);
  }

  /**
   * Multiplies this matrix on the right by another matrix using i-k-j accumulation. For more than
   * one output column it combines four products per pass; a single output column keeps one
   * accumulator. Each cell adds its terms in index order, so results are bit-identical to the
   * simple loop.
   *
   * Statically different exact inner dimensions are rejected at compile time. Unknown dynamic
   * inner dimensions are checked at runtime and throw a descriptive `RangeError` on mismatch. The
   * matrix has dimensions `(this.rows) x (other.cols)`. The compiler evaluates requested dot products
   * up to 512 terms, or 8,192 for single-digit integer inputs. Uncertain operands and unsafe
   * intermediate results widen to `number`.
   *
   * @complexity O(rows * inner * cols) time and O(rows * cols) extra space.
   */
  multiply<S extends Matrix, Other extends Matrix>(
    this: S,
    other: Checked<MultiplyPairGuard<S, Other>, Other>
  ): MatrixMultiply<S, Other>;
  multiply(other: Matrix): Matrix {
    const leftRows: number = this.#rows;
    const leftInner: number = this.#cols;
    const rightRows: number = other.#rows;
    const rightCols: number = other.#cols;

    if (leftInner !== rightRows) {
      throw new RangeError(
        `Cannot multiply ${leftRows} x ${leftInner} and ${rightRows} x ${rightCols} matrices because ${leftInner} does not equal ${rightRows}.`
      );
    }

    const data = new Float64Array(leftRows * rightCols);

    if (data.length === 0 || leftInner === 0) {
      return new Matrix(matrixToken, leftRows, rightCols, data);
    }

    const left = this.#data;
    const right = other.#data;

    // A single output column needs just one accumulator and no inner column loop.
    if (rightCols === 1) {
      for (let row = 0; row < leftRows; row += 1) {
        const offset = row * leftInner;
        let sum = 0;

        for (let index = 0; index < leftInner; index += 1) {
          sum += readCell(left, offset + index) * readCell(right, index);
        }

        data[row] = sum;
      }

      return new Matrix(matrixToken, leftRows, rightCols, data);
    }

    // Four products per pass cut loads and stores. Each cell still adds its terms in index order.
    const unrolled = leftInner - (leftInner % 4);

    for (let row = 0; row < leftRows; row += 1) {
      const leftOffset = row * leftInner;
      const resultOffset = row * rightCols;

      for (let inner = 0; inner < unrolled; inner += 4) {
        const a = readCell(left, leftOffset + inner);
        const b = readCell(left, leftOffset + inner + 1);
        const c = readCell(left, leftOffset + inner + 2);
        const d = readCell(left, leftOffset + inner + 3);
        const first = inner * rightCols;
        const second = first + rightCols;
        const third = second + rightCols;
        const fourth = third + rightCols;

        for (let column = 0; column < rightCols; column += 1) {
          data[resultOffset + column] =
            readCell(data, resultOffset + column) +
            a * readCell(right, first + column) +
            b * readCell(right, second + column) +
            c * readCell(right, third + column) +
            d * readCell(right, fourth + column);
        }
      }

      for (let inner = unrolled; inner < leftInner; inner += 1) {
        const value = readCell(left, leftOffset + inner);
        const offset = inner * rightCols;

        for (let column = 0; column < rightCols; column += 1) {
          data[resultOffset + column] =
            readCell(data, resultOffset + column) + value * readCell(right, offset + column);
        }
      }
    }

    return new Matrix(matrixToken, leftRows, rightCols, data);
  }

  /**
   * Test whether a row index is an integer inside the matrix, narrowing a dynamic number to the
   * valid row union for a small literal dimension.
   *
   * Returns plain `boolean` for a dynamic or larger dimension, or for a finite literal argument.
   * Runs in O(1) time.
   *
   * @param row - Row index to test.
   * @returns `true` when `row` is an integer from 0 to `rows - 1`.
   */
  hasRow<S extends Matrix, const Row extends number>(
    this: S,
    row: Row & MatrixRowGuard<S, Row>
  ): row is Row & MatrixRowUnion<S> & MatrixRowGuard<S, Row>;
  hasRow(row: number): boolean;
  hasRow(row: number): boolean {
    const rows: number = this.#rows;

    return Number.isInteger(row) && row >= 0 && row < rows;
  }

  /**
   * Test whether a column index is an integer inside the matrix, narrowing a dynamic number to
   * the valid column union for a small literal dimension.
   *
   * Returns plain `boolean` for a dynamic or larger dimension, or for a finite literal argument.
   * Runs in O(1) time.
   *
   * @param col - Column index to test.
   * @returns `true` when `col` is an integer from 0 to `cols - 1`.
   */
  hasCol<S extends Matrix, const Col extends number>(
    this: S,
    col: Col & MatrixColGuard<S, Col>
  ): col is Col & MatrixColUnion<S> & MatrixColGuard<S, Col>;
  hasCol(col: number): boolean;
  hasCol(col: number): boolean {
    const cols: number = this.#cols;

    return Number.isInteger(col) && col >= 0 && col < cols;
  }

  /**
   * Reads an element at a provably valid integer index.
   *
   * Every possible value of each index must be inside its axis: a literal or union of literal
   * indices can be proved, while a dynamic index or a dynamic dimension is rejected at compile
   * time. Check dynamic indices with `hasRow` and `hasCol` first, or use `tryGet` for `undefined`
   * on uncertain positions. Invalid dynamic calls that bypass the type system throw a descriptive
   * `RangeError`.
   *
   * @complexity O(1).
   */
  get<S extends Matrix, const Row extends number, const Col extends number>(
    this: S,
    row: Checked<GetRowProblem<S, Row>, Row>,
    col: Checked<GetColProblem<S, Col>, Col>
  ): MatrixGet<S, Row, Col>;
  get(row: number, col: number): number {
    const value = this.tryGet(row, col);

    if (value !== undefined) {
      return value;
    }

    throw new RangeError(
      `Matrix index (${row}, ${col}) is not a valid integer position in a ${this.#rows} x ${this.#cols} matrix.`
    );
  }

  /**
   * Returns the element at an integer index, or `undefined` when either index is negative,
   * non-integer, or out of bounds.
   *
   * @complexity O(1).
   */
  tryGet<S extends Matrix, const Row extends number, const Col extends number>(
    this: S,
    row: Row,
    col: Col
  ): MatrixGet<S, Row, Col>;
  tryGet(row: number, col: number): number | undefined {
    if (
      !Number.isInteger(row) ||
      !Number.isInteger(col) ||
      row < 0 ||
      col < 0 ||
      row >= this.#rows ||
      col >= this.#cols
    ) {
      return undefined;
    }

    return this.#data[row * this.#cols + col];
  }
}
