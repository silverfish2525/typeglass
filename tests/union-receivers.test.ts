import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { shortestPath, topologicalSort } from "../src/algorithms/graph";
import { compareNumbers, compareStrings } from "../src/comparator";
import { Bits } from "../src/entries/bits";
import { Matrix } from "../src/entries/matrix";
import { TypedMap } from "../src/entries/typed-map";
import { WordMatcher } from "../src/entries/word-matcher";
import { DisjointSet } from "../src/mutable/disjoint-set";
import { Graph } from "../src/persistent/graph";
import { Heap } from "../src/persistent/heap";
import { List } from "../src/persistent/list";
import { OrderedSet } from "../src/persistent/ordered-set";
import { Queue } from "../src/persistent/queue";
import { Stack } from "../src/persistent/stack";
import { Trie } from "../src/persistent/trie";

/** One of two values, as after `isReady ? first : second`. */
const either = <First, Second>(first: First, second: Second): First | Second =>
  Date.now() > 0 ? second : first;

const compareDates = (left: Date, right: Date): number => left.getTime() - right.getTime();

const firstOfSet = <T>(set: Readonly<OrderedSet<T>>): T | undefined => set.first();

const widenReadonly = <T>(set: Readonly<OrderedSet<T>>): Readonly<OrderedSet<T | number>> =>
  // @ts-expect-error -- a Readonly ordered set view is invariant in its item type
  set;

