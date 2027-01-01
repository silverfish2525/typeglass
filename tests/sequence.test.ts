// oxlint-disable vitest/no-conditional-in-test -- Edge-case loops and the randomized model need branch checks.
// oxlint-disable eslint/complexity -- Edge-case loops and the randomized model cover every method.
// oxlint-disable eslint/no-underscore-dangle -- The type-only wider alias is intentionally unused.

import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { MutableSequence } from "../src/mutable/sequence";

const throwsRange = (action: () => object | number): boolean => {
  try {
    action();
  } catch (error) {
    return error instanceof RangeError;
  }

  return false;
};

const throwsType = (action: () => object): boolean => {
  try {
    action();
  } catch (error) {
    return error instanceof TypeError;
  }

  return false;
};

const itemsOf = (size: number): number[] => Array.from({ length: size }, (_, i) => i + 1);

const reverseSlice = (items: number[], start: number, end: number): number[] => {
  const copy = [...items];
  const part = copy.slice(start, end).reverse();
  copy.splice(start, end - start, ...part);

  return copy;
};

describe("mutable sequence", () => {
  it("handles every method on zero through three items", () => {
    const failures: string[] = [];

    const record = (condition: boolean, message: string): void => {
      if (!condition) {
        failures.push(message);
      }
    };

    for (const size of [0, 1, 2, 3]) {
      const base = itemsOf(size);

      for (const index of Array.from({ length: size * 2 + 5 }, (_, i) => i - size - 2)) {
        const sequence = MutableSequence.from(base);
        record(
          Object.is(sequence.at(index), base.at(index)),
          `at(${index}) at size ${String(size)}`
        );
      }

      record(
        MutableSequence.from(base).at(0.5) === undefined &&
          MutableSequence.from(base).at(Number.NaN) === undefined,
        `at rejects fractions and NaN at size ${String(size)}`
      );
      record(
        MutableSequence.from(base).size === size &&
          MutableSequence.from(base).toArray().join(",") === base.join(",") &&
          [...MutableSequence.from(base)].join(",") === base.join(","),
        `reads at size ${String(size)}`
      );

      for (let index = 0; index < size; index += 1) {
        const sequence = MutableSequence.from(base);
        record(sequence.set(index, 9) === sequence, `set chains at ${String(index)}`);
        record(
          sequence.toArray().join(",") ===
            base.map((value, at) => (at === index ? 9 : value)).join(","),
          `set(${String(index)}) at size ${String(size)}`
        );
      }

      record(
        [-1, size, 0.5, Number.NaN].every((index) =>
          throwsRange(() => MutableSequence.from(base).set(index, 9))
        ),
        `set rejects wrong positions at size ${String(size)}`
      );

      const pushed = MutableSequence.from(base);
      record(pushed.push(9) === pushed, `push chains at size ${String(size)}`);
      record(pushed.toArray().join(",") === [...base, 9].join(","), `push at size ${String(size)}`);

      for (let index = 0; index <= size; index += 1) {
        const sequence = MutableSequence.from(base);
        const expected = [...base];
        expected.splice(index, 0, 7, 8);
        record(sequence.insert(index, 7, 8) === sequence, `insert chains at ${String(index)}`);
        record(
          sequence.toArray().join(",") === expected.join(","),
          `insert(${String(index)}) at size ${String(size)}`
        );

        const empty = MutableSequence.from(base);
        empty.insert(index);
        record(
          empty.toArray().join(",") === base.join(","),
          `empty insert at ${String(index)} at size ${String(size)}`
        );
      }

      record(
        [-1, size + 1, 0.5, Number.NaN].every((index) =>
          throwsRange(() => MutableSequence.from(base).insert(index, 7))
        ),
        `insert rejects wrong positions at size ${String(size)}`
      );

      for (let index = 0; index < size; index += 1) {
        const sequence = MutableSequence.from(base);
        const expected = [...base];
        const [removed] = expected.splice(index, 1);
        record(
          Object.is(sequence.delete(index), removed) &&
            sequence.toArray().join(",") === expected.join(","),
          `delete(${String(index)}) at size ${String(size)}`
        );
      }

      record(
        [-1, size, 0.5, Number.NaN].every(
          (index) => MutableSequence.from(base).delete(index) === undefined
        ),
        `delete outside at size ${String(size)}`
      );

      for (let start = 0; start <= size; start += 1) {
        for (let end = start; end <= size; end += 1) {
          const sequence = MutableSequence.from(base);
          const expected = [...base];
          expected.splice(start, end - start);
          record(
            sequence.deleteRange(start, end) === end - start &&
              sequence.toArray().join(",") === expected.join(","),
            `deleteRange(${String(start)}, ${String(end)}) at size ${String(size)}`
          );

          for (let to = 0; to <= size - (end - start); to += 1) {
            const sequenceTo = MutableSequence.from(base);
            const expectedTo = [...base];
            const range = expectedTo.splice(start, end - start);
            expectedTo.splice(to, 0, ...range);
            record(
              sequenceTo.move(start, end, to) === sequenceTo &&
                sequenceTo.toArray().join(",") === expectedTo.join(","),
              `move(${String(start)}, ${String(end)}, ${String(to)}) at size ${String(size)}`
            );
          }

          const reversed = MutableSequence.from(base);
          record(
            reversed.reverse(start, end).toArray().join(",") ===
              reverseSlice(base, start, end).join(","),
            `reverse(${String(start)}, ${String(end)}) at size ${String(size)}`
          );
          reversed.reverse(start, end);
          record(
            reversed.toArray().join(",") === base.join(","),
            `reverse twice(${String(start)}, ${String(end)}) at size ${String(size)}`
          );
        }
      }

      record(
        throwsRange(() => MutableSequence.from(base).deleteRange(1, 0)) &&
          throwsRange(() => MutableSequence.from(base).deleteRange(-1, 0)) &&
          throwsRange(() => MutableSequence.from(base).deleteRange(0, size + 1)) &&
          throwsRange(() => MutableSequence.from(base).deleteRange(0.5, 1)) &&
          throwsRange(() => MutableSequence.from(base).deleteRange(0, Number.NaN)),
        `deleteRange rejects wrong ranges at size ${String(size)}`
      );
      record(
        throwsRange(() => MutableSequence.from(base).move(1, 0, 0)) &&
          throwsRange(() => MutableSequence.from(base).move(0, 0, size + 1)) &&
          throwsRange(() => MutableSequence.from(base).move(-1, 0, 0)) &&
          throwsRange(() => MutableSequence.from(base).move(0, 0.5, 0)),
        `move rejects wrong positions at size ${String(size)}`
      );
      record(
        throwsRange(() => MutableSequence.from(base).reverse(1, 0)) &&
          throwsRange(() => MutableSequence.from(base).reverse(-1)) &&
          throwsRange(() => MutableSequence.from(base).reverse(0, size + 1)) &&
          throwsRange(() => MutableSequence.from(base).reverse(0.5, 1)),
        `reverse rejects wrong ranges at size ${String(size)}`
      );

      for (let index = 0; index <= size; index += 1) {
        const sequence = MutableSequence.from(base);
        const rest = sequence.splitOff(index);
        record(
          sequence.toArray().join(",") === base.slice(0, index).join(",") &&
            rest.toArray().join(",") === base.slice(index).join(","),
          `splitOff(${String(index)}) at size ${String(size)}`
        );
        record(sequence.append(rest) === sequence, `append chains at size ${String(size)}`);
        record(
          sequence.toArray().join(",") === base.join(",") &&
            rest.size === 0 &&
            rest.toArray().length === 0,
          `splitOff and append at ${String(index)} at size ${String(size)}`
        );
      }

      record(
        [-1, size + 1, 0.5, Number.NaN].every((index) =>
          throwsRange(() => MutableSequence.from(base).splitOff(index))
        ),
        `splitOff rejects wrong positions at size ${String(size)}`
      );

      const self = MutableSequence.from(base);
      record(
        throwsType(() => self.append(self)) && self.toArray().join(",") === base.join(","),
        `append self at size ${String(size)}`
      );

      for (let otherSize = 0; otherSize <= 3; otherSize += 1) {
        const otherValues = itemsOf(otherSize).map((value) => value + 10);
        const sequence = MutableSequence.from(base);
        const other = MutableSequence.from(otherValues);
        record(sequence.append(other) === sequence, `append chains at size ${String(size)}`);
        record(
          sequence.toArray().join(",") === [...base, ...otherValues].join(",") && other.size === 0,
          `append ${String(otherSize)} items at size ${String(size)}`
        );
      }

      const cleared = MutableSequence.from(base);
      record(
        cleared.clear() === undefined && cleared.size === 0 && cleared.toArray().length === 0,
        `clear at size ${String(size)}`
      );
    }

    expect(failures).toStrictEqual([]);
  });

  it("stores undefined as an item", () => {
    const sequence = MutableSequence.from<number | undefined>([undefined, 1, undefined]);
    const result = sequence.delete(0);

    expect([result, sequence.size, sequence.toArray()]).toStrictEqual([
      undefined,
      2,
      [1, undefined],
    ]);

    sequence.insert(0, undefined, undefined);

    expect(sequence.toArray()).toStrictEqual([undefined, undefined, 1, undefined]);

    sequence.set(2, undefined);

    expect(sequence.size).toBe(4);
    expect([...sequence].every((item) => item === undefined)).toBe(true);
    expect([...sequence]).toHaveLength(4);
  });

  it("composes lazy reversal with split, insert and at", () => {
    const sequence = MutableSequence.from([1, 2, 3, 4, 5]);
    sequence.reverse();

    expect(sequence.at(1)).toBe(4);

    sequence.reverse(1, 4);
    sequence.insert(2, 9);

    expect(sequence.toArray()).toStrictEqual([5, 2, 9, 3, 4, 1]);

    const rest = sequence.splitOff(3);

    expect([sequence.toArray(), rest.toArray()]).toStrictEqual([
      [5, 2, 9],
      [3, 4, 1],
    ]);

    sequence.reverse(0, 2);
    rest.reverse().set(1, 8);

    expect([sequence.toArray(), rest.toArray()]).toStrictEqual([
      [2, 5, 9],
      [1, 8, 3],
    ]);

    const twice = MutableSequence.from([1, 2, 3, 4]);
    twice.reverse(1, 3).reverse(1, 3);

    expect(twice.toArray()).toStrictEqual([1, 2, 3, 4]);
  });

  it("throws at the next step when the sequence changes while iterating", () => {
    const sequence = MutableSequence.from([1, 2, 3]);
    const iterator = sequence[Symbol.iterator]();

    expect(iterator.next()).toStrictEqual({ done: false, value: 1 });

    sequence.push(4);

    expect(() => iterator.next()).toThrow(Error);

    const early = sequence[Symbol.iterator]();
    sequence.reverse();

    expect(() => early.next()).toThrow(Error);

    const cleared = sequence[Symbol.iterator]();

    expect(cleared.next()).toStrictEqual({ done: false, value: 4 });

    sequence.clear();

    expect(() => cleared.next()).toThrow(Error);
  });

  it("inserts 100,000 items at the front", () => {
    const sequence = new MutableSequence<number>();

    for (let value = 0; value < 100_000; value += 1) {
      sequence.insert(0, value);
    }

    const array = sequence.toArray();

    expect([
      sequence.size,
      sequence.at(0),
      sequence.at(-1),
      sequence.at(50_000),
      array.length,
      array[0],
      array[99_999],
    ]).toStrictEqual([100_000, 99_999, 0, 49_999, 100_000, 99_999, 0]);
  });

  it("keeps balance after appending 20,000 one-item sequences in both directions", () => {
    const count = 20_000;
    const failures: string[] = [];
    const forward = new MutableSequence<number>();

    for (let value = 0; value < count; value += 1) {
      forward.append(MutableSequence.of(value));
    }

    let reverse = new MutableSequence<number>();

    for (let value = 0; value < count; value += 1) {
      const next = MutableSequence.of(value);
      next.append(reverse);
      reverse = next;
    }

    const expectedForward = Array.from({ length: count }, (_, i) => i);
    const expectedReverse = expectedForward.toReversed();

    if (forward.size !== count || forward.toArray().join(",") !== expectedForward.join(",")) {
      failures.push("forward append order");
    }

    if (reverse.size !== count || reverse.toArray().join(",") !== expectedReverse.join(",")) {
      failures.push("reverse append order");
    }

    let state = 123_456_789;
    let atFailures = 0;

    for (let step = 0; step < count; step += 1) {
      state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
      const index = Math.floor((state / 2_147_483_648) * count);

      if (forward.at(index) !== index || reverse.at(index) !== expectedReverse[index]) {
        atFailures += 1;
      }
    }

    if (atFailures > 0) {
      failures.push(`random at mismatches: ${String(atFailures)}`);
    }

    const forwardExpected = [...expectedForward];
    forward.insert(10_000, -1, -2);
    forwardExpected.splice(10_000, 0, -1, -2);
    const moved = forwardExpected.splice(1000, 1000);
    forward.move(1000, 2000, 15_000);
    forwardExpected.splice(15_000, 0, ...moved);
    forward.reverse(5000, 15_000);
    forwardExpected.splice(5000, 10_000, ...forwardExpected.slice(5000, 15_000).reverse());
    const forwardTailExpected = forwardExpected.splice(12_345);
    const forwardTail = forward.splitOff(12_345);

    if (
      forward.toArray().join(",") !== forwardExpected.join(",") ||
      forwardTail.toArray().join(",") !== forwardTailExpected.join(",")
    ) {
      failures.push("forward operations after appends");
    }

    const reverseExpected = [...expectedReverse];
    reverse.insert(500, 7);
    reverseExpected.splice(500, 0, 7);
    const reverseMoved = reverseExpected.splice(100, 400);
    reverse.move(100, 500, 10_000);
    reverseExpected.splice(10_000, 0, ...reverseMoved);
    reverse.reverse(2000, 12_000);
    const reversedPart = reverseExpected.slice(2000, 12_000).reverse();
    reverseExpected.splice(2000, 10_000, ...reversedPart);
    const reverseTailExpected = reverseExpected.splice(8000);
    const reverseTail = reverse.splitOff(8000);

    if (
      reverse.toArray().join(",") !== reverseExpected.join(",") ||
      reverseTail.toArray().join(",") !== reverseTailExpected.join(",")
    ) {
      failures.push("reverse operations after appends");
    }

    expect(failures).toStrictEqual([]);
  });

  it("keeps balance through repeated splitOff and append", () => {
    const count = 20_000;
    const values = Array.from({ length: count }, (_, i) => i);
    const failures: string[] = [];
    let source = MutableSequence.from(values);
    const rebuilt = new MutableSequence<number>();

    while (source.size > 0) {
      const rest = source.splitOff(Math.min(13, source.size));
      rebuilt.append(source);
      source = rest;
    }

    if (rebuilt.size !== count || rebuilt.toArray().join(",") !== values.join(",")) {
      failures.push("repeated splitOff and append");
    }

    let rotated = MutableSequence.from(values);

    for (let step = 0; step < count; step += 1) {
      const rest = rotated.splitOff(1);
      rest.append(rotated);
      rotated = rest;
    }

    if (rotated.size !== count || rotated.toArray().join(",") !== values.join(",")) {
      failures.push("repeated front splitOff and append");
    }

    expect(failures).toStrictEqual([]);
  });

  it("matches a plain array across random operations of every method", () => {
    const failures: string[] = [];

    const fail = (message: string): void => {
      if (failures.length < 20) {
        failures.push(message);
      }
    };

    let state = 123_456_789;

    const random = (): number => {
      state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;

      return state / 2_147_483_648;
    };

    const randomInt = (limit: number): number => Math.floor(random() * Math.max(limit, 1));
    const sequence = new MutableSequence<number>();
    const array: number[] = [];

    for (let step = 0; step < 2000; step += 1) {
      const { length } = array;
      const operation = randomInt(11);

      if (operation === 0) {
        const value = randomInt(1000);
        sequence.push(value);
        array.push(value);
      } else if (operation === 1) {
        const index = randomInt(length + 1);
        const values = Array.from({ length: randomInt(4) }, () => randomInt(1000));
        sequence.insert(index, ...values);
        array.splice(index, 0, ...values);
      } else if (operation === 2 && length > 0) {
        const index = randomInt(length);
        const value = randomInt(1000);
        sequence.set(index, value);
        array[index] = value;
      } else if (operation === 3) {
        const index = randomInt(length + 2) - 1;
        const actual = sequence.delete(index);

        if (index >= 0 && index < length) {
          const [expected] = array.splice(index, 1);

          if (!Object.is(actual, expected)) {
            fail(`delete(${String(index)}) returned ${String(actual)} not ${String(expected)}`);
          }
        } else if (actual !== undefined) {
          fail(`delete(${String(index)}) outside returned ${String(actual)}`);
        }
      } else if (operation === 4) {
        const start = randomInt(length + 1);
        const end = randomInt(length - start + 1) + start;
        const count = sequence.deleteRange(start, end);
        array.splice(start, end - start);

        if (count !== end - start) {
          fail(`deleteRange removed ${String(count)} not ${String(end - start)}`);
        }
      } else if (operation === 5) {
        const start = randomInt(length + 1);
        const end = randomInt(length - start + 1) + start;
        const count = end - start;
        const to = randomInt(length - count + 1);
        sequence.move(start, end, to);
        const part = array.splice(start, count);
        array.splice(to, 0, ...part);
      } else if (operation === 6) {
        const mode = randomInt(3);

        if (mode === 0) {
          sequence.reverse();
          array.reverse();
        } else if (mode === 1) {
          const start = randomInt(length + 1);
          sequence.reverse(start);
          const part = array.slice(start).reverse();
          array.splice(start, length - start, ...part);
        } else {
          const start = randomInt(length + 1);
          const end = randomInt(length - start + 1) + start;
          sequence.reverse(start, end);
          const part = array.slice(start, end).reverse();
          array.splice(start, end - start, ...part);
        }
      } else if (operation === 7) {
        const index = randomInt(length + 1);
        const rest = sequence.splitOff(index);
        const expected = array.splice(index);

        if (rest.toArray().join(",") !== expected.join(",")) {
          fail(`splitOff(${String(index)}) returned [${rest.toArray().join(",")}]`);
        }

        if (random() < 0.5) {
          sequence.append(rest);
          array.push(...expected);

          if (rest.size > 0) {
            fail(`append left ${String(rest.size)} items in source`);
          }
        }
      } else if (operation === 8) {
        const values = Array.from({ length: randomInt(6) }, () => randomInt(1000));
        const other = MutableSequence.from(values);
        sequence.append(other);
        array.push(...values);

        if (other.size > 0) {
          fail(`append other left ${String(other.size)} items`);
        }
      } else if (operation === 9 && random() < 0.1) {
        sequence.clear();
        array.length = 0;
      } else {
        const index = randomInt(length * 2 + 1) - length;

        if (!Object.is(sequence.at(index), array.at(index))) {
          fail(`at(${String(index)}) returned ${String(sequence.at(index))}`);
        }
      }

      const actual = sequence.toArray();
      const iterated = [...sequence];

      if (
        actual.join(",") !== array.join(",") ||
        iterated.join(",") !== array.join(",") ||
        sequence.size !== array.length
      ) {
        fail(
          `step ${String(step)} expected [${array.join(",")}] got [${actual.join(",")}] and [${iterated.join(",")}]`
        );
      }
    }

    expect(failures).toStrictEqual([]);
  });
});

