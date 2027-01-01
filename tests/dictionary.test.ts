// oxlint-disable typescript/no-unsafe-argument -- Tests intentionally pass widened values from callers.
// oxlint-disable typescript/consistent-generic-constructors -- Tests keep annotations that provide contextual types.
// oxlint-disable vitest/no-conditional-in-test -- Randomized version trees need branch assertions inside tests.
// oxlint-disable unicorn/no-immediate-mutation -- Test models clone Maps and then update them.
// oxlint-disable unicorn/prefer-spread -- Tests also exercise spread comparisons around Map values.

import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { FieldTable } from "../src/internal/field-table";
import { Dictionary } from "../src/persistent/dictionary";
import type { Rejected } from "../src/types/literal";

type Value = number | string | undefined;

const sameMap = (
  actual: ReadonlyMap<unknown, Value>,
  expected: ReadonlyMap<unknown, Value>,
  label: string,
  failures: string[]
): void => {
  if (actual.size !== expected.size) {
    failures.push(`${label}: map size expected ${expected.size}, got ${actual.size}`);

    return;
  }

  for (const [key, value] of expected) {
    if (!actual.has(key)) {
      failures.push(`${label}: missing key ${String(key)}`);
    } else if (!Object.is(actual.get(key), value)) {
      failures.push(
        `${label} key ${String(key)}: expected ${String(value)}, got ${String(actual.get(key))}`
      );
    }
  }
};

const compareEntries = (
  dictionary: Dictionary<unknown, Value>,
  expected: ReadonlyMap<unknown, Value>,
  label: string,
  failures: string[]
): void => {
  if (dictionary.size !== expected.size) {
    failures.push(`${label}: size expected ${expected.size}, got ${dictionary.size}`);
  }

  const entries = [...dictionary.entries()];
  const keys = [...dictionary.keys()];
  const values = [...dictionary.values()];

  if (entries.length !== expected.size) {
    failures.push(`${label}: entries length expected ${expected.size}, got ${entries.length}`);
  }

  if (keys.length !== expected.size) {
    failures.push(`${label}: keys length expected ${expected.size}, got ${keys.length}`);
  }

  if (values.length !== expected.size) {
    failures.push(`${label}: values length expected ${expected.size}, got ${values.length}`);
  }

  const fromEntries = new Map<unknown, Value>(entries);

  sameMap(fromEntries, expected, `${label} entries map`, failures);
  sameMap(dictionary.toMap(), expected, `${label} toMap`, failures);

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];

    if (entry === undefined) {
      failures.push(`${label}: missing entry at ${index}`);
      continue;
    }

    if (!Object.is(keys[index], entry[0])) {
      failures.push(`${label}: key at ${index} does not match entry`);
    }

    if (!Object.is(values[index], entry[1])) {
      failures.push(`${label}: value at ${index} does not match entry`);
    }
  }

  let iterated = 0;

  for (const [key, value] of dictionary) {
    const entry = entries[iterated];

    if (entry === undefined || !Object.is(entry[0], key) || !Object.is(entry[1], value)) {
      failures.push(`${label}: iterator entry ${iterated} mismatch`);
    }

    iterated += 1;
  }

  if (iterated !== expected.size) {
    failures.push(`${label}: iterator length expected ${expected.size}, got ${iterated}`);
  }

  for (const key of expected.keys()) {
    if (!dictionary.has(key)) {
      failures.push(`${label}: has(${String(key)}) false`);
    }

    if (!Object.is(dictionary.get(key), expected.get(key))) {
      failures.push(`${label}: get(${String(key)}) mismatch`);
    }
  }
};

