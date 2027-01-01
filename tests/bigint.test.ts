import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { compareBigInts, compareNumbers, reverseOrder } from "../src/comparator";
import type { NaturalComparator } from "../src/comparator";
import { Heap } from "../src/persistent/heap";
import { OrderedSet } from "../src/persistent/ordered-set";

const longA =
  1_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000n;

const longB =
  1_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_001n;

const longNegative =
  -9_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999_999n;

const hugeA =
  100_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000n;

const hugeB =
  100_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_000_001n;

const unionValue = (pick: boolean): 1n | 2n => (pick ? 1n : 2n);

const wideValue = (): bigint => 7n;

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any.
const anyValue: any = 1n;

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any.
const anyNumber: any = 1;

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any.
const anyText: any = "x";

type AnyValue = typeof anyValue;

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any.
declare const declaredAny: any;

declare const declaredBigInt: 1n;

declare const declaredNumber: 1;

declare const declaredText: "x";

export const declaredOverloadChecks = (): void => {
  expectTypeOf(OrderedSet.of(declaredBigInt, declaredAny)).toEqualTypeOf<
    OrderedSet<bigint, readonly AnyValue[], "ascending">
  >();
  expectTypeOf(OrderedSet.of(declaredAny, declaredBigInt)).toEqualTypeOf<
    OrderedSet<bigint, readonly AnyValue[], "ascending">
  >();
  expectTypeOf(OrderedSet.of(declaredAny, declaredNumber)).toEqualTypeOf<
    OrderedSet<number, readonly AnyValue[], "ascending">
  >();
  expectTypeOf(OrderedSet.of(declaredNumber, declaredAny)).toEqualTypeOf<
    OrderedSet<number, readonly AnyValue[], "ascending">
  >();
  expectTypeOf(OrderedSet.of(declaredAny)).toEqualTypeOf<
    OrderedSet<string, readonly AnyValue[], "ascending">
  >();
  expectTypeOf(Heap.of(declaredBigInt, declaredAny)).toEqualTypeOf<
    Heap<bigint, true, readonly [AnyValue, AnyValue], "ascending">
  >();
  expectTypeOf(Heap.of(declaredAny, declaredBigInt)).toEqualTypeOf<
    Heap<bigint, true, readonly [AnyValue, AnyValue], "ascending">
  >();
  expectTypeOf(Heap.of(declaredAny, declaredNumber)).toEqualTypeOf<
    Heap<number, true, readonly [AnyValue, AnyValue], "ascending">
  >();
  expectTypeOf(Heap.of(declaredNumber, declaredAny)).toEqualTypeOf<
    Heap<number, true, readonly [AnyValue, AnyValue], "ascending">
  >();
  expectTypeOf(Heap.of(declaredAny, declaredText)).toEqualTypeOf<
    Heap<string, true, readonly [AnyValue, AnyValue], "ascending">
  >();
};

const numberSpread: number[] = [3, 1, 2];
const readonlyNumberSpread: readonly number[] = [3, 1, 2];
const bigintSpread: bigint[] = [3n, 1n, 2n];
const readonlyBigintSpread: readonly bigint[] = [3n, 1n, 2n];
const emptyNumberSpread: number[] = [];
const emptyBigintSpread: bigint[] = [];
const stringSpread: string[] = ["b", "a"];

const fromNumberGeneric = <T extends readonly number[]>(values: T) => OrderedSet.of(...values);

