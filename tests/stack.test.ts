import { describe, expect, it } from "vite-plus/test";

import { cons, deepestFirst, nodeFrom } from "../src/internal/sequence";
import type { SequenceNode } from "../src/internal/sequence";
import { Stack } from "../src/persistent/stack";

const range = (count: number): number[] => Array.from({ length: count }, (_, index) => index);

describe("stack iteration", () => {
  it("matches array order across block boundaries", () => {
    const sizes = [0, 1, 2, 3, 4, 7, 8, 9, 1023, 1024, 1025, 1026, 2047, 2048, 5000];

    for (const size of sizes) {
      const values = range(size);

      expect([...Stack.from(values)]).toStrictEqual(values);
      expect([...Stack.from(values).reverse()]).toStrictEqual(values.toReversed());
    }
  });

  it("yields only the requested prefix from deepest to top", () => {
    let head: SequenceNode<number> | undefined = undefined;

    for (const value of range(50).toReversed()) {
      head = cons(value, head);
    }

    for (let count = 0; count <= 40; count += 1) {
      expect([...deepestFirst(head, count)]).toStrictEqual(range(count).toReversed());
      expect(nodeFrom(head, count)?.value).toBe(count);
    }

    expect(nodeFrom(head, 50)).toBeUndefined();
  });

  it("keeps stored undefined values", () => {
    const stack = Stack.from([1, undefined, 3]).push(undefined);

    expect([...stack]).toStrictEqual([1, undefined, 3, undefined]);
    expect([...Stack.of(undefined)]).toStrictEqual([undefined]);
  });

  it("supports lazy, independent and partial iteration", () => {
    const values = range(20);
    const stack = Stack.from(values);
    const first = stack[Symbol.iterator]();
    const second = stack[Symbol.iterator]();

    expect(first.next()).toStrictEqual({ done: false, value: 0 });
    expect([...second]).toStrictEqual(values);
    expect(first.next()).toStrictEqual({ done: false, value: 1 });

    const [head, next] = stack;

    expect([head, next]).toStrictEqual([0, 1]);

    const stopped = stack[Symbol.iterator]();

    stopped.next();

    expect([...stack]).toStrictEqual(values);
  });

  it("iterates stacks built by push, pop, reverse, of and from", () => {
    const built = Stack.of(1, 2, 3).push(4);
    const [popped, rest] = built.pop();

    expect(popped).toBe(4);
    expect([...built]).toStrictEqual([1, 2, 3, 4]);
    expect([...rest]).toStrictEqual([1, 2, 3]);
    expect([...built.reverse()]).toStrictEqual([4, 3, 2, 1]);
    expect([...Stack.of(5, 6, 7)]).toStrictEqual([5, 6, 7]);
    expect([...Stack.from([8, 9, 10])]).toStrictEqual([8, 9, 10]);
  });

  it("keeps old versions stable after newer ones exist", () => {
    const original = Stack.of(1, 2, 3);
    const pushed = original.push(4).push(5);
    const [removed, popped] = pushed.pop();
    const reversed = original.reverse();

    expect(removed).toBe(5);
    expect([...original]).toStrictEqual([1, 2, 3]);
    expect([...pushed]).toStrictEqual([1, 2, 3, 4, 5]);
    expect([...popped]).toStrictEqual([1, 2, 3, 4]);
    expect([...reversed]).toStrictEqual([3, 2, 1]);
  });
});
