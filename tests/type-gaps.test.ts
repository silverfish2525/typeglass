// oxlint-disable typescript/no-unsafe-argument -- Tests intentionally pass any values from callers.
// oxlint-disable typescript/consistent-generic-constructors -- Tests keep annotations that provide contextual types.

import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { compareNumbers, compareStrings } from "../src/comparator";
import type { At } from "../src/internal/sequence";
import { MutableDeque } from "../src/mutable/deque";
import { FenwickTree } from "../src/mutable/fenwick-tree";
import { MutableHeap } from "../src/mutable/heap";
import { IndexedHeap } from "../src/mutable/indexed-heap";
import { LruCache } from "../src/mutable/lru-cache";
import { MutableQueue } from "../src/mutable/queue";
import { SegmentTree } from "../src/mutable/segment-tree";
import { MutableStack } from "../src/mutable/stack";
import { Trie } from "../src/persistent/trie";
import type { ValidFrom } from "../src/types/bits";
import type { NextIndex } from "../src/types/decimal";
import type { IndexUnion, SingleDimension, StaticDimensionDigits } from "../src/types/index-range";
import type { CanonicalDigits, IsPlainNumberLiteral } from "../src/types/integer";
import type { Rejected } from "../src/types/literal";

const numberValue = (value: number): number => value;

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any.
const anyValue: any = "a";

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any.
const anyIndex: any = 1;

type BrandedString = string & { readonly brand?: "id" };

type BrandedNumber = number & { readonly brand?: "id" };

type RequiredBrandNumber = number & { readonly index: unique symbol };

declare enum NumericEnum {
  One = 1,
  Two = 2,
}

const brandedString = (value: string): BrandedString => value;
const brandedNumber = (value: number): BrandedNumber => value;

const unionEntry = (key: "a" | "b"): readonly ["a", 1] | readonly ["b", 2] =>
  key === "a" ? ["a", 1] : ["b", 2];

const unionNumber = (pick: boolean): 1 | 2 => (pick ? 1 : 2);
const unionWord = (value: "apple" | "missing"): "apple" | "missing" => value;
const templateWord = (value: `app${string}`): `app${string}` => value;

const returnStack = (): MutableStack<number> => new MutableStack();
const returnQueue = (): MutableQueue<number> => new MutableQueue();
const returnDeque = (): MutableDeque<number> => new MutableDeque();
const returnCache = (): LruCache<string, number> => new LruCache(2);

const defaultStack = (value: MutableStack<number> = new MutableStack()): number => {
  value.push(7);

  return value.size;
};

const defaultQueue = (value: MutableQueue<number> = new MutableQueue()): number => {
  value.enqueue(7);

  return value.size;
};

const defaultDeque = (value: MutableDeque<number> = new MutableDeque()): number => {
  value.pushBack(7);

  return value.size;
};

const defaultCache = (value: LruCache<string, number> = new LruCache(2)): number => {
  value.set("c", 8);

  return value.size;
};

const useParameter = (
  inputStack: MutableStack<number>,
  inputQueue: MutableQueue<number>,
  inputDeque: MutableDeque<number>,
  inputCache: LruCache<string, number>
): number => {
  inputStack.push(1);
  inputQueue.enqueue(2);
  inputDeque.pushBack(3);
  inputCache.set("d", 4);

  return inputStack.size + inputQueue.size + inputDeque.size + inputCache.size;
};

const words = Trie.of("apple", "banana", "cherry");
const withEmpty = Trie.of("", "apple");

const checkDynamicWord = (text: string): "apple" | "banana" | "cherry" | null => {
  expectTypeOf(words.hasWord(text)).toEqualTypeOf<boolean>();

  if (words.hasWord(text)) {
    expectTypeOf(text).toEqualTypeOf<"apple" | "banana" | "cherry">();
    expectTypeOf(words.has(text)).not.toEqualTypeOf<boolean>();

    return text;
  }

  expectTypeOf(text).toEqualTypeOf<string>();

  return null;
};

const checkTemplateWord = (text: `app${string}`): boolean => {
  expectTypeOf(words.hasWord(text)).toEqualTypeOf<boolean>();

  if (words.hasWord(text)) {
    expectTypeOf(text).toEqualTypeOf<"apple">();
  } else {
    expectTypeOf(text).toEqualTypeOf<`app${string}`>();
  }

  return words.hasWord(text);
};

const checkUnionWord = (input: "apple" | "missing"): boolean => {
  expectTypeOf(words.hasWord(input)).toEqualTypeOf<boolean>();

  if (words.hasWord(input)) {
    expectTypeOf(input).toEqualTypeOf<"apple" | "missing">();
  } else {
    expectTypeOf(input).toEqualTypeOf<"apple" | "missing">();
  }

  return words.hasWord(input);
};