export const rejected = (): void => {
  // @ts-expect-error -- mixed number and bigint values
  OrderedSet.of(1n, 2);
  // @ts-expect-error -- mixed bigint and string values
  OrderedSet.of(1n, "a");
  // @ts-expect-error -- mixed bigint and number values
  Heap.of(1n, 2);
  // @ts-expect-error -- mixed bigint and string values
  Heap.of(1n, "a");
  // @ts-expect-error -- sets with different element types do not combine
  OrderedSet.of(1, 2).union(OrderedSet.of(1n, 2n));
  // @ts-expect-error -- sets with different element types do not combine
  OrderedSet.of(1n, 2n).intersection(OrderedSet.of(1, 2));
  // @ts-expect-error -- sets with different element types do not combine
  OrderedSet.of(1, 2).difference(OrderedSet.of(1n, 2n));
  // @ts-expect-error -- a number set does not hold a bigint
  OrderedSet.of(1, 2).has(1n);
  // @ts-expect-error -- a bigint set does not hold a number
  OrderedSet.of(1n, 2n).has(1);
  // @ts-expect-error -- the comparator expects bigints
  OrderedSet.from([1n, 2n], compareNumbers);
  // @ts-expect-error -- the comparator expects bigints
  Heap.from([1n, 2n], compareNumbers);
  // @ts-expect-error -- mixed input for a bigint comparator
  OrderedSet.from([1n, 2], compareBigInts);
  // @ts-expect-error -- mixed input for a bigint comparator
  Heap.from([1n, 2], compareBigInts);
  // @ts-expect-error -- the comparator expects numbers
  OrderedSet.from([1, 2], compareBigInts);
  // @ts-expect-error -- the comparator expects numbers
  Heap.from([1, 2], compareBigInts);
  // @ts-expect-error -- string spreads are refused by OrderedSet.of
  OrderedSet.of(...stringSpread);
  // @ts-expect-error -- Heap.of needs fixed nonempty literal arguments
  Heap.of(...numberSpread);
  // @ts-expect-error -- Heap.of needs fixed nonempty literal arguments
  Heap.of(...readonlyNumberSpread);
  // @ts-expect-error -- Heap.of needs fixed nonempty literal arguments
  Heap.of(...bigintSpread);
  // @ts-expect-error -- Heap.of needs fixed nonempty literal arguments
  Heap.of(...readonlyBigintSpread);
  // @ts-expect-error -- Heap.of needs fixed nonempty literal arguments
  Heap.of(...stringSpread);
};

export const neverValue = (value: never): void => {
  expectTypeOf(OrderedSet.of(value).toArray()).not.toEqualTypeOf<readonly [1n]>();
  expectTypeOf(Heap.of(value).peek()).not.toEqualTypeOf<1n>();
};