describe("a value that can be one of several collections", () => {
  it("keeps a stack and a queue usable", () => {
    const stack = Stack.of(1);
    const pushed = either(stack, stack.push(2)).push(3);
    const queue = Queue.of("a");
    const [front] = either(queue, queue.enqueue("b")).dequeue();
    const maybe = either(Stack.empty(), stack).tryPeek();

    expectTypeOf(pushed.toArray()).toEqualTypeOf<readonly [1, 3] | readonly [1, 2, 3]>();
    expectTypeOf(front).toEqualTypeOf<"a">();
    expectTypeOf(maybe).toEqualTypeOf<1 | undefined>();

    expect(pushed.toArray()).toStrictEqual([1, 2, 3]);
    expect([front, maybe]).toStrictEqual(["a", 1]);

    // @ts-expect-error -- One of them is empty.
    expect(() => either(stack, Stack.empty()).pop()).toThrow(RangeError);
  });

  it("does not decide what only one of them proves", () => {
    const set = either(OrderedSet.of(1), OrderedSet.of(1, 2));
    const heap = either(Heap.of(5), Heap.of(3, 4));
    const words = either(Trie.of("a"), Trie.of("a", "b"));

    expectTypeOf(set.has(1)).toEqualTypeOf<true>();
    expectTypeOf(set.has(2)).toEqualTypeOf<boolean>();
    expectTypeOf(set.has(3)).toEqualTypeOf<false>();
    expectTypeOf(heap.peek()).toEqualTypeOf<3 | 5>();
    expectTypeOf(words.has("b")).toEqualTypeOf<boolean>();

    expect([set.has(1), set.has(2), set.has(3)]).toStrictEqual([true, true, false]);
    expect([heap.peek(), words.has("b")]).toStrictEqual([3, true]);
  });

  it("combines every possible pair", () => {
    const left = either(OrderedSet.of(1), OrderedSet.of(2));
    const right = either(OrderedSet.of(3), OrderedSet.of(4));
    const members = left.union(right).toArray();

    expectTypeOf(members).toEqualTypeOf<
      readonly [1, 3] | readonly [1, 4] | readonly [2, 3] | readonly [2, 4]
    >();

    expect(members).toStrictEqual([2, 4]);
  });

  it("asks for a key that all of them have, and narrows to a key that any has", () => {
    const map = either(TypedMap.of({ a: 1 }), TypedMap.of({ a: 2, b: 3 }));
    const graph = either(Graph.from({ a: [] }), Graph.from({ a: ["b"], b: [] }));
    const narrowKey = (key: string) => [key].find((name) => map.hasKey(name));
    const narrowVertex = (key: string) => [key].find((name) => graph.hasVertex(name));
    const narrowed = narrowKey("b");
    const vertex = narrowVertex("b");

    expectTypeOf(map.get("a")).toEqualTypeOf<1 | 2>();
    expectTypeOf(map.set("a", 9).get("a")).toEqualTypeOf<9>();
    expectTypeOf(narrowed).toEqualTypeOf<"a" | "b" | undefined>();
    expectTypeOf(vertex).toEqualTypeOf<"a" | "b" | undefined>();
    expectTypeOf(graph.hasEdge("a", "a")).toEqualTypeOf<false>();
    expectTypeOf(topologicalSort(graph)).toEqualTypeOf<readonly "a"[] | readonly ("a" | "b")[]>();

    expect([map.get("a"), narrowed, vertex, graph.hasEdge("a", "a")]).toStrictEqual([
      2,
      "b",
      "b",
      false,
    ]);
    expect(shortestPath(graph, "a", "a")).toStrictEqual({ distance: 0, path: ["a"] });

    // @ts-expect-error -- Only one map has the key.
    expect(map.get("b")).toBe(3);
    // @ts-expect-error -- Only one graph has the vertex.
    expect(graph.neighbors("b")).toStrictEqual([]);
  });

  it("rejects an argument that does not fit all of them", () => {
    const set = either(
      OrderedSet.from<string>(["a"], compareStrings),
      OrderedSet.from<number>([1], compareNumbers)
    );

    const matrix = either(Matrix.of([[1], [2]]), Matrix.of([[3]]));
    const groups = either(DisjointSet.of("a"), DisjointSet.of("a", "b"));

    // @ts-expect-error -- One of them holds strings.
    expect(set.has(1)).toBe(true);
    // @ts-expect-error -- One of them has a single row.
    expect(() => matrix.get(1, 0)).toThrow(RangeError);

    expectTypeOf(matrix.get(0, 0)).toEqualTypeOf<1 | 3>();
    expectTypeOf(groups.find("a")).toEqualTypeOf<"a" | "b">();

    expect([matrix.get(0, 0), groups.find("a")]).toStrictEqual([3, "a"]);

    // @ts-expect-error -- Only one of them accepts this value.
    expect(groups.find("b")).toBe("b");
  });

  it("keeps a method bound to its collection", () => {
    // oxlint-disable-next-line typescript/unbound-method -- This is the mistake that the types must catch.
    const { push } = Stack.of(1);
    // oxlint-disable-next-line typescript/unbound-method -- This is the mistake that the types must catch.
    const { add } = OrderedSet.of(1);

    // @ts-expect-error -- The stack is lost.
    expect(() => push(2)).toThrow(TypeError);
    // @ts-expect-error -- The set is lost.
    expect(() => add(2)).toThrow(TypeError);
  });
});

interface LeftItem {
  readonly score: number;
  readonly left?: "l";
}

interface RightItem {
  readonly score: number;
  readonly right?: "r";
}

const compareScore = (first: { readonly score: number }, second: { readonly score: number }) =>
  first.score - second.score;

