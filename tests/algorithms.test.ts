import { describe, expect, it } from "vite-plus/test";

import { compareNumbers, compareStrings } from "../src/comparator";
import { Matrix } from "../src/entries/matrix";
import { read } from "../src/internal/array";
import { MutableDeque } from "../src/mutable/deque";
import { MutableHeap } from "../src/mutable/heap";
import { MutableOrderedMap } from "../src/mutable/ordered-map";
import { MutableOrderedSet } from "../src/mutable/ordered-set";
import { Graph } from "../src/persistent/graph";
import { OrderedSet } from "../src/persistent/ordered-set";
import { Queue } from "../src/persistent/queue";
import { Stack } from "../src/persistent/stack";
import { Trie } from "../src/persistent/trie";

const createRandom = (seed: number): (() => number) => {
  let state = Math.abs(seed) % 2_147_483_647;

  if (state === 0) {
    state = 1;
  }

  return () => {
    state = (state * 48_271) % 2_147_483_647;

    return state / 2_147_483_647;
  };
};

const randomInt = (random: () => number, bound: number): number => Math.floor(random() * bound);

const atModel = (items: readonly number[], index: number): number | undefined => {
  if (!Number.isInteger(index)) {
    return undefined;
  }

  const normalized = index < 0 ? items.length + index : index;

  if (normalized < 0 || normalized >= items.length) {
    return undefined;
  }

  return read(items, normalized);
};

interface Key {
  readonly id: number;
  readonly tag: number;
}

interface MapExpectation {
  readonly key: Key;
  value: string;
}

const compareKeys = (left: Key, right: Key): number => compareNumbers(left.id, right.id);

const compareOptionalNumbers = (left: number | undefined, right: number | undefined): number => {
  if (left === undefined) {
    return right === undefined ? 0 : -1;
  }

  if (right === undefined) {
    return 1;
  }

  return compareNumbers(left, right);
};

const naiveCanReach = (
  adjacency: Readonly<Record<string, readonly string[]>>,
  from: string,
  to: string
): boolean => {
  if (!Object.hasOwn(adjacency, from) || !Object.hasOwn(adjacency, to)) {
    return false;
  }

  const visited = new Set<string>();

  const visit = (vertex: string): boolean => {
    if (vertex === to) {
      return true;
    }

    if (visited.has(vertex)) {
      return false;
    }

    visited.add(vertex);

    const targets = adjacency[vertex];

    if (targets === undefined) {
      return false;
    }

    for (const target of targets) {
      if (visit(target)) {
        return true;
      }
    }

    return false;
  };

  return visit(from);
};

const sameNumbers = (left: readonly number[], right: readonly number[]): boolean =>
  left.length === right.length &&
  left.every((value, index) => Object.is(value, read(right, index)));

const recordMismatch = (
  failures: string[],
  label: string,
  actual: number | undefined,
  expected: number | undefined
): void => {
  if (!Object.is(actual, expected)) {
    failures.push(`${label}: expected ${String(expected)}, got ${String(actual)}`);
  }
};

const checkDequeState = (
  deque: MutableDeque<number>,
  model: readonly number[],
  label: string,
  failures: string[]
): void => {
  if (deque.size !== model.length) {
    failures.push(`${label} size: expected ${model.length}, got ${deque.size}`);
  }

  const actual = [...deque];

  if (!sameNumbers(actual, model)) {
    failures.push(`${label} contents: expected ${model.join(",")}, got ${actual.join(",")}`);
  }
};

const drainDeque = (deque: MutableDeque<number>, model: number[], failures: string[]): void => {
  for (let step = 0; step < 120; step += 1) {
    if (step % 2 === 0) {
      recordMismatch(failures, "drain front", deque.popFront(), model.shift());
    } else {
      recordMismatch(failures, "drain back", deque.popBack(), model.pop());
    }
  }
};

