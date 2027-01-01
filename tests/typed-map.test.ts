// oxlint-disable typescript/no-unsafe-enum-assignment -- Tests exercise enum and plain spellings.
// oxlint-disable typescript/no-empty-object-type, typescript/ban-types -- Keyless shape tests use the empty object type.
// oxlint-disable typescript/no-duplicate-enum-values, typescript/no-mixed-enums, typescript/prefer-enum-initializers, typescript/prefer-literal-enum-member, eslint/no-bitwise, oxc/no-const-enum -- Enum tests cover implicit, mixed, repeated, computed and const enums.

import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { TypedMap } from "../src/entries/typed-map";
import { read } from "../src/internal/array";
import { FieldTable } from "../src/internal/field-table";
import { Graph } from "../src/persistent/graph";
import type { FieldKeys, SourceFields } from "../src/types/fields";

declare enum EnumMapFieldA {
  Name = "name",
  Age = "age",
}

declare enum EnumMapFieldB {
  Name = "name",
  Boss = "boss",
}

// oxlint-disable-next-line vitest/require-hook -- Tests install the runtime values of ambient enums.
Object.assign(globalThis, {
  EnumMapFieldA: { Name: "name", Age: "age" },
  EnumMapFieldB: { Name: "name", Boss: "boss" },
});

type Value = number | string | undefined;

type OpenFields = Record<string, Value>;

// @ts-expect-error -- Runtime enum objects have hidden reverse indexes that the test exercises.
enum Status {
  Ready,
  Done,
}

// @ts-expect-error -- Runtime string enums do not expose a hidden reverse index.
enum StringStatus {
  Ready = "ready",
  Done = "done",
}

// @ts-expect-error -- Mixed enums still expose a hidden reverse index for their numeric members.
enum MixedStatus {
  Ready = 0,
  Done = "done",
}

// @ts-expect-error -- A single numeric member still produces a numeric enum object.
enum SingleStatus {
  Only,
}

// @ts-expect-error -- Negative and repeated values still produce a numeric enum object.
enum ValueStatus {
  Minus = -1,
  Zero = 0,
  Again = 0,
}

// @ts-expect-error -- Computed members still produce a numeric enum object.
enum ComputedStatus {
  Four = 1 << 2,
  Five = Four + 1,
}

// @ts-expect-error -- Numeric-looking member names still produce a numeric enum object.
enum OddNameStatus {
  "01" = 1,
  "1e3" = 2,
}

declare const enum ConstStatus {
  Ready,
  Done,
}

type StatusAlias = typeof Status;

const put = (record: OpenFields, key: string, value: Value): void => {
  Object.defineProperty(record, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
};

const recordOf = (size: number, prefix = "k"): OpenFields => {
  const record: OpenFields = {};

  for (let index = 0; index < size; index += 1) {
    put(record, `${prefix}${index}`, index);
  }

  return record;
};

const modelOf = (record: OpenFields): Map<string, Value> => {
  const model = new Map<string, Value>();

  for (const key of Object.keys(record)) {
    model.set(key, record[key]);
  }

  return model;
};

const specialKeys = ["__proto__", "constructor", "toString", ""];

const specialRecord = (size: number): OpenFields => {
  const record = recordOf(size);

  for (const key of specialKeys) {
    put(record, key, `special-${key}`);
  }

  return record;
};

const keysOf = (size: number, prefix = "k"): readonly string[] =>
  Array.from({ length: size }, (_, index) => `${prefix}${index}`);

const textValue = (value: string): string => value;

const chooseEntryKey = (pick: boolean): "a" | "b" => (pick ? "a" : "b");

const cloneMap = (source: ReadonlyMap<string, Value>): Map<string, Value> => new Map(source);

const setOpen = (map: TypedMap<OpenFields>, key: string, value: Value): TypedMap<OpenFields> =>
  map.set(key, value);

const deleteOpen = (map: TypedMap<OpenFields>, key: string): TypedMap<OpenFields> =>
  map.delete(key);

const compareMaps = (
  map: TypedMap<OpenFields>,
  model: ReadonlyMap<string, Value>,
  keys: readonly string[],
  label: string
): readonly string[] => {
  const failures: string[] = [];

  for (const key of keys) {
    const expectedHas = model.has(key);
    const actualHas = map.has(key);

    if (actualHas !== expectedHas) {
      failures.push(
        `${label} has ${key}: expected ${String(expectedHas)}, got ${String(actualHas)}`
      );
    }

    const expected = model.get(key);
    const actual = map.get(key);

    if (!Object.is(actual, expected)) {
      failures.push(`${label} get ${key}: expected ${String(expected)}, got ${String(actual)}`);
    }
  }

  return failures;
};

const checkFrozenValues = (
  map: TypedMap<OpenFields>,
  model: ReadonlyMap<string, Value>,
  keys: readonly string[]
): readonly string[] => {
  const failures: string[] = [];
  const values = map.getMany(...keys);
  const expected = keys.map((key) => model.get(key));

  if (!Object.isFrozen(values)) {
    failures.push("getMany result is not frozen");
  }

  if (values.length !== expected.length) {
    failures.push(`getMany length: expected ${expected.length}, got ${values.length}`);

    return failures;
  }

  for (const [index, value] of values.entries()) {
    if (!Object.is(value, read(expected, index))) {
      failures.push(
        `getMany ${index}: expected ${String(read(expected, index))}, got ${String(value)}`
      );
    }
  }

  return failures;
};

const checkBoundaryCases = (): readonly string[] => {
  const failures: string[] = [];

  for (const size of [32, 33, 120, 121, 1024, 1025, 33_000]) {
    const record = recordOf(size);
    const map = TypedMap.of(record);
    const last = `k${size - 1}`;
    const middle = `k${Math.floor(size / 2)}`;

    failures.push(
      ...compareMaps(map, modelOf(record), ["k0", last, middle, "missing"], `size ${size} original`)
    );

    const changed: TypedMap<OpenFields> = deleteOpen(setOpen(map, "k0", "changed"), last);
    const changedModel = modelOf(record);

    changedModel.set("k0", "changed");
    changedModel.delete(last);
    failures.push(
      ...compareMaps(map, modelOf(record), ["k0", last, middle, "missing"], `size ${size} base`),
      ...compareMaps(changed, changedModel, ["k0", last, middle, "missing"], `size ${size} changed`)
    );

    const added: TypedMap<OpenFields> = setOpen(map, "added", size);
    const addedModel = modelOf(record);

    addedModel.set("added", size);
    failures.push(
      ...compareMaps(added, addedModel, ["added", "k0", last, middle], `size ${size} added`)
    );
  }

  return failures;
};

const checkOpenGrowth = (): readonly string[] => {
  const failures: string[] = [];
  const rootRecord: OpenFields = {};
  let current: TypedMap<OpenFields> = TypedMap.of(rootRecord);

  const snapshots: { readonly map: TypedMap<OpenFields>; readonly model: Map<string, Value> }[] =
    [];

  const model = new Map<string, Value>();

  for (let index = 0; index < 200; index += 1) {
    const key = `key${index}`;

    current = current.set(key, index);
    model.set(key, index);

    if (
      index === 31 ||
      index === 32 ||
      index === 60 ||
      index === 119 ||
      index === 120 ||
      index === 121
    ) {
      snapshots.push({ map: current, model: cloneMap(model) });
    }
  }

  const keys = keysOf(200, "key");

  failures.push(...compareMaps(current, model, [...keys, "missing"], "open grown"));

  for (const snapshot of snapshots) {
    failures.push(
      ...compareMaps(snapshot.map, snapshot.model, [...keys, "never"], "open snapshot")
    );
  }

  const seededRecord = recordOf(16);
  const seeded = TypedMap.of(seededRecord);
  const seededModel = modelOf(seededRecord);
  let grown = seeded;

  for (let index = 0; index < 50; index += 1) {
    const key = `extra${index}`;

    grown = grown.set(key, index);
    seededModel.set(key, index);
  }

  failures.push(
    ...compareMaps(grown, seededModel, [...keysOf(16), ...keysOf(50, "extra")], "seeded grown"),
    ...compareMaps(seeded, modelOf(seededRecord), ["k0", "k15", "extra0"], "seeded old")
  );

  return failures;
};

const checkBranching = (): readonly string[] => {
  const failures: string[] = [];
  const base: TypedMap<OpenFields> = TypedMap.of(recordOf(140));
  const baseModel = modelOf(recordOf(140));
  const left: TypedMap<OpenFields> = setOpen(base, "shared", 1);
  const right: TypedMap<OpenFields> = setOpen(base, "shared", 2);
  const leftModel = cloneMap(baseModel);
  const rightModel = cloneMap(baseModel);

  leftModel.set("shared", 1);
  rightModel.set("shared", 2);

  failures.push(
    ...compareMaps(base, baseModel, ["shared", "third", "k0"], "branch base"),
    ...compareMaps(left, leftModel, ["shared", "third", "k0"], "branch left"),
    ...compareMaps(right, rightModel, ["shared", "third", "k0"], "branch right")
  );

  const leftNext: TypedMap<OpenFields> = setOpen(left, "third", 3);
  const rightNext: TypedMap<OpenFields> = setOpen(right, "third", 4);

  leftModel.set("third", 3);
  rightModel.set("third", 4);

  const baseAgain: TypedMap<OpenFields> = setOpen(base, "shared", 5);
  const leftStill = cloneMap(baseModel);
  const rightStill = cloneMap(baseModel);
  const baseAgainModel = cloneMap(baseModel);

  leftStill.set("shared", 1);
  rightStill.set("shared", 2);
  baseAgainModel.set("shared", 5);
  failures.push(
    ...compareMaps(leftNext, leftModel, ["shared", "third", "k39"], "left next"),
    ...compareMaps(rightNext, rightModel, ["shared", "third", "k39"], "right next"),
    ...compareMaps(base, baseModel, ["shared", "third"], "base still"),
    ...compareMaps(left, leftStill, ["shared", "third"], "left still"),
    ...compareMaps(right, rightStill, ["shared", "third"], "right still"),
    ...compareMaps(baseAgain, baseAgainModel, ["shared", "third"], "base again"),
    ...compareMaps(left, leftStill, ["shared"], "left unchanged"),
    ...compareMaps(right, rightStill, ["shared"], "right unchanged")
  );

  return failures;
};

const checkOldVersionsAndSource = (): readonly string[] => {
  const failures: string[] = [];
  const source = recordOf(140);
  const base = TypedMap.of(source);
  const baseModel = modelOf(source);

  put(source, "k0", 999);
  put(source, "added-later", 5);
  delete source["k1"];

  failures.push(...compareMaps(base, baseModel, ["k0", "k1", "added-later"], "source copy"));

  let current = base;
  const versions: { readonly map: TypedMap<OpenFields>; readonly model: Map<string, Value> }[] = [];
  const model = cloneMap(baseModel);

  for (let index = 0; index < 300; index += 1) {
    const key = `k${index % 140}`;
    const newKey = `new${index % 20}`;

    current = current.set(key, index).set(newKey, index * 2);
    model.set(key, index);
    model.set(newKey, index * 2);
    versions.push({ map: current, model: cloneMap(model) });
  }

  failures.push(...compareMaps(base, baseModel, ["k0", "k1", "new0", "added-later"], "old base"));

  for (const version of versions) {
    failures.push(
      ...compareMaps(
        version.map,
        version.model,
        ["k0", "k39", "new0", "new19", "absent"],
        "version"
      )
    );
  }

  return failures;
};

const randomValue = (step: number): Value => {
  const kind = step % 3;

  if (kind === 0) {
    return step;
  }

  if (kind === 1) {
    return `v${step}`;
  }

  return undefined;
};

const checkRandomTree = (): readonly string[] => {
  const failures: string[] = [];
  let seed = 123_456_789;

  const nextRandom = (): number => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;

    return seed / 2_147_483_648;
  };

  const pick = (limit: number): number => Math.floor(nextRandom() * limit);

  const versions: { readonly typed: TypedMap<OpenFields>; readonly model: Map<string, Value> }[] =
    [];

  for (const size of [0, 1, 16, 32, 33, 64, 119, 120, 121, 512, 1024, 1025, 3000]) {
    const record = recordOf(size);

    versions.push({ typed: TypedMap.of(record), model: modelOf(record) });
  }

  const special = specialRecord(36);

  versions.push({ typed: TypedMap.of(special), model: modelOf(special) });

  const keyPool = [...specialKeys, ...keysOf(3100)];
  let serial = 0;

  for (let step = 0; step < 320; step += 1) {
    const base = read(versions, pick(versions.length));
    const key = read(keyPool, pick(keyPool.length));
    const action = pick(7);

    if (action === 0) {
      const value = randomValue(serial);

      serial += 1;
      const model = cloneMap(base.model);

      model.set(key, value);

      const map = base.typed.set(key, value);

      versions.push({ typed: map, model });
      failures.push(
        ...compareMaps(map, model, [key, "missing"], `step ${step} set`),
        ...compareMaps(base.typed, base.model, [key], `step ${step} base`)
      );
    } else if (action === 1 || action === 2) {
      const model = cloneMap(base.model);

      model.delete(key);

      const map = base.typed.delete(key);

      versions.push({ typed: map, model });
      failures.push(
        ...compareMaps(map, model, [key, "missing"], `step ${step} delete`),
        ...compareMaps(base.typed, base.model, [key], `step ${step} base delete`)
      );
    } else if (action === 3) {
      failures.push(...compareMaps(base.typed, base.model, [key], `step ${step} get`));
    } else if (action === 4) {
      failures.push(...compareMaps(base.typed, base.model, [key], `step ${step} has`));
    } else {
      const keys = Array.from({ length: 4 }, () => read(keyPool, pick(keyPool.length)));

      failures.push(...checkFrozenValues(base.typed, base.model, keys));
    }
  }

  if (versions.length <= 140) {
    failures.push(`version tree too small: ${versions.length}`);
  }

  return failures;
};

