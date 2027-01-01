// oxlint-disable typescript/no-unsafe-enum-assignment -- Tests exercise enum and plain spellings.
import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { DisjointSet } from "../src/mutable/disjoint-set";

const accept = <T>(value: T): T => value;

declare enum EnumDisjointA {
  Admin = "admin",
  User = "user",
}

declare enum EnumDisjointB {
  Admin = "admin",
  Boss = "boss",
}

// oxlint-disable-next-line vitest/require-hook -- Tests install the runtime values of ambient enums.
Object.assign(globalThis, {
  EnumDisjointA: { Admin: "admin", User: "user" },
  EnumDisjointB: { Admin: "admin", Boss: "boss" },
});

const chooseWord = (): "a" | "b" => (Math.random() < 0.5 ? "a" : "b");

const chooseNumber = (): 1 | 2 => (Math.random() < 0.5 ? 1 : 2);

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any, so its effect on inference needs a test.
const loose = (value: number | string): any => value;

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

type Item = undefined | number | string;

const sameValueZero = (left: Item, right: Item): boolean =>
  left === right || (Number.isNaN(left) && Number.isNaN(right));

const indexOf = (values: readonly Item[], value: Item): number => {
  for (let index = 0; index < values.length; index += 1) {
    if (sameValueZero(values[index], value)) {
      return index;
    }
  }

  return -1;
};

interface Model {
  readonly values: Item[];
  readonly labels: number[];
  nextLabel: number;
}

interface Context {
  readonly set: DisjointSet<Item>;
  readonly model: Model;
  readonly failures: string[];
}

const sameGroups = (
  left: readonly (readonly Item[])[],
  right: readonly (readonly Item[])[]
): boolean =>
  left.length === right.length &&
  left.every((group, groupIndex) => {
    const other = right[groupIndex];

    return (
      other !== undefined &&
      group.length === other.length &&
      group.every((value, index) => sameValueZero(value, other[index]))
    );
  });

const modelGroups = (model: Model): Item[][] => {
  const groups = new Map<number, Item[]>();

  for (let index = 0; index < model.values.length; index += 1) {
    const label = model.labels[index] ?? 0;
    const value = model.values[index];
    const group = groups.get(label);

    if (group === undefined) {
      groups.set(label, [value]);
    } else {
      group.push(value);
    }
  }

  return [...groups.values()];
};

const relabel = (model: Model, from: number, to: number): void => {
  for (let index = 0; index < model.labels.length; index += 1) {
    if (model.labels[index] === from) {
      model.labels[index] = to;
    }
  }
};

const checkAdd = (context: Context, value: Item, step: number): void => {
  const { failures, model, set } = context;
  const present = indexOf(model.values, value) >= 0;
  const added = set.add(value);

  if (!present) {
    model.values.push(value);
    model.labels.push(model.nextLabel);
    model.nextLabel += 1;
  }

  if (added !== !present) {
    failures.push(`add ${String(value)} at ${step}`);
  }
};

const checkUnion = (context: Context, left: Item, right: Item, step: number): void => {
  const { failures, model, set } = context;
  const leftIndex = indexOf(model.values, left);
  const rightIndex = indexOf(model.values, right);

  if (leftIndex < 0 || rightIndex < 0) {
    let threw = false;

    try {
      set.union(left, right);
    } catch (error) {
      threw = error instanceof RangeError;
    }

    if (!threw) {
      failures.push(`missing union error at ${step}`);
    }

    return;
  }

  const from = model.labels[rightIndex] ?? 0;
  const to = model.labels[leftIndex] ?? 0;

  if (from !== to) {
    relabel(model, from, to);
  }

  if (set.union(left, right) !== (from !== to)) {
    failures.push(`union at ${step}`);
  }
};

const checkConnected = (context: Context, left: Item, right: Item, step: number): void => {
  const { failures, model, set } = context;
  const leftIndex = indexOf(model.values, left);
  const rightIndex = indexOf(model.values, right);

  const expected =
    leftIndex >= 0 && rightIndex >= 0 && model.labels[leftIndex] === model.labels[rightIndex];

  if (set.connected(left, right) !== expected) {
    failures.push(`connected at ${step}`);
  }
};