describe("bigint ordered collections", () => {
  it("provides an ascending natural comparator and reverse order", () => {
    expectTypeOf(compareBigInts).toEqualTypeOf<NaturalComparator<bigint, "ascending">>();

    expect(compareBigInts).not.toBe(compareNumbers);
    expect([compareBigInts(-3n, 2n), compareBigInts(2n, 2n), compareBigInts(3n, 2n)]).toStrictEqual(
      [-1, 0, 1]
    );

    const descending = reverseOrder(compareBigInts);

    expectTypeOf(descending).toEqualTypeOf<NaturalComparator<bigint, "descending">>();

    expect([descending(-3n, 2n), descending(2n, 2n), descending(3n, 2n)]).toStrictEqual([1, 0, -1]);
  });

  it("infers exact sets and heaps from bigint literals", () => {
    const set = OrderedSet.of(3n, 1n, 2n, 1n);

    expectTypeOf(set).toEqualTypeOf<OrderedSet<bigint, readonly [1n, 2n, 3n], "ascending">>();
    expectTypeOf(set.toArray()).toEqualTypeOf<readonly [1n, 2n, 3n]>();
    expectTypeOf(set.size).toEqualTypeOf<3>();
    expectTypeOf(set.at(0)).toEqualTypeOf<1n>();
    expectTypeOf(set.at(-1)).toEqualTypeOf<3n>();
    expectTypeOf(set.first()).toEqualTypeOf<1n>();
    expectTypeOf(set.last()).toEqualTypeOf<3n>();
    expectTypeOf(set.has(1n)).toEqualTypeOf<true>();
    expectTypeOf(set.has(4n)).toEqualTypeOf<false>();
    expectTypeOf(set.has(wideValue())).toEqualTypeOf<boolean>();

    expect(set.toArray()).toStrictEqual([1n, 2n, 3n]);
    expect([set.size, set.at(0), set.at(-1), set.first(), set.last()]).toStrictEqual([
      3,
      1n,
      3n,
      1n,
      3n,
    ]);
    expect([set.has(1n), set.has(4n)]).toStrictEqual([true, false]);
    expect([set.lowerBound(2n), set.upperBound(2n), set.floor(2n), set.lower(2n)]).toStrictEqual([
      2n,
      3n,
      2n,
      1n,
    ]);

    const heap = Heap.of(3n, 1n, 2n);

    expectTypeOf(heap).toEqualTypeOf<Heap<bigint, true, readonly [1n, 2n, 3n], "ascending">>();
    expectTypeOf(heap.peek()).toEqualTypeOf<1n>();
    expectTypeOf(heap.size).toEqualTypeOf<3>();

    const [smallest, rest] = heap.pop();

    expectTypeOf(smallest).toEqualTypeOf<1n>();
    expectTypeOf(rest.peek()).toEqualTypeOf<2n>();
    expectTypeOf(rest.push(-5n).peek()).toEqualTypeOf<-5n>();

    expect([smallest, rest.peek(), heap.peek(), rest.push(-5n).peek()]).toStrictEqual([
      1n,
      2n,
      1n,
      -5n,
    ]);
  });

  it("builds exact from results with compareBigInts and reverseOrder", () => {
    const ascending = OrderedSet.from([3n, 1n, 2n, 1n], compareBigInts);

    expectTypeOf(ascending).toEqualTypeOf<OrderedSet<bigint, readonly [1n, 2n, 3n], "ascending">>();

    expect(ascending.toArray()).toStrictEqual([1n, 2n, 3n]);

    const descending = OrderedSet.from([3n, 1n, 2n, 1n], reverseOrder(compareBigInts));

    expectTypeOf(descending).toEqualTypeOf<
      OrderedSet<bigint, readonly [3n, 2n, 1n], "descending">
    >();

    expect(descending.toArray()).toStrictEqual([3n, 2n, 1n]);

    const reversedInput = OrderedSet.from([1n, 2n, 3n], reverseOrder(compareBigInts));

    expectTypeOf(reversedInput).toEqualTypeOf<
      OrderedSet<bigint, readonly [3n, 2n, 1n], "descending">
    >();

    expect(reversedInput.toArray()).toStrictEqual([3n, 2n, 1n]);

    expectTypeOf(reversedInput.at(0)).toEqualTypeOf<3n>();

    const heap = Heap.from([3n, 1n, 2n], compareBigInts);

    expectTypeOf(heap).toEqualTypeOf<Heap<bigint, true, readonly [1n, 2n, 3n], "ascending">>();
    expectTypeOf(heap.peek()).toEqualTypeOf<1n>();

    expect(heap.peek()).toBe(1n);

    const reversedHeap = Heap.from([1n, 2n, 3n], reverseOrder(compareBigInts));

    expectTypeOf(reversedHeap).toEqualTypeOf<
      Heap<bigint, true, readonly [3n, 2n, 1n], "descending">
    >();
    expectTypeOf(reversedHeap.peek()).toEqualTypeOf<3n>();

    expect(reversedHeap.peek()).toBe(3n);

    const emptySet = OrderedSet.empty(compareBigInts).add(3n).add(1n);

    expectTypeOf(emptySet.toArray()).toEqualTypeOf<readonly [1n, 3n]>();

    expect(emptySet.toArray()).toStrictEqual([1n, 3n]);

    const emptyHeap = Heap.empty(compareBigInts).push(3n).push(1n);

    expectTypeOf(emptyHeap.peek()).toEqualTypeOf<1n>();

    expect(emptyHeap.peek()).toBe(1n);
  });

  it("keeps set algebra and updates exact", () => {
    const left = OrderedSet.of(3n, 1n, 2n, -4n);
    const right = OrderedSet.of(1n, 4n, -4n);

    expectTypeOf(left.union(right).toArray()).toEqualTypeOf<readonly [-4n, 1n, 2n, 3n, 4n]>();
    expectTypeOf(left.intersection(right).toArray()).toEqualTypeOf<readonly [-4n, 1n]>();
    expectTypeOf(left.difference(right).toArray()).toEqualTypeOf<readonly [2n, 3n]>();
    expectTypeOf(left.add(0n).delete(3n).toArray()).toEqualTypeOf<readonly [-4n, 0n, 1n, 2n]>();

    expect(left.union(right).toArray()).toStrictEqual([-4n, 1n, 2n, 3n, 4n]);
    expect(left.intersection(right).toArray()).toStrictEqual([-4n, 1n]);
    expect(left.difference(right).toArray()).toStrictEqual([2n, 3n]);
    expect(left.add(0n).delete(3n).toArray()).toStrictEqual([-4n, 0n, 1n, 2n]);
    expect([...left]).toStrictEqual([-4n, 1n, 2n, 3n]);
  });

  it("treats -0n and 0n as one element", () => {
    const zero = OrderedSet.of(0n, -0n);

    expectTypeOf(zero).toEqualTypeOf<OrderedSet<bigint, readonly [0n], "ascending">>();

    expect(zero.size).toBe(1);
    expect(zero.toArray()).toStrictEqual([0n]);
  });

  it("orders other spellings, negatives and values above 2^53", () => {
    // oxlint-disable-next-line unicorn/number-literal-case, unicorn/numeric-separators-style -- Exercise alternate literal spellings.
    const literals = OrderedSet.of(0xffn, 1_000n);

    expectTypeOf(literals.toArray()).toEqualTypeOf<readonly [255n, 1000n]>();

    expect(literals.toArray()).toStrictEqual([255n, 1000n]);

    const negative = OrderedSet.of(-5n, 3n, -10n);

    expectTypeOf(negative.toArray()).toEqualTypeOf<readonly [-10n, -5n, 3n]>();

    expect(negative.toArray()).toStrictEqual([-10n, -5n, 3n]);

    const large = OrderedSet.of(9_007_199_254_740_993n, 9_007_199_254_740_992n);

    expectTypeOf(large.toArray()).toEqualTypeOf<
      readonly [9_007_199_254_740_992n, 9_007_199_254_740_993n]
    >();

    expect(large.toArray()).toStrictEqual([9_007_199_254_740_992n, 9_007_199_254_740_993n]);

    expectTypeOf(
      Heap.of(9_007_199_254_740_993n, 9_007_199_254_740_992n).peek()
    ).toEqualTypeOf<9_007_199_254_740_992n>();

    const longSet = OrderedSet.of(longB, longA, longNegative);

    expectTypeOf(longSet.toArray()).toEqualTypeOf<
      readonly [typeof longNegative, typeof longA, typeof longB]
    >();

    expect(longSet.toArray()).toStrictEqual([longNegative, longA, longB]);

    const longHeap = Heap.of(longB, longA, longNegative);

    expectTypeOf(longHeap.peek()).toEqualTypeOf<typeof longNegative>();

    expect(longHeap.peek()).toBe(longNegative);
  });

  it("falls back without overflowing on very long literals", () => {
    const set = OrderedSet.of(hugeB, hugeA);

    expectTypeOf(set.toArray()).toEqualTypeOf<readonly (typeof hugeA | typeof hugeB)[]>();
    expectTypeOf(set.size).toEqualTypeOf<number>();

    expect(set.toArray()).toStrictEqual([hugeA, hugeB]);

    const heap = Heap.of(hugeB, hugeA);

    expectTypeOf(heap.peek()).toEqualTypeOf<typeof hugeA | typeof hugeB>();

    expect(heap.peek()).toBe(hugeA);
  });

  it("does not infer exact answers for wide, union, any or never values", () => {
    const wide = wideValue();
    const wideSet = OrderedSet.of(wide);

    expectTypeOf(wideSet.toArray()).toEqualTypeOf<readonly bigint[]>();
    expectTypeOf(wideSet.size).toEqualTypeOf<number>();
    expectTypeOf(wideSet.has(1n)).toEqualTypeOf<boolean>();
    expectTypeOf(Heap.of(wide).peek()).toEqualTypeOf<bigint>();
    expectTypeOf(Heap.from([wide], compareBigInts).peek()).toEqualTypeOf<bigint>();

    const unionSet = OrderedSet.of(unionValue(true));

    expectTypeOf(unionSet.toArray()).toEqualTypeOf<readonly (1n | 2n)[]>();
    expectTypeOf(unionSet.size).toEqualTypeOf<number>();
    expectTypeOf(unionSet.has(1n)).toEqualTypeOf<boolean>();
    expectTypeOf(Heap.of(unionValue(true)).peek()).toEqualTypeOf<1n | 2n>();
    expectTypeOf(Heap.from([unionValue(true)], compareBigInts).peek()).toEqualTypeOf<1n | 2n>();

    const anySet = OrderedSet.of(anyValue);
    const anyWithBigInt = OrderedSet.of(1n, anyValue);

    expectTypeOf(anySet.toArray()).not.toEqualTypeOf<readonly [1n]>();
    expectTypeOf(anyWithBigInt.toArray()).not.toEqualTypeOf<readonly [1n]>();
    expectTypeOf(Heap.of(anyValue).peek()).not.toEqualTypeOf<1n>();

    // The never checks live in neverValue below.
  });

  it("keeps empty OrderedSet.of() and number and string behavior unchanged", () => {
    expectTypeOf(OrderedSet.of()).toEqualTypeOf<OrderedSet<number, readonly [], "ascending">>();
    expectTypeOf(OrderedSet.of(3, 1, 2, 1)).toEqualTypeOf<
      OrderedSet<number, readonly [1, 2, 3], "ascending">
    >();
    expectTypeOf(OrderedSet.of("b", "a")).toEqualTypeOf<
      OrderedSet<string, readonly ["a", "b"], "ascending">
    >();
    expectTypeOf(Heap.of(3, 1, 2).peek()).toEqualTypeOf<1>();
    expectTypeOf(Heap.of("z", "a").peek()).toEqualTypeOf<"a">();
  });

  it("accepts dynamic number and bigint spreads as before", () => {
    const fromNumbers = OrderedSet.of(...numberSpread);
    const fromReadonlyNumbers = OrderedSet.of(...readonlyNumberSpread);
    const fromGeneric = fromNumberGeneric(numberSpread);
    const fromBigints = OrderedSet.of(...bigintSpread);
    const fromReadonlyBigints = OrderedSet.of(...readonlyBigintSpread);
    const fromEmptyNumbers = OrderedSet.of(...emptyNumberSpread);
    const fromEmptyBigints = OrderedSet.of(...emptyBigintSpread);
    const empty = OrderedSet.of();

    expectTypeOf(fromNumbers).toEqualTypeOf<OrderedSet<number, readonly number[], "ascending">>();
    expectTypeOf(fromReadonlyNumbers).toEqualTypeOf<
      OrderedSet<number, readonly number[], "ascending">
    >();
    expectTypeOf(fromNumberGeneric).returns.toEqualTypeOf<
      OrderedSet<number, readonly number[], "ascending">
    >();
    expectTypeOf(fromGeneric).toEqualTypeOf<OrderedSet<number, readonly number[], "ascending">>();
    expectTypeOf(fromBigints).toEqualTypeOf<OrderedSet<bigint, readonly bigint[], "ascending">>();
    expectTypeOf(fromReadonlyBigints).toEqualTypeOf<
      OrderedSet<bigint, readonly bigint[], "ascending">
    >();
    expectTypeOf(fromEmptyNumbers).toEqualTypeOf<
      OrderedSet<number, readonly number[], "ascending">
    >();
    expectTypeOf(fromEmptyBigints).toEqualTypeOf<
      OrderedSet<bigint, readonly bigint[], "ascending">
    >();
    expectTypeOf(empty).toEqualTypeOf<OrderedSet<number, readonly [], "ascending">>();

    expect([
      fromNumbers.toArray(),
      fromReadonlyNumbers.toArray(),
      fromGeneric.toArray(),
    ]).toStrictEqual([
      [1, 2, 3],
      [1, 2, 3],
      [1, 2, 3],
    ]);
    expect([fromBigints.toArray(), fromReadonlyBigints.toArray()]).toStrictEqual([
      [1n, 2n, 3n],
      [1n, 2n, 3n],
    ]);
    expect([fromEmptyNumbers.size, fromEmptyBigints.size, empty.size]).toStrictEqual([0, 0, 0]);
  });

  it("keeps the 0.2.0 overload choices for any arguments", () => {
    const bigintAnyTuple: readonly [1n, AnyValue] = [1n, anyValue];
    const anyBigintTuple: readonly [AnyValue, 1n] = [anyValue, 1n];
    const anyNumberTuple: readonly [AnyValue, 1] = [anyNumber, 1];
    const numberAnyTuple: readonly [1, AnyValue] = [1, anyNumber];
    const anyOnlyTuple: readonly [AnyValue] = [anyValue];
    const anyTextTuple: readonly [AnyValue, "x"] = [anyText, "x"];

    const directBigintAny = OrderedSet.of(1n, anyValue);
    const directAnyBigint = OrderedSet.of(anyValue, 1n);
    const directAnyNumber = OrderedSet.of(anyNumber, 1);
    const directNumberAny = OrderedSet.of(1, anyNumber);
    const directAnyOnly = OrderedSet.of(anyValue);
    const tupleBigintAny = OrderedSet.of(...bigintAnyTuple);
    const tupleAnyBigint = OrderedSet.of(...anyBigintTuple);
    const tupleAnyNumber = OrderedSet.of(...anyNumberTuple);
    const tupleNumberAny = OrderedSet.of(...numberAnyTuple);
    const tupleAnyOnly = OrderedSet.of(...anyOnlyTuple);
    const directHeapBigintAny = Heap.of(1n, anyValue);
    const directHeapAnyBigint = Heap.of(anyValue, 1n);
    const directHeapAnyNumber = Heap.of(anyNumber, 1);
    const directHeapNumberAny = Heap.of(1, anyNumber);
    const directHeapAnyText = Heap.of(anyText, "x");
    const tupleHeapBigintAny = Heap.of(...bigintAnyTuple);
    const tupleHeapAnyBigint = Heap.of(...anyBigintTuple);
    const tupleHeapAnyNumber = Heap.of(...anyNumberTuple);
    const tupleHeapNumberAny = Heap.of(...numberAnyTuple);
    const tupleHeapAnyText = Heap.of(...anyTextTuple);

    expectTypeOf(directBigintAny).toEqualTypeOf<
      OrderedSet<bigint, readonly AnyValue[], "ascending">
    >();
    expectTypeOf(directAnyBigint).toEqualTypeOf<
      OrderedSet<bigint, readonly AnyValue[], "ascending">
    >();
    expectTypeOf(directAnyNumber).toEqualTypeOf<
      OrderedSet<number, readonly AnyValue[], "ascending">
    >();
    expectTypeOf(directNumberAny).toEqualTypeOf<
      OrderedSet<number, readonly AnyValue[], "ascending">
    >();
    expectTypeOf(directAnyOnly).toEqualTypeOf<
      OrderedSet<string, readonly AnyValue[], "ascending">
    >();
    expectTypeOf(tupleBigintAny).toEqualTypeOf<
      OrderedSet<bigint, readonly AnyValue[], "ascending">
    >();
    expectTypeOf(tupleAnyBigint).toEqualTypeOf<
      OrderedSet<bigint, readonly AnyValue[], "ascending">
    >();
    expectTypeOf(tupleAnyNumber).toEqualTypeOf<
      OrderedSet<number, readonly AnyValue[], "ascending">
    >();
    expectTypeOf(tupleNumberAny).toEqualTypeOf<
      OrderedSet<number, readonly AnyValue[], "ascending">
    >();
    expectTypeOf(tupleAnyOnly).toEqualTypeOf<
      OrderedSet<string, readonly AnyValue[], "ascending">
    >();
    expectTypeOf(directHeapBigintAny).toEqualTypeOf<
      Heap<bigint, true, readonly [AnyValue, AnyValue], "ascending">
    >();
    expectTypeOf(directHeapAnyBigint).toEqualTypeOf<
      Heap<bigint, true, readonly [AnyValue, AnyValue], "ascending">
    >();
    expectTypeOf(directHeapAnyNumber).toEqualTypeOf<
      Heap<number, true, readonly [AnyValue, AnyValue], "ascending">
    >();
    expectTypeOf(directHeapNumberAny).toEqualTypeOf<
      Heap<number, true, readonly [AnyValue, AnyValue], "ascending">
    >();
    expectTypeOf(directHeapAnyText).toEqualTypeOf<
      Heap<string, true, readonly [AnyValue, AnyValue], "ascending">
    >();
    expectTypeOf(tupleHeapBigintAny).toEqualTypeOf<
      Heap<bigint, true, readonly [AnyValue, AnyValue], "ascending">
    >();
    expectTypeOf(tupleHeapAnyBigint).toEqualTypeOf<
      Heap<bigint, true, readonly [AnyValue, AnyValue], "ascending">
    >();
    expectTypeOf(tupleHeapAnyNumber).toEqualTypeOf<
      Heap<number, true, readonly [AnyValue, AnyValue], "ascending">
    >();
    expectTypeOf(tupleHeapNumberAny).toEqualTypeOf<
      Heap<number, true, readonly [AnyValue, AnyValue], "ascending">
    >();
    expectTypeOf(tupleHeapAnyText).toEqualTypeOf<
      Heap<string, true, readonly [AnyValue, AnyValue], "ascending">
    >();

    expect([
      directBigintAny.size,
      directAnyBigint.size,
      directAnyNumber.size,
      directNumberAny.size,
      directAnyOnly.size,
      tupleBigintAny.size,
      tupleAnyBigint.size,
      tupleAnyNumber.size,
      tupleNumberAny.size,
      tupleAnyOnly.size,
    ]).toStrictEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect([
      directHeapBigintAny.peek(),
      directHeapAnyBigint.peek(),
      directHeapAnyNumber.peek(),
      directHeapNumberAny.peek(),
      directHeapAnyText.peek(),
      tupleHeapBigintAny.peek(),
      tupleHeapAnyBigint.peek(),
      tupleHeapAnyNumber.peek(),
      tupleHeapNumberAny.peek(),
      tupleHeapAnyText.peek(),
    ]).toStrictEqual([1n, 1n, 1, 1, "x", 1n, 1n, 1, 1, "x"]);
  });

  it("keeps bigint order when an empty spread starts with compareNumbers", () => {
    const set = OrderedSet.of(...emptyBigintSpread);

    expectTypeOf(set).toEqualTypeOf<OrderedSet<bigint, readonly bigint[], "ascending">>();

    const unioned = set.union(OrderedSet.of(2n));

    const added = set.add(9_007_199_254_740_993n).add(2n).add(9_007_199_254_740_992n);

    const merged = unioned.add(9_007_199_254_740_993n).add(9_007_199_254_740_992n);

    expectTypeOf(unioned).toEqualTypeOf<OrderedSet<bigint, readonly bigint[], "ascending">>();
    expectTypeOf(added).toEqualTypeOf<OrderedSet<bigint, readonly bigint[], "ascending">>();
    expectTypeOf(merged).toEqualTypeOf<OrderedSet<bigint, readonly bigint[], "ascending">>();

    expect(unioned.toArray()).toStrictEqual([2n]);
    expect(added.toArray()).toStrictEqual([2n, 9_007_199_254_740_992n, 9_007_199_254_740_993n]);
    expect(merged.toArray()).toStrictEqual([2n, 9_007_199_254_740_992n, 9_007_199_254_740_993n]);
  });

  it("refuses mixed input at run time with the updated messages", () => {
    // @ts-expect-error -- mixed number and bigint values
    expect(() => OrderedSet.of(1n, 2)).toThrow(
      "Expected only numbers, only bigints or only strings"
    );
    // @ts-expect-error -- mixed bigint and string values
    expect(() => Heap.of(1n, "a")).toThrow(
      "Expected one or more numbers, one or more bigints or one or more strings"
    );
  });
});