const checkBoundarySize = (size: number, failures: string[]): void => {
  const pairs: (readonly [string, Value])[] = Array.from({ length: size }, (_, index) => [
    `k${index}`,
    index,
  ]);

  const model = new Map<string, Value>(pairs);
  const dictionary = Dictionary.from(pairs);

  compareEntries(dictionary, model, `size ${size} built`, failures);

  const firstKey = "k0";
  const lastKey = `k${size - 1}`;
  const middleKey = `k${Math.floor(size / 2)}`;

  if (dictionary.get("missing") !== undefined || dictionary.has("missing")) {
    failures.push(`size ${size}: missing key should be absent`);
  }

  if (size > 0) {
    for (const key of [firstKey, middleKey, lastKey]) {
      if (!Object.is(dictionary.get(key), model.get(key))) {
        failures.push(`size ${size}: get ${key} mismatch`);
      }

      if (!dictionary.has(key)) {
        failures.push(`size ${size}: has ${key} false`);
      }
    }

    const replaced = dictionary.set(firstKey, "changed");
    const replacedModel = new Map(model);

    replacedModel.set(firstKey, "changed");
    compareEntries(replaced, replacedModel, `size ${size} set existing`, failures);
    compareEntries(dictionary, model, `size ${size} original after set`, failures);

    const deleted = dictionary.delete(middleKey);
    const deletedModel = new Map(model);

    deletedModel.delete(middleKey);
    compareEntries(deleted, deletedModel, `size ${size} delete`, failures);
    compareEntries(dictionary, model, `size ${size} original after delete`, failures);

    const updated = dictionary.update(firstKey, (value) => `${String(value)}!`);
    const updatedModel = new Map(model);

    updatedModel.set(firstKey, `${String(model.get(firstKey))}!`);
    compareEntries(updated, updatedModel, `size ${size} update`, failures);

    const same = dictionary.set(firstKey, model.get(firstKey));

    if (same !== dictionary) {
      failures.push(`size ${size}: setting same value should return same instance`);
    }

    const absentDelete = dictionary.delete("absent");

    if (absentDelete !== dictionary) {
      failures.push(`size ${size}: deleting absent key should return same instance`);
    }
  }

  const added = dictionary.set("added", size);
  const addedModel = new Map(model);

  addedModel.set("added", size);
  compareEntries(added, addedModel, `size ${size} set new`, failures);
  compareEntries(dictionary, model, `size ${size} original after add`, failures);

  const updatedAbsent = dictionary.update("fresh", (value) => (value === undefined ? 1 : 2));

  if (updatedAbsent.get("fresh") !== 1) {
    failures.push(`size ${size}: update absent failed`);
  }

  const merged = dictionary.merge([
    ["merged", "value"],
    ["merged", "last"],
  ]);

  const mergedModel = new Map(model);

  mergedModel.set("merged", "last");
  compareEntries(merged, mergedModel, `size ${size} merge`, failures);
  compareEntries(dictionary, model, `size ${size} original after merge`, failures);
};