const checkQuery = (context: Context, value: Item, step: number): void => {
  const { failures, model, set } = context;
  const index = indexOf(model.values, value);

  if (index < 0) {
    const found = set.find(value);

    if (set.groupSize(value) !== 0 || found !== undefined) {
      failures.push(`missing element at ${step}`);
    }

    return;
  }

  const label = model.labels[index];
  const size = model.labels.filter((item) => item === label).length;
  const found = set.find(value);
  const foundIndex = indexOf(model.values, found);

  if (foundIndex < 0 || model.labels[foundIndex] !== label) {
    failures.push(`find at ${step}`);
  }

  if (set.groupSize(value) !== size) {
    failures.push(`group size at ${step}`);
  }
};

const checkState = (context: Context, step: number): void => {
  const { failures, model, set } = context;

  if (set.size !== model.values.length) {
    failures.push(`size at ${step}`);
  }

  if (set.count !== new Set(model.labels).size) {
    failures.push(`count at ${step}`);
  }

  if (!sameGroups(set.groups(), modelGroups(model))) {
    failures.push(`groups at ${step}`);
  }
};

const runModel = (): string[] => {
  const pool: readonly Item[] = [undefined, Number.NaN, -0, 0, 1, 2, -1, "a", "b", "c"];
  const random = createRandom(20_260_930);

  const context: Context = {
    set: DisjointSet.from<Item>([]),
    model: { values: [], labels: [], nextLabel: 0 },
    failures: [],
  };

  for (let step = 0; step < 1200; step += 1) {
    const action = Math.floor(random() * 6);
    const left: Item = pool[Math.floor(random() * pool.length)];
    const right: Item = pool[Math.floor(random() * pool.length)];

    if (action === 0) {
      checkAdd(context, left, step);
    } else if (action <= 2) {
      checkUnion(context, left, right, step);
    } else if (action === 3) {
      checkConnected(context, left, right, step);
    } else if (action === 4) {
      checkQuery(context, left, step);
    } else {
      checkState(context, step);
    }
  }

  return context.failures;
};

const brand = (value: string): string & { readonly brand?: "id" } => value;

