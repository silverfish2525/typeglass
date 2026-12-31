// oxlint-disable vitest/no-conditional-in-test -- The comparator-throw table loops over failure positions.

import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import {
  Heap,
  IndexedHeap,
  MutableDeque,
  MutableHeap,
  MutableIntervalMap,
  MutableMultiMap,
  MutableMultiSet,
  MutableOrderedMap,
  MutableOrderedSet,
  MutableQueue,
  MutableStack,
  OrderedSet,
  compareNumbers,
  compareStrings,
  reverseOrder,
} from "../src";
import { isSameOrder, requireRealOrder } from "../src/comparator";

const numbers = Array.from({ length: 127 }, (_, i) => (i * 73) % 127);
const sorted = numbers.toSorted(compareNumbers);

describe("mutable collections", () => {
  it("wraps, grows and shrinks the ring in both directions", () => {
    const d = MutableDeque.from<number>([]);

    for (const n of numbers) {
      d.pushFront(n);
    }

    for (const n of sorted) {
      d.pushBack(n);
    }

    expect(d.size).toBe(254);
    expect(d.at(-1)).toBe(126);
    expect(d.get(0)).toBe(numbers.at(-1));
    expect([...d]).toStrictEqual([...numbers.toReversed(), ...sorted]);

    const front = sorted.map(() => d.popFront());
    const back = sorted.map(() => d.popBack());

    expect(front).toStrictEqual(numbers.toReversed());
    expect(back).toStrictEqual(sorted.toReversed());
    expect([d.popFront(), d.popBack(), d.at(0.2), d.at(-1), d.at(0)]).toStrictEqual(
      Array.from({ length: 5 })
    );

    d.pushBack(9);
    d.clear();

    expect(d.size).toBe(0);
  });

  it("tracks FIFO and LIFO through empty and populated states", () => {
    const s = MutableStack.from(numbers);
    const q = MutableQueue.from(numbers);

    expect([s.size, q.size, s.peek(), q.peek()]).toStrictEqual([127, 127, numbers.at(-1), 0]);
    expect([...s]).toStrictEqual(numbers);
    expect([...q]).toStrictEqual(numbers);
    expect(numbers.map(() => s.pop())).toStrictEqual(numbers.toReversed());
    expect(numbers.map(() => q.dequeue())).toStrictEqual(numbers);
    expect(s.peek()).toBeUndefined();
    expect(q.peek()).toBeUndefined();

    q.enqueue(0);
    s.push(1);
    s.clear();
    q.clear();

    expect([...s, ...q]).toStrictEqual([]);
  });

  it("heapifies and sifts in both directions", () => {
    const heap = MutableHeap.from(numbers, compareNumbers);

    expect(heap.peek()).toBe(0);
    expect([...heap].toSorted(compareNumbers)).toStrictEqual(sorted);
    expect(sorted.map(() => heap.pop())).toStrictEqual(sorted);
    expect(heap.pop()).toBeUndefined();

    for (const n of sorted.toReversed()) {
      heap.push(n);
    }

    heap.push(500);

    expect(heap.pop()).toBe(0);
    expect(heap.size).toBe(127);

    heap.clear();

    expect(heap.size).toBe(0);
    expect([
      compareNumbers(Number.NaN, 1),
      compareNumbers(Number.NaN, Number.NaN),
      compareNumbers(1, Number.NaN),
    ]).toStrictEqual([1, 0, -1]);
    expect([
      compareStrings("a", "a"),
      compareStrings("a", "b"),
      compareStrings("b", "a"),
    ]).toStrictEqual([0, -1, 1]);
  });

  it("keeps heap content and later behavior when the comparator throws", () => {
    const values = [5, 2, 8, 1, 9, 3, 7];
    const failures: string[] = [];

    for (const kind of ["push", "pop"] as const) {
      for (let limit = 1; limit <= 16; limit += 1) {
        let failAt = Number.POSITIVE_INFINITY;
        let calls = 0;

        const compare = (left: number, right: number): number => {
          calls += 1;

          if (calls === failAt) {
            throw new Error("comparison failed");
          }

          return compareNumbers(left, right);
        };

        const heap = MutableHeap.from(values, compare);
        const control = MutableHeap.from(values, compareNumbers);
        const before = [...heap];

        calls = 0;
        failAt = limit;
        let threw = false;

        try {
          if (kind === "push") {
            heap.push(0);
          } else {
            heap.pop();
          }
        } catch (error) {
          if (!(error instanceof Error) || error.message !== "comparison failed") {
            throw error;
          }

          threw = true;
        }

        failAt = Number.POSITIVE_INFINITY;

        if (!threw) {
          break;
        }

        if ([...heap].join(",") !== before.join(",")) {
          failures.push(`${kind} changed content at limit ${limit}`);
        }

        heap.push(4);

        control.push(4);

        const actual: number[] = [];
        const expected: number[] = [];
        let item = heap.pop();

        while (item !== undefined) {
          actual.push(item);
          item = heap.pop();
        }

        item = control.pop();

        while (item !== undefined) {
          expected.push(item);
          item = control.pop();
        }

        if (actual.join(",") !== expected.join(",")) {
          failures.push(`${kind} changed later behavior at limit ${limit}`);
        }
      }
    }

    expect(failures).toStrictEqual([]);
  });

  it("preserves rank and range across AVL rotations and deletions", () => {
    const map = MutableOrderedMap.from(
      numbers.map((n): [number, number] => [n, n]),
      compareNumbers
    );

    const set = MutableOrderedSet.from(numbers, compareNumbers);
    map.set(1, 7);
    set.add(1);

    expect(map.get(1)).toBe(7);

    map.set(1, 1);

    expect(map.get(-1)).toBeUndefined();
    expect(map.has(12)).toBe(true);
    expect(set.has(12)).toBe(true);
    expect([...map.keys()]).toStrictEqual(sorted);
    expect([...map.values()]).toStrictEqual(sorted);
    expect([...map.entries()]).toStrictEqual([...map.sorted()]);
    expect([...set.values()]).toStrictEqual([...set.sorted()]);
    expect([...set.range(7, 18)]).toStrictEqual(sorted.slice(7, 18));
    expect([...map.range(120, 150)]).toStrictEqual(sorted.slice(120).map((n) => [n, n]));
    expect([...map.range(8, 2)]).toStrictEqual([]);
    expect([map.at(-1), set.at(127), set.at(1.2)]).toStrictEqual([undefined, undefined, undefined]);
    expect(sorted.map((i) => map.at(i)?.[0])).toStrictEqual(sorted);
    expect(sorted.map((i) => set.at(i))).toStrictEqual(sorted);
    expect(numbers.map((n) => map.rank(n))).toStrictEqual(numbers);
    expect(numbers.map((n) => set.rank(n))).toStrictEqual(numbers);
    expect(map.delete(-1)).toBe(false);
    expect(set.delete(200)).toBe(false);

    const states = numbers.map((n) => [
      map.delete(n),
      set.delete(n),
      map.size,
      set.size,
      [...map.keys()].join(","),
      [...set].join(","),
    ]);

    expect(states).toStrictEqual(
      numbers.map((_, i) => {
        const remaining = numbers.slice(i + 1).toSorted(compareNumbers);

        return [
          true,
          true,
          remaining.length,
          remaining.length,
          remaining.join(","),
          remaining.join(","),
        ];
      })
    );
    expect(new MutableOrderedSet(compareNumbers).size).toBe(0);

    map.set(3, 4).clear();
    set.add(2).clear();

    expect(map.size + set.size).toBe(0);
  });
});

