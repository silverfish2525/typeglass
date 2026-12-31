import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import {
  Graph,
  Heap,
  Matrix,
  MutableDeque,
  MutableQueue,
  MutableStack,
  OrderedSet,
  Queue,
  Stack,
  Trie,
  TypedMap,
  compareNumbers,
  compareStrings,
  reverseOrder,
} from "../src";

describe("literal collections", () => {
  it("tracks persistent positions across branching versions", () => {
    const stack = Stack.from([1, "a", true]);
    const [top, rest] = stack.pop();

    expectTypeOf(top).toEqualTypeOf<true>();
    expectTypeOf(rest.reverse().toArray()).toEqualTypeOf<readonly ["a", 1]>();
    expectTypeOf(stack.at(-2)).toEqualTypeOf<"a">();
    expectTypeOf(stack.at(3)).toEqualTypeOf<undefined>();

    expect([top, rest.reverse().toArray(), stack.at(-2), stack.at(3)]).toStrictEqual([
      true,
      ["a", 1],
      "a",
      undefined,
    ]);

    const q = Queue.of(1, "b").enqueue(false);
    const [front, tail] = q.dequeue();

    expectTypeOf(front).toEqualTypeOf<1>();
    expectTypeOf(tail.at(-1)).toEqualTypeOf<false>();
    expectTypeOf(tail.reverse().peek()).toEqualTypeOf<false>();

    expect([front, ...tail.reverse()]).toStrictEqual([1, false, "b"]);
    expect(q.toArray()).toStrictEqual([1, "b", false]);
    expect(q.reverse().reverse().at(2)).toBe(false);
    expect(Queue.of(1, 2).reverse().toArray()).toStrictEqual([2, 1]);
    expect(q.at(9)).toBeUndefined();
    expect(Queue.empty().at(-1)).toBeUndefined();
    expect(stack.reverse().peek()).toBe(1);
    expect(Stack.of(1, "a", true).toArray()).toStrictEqual(stack.toArray());
    expect([...stack]).toStrictEqual([1, "a", true]);
  });

  it("distinguishes stored undefined from a missing pair", () => {
    const s = Stack.empty().push(undefined);

    expect(s.peek()).toBeUndefined();
    expect(s.tryPop()[1].size).toBe(0);
    expect(s.tryPeek()).toBeUndefined();
    expect(Stack.empty().tryPop()).toBeUndefined();
    expect(Stack.empty().tryPeek()).toBeUndefined();

    const q = Queue.empty().enqueue(undefined);

    expect(q.peek()).toBeUndefined();
    expect(q.tryDequeue()[1].size).toBe(0);
    expect(q.tryPeek()).toBeUndefined();
    expect(Queue.empty().tryPeek()).toBeUndefined();
    expect(Queue.empty().tryDequeue()).toBeUndefined();

    const values = [3, 4, 5];

    expect(Stack.from(values).tryPeek()).toBe(5);

    const dyn = Queue.from(values);

    expect(dyn.tryPeek()).toBe(3);
    expect(dyn.tryDequeue()?.[1].toArray()).toStrictEqual([4, 5]);
    expect([...dyn.reverse()]).toStrictEqual([5, 4, 3]);
    expect(dyn.at(-1)).toBe(5);
  });

  it("preserves typed fields through replacements and deletions", () => {
    const m = TypedMap.of({ name: "Alice", age: 21, missing: undefined, ["__proto__"]: 9 });
    const n = m.set("age", 22).delete("missing");

    expectTypeOf(n.getMany("age", "name", "age")).toEqualTypeOf<readonly [22, "Alice", 22]>();

    expect(n.getMany("age", "name", "age")).toStrictEqual([22, "Alice", 22]);
    expect(m.get("age")).toBe(21);
    expect(m.has("missing")).toBe(true);
    expect(n.get("__proto__")).toBe(9);

    const dynamic: Record<string, number> = { a: 1 };

    expect(TypedMap.of(dynamic).get("constructor")).toBeUndefined();
    expect(() => TypedMap.of(new Date())).toThrow(TypeError);
    expect(() => TypedMap.of(Object.defineProperty({}, "x", { value: 1 }))).toThrow(TypeError);
  });

  it("narrows prefix results and handles shared paths", () => {
    const words = Trie.of("apple", "app", "ape", "apple", "bat", "");

    expectTypeOf(words.prefix("app")).toEqualTypeOf<readonly ["app", "apple"]>();
    expectTypeOf(words.prefix("")).toEqualTypeOf<readonly ["", "ape", "app", "apple", "bat"]>();
    expectTypeOf(words.has("ap")).toEqualTypeOf<false>();
    expectTypeOf(words.has("bat")).toEqualTypeOf<true>();

    expect(words.prefix("app")).toStrictEqual(["app", "apple"]);
    expect(words.prefix("")).toStrictEqual(["", "ape", "app", "apple", "bat"]);
    expect(words.prefix("ax")).toStrictEqual([]);
    expect([words.has("ax"), words.has("ap"), words.has("bat")]).toStrictEqual([
      false,
      false,
      true,
    ]);
  });

  it("computes transitive reachability through a cycle", () => {
    const g = Graph.from({ A: ["B"], B: ["A", "C"], C: [], D: [] });

    expectTypeOf(g.canReach("A", "C")).toEqualTypeOf<true>();
    expectTypeOf(g.canReach("B", "D")).toEqualTypeOf<false>();

    expect([g.canReach("A", "C"), g.canReach("B", "D"), g.canReach("D", "D")]).toStrictEqual([
      true,
      false,
      true,
    ]);
    expect(g.neighbors("A")).toStrictEqual(["B"]);
    expect(g.hasEdge("A", "C")).toBe(false);

    const edges: Record<string, string[]> = { a: ["b"], b: [] };
    const dynamic = Graph.from(edges);

    expectTypeOf(dynamic.canReach("a", "b")).toEqualTypeOf<boolean>();

    expect(dynamic.canReach("x", "x")).toBe(false);
    expect(dynamic.canReach("a", "x")).toBe(false);
    expect(dynamic.hasEdge("unknown", "a")).toBe(false);
    expect(() => dynamic.neighbors("unknown")).toThrow(RangeError);

    const invalid: Record<string, string[]> = { x: ["y"] };

    expect(() => Graph.from(invalid)).toThrow(RangeError);
  });

  it("computes exact signed matrix sums and products", () => {
    const m = Matrix.of([
      [1, -2],
      [3, 4],
    ]);

    const sum = m.add(m);
    const product = m.multiply(m.transpose());

    expectTypeOf(sum.get(0, 1)).toEqualTypeOf<-4>();
    expectTypeOf(product.get(0, 1)).toEqualTypeOf<-5>();
    expectTypeOf(product.tryGet(1, 1)).toEqualTypeOf<25>();
    expectTypeOf(m.tryGet(2, 1)).toEqualTypeOf<undefined>();

    expect([sum.get(0, 1), product.get(0, 1), product.tryGet(1, 1), m.tryGet(2, 1)]).toStrictEqual([
      -4,
      -5,
      25,
      undefined,
    ]);

    const rectangular = Matrix.of([
      [1, 2, 3],
      [4, 5, 6],
    ]);

    const cell = rectangular.multiply(rectangular.transpose()).tryGet(1, 1);

    expectTypeOf(cell).toEqualTypeOf<77>();

    expect(cell).toBe(77);

    const zero = Matrix.zeros(0, 3);

    expect([zero.rows, zero.cols, zero.transpose().rows]).toStrictEqual([0, 3, 3]);
    expect(zero.transpose().multiply(zero).get(2, 2)).toBe(0);
    expect(Matrix.of([]).cols).toBe(0);

    const dynamic = Matrix.from([[1.5]]);

    expectTypeOf(dynamic.add(dynamic).get(0, 0)).toEqualTypeOf<number>();

    expect(dynamic.get(0, 0)).toBe(1.5);
    expect(dynamic.tryGet(-1, 0)).toBeUndefined();
    expect(dynamic.tryGet(0, 1)).toBeUndefined();
    expect(dynamic.tryGet(0.5, 0)).toBeUndefined();
    expect(dynamic.tryGet(0, -1)).toBeUndefined();
    expect(dynamic.tryGet(0, 0.5)).toBeUndefined();
  });

  it("preserves large signed values and widens only uncertain cells", () => {
    const sum = Matrix.of([[999_999, -1_000_000, 1.25, 9_007_199_254_740_991]]).add(
      Matrix.of([[1, 1, 1, 1]])
    );

    const product = Matrix.of([[259, -1_000_000]]).multiply(Matrix.of([[9_125_385], [2_000_000]]));
    const trillion = Matrix.of([[1_000_000]]).multiply(Matrix.of([[2_000_000]]));

    const max = Matrix.of([[9_007_199_254_740_990]]).add(Matrix.of([[1]]));
    const overflow = Matrix.of([[9_007_199_254_740_991]]).multiply(Matrix.of([[2]]));

    const cancelled = Matrix.of([[9_007_199_254_740_991, -9_007_199_254_740_991]]).multiply(
      Matrix.of([[2], [2]])
    );

    expectTypeOf(sum.get(0, 0)).toEqualTypeOf<1_000_000>();
    expectTypeOf(sum.get(0, 1)).toEqualTypeOf<-999_999>();
    expectTypeOf(sum.get(0, 2)).toEqualTypeOf<number>();
    expectTypeOf(sum.get(0, 3)).toEqualTypeOf<number>();
    expectTypeOf(product.get(0, 0)).toEqualTypeOf<-1_997_636_525_285>();
    expectTypeOf(trillion.get(0, 0)).toEqualTypeOf<2_000_000_000_000>();
    expectTypeOf(max.get(0, 0)).toEqualTypeOf<9_007_199_254_740_991>();
    expectTypeOf(overflow.get(0, 0)).toEqualTypeOf<number>();
    expectTypeOf(cancelled.get(0, 0)).toEqualTypeOf<number>();

    expect(trillion.get(0, 0)).toBe(2_000_000_000_000);
    expect([
      sum.get(0, 0),
      sum.get(0, 1),
      sum.get(0, 2),
      product.get(0, 0),
      max.get(0, 0),
      cancelled.get(0, 0),
    ]).toStrictEqual([1_000_000, -999_999, 2.25, -1_997_636_525_285, Number.MAX_SAFE_INTEGER, 0]);
  });

  it("sorts beyond the old insertion depth and indexes long tuples", () => {
    const block = Stack.of(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15).toArray();
    const half = Stack.of(...block, ...block, ...block, ...block).toArray();
    const full = Stack.of(...half, ...half);
    const set = OrderedSet.of(...half, ...half);

    const values = full.toArray();

    const large = Queue.of(
      ...values,
      ...values,
      ...values,
      ...values,
      ...values,
      ...values,
      ...values,
      ...values
    );

    const snapshot = large.toArray();

    const doubled = Queue.of(...snapshot, ...snapshot);

    expectTypeOf(doubled.reverse().at(2047)).toEqualTypeOf<0>();
    expectTypeOf(OrderedSet.of(...values, ...values).size).toEqualTypeOf<16>();
    expectTypeOf(large.reverse().at(0)).toEqualTypeOf<15>();
    expectTypeOf(large.at(-1024)).toEqualTypeOf<0>();
    expectTypeOf(large.at(-1_000_000)).toEqualTypeOf<undefined>();

    expectTypeOf(set.size).toEqualTypeOf<16>();
    expectTypeOf(set.delete(14).at(-2)).toEqualTypeOf<13>();
    expectTypeOf(Heap.of(...half).peek()).toEqualTypeOf<0>();
    expectTypeOf(full.reverse().at(-128)).toEqualTypeOf<15>();
    expectTypeOf(OrderedSet.of(...snapshot, 16).size).toEqualTypeOf<number>();

    expect(doubled.reverse().at(2047)).toBe(0);
    expect(large.reverse().at(0)).toBe(15);
    expect(large.at(-1024)).toBe(0);
    expect(large.at(-1_000_000)).toBeUndefined();
    expect(set.toArray()).toStrictEqual(block);
    expect(full.reverse().at(-128)).toBe(15);
  });

  it("retains precise small matrix products and mutable element domains", () => {
    const row = Stack.of(1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6).toArray();

    const matrix = Matrix.of([
      row,
      row,
      row,
      row,
      row,
      row,
      row,
      row,
      row,
      row,
      row,
      row,
      row,
      row,
      row,
      row,
    ]);

    const cell = matrix.multiply(matrix).get(15, 8);
    const queue = MutableQueue.from([1, 2]);
    queue.enqueue(3);

    expectTypeOf(cell).toEqualTypeOf<594>();
    expectTypeOf(queue).toEqualTypeOf<MutableQueue<number>>();

    expect(cell).toBe(594);
    expect([...queue]).toStrictEqual([1, 2, 3]);
  });

  it("infers literal domains for mutable of factories", () => {
    const q = MutableQueue.of("ready", "busy");
    const stack = MutableStack.of({ kind: "ok", code: 200 }, { kind: "gone", code: 410 });
    const deque = MutableDeque.of(1, 2, 3);

    expectTypeOf(q).toEqualTypeOf<MutableQueue<"ready" | "busy">>();
    expectTypeOf(stack.peek()).toEqualTypeOf<
      | { readonly kind: "ok"; readonly code: 200 }
      | { readonly kind: "gone"; readonly code: 410 }
      | undefined
    >();
    expectTypeOf<typeof deque.popFront>().returns.toEqualTypeOf<1 | 2 | 3 | undefined>();

    expect(q.dequeue()).toBe("ready");
    expect(stack.peek()).toStrictEqual({ kind: "gone", code: 410 });
    expect(deque.popFront()).toBe(1);
  });

  it("evaluates only requested cells across transposes and chained operations", () => {
    const row = Matrix.of([[1, 2, 3]]);
    const column = row.transpose();
    const result = column.multiply(row).add(Matrix.zeros(3, 3)).transpose();
    const tall = Matrix.zeros(1_000_000, 1);
    const last = tall.add(tall).get(999_999, 0);

    const identity = Matrix.of([
      [1, 0],
      [0, 1],
    ]);

    const m = Matrix.of([
      [1, 2],
      [3, 4],
    ]);

    const chained = m.multiply(identity).multiply(m).transpose();

    expectTypeOf(last).toEqualTypeOf<0>();
    expectTypeOf(result.tryGet(1, 2)).toEqualTypeOf<6>();
    expectTypeOf(chained.get(1, 0)).toEqualTypeOf<10>();

    expect([last, result.tryGet(1, 2), chained.get(1, 0)]).toStrictEqual([0, 6, 10]);
  });

  it("computes sorted set algebra without modifying either input", () => {
    const a = OrderedSet.of(3, 1, 3, -2);
    const b = OrderedSet.of(1, 4, -2);

    expectTypeOf(a.toArray()).toEqualTypeOf<readonly [-2, 1, 3]>();
    expectTypeOf(a.union(b).toArray()).toEqualTypeOf<readonly [-2, 1, 3, 4]>();
    expectTypeOf(a.intersection(b).toArray()).toEqualTypeOf<readonly [-2, 1]>();
    expectTypeOf(a.difference(b).toArray()).toEqualTypeOf<readonly [3]>();
    expectTypeOf(a.add(0).delete(3).at(-1)).toEqualTypeOf<1>();

    expect(a.union(b).toArray()).toStrictEqual([-2, 1, 3, 4]);
    expect(a.intersection(b).toArray()).toStrictEqual([-2, 1]);
    expect(a.difference(b).toArray()).toStrictEqual([3]);
    expect([...a.add(0).delete(3)]).toStrictEqual([-2, 0, 1]);
    expect(a.toArray()).toStrictEqual([-2, 1, 3]);
    expect([...b.values()]).toStrictEqual([-2, 1, 4]);
  });

  it("tracks heap minima across versions and comparator choices", () => {
    const h = Heap.of(3, -2, 1, 1);
    const [first, tail] = h.pop();

    expectTypeOf(first).toEqualTypeOf<-2>();
    expectTypeOf(tail.peek()).toEqualTypeOf<1>();

    expect([first, tail.peek(), h.peek(), tail.push(-8).peek()]).toStrictEqual([-2, 1, -2, -8]);
    expect(Heap.of("z", "a").peek()).toBe("a");

    const empty = Heap.empty(reverseOrder(compareNumbers));

    expect(empty.tryPop()).toBeUndefined();
    expect(empty.tryPeek()).toBeUndefined();
    expect(empty.nonEmpty).toBe(false);

    const next = empty.push(1).push(3).push(2);

    expect(next.tryPop()[0]).toBe(3);
    expect(next.tryPeek()).toBe(3);
    expect(next.size).toBe(3);
    expect(Heap.from([], compareStrings).size).toBe(0);
  });
});

