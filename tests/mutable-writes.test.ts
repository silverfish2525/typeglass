import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import {
  BitSet,
  BloomFilter,
  DisjointSet,
  FenwickTree,
  IndexedHeap,
  LazySegmentTree,
  LfuCache,
  LruCache,
  MutableDeque,
  MutableHeap,
  MutableIntervalMap,
  MutableMultiMap,
  MutableMultiSet,
  MutableOrderedMap,
  MutableOrderedSet,
  MutableQueue,
  MutableSequence,
  MutableStack,
  MutableTrie,
  SegmentTree,
  compareNumbers,
} from "../src";

const exactWrites: readonly (readonly [name: string, check: () => void])[] = [
  [
    "MutableStack",
    () => {
      const stack = MutableStack.of("red");
      const exact: Pick<MutableStack<"red">, "push"> = stack;

      exact.push("red");

      const read: "red" | undefined = stack.peek();

      expectTypeOf(stack.peek()).toEqualTypeOf<"red" | undefined>();

      expect(read).toBe("red");
    },
  ],
  [
    "MutableQueue",
    () => {
      const queue = MutableQueue.of(1);
      const exact: Readonly<MutableQueue<1>> = queue;

      exact.enqueue(1);

      const read: 1 | undefined = queue.peek();

      expectTypeOf(queue.peek()).toEqualTypeOf<1 | undefined>();

      expect(read).toBe(1);
    },
  ],
  [
    "MutableDeque",
    () => {
      const deque = MutableDeque.of(1);
      const front: Pick<MutableDeque<1>, "pushFront"> = deque;
      const back: Pick<MutableDeque<1>, "pushBack"> = deque;

      front.pushFront(1);
      back.pushBack(1);

      const read: 1 | undefined = deque.at(0);

      expectTypeOf(deque.at(-1)).toEqualTypeOf<1 | undefined>();

      expect(read).toBe(1);
      expect(deque.size).toBe(3);
    },
  ],
  [
    "MutableSequence",
    () => {
      const sequence = MutableSequence.of(1);
      const set: Pick<MutableSequence<1>, "set"> = sequence;
      const push: Pick<MutableSequence<1>, "push"> = sequence;
      const insert: Pick<MutableSequence<1>, "insert"> = sequence;

      set.set(0, 1).set(0, 1);
      push.push(1);
      insert.insert(1, 1);
      sequence.append(MutableSequence.of(1));

      const read: readonly 1[] = sequence.toArray();

      expect(read).toStrictEqual([1, 1, 1, 1]);
    },
  ],
  [
    "MutableHeap",
    () => {
      const heap = MutableHeap.of(compareNumbers, 1);
      const exact: Pick<MutableHeap<1>, "push"> = heap;

      exact.push(1);

      const read: 1 | undefined = heap.peek();

      expect(read).toBe(1);
      expect(heap.size).toBe(2);
    },
  ],
  [
    "MutableOrderedMap",
    () => {
      const map = new MutableOrderedMap<1, "a">(compareNumbers);
      const exact: Pick<MutableOrderedMap<1, "a">, "set"> = map;

      exact.set(1, "a").set(1, "a");

      const read: "a" | undefined = map.get(1);

      expect(read).toBe("a");
    },
  ],
  [
    "MutableOrderedSet",
    () => {
      const set = new MutableOrderedSet<1>(compareNumbers);
      const exact: Pick<MutableOrderedSet<1>, "add"> = set;

      exact.add(1).add(1);

      const read: 1 | undefined = set.at(0);

      expect(read).toBe(1);
      expect(set.size).toBe(1);
    },
  ],
  [
    "MutableIntervalMap",
    () => {
      const map = new MutableIntervalMap<1 | 2, "a">(compareNumbers);
      const exact: Pick<MutableIntervalMap<1 | 2, "a">, "set"> = map;

      exact.set(1, 2, "a").set(1, 2, "a");

      const read: "a" | undefined = map.get(1);

      expect(read).toBe("a");
    },
  ],
  [
    "MutableMultiMap",
    () => {
      const map = new MutableMultiMap<1, "a">(compareNumbers);
      const exact: Pick<MutableMultiMap<1, "a">, "add"> = map;

      exact.add(1, "a").add(1, "a");

      const read: readonly "a"[] = map.getAll(1);

      expect(read).toStrictEqual(["a", "a"]);
    },
  ],
  [
    "MutableMultiSet",
    () => {
      const set = new MutableMultiSet<1>(compareNumbers);
      const exact: Pick<MutableMultiSet<1>, "add"> = set;

      exact.add(1).add(1);

      const read: 1 | undefined = set.at(0);

      expect(read).toBe(1);
      expect(set.count(1)).toBe(2);
    },
  ],
  [
    "MutableTrie",
    () => {
      const trie = new MutableTrie();
      const exact: Pick<MutableTrie, "add"> = trie;

      exact.add("x").add("x");

      expect(trie.has("x")).toBe(true);
      expect(trie.size).toBe(1);
    },
  ],
  [
    "DisjointSet",
    () => {
      const set = DisjointSet.of("a");
      const exact: Pick<DisjointSet<"a">, "add"> = set;

      exact.add("a");

      const read: "a" = set.find("a");

      expectTypeOf(set.find("a")).toEqualTypeOf<"a">();

      expect(read).toBe("a");
      expect(set.size).toBe(1);
    },
  ],
  [
    "IndexedHeap",
    () => {
      const heap = IndexedHeap.of(compareNumbers, ["a", 1]);
      const set: Pick<IndexedHeap<"a", number>, "set"> = heap;
      const improve: Pick<IndexedHeap<"a", number>, "improve"> = heap;

      set.set("a", 2);
      improve.improve("a", 1);

      const read: number | undefined = heap.get("a");

      expect(read).toBe(1);
    },
  ],
  [
    "LruCache",
    () => {
      const cache = LruCache.of(2, ["a", 1]);
      const exact: Pick<LruCache<"a", number>, "set"> = cache;

      exact.set("a", 2);

      const read: number | undefined = cache.get("a");

      expect(read).toBe(2);
    },
  ],
  [
    "LfuCache",
    () => {
      const cache = LfuCache.of(2, ["a", 1]);
      const exact: Pick<LfuCache<"a", number>, "set"> = cache;

      exact.set("a", 2);

      const read: number | undefined = cache.peek("a");

      expect(read).toBe(2);
    },
  ],
  [
    "SegmentTree",
    () => {
      const tree = SegmentTree.from([1, 2], (left: number, right: number) => left + right, 0);
      const exact: Pick<SegmentTree<number, 2>, "set"> = tree;

      exact.set(0, 2);

      const read: number = tree.get(0);

      expect(read).toBe(2);
    },
  ],
  [
    "LazySegmentTree",
    () => {
      const tree = LazySegmentTree.from([1, 2], {
        combine: (left: number, right: number) => left + right,
        identity: 0,
        apply: (update: number, value: number) => value + update,
        compose: (newer: number, older: number) => newer + older,
      });

      const set: Pick<LazySegmentTree<number, number, 2>, "set"> = tree;
      const update: Pick<LazySegmentTree<number, number, 2>, "update"> = tree;

      set.set(0, 2);
      update.update(0, 1, 1);

      const read: number = tree.get(0);

      expect(read).toBe(3);
    },
  ],
  [
    "FenwickTree",
    () => {
      const tree = FenwickTree.zeros(3);
      const set: Pick<FenwickTree<3>, "set"> = tree;
      const add: Pick<FenwickTree<3>, "add"> = tree;

      set.set(0, 2);
      add.add(0, 1);

      const read: number = tree.get(0);

      expect(read).toBe(3);
    },
  ],
  [
    "BitSet",
    () => {
      const bits = BitSet.empty(4);
      const add: Pick<BitSet<4>, "add"> = bits;
      const toggle: Pick<BitSet<4>, "toggle"> = bits;
      const union: Pick<BitSet<4>, "unionWith"> = bits;

      add.add(1);
      toggle.toggle(2);
      union.unionWith(BitSet.from(4, [3]));

      expect([bits.has(1), bits.has(2), bits.has(3)]).toStrictEqual([true, true, true]);
    },
  ],
  [
    "BloomFilter",
    () => {
      const filter = new BloomFilter({ capacity: 10, errorRate: 0.1 });
      const add: Pick<BloomFilter, "add"> = filter;

      add.add("x");

      expect(filter.mightHave("x")).toBe(true);
    },
  ],
];