const checkBrandedWord = (text: BrandedString): boolean => {
  expectTypeOf(words.hasWord(text)).toEqualTypeOf<boolean>();

  if (words.hasWord(text)) {
    expectTypeOf(text).toEqualTypeOf<BrandedString>();
  } else {
    expectTypeOf(text).toEqualTypeOf<BrandedString>();
  }

  return words.hasWord(text);
};

const dynamicText = (value: string): string => value;
const dynamicWord = dynamicText("apple");
const openWords = Trie.of(dynamicWord);

const checkOpenWord = (text: string): boolean => {
  expectTypeOf(openWords.hasWord(text)).toEqualTypeOf<boolean>();

  if (openWords.hasWord(text)) {
    expectTypeOf(text).toEqualTypeOf<string>();
  } else {
    expectTypeOf(text).toEqualTypeOf<string>();
  }

  return openWords.hasWord(text);
};

const checkLiteralAndPattern = (stored: `x${string}`, query: `x${string}` | `y${string}`) => {
  const trie = Trie.of("fixed", stored);

  expectTypeOf(trie.hasWord(query)).toEqualTypeOf<boolean>();

  if (trie.hasWord(query)) {
    expectTypeOf(query).toEqualTypeOf<`x${string}` | `y${string}`>();
  } else {
    expectTypeOf(query).toEqualTypeOf<`x${string}` | `y${string}`>();
  }

  return [trie.hasWord(query), query];
};

const checkReceiverUnion = (
  stored: `x${string}`,
  open: boolean,
  query: `x${string}` | `y${string}`
) => {
  const trie = open ? Trie.of(stored) : Trie.of("a", "b");

  expectTypeOf(trie.hasWord(query)).toEqualTypeOf<boolean>();

  if (trie.hasWord(query)) {
    expectTypeOf(query).toEqualTypeOf<`x${string}` | `y${string}`>();
  } else {
    expectTypeOf(query).toEqualTypeOf<`x${string}` | `y${string}`>();
  }

  return [trie.hasWord(query), query];
};

const checkMixedQuery = (query: "a" | `x${string}`) => {
  const trie = Trie.of("a", "b");

  expectTypeOf(trie.hasWord(query)).toEqualTypeOf<boolean>();

  if (trie.hasWord(query)) {
    expectTypeOf(query).toEqualTypeOf<"a" | `x${string}`>();
  } else {
    expectTypeOf(query).toEqualTypeOf<"a" | `x${string}`>();
  }

  return [trie.hasWord(query), query];
};

const checkPatternUnion = (query: `x${string}` | `y${string}`) => {
  const trie = Trie.of("a", "b");

  expectTypeOf(trie.hasWord(query)).toEqualTypeOf<boolean>();

  if (trie.hasWord(query)) {
    expectTypeOf(query).toEqualTypeOf<never>();
  } else {
    expectTypeOf(query).toEqualTypeOf<`x${string}` | `y${string}`>();
  }

  return trie.hasWord(query);
};

const fenwick = FenwickTree.from([10, 20, 30]);
const segment = SegmentTree.from([10, 20, 30], (left: number, right: number) => left + right, 0);
const emptyFenwick = FenwickTree.zeros(0);
const emptySegment = SegmentTree.from([], (left: number, right: number) => left + right, 0);
const largeFenwick = FenwickTree.zeros(256);

const largeSegment = SegmentTree.from(
  [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ],
  (left: number, right: number) => left + right,
  0
);

const overFenwick = FenwickTree.zeros(257);

const overSegment = SegmentTree.from(
  [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0,
  ],
  (left: number, right: number) => left + right,
  0
);

const dynamicSize = numberValue(3);
const dynamicFenwick = FenwickTree.zeros(dynamicSize);
const dynamicValues: number[] = [10, 20, 30];

const dynamicSegment = SegmentTree.from(
  dynamicValues,
  (left: number, right: number) => left + right,
  0
);

const checkFenwick3 = (tree: FenwickTree<3>, index: number): number | undefined => {
  expectTypeOf(tree.hasIndex(index)).toEqualTypeOf<boolean>();

  if (tree.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<0 | 1 | 2>();
    expectTypeOf(tree.get(index)).toEqualTypeOf<number>();

    return tree.get(index);
  }

  expectTypeOf(index).toEqualTypeOf<number>();

  return undefined;
};

const checkSegment3 = (tree: SegmentTree<number, 3>, index: number): number | undefined => {
  expectTypeOf(tree.hasIndex(index)).toEqualTypeOf<boolean>();

  if (tree.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<0 | 1 | 2>();
    expectTypeOf(tree.get(index)).toEqualTypeOf<number>();

    return tree.get(index);
  }

  expectTypeOf(index).toEqualTypeOf<number>();

  return undefined;
};

const checkFenwick256 = (tree: FenwickTree<256>, index: number): number | undefined => {
  expectTypeOf(tree.hasIndex(index)).toEqualTypeOf<boolean>();

  if (tree.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<IndexUnion<256>>();
    expectTypeOf(tree.get(index)).toEqualTypeOf<number>();

    return tree.get(index);
  }

  expectTypeOf(index).toEqualTypeOf<number>();

  return undefined;
};

