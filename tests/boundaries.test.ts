import { describe, expect, it } from "vite-plus/test";

import { compareNumbers } from "../src/comparator";
import { Matrix } from "../src/entries/matrix";
import { TypedMap } from "../src/entries/typed-map";
import { read } from "../src/internal/array";
import { Graph } from "../src/persistent/graph";
import { Heap } from "../src/persistent/heap";
import { OrderedSet } from "../src/persistent/ordered-set";
import { Queue } from "../src/persistent/queue";
import { Stack } from "../src/persistent/stack";
import { Trie } from "../src/persistent/trie";

const dimension = (n: number) => Matrix.zeros(n, 2);

describe("runtime boundaries", () => {
  it("protects factory invariants for JavaScript callers", () => {
    for (const ctor of [Matrix, Queue, Stack, TypedMap, Heap, Graph, OrderedSet, Trie]) {
      expect(() => {
        Reflect.construct(ctor, []);
      }).toThrow(TypeError);
    }

    expect(() => read([], 0)).toThrow(RangeError);

    const bad: Record<string, string[]> = {};
    Object.defineProperty(bad, "x", { value: undefined, enumerable: true });

    expect(() => Graph.from(bad)).toThrow(TypeError);
  });

  it("rejects unchecked removals and peeks", () => {
    const heap = Heap.empty(compareNumbers);

    // @ts-expect-error -- JavaScript may read an empty heap
    expect(() => heap.peek()).toThrow(RangeError);
    // @ts-expect-error -- JavaScript may remove from an empty heap
    expect(() => heap.pop()).toThrow(RangeError);
    // @ts-expect-error -- JavaScript may read an empty stack
    expect(() => Stack.empty().peek()).toThrow(RangeError);
    // @ts-expect-error -- JavaScript may remove from an empty stack
    expect(() => Stack.empty().pop()).toThrow(RangeError);
    // @ts-expect-error -- JavaScript may read an empty queue
    expect(() => Queue.empty().peek()).toThrow(RangeError);
    // @ts-expect-error -- JavaScript may remove from an empty queue
    expect(() => Queue.empty().dequeue()).toThrow(RangeError);
    expect(Queue.of(1, 2).enqueue(3).at(0)).toBe(1);
    expect(Queue.of(1, 2).enqueue(3).at(-1)).toBe(3);
  });

  it("melds both children and validates heap input", () => {
    // @ts-expect-error -- mixed order
    expect(() => Heap.of(1, "a")).toThrow(TypeError);
    // @ts-expect-error -- empty order
    expect(() => Heap.of()).toThrow(TypeError);
    expect(Heap.of("z", "a").peek()).toBe("a");

    let heap = Heap.from(
      Array.from({ length: 121 }, (_, i) => (i * 17) % 121),
      compareNumbers
    );

    const values: number[] = [];

    while (heap.isNonEmpty()) {
      const [item, rest] = heap.pop();
      values.push(item);
      heap = rest;
    }

    expect(values).toStrictEqual(Array.from({ length: 121 }, (_, i) => i));
  });

  it("validates matrix shape and numeric cells at runtime", () => {
    // @ts-expect-error -- non-array
    expect(() => Matrix.from(null)).toThrow(TypeError);
    // @ts-expect-error -- non-array row
    expect(() => Matrix.from([1])).toThrow(TypeError);
    // @ts-expect-error -- invalid subsequent row
    expect(() => Matrix.from([[1], null])).toThrow(TypeError);
    // @ts-expect-error -- invalid cell
    expect(() => Matrix.from([["1"]])).toThrow(TypeError);

    const input: number[][] = [[1], [2, 3]];

    expect(() => Matrix.from(input)).toThrow(RangeError);

    expect(() => dimension(-1)).toThrow(RangeError);
    expect(() => dimension(Number.MAX_SAFE_INTEGER)).toThrow(RangeError);

    const matrix = Matrix.from(input.slice(0, 1));

    // @ts-expect-error -- dynamic dimensions require hasRow/hasCol or tryGet
    expect(() => matrix.get(1, 0)).toThrow(RangeError);
    expect(matrix.tryGet(1, 0)).toBeUndefined();
    expect(() => matrix.add(Matrix.zeros(1, 2))).toThrow(RangeError);
    expect(() => matrix.add(Matrix.zeros(2, 1))).toThrow(RangeError);
    expect(() => matrix.multiply(Matrix.zeros(2, 1))).toThrow(RangeError);
  });

  it("reads matrix rows and widths by position instead of row iterators", () => {
    const reversedRagged: readonly [readonly [1, 2], readonly [3]] = [[1, 2], [3]];
    Object.assign(reversedRagged, {
      [Symbol.iterator]() {
        return [reversedRagged[1]].values();
      },
    });
    const raggedInput: readonly (readonly number[])[] = reversedRagged;

    expect(() => Matrix.from(raggedInput)).toThrow(RangeError);

    const emptyRagged: readonly [readonly [1, 2], readonly [3]] = [[1, 2], [3]];
    Object.assign(emptyRagged, {
      [Symbol.iterator]() {
        return [].values();
      },
    });
    const emptyInput: readonly (readonly number[])[] = emptyRagged;

    expect(() => Matrix.from(emptyInput)).toThrow(RangeError);

    const reversed: readonly [readonly [1, 2], readonly [3, 4]] = [
      [1, 2],
      [3, 4],
    ];

    Object.assign(reversed, {
      [Symbol.iterator]() {
        return [reversed[1], reversed[0]].values();
      },
    });
    const matrix = Matrix.from(reversed);

    expect([matrix.tryGet(0, 1), matrix.tryGet(1, 0)]).toStrictEqual([2, 3]);
  });
});
