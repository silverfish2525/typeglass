import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { compareNumbers } from "../src/comparator";
import { BitSet } from "../src/mutable/bit-set";
import { BloomFilter } from "../src/mutable/bloom-filter";
import { MutableDeque } from "../src/mutable/deque";
import { DisjointSet } from "../src/mutable/disjoint-set";
import { FenwickTree } from "../src/mutable/fenwick-tree";
import { MutableHeap } from "../src/mutable/heap";
import { IndexedHeap } from "../src/mutable/indexed-heap";
import { MutableIntervalMap } from "../src/mutable/interval-map";
import { LazySegmentTree } from "../src/mutable/lazy-segment-tree";
import { LfuCache } from "../src/mutable/lfu-cache";
import { LruCache } from "../src/mutable/lru-cache";
import { MutableMultiMap } from "../src/mutable/multi-map";
import { MutableMultiSet } from "../src/mutable/multi-set";
import { MutableOrderedMap } from "../src/mutable/ordered-map";
import { MutableOrderedSet } from "../src/mutable/ordered-set";
import { MutableQueue } from "../src/mutable/queue";
import { SegmentTree } from "../src/mutable/segment-tree";
import { MutableSequence } from "../src/mutable/sequence";
import { MutableStack } from "../src/mutable/stack";
import { MutableTrie } from "../src/mutable/trie";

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