const checkSegment256 = (tree: SegmentTree<number, 256>, index: number): number | undefined => {
  expectTypeOf(tree.hasIndex(index)).toEqualTypeOf<boolean>();

  if (tree.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<IndexUnion<256>>();
    expectTypeOf(tree.get(index)).toEqualTypeOf<number>();

    return tree.get(index);
  }

  expectTypeOf(index).toEqualTypeOf<number>();

  return undefined;
};

const checkFenwick257 = (tree: FenwickTree<257>, index: number): boolean => {
  expectTypeOf(tree.hasIndex(index)).toEqualTypeOf<boolean>();

  if (tree.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<number>();
  } else {
    expectTypeOf(index).toEqualTypeOf<number>();
  }

  return tree.hasIndex(index);
};

const checkSegment257 = (tree: SegmentTree<number, 257>, index: number): boolean => {
  expectTypeOf(tree.hasIndex(index)).toEqualTypeOf<boolean>();

  if (tree.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<number>();
  } else {
    expectTypeOf(index).toEqualTypeOf<number>();
  }

  return tree.hasIndex(index);
};

const checkFenwickDynamic = (tree: FenwickTree, index: number): boolean => {
  expectTypeOf(tree.hasIndex(index)).toEqualTypeOf<boolean>();

  if (tree.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<number>();
  } else {
    expectTypeOf(index).toEqualTypeOf<number>();
  }

  return tree.hasIndex(index);
};

const checkSegmentDynamic = (tree: SegmentTree<number>, index: number): boolean => {
  expectTypeOf(tree.hasIndex(index)).toEqualTypeOf<boolean>();

  if (tree.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<number>();
  } else {
    expectTypeOf(index).toEqualTypeOf<number>();
  }

  return tree.hasIndex(index);
};

const checkLiteralFenwick = (index: 0 | 2): void => {
  expectTypeOf(fenwick.hasIndex(index)).toEqualTypeOf<boolean>();

  if (fenwick.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<0 | 2>();
  } else {
    expectTypeOf(index).toEqualTypeOf<0 | 2>();
  }
};

const checkLiteralSegment = (index: 0 | 2): void => {
  expectTypeOf(segment.hasIndex(index)).toEqualTypeOf<boolean>();

  if (segment.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<0 | 2>();
  } else {
    expectTypeOf(index).toEqualTypeOf<0 | 2>();
  }
};

const checkZeroFenwick = (tree: FenwickTree<0>, index: number): void => {
  expectTypeOf(tree.hasIndex(index)).toEqualTypeOf<boolean>();

  if (tree.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<never>();
  } else {
    expectTypeOf(index).toEqualTypeOf<number>();
  }
};

const checkZeroSegment = (tree: SegmentTree<number, 0>, index: number): void => {
  expectTypeOf(tree.hasIndex(index)).toEqualTypeOf<boolean>();

  if (tree.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<never>();
  } else {
    expectTypeOf(index).toEqualTypeOf<number>();
  }
};

const checkAnyFenwick = (index: typeof anyIndex): void => {
  expectTypeOf(fenwick.hasIndex(index)).toEqualTypeOf<boolean>();
  expectTypeOf(fenwick.tryGet(index)).toEqualTypeOf<number | undefined>();

  if (fenwick.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<typeof index>();
  } else {
    expectTypeOf(index).toEqualTypeOf<typeof index>();
  }
};

const checkAnySegment = (index: typeof anyIndex): void => {
  expectTypeOf(segment.hasIndex(index)).toEqualTypeOf<boolean>();
  expectTypeOf(segment.tryGet(index)).toEqualTypeOf<number | undefined>();

  if (segment.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<typeof index>();
  } else {
    expectTypeOf(index).toEqualTypeOf<typeof index>();
  }
};

const checkBrandedFenwick = (index: BrandedNumber): void => {
  expectTypeOf(fenwick.hasIndex(index)).toEqualTypeOf<boolean>();
  expectTypeOf(fenwick.tryGet(index)).toEqualTypeOf<number | undefined>();

  if (fenwick.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<BrandedNumber>();
  } else {
    expectTypeOf(index).toEqualTypeOf<BrandedNumber>();
  }
};

const checkBrandedSegment = (index: BrandedNumber): void => {
  expectTypeOf(segment.hasIndex(index)).toEqualTypeOf<boolean>();
  expectTypeOf(segment.tryGet(index)).toEqualTypeOf<number | undefined>();

  if (segment.hasIndex(index)) {
    expectTypeOf(index).toEqualTypeOf<BrandedNumber>();
  } else {
    expectTypeOf(index).toEqualTypeOf<BrandedNumber>();
  }
};

// oxlint-disable-next-line typescript/no-unsafe-argument -- Callers can pass any.
const fenwickUntyped = (index: typeof anyIndex): readonly [boolean, number | undefined] => [
  // oxlint-disable-next-line typescript/no-unsafe-argument -- Callers can pass any.
  fenwick.hasIndex(index),
  // oxlint-disable-next-line typescript/no-unsafe-argument -- Callers can pass any.
  fenwick.tryGet(index),
];

