import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { compareNumbers } from "../src/comparator";
import { Matrix } from "../src/entries/matrix";
import { TypedMap } from "../src/entries/typed-map";
import { Graph } from "../src/persistent/graph";
import { Heap } from "../src/persistent/heap";
import { Queue } from "../src/persistent/queue";
import { Stack } from "../src/persistent/stack";

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any, so its effect on an index needs a test.
const untyped = (value: number): any => value;

// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- The open dictionary is the dynamic widening target under test.
type OpenFields = Readonly<Record<string, unknown>>;

const accept = <T>(value: T): T => value;

const removeOne = (key: "a" | "b") => TypedMap.of({ a: 1, b: 2 }).delete(key);

type Row256 =
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17
  | 18
  | 19
  | 20
  | 21
  | 22
  | 23
  | 24
  | 25
  | 26
  | 27
  | 28
  | 29
  | 30
  | 31
  | 32
  | 33
  | 34
  | 35
  | 36
  | 37
  | 38
  | 39
  | 40
  | 41
  | 42
  | 43
  | 44
  | 45
  | 46
  | 47
  | 48
  | 49
  | 50
  | 51
  | 52
  | 53
  | 54
  | 55
  | 56
  | 57
  | 58
  | 59
  | 60
  | 61
  | 62
  | 63
  | 64
  | 65
  | 66
  | 67
  | 68
  | 69
  | 70
  | 71
  | 72
  | 73
  | 74
  | 75
  | 76
  | 77
  | 78
  | 79
  | 80
  | 81
  | 82
  | 83
  | 84
  | 85
  | 86
  | 87
  | 88
  | 89
  | 90
  | 91
  | 92
  | 93
  | 94
  | 95
  | 96
  | 97
  | 98
  | 99
  | 100
  | 101
  | 102
  | 103
  | 104
  | 105
  | 106
  | 107
  | 108
  | 109
  | 110
  | 111
  | 112
  | 113
  | 114
  | 115
  | 116
  | 117
  | 118
  | 119
  | 120
  | 121
  | 122
  | 123
  | 124
  | 125
  | 126
  | 127
  | 128
  | 129
  | 130
  | 131
  | 132
  | 133
  | 134
  | 135
  | 136
  | 137
  | 138
  | 139
  | 140
  | 141
  | 142
  | 143
  | 144
  | 145
  | 146
  | 147
  | 148
  | 149
  | 150
  | 151
  | 152
  | 153
  | 154
  | 155
  | 156
  | 157
  | 158
  | 159
  | 160
  | 161
  | 162
  | 163
  | 164
  | 165
  | 166
  | 167
  | 168
  | 169
  | 170
  | 171
  | 172
  | 173
  | 174
  | 175
  | 176
  | 177
  | 178
  | 179
  | 180
  | 181
  | 182
  | 183
  | 184
  | 185
  | 186
  | 187
  | 188
  | 189
  | 190
  | 191
  | 192
  | 193
  | 194
  | 195
  | 196
  | 197
  | 198
  | 199
  | 200
  | 201
  | 202
  | 203
  | 204
  | 205
  | 206
  | 207
  | 208
  | 209
  | 210
  | 211
  | 212
  | 213
  | 214
  | 215
  | 216
  | 217
  | 218
  | 219
  | 220
  | 221
  | 222
  | 223
  | 224
  | 225
  | 226
  | 227
  | 228
  | 229
  | 230
  | 231
  | 232
  | 233
  | 234
  | 235
  | 236
  | 237
  | 238
  | 239
  | 240
  | 241
  | 242
  | 243
  | 244
  | 245
  | 246
  | 247
  | 248
  | 249
  | 250
  | 251
  | 252
  | 253
  | 254
  | 255;

const graph = Graph.from({ a: ["b"], b: ["c"], c: [] });
const map = TypedMap.of({ a: 1, b: "x" });

const matrix = Matrix.of([
  [1, 2],
  [3, 4],
]);

const optional = removeOne("a");
const openAdjacency: Record<string, readonly string[]> = { a: ["b"], b: [] };
const openGraph: Graph<Readonly<Record<string, readonly string[]>>> = Graph.from(openAdjacency);
const openMap: TypedMap<OpenFields> = TypedMap.of({ a: 1 });
const largeMatrix = Matrix.zeros(256, 2);
const overMatrix = Matrix.zeros(257, 2);
const emptyMatrix = Matrix.zeros(0, 2);

