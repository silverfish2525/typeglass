import { describe, expect, it } from "vite-plus/test";

import { Queue } from "../src/persistent/queue";

type Item = number | undefined;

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

const checkQueue = (queue: Queue<readonly Item[]>, model: readonly Item[]): string[] => {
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

  for (let index = -model.length - 1; index <= model.length; index += 1) {
    if (!sameItem(queue.at(index), atModel(model, index))) {
      failures.push(`at(${index}) mismatch`);
    }
  }

  if (!sameItem(queue.at(0.5), undefined) || !sameItem(queue.at(Number.NaN), undefined)) {
    failures.push("fractional at mismatch");
  }

  return failures;
};

const checkSmallSizes = (): string[] => {
  const failures: string[] = [];

  for (let size = 0; size <= 5; size += 1) {
    const model: Item[] = Array.from({ length: size }, (_, index) =>
      index === 0 ? undefined : index
    );

    const queue = Queue.from(model);
    const reversedModel = model.toReversed();
    const reversed = queue.reverse();

    failures.push(
      ...checkQueue(queue, model),
      ...checkQueue(reversed, reversedModel),
      ...checkQueue(queue.reverse().reverse(), model)
    );

    if (!sameItem(queue.tryPeek(), model[0])) {
      failures.push(`tryPeek ${size}`);
    }

    if (!sameItem(reversed.tryPeek(), reversedModel[0])) {
      failures.push(`reversed tryPeek ${size}`);
    }

    failures.push(
      ...checkQueue(queue.enqueue(99), [...model, 99]),
      ...checkQueue(reversed.enqueue(99), [...reversedModel, 99])
    );

    if (size === 0) {
      if (queue.isNonEmpty() || reversed.isNonEmpty()) {
        failures.push("empty queue reports items");
      }

      if (queue.tryDequeue() !== undefined || reversed.tryDequeue() !== undefined) {
        failures.push("empty dequeue returned a value");
      }
    } else {
      const [expected, ...remainingModel] = model;
      const tryResult = queue.tryDequeue();

      if (tryResult === undefined) {
        failures.push(`missing tryDequeue ${size}`);
      } else {
        if (!sameItem(tryResult[0], expected)) {
          failures.push(`tryDequeue value ${size}`);
        }

        failures.push(...checkQueue(tryResult[1], remainingModel));
      }

      if (queue.isNonEmpty()) {
        const result = queue.dequeue();

        if (!sameItem(result[0], expected)) {
          failures.push(`dequeue value ${size}`);
        }

        if (!sameItem(queue.peek(), expected)) {
          failures.push(`peek value ${size}`);
        }

        failures.push(...checkQueue(result[1], remainingModel));
      } else {
        failures.push(`nonempty queue reports empty ${size}`);
      }

      if (reversed.isNonEmpty()) {
        const reversedResult = reversed.dequeue();

        if (!sameItem(reversedResult[0], reversedModel[0])) {
          failures.push(`reversed dequeue value ${size}`);
        }

        failures.push(...checkQueue(reversedResult[1], reversedModel.slice(1)));
      } else {
        failures.push(`nonempty reversed queue reports empty ${size}`);
      }
    }

    failures.push(...checkQueue(queue, model), ...checkQueue(reversed, reversedModel));
  }

  return failures;
};

const checkStoredUndefined = (): string[] => {
  const failures: string[] = [];
  const model: Item[] = [undefined, 2, undefined];
  const queue = Queue.of(undefined, 2, undefined);

  failures.push(
    ...checkQueue(queue, model),
    ...checkQueue(queue.reverse(), model),
    ...checkQueue(queue.enqueue(undefined), [undefined, 2, undefined, undefined])
  );

  const first = queue.dequeue();

  failures.push(
    ...checkQueue(Queue.from([first[0]]), [undefined]),
    ...checkQueue(first[1], [2, undefined])
  );

  const second = first[1].dequeue();

  failures.push(...checkQueue(Queue.from([second[0]]), [2]), ...checkQueue(second[1], [undefined]));

  const third = second[1].dequeue();

  failures.push(...checkQueue(Queue.from([third[0]]), [undefined]), ...checkQueue(third[1], []));

  return failures;
};

const checkEmptyAndSingle = (): string[] => {
  const failures: string[] = [];
  const empty = Queue.empty();
  const emptyReversed = empty.reverse();

  failures.push(...checkQueue(emptyReversed, []));

  const single = Queue.of(7);

  failures.push(
    ...checkQueue(single.reverse(), [7]),
    ...checkQueue(single.reverse().reverse(), [7])
  );

  const [value, rest] = single.reverse().tryDequeue();

  failures.push(...checkQueue(rest, []), ...checkQueue(Queue.from([value]), [7]));

  return failures;
};

const checkReusedOldVersion = (): string[] => {
  const failures: string[] = [];

  const model: Item[] = Array.from({ length: 2000 }, (_, index) =>
    index === 0 ? undefined : index
  );

  const old = Queue.from(model);
  const first = old.tryDequeue();

  if (first === undefined) {
    failures.push("missing first old version dequeue");
  } else {
    const expectedRemaining = model.slice(1);

    for (let attempt = 0; attempt < 200; attempt += 1) {
      const result = old.tryDequeue();

      if (result === undefined) {
        failures.push(`missing old version dequeue ${attempt}`);
      } else if (
        !sameItem(result[0], first[0]) ||
        !sameItems(result[1].toArray(), expectedRemaining)
      ) {
        failures.push(`old version dequeue mismatch ${attempt}`);
      }
    }
  }

  failures.push(...checkQueue(old, model));

  const reversed = old.reverse();
  const reversedModel = model.toReversed();
  const reversedFirst = reversed.tryDequeue();

  if (reversedFirst === undefined) {
    failures.push("missing first reversed dequeue");
  } else {
    const expectedRemaining = reversedModel.slice(1);

    for (let attempt = 0; attempt < 200; attempt += 1) {
      const result = reversed.tryDequeue();

      if (result === undefined) {
        failures.push(`missing reversed dequeue ${attempt}`);
      } else if (
        !sameItem(result[0], reversedFirst[0]) ||
        !sameItems(result[1].toArray(), expectedRemaining)
      ) {
        failures.push(`reversed dequeue mismatch ${attempt}`);
      }
    }
  }

  failures.push(...checkQueue(reversed, reversedModel));

  return failures;
};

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

