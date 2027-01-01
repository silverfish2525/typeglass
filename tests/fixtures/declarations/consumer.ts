import { allDistances } from "typeglass/all-distances";
import { BitSet } from "typeglass/bit-set";
import { Bits } from "typeglass/bits";
import { BloomFilter } from "typeglass/bloom-filter";
import { compareBigInts, compareNumbers, compareStrings, reverseOrder } from "typeglass/comparator";
import { isSameOrder } from "typeglass/comparator";
import { Dictionary } from "typeglass/dictionary";
import { DisjointSet } from "typeglass/disjoint-set";
import { FenwickTree } from "typeglass/fenwick-tree";
import { Graph } from "typeglass/graph";
import {
  distancesFrom,
  findCycle,
  shortestPath,
  stronglyConnectedComponents,
  topologicalSort,
} from "typeglass/graph-algorithms";
import { Heap } from "typeglass/heap";
import { IndexedHeap } from "typeglass/indexed-heap";
import { KdTree } from "typeglass/kd-tree";
import { LazySegmentTree } from "typeglass/lazy-segment-tree";
import { LfuCache } from "typeglass/lfu-cache";
import lintPlugin from "typeglass/lint-plugin";
import { List } from "typeglass/list";
import { LruCache } from "typeglass/lru-cache";
import { Matrix } from "typeglass/matrix";
import { MutableDeque } from "typeglass/mutable-deque";
import { MutableHeap } from "typeglass/mutable-heap";
import { MutableIntervalMap } from "typeglass/mutable-interval-map";
import { MutableMultiMap } from "typeglass/mutable-multi-map";
import { MutableMultiSet } from "typeglass/mutable-multi-set";
import { MutableOrderedMap } from "typeglass/mutable-ordered-map";
import { MutableOrderedSet } from "typeglass/mutable-ordered-set";
import { MutableQueue } from "typeglass/mutable-queue";
import { MutableSequence } from "typeglass/mutable-sequence";
import { MutableStack } from "typeglass/mutable-stack";
import { MutableTrie } from "typeglass/mutable-trie";
import {
  maximumFlow,
  maximumMatching,
  minimumSpanningForest,
  shortestDistances,
} from "typeglass/network";
import { OrderedSet } from "typeglass/ordered-set";
import { createPool } from "typeglass/parallel";
import { Queue } from "typeglass/queue";
import { recordCodec } from "typeglass/record-codec";
import { Rope } from "typeglass/rope";
import { findPath } from "typeglass/search";
import { SegmentTree } from "typeglass/segment-tree";
import { SparseTable } from "typeglass/sparse-table";
import { Stack } from "typeglass/stack";
import { SuffixArray } from "typeglass/suffix-array";
import { Trie } from "typeglass/trie";
import { TypedMap } from "typeglass/typed-map";
import { WordMatcher } from "typeglass/word-matcher";

export const compareResult = compareNumbers(1, 2);
export const reverseResult = reverseOrder(compareNumbers)(1, 2);
export const sameOrder = isSameOrder(compareNumbers, compareNumbers);
export const bigCompare = compareBigInts(1n, 2n);
export const stringCompare = compareStrings("a", "b");
export const forest = minimumSpanningForest([{ from: "a", to: "b", weight: 1 }]);
export const distances = shortestDistances([{ from: "a", to: "b", weight: 1 }], "a");
export const flow = maximumFlow([{ from: "a", to: "b", weight: 1 }], "a", "b");
export const matching = maximumMatching([["a", 1]]);
const graph = Graph.from({ a: ["b"], b: [] });
export const path = shortestPath(graph, "a", "b");
export const weightedPath = shortestPath(graph, "a", "b", () => 1);
export const table = allDistances(graph);
export const weightedTable = allDistances(graph, () => 1);
export const distance = table.distance("a", "b");
export const fromDistances = distancesFrom(graph, "a");
export const topological = topologicalSort(graph);
export const cycle = findCycle(graph);
export const components = stronglyConnectedComponents(graph);
export const foundPath = findPath({
  start: "a",
  isGoal: (state) => state === "b",
  neighbors: (state) => (state === "a" ? [["b", 1] as const] : []),
});
const schema = { kind: ["a", "b"] as const };
export const codec = recordCodec(schema);
export const packed = codec.pack([{ kind: "a" }]);
export const unpacked = codec.unpack(packed);
export const pool = createPool({ threads: 0 });

