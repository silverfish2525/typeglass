// oxlint-disable vitest/no-conditional-in-test, eslint/max-depth -- The overflow table compares against a BigInt reference.

import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { KdTree } from "../src/persistent/kd-tree";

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

const squaredDistance = (left: readonly number[], right: readonly number[]): number =>
  left.reduce((sum, value, axis) => sum + (value - (right[axis] ?? 0)) ** 2, 0);

interface Reference {
  readonly index: number;
  readonly point: readonly number[];
  readonly value: string;
  readonly squared: number;
}

const readPoint = (point: readonly number[], axis: number): number => point[axis] ?? 0;

const sortReference = (items: readonly Reference[]): Reference[] =>
  [...items].toSorted((left, right) => left.squared - right.squared || left.index - right.index);

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any, so its effect on inference needs a test.
const loose = (value: readonly (readonly [readonly number[], string])[]): any => value;

const checkTrial = (
  tree: KdTree<readonly number[], string>,
  entries: readonly (readonly [readonly number[], string])[],
  dimensions: number,
  trial: number,
  random: () => number,
  mismatches: string[]
): void => {
  const count = entries.length;
  const query = Array.from({ length: dimensions }, () => randomInt(random, 21) - 10);

  const references: Reference[] = entries.map(([point, value], index) => ({
    index,
    point,
    value,
    squared: squaredDistance(point, query),
  }));

  const ordered = sortReference(references);
  const nearest = tree.nearest(query);
  const [best] = ordered;

  if (
    best === undefined ||
    nearest === undefined ||
    nearest[1] !== best.value ||
    Math.abs(nearest[2] ** 2 - best.squared) > 1e-6
  ) {
    mismatches.push(`nearest ${JSON.stringify({ dimensions, query, actual: nearest })}`);
  }

  for (const wanted of [0, 1, 3, count, count + 4]) {
    const actual = tree.nearestMany(query, wanted);
    const expected = ordered.slice(0, wanted);
    const keys = actual.map((hit) => `${hit[1]}:${hit[2].toFixed(6)}`).join(",");

    const wantedKeys = expected
      .map((hit) => `${hit.value}:${Math.sqrt(hit.squared).toFixed(6)}`)
      .join(",");

    if (keys !== wantedKeys || !Object.isFrozen(actual)) {
      mismatches.push(`nearestMany ${JSON.stringify({ dimensions, query, wanted, keys })}`);
    }
  }

  const radius = trial % 5 === 0 ? 0 : randomInt(random, 12);
  const within = tree.within(query, radius);
  const insideRadius = ordered.filter((hit) => hit.squared <= radius * radius);
  const withinKeys = within.map((hit) => hit[1]).join(",");
  const radiusKeys = insideRadius.map((hit) => hit.value).join(",");

  if (withinKeys !== radiusKeys || !Object.isFrozen(within)) {
    mismatches.push(`within ${JSON.stringify({ dimensions, query, radius, withinKeys })}`);
  }

  const low = Array.from({ length: dimensions }, () => randomInt(random, 21) - 10);
  const high = low.map((value) => value + randomInt(random, 12));
  const box = tree.inside(low, high);
  const boxExpected: (readonly [readonly number[], string])[] = [];

  for (const [point, value] of entries) {
    let contained = true;

    for (let axis = 0; axis < dimensions; axis += 1) {
      const coordinate = readPoint(point, axis);

      if (coordinate < readPoint(low, axis) || coordinate > readPoint(high, axis)) {
        contained = false;
      }
    }

    if (contained) {
      boxExpected.push([point, value]);
    }
  }

  const boxKeys = box.map(([point, value]) => `${JSON.stringify(point)}:${value}`).join(",");

  const boxWanted = boxExpected
    .map(([point, value]) => `${JSON.stringify(point)}:${value}`)
    .join(",");

  if (boxKeys !== boxWanted || !Object.isFrozen(box)) {
    mismatches.push(`inside ${JSON.stringify({ dimensions, low, high, boxKeys })}`);
  }
};

