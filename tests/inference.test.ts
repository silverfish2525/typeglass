import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { Matrix } from "../src/entries/matrix";
import { TypedMap } from "../src/entries/typed-map";
import { Graph } from "../src/persistent/graph";
import { Heap } from "../src/persistent/heap";
import { OrderedSet } from "../src/persistent/ordered-set";
import { Queue } from "../src/persistent/queue";
import { Stack } from "../src/persistent/stack";

const optionalLast = (items: readonly [1, 2?]) => Stack.from(items).at(-1);

const choose = (index: 0 | 2) => OrderedSet.of(1, 2, 3).at(index);
const contains = (value: 1 | 3) => OrderedSet.of(1, 2, 3).has(value);

describe("inference boundaries", () => {
  it("rejects fractional indices even when adding the length rounds to an integer", () => {
    const almost = -0.9999999999999999;
    const stack = Stack.of(1, 2, 3);
    const queue = Queue.of(1, 2, 3);
    const set = OrderedSet.of(1, 2, 3);

    expectTypeOf(stack.at(almost)).toEqualTypeOf<undefined>();
    expectTypeOf(queue.at(almost)).toEqualTypeOf<undefined>();
    expectTypeOf(set.at(almost)).toEqualTypeOf<undefined>();

    expect([stack.at(almost), queue.at(almost), set.at(almost)]).toStrictEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("reverses variadic sequences without losing guaranteed endpoints", () => {
    const values: number[] = [3, 4, 5];
    const q = Queue.from(values).enqueue("end").reverse();
    const stack = Stack.from(values).push("end").reverse();

    expectTypeOf(q.peek()).toEqualTypeOf<"end">();
    expectTypeOf(stack.at(0)).toEqualTypeOf<"end">();
    expectTypeOf(q.toArray()).toEqualTypeOf<readonly ["end", ...number[]]>();
    expectTypeOf(optionalLast).returns.toEqualTypeOf<1 | 2 | undefined>();

    expect([q.peek(), stack.at(0), optionalLast([1]), optionalLast([1, 2])]).toStrictEqual([
      "end",
      "end",
      1,
      2,
    ]);
  });

  it("retains precise answers for union queries", () => {
    expectTypeOf(choose).returns.toEqualTypeOf<1 | 3>();
    expectTypeOf(contains).returns.toEqualTypeOf<true>();

    expect([choose(0), choose(2), contains(1), contains(3)]).toStrictEqual([1, 3, true, true]);
  });

  it("keeps string heap order across equal prefixes and later insertions", () => {
    const h = Heap.of("z", "apple", "App", "app", "app", "");
    const [first, rest] = h.pop();
    const [second, tail] = rest.pop();

    expectTypeOf(first).toEqualTypeOf<"">();
    expectTypeOf(second).toEqualTypeOf<"App">();
    expectTypeOf(tail.peek()).toEqualTypeOf<"app">();
    expectTypeOf(tail.push("Z").peek()).toEqualTypeOf<"Z">();
    expectTypeOf(tail.size).toEqualTypeOf<4>();

    expect([first, second, tail.peek(), tail.push("Z").peek(), tail.size]).toStrictEqual([
      "",
      "App",
      "app",
      "Z",
      4,
    ]);

    const unicode = Heap.of("λ", "α");

    expectTypeOf(unicode.peek()).toEqualTypeOf<"λ" | "α">();

    expect(unicode.peek()).toBe("α");
  });

  it("preserves custom heap counts without assuming the order", () => {
    const heap = Heap.from([3, 1, 2], (left, right) => right - left);
    const [first, rest] = heap.pop();
    const grown = rest.push(8);

    expectTypeOf(first).toEqualTypeOf<1 | 2 | 3>();
    expectTypeOf(rest.size).toEqualTypeOf<2>();
    expectTypeOf(grown.peek()).toEqualTypeOf<1 | 2 | 3 | 8>();
    expectTypeOf(grown.size).toEqualTypeOf<3>();
    expectTypeOf(rest.pop()[1].pop()[1].nonEmpty).toEqualTypeOf<false>();

    expect([first, rest.size, grown.peek(), grown.size]).toStrictEqual([3, 2, 8, 3]);
  });

  it("narrows written dictionary keys and preserves missing reads", () => {
    const source: Record<string, number> = {};
    const original = TypedMap.of(source);
    const updated = original.set("id", 1).set("name", "Ada").set("id", 2);

    expectTypeOf(original.has("id")).toEqualTypeOf<boolean>();
    expectTypeOf(original.get("id")).toEqualTypeOf<number | undefined>();
    expectTypeOf(updated.has("name")).toEqualTypeOf<true>();
    expectTypeOf(updated.getMany("name", "id")).toEqualTypeOf<readonly ["Ada", 2]>();
    expectTypeOf(updated.delete("name").get("name")).toEqualTypeOf<undefined>();
    expectTypeOf(updated.delete("name").get("id")).toEqualTypeOf<2>();

    expect([
      original.has("id"),
      updated.get("id"),
      updated.get("name"),
      updated.get("absent"),
    ]).toStrictEqual([false, 2, "Ada", undefined]);
  });

  it("does not promise an edge out of a missing dictionary vertex", () => {
    const adjacency: Record<string, readonly ["root"]> = { root: ["root"] };
    const graph = Graph.from(adjacency);

    expectTypeOf(graph.hasEdge("missing", "root")).toEqualTypeOf<boolean>();

    expect(graph.hasEdge("missing", "root")).toBe(false);
  });

  it("checks every edge and handles cyclic and disconnected vertices", () => {
    const graph = Graph.from({
      start: ["left", "right"],
      left: ["start"],
      right: ["end"],
      end: [],
      other: [],
    });

    expectTypeOf(graph.canReach("start", "end")).toEqualTypeOf<true>();
    expectTypeOf(graph.canReach("start", "other")).toEqualTypeOf<false>();

    expect([graph.canReach("start", "end"), graph.canReach("start", "other")]).toStrictEqual([
      true,
      false,
    ]);
  });

  it("matches single-column multiplication with the general matrix kernel", () => {
    const left = Matrix.of([
      [1, 2, 3],
      [1e16, 1, -1e16],
      [-7.5, 1.125, 8],
    ]);

    const one = left.multiply(Matrix.of([[1], [1], [1]]));

    const two = left.multiply(
      Matrix.of([
        [1, 0],
        [1, 0],
        [1, 0],
      ])
    );

    expect([one.get(0, 0), one.get(1, 0), one.get(2, 0)]).toStrictEqual([6, 0, 1.625]);
    expect([one.get(0, 0), one.get(1, 0), one.get(2, 0)]).toStrictEqual([
      two.get(0, 0),
      two.get(1, 0),
      two.get(2, 0),
    ]);
  });

  it("iterates empty, single-chain and rebalanced queues in FIFO order", () => {
    const first = Queue.empty().enqueue(1);
    const both = first.enqueue(2).enqueue(3);
    const [, rest] = both.dequeue();

    expect([...Queue.empty()]).toStrictEqual([]);
    expect([...first]).toStrictEqual([1]);
    expect([...both]).toStrictEqual([1, 2, 3]);
    expect([...rest]).toStrictEqual([2, 3]);
    expect([...both.reverse()]).toStrictEqual([3, 2, 1]);
  });

  it("handles a zero dot product without assuming nonfinite values are zero", () => {
    const row = Matrix.zeros(1, 10_000);
    const value = row.multiply(row.transpose()).get(0, 0);

    const nonfinite = Matrix.zeros(1, 1)
      .multiply(Matrix.of([[Number.POSITIVE_INFINITY]]))
      .get(0, 0);

    expectTypeOf(value).toEqualTypeOf<0>();
    expectTypeOf(nonfinite).toEqualTypeOf<number>();

    expect(value).toBe(0);
    expect(nonfinite).toBeNaN();
  });
});