// oxlint-disable-next-line typescript/no-unsafe-argument -- Callers can pass any.
const segmentUntyped = (index: typeof anyIndex): readonly [boolean, number | undefined] => [
  // oxlint-disable-next-line typescript/no-unsafe-argument -- Callers can pass any.
  segment.hasIndex(index),
  // oxlint-disable-next-line typescript/no-unsafe-argument -- Callers can pass any.
  segment.tryGet(index),
];

const smallIndexes: readonly number[] = [-1, 0, 2, 3, 0.5, Number.NaN];
const emptyIndexes: readonly number[] = [-1, 0, 0.5, Number.NaN];
const largeIndexes: readonly number[] = [-1, 0, 255, 256, 0.5, Number.NaN];
const overIndexes: readonly number[] = [-1, 0, 256, 257, 0.5, Number.NaN];

describe("literal of factories", () => {
  it("keeps literal items for MutableHeap.of", () => {
    const single = MutableHeap.of(compareNumbers, 7);
    const repeated = MutableHeap.of(compareNumbers, 2, 1, 2);
    const fromUnion = MutableHeap.of(compareNumbers, unionNumber(true));

    expectTypeOf(single).toEqualTypeOf<MutableHeap<7>>();
    expectTypeOf(repeated).toEqualTypeOf<MutableHeap<1 | 2>>();
    expectTypeOf(fromUnion).toEqualTypeOf<MutableHeap<1 | 2>>();

    const heap = MutableHeap.of(compareNumbers, 3, 1, 2, 1);

    expect([heap.pop(), heap.pop(), heap.pop(), heap.pop(), heap.pop()]).toStrictEqual([
      1,
      1,
      2,
      3,
      undefined,
    ]);
    expect(single.size).toBe(1);
    // @ts-expect-error -- MutableHeap.of needs at least one item
    expect(MutableHeap.of(compareNumbers).size).toBe(0);
  });

  it("allows empty IndexedHeap and LruCache factories", () => {
    const heap = IndexedHeap.of(compareNumbers);
    const cache = LruCache.of(2);

    expectTypeOf(heap).toEqualTypeOf<IndexedHeap<unknown, number>>();
    expectTypeOf(cache).toEqualTypeOf<LruCache<unknown, unknown>>();

    expect([heap.size, cache.size]).toStrictEqual([0, 0]);
  });

  it("keeps literal keys and wide priorities for IndexedHeap.of", () => {
    const single = IndexedHeap.of(compareNumbers, ["a", 1]);
    const pair = IndexedHeap.of(compareNumbers, ["a", 1], ["b", 2]);
    const duplicate = IndexedHeap.of(compareNumbers, ["b", 1], ["a", 2], ["b", 3]);
    const union = IndexedHeap.of(compareNumbers, unionEntry("a"));
    const unionList = IndexedHeap.of(compareNumbers, unionEntry("a"), unionEntry("b"));

    expectTypeOf(single).toEqualTypeOf<IndexedHeap<"a", number>>();
    expectTypeOf(pair).toEqualTypeOf<IndexedHeap<"a" | "b", number>>();
    expectTypeOf(duplicate).toEqualTypeOf<IndexedHeap<"a" | "b", number>>();
    expectTypeOf(union).toEqualTypeOf<IndexedHeap<"a" | "b", number>>();
    expectTypeOf(unionList).toEqualTypeOf<IndexedHeap<"a" | "b", number>>();

    expect([single.get("a"), single.has("a")]).toStrictEqual([1, true]);
    expect([duplicate.get("b"), duplicate.size, duplicate.peek()]).toStrictEqual([3, 2, ["a", 2]]);
    expect(union.get("a")).toBe(1);
    expect(pair.pop()).toStrictEqual(["a", 1]);
  });

  it("keeps literal keys and wide values for LruCache.of", () => {
    const single = LruCache.of(2, ["a", 1]);
    const pair = LruCache.of(2, ["a", 1], ["b", 2]);
    const duplicate = LruCache.of(2, ["a", 1], ["a", 2]);
    const union = LruCache.of(2, unionEntry("b"));
    const unionList = LruCache.of(2, unionEntry("a"), unionEntry("b"));

    expectTypeOf(single).toEqualTypeOf<LruCache<"a", number>>();
    expectTypeOf(pair).toEqualTypeOf<LruCache<"a" | "b", number>>();
    expectTypeOf(duplicate).toEqualTypeOf<LruCache<"a", number>>();
    expectTypeOf(union).toEqualTypeOf<LruCache<"a" | "b", number>>();
    expectTypeOf(unionList).toEqualTypeOf<LruCache<"a" | "b", number>>();

    expect([single.get("a"), single.has("a")]).toStrictEqual([1, true]);
    expect([duplicate.size, duplicate.get("a")]).toStrictEqual([1, 2]);
    expect([pair.get("a"), pair.get("b"), pair.set("a", 99), pair.get("a")]).toStrictEqual([
      1,
      2,
      undefined,
      99,
    ]);
    expect(union.get("b")).toBe(2);
  });

  it("does not turn branded strings or any into literal keys or items", () => {
    const branded = brandedString("a");
    const brandedHeap = MutableHeap.of(compareStrings, branded);
    const brandedIndexed = IndexedHeap.of(compareNumbers, [branded, 1]);
    const brandedCache = LruCache.of(2, [branded, 1]);
    const anyHeap = MutableHeap.of(compareStrings, anyValue);
    const anyIndexed = IndexedHeap.of(compareNumbers, [anyValue, 1]);
    const anyCache = LruCache.of(2, [anyValue, 1]);

    expectTypeOf(brandedHeap).toEqualTypeOf<MutableHeap<typeof branded>>();
    expectTypeOf(brandedIndexed).toEqualTypeOf<IndexedHeap<typeof branded, number>>();
    expectTypeOf(brandedCache).toEqualTypeOf<LruCache<typeof branded, number>>();
    expectTypeOf(anyHeap).toEqualTypeOf<MutableHeap<typeof anyValue>>();
    expectTypeOf(anyIndexed).toEqualTypeOf<IndexedHeap<typeof anyValue, number>>();
    expectTypeOf(anyCache).toEqualTypeOf<LruCache<typeof anyValue, number>>();

    expect([brandedHeap.size, brandedIndexed.size, brandedCache.size]).toStrictEqual([1, 1, 1]);
    expect([anyHeap.size, anyIndexed.size, anyCache.size]).toStrictEqual([1, 1, 1]);
  });
});