const runRandomModel = (): string[] => {
  const mismatches: string[] = [];
  const random = createRandom(20_271_301);

  for (const dimensions of [1, 2, 3, 4]) {
    const count = 5 + randomInt(random, 25);
    const entries: (readonly [readonly number[], string])[] = [];

    for (let index = 0; index < count; index += 1) {
      const point = Array.from({ length: dimensions }, () => randomInt(random, 21) - 10);
      entries.push([point, `v${String(index)}`]);
    }

    const tree = KdTree.from(entries);

    for (let trial = 0; trial < 20; trial += 1) {
      checkTrial(tree, entries, dimensions, trial, random, mismatches);
    }
  }

  return mismatches;
};

const typeTree = KdTree.from([[[1, 2], "a"]]);

const invalidEntries = () =>
  // @ts-expect-error -- Points must have the same number of coordinates.
  KdTree.from([
    [[1, 2], "a"],
    [[3], "b"],
  ]);

// @ts-expect-error -- Query point length must match the tree point length.
const invalidQuery = () => typeTree.nearest([1, 2, 3]);

// @ts-expect-error -- Box boundaries must match the tree point length.
const invalidBox = () => typeTree.inside([0, 0], [1]);

describe("kdTree", () => {
  it("handles empty, single, duplicate, collinear and multidirectional points", () => {
    const empty = KdTree.from([]);

    expect(empty.size).toBe(0);
    expect(empty.nearest([1, 2])).toBeUndefined();
    expect(empty.nearestMany([1, 2], 2)).toStrictEqual([]);
    expect(empty.within([1, 2], 5)).toStrictEqual([]);
    expect(empty.inside([0, 0], [1, 1])).toStrictEqual([]);

    const singlePoint: readonly [number, number] = [3, 4];
    const single = KdTree.from([[singlePoint, "one"]] as const);

    expect(single.nearest([0, 0])[1]).toBe("one");
    expect(single.nearest([0, 0])[2]).toBe(5);
    expect(single.nearestMany([0, 0], 5)[0]?.[0]).toStrictEqual([3, 4]);
    expect(single.within([0, 0], 5)).toHaveLength(1);
    expect(single.within([0, 0], 5)[0]?.[2]).toBe(5);
    expect(single.within([0, 0], 4.999)).toHaveLength(0);
    expect(single.inside([3, 4], [3, 4])[0]?.[0]).toBe(singlePoint);
    expect(single.inside([0, 0], [2, 2])).toStrictEqual([]);

    const duplicates = KdTree.from([
      [[1, 1], "a"],
      [[1, 1], "b"],
      [[1, 1], "c"],
    ]);

    const many = duplicates.nearestMany([1, 1], 5);

    expect(many.map((hit) => hit[1])).toStrictEqual(["a", "b", "c"]);
    expect(duplicates.nearest([1, 1])[1]).toBe("a");
    expect(duplicates.within([1, 1], 0).map((hit) => hit[1])).toStrictEqual(["a", "b", "c"]);
    expect(duplicates.inside([1, 1], [1, 1]).map((hit) => hit[1])).toStrictEqual(["a", "b", "c"]);

    const line = KdTree.from(
      Array.from({ length: 30 }, (_value, index) => [[index, 0], `p${String(index)}`] as const)
    );

    expect(line.nearest([15, 4])?.[1]).toBe("p15");
    expect(line.nearestMany([15, 4], 3).map((hit) => hit[1])).toStrictEqual(["p15", "p14", "p16"]);
    expect(line.within([15, 0], 2).map((hit) => hit[1])).toStrictEqual([
      "p15",
      "p14",
      "p16",
      "p13",
      "p17",
    ]);
    expect(line.inside([10, -1], [12, 1]).map((hit) => hit[1])).toStrictEqual([
      "p10",
      "p11",
      "p12",
    ]);
    expect([...line].map(([, value]) => value)).toStrictEqual(
      Array.from({ length: 30 }, (_value, index) => `p${String(index)}`)
    );
    expect(line.size).toBe(30);
  });

  it("validates coordinates, counts, radii and boxes", () => {
    const bad: (readonly [readonly number[], string])[] = [
      [[1, 2], "a"],
      [[1], "b"],
    ];

    expect(() => KdTree.from(bad)).toThrow(RangeError);
    expect(() => KdTree.from([[[], "a"]] as const)).toThrow(RangeError);
    expect(() => KdTree.from([[[Number.NaN], "a"]] as const)).toThrow(RangeError);
    expect(() => KdTree.from([[[Number.POSITIVE_INFINITY], "a"]] as const)).toThrow(RangeError);
    expect(() => {
      Reflect.construct(KdTree, []);
    }).toThrow(TypeError);

    const tree = KdTree.from([[[1, 2], "a"]]);

    // @ts-expect-error -- A dynamic wrong-length query must be checked at run time.
    expect(() => tree.nearest([1])).toThrow(RangeError);
    expect(() => tree.nearest([Number.NaN, 1])).toThrow(RangeError);
    expect(() => tree.nearestMany([1, 2], -1)).toThrow(RangeError);
    expect(() => tree.nearestMany([1, 2], 1.5)).toThrow(RangeError);
    expect(() => tree.within([1, 2], -1)).toThrow(RangeError);
    expect(() => tree.within([1, 2], Number.NaN)).toThrow(RangeError);
    // @ts-expect-error -- An empty query point must be checked at run time.
    expect(() => tree.within([], 1)).toThrow(RangeError);
    // @ts-expect-error -- A dynamic wrong-length box must be checked at run time.
    expect(() => tree.inside([1, 2], [1])).toThrow(RangeError);
    expect(() => tree.inside([2, 0], [1, 0])).toThrow(RangeError);
    expect(tree.within([1, 2], Number.POSITIVE_INFINITY)).toHaveLength(1);
    expect(tree.nearestMany([1, 2], 0)).toStrictEqual([]);
  });

  it("matches a full scan for random points in one to four dimensions", () => {
    expect(runRandomModel()).toStrictEqual([]);
  });

  it("searches a coordinate copy, returns original points and keeps extreme distances finite", () => {
    const original = [0];

    const tree = KdTree.from([
      [original, "A"],
      [[5], "B"],
    ]);

    original[0] = 10;
    const hit = tree.nearest([0]);

    expect(hit[1]).toBe("A");
    expect(hit[2]).toBe(0);
    expect(hit[0]).toBe(original);

    const scaled = KdTree.from([
      [[2e180], "far"],
      [[1e180], "near"],
    ]);

    const near = scaled.nearest([0]);

    expect(near[1]).toBe("near");
    expect(Number.isFinite(near[2])).toBe(true);
    expect(near[2]).toBeGreaterThan(0);

    const hits = scaled.nearestMany([0], 2);

    expect(hits.map((item) => item[1])).toStrictEqual(["near", "far"]);
    expect(hits.every((item) => Number.isFinite(item[2]))).toBe(true);

    const tiny = KdTree.from([
      [[0], "zero"],
      [[1e-200], "tiny"],
    ]);

    const tinyHits = tiny.nearestMany([1e-200], 2);

    expect(tinyHits[0]?.[1]).toBe("tiny");
    expect(tinyHits[1]?.[2]).toBeGreaterThan(0);
    expect(tinyHits[1]?.[2]).toBeLessThan(2e-200);
    expect(tiny.within([1e-200], 5e-201).map((item) => item[1])).toStrictEqual(["tiny"]);

    const pruned = KdTree.from([
      [[2e180], "far"],
      [[1e180], "near"],
      [[-2e180], "neg"],
    ]);

    expect(pruned.within([0], 1.5e180).map((item) => item[1])).toStrictEqual(["near"]);
    expect(pruned.within([0], 3e180).map((item) => item[1])).toStrictEqual(["near", "far", "neg"]);
  });

  it("keeps literal point and value types, and rejects mixed lengths", () => {
    const tree = KdTree.from([[[1, 2], "a"]]);

    expectTypeOf(tree).toEqualTypeOf<KdTree<readonly [number, number], string, true>>();
    expectTypeOf(tree.nearest([1, 2])).toEqualTypeOf<
      readonly [readonly [number, number], string, number]
    >();
    expectTypeOf(tree.nearestMany([1, 2], 2)).toEqualTypeOf<
      readonly (readonly [readonly [number, number], string, number])[]
    >();
    expectTypeOf(tree.inside([0, 0], [1, 1])).toEqualTypeOf<
      readonly (readonly [readonly [number, number], string])[]
    >();

    const entries: (readonly [readonly [number, number], string])[] = [[[1, 2], "a"]];
    const mutableEntries = KdTree.from(entries);

    const iterable = KdTree.from(
      new Set<readonly [readonly [number, number], string]>([[[1, 2], "a"]])
    );

    const dynamicEntries: (readonly [number[], string])[] = [[[1, 2], "a"]];
    const dynamic = KdTree.from(dynamicEntries);
    const looseTree = KdTree.from(loose([[[1, 2], "a"]]));

    expectTypeOf(mutableEntries).toEqualTypeOf<KdTree<readonly [number, number], string>>();
    expectTypeOf(mutableEntries.nearest([1, 2])).toEqualTypeOf<
      readonly [readonly [number, number], string, number] | undefined
    >();
    expectTypeOf(iterable.nearest([1, 2])).toEqualTypeOf<
      readonly [readonly [number, number], string, number] | undefined
    >();
    expectTypeOf(dynamic).toEqualTypeOf<KdTree<readonly number[], string>>();
    expectTypeOf(dynamic.nearest([1, 2])).toEqualTypeOf<
      readonly [readonly number[], string, number] | undefined
    >();
    expectTypeOf(looseTree.nearest([1, 2])).toEqualTypeOf<
      readonly [readonly number[], unknown, number] | undefined
    >();

    expect([invalidEntries, invalidQuery, invalidBox]).toHaveLength(3);
  });
});