describe("typedMap", () => {
  it("keeps prototype-like and empty keys as own fields in both forms", () => {
    const small = TypedMap.of({
      ["__proto__"]: "proto",
      constructor: "ctor",
      toString: "text",
      "": "empty",
      missing: undefined,
    });

    expect(small.get("__proto__")).toBe("proto");
    expect(small.get("constructor")).toBe("ctor");
    expect(small.get("toString")).toBe("text");
    expect(small.get("")).toBe("empty");
    expect(small.has("missing")).toBe(true);
    expect(small.get("missing")).toBeUndefined();

    const smallOpen: TypedMap<OpenFields> = small;
    const smallDeleted = smallOpen.delete("__proto__").delete("missing");

    expect(smallDeleted.has("__proto__")).toBe(false);
    expect(smallDeleted.get("__proto__")).toBeUndefined();
    expect(smallDeleted.has("constructor")).toBe(true);
    expect(smallDeleted.has("missing")).toBe(false);
    expect(small.has("__proto__")).toBe(true);
    expect(small.set("__proto__", 7).get("__proto__")).toBe(7);

    const largeRecord = specialRecord(140);
    const large = TypedMap.of(largeRecord);

    expect(large.get("__proto__")).toBe("special-__proto__");
    expect(large.get("constructor")).toBe("special-constructor");
    expect(large.get("toString")).toBe("special-toString");
    expect(large.get("")).toBe("special-");
    expect(large.has("__proto__")).toBe(true);

    const updated = large.set("__proto__", 9).delete("constructor");

    expect(updated.get("__proto__")).toBe(9);
    expect(updated.has("constructor")).toBe(false);
    expect(updated.get("toString")).toBe("special-toString");
    expect(updated.get("")).toBe("special-");
    expect(updated.has("new-key")).toBe(false);
    expect(updated.has("")).toBe(true);
    expect(large.get("__proto__")).toBe("special-__proto__");
    expect(large.has("constructor")).toBe(true);
    expect(large.get("toString")).toBe("special-toString");

    const empty: OpenFields = {};

    expect(TypedMap.of(empty).has("constructor")).toBe(false);
    expect(TypedMap.of(empty).get("toString")).toBeUndefined();
    expect(TypedMap.of(empty).has("__proto__")).toBe(false);
  });

  it("distinguishes stored undefined, deleted and never-present fields", () => {
    const smallSource: OpenFields = {};

    put(smallSource, "stored", undefined);
    put(smallSource, "other", 1);
    const small = TypedMap.of(smallSource);
    const removedSmall = small.delete("stored");

    expect(small.has("stored")).toBe(true);
    expect(small.get("stored")).toBeUndefined();
    expect(removedSmall.has("stored")).toBe(false);
    expect(removedSmall.get("stored")).toBeUndefined();
    expect(removedSmall.has("never")).toBe(false);
    expect(removedSmall.get("never")).toBeUndefined();
    expect(removedSmall.set("stored", 5).has("stored")).toBe(true);
    expect(removedSmall.set("stored", 5).get("stored")).toBe(5);

    const largeSource = recordOf(140);

    put(largeSource, "stored", undefined);
    const large = TypedMap.of(largeSource);
    const removedLarge = large.delete("stored").delete("k0");

    expect(large.has("stored")).toBe(true);
    expect(large.get("stored")).toBeUndefined();
    expect(removedLarge.has("stored")).toBe(false);
    expect(removedLarge.get("stored")).toBeUndefined();
    expect(removedLarge.has("k0")).toBe(false);
    expect(removedLarge.get("k0")).toBeUndefined();
    expect(removedLarge.has("never")).toBe(false);
    expect(removedLarge.get("never")).toBeUndefined();
    expect(removedLarge.has("k1")).toBe(true);

    const reused = removedLarge.set("stored", 11).set("k0", 12);

    expect(reused.has("stored")).toBe(true);
    expect(reused.get("stored")).toBe(11);
    expect(reused.has("k0")).toBe(true);
    expect(reused.get("k0")).toBe(12);
    expect(large.get("stored")).toBeUndefined();
    expect(large.has("stored")).toBe(true);
    expect(large.get("k0")).toBe(0);

    const deletedAgain = reused.delete("stored").delete("stored");

    expect(deletedAgain.has("stored")).toBe(false);
    expect(reused.has("stored")).toBe(true);
    expect(reused.get("stored")).toBe(11);
  });

  it("handles exact tree boundaries from 120 through 33,000 fields", () => {
    expect(checkBoundaryCases()).toStrictEqual([]);
    expect(checkOpenGrowth()).toStrictEqual([]);

    const grown = TypedMap.of(recordOf(1024)).set("extra", 1);

    expect(grown.get("extra")).toBe(1);
    expect(grown.get("k0")).toBe(0);
    expect(grown.get("k1023")).toBe(1023);
  });

  it("branches two large versions adding the same new key and then another key", () => {
    expect(checkBranching()).toStrictEqual([]);
  });

  it("returns frozen getMany tuples in mixed order for both forms", () => {
    const small = TypedMap.of({
      a: 1,
      b: undefined,
      c: "three",
      ["__proto__"]: 4,
    });

    const smallValues = small.getMany("c", "a", "c", "b", "__proto__");

    expect(Object.isFrozen(smallValues)).toBe(true);
    expect(smallValues).toStrictEqual(["three", 1, "three", undefined, 4]);

    const large = TypedMap.of(specialRecord(140));
    const largeValues = large.getMany("k39", "k0", "__proto__", "", "k39", "toString");

    expect(Object.isFrozen(largeValues)).toBe(true);
    expect(largeValues).toStrictEqual([
      39,
      0,
      "special-__proto__",
      "special-",
      39,
      "special-toString",
    ]);

    const missingValues = TypedMap.of(recordOf(140)).getMany("k1", "nope", "k2");

    expect(Object.isFrozen(missingValues)).toBe(true);
    expect(missingValues).toStrictEqual([1, undefined, 2]);
  });

  it("copies the source record and keeps old versions unchanged after many sets", () => {
    expect(checkOldVersionsAndSource()).toStrictEqual([]);
  });

  it("matches a plain Map over a deterministic branching version tree", () => {
    expect(checkRandomTree()).toStrictEqual([]);
  });

  it("handles empty internal field tables", () => {
    const empty = FieldTable.from([]);

    expect(empty.has("a")).toBe(false);
    expect(empty.get("a")).toBeUndefined();

    const filled = empty.set("a", undefined);

    expect(filled.has("a")).toBe(true);
    expect(filled.get("a")).toBeUndefined();
    expect(empty.has("a")).toBe(false);
    expect(filled.delete("a").has("a")).toBe(false);
    expect(empty.delete("missing")).toBe(empty);
  });
});