export const rejectedBorrowedWrites = (): void => {
  const narrowStack = MutableStack.of("red");
  const wideStack = MutableStack.from<string>(["red"]);
  const narrowQueue = MutableQueue.of("red");
  const wideQueue = MutableQueue.from<string>(["red"]);
  const narrowDeque = MutableDeque.of("red");
  const wideDeque = MutableDeque.from<string>(["red"]);
  const narrowSequence = MutableSequence.of("red");
  const wideSequence = MutableSequence.from<string>(["red"]);
  const narrowHeap = MutableHeap.of(compareNumbers, 1);
  const wideHeap = MutableHeap.from([1], compareNumbers);
  const narrowOrderedMap = new MutableOrderedMap<1, "a">(compareNumbers);
  const wideOrderedMap = new MutableOrderedMap<number, string>(compareNumbers);
  const narrowOrderedSet = new MutableOrderedSet<1>(compareNumbers);
  const wideOrderedSet = new MutableOrderedSet<number>(compareNumbers);
  const narrowIntervalMap = new MutableIntervalMap<1 | 2, "a">(compareNumbers);
  const wideIntervalMap = new MutableIntervalMap<number, string>(compareNumbers);
  const narrowMultiMap = new MutableMultiMap<1, "a">(compareNumbers);
  const wideMultiMap = new MutableMultiMap<number, string>(compareNumbers);
  const narrowMultiSet = new MutableMultiSet<1>(compareNumbers);
  const wideMultiSet = new MutableMultiSet<number>(compareNumbers);
  const narrowDisjoint = DisjointSet.of("a");
  const wideDisjoint = DisjointSet.from<string>(["a"]);
  const narrowIndexedHeap = IndexedHeap.from<"a", 1>([["a", 1]], compareNumbers);
  const wideIndexedHeap = IndexedHeap.from<string, number>([["a", 1]], compareNumbers);
  const narrowLru = LruCache.from<"a", 1>([["a", 1]], 2);
  const wideLru = LruCache.from<string, number>([["a", 1]], 2);
  const narrowLfu = LfuCache.from<"a", 1>([["a", 1]], 2);
  const wideLfu = LfuCache.from<string, number>([["a", 1]], 2);
  const segmentItems: readonly [1, 2] = [1, 2];

  const narrowSegment = SegmentTree.from<typeof segmentItems, 1 | 2>(
    segmentItems,
    (left: 1 | 2, right: 1 | 2) => (left === 2 && right === 2 ? 2 : 1),
    1
  );

  const wideSegment = SegmentTree.from<typeof segmentItems, number>(
    segmentItems,
    (left, right) => left + right,
    0
  );

  const narrowLazy = LazySegmentTree.from<typeof segmentItems, 1 | 2, 1 | 2>(segmentItems, {
    combine: (left: 1 | 2, right: 1 | 2) => (left === 2 && right === 2 ? 2 : 1),
    identity: 1,
    apply: (update: 1 | 2, value: 1 | 2) => (update === 2 ? 2 : value),
    compose: (newer: 1 | 2, older: 1 | 2) => (newer === 2 ? 2 : older),
  });

  const wideLazy = LazySegmentTree.from<typeof segmentItems, number, number>(segmentItems, {
    combine: (left, right) => left + right,
    identity: 0,
    apply: (update, value) => value + update,
    compose: (newer, older) => newer + older,
  });

  // @ts-expect-error -- a borrowed push call rejects a differently typed receiver
  narrowStack.push.call(wideStack, "red");
  // @ts-expect-error -- a borrowed push apply rejects a differently typed receiver
  narrowStack.push.apply(wideStack, ["red"]);
  // @ts-expect-error -- binding push to a differently typed receiver is rejected
  narrowStack.push.bind(wideStack);
  // @ts-expect-error -- a borrowed push call rejects a differently typed receiver
  wideStack.push.call(narrowStack, "red");
  // @ts-expect-error -- a borrowed push apply rejects a differently typed receiver
  wideStack.push.apply(narrowStack, ["red"]);
  // @ts-expect-error -- binding push to a differently typed receiver is rejected
  wideStack.push.bind(narrowStack);
  // @ts-expect-error -- a borrowed enqueue call rejects a differently typed receiver
  narrowQueue.enqueue.call(wideQueue, "red");
  // @ts-expect-error -- a borrowed enqueue apply rejects a differently typed receiver
  narrowQueue.enqueue.apply(wideQueue, ["red"]);
  // @ts-expect-error -- binding enqueue to a differently typed receiver is rejected
  narrowQueue.enqueue.bind(wideQueue);
  // @ts-expect-error -- a borrowed enqueue call rejects a differently typed receiver
  wideQueue.enqueue.call(narrowQueue, "red");
  // @ts-expect-error -- a borrowed enqueue apply rejects a differently typed receiver
  wideQueue.enqueue.apply(narrowQueue, ["red"]);
  // @ts-expect-error -- binding enqueue to a differently typed receiver is rejected
  wideQueue.enqueue.bind(narrowQueue);
  // @ts-expect-error -- a borrowed pushFront call rejects a differently typed receiver
  narrowDeque.pushFront.call(wideDeque, "red");
  // @ts-expect-error -- a borrowed pushFront apply rejects a differently typed receiver
  narrowDeque.pushFront.apply(wideDeque, ["red"]);
  // @ts-expect-error -- binding pushFront to a differently typed receiver is rejected
  narrowDeque.pushFront.bind(wideDeque);
  // @ts-expect-error -- a borrowed pushFront call rejects a differently typed receiver
  wideDeque.pushFront.call(narrowDeque, "red");
  // @ts-expect-error -- a borrowed pushFront apply rejects a differently typed receiver
  wideDeque.pushFront.apply(narrowDeque, ["red"]);
  // @ts-expect-error -- binding pushFront to a differently typed receiver is rejected
  wideDeque.pushFront.bind(narrowDeque);
  // @ts-expect-error -- a borrowed pushBack call rejects a differently typed receiver
  narrowDeque.pushBack.call(wideDeque, "red");
  // @ts-expect-error -- a borrowed pushBack apply rejects a differently typed receiver
  narrowDeque.pushBack.apply(wideDeque, ["red"]);
  // @ts-expect-error -- binding pushBack to a differently typed receiver is rejected
  narrowDeque.pushBack.bind(wideDeque);
  // @ts-expect-error -- a borrowed pushBack call rejects a differently typed receiver
  wideDeque.pushBack.call(narrowDeque, "red");
  // @ts-expect-error -- a borrowed pushBack apply rejects a differently typed receiver
  wideDeque.pushBack.apply(narrowDeque, ["red"]);
  // @ts-expect-error -- binding pushBack to a differently typed receiver is rejected
  wideDeque.pushBack.bind(narrowDeque);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  narrowSequence.set.call(wideSequence, 0, "red");
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  narrowSequence.set.apply(wideSequence, [0, "red"]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  narrowSequence.set.bind(wideSequence);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  wideSequence.set.call(narrowSequence, 0, "red");
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  wideSequence.set.apply(narrowSequence, [0, "red"]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  wideSequence.set.bind(narrowSequence);
  // @ts-expect-error -- a borrowed push call rejects a differently typed receiver
  narrowSequence.push.call(wideSequence, "red");
  // @ts-expect-error -- a borrowed push apply rejects a differently typed receiver
  narrowSequence.push.apply(wideSequence, ["red"]);
  // @ts-expect-error -- binding push to a differently typed receiver is rejected
  narrowSequence.push.bind(wideSequence);
  // @ts-expect-error -- a borrowed push call rejects a differently typed receiver
  wideSequence.push.call(narrowSequence, "red");
  // @ts-expect-error -- a borrowed push apply rejects a differently typed receiver
  wideSequence.push.apply(narrowSequence, ["red"]);
  // @ts-expect-error -- binding push to a differently typed receiver is rejected
  wideSequence.push.bind(narrowSequence);
  // @ts-expect-error -- a borrowed insert call rejects a differently typed receiver
  narrowSequence.insert.call(wideSequence, 0, "red");
  // @ts-expect-error -- a borrowed insert apply rejects a differently typed receiver
  narrowSequence.insert.apply(wideSequence, [0, "red"]);
  // @ts-expect-error -- binding insert to a differently typed receiver is rejected
  narrowSequence.insert.bind(wideSequence);
  // @ts-expect-error -- a borrowed insert call rejects a differently typed receiver
  wideSequence.insert.call(narrowSequence, 0, "red");
  // @ts-expect-error -- a borrowed insert apply rejects a differently typed receiver
  wideSequence.insert.apply(narrowSequence, [0, "red"]);
  // @ts-expect-error -- binding insert to a differently typed receiver is rejected
  wideSequence.insert.bind(narrowSequence);
  // @ts-expect-error -- a borrowed append call rejects a differently typed receiver
  narrowSequence.append.call(wideSequence, narrowSequence);
  // @ts-expect-error -- a borrowed append apply rejects a differently typed receiver
  narrowSequence.append.apply(wideSequence, [narrowSequence]);
  // @ts-expect-error -- binding append to a differently typed receiver is rejected
  narrowSequence.append.bind(wideSequence);
  // @ts-expect-error -- a borrowed append call rejects a differently typed receiver
  wideSequence.append.call(narrowSequence, wideSequence);
  // @ts-expect-error -- a borrowed append apply rejects a differently typed receiver
  wideSequence.append.apply(narrowSequence, [wideSequence]);
  // @ts-expect-error -- binding append to a differently typed receiver is rejected
  wideSequence.append.bind(narrowSequence);
  // @ts-expect-error -- a borrowed push call rejects a differently typed receiver
  narrowHeap.push.call(wideHeap, 1);
  // @ts-expect-error -- a borrowed push apply rejects a differently typed receiver
  narrowHeap.push.apply(wideHeap, [1]);
  // @ts-expect-error -- binding push to a differently typed receiver is rejected
  narrowHeap.push.bind(wideHeap);
  // @ts-expect-error -- a borrowed push call rejects a differently typed receiver
  wideHeap.push.call(narrowHeap, 1);
  // @ts-expect-error -- a borrowed push apply rejects a differently typed receiver
  wideHeap.push.apply(narrowHeap, [1]);
  // @ts-expect-error -- binding push to a differently typed receiver is rejected
  wideHeap.push.bind(narrowHeap);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  narrowOrderedMap.set.call(wideOrderedMap, 1, "a");
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  narrowOrderedMap.set.apply(wideOrderedMap, [1, "a"]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  narrowOrderedMap.set.bind(wideOrderedMap);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  wideOrderedMap.set.call(narrowOrderedMap, 1, "a");
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  wideOrderedMap.set.apply(narrowOrderedMap, [1, "a"]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  wideOrderedMap.set.bind(narrowOrderedMap);
  // @ts-expect-error -- a borrowed add call rejects a differently typed receiver
  narrowOrderedSet.add.call(wideOrderedSet, 1);
  // @ts-expect-error -- a borrowed add apply rejects a differently typed receiver
  narrowOrderedSet.add.apply(wideOrderedSet, [1]);
  // @ts-expect-error -- binding add to a differently typed receiver is rejected
  narrowOrderedSet.add.bind(wideOrderedSet);
  // @ts-expect-error -- a borrowed add call rejects a differently typed receiver
  wideOrderedSet.add.call(narrowOrderedSet, 1);
  // @ts-expect-error -- a borrowed add apply rejects a differently typed receiver
  wideOrderedSet.add.apply(narrowOrderedSet, [1]);
  // @ts-expect-error -- binding add to a differently typed receiver is rejected
  wideOrderedSet.add.bind(narrowOrderedSet);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  narrowIntervalMap.set.call(wideIntervalMap, 1, 2, "a");
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  narrowIntervalMap.set.apply(wideIntervalMap, [1, 2, "a"]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  narrowIntervalMap.set.bind(wideIntervalMap);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  wideIntervalMap.set.call(narrowIntervalMap, 1, 2, "a");
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  wideIntervalMap.set.apply(narrowIntervalMap, [1, 2, "a"]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  wideIntervalMap.set.bind(narrowIntervalMap);
  // @ts-expect-error -- a borrowed add call rejects a differently typed receiver
  narrowMultiMap.add.call(wideMultiMap, 1, "a");
  // @ts-expect-error -- a borrowed add apply rejects a differently typed receiver
  narrowMultiMap.add.apply(wideMultiMap, [1, "a"]);
  // @ts-expect-error -- binding add to a differently typed receiver is rejected
  narrowMultiMap.add.bind(wideMultiMap);
  // @ts-expect-error -- a borrowed add call rejects a differently typed receiver
  wideMultiMap.add.call(narrowMultiMap, 1, "a");
  // @ts-expect-error -- a borrowed add apply rejects a differently typed receiver
  wideMultiMap.add.apply(narrowMultiMap, [1, "a"]);
  // @ts-expect-error -- binding add to a differently typed receiver is rejected
  wideMultiMap.add.bind(narrowMultiMap);
  // @ts-expect-error -- a borrowed add call rejects a differently typed receiver
  narrowMultiSet.add.call(wideMultiSet, 1);
  // @ts-expect-error -- a borrowed add apply rejects a differently typed receiver
  narrowMultiSet.add.apply(wideMultiSet, [1]);
  // @ts-expect-error -- binding add to a differently typed receiver is rejected
  narrowMultiSet.add.bind(wideMultiSet);
  // @ts-expect-error -- a borrowed add call rejects a differently typed receiver
  wideMultiSet.add.call(narrowMultiSet, 1);
  // @ts-expect-error -- a borrowed add apply rejects a differently typed receiver
  wideMultiSet.add.apply(narrowMultiSet, [1]);
  // @ts-expect-error -- binding add to a differently typed receiver is rejected
  wideMultiSet.add.bind(narrowMultiSet);
  // @ts-expect-error -- a borrowed add call rejects a differently typed receiver
  narrowDisjoint.add.call(wideDisjoint, "a");
  // @ts-expect-error -- a borrowed add apply rejects a differently typed receiver
  narrowDisjoint.add.apply(wideDisjoint, ["a"]);
  // @ts-expect-error -- binding add to a differently typed receiver is rejected
  narrowDisjoint.add.bind(wideDisjoint);
  // @ts-expect-error -- a borrowed add call rejects a differently typed receiver
  wideDisjoint.add.call(narrowDisjoint, "a");
  // @ts-expect-error -- a borrowed add apply rejects a differently typed receiver
  wideDisjoint.add.apply(narrowDisjoint, ["a"]);
  // @ts-expect-error -- binding add to a differently typed receiver is rejected
  wideDisjoint.add.bind(narrowDisjoint);
  // @ts-expect-error -- a borrowed union call rejects a differently typed receiver
  narrowDisjoint.union.call(wideDisjoint, "a", "a");
  // @ts-expect-error -- a borrowed union apply rejects a differently typed receiver
  narrowDisjoint.union.apply(wideDisjoint, ["a", "a"]);
  // @ts-expect-error -- binding union to a differently typed receiver is rejected
  narrowDisjoint.union.bind(wideDisjoint);
  // @ts-expect-error -- a borrowed union call rejects a differently typed receiver
  wideDisjoint.union.call(narrowDisjoint, "a", "a");
  // @ts-expect-error -- a borrowed union apply rejects a differently typed receiver
  wideDisjoint.union.apply(narrowDisjoint, ["a", "a"]);
  // @ts-expect-error -- binding union to a differently typed receiver is rejected
  wideDisjoint.union.bind(narrowDisjoint);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  narrowIndexedHeap.set.call(wideIndexedHeap, "a", 1);
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  narrowIndexedHeap.set.apply(wideIndexedHeap, ["a", 1]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  narrowIndexedHeap.set.bind(wideIndexedHeap);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  wideIndexedHeap.set.call(narrowIndexedHeap, "a", 1);
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  wideIndexedHeap.set.apply(narrowIndexedHeap, ["a", 1]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  wideIndexedHeap.set.bind(narrowIndexedHeap);
  // @ts-expect-error -- a borrowed improve call rejects a differently typed receiver
  narrowIndexedHeap.improve.call(wideIndexedHeap, "a", 1);
  // @ts-expect-error -- a borrowed improve apply rejects a differently typed receiver
  narrowIndexedHeap.improve.apply(wideIndexedHeap, ["a", 1]);
  // @ts-expect-error -- binding improve to a differently typed receiver is rejected
  narrowIndexedHeap.improve.bind(wideIndexedHeap);
  // @ts-expect-error -- a borrowed improve call rejects a differently typed receiver
  wideIndexedHeap.improve.call(narrowIndexedHeap, "a", 1);
  // @ts-expect-error -- a borrowed improve apply rejects a differently typed receiver
  wideIndexedHeap.improve.apply(narrowIndexedHeap, ["a", 1]);
  // @ts-expect-error -- binding improve to a differently typed receiver is rejected
  wideIndexedHeap.improve.bind(narrowIndexedHeap);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  narrowLru.set.call(wideLru, "a", 1);
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  narrowLru.set.apply(wideLru, ["a", 1]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  narrowLru.set.bind(wideLru);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  wideLru.set.call(narrowLru, "a", 1);
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  wideLru.set.apply(narrowLru, ["a", 1]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  wideLru.set.bind(narrowLru);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  narrowLfu.set.call(wideLfu, "a", 1);
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  narrowLfu.set.apply(wideLfu, ["a", 1]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  narrowLfu.set.bind(wideLfu);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  wideLfu.set.call(narrowLfu, "a", 1);
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  wideLfu.set.apply(narrowLfu, ["a", 1]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  wideLfu.set.bind(narrowLfu);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  narrowSegment.set.call(wideSegment, 0, 1);
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  narrowSegment.set.apply(wideSegment, [0, 1]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  narrowSegment.set.bind(wideSegment);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  wideSegment.set.call(narrowSegment, 0, 1);
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  wideSegment.set.apply(narrowSegment, [0, 1]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  wideSegment.set.bind(narrowSegment);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  narrowLazy.set.call(wideLazy, 0, 1);
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  narrowLazy.set.apply(wideLazy, [0, 1]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  narrowLazy.set.bind(wideLazy);
  // @ts-expect-error -- a borrowed set call rejects a differently typed receiver
  wideLazy.set.call(narrowLazy, 0, 1);
  // @ts-expect-error -- a borrowed set apply rejects a differently typed receiver
  wideLazy.set.apply(narrowLazy, [0, 1]);
  // @ts-expect-error -- binding set to a differently typed receiver is rejected
  wideLazy.set.bind(narrowLazy);
  // @ts-expect-error -- a borrowed update call rejects a differently typed receiver
  narrowLazy.update.call(wideLazy, 0, 1, 1);
  // @ts-expect-error -- a borrowed update apply rejects a differently typed receiver
  narrowLazy.update.apply(wideLazy, [0, 1, 1]);
  // @ts-expect-error -- binding update to a differently typed receiver is rejected
  narrowLazy.update.bind(wideLazy);
  // @ts-expect-error -- a borrowed update call rejects a differently typed receiver
  wideLazy.update.call(narrowLazy, 0, 1, 1);
  // @ts-expect-error -- a borrowed update apply rejects a differently typed receiver
  wideLazy.update.apply(narrowLazy, [0, 1, 1]);
  // @ts-expect-error -- binding update to a differently typed receiver is rejected
  wideLazy.update.bind(narrowLazy);

  expect([
    narrowStack,
    narrowQueue,
    narrowDeque,
    narrowSequence,
    narrowHeap,
    narrowOrderedMap,
    narrowOrderedSet,
    narrowIntervalMap,
    narrowMultiMap,
    narrowMultiSet,
    narrowDisjoint,
    narrowIndexedHeap,
    narrowLru,
    narrowLfu,
    narrowSegment,
    narrowLazy,
  ]).toHaveLength(16);
};

class DerivedWriteStack extends MutableStack<string> {
  public readonly label = "derived";
}

const pushGeneric = <T>(stack: MutableStack<T>, item: T): T | undefined => {
  stack.push(item);

  return stack.peek();
};

describe("borrowed writes and write evidence", () => {
  it("keeps same-type borrowed calls working without a runtime field", () => {
    const stack = MutableStack.from<string>(["red"]);
    const bound = stack.push.bind(stack);

    bound("green");

    const genericStack = MutableStack.from<string>(["red"]);

    expectTypeOf(pushGeneric(genericStack, "blue")).toEqualTypeOf<string | undefined>();

    const pick: Pick<MutableStack<"red">, "push"> = MutableStack.of("red");
    const readonly: Readonly<MutableStack<"red">> = MutableStack.of("red");
    const derived = new DerivedWriteStack();

    pick.push("red");
    readonly.push("red");
    derived.push("string");

    expect(pushGeneric(genericStack, "pink")).toBe("pink");
    expect(Object.keys(stack)).toStrictEqual([]);
    expect(Object.keys(derived)).toStrictEqual(["label"]);
    expect(Object.hasOwn(stack, "~writes")).toBe(false);
    expect(stack.size).toBe(2);
    expect(derived.peek()).toBe("string");
    expect(readonly.peek()).toBe("red");
  });
});