describe("kdTree mutable tuple inputs", () => {
  it("does not promise a guaranteed hit after a mutable tuple can shrink", () => {
    const mutable: [[[number], string]] = [[[1], "one"]];
    const unpopped = KdTree.from(mutable);

    expectTypeOf(unpopped.nearest([1])).toEqualTypeOf<
      readonly [readonly number[], string, number] | undefined
    >();

    expect(unpopped.nearest([1])?.[1]).toBe("one");

    // @ts-expect-error -- a mutable tuple may already be empty
    const promisedBeforePop: readonly [readonly [number], string, number] = unpopped.nearest([1]);

    expect(promisedBeforePop[1]).toBe("one");

    mutable.pop();

    const popped = KdTree.from(mutable);

    // @ts-expect-error -- the popped tuple is empty
    const kdHit: readonly [readonly [number], string, number] = popped.nearest([1]);

    expect(kdHit).toBeUndefined();
    expect(popped.nearest([1])).toBeUndefined();

    expectTypeOf(popped.nearest([1])).toEqualTypeOf<
      readonly [readonly number[], string, number] | undefined
    >();

    const readonlyTuple: readonly [readonly [readonly [number], string]] = [[[1], "one"]];
    const exact = KdTree.from(readonlyTuple);

    expectTypeOf(exact.nearest([1])).toEqualTypeOf<readonly [readonly [number], string, number]>();

    const hit: readonly [readonly [number], string, number] = exact.nearest([1]);

    expect(hit[1]).toBe("one");
    expect(hit[2]).toBe(0);
  });

  it("widens mutable point tuples from iterable producers and unions", () => {
    const point: [number, number] = [0, 1];
    point.pop();

    const fromMap = KdTree.from(new Map([[point, "point"]] as const));

    expectTypeOf(fromMap).toEqualTypeOf<KdTree<readonly number[], string>>();
    expectTypeOf(fromMap.nearest([0])).toEqualTypeOf<
      readonly [readonly number[], string, number] | undefined
    >();

    const [hit] = [...fromMap];
    const [pointAtHit] = hit ?? [];
    const [, second] = pointAtHit ?? [];

    expectTypeOf(pointAtHit).toEqualTypeOf<readonly number[] | undefined>();
    expectTypeOf(second).toEqualTypeOf<number | undefined>();

    // @ts-expect-error -- the mutable tuple may have been shortened before construction
    const narrowedSecond: number = second;

    expect([second, narrowedSecond]).toStrictEqual([undefined, undefined]);

    const produced: readonly [[number, number], string] = [[1, 2], "generated"];

    const fromGenerator = KdTree.from(
      (function* () {
        yield produced;
      })()
    );

    expectTypeOf(fromGenerator).toEqualTypeOf<KdTree<readonly number[], string>>();
    expectTypeOf(fromGenerator.size).toEqualTypeOf<number>();

    const unionPoint: readonly [number, number] | [number, number] = [1, 2];

    const unionMap = new Map<readonly [number, number] | [number, number], string>([
      [unionPoint, "union"],
    ]);

    const fromUnion = KdTree.from(unionMap);

    expectTypeOf(fromUnion).toEqualTypeOf<KdTree<readonly number[], string>>();
    expectTypeOf(fromUnion.nearest([1, 2])).toEqualTypeOf<
      readonly [readonly number[], string, number] | undefined
    >();

    const readonlyPoint = [3, 4] as const;
    const fromReadonly = KdTree.from(new Map([[readonlyPoint, "fixed"]] as const));

    expectTypeOf(fromReadonly).toEqualTypeOf<KdTree<readonly [number, number], string>>();
    expectTypeOf(fromReadonly.nearest([3, 4])).toEqualTypeOf<
      readonly [readonly [number, number], string, number] | undefined
    >();

    expect([fromMap.size, fromGenerator.size, fromUnion.size, fromReadonly.size]).toStrictEqual([
      1, 1, 1, 1,
    ]);
  });
});