describe("nearest bounds on a union of ordered sets", () => {
  it("returns an item of the active set while keeping the query intersection", () => {
    const left = OrderedSet.empty<1 | 2>(compareNumbers).add(1);
    const right = OrderedSet.empty<2 | 3>(compareNumbers).add(3);
    const set = either(left, right);

    expectTypeOf(set.floor(2)).toEqualTypeOf<1 | 2 | 3 | undefined>();
    expectTypeOf(set.lowerBound(2)).toEqualTypeOf<1 | 2 | 3 | undefined>();
    expectTypeOf(set.upperBound(2)).toEqualTypeOf<1 | 2 | 3 | undefined>();
    expectTypeOf(set.lower(2)).toEqualTypeOf<1 | 2 | 3 | undefined>();
    expectTypeOf(set.has(2)).toEqualTypeOf<boolean>();

    // @ts-expect-error -- 1 is not in every possible set
    set.has(1);
    // @ts-expect-error -- 1 is not in every possible set
    set.floor(1);

    expect([left.floor(2), left.lowerBound(2), left.upperBound(2), left.lower(2)]).toStrictEqual([
      1,
      undefined,
      undefined,
      1,
    ]);
    expect([
      right.floor(2),
      right.lowerBound(2),
      right.upperBound(2),
      right.lower(2),
    ]).toStrictEqual([undefined, 3, 3, undefined]);
    expect([set.floor(2), set.lowerBound(2), set.upperBound(2), set.lower(2)]).toStrictEqual([
      undefined,
      3,
      3,
      undefined,
    ]);
  });

  it("distributes overlapping object members the same way", () => {
    const left = OrderedSet.empty<LeftItem>(compareScore).add({ score: 1 });
    const right = OrderedSet.empty<RightItem>(compareScore).add({ score: 3 });
    const set = either(left, right);
    const query = { score: 2 };

    expectTypeOf(set.floor(query)).toEqualTypeOf<LeftItem | RightItem | undefined>();
    expectTypeOf(set.lowerBound(query)).toEqualTypeOf<LeftItem | RightItem | undefined>();
    expectTypeOf(set.upperBound(query)).toEqualTypeOf<LeftItem | RightItem | undefined>();
    expectTypeOf(set.lower(query)).toEqualTypeOf<LeftItem | RightItem | undefined>();

    expect([
      set.floor(query),
      set.lowerBound(query),
      set.upperBound(query),
      set.lower(query),
    ]).toStrictEqual([undefined, right.toArray()[0], right.toArray()[0], undefined]);
  });
});