type Debt = bigint & { readonly __brand: "debt" };

type BrandedNumber = number & { readonly __brand?: `id-${string}` };

const isDebt = (value: bigint): value is Debt => value < 0n;
const brandedNumber = (value: number): BrandedNumber => value;

const checkDebt = (value: bigint): readonly [bigint, boolean, bigint, boolean] => {
  if (!isDebt(value)) {
    return [1n, false, 1n, false];
  }

  const head = Heap.of(1n, value).peek();
  const present = OrderedSet.of(value).has(-1n);

  expectTypeOf(head).toEqualTypeOf<1n | Debt>();
  expectTypeOf(present).toEqualTypeOf<boolean>();

  // @ts-expect-error -- a branded bigint is not one concrete literal
  const wrongHead: 1n = Heap.of(1n, value).peek();
  // @ts-expect-error -- a branded bigint is not one concrete literal
  const wrongPresent: false = OrderedSet.of(value).has(-1n);

  return [head, present, wrongHead, wrongPresent];
};

describe("branded bigint and number literals", () => {
  it("widens branded bigints and numbers, keeping plain literals exact", () => {
    expect(checkDebt(-1n)).toStrictEqual([-1n, true, -1n, true]);

    const brandedHead = Heap.of(2, brandedNumber(1)).peek();
    const brandedPresent = OrderedSet.of(brandedNumber(1)).has(1);

    expectTypeOf(brandedHead).toEqualTypeOf<2 | BrandedNumber>();
    expectTypeOf(brandedPresent).toEqualTypeOf<boolean>();

    // @ts-expect-error -- a branded number is not one concrete literal
    const wrongBranded: 2 = Heap.of(2, brandedNumber(1)).peek();
    // @ts-expect-error -- a branded number is not one concrete literal
    const wrongPresent: false = OrderedSet.of(brandedNumber(1)).has(1);

    expect([wrongBranded, wrongPresent]).toStrictEqual([1, true]);
    expect([brandedHead, brandedPresent]).toStrictEqual([1, true]);

    expectTypeOf(Heap.of(1n, 2n).peek()).toEqualTypeOf<1n>();
    expectTypeOf(OrderedSet.of(1n, 2n).has(1n)).toEqualTypeOf<true>();

    expect([Heap.of(1n, 2n).peek(), OrderedSet.of(1n, 2n).has(1n)]).toStrictEqual([1n, true]);
  });
});