describe("typed empty constructors", () => {
  it("rejects writes until types are supplied", () => {
    const stack = new MutableStack();
    const queue = new MutableQueue();
    const deque = new MutableDeque();
    const cache = new LruCache(2);

    expectTypeOf(stack).toEqualTypeOf<MutableStack>();
    expectTypeOf(queue).toEqualTypeOf<MutableQueue>();
    expectTypeOf(deque).toEqualTypeOf<MutableDeque>();
    expectTypeOf(cache).toEqualTypeOf<LruCache>();
    expectTypeOf<Parameters<typeof stack.push>[0]>().toEqualTypeOf<
      Rejected<"Write the item type: new MutableStack<number>()">
    >();
    expectTypeOf<Parameters<typeof queue.enqueue>[0]>().toEqualTypeOf<
      Rejected<"Write the item type: new MutableQueue<number>()">
    >();
    expectTypeOf<Parameters<typeof deque.pushBack>[0]>().toEqualTypeOf<
      Rejected<"Write the item type: new MutableDeque<number>()">
    >();
    expectTypeOf<Parameters<typeof cache.set>[0]>().toEqualTypeOf<
      Rejected<"Write the key type: new LruCache<string, number>()">
    >();
    expectTypeOf<Parameters<typeof cache.set>[1]>().toEqualTypeOf<
      Rejected<"Write the value type: new LruCache<string, number>()">
    >();

    expect([stack.size, queue.size, deque.size, cache.size, cache.capacity]).toStrictEqual([
      0, 0, 0, 0, 2,
    ]);
  });

  it("accepts explicit, annotated and contextually typed constructors", () => {
    const explicit = new MutableStack<number>();
    explicit.push(1);
    const explicitQueue = new MutableQueue<number>();
    explicitQueue.enqueue(2);
    const explicitDeque = new MutableDeque<number>();
    explicitDeque.pushBack(3);
    const explicitCache = new LruCache<string, number>(2);
    explicitCache.set("a", 4);

    const stack: MutableStack<number> = new MutableStack();
    stack.push(5);
    const queue: MutableQueue<string> = new MutableQueue();
    queue.enqueue("x");
    const deque: MutableDeque<boolean> = new MutableDeque();
    deque.pushFront(true);
    const cache: LruCache<string, number> = new LruCache(2);
    cache.set("b", 6);

    returnStack().push(1);
    returnQueue().enqueue(1);
    returnDeque().pushBack(1);
    returnCache().set("e", 1);

    expect([
      explicit.pop(),
      explicitQueue.dequeue(),
      explicitDeque.popBack(),
      explicitCache.get("a"),
      stack.peek(),
      queue.peek(),
      deque.size,
      cache.get("b"),
      defaultStack(),
      defaultQueue(),
      defaultDeque(),
      defaultCache(),
      useParameter(
        new MutableStack<number>(),
        new MutableQueue<number>(),
        new MutableDeque<number>(),
        new LruCache<string, number>(2)
      ),
    ]).toStrictEqual([1, 2, 3, 4, 5, "x", 1, 6, 1, 1, 1, 1, 4]);
  });

  it("keeps factories working with explicit and inferred types", () => {
    const stack = MutableStack.of(1, 2);
    const queue = MutableQueue.from([1, 2]);
    const deque = MutableDeque.of(1, 2);

    const cache = LruCache.from(
      [
        ["a", 1],
        ["b", 2],
      ],
      2
    );

    stack.push(2);
    queue.enqueue(3);
    deque.pushFront(1);
    cache.set("c", 3);

    expectTypeOf(stack).toEqualTypeOf<MutableStack<1 | 2>>();
    expectTypeOf(queue).toEqualTypeOf<MutableQueue<number>>();
    expectTypeOf(deque).toEqualTypeOf<MutableDeque<1 | 2>>();
    expectTypeOf(cache).toEqualTypeOf<LruCache<string, number>>();

    expect([stack.size, queue.size, deque.size, cache.size]).toStrictEqual([3, 3, 3, 2]);
  });
});