describe("typed map churn", () => {
  it("stays correct while different keys come and go", () => {
    const start: Record<string, number> = {};

    for (let index = 0; index < 200; index += 1) {
      start[`k${index}`] = index;
    }

    const model = new Map(Object.entries(start));
    let map: TypedMap<Partial<Record<string, number>>> = TypedMap.of(start);
    const old = map;

    for (let index = 200; index < 5000; index += 1) {
      map = map.set(`k${index}`, index).delete(`k${index - 200}`);
      model.set(`k${index}`, index);
      model.delete(`k${index - 200}`);
    }

    const names = Array.from({ length: 5001 }, (_, index) => `k${index}`);

    const actual = names.map((name) => [name, map.has(name), map.get(name)]);
    const expected = names.map((name) => [name, model.has(name), model.get(name)]);

    expect(actual).toStrictEqual(expected);
    expect(old.get("k0")).toBe(0);
    expect(old.has("k200")).toBe(false);
  });
});

describe("typedMap open keys and key spellings", () => {
  it("widens mutable records and keeps closed literals exact", () => {
    const inline = TypedMap.of({ a: 1, b: "x" });
    const actual = { a: 1, b: "x" };
    const declared: { a: number } = actual;
    const open = TypedMap.of(declared);

    expectTypeOf(inline.get("a")).toEqualTypeOf<1>();
    expectTypeOf(inline.get("b")).toEqualTypeOf<"x">();
    expectTypeOf(inline.hasKey("a")).toEqualTypeOf<boolean>();
    expectTypeOf(open.get("a")).toEqualTypeOf<number>();
    expectTypeOf(open.hasKey("a")).toEqualTypeOf<boolean>();
    expectTypeOf(open.hasKey("b")).toEqualTypeOf<boolean>();
    expectTypeOf(open.has("a")).toEqualTypeOf<true>();

    expect([open.get("a"), open.has("a"), open.hasKey("b")]).toStrictEqual([1, true, true]);
    expect([inline.get("a"), inline.get("b")]).toStrictEqual([1, "x"]);

    const changed = open.set("a", 2);
    const removed = open.delete("a");

    expectTypeOf(changed.hasKey("a")).toEqualTypeOf<boolean>();
    expectTypeOf(changed.get("a")).toEqualTypeOf<2>();
    expectTypeOf(removed.hasKey("a")).toEqualTypeOf<boolean>();

    expect([changed.get("a"), changed.hasKey("b"), removed.hasKey("a")]).toStrictEqual([
      2,
      true,
      false,
    ]);

    const declaredOpen: TypedMap<{ a: number }> = open;

    expectTypeOf(declaredOpen.get("a")).toEqualTypeOf<number>();

    // @ts-expect-error -- a closed key list cannot claim an open key set
    const closed: TypedMap<{ readonly a: number }> = open;
    // @ts-expect-error -- unknown literal keys stay errors on an open map
    open.get("missing");

    const dynamicKey = textValue("b");
    const dynamicRead: unknown = open.get(dynamicKey);

    expectTypeOf(open.get(dynamicKey)).toEqualTypeOf<unknown>();
    expectTypeOf(open.has(dynamicKey)).toEqualTypeOf<boolean>();
    expectTypeOf(open.getMany(dynamicKey, "a")).toEqualTypeOf<readonly [unknown, number]>();

    // @ts-expect-error -- a dynamic write on a finite open map is refused
    open.set(dynamicKey, 2);
    // @ts-expect-error -- a dynamic delete on a finite open map is refused
    open.delete(dynamicKey);

    const dictionarySource: Record<string, number> = { a: 1 };
    const dictionary = TypedMap.of(dictionarySource);
    const grownDictionary = dictionary.set(dynamicKey, 2);
    const trimmedDictionary = dictionary.delete(dynamicKey);

    expectTypeOf(dictionary.get(dynamicKey)).toEqualTypeOf<number | undefined>();
    expectTypeOf(dictionary.has(dynamicKey)).toEqualTypeOf<boolean>();

    expect([
      dynamicRead,
      open.get(dynamicKey),
      grownDictionary.get(dynamicKey),
      trimmedDictionary.get(dynamicKey),
    ]).toStrictEqual(["x", "x", 2, undefined]);
    expect([closed, declaredOpen.get("a")]).toHaveLength(2);
  });

  it("normalizes numeric keys and relaxes the special __proto__ key", () => {
    const numeric = TypedMap.of({ name: "Jane", 42: 6 });

    expectTypeOf(numeric.get("42")).toEqualTypeOf<6>();
    expectTypeOf(numeric.has("42")).toEqualTypeOf<true>();

    expect([numeric.get("42"), numeric.has("42"), numeric.get("name")]).toStrictEqual([
      6,
      true,
      "Jane",
    ]);

    const proto = TypedMap.of({ __proto__: null, a: 2 });
    const computed = TypedMap.of({ ["__proto__"]: 9, a: 2 });

    expectTypeOf(proto.get("__proto__")).toEqualTypeOf<null | undefined>();
    expectTypeOf(proto.has("__proto__")).toEqualTypeOf<boolean>();
    expectTypeOf(computed.get("__proto__")).toEqualTypeOf<9 | undefined>();

    // @ts-expect-error -- a noncomputed __proto__ creates no own field
    const wrongProto: null = TypedMap.of({ __proto__: null, a: 2 }).get("__proto__");

    expect([wrongProto, proto.has("__proto__"), proto.get("a")]).toStrictEqual([
      undefined,
      false,
      2,
    ]);
    expect([computed.get("__proto__"), computed.has("__proto__")]).toStrictEqual([9, true]);
  });
});