const stepDeque = (
  deque: MutableDeque<number>,
  model: number[],
  random: () => number,
  nextValue: number,
  step: number,
  failures: string[]
): number => {
  const action = randomInt(random, 6);

  if (action === 0) {
    deque.pushFront(nextValue);
    model.unshift(nextValue);

    return nextValue + 1;
  }

  if (action === 1) {
    deque.pushBack(nextValue);
    model.push(nextValue);

    return nextValue + 1;
  }

  if (action === 2) {
    recordMismatch(failures, "popFront", deque.popFront(), model.shift());
  } else if (action === 3) {
    recordMismatch(failures, "popBack", deque.popBack(), model.pop());
  } else if (action === 4) {
    const index = randomInt(random, model.length + 4) - model.length - 2;

    recordMismatch(failures, `at(${index})`, deque.at(index), atModel(model, index));
  } else {
    checkDequeState(deque, model, `step ${step}`, failures);
  }

  return nextValue;
};

const checkMapContents = (
  map: MutableOrderedMap<Key, string>,
  expected: ReadonlyMap<number, MapExpectation>,
  sortedIds: readonly number[],
  trial: number,
  failures: string[]
): void => {
  if (map.size !== sortedIds.length) {
    failures.push(`size ${trial}: expected ${sortedIds.length}, got ${map.size}`);
  }

  const keys = [...map.keys()];

  for (const id of sortedIds) {
    const modelEntry = expected.get(id);
    const actual = map.get({ id, tag: -1 });

    if (modelEntry === undefined || actual !== modelEntry.value) {
      failures.push(`value ${trial}/${id}: expected ${modelEntry?.value}, got ${actual}`);
    }

    const index = sortedIds.indexOf(id);
    const rank = map.rank({ id, tag: -1 });

    if (rank !== index) {
      failures.push(`rank ${trial}/${id}: expected ${index}, got ${rank}`);
    }

    const entry = map.at(index);

    if (entry === undefined || entry[0].id !== id || entry[0].tag !== modelEntry?.key.tag) {
      failures.push(`at ${trial}/${id}: got ${entry?.[0].tag}`);
    }
  }

  if (map.has({ id: 99, tag: -1 })) {
    failures.push("absent key reported present");
  }

  if (map.at(-1) !== undefined || map.at(sortedIds.length) !== undefined) {
    failures.push("out of range at returned an entry");
  }

  for (let index = 0; index < sortedIds.length; index += 1) {
    const id = read(sortedIds, index);
    const stored = read(keys, index);
    const modelEntry = expected.get(id);

    if (stored.id !== id || stored.tag !== modelEntry?.key.tag) {
      failures.push(`key identity ${trial}/${id}: got tag ${stored.tag}`);
    }
  }
};

const deleteMapKeys = (
  map: MutableOrderedMap<Key, string>,
  expected: Map<number, MapExpectation>,
  sortedIds: number[],
  trial: number,
  failures: string[]
): void => {
  for (const id of [...sortedIds, -1, 100]) {
    const modelEntry = expected.get(id);
    const expectedDelete = modelEntry !== undefined;
    const removed = map.delete({ id, tag: -1 });

    if (removed !== expectedDelete) {
      failures.push(`delete ${trial}/${id}: expected ${expectedDelete}, got ${removed}`);
    }

    if (modelEntry !== undefined) {
      expected.delete(id);
      sortedIds.splice(sortedIds.indexOf(id), 1);
    }

    if (map.size !== expected.size || map.delete({ id, tag: -1 })) {
      failures.push(`delete repeat ${trial}/${id}`);
    }

    const remaining = [...map.keys()].map((key) => key.id);

    if (
      remaining.length !== sortedIds.length ||
      remaining.some((value, index) => value !== read(sortedIds, index))
    ) {
      failures.push(
        `delete order ${trial}/${id}: expected ${sortedIds.join(",")}, got ${remaining.join(",")}`
      );
    }

    for (let index = 0; index < sortedIds.length; index += 1) {
      const entry = map.at(index);

      if (entry === undefined || entry[0].id !== read(sortedIds, index)) {
        failures.push(`delete at ${trial}/${id}/${index}`);
      }
    }
  }
};