describe("trie.hasWord", () => {
  it("returns plain boolean for literals, unions and missing words", () => {
    const input = unionWord("apple");

    expectTypeOf(words.hasWord("")).toEqualTypeOf<boolean>();
    expectTypeOf(words.hasWord("missing")).toEqualTypeOf<boolean>();
    expectTypeOf(words.hasWord("apple")).toEqualTypeOf<boolean>();
    expectTypeOf(words.hasWord(input)).toEqualTypeOf<boolean>();
    expectTypeOf(withEmpty.hasWord("")).toEqualTypeOf<boolean>();

    expect([
      words.hasWord(""),
      words.hasWord("missing"),
      words.hasWord("apple"),
      checkUnionWord(input),
      withEmpty.hasWord(""),
    ]).toStrictEqual([false, false, true, true, true]);
  });

  it("narrows a dynamic string on a closed word set and widens the else branch", () => {
    const template = templateWord("apple");

    expectTypeOf(words.hasWord(dynamicWord)).toEqualTypeOf<boolean>();
    expectTypeOf(words.hasWord(template)).toEqualTypeOf<boolean>();

    expect([
      checkDynamicWord("apple"),
      checkDynamicWord("banana"),
      checkDynamicWord("missing"),
      checkTemplateWord(template),
      words.hasWord(template),
    ]).toStrictEqual(["apple", "banana", null, true, true]);
  });

  it("returns boolean for an open word set and brands without narrowing", () => {
    const branded = brandedString("apple");

    expectTypeOf(openWords.hasWord(dynamicWord)).toEqualTypeOf<boolean>();
    expectTypeOf(openWords.hasWord(branded)).toEqualTypeOf<boolean>();
    expectTypeOf(words.hasWord(branded)).toEqualTypeOf<boolean>();

    expect([
      checkOpenWord("apple"),
      checkOpenWord("missing"),
      checkBrandedWord(branded),
    ]).toStrictEqual([true, false, true]);
  });

  it("keeps mixed literal, pattern and receiver-union word sets open", () => {
    expect(checkLiteralAndPattern("x1", "x2")).toStrictEqual([false, "x2"]);
    expect(checkLiteralAndPattern("x1", "y2")).toStrictEqual([false, "y2"]);
    expect(checkLiteralAndPattern("x1", "x1")).toStrictEqual([true, "x1"]);
    expect(checkReceiverUnion("x1", true, "x2")).toStrictEqual([false, "x2"]);
    expect(checkReceiverUnion("x1", true, "x1")).toStrictEqual([true, "x1"]);
    expect(checkReceiverUnion("x1", false, "x2")).toStrictEqual([false, "x2"]);
    expect(checkMixedQuery("a")).toStrictEqual([true, "a"]);
    expect(checkMixedQuery("x2")).toStrictEqual([false, "x2"]);
    expect(checkPatternUnion("x2")).toBe(false);
  });
});