export const rejectedOpenKeys = (): void => {
  const actual = { a: 1, b: "x" };
  const declared: { a: number } = actual;
  const open = TypedMap.of(declared);

  const readOpen = (key: string): number | undefined => {
    if (open.hasKey(key)) {
      // @ts-expect-error -- hasKey does not narrow an open key set
      const narrowed: "a" = key;
      // @ts-expect-error -- open keys do not allow a dynamic read on finite fields
      const value: number = open.get(key);

      return value + narrowed.length;
    }

    return undefined;
  };

  const numeric = TypedMap.of({ name: "Jane", 42: 6 });

  const readNumeric = (key: string): number | string | undefined => {
    if (numeric.hasKey(key)) {
      // @ts-expect-error -- a closed key union includes both the name and numeric key spellings
      const text: "Jane" = numeric.get(key);

      return text;
    }

    return undefined;
  };

  expect([readOpen, readNumeric]).toHaveLength(2);
};

describe("typedMap enum shapes", () => {
  it("treats a numeric enum reverse index as open while literal names stay exact", () => {
    const map = TypedMap.of(Status);
    const aliasSource: StatusAlias = Status;
    const aliasMap = TypedMap.of(aliasSource);
    const ready = map.get("Ready");
    const done = map.get("Done");
    const aliasReady = aliasMap.get("Ready");
    const dynamicValue = map.get(stringKey("0"));

    expectTypeOf<FieldKeys<typeof Status>>().toEqualTypeOf<PropertyKey>();
    expectTypeOf<FieldKeys<StatusAlias>>().toEqualTypeOf<PropertyKey>();
    expectTypeOf<typeof ready>().toEqualTypeOf<Status.Ready>();
    expectTypeOf<typeof done>().toEqualTypeOf<Status.Done>();
    expectTypeOf(map.has("Ready")).toEqualTypeOf<true>();
    expectTypeOf<typeof aliasReady>().toEqualTypeOf<Status.Ready>();
    expectTypeOf<typeof dynamicValue>().toEqualTypeOf<unknown>();

    expect([ready, done, map.has("Ready")]).toStrictEqual([0, 1, true]);
    expect(aliasReady).toBe(0);
    expect(guardOpenEnumName(map, "0")).toStrictEqual(["0", "Ready"]);
    expect(guardOpenEnumName(map, "Ready")).toStrictEqual(["Ready", 0]);
    expect(guardOpenEnumName(aliasMap, "1")).toStrictEqual(["1", "Done"]);
    expect(dynamicValue).toBe("Ready");
    expect(map.has(stringKey("0"))).toBe(true);
    expect(map.hasKey(stringKey("0"))).toBe(true);

    // @ts-expect-error -- a typo is still rejected against the real names
    map.get("Read");
    // @ts-expect-error -- a hidden reverse key is not a declared key name
    map.get("0");
  });

  it("opens mixed, single-member, negative, repeated and computed enum shapes", () => {
    const mixed = TypedMap.of(MixedStatus);
    const single = TypedMap.of(SingleStatus);
    const values = TypedMap.of(ValueStatus);
    const computed = TypedMap.of(ComputedStatus);
    const oddNames = TypedMap.of(OddNameStatus);
    const mixedReady = mixed.get("Ready");
    const mixedDone = mixed.get("Done");
    const singleOnly = single.get("Only");
    const valuesZero = values.get("Zero");
    const computedFour = computed.get("Four");

    expectTypeOf<FieldKeys<typeof MixedStatus>>().toEqualTypeOf<PropertyKey>();
    expectTypeOf<FieldKeys<typeof SingleStatus>>().toEqualTypeOf<PropertyKey>();
    expectTypeOf<FieldKeys<typeof ValueStatus>>().toEqualTypeOf<PropertyKey>();
    expectTypeOf<FieldKeys<typeof ComputedStatus>>().toEqualTypeOf<PropertyKey>();
    expectTypeOf<FieldKeys<typeof OddNameStatus>>().toEqualTypeOf<PropertyKey>();
    expectTypeOf<typeof mixedReady>().toEqualTypeOf<MixedStatus.Ready>();
    expectTypeOf<typeof mixedDone>().toEqualTypeOf<MixedStatus.Done>();
    expectTypeOf<typeof singleOnly>().toEqualTypeOf<SingleStatus.Only>();
    expectTypeOf<typeof valuesZero>().toEqualTypeOf<ValueStatus.Zero>();
    expectTypeOf<typeof computedFour>().toEqualTypeOf<ComputedStatus.Four>();

    expect(mixedDone).toBe("done");
    expect(guardOpenEnumName(mixed, "0")).toStrictEqual(["0", "Ready"]);
    expect(guardOpenEnumName(single, "0")).toStrictEqual(["0", "Only"]);
    expect(guardOpenEnumName(values, "0")).toStrictEqual(["0", ValueStatus[0]]);
    expect(guardOpenEnumName(values, "-1")).toStrictEqual(["-1", "Minus"]);
    expect(guardOpenEnumName(computed, "4")).toStrictEqual(["4", "Four"]);
    expect(guardOpenEnumName(computed, "5")).toStrictEqual(["5", "Five"]);
    expect(guardOpenEnumName(oddNames, "1")).toStrictEqual(["1", "01"]);
    expect(guardOpenEnumName(oddNames, "2")).toStrictEqual(["2", "1e3"]);
  });

  it("opens a declared const enum shape and keeps exact field reads", () => {
    expectTypeOf<FieldKeys<typeof ConstStatus>>().toEqualTypeOf<PropertyKey>();
    expectTypeOf<FieldKeys<SourceFields<typeof ConstStatus>>>().toEqualTypeOf<PropertyKey>();

    expect(checkConstEnumMap).toBeTypeOf("function");
  });

  it("keeps string enums and numeric const objects closed and exact", () => {
    const map = TypedMap.of(StringStatus);
    const stringReady = map.get("Ready");
    const stringDone = map.get("Done");
    const numericZero = numericConstMap.get("0");
    const numericOne = numericConstMap.get("1");

    expectTypeOf<FieldKeys<typeof StringStatus>>().toEqualTypeOf<"Ready" | "Done">();
    expectTypeOf<FieldKeys<SourceFields<typeof numericConstSource>>>().toEqualTypeOf<"0" | "1">();
    expectTypeOf<typeof stringReady>().toEqualTypeOf<StringStatus.Ready>();
    expectTypeOf<typeof stringDone>().toEqualTypeOf<StringStatus.Done>();
    expectTypeOf<typeof numericZero>().toEqualTypeOf<"a">();
    expectTypeOf<typeof numericOne>().toEqualTypeOf<"b">();
    expectTypeOf(numericConstMap.has("0")).toEqualTypeOf<true>();

    expect([stringReady, stringDone]).toStrictEqual(["ready", "done"]);
    expect(guardStringEnumName(map, "Ready")).toBe("Ready");
    expect(guardStringEnumName(map, "ready")).toBeUndefined();
    expect([numericZero, numericOne, numericConstMap.has("0")]).toStrictEqual(["a", "b", true]);
    expect(numericConstKey("1")).toBe("1");
    expect(numericConstKey("2")).toBeUndefined();

    // @ts-expect-error -- a value spelling is not a field name
    map.get("ready");
    // @ts-expect-error -- a noncanonical numeric spelling is not a field name
    numericConstMap.get("01");
  });

  it("opens a union that includes an enum object", () => {
    const first = TypedMap.of(enumUnionSource(true));
    const second = TypedMap.of(enumUnionSource(false));
    const firstDynamic = first.get(stringKey("0"));
    const secondDynamic = second.get(stringKey("label"));

    expectTypeOf<FieldKeys<ReturnType<typeof enumUnionSource>>>().toEqualTypeOf<PropertyKey>();
    expectTypeOf<typeof firstDynamic>().toEqualTypeOf<unknown>();
    expectTypeOf<typeof secondDynamic>().toEqualTypeOf<unknown>();

    expect(firstDynamic).toBe("Ready");
    expect(secondDynamic).toBe("other");
    expect(guardOpenEnumName(first, "0")).toStrictEqual(["0", "Ready"]);
    expect(guardOpenEnumName(second, "0")).toBeUndefined();
    expect(first.hasKey(stringKey("0"))).toBe(true);
    expect(second.hasKey(stringKey("label"))).toBe(true);
  });
});

