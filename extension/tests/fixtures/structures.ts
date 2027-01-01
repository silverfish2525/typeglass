import { compareBigInts, compareNumbers, reverseOrder } from "../../../src/comparator";
import { Bits } from "../../../src/entries/bits";
import { Matrix } from "../../../src/entries/matrix";
import { TypedMap } from "../../../src/entries/typed-map";
import { MutableHeap } from "../../../src/mutable/heap";
import { MutableQueue } from "../../../src/mutable/queue";
import { MutableStack } from "../../../src/mutable/stack";
import { Graph } from "../../../src/persistent/graph";
import { Heap } from "../../../src/persistent/heap";
import { List } from "../../../src/persistent/list";
import { OrderedSet } from "../../../src/persistent/ordered-set";
import { Queue } from "../../../src/persistent/queue";
import { Stack } from "../../../src/persistent/stack";
import { Trie } from "../../../src/persistent/trie";
import { Stack as OtherStack } from "./other/src/persistent/stack";

export const stack = Stack.of(1, 2, "three");

export const queue = Queue.of(1, 2, 3);

export const heap = Heap.of(3, 1, 5);

export const descendingHeap = Heap.from([1, 3, 5], reverseOrder(compareNumbers));

export const graph = Graph.from({ home: ["shop"], shop: ["pay", "home"], pay: [] });

export const pathGraph = Graph.from({ home: ["shop"], shop: ["pay"], pay: [] });

export const cycleGraph = Graph.from({ home: ["shop"], shop: ["pay"], pay: ["home"] });

export const oneVertexGraph = Graph.from({ pay: [] });

export const emptyGraph = Graph.from({});

export declare const closedEmptyGraph: Graph<Readonly<Record<string, never>>, never>;

const openGraphFields = { home: ["shop"] as const, shop: [] as const };

export const openGraph = Graph.from(openGraphFields);

const emptyAdjacency: Record<string, never> = {};

export const emptyObjectGraph = Graph.from(emptyAdjacency);

const destinations: "b"[] = ["b"];

export const dynamicGraph = Graph.from({ a: destinations, b: [] });

export const crowdedGraph = Graph.from({
  a: ["b", "c", "d", "e", "f", "g", "h", "i", "j"],
  b: [],
  c: [],
  d: [],
  e: [],
  f: [],
  g: [],
  h: [],
  i: [],
  j: [],
});

export const otherStack = new OtherStack(1);

export const matrix = Matrix.of([
  [4, 5],
  [10, 11],
]);

export const zeros = Matrix.zeros(2, 3);

export const added = Matrix.of([
  [1, 2],
  [3, 4],
]).add(
  Matrix.of([
    [10, 20],
    [30, 40],
  ])
);

export const multiplied = Matrix.of([
  [1, 2],
  [3, 4],
]).multiply(
  Matrix.of([
    [5, 6],
    [7, 8],
  ])
);

export const transposed = Matrix.of([
  [1, 2, 3],
  [4, 5, 6],
]).transpose();

export const nested = Matrix.of([
  [1, 2],
  [3, 4],
])
  .add(
    Matrix.of([
      [5, 6],
      [7, 8],
    ])
  )
  .transpose()
  .multiply(
    Matrix.of([
      [1, 0],
      [0, 1],
    ])
  );

export const bigStack = Stack.of(1, 2, 3, 4, 5, 6, 7, 8, 9, 10);

export const wideStack = Stack.of("界", "😀");

export const longStack = Stack.of("abcdefghijklmnopqrstuvwxyz");

const numbers: number[] = [1, 2, 3];

export const dynamicStack = Stack.from(numbers);

const words: string[] = ["a", "b"];

export const dynamicQueue = Queue.from(words);

const rows: number[][] = [[1, 2]];

export const dynamicMatrix = Matrix.from(rows);

const dynamicNumber = Math.floor(2.5);

export const unknownCell = Matrix.of([
  [1, dynamicNumber],
  [3, 4],
]);

export const unknownFormula = Matrix.of([
  [1, dynamicNumber],
  [3, 4],
]).multiply(
  Matrix.of([
    [1, 0],
    [0, 1],
  ])
);

export const unionStack = Math.random() > 0.5 ? Stack.of(1) : Stack.of("a");

export const plain = [1, 2, 3];

const base = Matrix.of([
  [1, 2, 3, 4, 5, 6, 7, 8],
  [1, 2, 3, 4, 5, 6, 7, 8],
  [1, 2, 3, 4, 5, 6, 7, 8],
  [1, 2, 3, 4, 5, 6, 7, 8],
  [1, 2, 3, 4, 5, 6, 7, 8],
  [1, 2, 3, 4, 5, 6, 7, 8],
  [1, 2, 3, 4, 5, 6, 7, 8],
  [1, 2, 3, 4, 5, 6, 7, 8],
]);

