/** Generate large consumer inputs without committing megabytes of repeated literals. */
import * as FileSystem from "node:fs";

const directory = ".vp/type-limits";

const series = (count: number, format: (index: number) => string): string =>
  Array.from({ length: count }, (_, index) => format(index)).join(",\n");

const graph = series(65_536, (i) => `v${i}: ["v${i + 1}"]`);
const tuple = series(9999, String);
const ordered = series(1024, (i) => String((i * 73) % 1024));
const digits = series(8192, () => "9");
const factors = series(512, (i) => String(i + 1));

const labels = series(1005, (i) => `"label-${i}"`);
const products = ".multiply(identity)".repeat(24);

const mapSteps = (start: number, end: number): string =>
  Array.from({ length: end - start + 1 }, (_, offset) => {
    const step = start + offset;
    const value = step % 2 === 0 ? String(step) : JSON.stringify(`s${step}`);

    return `.set("x", ${value})`;
  }).join("");

const smallMapPrefix = mapSteps(1, 50);
const smallMapSuffix = mapSteps(51, 200);
const largeMapFields = series(200, (i) => `k${i}: ${i}`);

const largeMapSteps = (start: number, end: number): string =>
  Array.from({ length: end - start + 1 }, (_, offset) => {
    const step = start + offset;
    const value = step % 2 === 0 ? String(1000 + step) : JSON.stringify(`s${step}`);

    return `.set("k${step}", ${value})`;
  }).join("");

const largeMapPrefix = largeMapSteps(0, 24);
const largeMapSuffix = largeMapSteps(25, 49);
const largeDeleteChain = Array.from({ length: 50 }, (_, i) => `.delete("k${i}")`).join("");

const unionChain = Array.from({ length: 100 }, (_, offset) => {
  const step = offset + 1;
  const setFlag = step % 2 === 0 ? "true" : "false";
  const deleteFlag = step % 2 === 1 ? "true" : "false";

  return `.set(keyAB(${setFlag}), unionValue).delete(keyAB(${deleteFlag}))`;
}).join("");

const openSameChain = Array.from({ length: 200 }, (_, i) => `.set("a", ${i + 1})`).join("");
const openDistinctChain = Array.from({ length: 50 }, (_, i) => `.set("k${i}", ${i})`).join("");
const templateChain = Array.from({ length: 200 }, (_, i) => `.set("id1", ${i + 1})`).join("");
const numericChain = Array.from({ length: 200 }, (_, i) => `.set("1", ${i + 1})`).join("");

// The large dot product gets its own consumer module and compiler instantiation budget.
const dotProduct = `
import { Matrix } from "../../dist/matrix.js";
type Same<A,B> = [A] extends [B] ? [B] extends [A] ? true : false : false;
type Assert<T extends true> = T;

const row = Matrix.of([[${digits}]]);
const dot = row.multiply(row.transpose()).get(0,0);
type DotLimit = Assert<Same<typeof dot,${8192 * 81}>>;
declare const check: DotLimit;
void check;
`;