describe("typedMap delete key lists and default key rules", () => {
  it("removes one deleted literal key and keeps union-deleted keys", () => {
    const deleted = TypedMap.of({ a: 1, b: 2 }).delete("a");
    const expectedDeleted: TypedMap<{ readonly b: 2 }> = deleted;

    expectTypeOf(deleted.get("b")).toEqualTypeOf<2>();
    expectTypeOf(expectedDeleted.get("b")).toEqualTypeOf<2>();

    expect(deleted.get("b")).toBe(2);

    const key = chooseEntryKey(true);
    const unionDeleted = TypedMap.of({ a: 1, b: 2 }).delete(key);
    const keptA: TypedMap<{ readonly a?: 1; readonly b?: 2 }, "a" | "b"> = unionDeleted;

    expectTypeOf(unionDeleted.get("a")).toEqualTypeOf<1 | undefined>();
    expectTypeOf(unionDeleted.get("b")).toEqualTypeOf<2 | undefined>();

    expect([keptA.hasKey("a"), keptA.hasKey("b")]).toStrictEqual([false, true]);

    const onlyB = unionDeleted.delete("b");
    const expectedOnlyB: TypedMap<{ readonly a?: 1 }, "a"> = onlyB;

    expectTypeOf(onlyB.get("a")).toEqualTypeOf<1 | undefined>();

    expect([expectedOnlyB.hasKey("a"), onlyB.get("a")]).toStrictEqual([false, undefined]);

    const widened = TypedMap.of({ a: 1, b: 2 }).set(key, 9);
    const widenedKeys: TypedMap<{ readonly a: 1 | 9; readonly b: 2 | 9 }, "a" | "b"> = widened;

    expectTypeOf(widened.get("a")).toEqualTypeOf<1 | 9>();
    expectTypeOf(widenedKeys.get("b")).toEqualTypeOf<2 | 9>();

    expect([widenedKeys.get("a"), widenedKeys.get("b")]).toStrictEqual([9, 2]);
  });

  it("uses one key rule for declared types and factories", () => {
    const user = { name: "J", age: 3 };
    const openUser: TypedMap<{ name: string; age: number }> = TypedMap.of(user);
    const closedUser = TypedMap.of({ name: "J", age: 3 });
    const widenedUser: TypedMap<{ name: string; age: number }> = closedUser;

    expectTypeOf(openUser.get("name")).toEqualTypeOf<string>();
    expectTypeOf(openUser.get("age")).toEqualTypeOf<number>();
    expectTypeOf(widenedUser.get("name")).toEqualTypeOf<string>();

    expect([openUser.get("name"), user.age, widenedUser.get("age")]).toStrictEqual(["J", 3, 3]);

    const adjacency: { a: ("a" | "b")[]; b: ("a" | "b")[] } = {
      a: ["a", "b"],
      b: ["a", "b"],
    };

    const declaredGraph: Graph<{ a: ("a" | "b")[]; b: ("a" | "b")[] }> = Graph.from(adjacency);

    expectTypeOf(declaredGraph.hasVertex("a")).toEqualTypeOf<boolean>();

    expect(declaredGraph.vertices()).toStrictEqual(["a", "b"]);

    interface User {
      name: string;
      age: number;
    }

    const fromParameter = (value: User): TypedMap<User> => TypedMap.of(value);
    const fromFunction: TypedMap<User> = fromParameter({ name: "Ada", age: 36 });

    class Model {
      public readonly map = TypedMap.of({ id: 1, label: "x" });
    }

    const model = new Model();

    expectTypeOf(model.map.get("id")).toEqualTypeOf<1>();

    expect([fromFunction.get("name"), model.map.get("label")]).toStrictEqual(["Ada", "x"]);
  });
});

const sourceValue = <const Input>(value: Input): Input => value;

const f = <const A extends { readonly a: 1; readonly b: 2 }>(x: A, k: "a" | "b") =>
  TypedMap.of(x).get(k);

const stringKey = (value: string): string => value;
const templateIdKey = (value: `id${number}`): `id${number}` => value;
const numberPatternKey = (value: `${number}`): `${number}` => value;

const guardOpenEnumName = <Fields extends object>(
  map: TypedMap<Fields, PropertyKey>,
  key: string
): readonly [string, unknown] | undefined => {
  if (map.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<string>();

    return [key, map.get(key)];
  }

  return undefined;
};

const guardStringEnumName = (
  map: TypedMap<typeof StringStatus>,
  key: string
): "Ready" | "Done" | undefined => {
  if (map.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<"Ready" | "Done">();

    const value = map.get(key);

    expectTypeOf<typeof value>().toEqualTypeOf<StringStatus.Ready | StringStatus.Done>();

    return key;
  }

  return undefined;
};

const enumUnionOther = { label: "other" } as const;
const enumUnionSource = (statusFirst: boolean) => (statusFirst ? Status : enumUnionOther);
const numericConstSource = { 0: "a", 1: "b" } as const;
const numericConstMap = TypedMap.of(numericConstSource);

const numericConstKey = (key: string): "0" | "1" | undefined => {
  if (numericConstMap.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<"0" | "1">();

    return key;
  }

  return undefined;
};

const checkConstEnumMap = (map: TypedMap<SourceFields<typeof ConstStatus>>, key: string): void => {
  const ready = map.get("Ready");

  expectTypeOf<typeof ready>().toEqualTypeOf<ConstStatus.Ready>();
  expectTypeOf(map.has("Ready")).toEqualTypeOf<true>();

  if (map.hasKey(key)) {
    const dynamic = map.get(key);

    expectTypeOf(key).toEqualTypeOf<string>();
    expectTypeOf<typeof dynamic>().toEqualTypeOf<unknown>();
  }

  // @ts-expect-error -- a typo is still rejected against the real names
  map.get("Read");
};

const keylessUnionSource = (flag: boolean): { readonly a: number } | {} => (flag ? { a: 1 } : {});

// oxlint-disable-next-line anti-slop/no-object-parameters, anti-slop/no-unknown-returns -- Tests the keyless object input and its dynamic read.
const readUnknownValue = (source: object, name: string): unknown => {
  const map = TypedMap.of(source);

  if (map.hasKey(name)) {
    expectTypeOf(name).toEqualTypeOf<string>();

    return map.get(name);
  }

  return undefined;
};

const unionLeft = sourceValue({ a: 1, x: "x" });
const unionRight = sourceValue({ a: "a", y: 2 });
const unionMap = (leftFirst: boolean) => TypedMap.of(leftFirst ? unionLeft : unionRight);
const reversedUnionMap = (rightFirst: boolean) => TypedMap.of(rightFirst ? unionRight : unionLeft);

const mixedOpenSource = (value: Record<string, number>): Record<string, number> => value;
const closedSource = sourceValue({ a: 1 });

const mixedMap = (openFirst: boolean) =>
  TypedMap.of(openFirst ? mixedOpenSource({ a: 1, hidden: 2 }) : closedSource);

const optionalSource: { readonly a?: 2 } = {};

const optionalUnionMap = (leftFirst: boolean) =>
  TypedMap.of(leftFirst ? sourceValue({ a: 1 }) : optionalSource);