const runOrderedMapTrial = (random: () => number, trial: number, failures: string[]): void => {
  const entryCount = randomInt(random, 25);
  const entries: (readonly [Key, string])[] = [];
  const expected = new Map<number, MapExpectation>();

  for (let index = 0; index < entryCount; index += 1) {
    const key: Key = { id: randomInt(random, 12), tag: index };
    const value = `value-${index}`;

    entries.push([key, value]);

    const existing = expected.get(key.id);

    if (existing === undefined) {
      expected.set(key.id, { key, value });
    } else {
      existing.value = value;
    }
  }

  const sortedIds = [...expected.keys()].toSorted(compareNumbers);
  const built = new MutableOrderedMap(compareKeys, entries);
  const repeated = new MutableOrderedMap<Key, string>(compareKeys);

  for (const [key, value] of entries) {
    repeated.set(key, value);
  }

  for (const map of [built, repeated]) {
    checkMapContents(map, expected, sortedIds, trial, failures);
  }

  deleteMapKeys(built, expected, sortedIds, trial, failures);
};

const recordAlgebra = (
  left: OrderedSet<number>,
  right: OrderedSet<number>,
  observed: number[][][],
  expected: number[][][],
  snapshotsBefore: number[][][],
  snapshotsAfter: number[][][]
): void => {
  const beforeLeft = [...left];
  const beforeRight = [...right];
  const leftSet = new Set(beforeLeft);
  const rightSet = new Set(beforeRight);

  snapshotsBefore.push([beforeLeft, beforeRight]);
  observed.push([
    [...left.union(right)],
    [...left.intersection(right)],
    [...left.difference(right)],
  ]);
  snapshotsAfter.push([[...left], [...right]]);
  expected.push([
    [...new Set([...leftSet, ...rightSet])].toSorted(compareNumbers),
    [...leftSet].filter((value) => rightSet.has(value)).toSorted(compareNumbers),
    [...leftSet].filter((value) => !rightSet.has(value)).toSorted(compareNumbers),
  ]);
};

const checkStackState = (
  label: string,
  stack: Stack<readonly number[]>,
  model: readonly number[],
  failures: string[]
): void => {
  if (stack.size !== model.length) {
    failures.push(`${label} size: expected ${model.length}, got ${stack.size}`);
  }

  const contents = stack.toArray();

  if (!sameNumbers(contents, model)) {
    failures.push(`${label} contents: expected ${model.join(",")}, got ${contents.join(",")}`);
  }

  for (let index = -model.length - 2; index <= model.length + 1; index += 1) {
    const actual = stack.at(index);
    const expected = atModel(model, index);

    if (!Object.is(actual, expected)) {
      failures.push(`${label} at(${index}): expected ${String(expected)}, got ${String(actual)}`);
    }
  }
};

const checkQueueState = (
  label: string,
  queue: Queue<readonly number[]>,
  model: readonly number[],
  failures: string[]
): void => {
  if (queue.size !== model.length) {
    failures.push(`${label} size: expected ${model.length}, got ${queue.size}`);
  }

  const contents = queue.toArray();

  if (!sameNumbers(contents, model)) {
    failures.push(`${label} contents: expected ${model.join(",")}, got ${contents.join(",")}`);
  }

  for (let index = -model.length - 2; index <= model.length + 1; index += 1) {
    const actual = queue.at(index);
    const expected = atModel(model, index);

    if (!Object.is(actual, expected)) {
      failures.push(`${label} at(${index}): expected ${String(expected)}, got ${String(actual)}`);
    }
  }
};

type StackRemainder = readonly [number, Stack<readonly number[]>] | undefined;

type QueueRemainder = readonly [number, Queue<readonly number[]>] | undefined;

const stackRemainder = (result: StackRemainder): Stack<readonly number[]> =>
  result === undefined ? Stack.empty() : result[1];

const queueRemainder = (result: QueueRemainder): Queue<readonly number[]> =>
  result === undefined ? Queue.empty() : result[1];