// These calls must remain invalid in strict consumer code.
export const rejected = (): void => {
  // @ts-expect-error -- an undeclared destination is invalid even with other valid edges
  Graph.from({ a: ["b", "missing"], b: [] });
  // @ts-expect-error -- no direct reads after the last custom-ordered item is removed
  Heap.from([1], compareNumbers).pop()[1].peek();
  // @ts-expect-error -- literal queue accepts only its initial domain
  MutableQueue.of("ready", "busy").enqueue("oops");
  // @ts-expect-error -- a discriminant and its associated code must agree
  MutableStack.of({ kind: "ok", code: 200 }, { kind: "gone", code: 410 }).push({
    kind: "ok",
    code: 410,
  });
  // @ts-expect-error -- no item can be removed
  Stack.empty().pop();
  // @ts-expect-error -- unknown vertex
  Graph.from({ a: [] }).canReach("a", "b");
  // @ts-expect-error -- incompatible dimensions
  Matrix.zeros(2, 3).multiply(Matrix.zeros(2, 1));
  // @ts-expect-error -- a removed field cannot be read
  TypedMap.of({ a: 1 }).delete("a").get("a");
  // @ts-expect-error -- mutable aliases cannot widen
  const alias: MutableQueue<number | string> = new MutableQueue<number>();
  alias.enqueue("unsafe");
};

