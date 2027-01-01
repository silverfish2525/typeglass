// oxlint-disable typescript/no-unsafe-argument -- These tests pass untyped values on purpose and check that no exact answer is claimed.
import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { compareNumbers, compareStrings, reverseOrder } from "../src/comparator";
import { Matrix } from "../src/entries/matrix";
import { TypedMap } from "../src/entries/typed-map";
import { Graph } from "../src/persistent/graph";
import { Heap } from "../src/persistent/heap";
import { OrderedSet } from "../src/persistent/ordered-set";
import { Queue } from "../src/persistent/queue";
import { Stack } from "../src/persistent/stack";
import { Trie } from "../src/persistent/trie";

const accept = <T>(value: T): T => value;

const choose = (negative: boolean): -2 | 13 => (negative ? -2 : 13);

const byDescending = (left: number, right: number): number => right - left;

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any, so its effect on inference needs a test.
const loose = (value: number | string): any => value;

const branded = (value: string): string & { readonly brand?: "id" } => value;

describe("type soundness", () => {
  it("accepts sound widenings", () => {
    const stack = accept<Stack<readonly number[]>>(Stack.of(1, 2));

    expect(stack.toArray()).toStrictEqual([1, 2]);

    let queue: Queue<readonly number[]> = Queue.of(1);

    queue = queue.enqueue(2);

    expect(queue.toArray()).toStrictEqual([1, 2]);

    const set = accept<OrderedSet<number>>(OrderedSet.of(1, 2));
    const heap = accept<Heap<number>>(Heap.of(2, 1));
    const trie = accept<Trie<string>>(Trie.of("a", "b"));

    const graph = accept<Graph<Readonly<Record<string, readonly string[]>>>>(
      Graph.from({ a: ["b"], b: [] })
    );

    const matrix = accept<Matrix>(Matrix.of([[1, 2]]));
    // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Widening to an open dictionary is the checked behavior.
    const map = accept<TypedMap<Readonly<Record<string, unknown>>>>(TypedMap.of({ a: 1, b: 2 }));

    expect(set.toArray()).toStrictEqual([1, 2]);
    expect(heap.tryPeek()).toBe(1);
    expect(trie.has("a")).toBe(true);
    expect(graph.canReach("a", "b")).toBe(true);
    expect([matrix.rows, matrix.cols]).toStrictEqual([1, 2]);
    expect(map.get("a")).toBe(1);

    const widened = accept<TypedMap<{ a: number; b: number }>>(TypedMap.of({ a: 1, b: 2 }));

    expect(widened.get("b")).toBe(2);
  });

  it("keeps uncertain queries broad", () => {
    const partial: OrderedSet<number, readonly [1 | 5]> = OrderedSet.of(1);

    expectTypeOf(partial.has(5)).toEqualTypeOf<boolean>();

    expect(partial.has(5)).toBe(false);

    const added = OrderedSet.of(1).add(choose(true));

    expectTypeOf(added.has(-2)).toEqualTypeOf<boolean>();

    expect(added.has(-2)).toBe(true);

    const other = OrderedSet.of(1).add(choose(false));

    expectTypeOf(other.has(-2)).toEqualTypeOf<boolean>();

    expect(other.has(-2)).toBe(false);

    const fruits = OrderedSet.of("pear", "apple", "pear");

    expectTypeOf(fruits.toArray()).toEqualTypeOf<readonly ["apple", "pear"]>();

    expect(fruits.toArray()).toStrictEqual(["apple", "pear"]);

    // @ts-expect-error -- mixed element types are rejected
    expect(() => OrderedSet.of(1, "a")).toThrow(TypeError);

    const accented = Trie.of("é", "apple");
    const matches = accented.prefix("a");

    expectTypeOf(matches[0]).toEqualTypeOf<"apple">();

    expect(matches[0]).toBe("apple");
  });

  it("computes the order recorded by a built-in comparator", () => {
    const descending = reverseOrder(compareNumbers);
    const heap = Heap.from([1.5, -0.25, 10, 1.25], descending);
    const [first, rest] = heap.pop();

    expectTypeOf(first).toEqualTypeOf<10>();
    expectTypeOf(rest.push(1.75).peek()).toEqualTypeOf<1.75>();
    expectTypeOf(Heap.from([3, 1], compareNumbers).peek()).toEqualTypeOf<1>();

    expect([first, rest.push(1.75).peek()]).toStrictEqual([10, 1.75]);

    const set = OrderedSet.empty(descending).add(1).add(3).add(2);

    expectTypeOf(set.toArray()).toEqualTypeOf<readonly [3, 2, 1]>();

    expect(set.toArray()).toStrictEqual([3, 2, 1]);

    // Reversing twice restores the order, and equal orders combine even from separate calls.
    const both = set.union(OrderedSet.from([5, 2], reverseOrder(compareNumbers))).toArray();
    const restored = OrderedSet.from(["b", "a"], reverseOrder(reverseOrder(compareStrings)));

    expectTypeOf(both).toEqualTypeOf<readonly [5, 3, 2, 1]>();
    expectTypeOf(restored.toArray()).toEqualTypeOf<readonly ["a", "b"]>();

    expect(both).toStrictEqual([5, 3, 2, 1]);
    expect(restored.toArray()).toStrictEqual(["a", "b"]);
    expect(OrderedSet.of(-1.5, 0.25, -1.25, 0.2).toArray()).toStrictEqual([-1.5, -1.25, 0.2, 0.25]);
  });

  it("never turns an untyped or branded argument into a literal answer", () => {
    const words = Trie.of("a", "b");
    const graph = Graph.from({ a: ["b"], b: [], c: [] });
    const map = TypedMap.of({ a: 1, b: "x" });

    expectTypeOf(words.has(loose("z"))).toEqualTypeOf<boolean>();
    expectTypeOf(words.prefix(branded("a"))).toEqualTypeOf<readonly ("a" | "b")[]>();
    expectTypeOf(graph.canReach(loose("a"), "c")).toEqualTypeOf<boolean>();
    expectTypeOf(graph.hasEdge("b", loose("a"))).toEqualTypeOf<false>();
    expectTypeOf(OrderedSet.of(1, 2).has(loose(3))).toEqualTypeOf<boolean>();
    expectTypeOf(map.has(loose("z"))).toEqualTypeOf<boolean>();
    expectTypeOf(map.get(loose("z"))).toEqualTypeOf<1 | "x" | undefined>();
    expectTypeOf(Matrix.zeros(loose(3), 2).tryGet(0, 0)).toEqualTypeOf<0 | undefined>();
    expectTypeOf(Matrix.of([[loose(7)]]).get(0, 0)).toEqualTypeOf<number>();

    expect(words.has(loose("z"))).toBe(false);
    expect(words.prefix(branded("a"))).toStrictEqual(["a"]);
    expect(graph.canReach(loose("a"), "c")).toBe(false);
    expect(OrderedSet.of(1, 2).add(loose(3)).size).toBe(3);
    expect(OrderedSet.of("a", loose("b")).toArray()).toStrictEqual(["a", "b"]);
    expect([map.has(loose("z")), map.get(loose("z"))]).toStrictEqual([false, undefined]);
    expect(Matrix.zeros(loose(3), 2).tryGet(0, 0)).toBe(0);
    expect(Matrix.of([[loose(7)]]).get(0, 0)).toBe(7);
  });
});