export const oversized = base.multiply(base).multiply(base).multiply(base).multiply(base);

const dynamicBit = Math.floor(5.5);

const unionWord = Math.random() > 0.5 ? "car" : "cart";

export const list = List.of("a", "b", "c");

export const emptyList = List.empty();

export const dynamicList = List.from(numbers);

export const orderedSet = OrderedSet.of(3, 1, 2);

export const orderedDescending = OrderedSet.from([1, 2, 3], reverseOrder(compareNumbers));

export const dynamicSet = OrderedSet.from(numbers, compareNumbers);

export const typedMap = TypedMap.of({ name: "Ada", age: 36 });

const record: Record<string, number> = { n: 42 };

export const recordMap = TypedMap.of(record);

export declare const closedEmptyMap: TypedMap<object, never>;

const openFields = { name: "Ada" };

export const openMap = TypedMap.of(openFields);

const objectFields: object = { name: "Ada" };

export const objectMap = TypedMap.of(objectFields);

const emptyFields: object = {};

export const emptyObjectMap = TypedMap.of(emptyFields);

export const emptyLiteralMap = TypedMap.of({});

export const trie = Trie.of("car", "cart", "cat", "dog");

export const triePossible = Trie.of(unionWord, "dog");

export const trieMixed = Trie.of("car", words[0] ?? "");

export const longTrie = Trie.of("customer-000000001", "customer-000000002");

export const trieMany = Trie.of("a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l");

export const bits = Bits.of(0, 3, 31);

export const bitsEmpty = Bits.empty();

export const bitsUnknown = Bits.from(dynamicBit);

export const mutableStack = new MutableStack<number>();

export const mutableQueue = MutableQueue.from([1, 2]);

export const mutableHeap = new MutableHeap<number>((left, right) => left - right);

export const oneSidedMatrix = Matrix.of([
  [1, 2],
  [3, 4],
]).multiply(Matrix.from(rows));

export const dynamicHeap = Heap.from(numbers, compareNumbers);

export const emptyHeap = Heap.empty(compareNumbers);

export const bigintStack = Stack.of(1n, 2n, 3n);

export const bigintQueue = Queue.of(1n, 2n, 3n);

export const bigintList = List.of(1n, 2n, 3n);

export const bigintOrderedSet = OrderedSet.of(3n, 1n, 2n, 1n);

export const bigintDescendingSet = OrderedSet.from([1n, 2n, 3n], reverseOrder(compareBigInts));

export const bigintHeap = Heap.of(3n, 1n, 2n);

export const bigintDescendingHeap = Heap.from([1n, 2n, 3n], reverseOrder(compareBigInts));

export const bigintTypedMap = TypedMap.of({ count: 1n, age: 3n });

export declare const mutableArrayStack: Stack<number[]>;

const unit = Matrix.of([[1]]);

export const addOne = unit.add(unit);
export const addTwo = addOne.add(addOne);
export const addThree = addTwo.add(addTwo);
export const addFour = addThree.add(addThree);
export const addFive = addFour.add(addFour);
export const addSix = addFive.add(addFive);
export const addSeven = addSix.add(addSix);
export const addEight = addSeven.add(addSeven);
export const addNine = addEight.add(addEight);
export const addTen = addNine.add(addNine);
export const addEleven = addTen.add(addTen);

export const stackOfLists = Stack.of(List.of(1, 2, 3), List.of("a"));

export const nestedCollections = Stack.of(
  List.of(1, 2, 3),
  Matrix.of([
    [1, 2, 3],
    [4, 5, 6],
  ]),
  TypedMap.of({ name: "Ada" })
);

export const deepCollections = Stack.of(List.of(List.of(List.of(List.of(1)))));

export const trieEmpty = Trie.of("");

export const trieEmptyWithWord = Trie.of("", "car");

export const specialMap = TypedMap.of({
  "": 1,
  " ": 2,
  "a\nb": 3,
});

export const specialGraph = Graph.from({
  "": ["x"],
  " ": ["x"],
  "a\nb": [],
  x: [],
});

export const nestedMore = Stack.of(
  List.of(1, 2, 3, 4, 5, 6, 7, 8, 9),
  List.of(1, 2, 3, 4, 5, 6, 7, 8, 9, 10),
  TypedMap.of({ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9, j: 10 }),
  Trie.of("a", "b", "c", "d", "e", "f", "g", "h", "i", "j")
);