const source = `
import { BitSet } from "../../dist/bit-set.js";
import { Bits } from "../../dist/bits.js";
import { FenwickTree } from "../../dist/fenwick-tree.js";
import { Graph } from "../../dist/graph.js";
import { Heap } from "../../dist/heap.js";
import { LazySegmentTree } from "../../dist/lazy-segment-tree.js";
import { Matrix } from "../../dist/matrix.js";
import { OrderedSet } from "../../dist/ordered-set.js";
import { SegmentTree } from "../../dist/segment-tree.js";
import { SparseTable } from "../../dist/sparse-table.js";
import { Stack } from "../../dist/stack.js";
import { TypedMap } from "../../dist/typed-map.js";
import { BloomFilter } from "../../dist/bloom-filter.js";
import { recordCodec } from "../../dist/record-codec.js";
import type { RecordOf } from "../../dist/record-codec.js";
type Same<A,B> = [A] extends [B] ? [B] extends [A] ? true : false : false;
type Assert<T extends true> = T;

const graph = Graph.from({${graph},v65536:["v0"],isolated:[]});
const reachable = graph.canReach("v0","v65536");
const unreachable = graph.canReach("v0","isolated");

const reversed = Stack.of(${tuple}).reverse();
const first = reversed.at(0);
const last = reversed.at(-1);
const middle = reversed.at(4999);

const heap = Heap.of(${ordered});
const minimum = heap.peek();
const set = OrderedSet.of(${ordered});
const maximum = set.delete(1023).at(-1);
const intersection = set.intersection(OrderedSet.of(1,2,1025)).toArray();

const larger = Matrix.of([[${factors}]]);
const squares = larger.multiply(larger.transpose()).get(0,0);
const identity = Matrix.of([[1,0],[0,1]]);
const chain = identity${products};
const exact = chain.get(0,0);
const widened = chain.multiply(identity).get(0,0);
const largeSchema = { kind: [${labels}] } as const;
const largeCodec = recordCodec(largeSchema);
const largeRow: RecordOf<typeof largeSchema> = { kind: "label-1004" };
const largeUnpacked = largeCodec.unpack(largeCodec.pack([largeRow]));

const smallMapBase = TypedMap.of({ x: 0, y: "keep" });
const smallMapOld = smallMapBase${smallMapPrefix};
const smallMapResult = smallMapOld${smallMapSuffix};
const largeMapBase = TypedMap.of({ ${largeMapFields} });
const largeMapOld = largeMapBase${largeMapPrefix};
const largeMapResult = largeMapOld${largeMapSuffix};
const largeMapDeleted = largeMapBase${largeDeleteChain};
const keyAB = (flag: boolean): "a" | "b" => (flag ? "a" : "b");
const unionValue: number = 1;
const unionMapBase = TypedMap.of({ a: 1, b: 2 });
const unionMapResult = unionMapBase${unionChain};
const openMapBase = TypedMap.of({} as Record<string, number>);
const openMapResult = openMapBase${openSameChain};
const openDistinctResult = openMapBase${openDistinctChain};
const templateMapResult = TypedMap.of({} as Record<\`id\${number}\`, number>)${templateChain};
const numericMapResult = TypedMap.of({} as Record<number, number>)${numericChain};
// @ts-expect-error -- deleted field
largeMapDeleted.get("k0");
const smallFinal = smallMapResult.get("x");
const smallOldValue = smallMapOld.get("x");
const smallBaseValue = smallMapBase.get("x");
const smallKeep = smallMapResult.get("y");
const largeFinal = largeMapResult.get("k49");
const largeEvenFinal = largeMapResult.get("k48");
const largeOldValue = largeMapOld.get("k24");
const largeBaseValue = largeMapBase.get("k48");
const largeKept = largeMapResult.get("k199");
const largeDeletedKept = largeMapDeleted.get("k199");
const largeDeletedBase = largeMapBase.get("k0");
const unionA = unionMapResult.get("a");
const unionB = unionMapResult.get("b");
const openFinal = openMapResult.get("a");
const openBaseValue = openMapBase.get("a");
const openDistinctFinal = openDistinctResult.get("k49");
const templateFinal = templateMapResult.get("id1");
const numericFinal = numericMapResult.get("1");

type Index = number & { readonly index: unique symbol };
const isIndex = (value: number): value is Index =>
  Number.isSafeInteger(value) && value >= 0;
const indexed = (value: number): Index => {
  if (!isIndex(value)) throw new RangeError("Invalid index");
  return value;
};
const indexZero = indexed(0);
const indexOne = indexed(1);
const indexTwo = indexed(2);
const indexSize = indexed(3);
const sparse = SparseTable.from([4, 5, 6], Math.min);
const sparseBrandIndex = sparse.at(indexOne);
const sparseBrandStart = sparse.query(indexZero);
const sparseBrandRange = sparse.query(indexZero, indexTwo);
const segment = SegmentTree.from([1, 2, 3], (left: number, right: number) => left + right, 0);
const segmentBrandIndex = segment.get(indexOne);
const segmentBrandSet = segment.set(indexOne, 4).get(indexOne);
const segmentBrandQuery = segment.query(indexZero, indexTwo);
const segmentBrandFind = segment.findEnd(indexZero, (value) => value < 100);
const lazy = LazySegmentTree.from([1, 2, 3], {
  combine: (left: number, right: number) => left + right,
  identity: 0,
  apply: (update: number, value: number) => update + value,
  compose: (newer: number, older: number) => newer + older
});
const lazyBrandIndex = lazy.get(indexOne);
const lazyBrandSet = lazy.set(indexOne, 4).get(indexOne);
const lazyBrandQuery = lazy.query(indexZero, indexTwo);
const lazyBrandUpdate = lazy.update(indexZero, indexTwo, 1).get(indexOne);
const fenwick = FenwickTree.zeros(3);
const fenwickBrandIndex = fenwick.get(indexOne);
const fenwickBrandSet = fenwick.set(indexOne, 4).get(indexOne);
const fenwickBrandAdd = fenwick.add(indexOne, 2).get(indexOne);
const fenwickBrandSum = fenwick.sum(indexZero, indexTwo);
const fenwickBrandPrefix = fenwick.prefix(indexTwo);
const bitSet = BitSet.empty(3);
const bitSetBrandHas = bitSet.has(indexOne);
const bitSetBrandAdd = bitSet.add(indexOne).count;
const bitSetBrandNext = bitSet.next(indexTwo);
const brandedMatrix = Matrix.zeros(indexSize, indexSize).tryGet(indexOne, indexZero);
const brandedFenwickSize = FenwickTree.zeros(indexSize).get(indexOne);
const brandedBitSetSize = BitSet.empty(indexSize).has(indexOne);
const brandedBits = Bits.from(indexed(13)).value;
const brandedBloom = new BloomFilter({ capacity: indexed(100), errorRate: 0.01 }).bitCount;

type Limits = [
 Assert<Same<typeof reachable,true>>,
 Assert<Same<typeof unreachable,false>>,
 Assert<Same<typeof first,9998>>,
 Assert<Same<typeof middle,4999>>,
 Assert<Same<typeof last,0>>,
 Assert<Same<typeof minimum,0>>,
 Assert<Same<typeof exact,1>>,
 Assert<Same<typeof widened,number>>,
 Assert<Same<typeof set.size,1024>>,
 Assert<Same<typeof maximum,1022>>,
 Assert<Same<typeof intersection,readonly [1,2]>>,
 Assert<Same<typeof squares,${(512 * 513 * 1025) / 6}>>,
 Assert<Same<typeof largeRow.kind,(typeof largeSchema)["kind"][number]>>,
 Assert<Same<typeof largeUnpacked,RecordOf<typeof largeSchema>[]>>,
 Assert<Same<typeof smallFinal,200>>,
 Assert<Same<typeof smallOldValue,50>>,
 Assert<Same<typeof smallBaseValue,0>>,
 Assert<Same<typeof smallKeep,"keep">>,
 Assert<Same<typeof largeFinal,"s49">>,
 Assert<Same<typeof largeEvenFinal,1048>>,
 Assert<Same<typeof largeOldValue,1024>>,
 Assert<Same<typeof largeBaseValue,48>>,
 Assert<Same<typeof largeKept,199>>,
 Assert<Same<typeof largeDeletedKept,199>>,
 Assert<Same<typeof largeDeletedBase,0>>,
 Assert<Same<typeof unionA,number | undefined>>,
 Assert<Same<typeof unionB,number | undefined>>,
 Assert<Same<typeof openFinal,200>>,
 Assert<Same<typeof openBaseValue,number | undefined>>,
 Assert<Same<typeof openDistinctFinal,49>>,
 Assert<Same<typeof templateFinal,200>>,
 Assert<Same<typeof numericFinal,200>>,
 Assert<Same<typeof sparseBrandIndex,number>>,
 Assert<Same<typeof sparseBrandStart,number | undefined>>,
 Assert<Same<typeof sparseBrandRange,number | undefined>>,
 Assert<Same<typeof segmentBrandIndex,number>>,
 Assert<Same<typeof segmentBrandSet,number>>,
 Assert<Same<typeof segmentBrandQuery,number>>,
 Assert<Same<typeof segmentBrandFind,number>>,
 Assert<Same<typeof lazyBrandIndex,number>>,
 Assert<Same<typeof lazyBrandSet,number>>,
 Assert<Same<typeof lazyBrandQuery,number>>,
 Assert<Same<typeof lazyBrandUpdate,number>>,
 Assert<Same<typeof fenwickBrandIndex,number>>,
 Assert<Same<typeof fenwickBrandSet,number>>,
 Assert<Same<typeof fenwickBrandAdd,number>>,
 Assert<Same<typeof fenwickBrandSum,number>>,
 Assert<Same<typeof fenwickBrandPrefix,number>>,
 Assert<Same<typeof bitSetBrandHas,boolean>>,
 Assert<Same<typeof bitSetBrandAdd,number>>,
 Assert<Same<typeof bitSetBrandNext,number | undefined>>,
 Assert<Same<typeof brandedMatrix,0 | undefined>>,
 Assert<Same<typeof brandedFenwickSize,number>>,
 Assert<Same<typeof brandedBitSetSize,boolean>>,
 Assert<Same<typeof brandedBits,number>>,
 Assert<Same<typeof brandedBloom,number>>
];
declare const checks: Limits;
void checks;
`;

FileSystem.mkdirSync(directory, { recursive: true });

FileSystem.writeFileSync(`${directory}/consumer.ts`, source);

FileSystem.writeFileSync(`${directory}/dot-product.ts`, dotProduct);

FileSystem.writeFileSync(
  `${directory}/tsconfig.json`,
  JSON.stringify({
    extends: "../../tsconfig.dist.json",
    include: ["dot-product.ts", "consumer.ts"],
  })
);