const reversedOptionalMap = (rightFirst: boolean) =>
  TypedMap.of(rightFirst ? optionalSource : sourceValue({ a: 1 }));

const thirdOptionalSource: { readonly a?: number; readonly z: null } = { z: null };

const threeWaySource = (choice: number) => {
  if (choice === 0) {
    return sourceValue({ a: 1, x: "x" });
  }

  if (choice === 1) {
    return sourceValue({ a: 2, y: true });
  }

  return thirdOptionalSource;
};

const threeWayMap = (choice: number) => TypedMap.of(threeWaySource(choice));

const guardedUnionKey = (
  map: ReturnType<typeof unionMap>,
  key: string
): "a" | "x" | "y" | undefined => {
  if (map.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<"a" | "x" | "y">();
    expectTypeOf(map.get(key)).toEqualTypeOf<1 | "a" | "x" | 2 | undefined>();

    return key;
  }

  expectTypeOf(key).toEqualTypeOf<string>();

  return undefined;
};

const guardedThreeWayKey = (
  map: ReturnType<typeof threeWayMap>,
  key: string
): "a" | "x" | "y" | "z" | undefined => {
  if (map.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<"a" | "x" | "y" | "z">();

    return key;
  }

  return undefined;
};

const guardedMixedKey = (map: ReturnType<typeof mixedMap>, key: string): string => {
  if (map.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<string>();

    return key;
  }

  return "";
};

const guardedOptionalKey = (
  map: ReturnType<typeof optionalUnionMap>,
  key: string
): 1 | 2 | undefined => {
  if (map.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<"a">();
    expectTypeOf(map.get(key)).toEqualTypeOf<1 | 2 | undefined>();

    return map.get(key);
  }

  return undefined;
};

const mixedTemplateKey = (useFirst: boolean): `id${number}` | "other" => {
  if (useFirst) {
    return templateIdKey("id1");
  }

  return "other";
};

const mixedHidden = { x: 1, y: 2 };
const mixedWide: { x: number } = mixedHidden;

const mixedGuardResult = (openFirst: boolean, key: string): string => {
  const map = openFirst ? TypedMap.of(mixedWide) : TypedMap.of({ x: 1 });

  if (map.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<string>();

    // @ts-expect-error -- one receiver is open, so the guard cannot narrow
    const narrowed: "x" = key;

    return narrowed;
  }

  return "";
};

const closedGuardKey = (first: boolean, key: string): "x" | "y" | undefined => {
  const map = first ? TypedMap.of({ x: 1 }) : TypedMap.of({ x: 2, y: "y" });

  if (map.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<"x" | "y">();

    return key;
  }

  return undefined;
};

const replacement = (): string => "own";

const readonlyInherited = {
  toString() {
    return "own-text";
  },
} as const;

const readonlyInheritedMap = TypedMap.of(readonlyInherited);

const readReadonlyInherited = (
  map: typeof readonlyInheritedMap,
  key: string
): "toString" | undefined => {
  if (map.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<"toString">();
    expectTypeOf(map.get(key)).toEqualTypeOf<(() => string) | undefined>();

    return key;
  }

  return undefined;
};

