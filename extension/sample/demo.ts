import { Bits } from "typeglass/bits";
import { Graph } from "typeglass/graph";
import { Heap } from "typeglass/heap";
import { List } from "typeglass/list";
import { Matrix } from "typeglass/matrix";
import { MutableHeap } from "typeglass/mutable-heap";
import { MutableQueue } from "typeglass/mutable-queue";
import { MutableStack } from "typeglass/mutable-stack";
import { OrderedSet } from "typeglass/ordered-set";
import { Queue } from "typeglass/queue";
import { Stack } from "typeglass/stack";
import { Trie } from "typeglass/trie";
import { TypedMap } from "typeglass/typed-map";

const r = <const Values extends readonly number[]>(...values: Values): Values => values;

export const stack = Stack.of(1, 2, "three");

export const queue = Queue.of(1, 2, 3);

export const heap = Heap.of(3, 1, 5);

export const graph = Graph.from({ home: ["shop"], shop: ["pay", "home"], pay: [] });

export const path = Graph.from({ home: ["shop"], shop: ["pay"], pay: [] });

export const matrix = Matrix.of([r(4, 5), r(10, 11)]);

export const multiplied = Matrix.of([r(1, 2), r(3, 4)]).multiply(Matrix.of([r(5, 6), r(7, 8)]));

export const list = List.of("a", "b", "c");

export const orderedSet = OrderedSet.of(3, 1, 2);

export const typedMap = TypedMap.of({ name: "Ada", age: 36 });

export const trie = Trie.of("car", "cart", "cat", "dog");

export const bits = Bits.of(0, 3, 31);

export const mutableStack = new MutableStack<number>();

export const mutableQueue = MutableQueue.from([1, 2]);

export const mutableHeap = new MutableHeap<number>((left, right) => left - right);

export const plain = 42;

export const nested = Stack.of(List.of(1, 2, 3), List.of(4));