const maxDistanceSquared = BigInt(Number.MAX_VALUE) ** 2n;

const exactOrder = (
  entries: readonly (readonly [readonly number[], string])[],
  query: readonly number[]
): { readonly index: number; readonly value: string; readonly squared: bigint }[] =>
  entries
    .map(([point, value], index) => {
      let squared = 0n;

      for (let axis = 0; axis < query.length; axis += 1) {
        const difference = BigInt(readPoint(point, axis)) - BigInt(query[axis] ?? 0);

        squared += difference * difference;
      }

      return { index, value, squared };
    })
    .toSorted((left, right) => {
      if (left.squared !== right.squared) {
        return left.squared < right.squared ? -1 : 1;
      }

      return left.index - right.index;
    });

const overflowEntries = (dimensions: number): (readonly [readonly number[], string])[] => {
  const values = [1.7e308, 1e308, 9e307, 1.5e308, -1.7e308, -1e308, -9e307, -1.5e308];
  const entries: (readonly [readonly number[], string])[] = [];
  let state = 123_456_789 + dimensions;

  const next = (): number => {
    state = (state * 48_271) % 2_147_483_647;

    return state;
  };

  for (let index = 0; index < 12; index += 1) {
    const point = Array.from({ length: dimensions }, () => values[next() % values.length] ?? 0);

    entries.push([point, `p${String(index)}`]);
  }

  entries.push([[...(entries[0]?.[0] ?? [])], "tie"]);

  return entries;
};