describe("persistent AVL operations", () => {
  it("agrees with sorted arrays across updates, splits and joins", () => {
    let tree: OrderedSet<number> = OrderedSet.empty(compareNumbers);

    for (const n of numbers) {
      tree = tree.add(n);
    }

    expect(tree.size).toBe(127);
    expect([...tree]).toStrictEqual(sorted);
    expect([tree.has(0), tree.has(-1), tree.has(200)]).toStrictEqual([true, false, false]);
    expect(sorted.map((i) => tree.at(i))).toStrictEqual(sorted);
    expect([tree.at(-1), tree.at(127), tree.at(-128), tree.at(0.5)]).toStrictEqual([
      126,
      undefined,
      undefined,
      undefined,
    ]);

    const original = tree;

    for (const n of numbers) {
      tree = tree.add(n).delete(n).delete(n);
    }

    expect(tree.size).toBe(0);
    expect(original.size).toBe(127);

    const comparisons = Array.from({ length: 40 }, (_, i) => {
      const a = numbers.slice(i, i + 3 * i);
      const b = sorted.slice(i * 2, 126 - i);
      const l = OrderedSet.from(a, compareNumbers);
      const r = OrderedSet.from(b, compareNumbers);

      return [l.union(r).toArray(), l.intersection(r).toArray(), l.difference(r).toArray()];
    });

    const expected = Array.from({ length: 40 }, (_, i) => {
      const a = new Set(numbers.slice(i, i + 3 * i));
      const b = new Set(sorted.slice(i * 2, 126 - i));

      return [
        [...a.union(b)].toSorted(compareNumbers),
        [...a.intersection(b)].toSorted(compareNumbers),
        [...a.difference(b)].toSorted(compareNumbers),
      ];
    });

    expect(comparisons).toStrictEqual(expected);

    const descending = OrderedSet.empty(reverseOrder(compareNumbers));
    const widened: OrderedSet<number> = descending;

    // @ts-expect-error -- the two orders are known to differ
    expect(() => OrderedSet.of(1).union(descending)).toThrow(TypeError);
    expect(() => original.union(widened)).toThrow(TypeError);
  });
});