const checkStackSizes = (failures: string[]): void => {
  for (let size = 0; size <= 70; size += 1) {
    const values = Array.from({ length: size }, (_, index) => index * 3 - size);
    const reversedValues = values.toReversed();
    const stack = Stack.from(values);

    checkStackState(`stack ${size}`, stack, values, failures);
    checkStackState(`stack ${size} pushed`, stack.push(1000), [...values, 1000], failures);
    checkStackState(`stack ${size} reversed`, stack.reverse(), reversedValues, failures);
    checkStackState(
      `stack ${size} popped`,
      stackRemainder(stack.tryPop()),
      values.slice(0, -1),
      failures
    );
    checkStackState(
      `stack ${size} reversed popped`,
      stackRemainder(stack.reverse().tryPop()),
      reversedValues.slice(0, -1),
      failures
    );
  }
};

const checkQueueSizes = (failures: string[]): void => {
  for (let size = 0; size <= 70; size += 1) {
    const values = Array.from({ length: size }, (_, index) => index * 3 - size);
    const reversedValues = values.toReversed();
    const queue = Queue.from(values);

    checkQueueState(`queue ${size}`, queue, values, failures);
    checkQueueState(`queue ${size} enqueued`, queue.enqueue(1000), [...values, 1000], failures);
    checkQueueState(`queue ${size} reversed`, queue.reverse(), reversedValues, failures);
    checkQueueState(
      `queue ${size} dequeued`,
      queueRemainder(queue.tryDequeue()),
      values.slice(1),
      failures
    );
    checkQueueState(
      `queue ${size} reversed dequeued`,
      queueRemainder(queue.reverse().tryDequeue()),
      reversedValues.slice(1),
      failures
    );

    let mixed = Queue.from(values.slice(0, 1));

    for (const value of values.slice(1)) {
      mixed = mixed.enqueue(value);
    }

    checkQueueState(`queue ${size} mixed`, mixed, values, failures);
    checkQueueState(
      `queue ${size} mixed dequeued`,
      queueRemainder(mixed.tryDequeue()),
      values.slice(1),
      failures
    );
  }
};