describe("views of persistent and evidence-backed collections", () => {
  it("computes heap, ordered set and disjoint set results from view evidence", () => {
    const heap = Heap.of(2);
    const heapRead: Readonly<typeof heap> = heap;
    const heapOmit: Omit<typeof heap, "tryPeek"> = heap;

    const heapInter: typeof heap & { readonly extra: 1 } = Object.assign(heap, {
      extra: 1 as const,
    });

    const heapPickOne: Pick<typeof heap, "push"> = heap;
    const heapPickTwo: Pick<typeof heap, "push" | "peek"> = heap;

    expectTypeOf(heapRead.push(3)).toEqualTypeOf<
      Heap<number, true, readonly [2, 3], "ascending">
    >();
    expectTypeOf(heapRead.peek()).toEqualTypeOf<2>();
    expectTypeOf(heapRead.pop()).toEqualTypeOf<
      readonly [2, Heap<number, false, readonly [], "ascending">]
    >();
    expectTypeOf(heapRead.tryPeek()).toEqualTypeOf<2>();
    expectTypeOf(heapRead.isNonEmpty()).toEqualTypeOf<boolean>();
    expectTypeOf(heapOmit.peek()).toEqualTypeOf<2>();
    expectTypeOf(heapOmit.push(3).peek()).toEqualTypeOf<2>();
    expectTypeOf(heapInter.peek()).toEqualTypeOf<2>();

    expect([heapRead.peek(), heapOmit.peek(), heapInter.peek()]).toStrictEqual([2, 2, 2]);

    // @ts-expect-error -- a Pick view does not keep its evidence
    heapPickOne.push(3);
    // @ts-expect-error -- a Pick view does not keep its evidence
    heapPickTwo.peek();

    const set = OrderedSet.empty<1 | 2, "ascending">(compareNumbers).add(1);
    const setRead: Readonly<typeof set> = set;
    const setOmit: Omit<typeof set, "size"> = set;

    const setInter: typeof set & { readonly extra: 1 } = Object.assign(set, {
      extra: 1 as const,
    });

    const setPickOne: Pick<typeof set, "first"> = set;
    const setPickTwo: Pick<typeof set, "first" | "add"> = set;

    expectTypeOf(setRead.first()).toEqualTypeOf<1>();
    expectTypeOf(setRead.last()).toEqualTypeOf<1>();
    expectTypeOf(setRead.at(0)).toEqualTypeOf<1>();
    expectTypeOf(setRead.has(1)).toEqualTypeOf<true>();
    expectTypeOf(setRead.toArray()).toEqualTypeOf<readonly [1]>();
    expectTypeOf(setRead.floor(1)).toEqualTypeOf<1 | 2 | undefined>();
    expectTypeOf(setRead.lowerBound(1)).toEqualTypeOf<1 | 2 | undefined>();
    expectTypeOf(setRead.upperBound(1)).toEqualTypeOf<1 | 2 | undefined>();
    expectTypeOf(setRead.lower(1)).toEqualTypeOf<1 | 2 | undefined>();
    expectTypeOf(setRead.add(2).toArray()).toEqualTypeOf<readonly [1, 2]>();
    expectTypeOf(setRead.delete(1).toArray()).toEqualTypeOf<readonly []>();
    expectTypeOf(
      setRead.union(OrderedSet.empty<1 | 2, "ascending">(compareNumbers).add(2)).toArray()
    ).toEqualTypeOf<readonly [1, 2]>();
    expectTypeOf(setOmit.first()).toEqualTypeOf<1>();
    expectTypeOf(setInter.first()).toEqualTypeOf<1>();

    expect([setRead.first(), setOmit.first(), setInter.first()]).toStrictEqual([1, 1, 1]);

    // @ts-expect-error -- a Pick view does not keep its evidence
    setPickOne.first();
    // @ts-expect-error -- a Pick view does not keep its evidence
    setPickTwo.first();

    const group = DisjointSet.of(1);
    const groupRead: Readonly<typeof group> = group;
    const groupOmit: Omit<typeof group, "size"> = group;

    const groupInter: typeof group & { readonly extra: 1 } = Object.assign(group, {
      extra: 1 as const,
    });

    const groupPickOne: Pick<typeof group, "find"> = group;
    const groupPickTwo: Pick<typeof group, "find" | "add"> = group;
    const mutableGroups = DisjointSet.from<number>([1]);
    const mutableRead: Readonly<typeof mutableGroups> = mutableGroups;

    expectTypeOf(groupRead.find(1)).toEqualTypeOf<1>();
    expectTypeOf(groupOmit.find(1)).toEqualTypeOf<1>();
    expectTypeOf(groupInter.find(1)).toEqualTypeOf<1>();
    expectTypeOf(mutableRead.find(1)).toEqualTypeOf<number | undefined>();

    mutableRead.add(2);

    expect([groupRead.find(1), groupOmit.find(1), groupInter.find(1)]).toStrictEqual([1, 1, 1]);
    expect([mutableRead.size, mutableRead.find(2)]).toStrictEqual([2, 2]);

    // @ts-expect-error -- a Pick view does not keep its evidence
    groupPickOne.find(1);
    // @ts-expect-error -- a Pick view does not keep its evidence
    groupPickTwo.find(1);
  });

  it("rejects widened views of ordered sets, heaps and disjoint sets", () => {
    const dates = OrderedSet.from([new Date(0)], compareDates);
    const exactSet: Readonly<OrderedSet<number>> = OrderedSet.of(1, 2);
    const pickQuery: Pick<typeof dates, "~evidence" | "has"> = dates;
    const widened = widenReadonly(OrderedSet.of(1, 2));

    expectTypeOf(exactSet.toArray()).toEqualTypeOf<readonly number[]>();
    expectTypeOf(firstOfSet(OrderedSet.of(1, 2))).toEqualTypeOf<number | undefined>();

    expect([
      exactSet.toArray(),
      firstOfSet(OrderedSet.of(1, 2)),
      pickQuery.has(new Date(0)),
    ]).toStrictEqual([[1, 2], 1, true]);
    expect(widened.toArray()).toStrictEqual([1, 2]);

    const heap = Heap.of(1, 2);
    const exactHeap: Readonly<Heap<number>> = heap;
    const group = DisjointSet.of("a");
    const exactGroup: Readonly<DisjointSet<"a">> = group;

    expect([exactHeap, exactGroup]).toStrictEqual([heap, group]);

    const rejected = (): readonly unknown[] => {
      // @ts-expect-error -- a Readonly view cannot widen the item type
      const wideRead: Readonly<OrderedSet<Date | number>> = dates;
      // @ts-expect-error -- Omit keeps the invariant evidence
      const wideOmit: Omit<OrderedSet<Date | number>, "size"> = dates;
      // @ts-expect-error -- Pick keeps the invariant evidence with a writer
      const widePick: Pick<OrderedSet<Date | number>, "~evidence" | "add"> = dates;
      // @ts-expect-error -- a narrower query-only view that keeps evidence is still invariant
      const wideQuery: Pick<OrderedSet<Date | number>, "~evidence" | "has"> = dates;

      // @ts-expect-error -- an intersection cannot widen the item type
      const wideIntersection: Readonly<OrderedSet<Date | number>> & { readonly extra: 1 } =
        Object.assign(dates, { extra: 1 as const });

      // @ts-expect-error -- a Readonly heap view cannot widen the item type
      const wideHeap: Readonly<Heap<number | string>> = heap;
      // @ts-expect-error -- Omit keeps the heap evidence invariant
      const wideHeapOmit: Omit<Heap<number | string>, "tryPeek"> = heap;
      // @ts-expect-error -- Pick keeps the heap evidence invariant
      const wideHeapPick: Pick<Heap<number | string>, "~evidence" | "push"> = heap;
      // @ts-expect-error -- a query-only heap view that keeps evidence is still invariant
      const wideHeapQuery: Pick<Heap<number | string>, "~evidence" | "peek"> = heap;

      // @ts-expect-error -- a heap intersection cannot widen the item type
      const wideHeapIntersection: Heap<number | string> & { readonly extra: 1 } = Object.assign(
        heap,
        { extra: 1 as const }
      );

      // @ts-expect-error -- a Readonly disjoint set view cannot widen the item type
      const wideGroup: Readonly<DisjointSet<"a" | "b">> = group;
      // @ts-expect-error -- Omit keeps the disjoint set evidence invariant
      const wideGroupOmit: Omit<DisjointSet<"a" | "b">, "size"> = group;
      // @ts-expect-error -- Pick keeps the disjoint set evidence invariant
      const wideGroupPick: Pick<DisjointSet<"a" | "b">, "~evidence" | "add"> = group;
      // @ts-expect-error -- a query-only disjoint set view that keeps evidence is still invariant
      const wideGroupQuery: Pick<DisjointSet<"a" | "b">, "~evidence" | "find"> = group;

      // @ts-expect-error -- a disjoint set intersection cannot widen the item type
      const wideGroupIntersection: DisjointSet<"a" | "b"> & { readonly extra: 1 } = Object.assign(
        group,
        { extra: 1 as const }
      );

      return [
        wideRead,
        wideOmit,
        widePick,
        wideQuery,
        wideIntersection,
        wideHeap,
        wideHeapOmit,
        wideHeapPick,
        wideHeapQuery,
        wideHeapIntersection,
        wideGroup,
        wideGroupOmit,
        wideGroupPick,
        wideGroupQuery,
        wideGroupIntersection,
      ];
    };

    expect(rejected).toBeTypeOf("function");
  });

  it("keeps ordinary intersections and refuses views that drop private class identity", () => {
    const stack = Stack.of(1);
    const stackRead: Readonly<typeof stack> = stack;
    const stackPickOne: Pick<typeof stack, "peek"> = stack;
    const stackPickTwo: Pick<typeof stack, "peek" | "tryPeek"> = stack;
    const stackOmit: Omit<typeof stack, "pop"> = stack;

    const stackInter: typeof stack & { readonly extra: 1 } = Object.assign(stack, {
      extra: 1 as const,
    });

    expectTypeOf(stackRead.size).toEqualTypeOf<1>();
    expectTypeOf(stackInter.peek()).toEqualTypeOf<1>();

    // @ts-expect-error -- a Readonly view drops the private class identity
    stackRead.peek();
    // @ts-expect-error -- a Pick view of one method drops the private class identity
    stackPickOne.peek();
    // @ts-expect-error -- a Pick view of two methods drops the private class identity
    stackPickTwo.peek();
    // @ts-expect-error -- an Omit view drops the private class identity
    stackOmit.peek();

    const list = List.of(1);
    const listRead: Readonly<typeof list> = list;
    const listPickOne: Pick<typeof list, "at"> = list;
    const listPickTwo: Pick<typeof list, "at" | "tryPop"> = list;
    const listOmit: Omit<typeof list, "pop"> = list;

    const listInter: typeof list & { readonly extra: 1 } = Object.assign(list, {
      extra: 1 as const,
    });

    expectTypeOf(listRead.size).toEqualTypeOf<1>();
    expectTypeOf(listInter.at(0)).toEqualTypeOf<1>();

    // @ts-expect-error -- a Readonly view drops the private class identity
    listRead.at(0);
    // @ts-expect-error -- a Pick view of one method drops the private class identity
    listPickOne.at(0);
    // @ts-expect-error -- a Pick view of two methods drops the private class identity
    listPickTwo.at(0);
    // @ts-expect-error -- an Omit view drops the private class identity
    listOmit.at(0);

    const queue = Queue.of(1);
    const queueRead: Readonly<typeof queue> = queue;
    const queuePickOne: Pick<typeof queue, "peek"> = queue;
    const queuePickTwo: Pick<typeof queue, "peek" | "tryPeek"> = queue;
    const queueOmit: Omit<typeof queue, "dequeue"> = queue;

    const queueInter: typeof queue & { readonly extra: 1 } = Object.assign(queue, {
      extra: 1 as const,
    });

    expectTypeOf(queueRead.size).toEqualTypeOf<1>();
    expectTypeOf(queueInter.peek()).toEqualTypeOf<1>();

    // @ts-expect-error -- a Readonly view drops the private class identity
    queueRead.peek();
    // @ts-expect-error -- a Pick view of one method drops the private class identity
    queuePickOne.peek();
    // @ts-expect-error -- a Pick view of two methods drops the private class identity
    queuePickTwo.peek();
    // @ts-expect-error -- an Omit view drops the private class identity
    queueOmit.peek();

    const matrix = Matrix.of([[1]]);
    const matrixRead: Readonly<typeof matrix> = matrix;
    const matrixPickOne: Pick<typeof matrix, "get"> = matrix;
    const matrixPickTwo: Pick<typeof matrix, "get" | "tryGet"> = matrix;
    const matrixOmit: Omit<typeof matrix, "multiply"> = matrix;

    const matrixInter: typeof matrix & { readonly extra: 1 } = Object.assign(matrix, {
      extra: 1 as const,
    });

    expectTypeOf(matrixRead.rows).toEqualTypeOf<1>();
    expectTypeOf(matrixRead.cols).toEqualTypeOf<1>();
    expectTypeOf(matrixInter.get(0, 0)).toEqualTypeOf<number>();

    // @ts-expect-error -- a Readonly view drops the private class identity
    matrixRead.get(0, 0);
    // @ts-expect-error -- a Pick view of one method drops the private class identity
    matrixPickOne.get(0, 0);
    // @ts-expect-error -- a Pick view of two methods drops the private class identity
    matrixPickTwo.get(0, 0);
    // @ts-expect-error -- an Omit view drops the private class identity
    matrixOmit.get(0, 0);

    const graph = Graph.from({ a: ["b"], b: [] } as const);
    const graphRead: Readonly<typeof graph> = graph;
    const graphPickOne: Pick<typeof graph, "vertices"> = graph;
    const graphPickTwo: Pick<typeof graph, "vertices" | "canReach"> = graph;
    const graphOmit: Omit<typeof graph, "neighbors"> = graph;

    const graphInter: typeof graph & { readonly extra: 1 } = Object.assign(graph, {
      extra: 1 as const,
    });

    expectTypeOf(graphInter.canReach("a", "b")).toEqualTypeOf<true>();
    expectTypeOf(graphInter.neighbors("a")).toEqualTypeOf<readonly ["b"]>();

    // @ts-expect-error -- a Readonly view drops the private class identity
    graphRead.canReach("a", "b");
    // @ts-expect-error -- a Pick view of one method drops the private class identity
    graphPickOne.vertices();
    // @ts-expect-error -- a Pick view of two methods drops the private class identity
    graphPickTwo.canReach("a", "b");
    // @ts-expect-error -- an Omit view drops the private class identity
    graphOmit.canReach("a", "b");

    const trie = Trie.of("a");
    const trieRead: Readonly<typeof trie> = trie;
    const triePickOne: Pick<typeof trie, "has"> = trie;
    const triePickTwo: Pick<typeof trie, "has" | "prefix"> = trie;
    const trieOmit: Omit<typeof trie, "hasWord"> = trie;

    const trieInter: typeof trie & { readonly extra: 1 } = Object.assign(trie, {
      extra: 1 as const,
    });

    expectTypeOf(trieInter.has("a")).toEqualTypeOf<true>();
    expectTypeOf(trieInter.prefix("a")).toEqualTypeOf<readonly ["a"]>();

    // @ts-expect-error -- a Readonly view drops the private class identity
    trieRead.has("a");
    // @ts-expect-error -- a Pick view of one method drops the private class identity
    triePickOne.has("a");
    // @ts-expect-error -- a Pick view of two methods drops the private class identity
    triePickTwo.has("a");
    // @ts-expect-error -- an Omit view drops the private class identity
    trieOmit.has("a");

    const map = TypedMap.of({ a: 1 });
    const mapRead: Readonly<typeof map> = map;
    const mapPickOne: Pick<typeof map, "get"> = map;
    const mapPickTwo: Pick<typeof map, "get" | "has"> = map;
    const mapOmit: Omit<typeof map, "delete"> = map;

    const mapInter: typeof map & { readonly extra: 1 } = Object.assign(map, {
      extra: 1 as const,
    });

    expectTypeOf(mapInter.get("a")).toEqualTypeOf<1>();

    // @ts-expect-error -- a Readonly view drops the private class identity
    mapRead.get("a");
    // @ts-expect-error -- a Pick view of one method drops the private class identity
    mapPickOne.get("a");
    // @ts-expect-error -- a Pick view of two methods drops the private class identity
    mapPickTwo.get("a");
    // @ts-expect-error -- an Omit view drops the private class identity
    mapOmit.get("a");

    const bits = Bits.of(1);
    const bitsRead: Readonly<typeof bits> = bits;
    const bitsPickOne: Pick<typeof bits, "has"> = bits;
    const bitsPickTwo: Pick<typeof bits, "has" | "with"> = bits;
    const bitsOmit: Omit<typeof bits, "toArray"> = bits;

    const bitsInter: typeof bits & { readonly extra: 1 } = Object.assign(bits, {
      extra: 1 as const,
    });

    expectTypeOf(bitsRead.value).toEqualTypeOf<2>();
    expectTypeOf(bitsInter.has(1)).toEqualTypeOf<true>();

    // @ts-expect-error -- a Readonly view drops the private class identity
    bitsRead.has(1);
    // @ts-expect-error -- a Pick view of one method drops the private class identity
    bitsPickOne.has(1);
    // @ts-expect-error -- a Pick view of two methods drops the private class identity
    bitsPickTwo.has(1);
    // @ts-expect-error -- an Omit view drops the private class identity
    bitsOmit.has(1);

    const matcher = WordMatcher.of("a");
    const matcherRead: Readonly<typeof matcher> = matcher;
    const matcherPickOne: Pick<typeof matcher, "has"> = matcher;
    const matcherPickTwo: Pick<typeof matcher, "has" | "replace"> = matcher;
    const matcherOmit: Omit<typeof matcher, "first"> = matcher;

    const matcherInter: typeof matcher & { readonly extra: 1 } = Object.assign(matcher, {
      extra: 1 as const,
    });

    expectTypeOf(matcherInter.has("a")).toEqualTypeOf<true>();

    // @ts-expect-error -- a Readonly view drops the private class identity
    matcherRead.has("a");
    // @ts-expect-error -- a Pick view of one method drops the private class identity
    matcherPickOne.has("a");
    // @ts-expect-error -- a Pick view of two methods drops the private class identity
    matcherPickTwo.has("a");
    // @ts-expect-error -- an Omit view drops the private class identity
    matcherOmit.has("a");
  });
});