describe("comparator identity", () => {
  it("rejects copied direction marks across comparator-driven containers", () => {
    const copied = Object.assign((left: number, right: number) => right - left, {
      ...compareNumbers,
    });

    expect(() => OrderedSet.from([1, 2], copied)).toThrow(TypeError);
    expect(() => OrderedSet.empty(copied)).toThrow(TypeError);
    expect(() => Heap.from([1, 2], copied)).toThrow(TypeError);
    expect(() => Heap.empty(copied)).toThrow(TypeError);
    expect(() => new MutableOrderedMap<number, string>(copied)).toThrow(TypeError);
    expect(() => new MutableOrderedSet<number>(copied)).toThrow(TypeError);
    expect(() => new MutableHeap<number>(copied)).toThrow(TypeError);
    expect(() => new IndexedHeap<number, number>(copied)).toThrow(TypeError);
    expect(() => new MutableIntervalMap<number, string>(copied)).toThrow(TypeError);
    expect(() => new MutableMultiMap<number, string>(copied)).toThrow(TypeError);
    expect(() => new MutableMultiSet<number>(copied)).toThrow(TypeError);
    expect(() => requireRealOrder(copied)).toThrow(TypeError);
    expect(() => reverseOrder(copied)).toThrow(TypeError);
    expect(() => isSameOrder(compareNumbers, copied)).toThrow(TypeError);
    expect(() => isSameOrder(copied, copied)).toThrow(TypeError);

    const original = Heap.from([2, 1], compareNumbers);
    const reversed = reverseOrder(reverseOrder(compareNumbers));

    expectTypeOf(original.peek()).toEqualTypeOf<1>();
    expectTypeOf(Heap.from([1, 2], reversed).peek()).toEqualTypeOf<1>();

    expect([original.peek(), Heap.from([1, 2], reversed).peek()]).toStrictEqual([1, 1]);
    expect(copied(1, 2)).toBe(1);
    expect(compareNumbers(1, 2)).toBe(-1);
    expect(requireRealOrder(compareNumbers)).toBe(true);
    expect(requireRealOrder((left: number, right: number) => left - right)).toBe(false);
  });
});