export const sequenceTypeChecks = (): void => {
  const sequence = new MutableSequence<number>();

  expectTypeOf(sequence).toEqualTypeOf<MutableSequence<number>>();
  expectTypeOf(sequence.set(0, 1)).toEqualTypeOf<MutableSequence<number>>();
  expectTypeOf(sequence.push(1)).toEqualTypeOf<MutableSequence<number>>();
  expectTypeOf(sequence.insert(0, 1, 2)).toEqualTypeOf<MutableSequence<number>>();
  expectTypeOf(sequence.delete(0)).toEqualTypeOf<number | undefined>();
  expectTypeOf(sequence.deleteRange(0, 1)).toEqualTypeOf<number>();
  expectTypeOf(sequence.move(0, 1, 0)).toEqualTypeOf<MutableSequence<number>>();
  expectTypeOf(sequence.reverse()).toEqualTypeOf<MutableSequence<number>>();
  expectTypeOf(sequence.splitOff(0)).toEqualTypeOf<MutableSequence<number>>();
  expectTypeOf(sequence.append(sequence)).toEqualTypeOf<MutableSequence<number>>();
  expectTypeOf(sequence.clear()).toBeVoid();
  expectTypeOf(sequence.toArray()).toEqualTypeOf<number[]>();
  expectTypeOf(sequence.at(0)).toEqualTypeOf<number | undefined>();

  const open = MutableSequence.from(["a", "b"]);

  expectTypeOf(open).toEqualTypeOf<MutableSequence<string>>();
  expectTypeOf(MutableSequence.of("a", "b")).toEqualTypeOf<MutableSequence<"a" | "b">>();
  expectTypeOf(new MutableSequence()).toEqualTypeOf<MutableSequence>();

  const untyped = new MutableSequence();

  // @ts-expect-error -- Write the item type: new MutableSequence<number>()
  untyped.push(1);

  const closed = MutableSequence.of("a", "b");

  // @ts-expect-error -- closed literal union rejects new items
  closed.push("c");

  // @ts-expect-error -- invariant item type rejects wider aliases
  const wider: MutableSequence<string> = closed;

  expectTypeOf(wider).toEqualTypeOf<MutableSequence<string>>();
};