describe("disjoint set", () => {
  it("infers closed literals and certain elements", () => {
    const pair = DisjointSet.of("a", "b");

    expectTypeOf(pair).toEqualTypeOf<DisjointSet<"a" | "b", "a" | "b">>();
    expectTypeOf(pair.find("a")).toEqualTypeOf<"a" | "b">();
    expectTypeOf(pair.groups()).toEqualTypeOf<readonly (readonly ("a" | "b")[])[]>();
    expectTypeOf([...pair]).toEqualTypeOf<("a" | "b")[]>();

    const uncertain = DisjointSet.of(chooseWord());

    expectTypeOf(uncertain).toEqualTypeOf<DisjointSet<"a" | "b">>();
    expectTypeOf(uncertain.find("a")).toEqualTypeOf<"a" | "b" | undefined>();

    const mixed = DisjointSet.of("a", chooseWord());

    expectTypeOf(mixed).toEqualTypeOf<DisjointSet<"a" | "b", "a">>();
    expectTypeOf(mixed.find("a")).toEqualTypeOf<"a" | "b">();
    expectTypeOf(mixed.find("b")).toEqualTypeOf<"a" | "b" | undefined>();

    const numbers = DisjointSet.of(1, 2);

    expectTypeOf(numbers).toEqualTypeOf<DisjointSet<1 | 2, 1 | 2>>();
    expectTypeOf(numbers.find(1)).toEqualTypeOf<1 | 2>();

    const uncertainNumber = DisjointSet.of(chooseNumber());

    expectTypeOf(uncertainNumber).toEqualTypeOf<DisjointSet<1 | 2>>();
    expectTypeOf(uncertainNumber.find(1)).toEqualTypeOf<1 | 2 | undefined>();

    const special = DisjointSet.of(null, undefined, true);

    expectTypeOf(special).toEqualTypeOf<
      DisjointSet<null | undefined | true, null | undefined | true>
    >();
    expectTypeOf(special.find(null)).toEqualTypeOf<null | undefined | true>();

    const open = DisjointSet.from(["a", "b"] as const);

    expectTypeOf(open).toEqualTypeOf<DisjointSet<"a" | "b">>();
    expectTypeOf(open.find("a")).toEqualTypeOf<"a" | "b" | undefined>();

    const strings = DisjointSet.from(["a", "b"]);

    expectTypeOf(strings).toEqualTypeOf<DisjointSet<string>>();
    expectTypeOf(strings.find("a")).toEqualTypeOf<string | undefined>();

    const weaker = accept<DisjointSet<"a" | "b", "a">>(pair);

    expectTypeOf(weaker.find("a")).toEqualTypeOf<"a" | "b">();
    expectTypeOf(weaker.find("b")).toEqualTypeOf<"a" | "b" | undefined>();

    expectTypeOf(pair.find(loose("a"))).toEqualTypeOf<"a" | "b" | undefined>();
    expectTypeOf(mixed.find(loose("a"))).toEqualTypeOf<"a" | "b" | undefined>();
  });

  it("rejects unknown elements and stronger claims", () => {
    const pair = DisjointSet.of("a", "b");

    const rejected = (): void => {
      // @ts-expect-error -- the closed literal union rejects other words
      pair.add("c");
      // @ts-expect-error -- the closed literal union rejects other words
      pair.find("c");
      // @ts-expect-error -- unknown elements cannot be united
      pair.union("a", "c");
      // @ts-expect-error -- unknown elements cannot be queried for connectivity
      pair.connected("a", "c");
      // @ts-expect-error -- unknown elements have no group size
      pair.groupSize("c");
      // @ts-expect-error -- a mutable set cannot widen its element type
      accept<DisjointSet<string>>(pair);
      // @ts-expect-error -- evidence cannot claim an element that was only possible
      accept<DisjointSet<"a" | "b", "a" | "b">>(DisjointSet.of("a"));
      // @ts-expect-error -- open construction does not claim known elements
      accept<DisjointSet<string, string>>(DisjointSet.from(["a"]));
    };

    expect(rejected).toBeTypeOf("function");
  });

  it("adds, unions and reports groups", () => {
    const set = DisjointSet.from<string>([]);

    expect([set.size, set.count]).toStrictEqual([0, 0]);
    expect(set.add("c")).toBe(true);
    expect(set.add("a")).toBe(true);
    expect(set.add("a")).toBe(false);
    expect(set.has("a")).toBe(true);
    expect(set.has("z")).toBe(false);
    expect(set.find("a")).toBe("a");
    expect(set.find("z")).toBeUndefined();
    expect(set.add("b")).toBe(true);
    expect(set.add("d")).toBe(true);
    expect(set.union("a", "b")).toBe(true);
    expect(set.union("a", "b")).toBe(false);
    expect(set.union("d", "b")).toBe(true);
    expect([set.size, set.count]).toStrictEqual([4, 2]);
    expect(set.connected("a", "d")).toBe(true);
    expect(set.connected("a", "c")).toBe(false);
    expect(set.groupSize("a")).toBe(3);
    expect(set.groupSize("c")).toBe(1);
    expect(set.groupSize("z")).toBe(0);
    expect([...set]).toStrictEqual(["c", "a", "b", "d"]);

    const groups = set.groups();

    expect(groups).toStrictEqual([["c"], ["a", "b", "d"]]);
    expect(Object.isFrozen(groups)).toBe(true);
    expect(Object.isFrozen(groups[0])).toBe(true);
    expect(Object.isFrozen(groups[1])).toBe(true);

    expect(() => set.union("z", "a")).toThrow(RangeError);
    expect(() => set.union("a", "z")).toThrow(RangeError);
    expect(set.connected("z", "a")).toBe(false);
    expect(set.connected("a", "z")).toBe(false);
    expect(set.connected("z", "z")).toBe(false);
    expect(set.groupSize("a")).toBe(3);
  });

  it("compresses a longer parent path iteratively", () => {
    const set = DisjointSet.from(["a", "b", "c", "d"]);

    set.union("a", "b");
    set.union("c", "d");

    expect(set.union("c", "a")).toBe(true);
    expect(set.find("b")).toBe("c");
    expect(set.groupSize("b")).toBe(4);
    expect(set.groups()).toStrictEqual([["a", "b", "c", "d"]]);
  });

  it("matches a naive model over random operations", () => {
    expect(runModel()).toStrictEqual([]);
  });

  it("uses SameValueZero and identity, including undefined and NaN", () => {
    const first = { id: 1 };
    const second = { id: 1 };
    const set = DisjointSet.from<undefined | number | { id: number }>([]);

    expect(set.add(Number.NaN)).toBe(true);
    expect(set.add(Number.NaN)).toBe(false);
    expect(Object.is(set.find(Number.NaN), Number.NaN)).toBe(true);
    expect(set.add(undefined)).toBe(true);
    expect(set.add(undefined)).toBe(false);
    expect(set.has(undefined)).toBe(true);
    expect(set.find(undefined)).toBeUndefined();
    expect(set.add(0)).toBe(true);
    expect(set.add(-0)).toBe(false);
    expect(set.has(-0)).toBe(true);
    expect(set.add(first)).toBe(true);
    expect(set.has({ id: 1 })).toBe(false);
    expect(set.has(second)).toBe(false);
    expect(set.add(second)).toBe(true);
    expect(set.union(first, second)).toBe(true);
    expect(set.connected(first, second)).toBe(true);
    expect(set.find(second)).toBe(first);
    expect(set.groups()).toStrictEqual([[Number.NaN], [undefined], [0], [first, second]]);
  });

  it("handles a 200,000-element chain without recursion", () => {
    const count = 200_000;
    const set = DisjointSet.from(Array.from({ length: count }, (_, index) => index));

    let merged = 0;

    for (let index = 1; index < count; index += 1) {
      merged += Number(set.union(index - 1, index));
    }

    expect(merged).toBe(count - 1);
    expect(set.size).toBe(count);
    expect(set.count).toBe(1);
    expect(set.find(count - 1)).toBe(0);
    expect(set.groupSize(count - 1)).toBe(count);
    expect(set.connected(0, count - 1)).toBe(true);
  });

  it("never claims a value that only might be present", () => {
    // @ts-expect-error -- only a factory can say which values are present
    expect(() => new DisjointSet<"a", "a">()).toThrow(TypeError);

    const ids = DisjointSet.of(brand("a"));
    const missing = ids.find(brand("b"));

    expectTypeOf(missing).toEqualTypeOf<(string & { readonly brand?: "id" }) | undefined>();

    expect(missing).toBeUndefined();
  });
});

describe("disjoint set enum spellings", () => {
  it("keeps enum queries exact and refuses plain spellings", () => {
    const set = DisjointSet.of(EnumDisjointA.Admin, EnumDisjointA.User);
    const plain = DisjointSet.of("admin");

    expectTypeOf(set.find(EnumDisjointA.Admin)).toEqualTypeOf<EnumDisjointA>();
    expectTypeOf(plain.find(EnumDisjointA.Admin)).toEqualTypeOf<"admin">();

    expect([set.find(EnumDisjointA.Admin), plain.find(EnumDisjointA.Admin)]).toStrictEqual([
      "admin",
      "admin",
    ]);

    const rejected = (): void => {
      // @ts-expect-error -- a plain spelling is refused for an enum item type
      set.find("admin");
      // @ts-expect-error -- another enum spelling is refused too
      set.find(EnumDisjointB.Admin);
    };

    expect(rejected).toBeTypeOf("function");
  });
});
