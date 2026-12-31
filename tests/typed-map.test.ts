import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { Graph, TypedMap } from "../src";
import { read } from "../src/internal/array";
import { FieldTable } from "../src/internal/field-table";

type Value = number | string | undefined;

type OpenFields = Record<string, Value>;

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
