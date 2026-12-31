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

const source = `
import { Graph, Heap, Matrix, OrderedSet, Stack } from "../../dist/index.js";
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

const row = Matrix.of([[${digits}]]);
const dot = row.multiply(row.transpose()).get(0,0);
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
 Assert<Same<typeof dot,${8192 * 81}>>,
 Assert<Same<typeof squares,${(512 * 513 * 1025) / 6}>>,
 Assert<Same<typeof largeRow.kind,(typeof largeSchema)["kind"][number]>>,
 Assert<Same<typeof largeUnpacked,RecordOf<typeof largeSchema>[]>>
];
declare const checks: Limits;
void checks;
`;

FileSystem.mkdirSync(directory, { recursive: true });

FileSystem.writeFileSync(`${directory}/consumer.ts`, source);

FileSystem.writeFileSync(
  `${directory}/tsconfig.json`,
  JSON.stringify({
    extends: "../../tsconfig.dist.json",
    include: ["consumer.ts"],
  })
);