// Class method results
export const stackAt = Stack.of(1, 2).at(0);
export const stackToArray = Stack.of(1, 2).toArray();
export const stackPop = Stack.of(1, 2).pop();
export const stackTryPop = Stack.of(1, 2).tryPop();
export const stackPeek = Stack.of(1, 2).peek();
export const stackReverse = Stack.of(1, 2).reverse();
export const queueAt = Queue.of(1, 2).at(0);
export const queueToArray = Queue.of(1, 2).toArray();
export const queueDequeue = Queue.of(1, 2).dequeue();
export const queueTryDequeue = Queue.of(1, 2).tryDequeue();
export const queuePeek = Queue.of(1, 2).peek();
export const listAt = List.of(1, 2).at(0);
export const listToArray = List.of(1, 2).toArray();
export const listPop = List.of(1, 2).pop();
export const listTryPop = List.of(1, 2).tryPop();
export const listWith = List.of(1, 2).with(0, 3);
export const listSlice = List.of(1, 2).slice(0, 1);
export const heapPeek = Heap.of(1, 2).peek();
export const heapPop = Heap.of(1, 2).pop();
export const heapTryPop = Heap.of(1, 2).tryPop();
export const setAt = OrderedSet.of(1, 2).at(0);
export const setHas = OrderedSet.of(1, 2).has(1);
export const setFirst = OrderedSet.of(1, 2).first();
export const setLast = OrderedSet.of(1, 2).last();
export const setToArray = OrderedSet.of(1, 2).toArray();
export const setUnion = OrderedSet.of(1, 2).union(OrderedSet.of(3));
export const setIntersection = OrderedSet.of(1, 2).intersection(OrderedSet.of(2));
export const setDifference = OrderedSet.of(1, 2).difference(OrderedSet.of(2));
export const dictGet = Dictionary.from([["a", 1]]).get("a");
export const dictHas = Dictionary.from([["a", 1]]).has("a");
export const dictKeys = Dictionary.from([["a", 1]]).keys();
export const dictValues = Dictionary.from([["a", 1]]).values();
export const dictEntries = Dictionary.from([["a", 1]]).entries();
export const dictToMap = Dictionary.from([["a", 1]]).toMap();
export const bitsHas = Bits.of(1, 2).has(1);
export const bitsWith = Bits.of(1, 2).with(3);
export const bitsToArray = Bits.of(1, 2).toArray();
export const bitsComplement = Bits.of(1, 2).complement();
export const ropeSlice = Rope.from("abc").slice(0, 2);
export const ropeChar = Rope.from("abc").charAt(1);
export const ropeLineAt = Rope.from("a\nb").lineAt(1);
export const ropeLineStart = Rope.from("a\nb").lineStart(1);
export const ropeToString = Rope.from("abc").toString();
export const suffixCount = SuffixArray.from("abc").count("a");
export const suffixIndexes = SuffixArray.from("abc").indexesOf("a");
export const suffixRepeat = SuffixArray.from("abc").longestRepeat();
export const sparseAt = SparseTable.from([1, 2], (a: number, b: number) => a + b).at(0);
export const sparseQuery = SparseTable.from([1, 2], (a: number, b: number) => a + b).query(0, 2);
export const sparseToArray = SparseTable.from([1, 2], (a: number, b: number) => a + b).toArray();
const kd = KdTree.from([
  [[1], "a"],
  [[2], "b"],
] as const);
export const kdNearest = kd.nearest([1]);
export const kdNearestMany = kd.nearestMany([1], 2);
export const kdWithin = kd.within([1], 2);
export const kdInside = kd.inside([0], [3]);
const trie = Trie.of("a", "ab", "b");
export const trieHas = trie.has("a");
export const trieHasWord = trie.hasWord("a");
export const triePrefix = trie.prefix("a");
const matcher = WordMatcher.of("a", "ab");
export const matcherFirst = matcher.first("ab");
export const matcherReplace = matcher.replace("ab", (word) => word.toUpperCase());
export const matcherMatches = [...matcher.matches("ab")];
export const matcherHas = matcher.has("a");
const map = TypedMap.of({ a: 1, b: "x" });
export const mapGet = map.get("a");
export const mapGetMany = map.getMany("a", "b");
export const mapHas = map.has("a");
export const mapSet = map.set("a", 2);
export const mapDelete = map.delete("a");
export const mapHasKey = map.hasKey("a");
const matrix = Matrix.of([
  [1, 2],
  [3, 4],
]);
export const matrixTranspose = matrix.transpose();
export const matrixAdd = matrix.add(matrix);
export const matrixMultiply = matrix.multiply(matrix);
export const matrixGet = matrix.get(0, 0);
export const matrixTryGet = matrix.tryGet(0, 0);
const mutableStack = MutableStack.of("a", "b");
export const mutableStackPeek = mutableStack.peek();
export const mutableStackPop = mutableStack.pop();
export const mutableStackToArray = [...mutableStack];
const mutableQueue = MutableQueue.of("a", "b");
export const mutableQueuePeek = mutableQueue.peek();
export const mutableQueueDequeue = mutableQueue.dequeue();
const mutableDeque = MutableDeque.of("a", "b");
export const mutableDequeAt = mutableDeque.at(0);
export const mutableDequePopFront = mutableDeque.popFront();
export const mutableDequePopBack = mutableDeque.popBack();
const mutableSequence = MutableSequence.of("a", "b");
export const mutableSequenceAt = mutableSequence.at(0);
export const mutableSequenceToArray = mutableSequence.toArray();
export const mutableSequenceDelete = mutableSequence.delete(0);
const mutableHeap = MutableHeap.of(compareNumbers, 1, 2);
export const mutableHeapPeek = mutableHeap.peek();
export const mutableHeapPop = mutableHeap.pop();
const orderedMap = new MutableOrderedMap<number, string>(compareNumbers);
export const orderedMapGet = orderedMap.get(1);
export const orderedMapFirst = orderedMap.first();
export const orderedMapLast = orderedMap.last();
export const orderedMapSorted = orderedMap.sorted();
const orderedSet = new MutableOrderedSet<number>(compareNumbers);
export const mutableSetAt = orderedSet.at(0);
export const mutableSetFirst = orderedSet.first();
export const mutableSetLast = orderedSet.last();
const intervalMap = new MutableIntervalMap<number, string>(compareNumbers);
export const intervalGet = intervalMap.get(0);
export const intervalEntry = intervalMap.entryAt(0);
export const intervalOverlapping = intervalMap.overlapping(0, 1);
const multiMap = new MutableMultiMap<number, string>(compareNumbers);
export const multiMapGetAll = multiMap.getAll(1);
export const multiMapFirst = multiMap.first(1);
export const multiMapKeys = multiMap.keys();
const multiSet = new MutableMultiSet<number>(compareNumbers);
export const multiSetAt = multiSet.at(0);
export const multiSetFirst = multiSet.first();
export const multiSetLast = multiSet.last();
const disjoint = DisjointSet.of("a", "b");
export const disjointFind = disjoint.find("a");
export const disjointGroups = disjoint.groups();
const fenwick = FenwickTree.from([1, 2, 3]);
export const fenwickGet = fenwick.get(0);
export const fenwickTryGet = fenwick.tryGet(0);
export const fenwickPrefix = fenwick.prefix(1);
export const fenwickSum = fenwick.sum(0, 2);
const indexed = IndexedHeap.of(compareNumbers, ["a", 1]);
export const indexedPeek = indexed.peek();
export const indexedPop = indexed.pop();
export const indexedGet = indexed.get("a");
const lru = LruCache.of(2, ["a", 1]);
export const lruGet = lru.get("a");
export const lruPeek = lru.peek("a");
export const lruLeastRecent = lru.leastRecent();
const lfu = LfuCache.of(2, ["a", 1]);
export const lfuGet = lfu.get("a");
export const lfuPeek = lfu.peek("a");
export const lfuLeastRecent = lfu.leastRecent();
const segment = SegmentTree.from([1, 2], (a: number, b: number) => a + b, 0);
export const segmentGet = segment.get(0);
export const segmentTryGet = segment.tryGet(0);
export const segmentQuery = segment.query(0, 2);
const lazy = LazySegmentTree.from([1, 2], {
  combine: (a: number, b: number) => a + b,
  identity: 0,
  apply: (u: number, v: number) => v + u,
  compose: (a: number, b: number) => a + b,
});
export const lazyGet = lazy.get(0);
export const lazyQuery = lazy.query(0, 2);
export const lazyToArray = lazy.toArray();
const bitSet = BitSet.empty(4);
export const bitSetHas = bitSet.has(0);
export const bitSetNext = bitSet.next(0);
const bloom = new BloomFilter({ capacity: 10, errorRate: 0.1 });
export const bloomMightHave = bloom.mightHave("a");
export const bloomBitCount = bloom.bitCount;
const mutableTrie = new MutableTrie();
export const mutableTrieHas = mutableTrie.has("a");
const sparse = SparseTable.from([1, 2], (a: number, b: number) => a + b);
export const sparseSize = sparse.size;
const bloom2 = new BloomFilter({ capacity: 10, errorRate: 0.1 });
export const bloomExport: typeof bloom2 = bloom2;
export const poolExport: typeof pool = pool;

export const findWordsResult = pool.findWords(WordMatcher.of("a"), ["a"]);
export const nearestResult = pool.nearest(kd, [[1]], 2);
export const poolDistances = pool.allDistances(graph);
export const openMapSet = TypedMap.of({} as Record<string, number>).set("a", 1);
export const openMapDelete = TypedMap.of({} as Record<string, number>)
  .set("a", 1)
  .delete("a");
export const templateMapSet = TypedMap.of({} as Record<`id${number}`, number>).set("id1", 1);
export const unionMapSet = TypedMap.of({ a: 1, b: 2 }).set("a", 3);
export const mapReadOnly = TypedMap.of({ a: 1 }).getMany("a", "a");
export const plugin = lintPlugin;
export const reversedComparator = reverseOrder(compareNumbers);
export const graphVertices = graph.vertices();
export const graphNeighbors = graph.neighbors("a");
export const graphReach = graph.canReach("a", "b");
export const graphEdge = graph.hasEdge("a", "b");
export const graphHasVertex = graph.hasVertex("a");
export const poolDistanceResult = pool.allDistances(graph);