describe("scientific notation literals", () => {
  it("widens exponent numbers instead of claiming an exact order", () => {
    const bigMin = Heap.of(1.2e30, 3).peek();
    const bigOrder = OrderedSet.of(1.2e30, 3).toArray();
    const smallMin = Heap.of(1.2e-8, 1).peek();
    const negativeOrder = OrderedSet.of(-1.2e30, -3).toArray();
    const negativeSmall = Heap.of(-1.2e-8, -1).peek();

    expectTypeOf(bigMin).toEqualTypeOf<1.2e30 | 3>();
    expectTypeOf(bigOrder).toEqualTypeOf<readonly (1.2e30 | 3)[]>();
    expectTypeOf(smallMin).toEqualTypeOf<1.2e-8 | 1>();
    expectTypeOf(negativeOrder).toEqualTypeOf<readonly (-1.2e30 | -3)[]>();
    expectTypeOf(negativeSmall).toEqualTypeOf<-1.2e-8 | -1>();

    // @ts-expect-error -- scientific notation has no plain order
    const wrongBig: 1.2e30 = Heap.of(1.2e30, 3).peek();
    // @ts-expect-error -- scientific notation has no plain order
    const wrongOrder: readonly [1.2e30, 3] = OrderedSet.of(1.2e30, 3).toArray();
    // @ts-expect-error -- scientific notation has no plain order
    const wrongSmall: 1 = Heap.of(1.2e-8, 1).peek();

    expect([wrongBig, wrongOrder, wrongSmall]).toStrictEqual([3, [3, 1.2e30], 1.2e-8]);
    expect([bigMin, bigOrder, smallMin, negativeOrder, negativeSmall]).toStrictEqual([
      3,
      [3, 1.2e30],
      1.2e-8,
      [-1.2e30, -3],
      -1,
    ]);

    const plain = OrderedSet.of(1.25, 3).toArray();
    const plainMin = Heap.of(1.25, 3).peek();

    expectTypeOf(plain).toEqualTypeOf<readonly [1.25, 3]>();
    expectTypeOf(plainMin).toEqualTypeOf<1.25>();

    expect([plain, plainMin]).toStrictEqual([[1.25, 3], 1.25]);
  });
});