const hitKeys = (hits: readonly (readonly [readonly number[], string, number])[]): string =>
  hits
    .map(([, value, distance]) => `${value}:${Object.is(distance, -0) ? "-0" : String(distance)}`)
    .join(",");

describe("kdTree overflow ranking", () => {
  it("matches exact BigInt ordering with overflow and ties in 1, 2, 3 and 8 dimensions", () => {
    const failures: string[] = [];

    for (const dimensions of [1, 2, 3, 8]) {
      const entries = overflowEntries(dimensions);
      const tree = KdTree.from(entries);

      const queries = [
        Array.from({ length: dimensions }, () => -1.7e308),
        Array.from({ length: dimensions }, () => 1.7e308),
        Array.from({ length: dimensions }, () => 0),
        Array.from({ length: dimensions }, (_value, axis) => (axis % 2 === 0 ? -1.7e308 : 1.7e308)),
      ];

      for (const query of queries) {
        const expected = exactOrder(entries, query);
        const nearest = tree.nearest(query);

        if (nearest?.[1] !== expected[0]?.value) {
          failures.push(
            `nearest dimensions ${dimensions} query ${JSON.stringify(query)}: ${nearest?.[1]} != ${expected[0]?.value}`
          );
        }

        for (const count of [1, 3, 5, entries.length - 1, entries.length + 2]) {
          const actual = tree.nearestMany(query, count);
          const wanted = expected.slice(0, Math.min(count, entries.length));
          const actualValues = actual.map((hit) => hit[1]).join(",");
          const wantedValues = wanted.map((hit) => hit.value).join(",");

          if (actualValues !== wantedValues) {
            failures.push(
              `nearestMany dimensions ${dimensions} count ${count} query ${JSON.stringify(query)}: ${actualValues} != ${wantedValues}`
            );
          }

          for (const [index, hit] of actual.entries()) {
            const reference = wanted[index];

            if (reference === undefined) {
              continue;
            }

            if (reference.squared > maxDistanceSquared) {
              if (hit[2] !== Number.POSITIVE_INFINITY) {
                failures.push(
                  `expected Infinity dimensions ${dimensions} value ${reference.value}: ${hit[2]}`
                );
              }
            } else if (!Number.isFinite(hit[2])) {
              failures.push(
                `expected finite dimensions ${dimensions} value ${reference.value}: ${hit[2]}`
              );
            }

            if (reference.squared === 0n && hit[2] !== 0) {
              failures.push(`expected zero dimensions ${dimensions} value ${reference.value}`);
            }
          }
        }

        const all = tree.nearestMany(query, entries.length + 3);
        const within = tree.within(query, Number.POSITIVE_INFINITY);

        if (hitKeys(all) !== hitKeys(within)) {
          failures.push(
            `within disagrees dimensions ${dimensions} query ${JSON.stringify(query)}: ${hitKeys(within)} != ${hitKeys(all)}`
          );
        }
      }
    }

    expect(failures).toStrictEqual([]);
  });

  it("ranks overflowing distances on opposite signs", () => {
    const tree = KdTree.from([
      [[-1.7e308], "far"],
      [[-1e308], "near"],
      [[1.7e308], "same"],
    ]);

    expect(tree.nearest([1.7e308]).slice(1)).toStrictEqual(["same", 0]);
    expect(tree.nearest([0])[1]).toBe("near");
    expect(tree.nearest([0])[2]).toBe(1e308);
    expect(tree.nearestMany([1.7e308], 3).map((hit) => hit[1])).toStrictEqual([
      "same",
      "near",
      "far",
    ]);
    expect(tree.within([1.7e308], Number.POSITIVE_INFINITY).map((hit) => hit[1])).toStrictEqual([
      "same",
      "near",
      "far",
    ]);

    const overflow = KdTree.from([
      [[-1.7e308], "far"],
      [[-1e308], "near"],
    ]);

    expect(overflow.nearest([1.7e308])[1]).toBe("near");
    expect(overflow.nearest([1.7e308])[2]).toBe(Number.POSITIVE_INFINITY);
  });

  it("reports only the overflow hit as Infinity for the audit probe", () => {
    const tree = KdTree.from([
      [[-1.7e308], "far"],
      [[-1e308], "near"],
    ]);

    const nearest = tree.nearest([1.7e308]);

    expect(nearest[1]).toBe("near");
    expect(nearest[2]).toBe(Number.POSITIVE_INFINITY);
    expect(tree.nearestMany([1.7e308], 2).map((hit) => hit[1])).toStrictEqual(["near", "far"]);
    expect(tree.within([1.7e308], Number.POSITIVE_INFINITY).map((hit) => hit[1])).toStrictEqual([
      "near",
      "far",
    ]);

    const single = KdTree.from([[[-1.7e308], "only"]]);

    expect(single.nearest([1.7e308])[2]).toBe(Number.POSITIVE_INFINITY);
  });
});