describe("differential algorithms", () => {
  it("matches sorted arrays with mutable heaps for sizes through forty", () => {
    const random = createRandom(11);

    for (let size = 0; size <= 40; size += 1) {
      const values = Array.from(
        { length: size },
        (_unused, index) => ((index * 7 + size * 5) % 13) - 6
      );

      const sorted = values.toSorted(compareNumbers);
      const fromHeap = MutableHeap.from(values, compareNumbers);
      const pushedHeap = new MutableHeap<number>(compareNumbers);
      const order = values.map((_unused, index) => index);

      for (let index = order.length - 1; index > 0; index -= 1) {
        const swap = randomInt(random, index + 1);
        const current = read(order, index);

        order[index] = read(order, swap);
        order[swap] = current;
      }

      for (const index of order) {
        pushedHeap.push(read(values, index));
      }

      expect(fromHeap.size).toBe(size);
      expect(pushedHeap.size).toBe(size);
      expect([...fromHeap].toSorted(compareNumbers)).toStrictEqual(sorted);
      expect([...pushedHeap].toSorted(compareNumbers)).toStrictEqual(sorted);

      const fromPops: (number | undefined)[] = [];
      const fromPeeks: (number | undefined)[] = [];
      const pushedPops: (number | undefined)[] = [];
      const pushedPeeks: (number | undefined)[] = [];

      for (let step = 0; step < size; step += 1) {
        fromPeeks.push(fromHeap.peek());
        fromPops.push(fromHeap.pop());
        pushedPeeks.push(pushedHeap.peek());
        pushedPops.push(pushedHeap.pop());
      }

      expect(fromPeeks).toStrictEqual(sorted);
      expect(fromPops).toStrictEqual(sorted);
      expect(pushedPeeks).toStrictEqual(sorted);
      expect(pushedPops).toStrictEqual(sorted);
      expect([fromHeap.size, pushedHeap.size]).toStrictEqual([0, 0]);
      expect([fromHeap.peek(), pushedHeap.pop(), fromHeap.pop()]).toStrictEqual([
        undefined,
        undefined,
        undefined,
      ]);
    }
  });

  it("matches an array through random deque operations and resizing", () => {
    const random = createRandom(23);
    const deque = new MutableDeque<number>();
    const model: number[] = [];
    const failures: string[] = [];
    let nextValue = 0;

    for (let value = 0; value < 60; value += 1) {
      deque.pushBack(value);
      model.push(value);
      deque.pushFront(1000 + value);
      model.unshift(1000 + value);
    }

    checkDequeState(deque, model, "filled", failures);
    drainDeque(deque, model, failures);
    checkDequeState(deque, model, "drained", failures);

    for (let step = 0; step < 3000; step += 1) {
      nextValue = stepDeque(deque, model, random, nextValue, step, failures);
    }

    checkDequeState(deque, model, "final", failures);

    expect(failures).toStrictEqual([]);
  });

  it("agrees on ordered map construction, updates, ranks and deletions", () => {
    const random = createRandom(31);
    const failures: string[] = [];

    for (let trial = 0; trial < 20; trial += 1) {
      runOrderedMapTrial(random, trial, failures);
    }

    expect(failures).toStrictEqual([]);
  });

  it("orders undefined first in mutable ordered maps", () => {
    const entries: (readonly [number | undefined, string])[] = [
      [3, "three"],
      [undefined, "first"],
      [1, "one"],
      [undefined, "last"],
      [2, "two"],
    ];

    const built = new MutableOrderedMap(compareOptionalNumbers, entries);
    const repeated = new MutableOrderedMap<number | undefined, string>(compareOptionalNumbers);

    for (const [key, value] of entries) {
      repeated.set(key, value);
    }

    for (const map of [built, repeated]) {
      expect([...map.keys()]).toStrictEqual([undefined, 1, 2, 3]);
      expect([...map.values()]).toStrictEqual(["last", "one", "two", "three"]);
      expect(map.has(undefined)).toBe(true);
      expect(map.get(undefined)).toBe("last");
      expect(map.rank(undefined)).toBe(0);
      expect(map.rank(1)).toBe(1);
      expect(map.rank(4)).toBe(4);
      expect(map.at(0)).toStrictEqual([undefined, "last"]);
      expect(map.at(3)).toStrictEqual([3, "three"]);
      expect(map.at(-1)).toBeUndefined();
      expect(map.delete(undefined)).toBe(true);
      expect(map.has(undefined)).toBe(false);
      expect([...map.keys()]).toStrictEqual([1, 2, 3]);
      expect(map.delete(undefined)).toBe(false);
    }
  });

  it("orders undefined first in mutable and persistent ordered sets", () => {
    const values: (number | undefined)[] = [3, undefined, 1, undefined, 2];
    const mutable = MutableOrderedSet.from(values, compareOptionalNumbers);
    const constructed = new MutableOrderedSet(compareOptionalNumbers, values);

    for (const set of [mutable, constructed]) {
      expect([...set]).toStrictEqual([undefined, 1, 2, 3]);
      expect(set.size).toBe(4);
      expect(set.has(undefined)).toBe(true);
      expect(set.at(0)).toBeUndefined();
      expect(set.at(1)).toBe(1);
      expect(set.rank(undefined)).toBe(0);
      expect(set.rank(2)).toBe(2);
      expect(set.delete(undefined)).toBe(true);
      expect([...set]).toStrictEqual([1, 2, 3]);
      expect(set.has(undefined)).toBe(false);

      set.add(undefined);

      expect([...set]).toStrictEqual([undefined, 1, 2, 3]);
      expect(set.has(undefined)).toBe(true);
    }

    const persistent = OrderedSet.from(values, compareOptionalNumbers);

    const incremental = OrderedSet.empty(compareOptionalNumbers)
      .add(3)
      .add(undefined)
      .add(1)
      .add(undefined)
      .add(2);

    for (const set of [persistent, incremental]) {
      expect([...set]).toStrictEqual([undefined, 1, 2, 3]);
      expect(set.toArray()).toStrictEqual([undefined, 1, 2, 3]);
      expect(set.size).toBe(4);
      expect(set.has(undefined)).toBe(true);
      expect(set.has(1)).toBe(true);
      expect(set.add(0).toArray()).toStrictEqual([undefined, 0, 1, 2, 3]);
      expect(set.delete(undefined).toArray()).toStrictEqual([1, 2, 3]);
      expect(set.delete(undefined).has(undefined)).toBe(false);
    }
  });

  it("matches native set algebra for independent and derived ordered sets", () => {
    const random = createRandom(37);
    const observed: number[][][] = [];
    const expected: number[][][] = [];
    const snapshotsBefore: number[][][] = [];
    const snapshotsAfter: number[][][] = [];

    for (let trial = 0; trial < 24; trial += 1) {
      const independentA = Array.from(
        { length: randomInt(random, 18) },
        () => randomInt(random, 28) - 12
      );

      const independentB = Array.from(
        { length: randomInt(random, 18) },
        () => randomInt(random, 28) - 12
      );

      const a = OrderedSet.from(independentA, compareNumbers);
      const b = OrderedSet.from(independentB, compareNumbers);

      recordAlgebra(a, b, observed, expected, snapshotsBefore, snapshotsAfter);
      recordAlgebra(a, a, observed, expected, snapshotsBefore, snapshotsAfter);
      recordAlgebra(b, b, observed, expected, snapshotsBefore, snapshotsAfter);

      const baseValues = Array.from(
        { length: randomInt(random, 16) },
        () => randomInt(random, 20) - 10
      );

      const base = OrderedSet.from(baseValues, compareNumbers);

      const addA = OrderedSet.from(
        [randomInt(random, 20) - 10, randomInt(random, 20) - 10],
        compareNumbers
      );

      const removeA = OrderedSet.from([randomInt(random, 20) - 10], compareNumbers);
      const derivedA = base.union(addA).difference(removeA);
      const addB = OrderedSet.from([randomInt(random, 20) - 10], compareNumbers);

      const removeB = OrderedSet.from(
        [randomInt(random, 20) - 10, randomInt(random, 20) - 10],
        compareNumbers
      );

      const derivedB = derivedA.union(addB).difference(removeB);

      recordAlgebra(derivedA, derivedB, observed, expected, snapshotsBefore, snapshotsAfter);
      recordAlgebra(derivedB, base, observed, expected, snapshotsBefore, snapshotsAfter);
      recordAlgebra(derivedA, derivedA, observed, expected, snapshotsBefore, snapshotsAfter);
      recordAlgebra(base, derivedA, observed, expected, snapshotsBefore, snapshotsAfter);
    }

    expect(observed).toStrictEqual(expected);
    expect(snapshotsAfter).toStrictEqual(snapshotsBefore);
  });

  it("matches array indexing for every stack and queue position", () => {
    const failures: string[] = [];

    checkStackSizes(failures);
    checkQueueSizes(failures);

    expect(failures).toStrictEqual([]);
  });

  it("matches naive matrix multiplication and tiled transposition", () => {
    for (let inner = 1; inner <= 9; inner += 1) {
      for (let rows = 1; rows <= 3; rows += 1) {
        for (let cols = 1; cols <= 5; cols += 1) {
          // Thirds round, so a kernel that adds terms in another order fails.
          const left: number[][] = Array.from({ length: rows }, (_rowIndex, row) =>
            Array.from(
              { length: inner },
              (_columnIndex, column) => (((row * 5 + column * 3 + inner * 7) % 11) - 5) / 3
            )
          );

          const right: number[][] = Array.from({ length: inner }, (_rowIndex, row) =>
            Array.from(
              { length: cols },
              (_columnIndex, column) => (((row * 7 + column * 2 + rows * 3) % 9) - 4) / 3
            )
          );

          const product = Matrix.from(left).multiply(Matrix.from(right));

          const expected = Array.from({ length: rows }, (_rowIndex, row) =>
            Array.from({ length: cols }, (_columnIndex, column) => {
              let sum = 0;

              for (let index = 0; index < inner; index += 1) {
                sum += read(read(left, row), index) * read(read(right, index), column);
              }

              return sum;
            })
          );

          const actual = Array.from({ length: rows }, (_rowIndex, row) =>
            Array.from({ length: cols }, (_columnIndex, column) => product.tryGet(row, column))
          );

          expect([product.rows, product.cols]).toStrictEqual([rows, cols]);
          expect(actual).toStrictEqual(expected);
        }
      }
    }

    for (const rows of [31, 32, 33, 65]) {
      for (const cols of [31, 32, 33, 65]) {
        const source = Array.from({ length: rows }, (_rowIndex, row) =>
          Array.from(
            { length: cols },
            (_columnIndex, column) => ((row * 31 + column * 17) % 101) - 50
          )
        );

        const matrix = Matrix.from(source);
        const transposed = matrix.transpose();

        const expected = Array.from({ length: cols }, (_columnIndex, column) =>
          Array.from({ length: rows }, (_rowIndex, row) => read(read(source, row), column))
        );

        const actual = Array.from({ length: cols }, (_columnIndex, column) =>
          Array.from({ length: rows }, (_rowIndex, row) => transposed.tryGet(column, row))
        );

        expect([transposed.rows, transposed.cols]).toStrictEqual([cols, rows]);
        expect(actual).toStrictEqual(expected);
        expect(transposed.transpose().tryGet(rows - 1, cols - 1)).toBe(
          matrix.tryGet(rows - 1, cols - 1)
        );
      }
    }
  });

  it("matches array filtering for trie membership and prefixes", () => {
    const random = createRandom(53);
    const alphabet = ["a", "b", "c"];

    for (let trial = 0; trial < 30; trial += 1) {
      const words: string[] = [];
      const count = randomInt(random, 15);

      for (let index = 0; index < count; index += 1) {
        const length = randomInt(random, 7);
        let word = "";

        for (let position = 0; position < length; position += 1) {
          word += read(alphabet, randomInt(random, alphabet.length));
        }

        words.push(word);
      }

      const trie = Trie.of(...words);
      const unique = [...new Set(words)];
      const queries = new Set<string>(["", ...unique]);

      for (const word of unique) {
        for (let end = 0; end <= word.length; end += 1) {
          queries.add(word.slice(0, end));
          queries.add(`${word.slice(0, end)}z`);
        }
      }

      const actualMembers: boolean[] = [];
      const expectedMembers: boolean[] = [];
      const actualPrefixes: string[][] = [];
      const expectedPrefixes: string[][] = [];

      for (const query of queries) {
        actualMembers.push(trie.has(query));
        expectedMembers.push(unique.includes(query));
        actualPrefixes.push([...trie.prefix(query)]);
        expectedPrefixes.push(
          unique.filter((word) => word.startsWith(query)).toSorted(compareStrings)
        );
      }

      expect(actualMembers).toStrictEqual(expectedMembers);
      expect(actualPrefixes).toStrictEqual(expectedPrefixes);
    }
  });

  it("matches a naive search for repeated graph reachability queries", () => {
    const random = createRandom(71);

    for (let trial = 0; trial < 30; trial += 1) {
      const count = 1 + randomInt(random, 8);
      const vertices = Array.from({ length: count }, (_, index) => `v${index}`);
      const adjacency: Record<string, string[]> = {};

      for (const from of vertices) {
        const targets: string[] = [];
        const targetCount = randomInt(random, 5);

        for (let index = 0; index < targetCount; index += 1) {
          targets.push(read(vertices, randomInt(random, count)));
        }

        adjacency[from] = targets;
      }

      const graph = Graph.from(adjacency);
      const actual: boolean[] = [];
      const expected: boolean[] = [];

      for (let pass = 0; pass < 2; pass += 1) {
        for (const from of vertices) {
          for (const to of vertices) {
            actual.push(graph.canReach(from, to));
            expected.push(naiveCanReach(adjacency, from, to));
          }
        }
      }

      expect(actual).toStrictEqual(expected);
    }

    const inherited: Record<string, string[]> = {};

    Object.setPrototypeOf(inherited, { a: [] });

    expect(() => Graph.from(inherited)).toThrow(TypeError);

    const hidden: Record<string, string[]> = {};

    Object.defineProperty(hidden, "a", { value: [], enumerable: false });

    expect(() => Graph.from(hidden)).toThrow(TypeError);
  });
});