const matrixInput: number[][] = [
  [1, 2],
  [3, 4],
];

const dynamicMatrix = Matrix.from(matrixInput);
const stackValues: number[] = [1, 2, 3];
const dynamicStack = Stack.from(stackValues);
const queueValues: string[] = ["a", "b"];
const dynamicQueue = Queue.from(queueValues);

const checkClosedVertex = (name: string): number => {
  if (graph.hasVertex(name)) {
    expectTypeOf(name).toEqualTypeOf<"a" | "b" | "c">();

    return graph.neighbors(name).length;
  }

  expectTypeOf(name).toEqualTypeOf<string>();

  return -1;
};

const checkClosedKey = (key: string): 1 | "x" | undefined => {
  if (map.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<"a" | "b">();
    expectTypeOf(map.get(key)).toEqualTypeOf<1 | "x">();

    return map.get(key);
  }

  expectTypeOf(key).toEqualTypeOf<string>();

  return undefined;
};

const checkVertexUnion = (name: "a" | "z"): "a" | "z" => {
  if (graph.hasVertex(name)) {
    expectTypeOf(name).toEqualTypeOf<"a" | "z">();
  } else {
    expectTypeOf(name).toEqualTypeOf<"a" | "z">();
  }

  return name;
};

const checkKeyUnion = (key: "a" | "z"): "a" | "z" => {
  if (map.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<"a" | "z">();
  } else {
    expectTypeOf(key).toEqualTypeOf<"a" | "z">();
  }

  return key;
};

const checkOpenVertex = (name: string): boolean => {
  if (openGraph.hasVertex(name)) {
    expectTypeOf(name).toEqualTypeOf<string>();

    return openGraph.canReach(name, "b");
  }

  expectTypeOf(name).toEqualTypeOf<string>();

  return false;
};

const checkOpenKey = (key: string): boolean => {
  if (openMap.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<string>();

    return openMap.get(key) === 1;
  }

  expectTypeOf(key).toEqualTypeOf<string>();

  return false;
};

const checkOptionalUnion = (key: "a" | "b"): boolean => {
  expectTypeOf(optional.hasKey(key)).toEqualTypeOf<boolean>();

  if (optional.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<"a" | "b">();
    expectTypeOf(optional.get(key)).toEqualTypeOf<1 | 2 | undefined>();

    return optional.get(key) !== undefined;
  }

  expectTypeOf(key).toEqualTypeOf<"a" | "b">();

  return false;
};

const checkOptionalKey = (key: string): boolean => {
  if (optional.hasKey(key)) {
    expectTypeOf(key).toEqualTypeOf<"a" | "b">();
    expectTypeOf(optional.get(key)).toEqualTypeOf<1 | 2 | undefined>();
  }

  return optional.hasKey(key);
};

const checkDynamicStack = (stack: Stack<readonly number[]>): number | undefined => {
  if (stack.isNonEmpty()) {
    expectTypeOf(stack).toEqualTypeOf<Stack<readonly [...number[], number]>>();
    expectTypeOf(stack.peek()).toEqualTypeOf<number>();
    expectTypeOf(stack.pop()[0]).toEqualTypeOf<number>();

    return stack.peek();
  }

  expectTypeOf(stack).toEqualTypeOf<Stack<readonly number[]>>();

  return undefined;
};

const checkExactStack = (): readonly [number, number] => {
  const exact = Stack.of(1, 2);

  if (!exact.isNonEmpty()) {
    throw new Error("Expected a non-empty exact stack");
  }

  expectTypeOf(exact).toEqualTypeOf<Stack<readonly [1, 2]>>();
  expectTypeOf(exact.peek()).toEqualTypeOf<2>();

  const [top, rest] = exact.pop();

  expectTypeOf(top).toEqualTypeOf<2>();
  expectTypeOf(rest).toEqualTypeOf<Stack<readonly [1]>>();

  return [top, rest.peek()];
};

const checkDynamicQueue = (queue: Queue<readonly string[]>): string | undefined => {
  if (queue.isNonEmpty()) {
    expectTypeOf(queue).toEqualTypeOf<Queue<readonly [string, ...string[]]>>();
    expectTypeOf(queue.peek()).toEqualTypeOf<string>();
    expectTypeOf(queue.dequeue()[0]).toEqualTypeOf<string>();

    return queue.peek();
  }

  expectTypeOf(queue).toEqualTypeOf<Queue<readonly string[]>>();

  return undefined;
};

