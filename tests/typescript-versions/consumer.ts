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

/** Each update must stay as cheap as the first. A chain of 30 once exceeded the depth limit. */
const updated = TypedMap.of({ count: 0, name: "x" })
  .set("count", 1)
  .set("count", 2)
  .set("count", 3)
  .set("count", 4)
  .set("count", 5)
  .set("count", 6)
  .set("count", 7)
  .set("count", 8)
  .set("count", 9)
  .set("count", 10)
  .set("count", 11)
  .set("count", 12)
  .set("count", 13)
  .set("count", 14)
  .set("count", 15)
  .set("count", 16)
  .set("count", 17)
  .set("count", 18)
  .set("count", 19)
  .set("count", 20)
  .set("count", 21)
  .set("count", 22)
  .set("count", 23)
  .set("count", 24)
  .set("count", 25)
  .set("count", 26)
  .set("count", 27)
  .set("count", 28)
  .set("count", 29)
  .set("count", 30)
  .set("count", 31)
  .set("count", 32)
  .set("count", 33)
  .set("count", 34)
  .set("count", 35)
  .set("count", 36)
  .set("count", 37)
  .set("count", 38)
  .set("count", 39)
  .set("count", 40)
  .get("count");

export const longChainIsExact: Equal<typeof updated, 40> = true;
