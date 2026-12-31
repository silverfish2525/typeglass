import { shortestPath } from "../../src/algorithms/graph";
import { compareNumbers, reverseOrder } from "../../src/comparator";
import { BitSet } from "../../src/mutable/bit-set";
import { FenwickTree } from "../../src/mutable/fenwick-tree";
import { Bits } from "../../src/persistent/bits";
import { Graph } from "../../src/persistent/graph";
import { Heap } from "../../src/persistent/heap";
import { KdTree } from "../../src/persistent/kd-tree";
import { List } from "../../src/persistent/list";
import { Matrix } from "../../src/persistent/matrix";
import { OrderedSet } from "../../src/persistent/ordered-set";
import { Queue } from "../../src/persistent/queue";
import { Stack } from "../../src/persistent/stack";
import { createPool } from "../../src/threads/parallel";
import type { ParallelPool } from "../../src/threads/parallel";

const left = Matrix.zeros(2, 3);
const right = Matrix.zeros(2, 2);

left.multiply(right);
left.multiply(Matrix.of([[1], [2]]));
Matrix.of([
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
]).multiply(Matrix.zeros(3, 2));
Matrix.zeros(2, 3).add(Matrix.zeros(3, 3));
Matrix.zeros(2, 3).add(Matrix.zeros(2, 2));
Matrix.of([[1, 2], [3]]);
Matrix.zeros(2, 2).get(2, 0);
Matrix.zeros(-1, 2);

FenwickTree.zeros(3).get(3);
FenwickTree.zeros(3).sum(2, 1);
FenwickTree.zeros(3).sum(4);
FenwickTree.zeros(-1);
declare const unionIndex: 1 | -1;
declare const unionFraction: 1 | 1.5;
declare const unionHuge: 1 | 9007199254740992;
FenwickTree.zeros(3).get(unionIndex);
FenwickTree.zeros(3).sum(unionFraction);
BitSet.empty(unionHuge);
Bits.from(unionIndex);

Stack.empty().peek();
Queue.empty().peek();
List.empty().pop();
Heap.empty(compareNumbers).peek();
List.of(1, 2).with(2, 3);

OrderedSet.of(1, 2).union(OrderedSet.of("a"));
OrderedSet.of(1, 2).union(OrderedSet.of(1n, 2n));
OrderedSet.of(1, 2).intersection(OrderedSet.of(1n, 2n));
OrderedSet.of(1).union(OrderedSet.empty(reverseOrder(compareNumbers)));

createPool({ threads: -1 });

const pathGraph = Graph.from({ home: ["shop"], shop: [] } as const);
shortestPath(pathGraph, "home", "sho");

// The 21 generic wrappers keep the accepted calls they had before the message change.
export const mul = <M extends Matrix>(m: M) => m.multiply(m);
export const mul2 = <A extends Matrix, B extends Matrix>(a: A, b: B) => a.multiply(b);
export const add2 = <A extends Matrix, B extends Matrix>(a: A, b: B) => a.add(b);
export const mulR = <R extends number, C extends number>(a: Matrix<R, C>) => a.multiply(a);
export const get = <R extends number>(a: Matrix<2, 2>, r: R) => a.get(r, 0);
export const peek = <S extends Stack<readonly unknown[]>>(s: S) => s.peek();
export const peekI = <I extends readonly unknown[]>(s: Stack<I>) => s.peek();
export const pop = <S extends Stack<readonly unknown[]>>(s: S) => s.pop();
export const qpeek = <I extends readonly unknown[]>(s: Queue<I>) => s.peek();
export const lpop = <I extends readonly unknown[]>(s: List<I>) => s.pop();
export const lwith = <N extends number>(s: List<readonly [1, 2]>, n: N) => s.with(n, 3);
export const hpeek = <B extends boolean>(h: Heap<number, B>) => h.peek();
export const zeros = <N extends number>(n: N) => Matrix.zeros(n, n);
export const bit = <N extends number>(n: N) => BitSet.empty(4).add(n);
export const bits = <N extends number>(n: N) => Bits.from(n);
export const fen = <N extends number>(n: N) => FenwickTree.zeros(4).get(n);
export const fens = <N extends number>(n: N) => FenwickTree.zeros(4).sum(n, 1);
export const uni = <A, B>(a: OrderedSet<A>, b: OrderedSet<B>) => a.union(b);
export const uniS = <A extends OrderedSet<number>, B extends OrderedSet<number>>(a: A, b: B) =>
  a.union(b);
export const kd = <E extends readonly (readonly [readonly number[], number])[]>(e: E) =>
  KdTree.from(e);
export const mof = <E extends readonly (readonly number[])[]>(e: E) => Matrix.of(e);
export const mfrom = <E extends readonly (readonly number[])[]>(e: E) => Matrix.from(e);
export const poolMul = <A extends Matrix, B extends Matrix>(p: ParallelPool, a: A, b: B) =>
  p.multiply(a, b);
export const poolThreads = <C extends number>(c: C) => createPool({ threads: c });