describe("dictionary", () => {
  it("matches maps at every boundary size and 33,000 entries", () => {
    const failures: string[] = [];
    const sizes = [0, 1, 31, 32, 33, 63, 64, 65, 1024, 1056, 1057, 33_000];

    for (const size of sizes) {
      checkBoundarySize(size, failures);
    }

    expect(failures).toStrictEqual([]);
  });

  it("keeps stored undefined and distinguishes it with has", () => {
    const dictionary = Dictionary.empty<string, number | undefined>()
      .set("stored", undefined)
      .set("other", 1);

    expect(dictionary.size).toBe(2);
    expect(dictionary.has("stored")).toBe(true);
    expect(dictionary.get("stored")).toBeUndefined();
    expect(dictionary.has("missing")).toBe(false);
    expect(dictionary.get("missing")).toBeUndefined();
    expect(dictionary.set("stored", undefined)).toBe(dictionary);
    expect(dictionary.delete("stored").has("stored")).toBe(false);
    expect(dictionary.update("stored", (value) => value ?? 7).get("stored")).toBe(7);

    const entries = [...dictionary.entries()];

    expect(entries).toStrictEqual([
      ["stored", undefined],
      ["other", 1],
    ]);
    expect(Object.is(dictionary.toMap().get("stored"), undefined)).toBe(true);
    expect(dictionary.toMap().has("stored")).toBe(true);
  });

  it("matches Map SameValueZero for NaN, -0, 0 and object identity", () => {
    const nan = Dictionary.empty<number, string>().set(Number.NaN, "nan");

    expect(nan.has(Number.NaN)).toBe(true);
    expect(nan.get(Number.NaN)).toBe("nan");
    expect(nan.set(Number.NaN, "nan")).toBe(nan);
    expect(nan.set(Number.NaN, "other").get(Number.NaN)).toBe("other");
    expect([...nan.keys()][0]).toBeNaN();

    const zero = Dictionary.empty<number, number>().set(-0, 1);

    expect(zero.has(0)).toBe(true);
    expect(zero.has(-0)).toBe(true);
    expect(zero.get(0)).toBe(1);

    const negativeZero = zero.set(0, -0);
    const positiveZero = negativeZero.set(0, 0);

    expect(negativeZero).not.toBe(zero);
    expect(Object.is(negativeZero.get(0), -0)).toBe(true);
    expect(positiveZero).not.toBe(negativeZero);
    expect(Object.is(positiveZero.get(0), 0)).toBe(true);
    expect(positiveZero.set(0, 0)).toBe(positiveZero);
    expect(Object.is(positiveZero.toMap().get(0), 0)).toBe(true);

    const first = { id: 1 };
    const second = { id: 1 };
    const objects = Dictionary.empty<object, string>().set(first, "first").set(second, "second");

    expect(objects.size).toBe(2);
    expect(objects.get(first)).toBe("first");
    expect(objects.get(second)).toBe("second");
    expect(objects.has({ id: 1 })).toBe(false);
    expect(objects.delete(first).has(first)).toBe(false);
    expect(objects.has(second)).toBe(true);
  });

  it("starts iteration at first insertion and documents deleted re-add order", () => {
    const base = Dictionary.empty<string, number>().set("a", 1).set("b", 2).set("c", 3);

    const changed = base.set("a", 10).delete("b").set("b", 20).set("d", 4);
    const keys = [...changed.keys()];

    expect(keys).toStrictEqual(["a", "b", "c", "d"]);
    expect([...base.keys()]).toStrictEqual(["a", "b", "c"]);
    expect([...base.values()]).toStrictEqual([1, 2, 3]);
    expect([...changed.values()]).toStrictEqual([10, 20, 3, 4]);
    expect(changed.get("b")).toBe(20);
  });

  it("branches additions and deletions from one old version", () => {
    const failures: string[] = [];

    const pairs: (readonly [string, Value])[] = Array.from({ length: 140 }, (_, index) => [
      `k${index}`,
      index,
    ]);

    const base = Dictionary.from(pairs);
    const baseModel = new Map<string, Value>(pairs);
    const left = base.set("shared", 1);
    const right = base.set("shared", 2);
    const leftNext = left.set("left", 3);
    const rightNext = right.set("right", 4);
    const baseAgain = base.set("shared", 5);
    const leftModel = new Map(baseModel);
    const rightModel = new Map(baseModel);
    const leftNextModel = new Map(baseModel);
    const rightNextModel = new Map(baseModel);
    const baseAgainModel = new Map(baseModel);

    leftModel.set("shared", 1);
    rightModel.set("shared", 2);
    leftNextModel.set("shared", 1);
    leftNextModel.set("left", 3);
    rightNextModel.set("shared", 2);
    rightNextModel.set("right", 4);
    baseAgainModel.set("shared", 5);

    compareEntries(base, baseModel, "base", failures);
    compareEntries(left, leftModel, "left", failures);
    compareEntries(right, rightModel, "right", failures);
    compareEntries(leftNext, leftNextModel, "left next", failures);
    compareEntries(rightNext, rightNextModel, "right next", failures);
    compareEntries(baseAgain, baseAgainModel, "base again", failures);

    const deleted = base.delete("k0");

    compareEntries(
      deleted,
      new Map([...baseModel].filter(([key]) => key !== "k0")),
      "deleted",
      failures
    );
    compareEntries(base, baseModel, "base after delete", failures);

    expect(failures).toStrictEqual([]);
  });

  it("matches Maps over a deterministic random version tree", () => {
    const failures: string[] = [];
    let seed = 123_456_789;

    const pick = (limit: number): number => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;

      return Math.floor((seed / 2_147_483_648) * limit);
    };

    const keyPool = Array.from({ length: 80 }, (_, index) => `k${index}`);

    const versions: {
      readonly dictionary: Dictionary<string, Value>;
      readonly model: Map<string, Value>;
    }[] = [];

    for (const size of [0, 1, 32, 33, 64, 140]) {
      const pairs: (readonly [string, Value])[] = Array.from({ length: size }, (_, index) => [
        `k${index}`,
        index,
      ]);

      versions.push({
        dictionary: Dictionary.from(pairs),
        model: new Map(pairs),
      });
    }

    let serial = 0;

    for (let step = 0; step < 420; step += 1) {
      const base = versions[pick(versions.length)];

      if (base === undefined) {
        break;
      }

      const key = keyPool[pick(keyPool.length)];

      if (key === undefined) {
        break;
      }

      const action = pick(7);

      if (action === 0) {
        const value = serial;

        serial += 1;

        const model = new Map(base.model);

        model.set(key, value);
        const dictionary = base.dictionary.set(key, value);

        versions.push({ dictionary, model });
        compareEntries(dictionary, model, `random ${step} set`, failures);
        compareEntries(base.dictionary, base.model, `random ${step} base`, failures);
      } else if (action === 1 || action === 2) {
        const model = new Map(base.model);

        model.delete(key);
        const dictionary = base.dictionary.delete(key);

        versions.push({ dictionary, model });
        compareEntries(dictionary, model, `random ${step} delete`, failures);
      } else if (action === 3) {
        const value = serial;

        serial += 1;

        const model = new Map(base.model);
        const current = base.model.get(key);

        model.set(key, typeof current === "number" ? current + value : value);

        const dictionary = base.dictionary.update(key, (old) =>
          typeof old === "number" ? old + value : value
        );

        versions.push({ dictionary, model });
        compareEntries(dictionary, model, `random ${step} update`, failures);
      } else if (action === 4) {
        const additionKey = keyPool[pick(keyPool.length)];
        const additionValue = serial;

        serial += 1;

        if (additionKey === undefined) {
          break;
        }

        const mergeValue = serial;

        serial += 1;
        const model = new Map(base.model);

        model.set(key, mergeValue);
        model.set(additionKey, additionValue);

        const dictionary = base.dictionary.merge([
          [key, mergeValue],
          [additionKey, additionValue],
        ]);

        versions.push({ dictionary, model });
        compareEntries(dictionary, model, `random ${step} merge`, failures);
      } else if (action === 5) {
        const model = new Map(base.model);

        model.delete(key);
        const dictionary = base.dictionary.delete(key);

        versions.push({ dictionary, model });
        compareEntries(dictionary, model, `random ${step} delete repeat`, failures);
      } else if (base.dictionary.has(key)) {
        if (!Object.is(base.dictionary.get(key), base.model.get(key))) {
          failures.push(`random ${step} get mismatch`);
        }
      } else if (base.dictionary.get(key) !== undefined) {
        failures.push(`random ${step} absent get should be undefined`);
      }
    }

    for (const version of versions) {
      compareEntries(version.dictionary, version.model, "random final", failures);
    }

    expect(versions.length).toBeGreaterThan(300);
    expect(failures).toStrictEqual([]);
  });

  it("adds and deletes 5,000 different keys and keeps old versions", () => {
    const failures: string[] = [];
    const empty = Dictionary.empty<string, number>();
    let current = empty;

    for (let index = 0; index < 5000; index += 1) {
      current = current.set(`k${index}`, index);
    }

    if (current.size !== 5000) {
      failures.push(`churn add size expected 5000, got ${current.size}`);
    }

    if (empty.size > 0) {
      failures.push("churn empty changed");
    }

    if (!Object.is(current.get("k0"), 0) || !Object.is(current.get("k4999"), 4999)) {
      failures.push("churn add lookup mismatch");
    }

    let thinned = current;

    for (let index = 0; index < 5000; index += 1) {
      thinned = thinned.delete(`k${index}`);
    }

    if (thinned.size > 0) {
      failures.push(`churn delete size expected 0, got ${thinned.size}`);
    }

    if (current.size !== 5000 || !Object.is(current.get("k2500"), 2500)) {
      failures.push("churn old version changed");
    }

    let churned = current;
    const expectedLive = 5000;

    for (let index = 5000; index < 10_000; index += 1) {
      churned = churned.set(`k${index}`, index).delete(`k${index - 5000}`);

      if (churned.size !== expectedLive) {
        failures.push(`churn replace size expected ${expectedLive}, got ${churned.size}`);
      }
    }

    if (churned.has("k0")) {
      failures.push("churn old key still visible");
    }

    if (!churned.has("k9999") || !churned.has("k5000")) {
      failures.push("churn new keys missing");
    }

    const reinserted = churned.set("k0", 12_345);

    if (reinserted.get("k0") !== 12_345 || reinserted.size !== 5001) {
      failures.push("churn reinsert mismatch");
    }

    expect(failures).toStrictEqual([]);
  });

  it("bounds the slot map an old version retains", () => {
    const empty = FieldTable.from<object, number>([]);

    const versions: { readonly table: FieldTable<object, number>; readonly count: number }[] = [
      { table: empty, count: 0 },
    ];

    let table = empty;
    const keys: object[] = [];

    for (let index = 0; index < 1100; index += 1) {
      const key = { index };

      keys.push(key);
      table = table.set(key, index);
      versions.push({ table, count: index + 1 });
    }

    const failures: string[] = [];

    for (const [index, version] of versions.entries()) {
      const retained = version.table.retainedSlots();
      const limit = Math.max(4 * version.count, 64);

      if (retained > limit) {
        failures.push(`version ${index} retained ${retained} slots for ${version.count} keys`);
      }

      if (version.table.size !== version.count) {
        failures.push(`version ${index} size ${version.table.size} != ${version.count}`);
      }
    }

    if (empty.retainedSlots() !== 0) {
      failures.push(`empty retained ${empty.retainedSlots()} slots`);
    }

    expect(keys).toHaveLength(1100);
    expect(failures).toStrictEqual([]);
  });

  it("branches deletions around the compaction limit and preserves old versions", () => {
    const failures: string[] = [];

    const pairs: (readonly [string, Value])[] = Array.from({ length: 100 }, (_, index) => [
      `k${index}`,
      index,
    ]);

    const base = Dictionary.from(pairs);
    const baseModel = new Map(pairs);
    let boundary = base;
    const boundaryModel = new Map(baseModel);

    for (let index = 0; index < 66; index += 1) {
      boundary = boundary.delete(`k${index}`);
      boundaryModel.delete(`k${index}`);
    }

    // 100 slots with 34 live entries is exactly twice the live count plus 32, so no compaction.
    compareEntries(boundary, boundaryModel, "boundary", failures);

    expect(boundary.size).toBe(34);

    const compactedLeft = boundary.delete("k66");
    const leftModel = new Map(boundaryModel);

    leftModel.delete("k66");

    const compactedRight = boundary.delete("k99");
    const rightModel = new Map(boundaryModel);

    rightModel.delete("k99");
    compareEntries(compactedLeft, leftModel, "compacted left", failures);
    compareEntries(compactedRight, rightModel, "compacted right", failures);
    compareEntries(boundary, boundaryModel, "boundary after branches", failures);
    compareEntries(base, baseModel, "base after branches", failures);

    const reinserted = compactedLeft.set("k0", 1000);
    const reinsertedModel = new Map(leftModel);

    reinsertedModel.set("k0", 1000);
    compareEntries(reinserted, reinsertedModel, "reinserted after compaction", failures);
    compareEntries(compactedLeft, leftModel, "compacted left after reinsert", failures);

    expect([...reinserted.keys()].at(-1)).toBe("k0");

    const readded = base.delete("k0").delete("k1").set("k0", 500);
    const readdedModel = new Map(baseModel);

    readdedModel.delete("k1");
    readdedModel.set("k0", 500);
    compareEntries(readded, readdedModel, "re-added before compaction", failures);

    expect([...readded.keys()][0]).toBe("k0");
    expect(failures).toStrictEqual([]);
  });

  it("bounds retained slots while deleting all 100,000 keys", () => {
    const failures: string[] = [];

    const pairs: (readonly [string, number])[] = Array.from({ length: 100 }, (_, index) => [
      `k${index}`,
      index,
    ]);

    const base = FieldTable.from(pairs);
    let boundary = base;

    for (let index = 0; index < 66; index += 1) {
      boundary = boundary.delete(`k${index}`);
    }

    expect(boundary.size).toBe(34);
    expect(boundary.retainedSlots()).toBe(100);

    const compacted = boundary.delete("k66");

    expect(compacted.size).toBe(33);
    expect(compacted.retainedSlots()).toBe(33);
    expect([...compacted.entries()].map(([key]) => key)).toStrictEqual(
      Array.from({ length: 33 }, (_, index) => `k${index + 67}`)
    );
    expect(boundary.size).toBe(34);
    expect(boundary.retainedSlots()).toBe(100);
    expect(base.size).toBe(100);
    expect(base.retainedSlots()).toBe(100);

    const largePairs: (readonly [string, number])[] = Array.from(
      { length: 100_000 },
      (_, index) => [`k${index}`, index]
    );

    let table = FieldTable.from(largePairs);

    for (let index = 0; index < 100_000; index += 1) {
      table = table.delete(`k${index}`);

      if (table.retainedSlots() > 2 * table.size + 32) {
        failures.push(`retained ${table.retainedSlots()} slots for ${table.size} live entries`);
      }
    }

    expect(table.size).toBe(0);
    expect(table.retainedSlots()).toBeLessThanOrEqual(32);
    expect([...table.entries()]).toStrictEqual([]);
    expect(failures).toStrictEqual([]);

    let dictionary = Dictionary.from<string, number>(largePairs);

    for (let index = 0; index < 100_000; index += 1) {
      dictionary = dictionary.delete(`k${index}`);
    }

    expect(dictionary.size).toBe(0);
    expect([...dictionary.entries()]).toStrictEqual([]);
  });

  it("returns lazy independent iterators and a mutable toMap copy", () => {
    const dictionary = Dictionary.from([
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ]);

    const first = dictionary.entries();
    const second = dictionary.entries();

    expect(first.next()).toStrictEqual({ done: false, value: ["a", 1] });
    expect([...second]).toStrictEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ]);
    expect(first.next()).toStrictEqual({ done: false, value: ["b", 2] });

    const map = dictionary.toMap();

    map.set("z", 9);
    map.delete("a");

    expect(dictionary.has("z")).toBe(false);
    expect(dictionary.has("a")).toBe(true);
    expect(dictionary.size).toBe(3);
  });
});

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any key.
const anyKey: any = "a";

