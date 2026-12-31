// oxlint-disable-next-line import/no-unassigned-import -- Imported for its public entry type checks.
import "./entries.js";
/** Exact types that a user gets from the published files. `test:versions` runs older compilers on it. */
import {
  Graph,
  Heap,
  Matrix,
  OrderedSet,
  Queue,
  Stack,
  Trie,
  TypedMap,
  compareBigInts,
  reverseOrder,
} from "typeglass";
import { topologicalSort } from "typeglass/graph-algorithms";
import lintPlugin from "typeglass/lint-plugin";

type Equal<Left, Right> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- Only this comparison also rejects any.
  (<Value>() => Value extends Left ? 1 : 2) extends <Value>() => Value extends Right ? 1 : 2
    ? true
    : false;

const stack = Stack.of(1, 2, 3).push("x").reverse().toArray();
export const stackIsExact: Equal<typeof stack, readonly ["x", 3, 2, 1]> = true;

const next = Queue.of(1, 2).enqueue(3).dequeue()[1].peek();
export const queueIsExact: Equal<typeof next, 2> = true;

const [smallest] = Heap.of(3, 1, 2).pop();
export const heapIsExact: Equal<typeof smallest, 1> = true;

const sorted = OrderedSet.of(3, 1, 2).add(7).toArray();
export const orderIsExact: Equal<typeof sorted, readonly [1, 2, 3, 7]> = true;

const sortedBig = OrderedSet.of(3n, 1n, 2n).add(7n).toArray();
export const bigintOrderIsExact: Equal<typeof sortedBig, readonly [1n, 2n, 3n, 7n]> = true;

const bigFrom = OrderedSet.from([3n, 1n, 2n], reverseOrder(compareBigInts)).toArray();
export const bigintFromIsExact: Equal<typeof bigFrom, readonly [3n, 2n, 1n]> = true;

const [bigSmallest] = Heap.of(3n, 1n, 2n).pop();
export const bigintHeapIsExact: Equal<typeof bigSmallest, 1n> = true;

const words = Trie.of("ab", "ac", "b").prefix("a");
export const wordsAreExact: Equal<typeof words, readonly ["ab", "ac"]> = true;

const field = TypedMap.of({ age: 1, name: "x" }).set("age", 5).get("age");
export const fieldIsExact: Equal<typeof field, 5> = true;

const cell = Matrix.of([
  [1, 2],
  [3, 4],
])
  .multiply(
    Matrix.of([
      [1, 0],
      [0, 1],
    ])
  )
  .get(1, 0);

export const cellIsExact: Equal<typeof cell, 3> = true;

const graph = Graph.from({ a: ["b"], b: ["c"], c: [] });
const reachable = graph.canReach("a", "c");
export const reachIsExact: Equal<typeof reachable, true> = true;
const order = topologicalSort(graph);
export const orderExists: Equal<typeof order, readonly ("a" | "b" | "c")[]> = true;

export const lintRuleNames: readonly string[] = Object.keys(lintPlugin.rules).toSorted();
