import { describe, expect, it } from "vite-plus/test";

import { Queue } from "../src/persistent/queue";

type Item = number | undefined;

interface Version {
  readonly queue: Queue<readonly Item[]>;
  readonly model: Item[];
}

const createRandom = (seed: number): (() => number) => {
  let state = seed;

  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) % 4_294_967_296;

    if (state < 0) {
      state += 4_294_967_296;
    }

    return state / 4_294_967_296;
  };
};

const randomValue = (random: () => number): Item => {
  const pick = random();

  if (pick < 0.08) {
    return undefined;
  }

  if (pick < 0.1) {
    return Number.NaN;
  }

  return Math.floor(random() * 1000) - 500;
};

const sameItem = (left: Item | undefined, right: Item | undefined): boolean =>
  Object.is(left, right);

const sameItems = (left: readonly Item[], right: readonly Item[]): boolean =>
  left.length === right.length && left.every((item, index) => sameItem(item, right[index]));

const atModel = (model: readonly Item[], index: number): Item | undefined => {
  if (!Number.isInteger(index)) {
    return undefined;
  }

  const position = index < 0 ? model.length + index : index;

  return position < 0 || position >= model.length ? undefined : model[position];
};

const checkVersion = (version: Version): string[] => {
  const { queue, model } = version;
  const failures: string[] = [];

  if (queue.size !== model.length) {
    failures.push(`size ${queue.size} != ${model.length}`);
  }

  if (!sameItems(queue.toArray(), model)) {
    failures.push("toArray mismatch");
  }

  if (!sameItems([...queue], model)) {
    failures.push("iterator mismatch");
  }

  if (!sameItem(queue.tryPeek(), model[0])) {
    failures.push("tryPeek mismatch");
  }

  for (let index = -model.length - 2; index <= model.length + 1; index += 1) {
    if (!sameItem(queue.at(index), atModel(model, index))) {
      failures.push(`at(${index}) mismatch`);
    }
  }

  if (!sameItem(queue.at(0.5), undefined) || !sameItem(queue.at(Number.NaN), undefined)) {
    failures.push("fractional at mismatch");
  }

  if (!sameItems(queue.reverse().toArray(), model.toReversed())) {
    failures.push("reverse mismatch");
  }

  return failures;
};

const applyAction = (
  base: Version,
  step: number,
  random: () => number,
  versions: Version[],
  failures: string[]
): void => {
  const action = Math.floor(random() * 10);

  if (action < 4) {
    const value = randomValue(random);

    versions.push({ queue: base.queue.enqueue(value), model: [...base.model, value] });

    return;
  }

  if (action < 7) {
    const result = base.queue.tryDequeue();

    if (base.model.length === 0) {
      if (result !== undefined || base.queue.tryPeek() !== undefined) {
        failures.push(`nonempty result at ${step}`);
      }

      return;
    }

    if (result === undefined) {
      failures.push(`missing dequeue at ${step}`);

      return;
    }

    const [item, remaining] = result;

    if (!sameItem(item, base.model[0])) {
      failures.push(`dequeue value at ${step}`);
    }

    versions.push({ queue: remaining, model: base.model.slice(1) });

    return;
  }

  if (action < 8) {
    versions.push({ queue: base.queue.reverse(), model: base.model.toReversed() });

    return;
  }

  if (action === 8 && base.model.length > 0) {
    const result = base.queue.tryDequeue();

    if (result === undefined) {
      failures.push(`missing direct dequeue at ${step}`);
    } else {
      const [item, remaining] = result;

      if (!sameItem(item, base.model[0]) || !sameItem(base.queue.tryPeek(), base.model[0])) {
        failures.push(`direct value at ${step}`);
      }

      versions.push({ queue: remaining, model: base.model.slice(1) });
    }

    return;
  }

  failures.push(...checkVersion(base));
};

const runVersionTree = (): string[] => {
  const random = createRandom(20_261_230);
  const failures: string[] = [];
  const versions: Version[] = [{ queue: Queue.empty(), model: [] }];
  const seedValues: Item[] = [7, undefined, -3, Number.NaN, 12, 0];
  const seeded = Queue.from<Item>(seedValues);

  versions.push({ queue: seeded, model: seedValues });

  for (let step = 0; step < 8000; step += 1) {
    const base = versions[Math.floor(random() * versions.length)];

    if (base === undefined) {
      failures.push(`missing base at ${step}`);

      return failures;
    }

    applyAction(base, step, random, versions, failures);

    const latest = versions.at(-1);

    if (latest === undefined) {
      failures.push(`missing latest at ${step}`);

      return failures;
    }

    if (
      latest.queue.size !== latest.model.length ||
      !sameItems(latest.queue.toArray(), latest.model)
    ) {
      failures.push(`latest mismatch at ${step}`);
    }
  }

  for (let index = 0; index < Math.min(versions.length, 60); index += 1) {
    const version = versions.at(-1 - index);

    if (version !== undefined) {
      failures.push(...checkVersion(version));
    }
  }

  return failures;
};

const checkBuiltQueues = (): string[] => {
  const positional = Queue.of(1, undefined, 3);
  const iterable = Queue.from(new Set<Item>([1, undefined, 3]));
  const emptyFrom = Queue.from<Item>([]);
  const emptyOf = Queue.empty();

  return [
    ...checkVersion({ queue: positional, model: [1, undefined, 3] }),
    ...checkVersion({ queue: iterable, model: [1, undefined, 3] }),
    ...checkVersion({ queue: emptyFrom, model: [] }),
    ...checkVersion({ queue: emptyOf, model: [] }),
    ...checkVersion({ queue: Queue.empty().reverse(), model: [] }),
    ...checkVersion({ queue: Queue.of().reverse(), model: [] }),
    ...checkVersion({ queue: Queue.from<Item>([]).reverse().reverse(), model: [] }),
  ];
};