const checkExactQueue = (): readonly [number, number] => {
  const exact = Queue.of(1, 2);

  if (!exact.isNonEmpty()) {
    throw new Error("Expected a non-empty exact queue");
  }

  expectTypeOf(exact).toEqualTypeOf<Queue<readonly [1, 2]>>();
  expectTypeOf(exact.peek()).toEqualTypeOf<1>();

  const [front, rest] = exact.dequeue();

  expectTypeOf(front).toEqualTypeOf<1>();
  expectTypeOf(rest).toEqualTypeOf<Queue<readonly [2]>>();

  return [front, rest.peek()];
};

const checkMatrixGuard = (row: number, column: number): 1 | 2 | 3 | 4 | undefined => {
  expectTypeOf(matrix.hasRow(row)).toEqualTypeOf<boolean>();
  expectTypeOf(matrix.hasCol(column)).toEqualTypeOf<boolean>();

  if (matrix.hasRow(row) && matrix.hasCol(column)) {
    expectTypeOf(row).toEqualTypeOf<0 | 1>();
    expectTypeOf(column).toEqualTypeOf<0 | 1>();
    expectTypeOf(matrix.get(row, column)).toEqualTypeOf<1 | 2 | 3 | 4>();

    return matrix.get(row, column);
  }

  expectTypeOf(row).toEqualTypeOf<number>();
  expectTypeOf(column).toEqualTypeOf<number>();

  return undefined;
};

const checkLargeMatrix = (row: number, column: number): boolean => {
  if (largeMatrix.hasRow(row) && largeMatrix.hasCol(column)) {
    expectTypeOf(row).toEqualTypeOf<Row256>();
    expectTypeOf(column).toEqualTypeOf<0 | 1>();

    return true;
  }

  return false;
};

const checkOverMatrix = (row: number, column: number): boolean => {
  expectTypeOf(overMatrix.hasRow(row)).toEqualTypeOf<boolean>();
  expectTypeOf(overMatrix.hasCol(column)).toEqualTypeOf<boolean>();

  return overMatrix.hasRow(row) && overMatrix.hasCol(column);
};

const checkDynamicMatrix = (row: number, column: number): boolean => {
  expectTypeOf(dynamicMatrix.hasRow(row)).toEqualTypeOf<boolean>();
  expectTypeOf(dynamicMatrix.hasCol(column)).toEqualTypeOf<boolean>();

  return dynamicMatrix.hasRow(row) && dynamicMatrix.hasCol(column);
};

const checkLiteralRow = (row: 0 | 5): boolean => {
  expectTypeOf(matrix.hasRow(row)).toEqualTypeOf<boolean>();

  if (matrix.hasRow(row)) {
    expectTypeOf(row).toEqualTypeOf<0 | 5>();

    return true;
  }

  expectTypeOf(row).toEqualTypeOf<0 | 5>();

  return false;
};

const checkLiteralColumn = (column: 0 | 2): boolean => {
  expectTypeOf(matrix.hasCol(column)).toEqualTypeOf<boolean>();

  if (matrix.hasCol(column)) {
    expectTypeOf(column).toEqualTypeOf<0 | 2>();

    return true;
  }

  expectTypeOf(column).toEqualTypeOf<0 | 2>();

  return false;
};

const readMatrix = (row: number, column: number): 1 | 2 | 3 | 4 | undefined =>
  matrix.hasRow(row) && matrix.hasCol(column) ? matrix.get(row, column) : undefined;

const zeros = Matrix.zeros(3, 3);

const readZeros = (row: number, column: number): 0 | 1 | 2 | 3 | 4 | undefined => {
  if (zeros.hasRow(row) && zeros.hasCol(column)) {
    return zeros.get(row, column);
  }

  return undefined;
};

