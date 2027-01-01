// oxlint-disable vitest/no-conditional-in-test -- Randomized ropes compare against a plain string model.
// oxlint-disable unicorn/prefer-spread -- Rope exposes concat as a collection method.

import { describe, expect, it } from "vite-plus/test";

import { Rope } from "../src/persistent/rope";

const lineOf = (text: string, position: number): number => {
  let line = 0;

  for (let index = 0; index < position; index += 1) {
    if (text.codePointAt(index) === 10) {
      line += 1;
    }
  }

  return line;
};

const lineStartOf = (text: string, line: number): number => {
  if (line === 0) {
    return 0;
  }

  let seen = 0;

  for (let index = 0; index < text.length; index += 1) {
    if (text.codePointAt(index) === 10) {
      seen += 1;

      if (seen === line) {
        return index + 1;
      }
    }
  }

  return text.length;
};

describe("rope", () => {
  it("handles empty text and boundary positions", () => {
    const empty = Rope.empty();

    expect(empty).toHaveLength(0);
    expect(empty.lineCount).toBe(1);
    expect(empty.toString()).toBe("");
    expect([...empty.chunks()]).toStrictEqual([]);
    expect(empty.charAt(0)).toBeUndefined();
    expect(empty.lineAt(0)).toBe(0);
    expect(empty.lineStart(0)).toBe(0);
    expect(empty.insert(0, "a").toString()).toBe("a");
    expect(empty.insert(0, "")).toBe(empty);
    expect(empty.delete(0, 0).toString()).toBe("");
    expect(empty.replace(0, 0, "xy").toString()).toBe("xy");

    const rope = Rope.from("hello\nworld");

    expect(rope.insert(0, ">").toString()).toBe(">hello\nworld");
    expect(rope.insert(rope.length, "!").toString()).toBe("hello\nworld!");
    expect(rope.delete(0, 6).toString()).toBe("world");
    expect(rope.delete(5, 11).toString()).toBe("hello");
    expect(rope.replace(0, 5, "hi").toString()).toBe("hi\nworld");
    expect(rope.toString()).toBe("hello\nworld");
    expect(rope.concat(Rope.from("!")).toString()).toBe("hello\nworld!");
    expect(rope.concat("!").toString()).toBe("hello\nworld!");
  });

  it("validates edit positions and matches String.slice", () => {
    const rope = Rope.from("abcdef");

    for (const position of [-1, 7, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => rope.insert(position, "x")).toThrow(RangeError);
      expect(() => rope.delete(position, 1)).toThrow(RangeError);
      expect(() => rope.delete(1, position)).toThrow(RangeError);
      expect(() => rope.replace(position, 1, "x")).toThrow(RangeError);
      expect(() => rope.replace(1, position, "x")).toThrow(RangeError);
    }

    expect(() => rope.delete(4, 2)).toThrow(RangeError);
    expect(() => rope.replace(4, 2, "x")).toThrow(RangeError);

    const cases: readonly (readonly [number | undefined, number | undefined])[] = [
      [undefined, undefined],
      [0, 6],
      [1, 4],
      [-4, -1],
      [-20, 20],
      [5, 2],
      [2.9, 4.1],
      [Number.NaN, 3],
      [2, Number.NaN],
      [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY],
    ];

    for (const [start, end] of cases) {
      expect(rope.slice(start, end).toString()).toBe(rope.toString().slice(start, end));
    }

    expect(rope.toString()).toBe("abcdef");
  });

  it("rejects lengths outside the safe integer range and keeps old ropes usable", () => {
    let rope = Rope.from("x");

    for (let index = 0; index < 52; index += 1) {
      rope = rope.concat(rope);
    }

    expect(rope).toHaveLength(2 ** 52);
    // oxlint-disable-next-line unicorn/prefer-at -- Exercise charAt at the final UTF-16 unit.
    expect(rope.charAt(rope.length - 1)).toBe("x");
    expect(rope.concat("!").charAt(rope.length)).toBe("!");
    expect(rope.concat("!").slice(-1).toString()).toBe("!");
    expect(() => rope.concat(rope)).toThrow(RangeError);
    expect(rope).toHaveLength(2 ** 52);
    expect(rope.charAt(0)).toBe("x");
    // oxlint-disable-next-line unicorn/prefer-at -- Exercise charAt at the final UTF-16 unit.
    expect(rope.charAt(rope.length - 1)).toBe("x");

    let lower = Rope.from("x");
    let chunk = Rope.from("x");

    for (let exponent = 0; exponent < 51; exponent += 1) {
      chunk = chunk.concat(chunk);
      lower = lower.concat(chunk);
    }

    const nearMax = lower.concat(rope);

    expect(nearMax).toHaveLength(Number.MAX_SAFE_INTEGER);
    expect(nearMax.charAt(0)).toBe("x");
    // oxlint-disable-next-line unicorn/prefer-at -- Exercise charAt at the final UTF-16 unit.
    expect(nearMax.charAt(nearMax.length - 1)).toBe("x");
    expect(() => nearMax.concat("a")).toThrow(RangeError);
    expect(() => nearMax.insert(0, "ab")).toThrow(RangeError);
    expect(() => nearMax.replace(0, 0, "ab")).toThrow(RangeError);
    expect(() => nearMax.replace(nearMax.length, nearMax.length, "ab")).toThrow(RangeError);
    expect(nearMax).toHaveLength(Number.MAX_SAFE_INTEGER);
    expect(nearMax.charAt(0)).toBe("x");
    // oxlint-disable-next-line unicorn/prefer-at -- Exercise charAt at the final UTF-16 unit.
    expect(nearMax.charAt(nearMax.length - 1)).toBe("x");
    expect(nearMax.slice(0, 2).toString()).toBe("xx");
    expect(nearMax.slice(-2).toString()).toBe("xx");
  });

  it("counts lines across leaf boundaries", () => {
    const boundaryNewline = `${"a".repeat(1023)}\n${"b".repeat(1024)}`;
    const newlineBefore = Rope.from(boundaryNewline);

    expect(newlineBefore.lineCount).toBe(2);
    expect(newlineBefore.lineStart(1)).toBe(1024);
    expect(newlineBefore.lineAt(1023)).toBe(0);
    expect(newlineBefore.lineAt(1024)).toBe(1);

    const newlineAfter = Rope.from(`${"a".repeat(1024)}\n${"b".repeat(1024)}`);

    expect(newlineAfter.lineStart(1)).toBe(1025);
    expect(newlineAfter.lineAt(1024)).toBe(0);
    expect(newlineAfter.lineAt(1025)).toBe(1);

    const crlfBoundary = Rope.from(`${"a".repeat(1023)}\r\n${"b".repeat(1024)}`);

    expect(crlfBoundary.toString()).toBe(`${"a".repeat(1023)}\r\n${"b".repeat(1024)}`);
    expect(crlfBoundary.lineCount).toBe(2);
    expect(crlfBoundary.lineAt(1023)).toBe(0);
    expect(crlfBoundary.lineAt(1024)).toBe(0);
    expect(crlfBoundary.lineAt(1025)).toBe(1);
    expect(crlfBoundary.lineStart(1)).toBe(1025);
  });

  it("keeps UTF-16 code units when edits split surrogate pairs", () => {
    const rope = Rope.from("a😀b");

    expect(rope).toHaveLength(4);
    expect(rope.charAt(1)).toBe("😀".charAt(0));
    expect(rope.charAt(2)).toBe("😀".charAt(1));
    expect(rope.delete(2, 3).toString()).toBe("a😀b".slice(0, 2) + "a😀b".slice(3));
    expect(rope.insert(2, "x").toString()).toBe(`${"a😀b".slice(0, 2)}x${"a😀b".slice(2)}`);
    expect(rope.replace(1, 3, "").toString()).toBe("ab");
  });

  it("merges adjacent small leaves", () => {
    const rope = Rope.from("ab").concat("cd").concat(Rope.from("ef"));

    expect([...rope.chunks()]).toStrictEqual(["abcdef"]);
    expect([...Rope.from("a").insert(1, "b").chunks()]).toStrictEqual(["ab"]);
    expect([...Rope.from("").insert(0, "abc").chunks()]).toStrictEqual(["abc"]);
  });

  it("matches random edits against a plain string", () => {
    let state = 987_654_321;

    const random = (limit: number): number => {
      state = (state * 48_271) % 2_147_483_647;

      return state % limit;
    };

    const alphabet = ["a", "b", "\n", "\r", "é", "😀"];

    const piece = (): string => {
      const parts: string[] = [];
      const count = random(5);

      for (let index = 0; index < count; index += 1) {
        parts.push(alphabet[random(alphabet.length)] ?? "a");
      }

      return parts.join("");
    };

    const failures: string[] = [];
    let rope = Rope.from("");
    let text = "";

    for (let step = 0; step < 400; step += 1) {
      const operation = random(6);
      const { length } = text;

      if (operation === 0) {
        const position = random(length + 1);
        const inserted = piece();

        rope = rope.insert(position, inserted);
        text = text.slice(0, position) + inserted + text.slice(position);
      } else if (operation === 1) {
        const start = random(length + 1);
        const end = start + random(length - start + 1);

        rope = rope.delete(start, end);
        text = text.slice(0, start) + text.slice(end);
      } else if (operation === 2) {
        const start = random(length + 1);
        const end = start + random(length - start + 1);
        const inserted = piece();

        rope = rope.replace(start, end, inserted);
        text = text.slice(0, start) + inserted + text.slice(end);
      } else if (operation === 3) {
        const appended = piece();

        rope = random(2) === 0 ? rope.concat(appended) : rope.concat(Rope.from(appended));
        text += appended;
      } else if (operation === 4) {
        const options = [undefined, -20, -4, -1, 0, 1, 3, 20, 2.5, Number.NaN];
        const start = options[random(options.length)];
        const end = options[random(options.length)];

        rope = rope.slice(start, end);
        text = text.slice(start, end);
      } else {
        const position = random(length + 1);
        const [head, tail] = [text.slice(0, position), text.slice(position)];

        rope = Rope.from(head).concat(Rope.from(tail));
        text = head + tail;
      }

      const actual = rope.toString();

      if (actual !== text) {
        failures.push(
          `step ${step}: expected ${JSON.stringify(text)}, got ${JSON.stringify(actual)}`
        );
      }

      if (rope.length !== text.length) {
        failures.push(`step ${step}: length ${rope.length} != ${text.length}`);
      }

      const lines = text.split("\n").length;

      if (rope.lineCount !== lines) {
        failures.push(`step ${step}: lineCount ${rope.lineCount} != ${lines}`);
      }

      for (const position of [
        0,
        Math.floor(text.length / 2),
        text.length,
        random(text.length + 2) - 1,
      ]) {
        const expected = position >= 0 && position < text.length ? text[position] : undefined;

        if (rope.charAt(position) !== expected) {
          failures.push(
            `step ${step}: charAt(${position}) ${String(rope.charAt(position))} != ${String(expected)}`
          );
        }
      }

      const linePosition = random(text.length + 1);
      const expectedLine = lineOf(text, linePosition);

      if (rope.lineAt(linePosition) !== expectedLine) {
        failures.push(
          `step ${step}: lineAt(${linePosition}) ${rope.lineAt(linePosition)} != ${expectedLine}`
        );
      }

      const line = random(lines);
      const expectedStart = lineStartOf(text, line);

      if (rope.lineStart(line) !== expectedStart) {
        failures.push(
          `step ${step}: lineStart(${line}) ${rope.lineStart(line)} != ${expectedStart}`
        );
      }

      for (const chunk of rope.chunks()) {
        if (chunk.length > 1024) {
          failures.push(`step ${step}: chunk length ${chunk.length} exceeds 1024`);
        }
      }
    }

    expect(failures).toStrictEqual([]);
  });

  it("handles 100,000 inserts at the front", () => {
    let rope = Rope.from("");

    for (let index = 0; index < 100_000; index += 1) {
      rope = rope.insert(0, "a");
    }

    expect(rope).toHaveLength(100_000);
    expect(rope.toString()).toBe("a".repeat(100_000));
  });

  it("handles 100,000 inserts at the middle", () => {
    let rope = Rope.from("");

    for (let index = 0; index < 100_000; index += 1) {
      rope = rope.insert(Math.floor(rope.length / 2), "a");
    }

    expect(rope).toHaveLength(100_000);
    expect(rope.toString()).toBe("a".repeat(100_000));
  });

  it("handles 100,000 inserts at random places", () => {
    let rope = Rope.from("");
    let state = 123_456_789;

    for (let index = 0; index < 100_000; index += 1) {
      state = (state * 48_271) % 2_147_483_647;
      const position = state % (rope.length + 1);

      rope = rope.insert(position, "a");
    }

    expect(rope).toHaveLength(100_000);
    expect(rope.toString()).toBe("a".repeat(100_000));
  });
});