describe("typedMap unions, dynamic keys and inherited fields", () => {
  it("keeps every alternative's keys and merges answers in both source orders", () => {
    const leftFirst = unionMap(true);
    const rightFirst = unionMap(false);
    const reversed = reversedUnionMap(true);

    expectTypeOf(leftFirst.get("a")).toEqualTypeOf<1 | "a">();
    expectTypeOf(leftFirst.has("a")).toEqualTypeOf<true>();
    expectTypeOf(leftFirst.getMany("a", "a")).toEqualTypeOf<readonly [1 | "a", 1 | "a"]>();
    expectTypeOf(leftFirst.set("a", 9).get("a")).toEqualTypeOf<9>();
    expectTypeOf(reversed.get("a")).toEqualTypeOf<1 | "a">();
    expectTypeOf(rightFirst.get("a")).toEqualTypeOf<1 | "a">();

    expect(guardedUnionKey(leftFirst, "a")).toBe("a");
    expect(guardedUnionKey(leftFirst, "x")).toBe("x");
    expect(guardedUnionKey(rightFirst, "y")).toBe("y");
    expect(guardedUnionKey(leftFirst, "missing")).toBeUndefined();
    expect([leftFirst.get("a"), rightFirst.get("a"), leftFirst.getMany("a")]).toStrictEqual([
      1,
      "a",
      [1],
    ]);
    expect([leftFirst.set("a", 9).get("a"), reversed.set("a", 9).get("a")]).toStrictEqual([9, 9]);
    expect(leftFirst.delete("a").hasKey(stringKey("x"))).toBe(true);
    expect(rightFirst.delete("a").hasKey(stringKey("y"))).toBe(true);

    // @ts-expect-error -- only the left alternative has x
    leftFirst.get("x");
    // @ts-expect-error -- only the right alternative has y
    leftFirst.has("y");
    // @ts-expect-error -- only one alternative has x
    leftFirst.getMany("x");
    // @ts-expect-error -- only one alternative has x
    leftFirst.set("x", "value");
    // @ts-expect-error -- only one alternative has x
    leftFirst.delete("x");
    // @ts-expect-error -- a closed union rejects a broad dynamic read
    leftFirst.get(textValue("a"));
  });

  it("keeps optional and readonly fields honest and closed", () => {
    const optionalMap = optionalUnionMap(true);
    const optionalFirst = reversedOptionalMap(true);

    expectTypeOf(optionalMap.get("a")).toEqualTypeOf<1 | 2 | undefined>();
    expectTypeOf(optionalFirst.get("a")).toEqualTypeOf<1 | 2 | undefined>();
    expectTypeOf(optionalMap.has("a")).toEqualTypeOf<boolean>();
    expectTypeOf(optionalMap.set("a", 9).get("a")).toEqualTypeOf<9>();

    const optionalKey = stringKey("a");

    expect(guardedOptionalKey(optionalMap, optionalKey)).toBe(1);
    expect(guardedOptionalKey(optionalUnionMap(false), optionalKey)).toBeUndefined();
    expect([
      optionalMap.get("a"),
      optionalUnionMap(false).get("a"),
      optionalMap.has("a"),
    ]).toStrictEqual([1, undefined, true]);
    expect(optionalUnionMap(false).has("a")).toBe(false);

    // @ts-expect-error -- a removed key cannot be read
    optionalMap.delete("a").get("a");
    // @ts-expect-error -- readonly closed union still rejects a broad dynamic key
    optionalFirst.get(textValue("a"));
  });

  it("merges three alternatives without accepting a literal only some have", () => {
    const first = threeWayMap(0);
    const second = threeWayMap(1);
    const third = threeWayMap(2);

    expectTypeOf(first.get("a")).toEqualTypeOf<number | undefined>();
    expectTypeOf(first.has("a")).toEqualTypeOf<boolean>();
    expectTypeOf(guardedThreeWayKey(first, "z")).toEqualTypeOf<"a" | "x" | "y" | "z" | undefined>();

    expect([first.get("a"), second.get("a"), third.get("a")]).toStrictEqual([1, 2, undefined]);
    expect([first.has("a"), second.has("a"), third.has("a")]).toStrictEqual([true, true, false]);
    expect(guardedThreeWayKey(first, "x")).toBe("x");
    expect(guardedThreeWayKey(second, "y")).toBe("y");
    expect(guardedThreeWayKey(third, "z")).toBe("z");

    // @ts-expect-error -- x is absent from two alternatives
    first.get("x");
    // @ts-expect-error -- y is absent from two alternatives
    first.set("y", true);
    // @ts-expect-error -- z is absent from two alternatives
    first.delete("z");
  });

  it("keeps one open alternative open and one closed alternative closed", () => {
    const openFirst = mixedMap(true);
    const closedFirst = mixedMap(false);

    expectTypeOf(openFirst.get("a")).toEqualTypeOf<number | undefined>();
    expectTypeOf(closedFirst.get("a")).toEqualTypeOf<number | undefined>();
    expectTypeOf(openFirst.get(stringKey("hidden"))).toEqualTypeOf<unknown>();
    expectTypeOf(closedFirst.get(stringKey("hidden"))).toEqualTypeOf<unknown>();
    expectTypeOf(openFirst.hasKey(stringKey("hidden"))).toEqualTypeOf<boolean>();

    expect(openFirst.get(stringKey("hidden"))).toBe(2);
    expect(closedFirst.get(stringKey("hidden"))).toBeUndefined();
    expect(openFirst.get("a")).toBe(1);
    expect(closedFirst.get("a")).toBe(1);
    expect(guardedMixedKey(openFirst, "hidden")).toBe("hidden");
    expect(guardedMixedKey(closedFirst, "hidden")).toBe("");

    // @ts-expect-error -- an unknown literal stays an error on the mixed union
    openFirst.get("unknown");
  });

  it("reads template indexes only for covered query keys", () => {
    const full = { id1: 1, other: "text" };
    const narrow: Record<`id${number}`, number> = full;
    const map = TypedMap.of(narrow);
    const covered = templateIdKey("id1");
    const uncovered = stringKey("other");
    const mixedKey = mixedTemplateKey(true);

    expectTypeOf(map.get(stringKey("other"))).toEqualTypeOf<unknown>();
    expectTypeOf(map.get(covered)).toEqualTypeOf<number | undefined>();
    expectTypeOf(map.get(mixedKey)).toEqualTypeOf<unknown>();
    expectTypeOf(map.getMany(stringKey("other"), covered)).toEqualTypeOf<
      readonly [unknown, number | undefined]
    >();
    expectTypeOf(map.has(stringKey("other"))).toEqualTypeOf<boolean>();
    expectTypeOf(map.has(covered)).toEqualTypeOf<boolean>();

    expect(map.get(uncovered)).toBe("text");
    expect(map.get(covered)).toBe(1);
    expect(map.has(uncovered)).toBe(true);
    expect(map.has(covered)).toBe(true);

    const changed = map.set(uncovered, 5);

    expect(changed.get(uncovered)).toBe(5);
    expect(map.delete(uncovered).has(uncovered)).toBe(false);

    // @ts-expect-error -- an uncovered literal is not a declared key
    map.get("other");
    // @ts-expect-error -- an uncovered literal is not a declared key
    map.set("other", 5);
  });

  it("keeps a full string index at the value type", () => {
    const dictionarySource: Record<string, number> = { a: 1 };
    const dictionary = TypedMap.of(dictionarySource);
    const key = stringKey("01");

    expectTypeOf(dictionary.get(key)).toEqualTypeOf<number | undefined>();
    expectTypeOf(dictionary.get("01")).toEqualTypeOf<number | undefined>();
    expectTypeOf(dictionary.getMany(key, "a")).toEqualTypeOf<
      readonly [number | undefined, number | undefined]
    >();

    expect(dictionary.get("01")).toBeUndefined();
    expect(dictionary.set(key, 2).get(key)).toBe(2);
    expect(dictionary.set(key, 2).delete(key).has(key)).toBe(false);
    expect(dictionary.delete("a").has("a")).toBe(false);
  });

  it("rejects noncanonical numeric spellings on a numeric index", () => {
    const actualNumeric = { 1: 1, "-1": -1, "01": "text" };
    const numericSource: Record<number, number> = actualNumeric;
    const map = TypedMap.of(numericSource);
    const pattern = numberPatternKey("1");
    const bad = stringKey("01");

    expectTypeOf(map.get(stringKey("01"))).toEqualTypeOf<unknown>();
    expectTypeOf(map.get(pattern)).toEqualTypeOf<number | undefined>();
    expectTypeOf(map.get("01")).toEqualTypeOf<unknown>();
    expectTypeOf(map.get("1e3")).toEqualTypeOf<unknown>();
    expectTypeOf(map.get("1")).toEqualTypeOf<number | undefined>();
    expectTypeOf(map.getMany(stringKey("01"), pattern)).toEqualTypeOf<
      readonly [unknown, number | undefined]
    >();
    expectTypeOf(map.has(bad)).toEqualTypeOf<boolean>();

    expect(map.get("01")).toBe("text");
    expect(map.get("1")).toBe(1);
    expect(map.get(pattern)).toBe(1);
    expect(map.has("01")).toBe(true);

    const negative = numberPatternKey("-1");

    expectTypeOf(map.get(negative)).toEqualTypeOf<number | undefined>();
    expectTypeOf(map.get("-1")).toEqualTypeOf<number | undefined>();
    expectTypeOf(map.get("-01")).toEqualTypeOf<unknown>();

    expect(map.get(negative)).toBe(-1);
    expect(map.has("-1")).toBe(true);
    expect(map.delete(negative).get("-1")).toBeUndefined();

    const setBad = map.set("01", 5);

    expectTypeOf(setBad.get("01")).toEqualTypeOf<5>();

    expect(setBad.get("01")).toBe(5);

    const setPattern = map.set(pattern, 6);

    expectTypeOf(setPattern.get(pattern)).toEqualTypeOf<number | undefined>();
    expectTypeOf(setPattern.get("01")).toEqualTypeOf<unknown>();

    const deleted = map.delete("01");

    expectTypeOf(deleted.get("01")).toEqualTypeOf<unknown>();

    expect(deleted.get("01")).toBeUndefined();
    expect(map.delete(pattern).get(pattern)).toBeUndefined();
  });

  it("treats possibly inherited members as absent own fields", () => {
    const inherited: { toString: () => string } = {};
    const map = TypedMap.of(inherited);
    const constructorInherited: { constructor: object } = {};
    const constructorMap = TypedMap.of(constructorInherited);
    const ownNumber: { toString: 5 } = { toString: 5 };
    const ownNumberMap = TypedMap.of(ownNumber);
    const ownExact: { toString: () => "x" } = { toString: () => "x" };
    const ownExactMap = TypedMap.of(ownExact);
    const changed = map.set("toString", replacement);

    expectTypeOf(map.get("toString")).toEqualTypeOf<(() => string) | undefined>();
    expectTypeOf(map.getMany("toString")).toEqualTypeOf<readonly [(() => string) | undefined]>();
    expectTypeOf(map.has("toString")).toEqualTypeOf<boolean>();
    expectTypeOf(changed.get("toString")).toEqualTypeOf<() => string>();
    expectTypeOf(constructorMap.get("constructor")).toEqualTypeOf<object | undefined>();
    expectTypeOf(ownNumberMap.get("toString")).toEqualTypeOf<5>();
    expectTypeOf(ownNumberMap.has("toString")).toEqualTypeOf<true>();
    expectTypeOf(ownExactMap.get("toString")).toEqualTypeOf<() => "x">();
    expectTypeOf(ownExactMap.has("toString")).toEqualTypeOf<true>();

    expect(map.get("toString")).toBeUndefined();
    expect(map.has("toString")).toBe(false);
    expect(map.getMany("toString")).toStrictEqual([undefined]);
    expect(constructorMap.get("constructor")).toBeUndefined();
    expect(constructorMap.has("constructor")).toBe(false);
    expect(ownNumberMap.get("toString")).toBe(5);
    expect(ownNumberMap.has("toString")).toBe(true);
    expect(ownExactMap.get("toString")()).toBe("x");
    expect(ownExactMap.has("toString")).toBe(true);
    expect(changed.get("toString")).toBe(replacement);
    expect(changed.has("toString")).toBe(true);
  });

  it("keeps a readonly literal map with an inherited member closed", () => {
    const map = readonlyInheritedMap;
    const key = stringKey("toString");

    expectTypeOf(map.get("toString")).toEqualTypeOf<(() => string) | undefined>();
    expectTypeOf(map.has("toString")).toEqualTypeOf<boolean>();

    expect(readReadonlyInherited(map, key)).toBe("toString");
    expect(map.get("toString")?.()).toBe("own-text");
    expect(map.has("toString")).toBe(true);

    // @ts-expect-error -- a closed readonly map rejects a broad dynamic key
    map.get(textValue("toString"));
  });

  it("keeps a generic map wrapper usable with its methods", () => {
    const wrap = <const Fields extends object>(fields: Fields) => {
      const map = TypedMap.of(fields);

      expectTypeOf(map.hasKey(stringKey("a"))).toEqualTypeOf<boolean>();

      return map;
    };

    const wrapped = wrap(sourceValue({ a: 1, b: "x" }));

    expectTypeOf(wrapped.get("a")).toEqualTypeOf<1>();
    expectTypeOf(wrapped.get("b")).toEqualTypeOf<"x">();
    expectTypeOf(wrapped.set("a", 2).get("a")).toEqualTypeOf<2>();
    expectTypeOf(wrapped.delete("b").hasKey(stringKey("b"))).toEqualTypeOf<boolean>();

    expect(wrapped.get("a")).toBe(1);
    expect(wrapped.get("b")).toBe("x");
    expect(wrapped.delete("b").hasKey(stringKey("b"))).toBe(false);
  });

  it("does not narrow a mixed open and closed map guard in either order", () => {
    expect([
      mixedGuardResult(true, "x"),
      mixedGuardResult(false, "x"),
      mixedGuardResult(true, "y"),
      mixedGuardResult(false, "y"),
    ]).toStrictEqual(["x", "x", "y", ""]);
    expect([closedGuardKey(true, "y"), closedGuardKey(false, "y")]).toStrictEqual([undefined, "y"]);
  });

  it("treats keyless and symbol-only shapes as open and keeps deleted maps closed", () => {
    const key = stringKey("hidden");
    const emptyMap = TypedMap.of({});
    const objectSource: object = { hidden: 1 };
    const objectMap = TypedMap.of(objectSource);
    const keylessUnionMap = TypedMap.of(keylessUnionSource(true));
    const onlySymbol = Symbol("only");
    const symbolMap = TypedMap.of({ [onlySymbol]: 1 });
    const deleted = TypedMap.of({ a: 1 }).delete("a");

    expectTypeOf<FieldKeys<{}>>().toEqualTypeOf<PropertyKey>();
    expectTypeOf<FieldKeys<object>>().toEqualTypeOf<PropertyKey>();
    expectTypeOf<FieldKeys<{ readonly a: number } | {}>>().toEqualTypeOf<PropertyKey>();
    expectTypeOf<FieldKeys<{ readonly [onlySymbol]: number }>>().toEqualTypeOf<PropertyKey>();

    expectTypeOf(emptyMap.get(key)).toEqualTypeOf<unknown>();
    expectTypeOf(emptyMap.has(key)).toEqualTypeOf<boolean>();
    expectTypeOf(emptyMap.hasKey(key)).toEqualTypeOf<boolean>();
    expectTypeOf(emptyMap.getMany(key, key)).toEqualTypeOf<readonly [unknown, unknown]>();
    expectTypeOf(objectMap.get(key)).toEqualTypeOf<unknown>();
    expectTypeOf(objectMap.has(key)).toEqualTypeOf<boolean>();
    expectTypeOf(objectMap.hasKey(key)).toEqualTypeOf<boolean>();
    expectTypeOf(keylessUnionMap.get(key)).toEqualTypeOf<unknown>();
    expectTypeOf(keylessUnionMap.has(key)).toEqualTypeOf<boolean>();
    expectTypeOf(keylessUnionMap.hasKey(key)).toEqualTypeOf<boolean>();
    expectTypeOf(symbolMap.get(key)).toEqualTypeOf<unknown>();

    expect(readUnknownValue({ name: 1 }, "name")).toBe(1);
    expect(readUnknownValue({ name: 1 }, "missing")).toBeUndefined();
    expect(emptyMap.get(key)).toBeUndefined();
    expect(keylessUnionMap.get(key)).toBeUndefined();

    // @ts-expect-error -- a literal key is still a typo on an empty map
    emptyMap.get("missing");
    // @ts-expect-error -- a literal key is still a typo on an empty map
    emptyMap.has("missing");
    // @ts-expect-error -- a literal key is still a typo on an empty map
    emptyMap.getMany("missing");
    // @ts-expect-error -- a literal write needs a declared key
    emptyMap.set("missing", 1);
    // @ts-expect-error -- a literal delete needs a declared key
    emptyMap.delete("missing");
    // @ts-expect-error -- a dynamic write needs a string index
    emptyMap.set(key, 1);
    // @ts-expect-error -- a dynamic delete needs a string index
    emptyMap.delete(key);
    // @ts-expect-error -- a literal key is still a typo on a union with a keyless member
    keylessUnionMap.get("missing");
    // @ts-expect-error -- a map emptied by delete keeps its closed empty key set
    deleted.get(key);
    // @ts-expect-error -- a map emptied by delete keeps its closed empty key set
    deleted.has(key);
  });
});