describe("exact key evidence", () => {
  it("allows value and open-dictionary widening but rejects hiding fields", () => {
    const openGraphView: Graph<Readonly<Record<string, readonly string[]>>> = graph;

    const wideGraph: Graph<{
      readonly a: readonly string[];
      readonly b: readonly string[];
      readonly c: readonly string[];
    }> = graph;

    const openMapView: TypedMap<OpenFields> = map;
    const wideMap: TypedMap<{ a: number; b: string }> = map;
    const optionalMap: TypedMap<{ a: 1; b?: 2 }> = TypedMap.of({ a: 1 });

    expect([
      openGraphView.canReach("a", "c"),
      wideGraph.canReach("a", "b"),
      openMapView.get("a"),
      wideMap.get("b"),
      optionalMap.get("b"),
    ]).toStrictEqual([true, true, 1, "x", undefined]);
  });
});

describe("dynamic key guards", () => {
  it("narrows a dynamic graph vertex and map key on closed sets", () => {
    expectTypeOf(graph.hasVertex("a")).toEqualTypeOf<boolean>();
    expectTypeOf(map.hasKey("a")).toEqualTypeOf<boolean>();

    expect([
      checkClosedVertex("a"),
      checkClosedVertex("missing"),
      checkClosedKey("a"),
      checkClosedKey("missing"),
      checkVertexUnion("a"),
      checkVertexUnion("z"),
      checkKeyUnion("a"),
      checkKeyUnion("z"),
      graph.hasVertex("a"),
      graph.hasVertex("missing"),
      map.hasKey("a"),
      map.hasKey("missing"),
    ]).toStrictEqual([1, -1, 1, undefined, "a", "z", "a", "z", true, false, true, false]);
  });

  it("returns boolean for open key sets and optional fields", () => {
    expectTypeOf(openGraph.hasVertex("a")).toEqualTypeOf<boolean>();
    expectTypeOf(openMap.hasKey("a")).toEqualTypeOf<boolean>();
    expectTypeOf(optional.hasKey("a")).toEqualTypeOf<boolean>();

    expect([
      checkOpenVertex("a"),
      checkOpenVertex("missing"),
      checkOpenKey("a"),
      checkOpenKey("missing"),
      checkOptionalUnion("a"),
      checkOptionalUnion("b"),
      checkOptionalKey("a"),
      checkOptionalKey("missing"),
      optional.get("a"),
      optional.get("b"),
    ]).toStrictEqual([true, false, true, false, false, true, false, false, undefined, 2]);
  });

  it("handles an untyped key without narrowing", () => {
    // oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any.
    const anyKey: any = "a";

    expectTypeOf(graph.hasVertex(anyKey)).toEqualTypeOf<boolean>();
    expectTypeOf(map.hasKey(anyKey)).toEqualTypeOf<boolean>();

    expect([graph.hasVertex(anyKey), map.hasKey(anyKey)]).toStrictEqual([true, true]);
  });
});

describe("dynamic non-empty sequences", () => {
  it("narrows dynamic stacks while preserving exact tuples", () => {
    expectTypeOf(dynamicStack).toEqualTypeOf<Stack<readonly number[]>>();

    expect([
      checkDynamicStack(dynamicStack),
      checkDynamicStack(Stack.empty()),
      checkExactStack(),
      dynamicStack.isNonEmpty(),
      Stack.empty().isNonEmpty(),
    ]).toStrictEqual([3, undefined, [2, 1], true, false]);
  });

  it("narrows dynamic queues while preserving exact tuples", () => {
    expectTypeOf(dynamicQueue).toEqualTypeOf<Queue<readonly string[]>>();

    expect([
      checkDynamicQueue(dynamicQueue),
      checkDynamicQueue(Queue.empty()),
      checkExactQueue(),
      dynamicQueue.isNonEmpty(),
      Queue.empty().isNonEmpty(),
    ]).toStrictEqual(["a", undefined, [1, 2], true, false]);
  });
});