const runVersionTree = (): string[] => {
  const random = createRandom(20_261_230);
  const failures: string[] = [];
  const seeded: Item[] = [7, undefined, -3, Number.NaN, 12, 0];

  const versions: { readonly queue: Queue<readonly Item[]>; readonly model: Item[] }[] = [
    { queue: Queue.empty(), model: [] },
    { queue: Queue.from(seeded), model: seeded },
  ];

  for (let step = 0; step < 2500; step += 1) {
    const base = versions[Math.floor(random() * versions.length)];

    if (base === undefined) {
      failures.push(`missing base at ${step}`);

      return failures;
    }

    const action = Math.floor(random() * 10);

    if (action < 4) {
      const value = randomValue(random);
      const queue = base.queue.enqueue(value);
      const model = [...base.model, value];

      failures.push(...checkQueue(queue, model));
      versions.push({ queue, model });
    } else if (action < 7) {
      const result = base.queue.tryDequeue();

      if (base.model.length === 0) {
        if (result !== undefined) {
          failures.push(`nonempty result at ${step}`);
        }
      } else if (result === undefined) {
        failures.push(`missing dequeue at ${step}`);
      } else {
        const [item, remaining] = result;

        if (!sameItem(item, base.model[0])) {
          failures.push(`dequeue value at ${step}`);
        }

        const model = base.model.slice(1);

        failures.push(...checkQueue(remaining, model));
        versions.push({ queue: remaining, model });
      }
    } else if (action < 9) {
      const queue = base.queue.reverse();
      const model = base.model.toReversed();

      failures.push(...checkQueue(queue, model));
      versions.push({ queue, model });
    } else if (base.queue.isNonEmpty()) {
      const [item, remaining] = base.queue.dequeue();

      if (!sameItem(item, base.model[0])) {
        failures.push(`direct dequeue value at ${step}`);
      }

      const model = base.model.slice(1);

      failures.push(...checkQueue(remaining, model));
      versions.push({ queue: remaining, model });
    } else if (base.queue.tryPeek() !== undefined) {
      failures.push(`empty peek at ${step}`);
    }
  }

  for (let index = 0; index < Math.min(versions.length, 100); index += 1) {
    const version = versions.at(-1 - index);

    if (version !== undefined) {
      failures.push(...checkQueue(version.queue, version.model));
    }
  }

  return failures;
};

interface DrainSummary {
  readonly removed: number;
  readonly left: number;
  readonly right: number;
}

const drainAlternatingEnds = (): DrainSummary => {
  const count = 200_000;
  const values = Array.from({ length: count }, (_, index) => index);
  let queue: Queue<readonly number[]> = Queue.from(values);
  let left = 0;
  let right = count - 1;
  let removed = 0;

  while (queue.size > 0) {
    queue = queue.reverse();

    const result = queue.tryDequeue();

    if (result === undefined) {
      throw new Error(`missing item at ${removed}`);
    }

    const [value, remaining] = result;

    if (removed % 2 === 0) {
      if (value !== right) {
        throw new Error(`bad alternating drain at ${removed}`);
      }

      right -= 1;
    } else {
      if (value !== left) {
        throw new Error(`bad alternating drain at ${removed}`);
      }

      left += 1;
    }

    queue = remaining;
    removed += 1;
  }

  return { removed, left, right };
};

const checkEnqueueReverseRounds = (): string[] => {
  const failures: string[] = [];
  let queue: Queue<readonly number[]> = Queue.empty();

  for (let value = 0; value < 100_000; value += 1) {
    queue = queue.enqueue(value).reverse();
  }

  if (queue.size !== 100_000) {
    failures.push(`enqueue reverse size ${queue.size}`);
  }

  if (
    !sameItems(
      [queue.at(0), queue.at(1), queue.at(-2), queue.at(-1)],
      [99_999, 99_997, 99_996, 99_998]
    )
  ) {
    failures.push("enqueue reverse endpoints");
  }

  return failures;
};

describe("queue both ends", () => {
  it("handles every operation on sizes zero through five", () => {
    expect(checkSmallSizes()).toStrictEqual([]);
  });

  it("keeps stored undefined at both ends", () => {
    expect(checkStoredUndefined()).toStrictEqual([]);
  });

  it("reverses empty and one-item queues", () => {
    expect(checkEmptyAndSingle()).toStrictEqual([]);
  });

  it("returns stable results when an old version needs settling", () => {
    expect(checkReusedOldVersion()).toStrictEqual([]);
  });

  it("matches arrays across a branching tree of versions", () => {
    expect(runVersionTree()).toStrictEqual([]);
  });

  it("drains two hundred thousand items from alternating ends", () => {
    expect(drainAlternatingEnds()).toStrictEqual({
      removed: 200_000,
      left: 100_000,
      right: 99_999,
    });
  });

  it("alternates reversals with enqueues one hundred thousand times", () => {
    expect(checkEnqueueReverseRounds()).toStrictEqual([]);
  });
});