type BrandedKey = string & { readonly brand?: "id" };

const brandedKey = (value: string): BrandedKey => value;
const stringValue = (value: string): string => value;
const dynamicKey = stringValue("a");

const narrowDictionary: Dictionary<"a", number> = Dictionary.empty<"a", number>();
const wideDictionary: Dictionary<string, number | string> = narrowDictionary;

export const checkNarrowing = (dictionary: Dictionary<"a", number>): void => {
  expectTypeOf(dictionary).toEqualTypeOf<Dictionary<"a", number>>();

  // @ts-expect-error -- a wide dictionary cannot narrow to one key
  const value: Dictionary<"a", number> = wideDictionary;

  expectTypeOf(value).toEqualTypeOf<Dictionary<"a", number>>();
};

const genericDictionary = <K, V>(dictionary: Dictionary<K, V>, key: K, value: V) =>
  dictionary.set(key, value);

const contextualDictionary: Dictionary<string, number> = Dictionary.empty();

const contextualFrom: Dictionary<string, number> = Dictionary.from([
  ["a", 1],
  ["b", 2],
]);

const defaultDictionary = Dictionary.empty();

describe("dictionary types", () => {
  it("keeps covariance and rejects unspecified defaults", () => {
    expectTypeOf(narrowDictionary).toEqualTypeOf<Dictionary<"a", number>>();
    expectTypeOf(wideDictionary).toEqualTypeOf<Dictionary<string, number | string>>();
    expectTypeOf(Dictionary.empty<string, number>()).toEqualTypeOf<Dictionary<string, number>>();
    expectTypeOf(Dictionary.from([["a", 1]])).toEqualTypeOf<Dictionary<string, number>>();
    expectTypeOf(contextualDictionary).toEqualTypeOf<Dictionary<string, number>>();
    expectTypeOf(contextualFrom).toEqualTypeOf<Dictionary<string, number>>();
    expectTypeOf(genericDictionary(narrowDictionary, "a", 2)).toEqualTypeOf<
      Dictionary<"a", number>
    >();
    expectTypeOf(defaultDictionary).toEqualTypeOf<Dictionary>();
    expectTypeOf<Parameters<typeof defaultDictionary.get>[0]>().toEqualTypeOf<
      Rejected<"Write the key type: Dictionary.empty<string, number>()">
    >();
    expectTypeOf<Parameters<typeof defaultDictionary.set>[1]>().toEqualTypeOf<
      Rejected<"Write the value type: Dictionary.empty<string, number>()">
    >();

    const withAny = Dictionary.from<string, number>([]).set(anyKey, 1);
    const withBrand = Dictionary.from<BrandedKey, number>([]).set(brandedKey("a"), 1);
    const withDynamic = Dictionary.from<string, number>([]).set(dynamicKey, 1);

    expectTypeOf(withAny.get("a")).toEqualTypeOf<number | undefined>();
    expectTypeOf(withBrand.get(brandedKey("a"))).toEqualTypeOf<number | undefined>();
    expectTypeOf(withDynamic.has(dynamicKey)).toEqualTypeOf<boolean>();
    expectTypeOf(withDynamic).toEqualTypeOf<Dictionary<string, number>>();

    // @ts-expect-error -- unspecified key type is rejected
    defaultDictionary.get("a");
    // @ts-expect-error -- unspecified value type is rejected
    defaultDictionary.set("a", 1);

    expect([
      contextualDictionary.size,
      contextualFrom.size,
      withAny.get("a"),
      withBrand.get(brandedKey("a")),
      withDynamic.has(dynamicKey),
    ]).toStrictEqual([0, 2, 1, 1, true]);
  });
});
