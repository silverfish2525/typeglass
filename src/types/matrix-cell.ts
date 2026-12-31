import type { AddIntegers, MultiplyIntegers, NextIndex } from "./decimal";
import type { IsPlainNumberLiteral } from "./integer";
import type { IsUnion } from "./literal";

type Rows = readonly (readonly number[])[];

type Zeros = readonly (readonly 0[])[];

/** Keep an expression in the declaration only. No expression tree is allocated at runtime. */
type Formula<Operation> = Rows & { readonly "~expression": Operation };

export type AddMatrixData<A extends Rows, B extends Rows> = [A, B] extends [Zeros, Zeros]
  ? Zeros
  : Formula<readonly ["add", A, B]>;

export type MultiplyMatrixData<Inner extends number, A extends Rows, B extends Rows> = [
  A,
  B,
] extends [Zeros, Zeros]
  ? Zeros
  : [Inner] extends [0]
    ? Zeros
    : IsPlainNumberLiteral<Inner> extends true
      ? true extends IsUnion<Inner>
        ? Rows
        : Formula<readonly ["multiply", Inner, A, B]>
      : Rows;

export type Transposed<A extends Rows> = A extends Zeros
  ? Zeros
  : A extends Formula<readonly ["transpose", infer Original extends Rows]>
    ? Original
    : Formula<readonly ["transpose", A]>;

type Value<Result> = Result extends number ? Result : number;

/** Count in blocks. The absolute index is a decimal number, never a tuple of that length. */
type DotBlock<
  A extends Rows,
  B extends Rows,
  I extends number,
  J extends number,
  Inner extends number,
  D extends readonly 0[],
  K extends number,
  Sum extends number,
  Count extends readonly 0[] = [],
> = K extends Inner
  ? Sum
  : Count["length"] extends 128
    ? readonly [K, Sum]
    : MultiplyIntegers<MatrixCell<A, I, K, D>, MatrixCell<B, K, J, D>> extends infer Term extends
          number
      ? AddIntegers<Sum, Term> extends infer Next extends number
        ? DotBlock<A, B, I, J, Inner, D, NextIndex<K>, Next, [...Count, 0]>
        : number
      : number;

type Small = -9 | -8 | -7 | -6 | -5 | -4 | -3 | -2 | -1 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

type Entries<A extends Rows> =
  A extends Formula<readonly ["transpose", infer Source extends Rows]>
    ? Source[number][number]
    : A[number][number];

/** Extra blocks reuse the same small partial products and never change summation order. */
type Dot<
  A extends Rows,
  B extends Rows,
  I extends number,
  J extends number,
  Inner extends number,
  D extends readonly 0[],
  K extends number = 0,
  Sum extends number = 0,
> =
  DotBlock<A, B, I, J, Inner, D, K, Sum> extends infer Result
    ? Result extends readonly [infer Next extends number, infer PartialSum extends number]
      ? Next extends 8192
        ? number
        : Next extends 512
          ? [Entries<A> | Entries<B>] extends [Small]
            ? Dot<A, B, I, J, Inner, D, Next, PartialSum>
            : number
          : Dot<A, B, I, J, Inner, D, Next, PartialSum>
      : Result extends number
        ? Result
        : number
    : number;

type Evaluate<
  Op,
  I extends number,
  J extends number,
  D extends readonly 0[],
> = Op extends readonly ["transpose", infer A extends Rows]
  ? MatrixCell<A, J, I, D>
  : Op extends readonly ["add", infer A extends Rows, infer B extends Rows]
    ? MatrixCell<A, I, J, D> extends infer L extends number
      ? MatrixCell<B, I, J, D> extends infer R extends number
        ? Value<AddIntegers<L, R>>
        : number
      : number
    : Op extends readonly [
          "multiply",
          infer Inner extends number,
          infer A extends Rows,
          infer B extends Rows,
        ]
      ? Dot<A, B, I, J, Inner, D>
      : number;

/** Evaluate the requested coordinates only. Dynamic coordinates cannot establish a single product. */
export type MatrixCell<
  A extends Rows,
  I extends number,
  J extends number,
  D extends readonly 0[] = [],
> =
  A extends Formula<infer Op>
    ? IsPlainNumberLiteral<I> extends true
      ? IsPlainNumberLiteral<J> extends true
        ? D["length"] extends 24
          ? number
          : I extends number
            ? J extends number
              ? Evaluate<Op, I, J, [...D, 0]>
              : never
            : never
        : number
      : number
    : A[I][J];