describe("matrix axis guards", () => {
  it("narrows dynamic indices and returns boolean for literals and dynamic dimensions", () => {
    expectTypeOf(matrix.hasRow(0)).toEqualTypeOf<boolean>();
    expectTypeOf(matrix.hasCol(1)).toEqualTypeOf<boolean>();
    expectTypeOf(emptyMatrix.hasRow(0)).toEqualTypeOf<boolean>();
    expectTypeOf(overMatrix.hasRow(0)).toEqualTypeOf<boolean>();

    expect([
      checkMatrixGuard(1, 0),
      checkMatrixGuard(2, 0),
      checkMatrixGuard(0, 2),
      checkLargeMatrix(255, 1),
      checkLargeMatrix(256, 1),
      checkLargeMatrix(0, 2),
      checkOverMatrix(0, 0),
      checkDynamicMatrix(0, 0),
      checkLiteralRow(0),
      checkLiteralRow(5),
      checkLiteralColumn(0),
      checkLiteralColumn(2),
    ]).toStrictEqual([
      3,
      undefined,
      undefined,
      true,
      false,
      false,
      true,
      true,
      true,
      false,
      true,
      false,
    ]);
    expect([
      matrix.hasRow(1),
      matrix.hasRow(2),
      matrix.hasRow(-1),
      matrix.hasRow(0.5),
      matrix.hasRow(Number.NaN),
      matrix.hasCol(1),
      matrix.hasCol(2),
      matrix.hasCol(-1),
      matrix.hasCol(0.5),
      matrix.hasCol(Number.NaN),
    ]).toStrictEqual([true, false, false, false, false, true, false, false, false, false]);
  });

  it("lets get return the union of possible cells after both guards", () => {
    expect([
      readMatrix(1, 0),
      readMatrix(2, 0),
      readMatrix(0, 2),
      readZeros(2, 2),
      readZeros(3, 0),
    ]).toStrictEqual([3, undefined, undefined, 0, undefined]);
    expect(zeros.get(untyped(1), 0)).toBe(0);
    expect(matrix.get(0, 1)).toBe(2);
  });
});

describe("readable rejection messages stay invalid", () => {
  it("allows existing exact heap calls", () => {
    const heap = Heap.from([1, 2], compareNumbers).push(3);

    expectTypeOf(heap.peek()).toEqualTypeOf<1>();

    expect(heap.peek()).toBe(1);
  });
});

const checkDynamicStackRejection = (): void => {
  const values: number[] = [1];
  const stack = Stack.from(values);

  // @ts-expect-error -- this stack may be empty
  stack.peek();
  // @ts-expect-error -- this stack may be empty
  stack.pop();
};

const checkDynamicQueueRejection = (): void => {
  const values: number[] = [1];
  const queue = Queue.from(values);

  // @ts-expect-error -- this queue may be empty
  queue.peek();
  // @ts-expect-error -- this queue may be empty
  queue.dequeue();
};

const checkLargeRejection = (row: number): void => {
  if (overMatrix.hasRow(row)) {
    // @ts-expect-error -- larger dimensions do not narrow
    overMatrix.get(row, 0);
  }
};

// These calls must remain invalid in strict consumer code.
export const rejected = (): void => {
  const source = TypedMap.of({ a: 1, b: "x" });

  // @ts-expect-error -- a view cannot hide graph vertices
  accept<Graph<{ readonly a: readonly string[] }>>(graph);

  // @ts-expect-error -- a closed view cannot hide map fields
  accept<TypedMap<{ readonly a: number }>>(map);

  // @ts-expect-error -- forgetting b before widening a closed optional map is rejected
  accept<TypedMap<{ readonly a: 1 }>>(source);

  checkDynamicStackRejection();
  checkDynamicQueueRejection();

  const maybeHeap: Heap<number> = Heap.from([1], compareNumbers);

  // @ts-expect-error -- this heap may be empty
  maybeHeap.peek();
  // @ts-expect-error -- this heap may be empty
  maybeHeap.pop();

  const fixed = Matrix.zeros(3, 3);

  const checkDynamicIndices = (row: number, column: number): void => {
    // @ts-expect-error -- a dynamic row needs hasRow
    fixed.get(row, 0);
    // @ts-expect-error -- a dynamic column needs hasCol
    fixed.get(0, column);
  };

  checkDynamicIndices(0, 0);

  const checkUnionIndex = (row: 0 | 3): void => {
    // @ts-expect-error -- every union member must be inside the axis
    fixed.get(row, 0);
  };

  checkUnionIndex(0);

  // @ts-expect-error -- a dynamic dimension has no provable index
  dynamicMatrix.get(0, 0);

  // @ts-expect-error -- negative indices are invalid
  fixed.get(-1, 0);
  // @ts-expect-error -- fractional indices are invalid
  fixed.get(0, 0.5);
  // @ts-expect-error -- out-of-bounds indices are invalid
  fixed.get(3, 0);

  checkLargeRejection(0);
};