const checkMixedReversal = (): string[] => {
  let queue: Queue<readonly Item[]> = Queue.from<Item>([1, 2, 3, undefined]);

  for (let value = 4; value < 80; value += 1) {
    queue = queue.enqueue(value);
  }

  return checkVersion({
    queue: queue.reverse().reverse(),
    model: [1, 2, 3, undefined, ...Array.from({ length: 76 }, (_, index) => index + 4)],
  });
};

const drainLongQueue = (): number => {
  let queue: Queue<readonly number[]> = Queue.empty();

  for (let value = 0; value < 200_000; value += 1) {
    queue = queue.enqueue(value);
  }

  let expected = 0;

  while (queue.size > 0) {
    const result = queue.tryDequeue();

    if (result === undefined) {
      throw new Error(`missing item at ${expected}`);
    }

    const [value, remaining] = result;

    if (value !== expected) {
      throw new Error(`bad drain at ${expected}`);
    }

    expected += 1;
    queue = remaining;
  }

  return expected;
};

const checkRepeatedVersions = (): string[] => {
  const failures: string[] = [];
  let queue: Queue<readonly number[]> = Queue.of(0);

  for (let value = 1; value < 20_000; value += 1) {
    queue = queue.enqueue(value);
  }

  const first = queue.tryDequeue();

  if (first === undefined) {
    failures.push("missing first result");

    return failures;
  }

  const [firstValue, firstRemaining] = first;
  const expectedRemaining = firstRemaining.toArray();

  for (let attempt = 0; attempt < 200; attempt += 1) {
    const result = queue.tryDequeue();

    if (result === undefined) {
      failures.push("missing repeated result");
    } else {
      const [value, remaining] = result;

      if (value !== firstValue || !sameItems(remaining.toArray(), expectedRemaining)) {
        failures.push(`repeated mismatch at ${attempt}`);
      }
    }
  }

  let smaller: Queue<readonly number[]> = Queue.of(0);

  for (let value = 1; value < 1000; value += 1) {
    smaller = smaller.enqueue(value);
  }

  const rotated = smaller.reverse();
  const expected = smaller.toArray().toReversed();

  if (
    !sameItem(rotated.tryPeek(), expected[0]) ||
    !sameItem(rotated.reverse().tryPeek(), smaller.at(0))
  ) {
    failures.push("rotated peek mismatch");
  }

  for (let attempt = 0; attempt < 200; attempt += 1) {
    const result = rotated.tryDequeue();

    if (result === undefined) {
      failures.push("missing rotated result");
    } else {
      const [value, remaining] = result;

      if (value !== expected[0] || !sameItems(remaining.toArray(), expected.slice(1))) {
        failures.push(`rotated mismatch at ${attempt}`);
      }
    }
  }

  return failures;
};

describe("queue", () => {
  it("matches array models across a branching tree of versions", () => {
    expect(runVersionTree()).toStrictEqual([]);
  });

  it("builds from positional items, iterables and empty inputs", () => {
    expect(checkBuiltQueues()).toStrictEqual([]);
  });

  it("keeps stored undefined distinct from missing items", () => {
    const stored = Queue.of(undefined);

    expect(stored.peek()).toBeUndefined();
    expect(stored.size).toBe(1);
    expect(stored.tryPeek()).toBeUndefined();
    expect(stored.toArray()).toStrictEqual([undefined]);
    expect(stored.at(0)).toBeUndefined();
    expect(stored.at(1)).toBeUndefined();

    const [value, rest] = stored.dequeue();

    expect(value).toBeUndefined();
    expect(rest.size).toBe(0);
    expect(rest.tryPeek()).toBeUndefined();
    expect(rest.tryDequeue()).toBeUndefined();

    const single = Queue.of(4);

    expect(single.peek()).toBe(4);
    expect(single.dequeue()[0]).toBe(4);
    expect(Queue.of(4, 5).dequeue()[1].toArray()).toStrictEqual([5]);
  });

  it("reverses mixed chunked queues and handles empty peeks and dequeues", () => {
    const empty: Queue<readonly Item[]> = Queue.empty();

    expect(checkMixedReversal()).toStrictEqual([]);
    expect(empty.tryPeek()).toBeUndefined();
    expect(empty.tryDequeue()).toBeUndefined();
  });

  it("drains two hundred thousand enqueued items without stack overflow", () => {
    expect(drainLongQueue()).toBe(200_000);
  });

  it("alternates reversals with enqueues without splitting the queue", () => {
    // Rebalancing on every step would make this quadratic and exceed the test timeout.
    let queue: Queue<readonly number[]> = Queue.empty();

    for (let value = 0; value < 100_000; value += 1) {
      queue = queue.enqueue(value).reverse();
    }

    expect(queue.size).toBe(100_000);
    expect([queue.at(0), queue.at(1), queue.at(-2), queue.at(-1)]).toStrictEqual([
      99_999, 99_997, 99_996, 99_998,
    ]);

    // Stopping early reads only the first item.
    const [first] = queue;

    expect(first).toBe(99_999);
  });

  it("reuses the same version repeatedly after pending reversals", () => {
    expect(checkRepeatedVersions()).toStrictEqual([]);
  });
});