describe("fenwickTree and SegmentTree indexes", () => {
  it("narrows small literal sizes and leaves larger or dynamic sizes boolean", () => {
    expectTypeOf(fenwick.hasIndex(0)).toEqualTypeOf<boolean>();
    expectTypeOf(segment.hasIndex(0)).toEqualTypeOf<boolean>();
    expectTypeOf(emptyFenwick.hasIndex(0)).toEqualTypeOf<boolean>();
    expectTypeOf(emptySegment.hasIndex(0)).toEqualTypeOf<boolean>();
    expectTypeOf(overFenwick.hasIndex(256)).toEqualTypeOf<boolean>();
    expectTypeOf(overSegment.hasIndex(256)).toEqualTypeOf<boolean>();
    expectTypeOf(dynamicFenwick.hasIndex(0)).toEqualTypeOf<boolean>();
    expectTypeOf(dynamicSegment.hasIndex(0)).toEqualTypeOf<boolean>();
    expectTypeOf(largeFenwick).toEqualTypeOf<FenwickTree<256>>();
    expectTypeOf(largeSegment).toEqualTypeOf<SegmentTree<number, 256>>();
    expectTypeOf(overFenwick).toEqualTypeOf<FenwickTree<257>>();
    expectTypeOf(overSegment).toEqualTypeOf<SegmentTree<number, 257>>();
    expectTypeOf(dynamicFenwick).toEqualTypeOf<FenwickTree>();
    expectTypeOf(dynamicSegment).toEqualTypeOf<SegmentTree<number>>();

    checkLiteralFenwick(0);
    checkLiteralSegment(0);
    checkZeroFenwick(emptyFenwick, 0);
    checkZeroSegment(emptySegment, 0);

    expect([
      checkFenwick3(fenwick, 0),
      checkFenwick3(fenwick, 2),
      checkFenwick3(fenwick, 3),
      checkSegment3(segment, 0),
      checkSegment3(segment, 2),
      checkSegment3(segment, 3),
      checkFenwick256(largeFenwick, 0),
      checkFenwick256(largeFenwick, 255),
      checkFenwick256(largeFenwick, 256),
      checkSegment256(largeSegment, 0),
      checkSegment256(largeSegment, 255),
      checkSegment256(largeSegment, 256),
      checkFenwick257(overFenwick, 256),
      checkFenwick257(overFenwick, 257),
      checkSegment257(overSegment, 256),
      checkSegment257(overSegment, 257),
      checkFenwickDynamic(dynamicFenwick, 2),
      checkFenwickDynamic(dynamicFenwick, 3),
      checkSegmentDynamic(dynamicSegment, 2),
      checkSegmentDynamic(dynamicSegment, 3),
    ]).toStrictEqual([
      10,
      30,
      undefined,
      10,
      30,
      undefined,
      0,
      0,
      undefined,
      0,
      0,
      undefined,
      true,
      false,
      true,
      false,
      true,
      false,
      true,
      false,
    ]);
  });

  it("handles boundary values, empty trees, large sizes and dynamic sizes", () => {
    expect(smallIndexes.map((index) => fenwick.hasIndex(index))).toStrictEqual([
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(smallIndexes.map((index) => segment.hasIndex(index))).toStrictEqual([
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(smallIndexes.map((index) => fenwick.tryGet(index))).toStrictEqual([
      undefined,
      10,
      30,
      undefined,
      undefined,
      undefined,
    ]);
    expect(smallIndexes.map((index) => segment.tryGet(index))).toStrictEqual([
      undefined,
      10,
      30,
      undefined,
      undefined,
      undefined,
    ]);
    expect(emptyIndexes.map((index) => emptyFenwick.hasIndex(index))).toStrictEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(emptyIndexes.map((index) => emptySegment.hasIndex(index))).toStrictEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(emptyIndexes.map((index) => emptyFenwick.tryGet(index))).toStrictEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(emptyIndexes.map((index) => emptySegment.tryGet(index))).toStrictEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(largeIndexes.map((index) => largeFenwick.hasIndex(index))).toStrictEqual([
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(largeIndexes.map((index) => largeSegment.hasIndex(index))).toStrictEqual([
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(largeIndexes.map((index) => largeFenwick.tryGet(index))).toStrictEqual([
      undefined,
      0,
      0,
      undefined,
      undefined,
      undefined,
    ]);
    expect(largeIndexes.map((index) => largeSegment.tryGet(index))).toStrictEqual([
      undefined,
      0,
      0,
      undefined,
      undefined,
      undefined,
    ]);
    expect(overIndexes.map((index) => overFenwick.hasIndex(index))).toStrictEqual([
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(overIndexes.map((index) => overSegment.hasIndex(index))).toStrictEqual([
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(overIndexes.map((index) => overFenwick.tryGet(index))).toStrictEqual([
      undefined,
      0,
      0,
      undefined,
      undefined,
      undefined,
    ]);
    expect(overIndexes.map((index) => overSegment.tryGet(index))).toStrictEqual([
      undefined,
      0,
      0,
      undefined,
      undefined,
      undefined,
    ]);
    expect([dynamicFenwick.hasIndex(2), dynamicFenwick.tryGet(2)]).toStrictEqual([true, 0]);
    expect([dynamicSegment.hasIndex(2), dynamicSegment.tryGet(2)]).toStrictEqual([true, 30]);
    expect([dynamicFenwick.hasIndex(3), dynamicSegment.hasIndex(3)]).toStrictEqual([false, false]);
    expect([dynamicFenwick.tryGet(3), dynamicSegment.tryGet(3)]).toStrictEqual([
      undefined,
      undefined,
    ]);

    expectTypeOf(fenwick.tryGet(0)).toEqualTypeOf<number | undefined>();
    expectTypeOf(segment.tryGet(0)).toEqualTypeOf<number | undefined>();
  });

  it("keeps tryGet and guards safe for any and branded indexes", () => {
    checkAnyFenwick(anyIndex);
    checkAnySegment(anyIndex);
    checkBrandedFenwick(brandedNumber(1));
    checkBrandedSegment(brandedNumber(1));

    expectTypeOf(fenwick.tryGet(brandedNumber(1))).toEqualTypeOf<number | undefined>();
    expectTypeOf(segment.tryGet(brandedNumber(1))).toEqualTypeOf<number | undefined>();

    expect(fenwickUntyped(anyIndex)).toStrictEqual([true, 20]);
    expect(segmentUntyped(anyIndex)).toStrictEqual([true, 20]);
    expect([fenwick.tryGet(brandedNumber(2)), segment.tryGet(brandedNumber(2))]).toStrictEqual([
      30, 30,
    ]);
  });
});

const checkRejectedMixedWords = (
  stored: `x${string}`,
  query: `x${string}` | `y${string}`
): `y${string}` => {
  const trie = Trie.of("fixed", stored);

  if (!trie.hasWord(query)) {
    // @ts-expect-error -- a mixed literal and pattern word set stays open
    const y: `y${string}` = query;

    return y;
  }

  return "y";
};

const checkRejectedUnionWords = (
  stored: `x${string}`,
  flag: boolean,
  query: `x${string}` | `y${string}`
): `y${string}` => {
  const trie = flag ? Trie.of(stored) : Trie.of("a", "b");

  if (!trie.hasWord(query)) {
    // @ts-expect-error -- an open alternative keeps a union receiver open
    const y: `y${string}` = query;

    return y;
  }

  return "y";
};

export const rejected = (): void => {
  const heap = MutableHeap.of(compareNumbers, 1, 2);

  // @ts-expect-error -- closed item union rejects new items
  heap.push(3);

  const stack = new MutableStack();
  const queue = new MutableQueue();
  const deque = new MutableDeque();
  const cache = new LruCache(2);

  // @ts-expect-error -- Write the item type: new MutableStack<number>()
  stack.push(1);
  // @ts-expect-error -- Write the item type: new MutableQueue<number>()
  queue.enqueue(1);
  // @ts-expect-error -- Write the item type: new MutableDeque<number>()
  deque.pushBack(1);
  // @ts-expect-error -- Write the key type: new LruCache<string, number>()
  cache.set("a", 1);
  // @ts-expect-error -- Write the value type: new LruCache<string, number>()
  cache.set("a", 1);

  const stringHeap = MutableHeap.of(compareStrings, "a", "b");

  // @ts-expect-error -- closed string item union rejects new items
  stringHeap.push("c");

  const indexed = IndexedHeap.of(compareNumbers, ["a", 1], ["b", 2]);

  indexed.set("a", 99);
  // @ts-expect-error -- closed key set rejects unknown keys
  indexed.set("c", 3);
  // @ts-expect-error -- closed key set rejects unknown keys
  indexed.get("c");
  // @ts-expect-error -- closed key set rejects unknown keys
  indexed.has("c");
  // @ts-expect-error -- closed key set rejects unknown keys
  indexed.delete("c");

  const lru = LruCache.of(2, ["a", 1], ["b", 2]);

  lru.set("a", 99);
  // @ts-expect-error -- closed key set rejects unknown keys
  lru.set("c", 3);
  // @ts-expect-error -- closed key set rejects unknown keys
  lru.get("c");
  // @ts-expect-error -- closed key set rejects unknown keys
  lru.has("c");
  // @ts-expect-error -- closed key set rejects unknown keys
  lru.delete("c");

  checkRejectedMixedWords("x", "x");
  checkRejectedUnionWords("x", true, "x");
};

describe("nonliteral numeric subtypes", () => {
  it("treats brands and numeric enums like number instead of literals", () => {
    expectTypeOf<IsPlainNumberLiteral<0>>().toEqualTypeOf<true>();
    expectTypeOf<IsPlainNumberLiteral<RequiredBrandNumber>>().toEqualTypeOf<false>();
    expectTypeOf<IsPlainNumberLiteral<NumericEnum>>().toEqualTypeOf<false>();
    expectTypeOf<SingleDimension<RequiredBrandNumber>>().toEqualTypeOf<never>();
    expectTypeOf<SingleDimension<NumericEnum>>().toEqualTypeOf<never>();
    expectTypeOf<StaticDimensionDigits<RequiredBrandNumber>>().toEqualTypeOf<never>();
    expectTypeOf<IndexUnion<RequiredBrandNumber>>().toEqualTypeOf<never>();
    expectTypeOf<At<readonly [1, 2, 3], RequiredBrandNumber>>().toEqualTypeOf<
      1 | 2 | 3 | undefined
    >();
    expectTypeOf<At<readonly [1, 2, 3], NumericEnum>>().toEqualTypeOf<1 | 2 | 3 | undefined>();
    expectTypeOf<NextIndex<3>>().toEqualTypeOf<4>();
    expectTypeOf<NextIndex<RequiredBrandNumber>>().toEqualTypeOf<number>();
    expectTypeOf<NextIndex<NumericEnum>>().toEqualTypeOf<number>();
    expectTypeOf<CanonicalDigits<`${RequiredBrandNumber}`>>().toEqualTypeOf<never>();
    expectTypeOf<ValidFrom<RequiredBrandNumber>>().toEqualTypeOf<never>();
  });
});
