import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import {
  DisjointSet,
  Graph,
  Heap,
  Matrix,
  OrderedSet,
  Queue,
  Stack,
  Trie,
  TypedMap,
  compareNumbers,
  compareStrings,
  shortestPath,
  topologicalSort,
} from "../src";

/** One of two values, as after `isReady ? first : second`. */
const either = <First, Second>(first: First, second: Second): First | Second =>
  Date.now() > 0 ? second : first;

describe("a value that can be one of several collections", () => {
  it("keeps a stack and a queue usable", () => {
    const stack = Stack.of(1);
    const pushed = either(stack, stack.push(2)).push(3);
    const queue = Queue.of("a");
    const [front] = either(queue, queue.enqueue("b")).dequeue();
    const maybe = either(Stack.empty(), stack).tryPeek();

    expectTypeOf(pushed.toArray()).toEqualTypeOf<readonly [1, 3] | readonly [1, 2, 3]>();
    expectTypeOf(front).toEqualTypeOf<"a">();
    expectTypeOf(maybe).toEqualTypeOf<1 | undefined>();

    expect(pushed.toArray()).toStrictEqual([1, 2, 3]);
    expect([front, maybe]).toStrictEqual(["a", 1]);

    // @ts-expect-error -- One of them is empty.
    expect(() => either(stack, Stack.empty()).pop()).toThrow(RangeError);
  });

  it("does not decide what only one of them proves", () => {
    const set = either(OrderedSet.of(1), OrderedSet.of(1, 2));
    const heap = either(Heap.of(5), Heap.of(3, 4));
    const words = either(Trie.of("a"), Trie.of("a", "b"));

    expectTypeOf(set.has(1)).toEqualTypeOf<true>();
    expectTypeOf(set.has(2)).toEqualTypeOf<boolean>();
    expectTypeOf(set.has(3)).toEqualTypeOf<false>();
    expectTypeOf(heap.peek()).toEqualTypeOf<3 | 5>();
    expectTypeOf(words.has("b")).toEqualTypeOf<boolean>();

    expect([set.has(1), set.has(2), set.has(3)]).toStrictEqual([true, true, false]);
    expect([heap.peek(), words.has("b")]).toStrictEqual([3, true]);
  });

  it("combines every possible pair", () => {
    const left = either(OrderedSet.of(1), OrderedSet.of(2));
    const right = either(OrderedSet.of(3), OrderedSet.of(4));
    const members = left.union(right).toArray();

    expectTypeOf(members).toEqualTypeOf<
      readonly [1, 3] | readonly [1, 4] | readonly [2, 3] | readonly [2, 4]
    >();

    expect(members).toStrictEqual([2, 4]);
  });

  it("asks for a key that all of them have, and narrows to a key that any has", () => {
    const map = either(TypedMap.of({ a: 1 }), TypedMap.of({ a: 2, b: 3 }));
    const graph = either(Graph.from({ a: [] }), Graph.from({ a: ["b"], b: [] }));
    const narrowKey = (key: string) => [key].find((name) => map.hasKey(name));
    const narrowVertex = (key: string) => [key].find((name) => graph.hasVertex(name));
    const narrowed = narrowKey("b");
    const vertex = narrowVertex("b");

    expectTypeOf(map.get("a")).toEqualTypeOf<1 | 2>();
    expectTypeOf(map.set("a", 9).get("a")).toEqualTypeOf<9>();
    expectTypeOf(narrowed).toEqualTypeOf<"a" | "b" | undefined>();
    expectTypeOf(vertex).toEqualTypeOf<"a" | "b" | undefined>();
    expectTypeOf(graph.hasEdge("a", "a")).toEqualTypeOf<false>();
    expectTypeOf(topologicalSort(graph)).toEqualTypeOf<readonly "a"[] | readonly ("a" | "b")[]>();

    expect([map.get("a"), narrowed, vertex, graph.hasEdge("a", "a")]).toStrictEqual([
      2,
      "b",
      "b",
      false,
    ]);
    expect(shortestPath(graph, "a", "a")).toStrictEqual({ distance: 0, path: ["a"] });

    // @ts-expect-error -- Only one map has the key.
    expect(map.get("b")).toBe(3);
    // @ts-expect-error -- Only one graph has the vertex.
    expect(graph.neighbors("b")).toStrictEqual([]);
  });

  it("rejects an argument that does not fit all of them", () => {
    const set = either(
      OrderedSet.from<string>(["a"], compareStrings),
      OrderedSet.from<number>([1], compareNumbers)
    );

    const matrix = either(Matrix.of([[1], [2]]), Matrix.of([[3]]));
    const groups = either(DisjointSet.of("a"), DisjointSet.of("a", "b"));

    // @ts-expect-error -- One of them holds strings.
    expect(set.has(1)).toBe(true);
    // @ts-expect-error -- One of them has a single row.
    expect(() => matrix.get(1, 0)).toThrow(RangeError);

    expectTypeOf(matrix.get(0, 0)).toEqualTypeOf<1 | 3>();
    expectTypeOf(groups.find("a")).toEqualTypeOf<"a" | "b">();

    expect([matrix.get(0, 0), groups.find("a")]).toStrictEqual([3, "a"]);

    // @ts-expect-error -- Only one of them accepts this value.
    expect(groups.find("b")).toBe("b");
  });

  it("keeps a method bound to its collection", () => {
    // oxlint-disable-next-line typescript/unbound-method -- This is the mistake that the types must catch.
    const { push } = Stack.of(1);
    // oxlint-disable-next-line typescript/unbound-method -- This is the mistake that the types must catch.
    const { add } = OrderedSet.of(1);

    // @ts-expect-error -- The stack is lost.
    expect(() => push(2)).toThrow(TypeError);
    // @ts-expect-error -- The set is lost.
    expect(() => add(2)).toThrow(TypeError);
  });
});