export const rejected = (): void => {
  // @ts-expect-error -- unknown words cannot widen into the known word set
  accept<Trie<"a" | "b", "a" | "b">>(Trie.of("a"));
  // @ts-expect-error -- graph evidence cannot add a missing vertex
  accept<Graph<{ a: readonly []; b: readonly ["a"] }>>(Graph.from({ a: [] }));
  // @ts-expect-error -- graph evidence cannot claim a missing edge
  accept<Graph<{ a: readonly ["b"]; b: readonly [] }>>(Graph.from({ a: [], b: [] }));
  // @ts-expect-error -- a custom heap order cannot claim sorted tuple evidence
  accept<Heap<number, true, readonly [number, number], true>>(Heap.from([2, 1], byDescending));
  // @ts-expect-error -- a one-element stack cannot claim a second element
  accept<Stack<readonly [1, 2]>>(Stack.of(1));
  // @ts-expect-error -- an empty queue cannot claim a stored element
  accept<Queue<readonly [1]>>(Queue.empty());
  // @ts-expect-error -- the stored value type cannot narrow
  accept<TypedMap<{ a: 1 }>>(TypedMap.of({ a: 2 }));
  // @ts-expect-error -- a closed map cannot hide a stored field
  accept<TypedMap<{ readonly a: number }>>(TypedMap.of({ a: 1, b: 2 }));
  // @ts-expect-error -- the stored numeric tuple cannot change
  accept<OrderedSet<number, readonly [2]>>(OrderedSet.of(1));
};