describe("typedMap generic shape access", () => {
  it("accepts a union key on a generic closed shape", () => {
    expectTypeOf(f({ a: 1, b: 2 }, "b")).toEqualTypeOf<1 | 2>();

    expect(f({ a: 1, b: 2 }, "a")).toBe(1);
    expect(f({ a: 1, b: 2 }, "b")).toBe(2);
  });
});

describe("typedMap string enum key spellings", () => {
  it("replaces plain fields from enum keys and keeps enum fields refused to plain keys", () => {
    const plain = TypedMap.of({ name: "Ada", [EnumMapFieldA.Age]: 36 });
    const enumFields = TypedMap.of({ [EnumMapFieldA.Name]: "Ada", [EnumMapFieldA.Age]: 36 });
    const changedPlain = plain.set(EnumMapFieldB.Name, "Grace");

    expectTypeOf(plain.get("name")).toEqualTypeOf<"Ada">();
    expectTypeOf(plain.get(EnumMapFieldB.Name)).toEqualTypeOf<"Ada">();
    expectTypeOf(plain.get(EnumMapFieldA.Age)).toEqualTypeOf<36>();
    expectTypeOf(plain.has(EnumMapFieldB.Name)).toEqualTypeOf<true>();
    expectTypeOf(plain.getMany("name", EnumMapFieldB.Name)).toEqualTypeOf<
      readonly ["Ada", "Ada"]
    >();
    expectTypeOf(changedPlain.get("name")).toEqualTypeOf<"Grace">();
    expectTypeOf(changedPlain.get(EnumMapFieldB.Name)).toEqualTypeOf<"Grace">();
    expectTypeOf(
      changedPlain.delete(EnumMapFieldB.Name).has(EnumMapFieldA.Age)
    ).toEqualTypeOf<true>();
    expectTypeOf(enumFields.get(EnumMapFieldA.Name)).toEqualTypeOf<"Ada">();
    expectTypeOf(enumFields.get(EnumMapFieldA.Age)).toEqualTypeOf<36>();
    expectTypeOf(enumFields.has(EnumMapFieldA.Name)).toEqualTypeOf<true>();
    expectTypeOf(enumFields.getMany(EnumMapFieldA.Name, EnumMapFieldA.Age)).toEqualTypeOf<
      readonly ["Ada", 36]
    >();

    expect([
      plain.get("name"),
      plain.get(EnumMapFieldB.Name),
      plain.get(EnumMapFieldA.Age),
      plain.has(EnumMapFieldB.Name),
      plain.getMany("name", EnumMapFieldB.Name),
      changedPlain.get("name"),
      changedPlain.get(EnumMapFieldB.Name),
      changedPlain.delete(EnumMapFieldB.Name).has(EnumMapFieldA.Age),
      enumFields.get(EnumMapFieldA.Name),
      enumFields.get(EnumMapFieldA.Age),
      enumFields.getMany(EnumMapFieldA.Name, EnumMapFieldA.Age),
    ]).toStrictEqual([
      "Ada",
      "Ada",
      36,
      true,
      ["Ada", "Ada"],
      "Grace",
      "Grace",
      true,
      "Ada",
      36,
      ["Ada", 36],
    ]);

    // @ts-expect-error -- a plain key is refused on an enum field
    plain.get("age");
    // @ts-expect-error -- a plain key is refused on an enum field
    enumFields.get("name");
    // @ts-expect-error -- another enum declaration is refused on a different enum field
    enumFields.get(EnumMapFieldB.Name);
    // @ts-expect-error -- a plain key write is refused on an enum field
    enumFields.set("name", "Grace");
    // @ts-expect-error -- an enum spelling does not read a plain field through an enum type
    changedPlain.delete(EnumMapFieldB.Name).get("name");
    // @ts-expect-error -- an unrelated spelling is still rejected
    plain.get("boss");

    const checkKey = (map: typeof enumFields, key: string): string => {
      // oxlint-disable-next-line vitest/no-conditional-in-test -- Checks both guard branches.
      if (map.hasKey(key)) {
        const stored: EnumMapFieldA = key;

        return stored;
      }

      expectTypeOf(key).toEqualTypeOf<string>();

      return key;
    };

    expect([checkKey(enumFields, "name"), checkKey(enumFields, "missing")]).toStrictEqual([
      "name",
      "missing",
    ]);
  });
});