// The regression probes from the audit: a valid write through the team's exact type keeps the value.
const stackWithMethodTarget = MutableStack.of("red");

// TypeScript cannot reject a target declared with a method signature; docs/limitations.md records this.
// oxlint-disable-next-line typescript/method-signature-style -- The limitation must be demonstrated with a method target.
const methodTarget: { push(value: string): void } = stackWithMethodTarget;

export const rejectedWiderWrites = (): void => {
  const stack = MutableStack.of("red");

  // @ts-expect-error -- a Pick view widens the stored item type
  const stackPick: Pick<MutableStack<string>, "push"> = stack;
  // @ts-expect-error -- a Readonly view widens the stored item type
  const stackReadonly: Readonly<MutableStack<string>> = stack;
  // @ts-expect-error -- a Partial view widens the stored item type
  const stackPartial: Partial<MutableStack<string>> = stack;
  // @ts-expect-error -- an Omit view widens the stored item type
  const stackOmit: Omit<MutableStack<string>, "peek"> = stack;
  // @ts-expect-error -- an intersection widens the stored item type
  const stackIntersection: MutableStack<string> & { extra: 1 } = stack;
  // @ts-expect-error -- an Object.assign result widens the stored item type
  const stackAssigned: MutableStack<string> = Object.assign(stack, { extra: 1 });
  // @ts-expect-error -- a function-valued writer accepts a wider item type
  const stackFunction: { push: (value: string) => void } = stack;

  const queue = MutableQueue.of(1);

  // @ts-expect-error -- a Readonly view widens the stored item type
  const queueReadonly: Readonly<MutableQueue<number>> = queue;
  // @ts-expect-error -- a Pick view widens the stored item type
  const queuePick: Pick<MutableQueue<number>, "enqueue"> = queue;

  const deque = MutableDeque.of(1);

  // @ts-expect-error -- a Pick view widens the stored item type
  const dequeFront: Pick<MutableDeque<number>, "pushFront"> = deque;
  // @ts-expect-error -- a Pick view widens the stored item type
  const dequeBack: Pick<MutableDeque<number>, "pushBack"> = deque;

  const sequence = MutableSequence.of(1);

  // @ts-expect-error -- a Pick view widens the stored item type
  const sequenceSet: Pick<MutableSequence<number>, "set"> = sequence;
  // @ts-expect-error -- a Pick view widens the stored item type
  const sequencePush: Pick<MutableSequence<number>, "push"> = sequence;
  // @ts-expect-error -- a Pick view widens the stored item type
  const sequenceInsert: Pick<MutableSequence<number>, "insert"> = sequence;
  // @ts-expect-error -- a Pick view widens the stored item type
  const sequenceAppend: Pick<MutableSequence<number>, "append"> = sequence;

  const heap = MutableHeap.of(compareNumbers, 1);

  // @ts-expect-error -- a Pick view widens the stored item type
  const heapPick: Pick<MutableHeap<number>, "push"> = heap;

  const orderedMap = new MutableOrderedMap<1, "a">(compareNumbers);

  // @ts-expect-error -- a Pick view widens the key and value types
  const orderedMapPick: Pick<MutableOrderedMap<number, string>, "set"> = orderedMap;
  // @ts-expect-error -- a Readonly view widens the key and value types
  const orderedMapReadonly: Readonly<MutableOrderedMap<number, string>> = orderedMap;

  const orderedSet = new MutableOrderedSet<1>(compareNumbers);

  // @ts-expect-error -- a Pick view widens the member type
  const orderedSetPick: Pick<MutableOrderedSet<number>, "add"> = orderedSet;

  const intervalMap = new MutableIntervalMap<1 | 2, "a">(compareNumbers);

  // @ts-expect-error -- a Pick view widens the key and value types
  const intervalMapPick: Pick<MutableIntervalMap<number, string>, "set"> = intervalMap;

  const multiMap = new MutableMultiMap<1, "a">(compareNumbers);

  // @ts-expect-error -- a Pick view widens the key and value types
  const multiMapPick: Pick<MutableMultiMap<number, string>, "add"> = multiMap;

  const multiSet = new MutableMultiSet<1>(compareNumbers);

  // @ts-expect-error -- a Pick view widens the member type
  const multiSetPick: Pick<MutableMultiSet<number>, "add"> = multiSet;

  const disjoint = DisjointSet.of("a");

  // @ts-expect-error -- a Pick view widens the element type
  const disjointPick: Pick<DisjointSet<string>, "add"> = disjoint;
  // @ts-expect-error -- a Pick view widens the element type
  const disjointUnion: Pick<DisjointSet<string>, "union"> = disjoint;

  const indexed = IndexedHeap.of(compareNumbers, ["a", 1]);

  // @ts-expect-error -- a Pick view widens the key and priority types
  const indexedSet: Pick<IndexedHeap<string, number>, "set"> = indexed;
  // @ts-expect-error -- a Pick view widens the key and priority types
  const indexedImprove: Pick<IndexedHeap<string, number>, "improve"> = indexed;

  const lru = LruCache.of(2, ["a", 1]);

  // @ts-expect-error -- a Pick view widens the key and value types
  const lruPick: Pick<LruCache<string, number>, "set"> = lru;

  const lfu = LfuCache.of(2, ["a", 1]);

  // @ts-expect-error -- a Pick view widens the key and value types
  const lfuPick: Pick<LfuCache<string, number>, "set"> = lfu;

  const narrowItems: readonly [1, 2] = [1, 2];

  const segment = SegmentTree.from<typeof narrowItems, 1 | 2>(
    narrowItems,
    (left: 1 | 2, right: 1 | 2) => (left === 2 && right === 2 ? 2 : 1),
    1
  );

  // @ts-expect-error -- a Pick view widens the stored item type
  const segmentPick: Pick<SegmentTree<number, 2>, "set"> = segment;
  const segmentExact: Pick<SegmentTree<1 | 2, 2>, "set"> = segment;

  segmentExact.set(0, 2);

  const lazy = LazySegmentTree.from<typeof narrowItems, 1 | 2, 1 | 2>(narrowItems, {
    combine: (left: 1 | 2, right: 1 | 2) => (left === 2 && right === 2 ? 2 : 1),
    identity: 1,
    apply: (update: 1 | 2, value: 1 | 2) => (update === 2 ? 2 : value),
    compose: (newer: 1 | 2, older: 1 | 2) => (newer === 2 ? 2 : older),
  });

  // @ts-expect-error -- a Pick view widens the stored item type
  const lazyPick: Pick<LazySegmentTree<number, number, 2>, "set"> = lazy;
  const lazyExact: Pick<LazySegmentTree<1 | 2, 1 | 2, 2>, "set"> = lazy;

  lazyExact.set(0, 1);

  expect([
    stackPick,
    stackReadonly,
    stackPartial,
    stackOmit,
    stackIntersection,
    stackAssigned,
    stackFunction,
    queueReadonly,
    queuePick,
    dequeFront,
    dequeBack,
    sequenceSet,
    sequencePush,
    sequenceInsert,
    sequenceAppend,
    heapPick,
    orderedMapPick,
    orderedMapReadonly,
    orderedSetPick,
    intervalMapPick,
    multiMapPick,
    multiSetPick,
    disjointPick,
    disjointUnion,
    indexedSet,
    indexedImprove,
    lruPick,
    lfuPick,
    segmentPick,
    lazyPick,
  ]).toHaveLength(30);
};

describe("mutable write receivers", () => {
  it("keeps exact structural views usable for every mutable class", () => {
    expect(
      exactWrites.map(([name, check]) => {
        check();

        return name;
      })
    ).toStrictEqual(exactWrites.map(([name]) => name));
  });

  it("allows a method signature target and narrow exact views", () => {
    const stack = MutableStack.of("red");
    const exact: Pick<MutableStack<"red">, "push"> = stack;
    const readonly: Readonly<MutableStack<"red">> = stack;

    exact.push("red");
    readonly.push("red");

    expectTypeOf(stack.peek()).toEqualTypeOf<"red" | undefined>();

    expect([methodTarget, stack.peek()]).toHaveLength(2);
    expect(methodTarget).toBe(stackWithMethodTarget);
  });
});
