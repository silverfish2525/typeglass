// oxlint-disable typescript/no-unsafe-enum-assignment -- Tests exercise enum and plain spellings.
import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { recordCodec } from "../src/threads/record-codec";
import type { RecordOf } from "../src/threads/record-codec";

// oxlint-disable typescript/no-unsafe-call -- Tests call the codec the way untyped JavaScript does.
// oxlint-disable typescript/no-unsafe-member-access -- Tests call the codec the way untyped JavaScript does.
// oxlint-disable anti-slop/no-object-parameters -- Tests pass values from untyped JavaScript.
// oxlint-disable anti-slop/no-unknown-parameters -- Tests run callbacks that may return any value.
// oxlint-disable anti-slop/no-unknown-returns -- The callback contract uses unknown for values it inspects.

declare enum EnumCodecKind {
  Admin = "admin",
  User = "user",
}

// oxlint-disable-next-line vitest/require-hook -- Tests install the runtime values of ambient enums.
Object.assign(globalThis, {
  EnumCodecKind: { Admin: "admin", User: "user" },
});

const schema = {
  kind: ["add", "remove"],
  id: "integer",
  amount: "number",
  done: "boolean",
} as const;

const codec = recordCodec(schema);

const unconstSchema = {
  kind: ["add", "remove"],
  id: "integer",
  amount: "number",
  done: "boolean",
};

declare const openKind: string;

const mutableWords = ["add", "remove"];
const symbolKey = Symbol("symbol field");

const rejectSchemas = (): void => {
  // @ts-expect-error -- A kind typed string is open and loses the fixed words.
  recordCodec({ kind: openKind });
  // @ts-expect-error -- A mutable string list is open and loses the fixed words.
  recordCodec({ kind: mutableWords });
  // @ts-expect-error -- A schema variable without as const has open kinds.
  recordCodec(unconstSchema);
  // @ts-expect-error -- Symbol field names are not allowed.
  recordCodec({ a: "integer", [symbolKey]: "boolean" });
};

interface Row {
  readonly kind: "add" | "remove";
  readonly id: number;
  readonly amount: number;
  readonly done: boolean;
}

// oxlint-disable-next-line typescript/no-explicit-any -- Tests pass untyped JavaScript values.
const loose = (value: object | number | string | boolean | null | undefined): any => value;

const messageOf = (action: () => unknown): string | undefined => {
  try {
    action();

    return undefined;
  } catch (error) {
    return error instanceof TypeError ? error.message : `Not a TypeError: ${String(error)}`;
  }
};

const collect = (actual: string | undefined, expected: string): string[] =>
  actual === expected ? [] : [`expected ${expected}, got ${String(actual)}`];

const random = (seed: number): (() => number) => {
  let state = seed;

  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;

    return state / 4_294_967_296;
  };
};

type FieldKind = "number" | "integer" | "boolean" | readonly string[];

type DynamicSchema = Record<string, FieldKind>;

type DynamicRow = Record<string, number | boolean | string>;

const randomKind = (draw: () => number): FieldKind => {
  const pick = Math.floor(draw() * 4);

  if (pick === 0) {
    return "number";
  }

  if (pick === 1) {
    return "integer";
  }

  if (pick === 2) {
    return "boolean";
  }

  const values: string[] = [];
  const count = 1 + Math.floor(draw() * 4);

  for (let index = 0; index < count; index += 1) {
    values.push(`word${String(index)}${String(Math.floor(draw() * 1000))}`);
  }

  return values;
};

const randomValue = (draw: () => number, kind: FieldKind): number | boolean | string => {
  if (kind === "boolean") {
    return draw() < 0.5;
  }

  if (kind === "number") {
    const special = draw();

    if (special < 0.05) {
      return Number.NaN;
    }

    if (special < 0.1) {
      return Infinity;
    }

    if (special < 0.15) {
      return -Infinity;
    }

    if (special < 0.2) {
      return -0;
    }

    return draw() * 2000 - 1000;
  }

  if (kind === "integer") {
    if (draw() < 0.1) {
      return -0;
    }

    return Math.floor(draw() * 2_000_000) - 1_000_000;
  }

  return kind[Math.floor(draw() * kind.length)] ?? "";
};

const randomRecord = (draw: () => number, generated: DynamicSchema): DynamicRow => {
  const record: DynamicRow = {};

  for (const [name, kind] of Object.entries(generated)) {
    record[name] = randomValue(draw, kind);
  }

  return record;
};

const packFailures = (
  target: object,
  cases: readonly (readonly [readonly unknown[], string])[]
): string[] => {
  const failures: string[] = [];

  for (const [records, expected] of cases) {
    const actual = messageOf(() => loose(target).pack(records));

    if (actual !== expected) {
      failures.push(`expected ${expected}, got ${String(actual)}`);
    }
  }

  return failures;
};

const randomRoundTrip = (): { readonly total: number; readonly failures: readonly string[] } => {
  const draw = random(12_345);
  const failures: string[] = [];
  let total = 0;

  for (let schemaIndex = 0; schemaIndex < 20; schemaIndex += 1) {
    const generated: DynamicSchema = {};

    for (let fieldIndex = 0; fieldIndex < 1 + Math.floor(draw() * 4); fieldIndex += 1) {
      generated[`field${String(fieldIndex)}`] = randomKind(draw);
    }

    const randomCodec = recordCodec(generated);
    const records: DynamicRow[] = [];

    for (let recordIndex = 0; recordIndex < 50; recordIndex += 1) {
      records.push(randomRecord(draw, generated));
    }

    total += records.length;
    const packed = randomCodec.pack(records);
    const cloned = structuredClone(packed, { transfer: [packed.buffer] });
    const unpacked = randomCodec.unpack(cloned);

    if (unpacked.length !== records.length) {
      failures.push(`schema ${String(schemaIndex)} returned ${String(unpacked.length)} records`);
      continue;
    }

    for (let index = 0; index < records.length; index += 1) {
      const expected = records[index];
      const actual = unpacked[index];

      if (expected === undefined || actual === undefined) {
        failures.push(`schema ${String(schemaIndex)} record ${String(index)} is missing`);
        continue;
      }

      for (const name of Object.keys(generated)) {
        if (!Object.is(actual[name], expected[name])) {
          failures.push(
            `schema ${String(schemaIndex)} record ${String(index)} field ${name}: ${String(actual[name])} != ${String(expected[name])}`
          );
        }
      }
    }
  }

  return { failures, total };
};

const installChangingGetter = (row: Row, field: keyof Row, mutate: () => void): (() => number) => {
  let reads = 0;
  const value = row[field];

  Object.defineProperty(row, field, {
    configurable: true,
    enumerable: true,
    get: () => {
      reads += 1;

      if (reads > 1) {
        return "invalid";
      }

      mutate();

      return value;
    },
  });

  return () => reads;
};

const alternateSchemaFailures = (): string[] => {
  const base = recordCodec({ kind: ["add", "remove"], id: "integer" });
  const packed = base.pack([{ kind: "add", id: 1 }]);

  const others = [
    recordCodec({ id: "integer", kind: ["add", "remove"] }),
    recordCodec({ id: "integer", type: ["add", "remove"] }),
    recordCodec({ kind: "number", id: "integer" }),
    recordCodec({ kind: ["remove", "add"], id: "integer" }),
    recordCodec({ kind: ["add", "other"], id: "integer" }),
    recordCodec({ kind: ["add"], id: "integer" }),
  ];

  const failures: string[] = [];

  for (const other of others) {
    failures.push(
      ...collect(
        messageOf(() => other.unpack(packed)),
        "Packed with a different schema"
      )
    );
  }

  return failures;
};

const bufferFailures = (): string[] => {
  const row: Row = { kind: "add", id: 1, amount: 1.5, done: false };
  const packed = codec.pack([row, { ...row, id: 2, done: true }]);

  const notTyped = [
    [0, 1, 2, 3],
    new ArrayBuffer(32),
    new Float32Array(4),
    { length: 8 },
    new Float64Array(3),
  ];

  const failures: string[] = [];

  for (const value of notTyped) {
    const actual = messageOf(() => codec.unpack(value));

    if (actual === undefined || !actual.startsWith("Not a")) {
      failures.push(`accepted ${Object.prototype.toString.call(value)}: ${String(actual)}`);
    }
  }

  const wrongMagic = new Float64Array(packed);

  wrongMagic[0] = 0;
  failures.push(
    ...collect(
      messageOf(() => codec.unpack(wrongMagic)),
      "Not a record buffer"
    )
  );

  for (const cell of [2, 3]) {
    const wrongHash = new Float64Array(packed);

    wrongHash[cell] = 0;
    failures.push(
      ...collect(
        messageOf(() => codec.unpack(wrongHash)),
        "Packed with a different schema"
      )
    );
  }

  for (const count of [0, 1, 3, -1, -0, 1.5, Number.NaN, Infinity, 2 ** 53]) {
    const wrongCount = new Float64Array(packed);

    wrongCount[1] = count;
    failures.push(
      ...collect(
        messageOf(() => codec.unpack(wrongCount)),
        "Invalid record count"
      )
    );
  }

  const cells: readonly (readonly [number, number, string])[] = [
    [1, 1.5, 'Record 1: "id" must be an integer'],
    [1, Number.NaN, 'Record 1: "id" must be an integer'],
    [1, 2 ** 53, 'Record 1: "id" must be an integer'],
    [3, 2, 'Record 1: "done" must be a boolean'],
    [3, 0.5, 'Record 1: "done" must be a boolean'],
    [0, 2, 'Record 1: "kind" must be a listed string'],
    [0, -1, 'Record 1: "kind" must be a listed string'],
    [0, 0.5, 'Record 1: "kind" must be a listed string'],
  ];

  for (const [field, value, expected] of cells) {
    const garbage = new Float64Array(packed);

    garbage[4 + field + 4] = value;
    failures.push(
      ...collect(
        messageOf(() => codec.unpack(garbage)),
        expected
      )
    );
  }

  const anyNumber = new Float64Array(packed);

  anyNumber[4 + 2 + 4] = Number.NaN;
  const decoded = codec.unpack(anyNumber);

  if (!Object.is(decoded[1]?.amount, Number.NaN)) {
    failures.push("number cell did not keep NaN");
  }

  const minusZero = new Float64Array(packed);

  minusZero[4 + 3 + 4] = -0;
  minusZero[4 + 0 + 4] = -0;
  const decodedZero = codec.unpack(minusZero);

  const [, zeroRecord] = decodedZero;

  if (zeroRecord === undefined || zeroRecord.done || zeroRecord.kind !== "add") {
    failures.push("negative zero cell did not decode to the right value");
  }

  return failures;
};

describe("record codec", () => {
  it("types records and rejects bad input at compile time", () => {
    const inline = recordCodec({
      kind: ["add", "remove"],
      id: "integer",
      amount: "number",
      done: "boolean",
    });

    const valid: Row = { kind: "add", id: 1, amount: 2.5, done: false };
    const packed = inline.pack([valid]);
    const shared: readonly Row[] = [valid];

    expectTypeOf<RecordOf<typeof schema>>().toEqualTypeOf<Row>();
    expectTypeOf<Row>().toEqualTypeOf<RecordOf<typeof schema>>();
    expectTypeOf(packed).toEqualTypeOf<Float64Array<ArrayBuffer>>();
    expectTypeOf(inline.unpack(packed)).toEqualTypeOf<Row[]>();
    expectTypeOf(inline.pack(shared)).toEqualTypeOf<Float64Array<ArrayBuffer>>();

    const packedEmpty = codec.pack([]);
    // oxlint-disable-next-line typescript/no-explicit-any -- Values from another thread are any before checks.
    const anyData: any = packedEmpty;

    expectTypeOf(codec.unpack(anyData)).toEqualTypeOf<Row[]>();
    expectTypeOf(codec.unpack(anyData)).not.toBeAny();

    const rejectRecords = (): void => {
      // @ts-expect-error -- A record is missing the done field.
      inline.pack([{ kind: "add", id: 1, amount: 2 }]);
      // @ts-expect-error -- A literal record cannot have extra fields.
      inline.pack([{ kind: "add", id: 1, amount: 2.5, done: false, extra: 1 }]);
      // @ts-expect-error -- The kind list does not contain delete.
      inline.pack([{ kind: "delete", id: 1, amount: 2.5, done: false }]);
      // @ts-expect-error -- A number field does not accept a string.
      inline.pack([{ kind: "add", id: 1, amount: "2.5", done: false }]);
    };

    expectTypeOf(rejectSchemas).toEqualTypeOf<() => void>();

    expectTypeOf(rejectRecords).toEqualTypeOf<() => void>();

    const dynamicSchema: Readonly<
      Record<string, "number" | "integer" | "boolean" | readonly string[]>
    > = { id: "integer", note: ["a", "b"] };

    const dynamic = recordCodec(dynamicSchema);

    expectTypeOf<RecordOf<typeof dynamicSchema>>().toEqualTypeOf<
      Readonly<Record<string, number | boolean | string>>
    >();
    expectTypeOf(dynamic.unpack(dynamic.pack([]))).toEqualTypeOf<
      Readonly<Record<string, number | boolean | string>>[]
    >();

    // oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any schema.
    const anySchema: any = { id: "integer" };
    const anyCodec = recordCodec(anySchema);

    expectTypeOf<RecordOf<typeof anySchema>>().toEqualTypeOf<
      Readonly<Record<string, number | boolean | string>>
    >();
    expectTypeOf(anyCodec.unpack(anyCodec.pack([]))).toEqualTypeOf<
      Readonly<Record<string, number | boolean | string>>[]
    >();

    // oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any kind.
    const anyKind: any = "number";
    // oxlint-disable-next-line typescript/no-unsafe-assignment -- The call intentionally passes any to check untyped kinds.
    const kindCodec = recordCodec({ kind: anyKind });
    const kindPacked = kindCodec.pack([]);

    expectTypeOf(kindCodec.unpack(kindPacked)).toEqualTypeOf<
      { readonly kind: number | boolean | string }[]
    >();

    expect(kindCodec.unpack(kindPacked)).toStrictEqual([]);

    const wider = recordCodec({ kind: ["add", "remove"] });
    const narrower = recordCodec({ kind: ["add"] });
    const other = recordCodec({ kind: ["remove"] });

    expectTypeOf(wider).not.toExtend<typeof narrower>();
    expectTypeOf(narrower).not.toExtend<typeof wider>();
    expectTypeOf(narrower).not.toExtend<typeof other>();
    expectTypeOf(other).not.toExtend<typeof narrower>();
  });

  it("rejects bad schemas at compile time and at run time", () => {
    // @ts-expect-error -- A schema needs at least one field.
    expect(() => recordCodec({})).toThrow(TypeError);
    // @ts-expect-error -- The kind date is unknown.
    expect(() => recordCodec({ a: "date" })).toThrow(TypeError);
    // @ts-expect-error -- A kind list must not be empty.
    expect(() => recordCodec({ a: [] })).toThrow(TypeError);
    // @ts-expect-error -- A kind list repeats a string.
    expect(() => recordCodec({ a: ["x", "x"] })).toThrow(TypeError);
    // @ts-expect-error -- A kind list must contain strings.
    expect(() => recordCodec({ a: ["x", 1] })).toThrow(TypeError);
    // @ts-expect-error -- __proto__ is not a valid field name.
    expect(() => recordCodec({ ["__proto__"]: "number" })).toThrow(TypeError);
    // @ts-expect-error -- A schema is a plain object, not an array.
    expect(() => recordCodec([])).toThrow(TypeError);
    // @ts-expect-error -- Symbol field names are not allowed.
    expect(() => recordCodec({ a: "integer", [symbolKey]: "boolean" })).toThrow(
      "Symbol field names are not allowed"
    );

    const kind = ["add", "remove"] as const;
    const mutable = { kind, id: "integer" as const };
    const copied = recordCodec(mutable);

    Reflect.set(kind, 0, "other");
    Reflect.set(mutable, "id", "number");

    const packed = copied.pack([{ kind: "add", id: 1 }]);

    expect(Object.isFrozen(copied)).toBe(true);
    expect(copied.unpack(packed)).toStrictEqual([{ kind: "add", id: 1 }]);
    expect(() => copied.pack([{ kind: "add", id: 1.5 }])).toThrow(
      'Record 0: "id" must be an integer'
    );
  });

  it("rejects a schema whose fields hide, disappear or move to a prototype while copied", () => {
    const hidden = {
      get id(): "integer" {
        Object.defineProperty(this, "price", { enumerable: false });

        return "integer";
      },
      get price(): "number" {
        return "number";
      },
    };

    const removed = {
      get id(): "integer" {
        Reflect.deleteProperty(this, "price");

        return "integer";
      },
      price: "number" as const,
    };

    const inherited = {
      get id(): "integer" {
        Object.setPrototypeOf(this, { price: "number" });
        Reflect.deleteProperty(this, "price");

        return "integer";
      },
      price: "number" as const,
    };

    const expected = "recordCodec requires enumerable string fields";

    expect(messageOf(() => recordCodec(hidden))).toBe(expected);
    expect(messageOf(() => recordCodec(removed))).toBe(expected);
    expect(messageOf(() => recordCodec(inherited))).toBe(expected);
  });

  it("reads own fields only and accepts null-prototype records", () => {
    const own = recordCodec({ x: "integer" });

    const inherited = { __proto__: { x: 7 } };

    expect(messageOf(() => loose(own).pack([inherited]))).toBe('Record 0: "x" must be an integer');

    const row: Row = { kind: "add", id: 1, amount: 2.5, done: false };
    const nullPrototype: Row = { ...row };
    Reflect.setPrototypeOf(nullPrototype, null);

    expect(codec.unpack(codec.pack([nullPrototype]))).toStrictEqual([row]);

    class OwnFields {
      public readonly kind = "add" as const;
      public readonly id = 1;
      public readonly amount = 2.5;
      public readonly done = false;
    }

    expect(codec.unpack(codec.pack([new OwnFields()]))).toStrictEqual([row]);

    class PrototypeField {
      public readonly id = 1;
      public readonly amount = 2.5;
      public readonly done = false;

      // oxlint-disable-next-line typescript/class-literal-property-style, class-methods-use-this -- A prototype getter must be refused by the codec.
      public get kind(): "add" {
        return "add";
      }
    }

    expect(messageOf(() => loose(codec).pack([new PrototypeField()]))).toBe(
      'Record 0: "kind" must be a listed string'
    );

    const text = recordCodec({ toString: "integer" });

    expect(text.unpack(text.pack([{ toString: 5 }]))).toStrictEqual([{ toString: 5 }]);
    expect(messageOf(() => loose(text).pack([{}]))).toBe('Record 0: "toString" must be an integer');
  });

  it("handles a 1005-label schema at run time and checks its duplicates", () => {
    const labels: readonly string[] = Array.from({ length: 1005 }, (_, index) => `label-${index}`);
    const large = recordCodec({ kind: labels });
    const largeRow = { kind: "label-1004" };
    const packed = large.pack([largeRow]);

    expect(large.unpack(packed)).toStrictEqual([largeRow]);

    const repeated: readonly string[] = [...labels, "label-0"];

    expect(messageOf(() => recordCodec({ kind: repeated }))).toBe(
      'Kind list for "kind" repeats a string'
    );
  });

  it("packs nothing and one record, keeping special numbers", () => {
    const empty = codec.pack([]);

    expect(empty).toHaveLength(4);
    expect(empty[1]).toBe(0);
    expect(codec.unpack(empty)).toStrictEqual([]);

    const row: Row = { kind: "remove", id: -12, amount: -0, done: true };
    const packed = codec.pack([row]);
    const unpacked = codec.unpack(packed);

    expect(packed).toHaveLength(8);
    expect(packed[1]).toBe(1);
    expect(unpacked.map((record) => Object.keys(record))).toStrictEqual([
      ["kind", "id", "amount", "done"],
    ]);
    expect(unpacked).toStrictEqual([row]);
    expect(Object.is(unpacked[0]?.amount, -0)).toBe(true);

    const special = codec.pack([
      { kind: "add", id: 0, amount: Number.NaN, done: false },
      { kind: "add", id: 1, amount: Infinity, done: true },
      { kind: "add", id: 2, amount: -Infinity, done: false },
    ]);

    const values = codec.unpack(special);

    expect(Object.is(values[0]?.amount, Number.NaN)).toBe(true);
    expect(values[1]?.amount).toBe(Infinity);
    expect(values[2]?.amount).toBe(-Infinity);
  });

  it("checks each value and names the record and field", () => {
    const failures = packFailures(codec, [
      [[null], "Record 0 must be an object"],
      [[1], "Record 0 must be an object"],
      [[{ kind: "add", id: 1, amount: 1, done: true }, null], "Record 1 must be an object"],
      [[{ id: 1, amount: 1, done: true }], 'Record 0: "kind" must be a listed string'],
      [
        [{ kind: "delete", id: 1, amount: 1, done: true }],
        'Record 0: "kind" must be a listed string',
      ],
      [[{ kind: 1, id: 1, amount: 1, done: true }], 'Record 0: "kind" must be a listed string'],
      [[{ kind: "add", id: 1.5, amount: 1, done: true }], 'Record 0: "id" must be an integer'],
      [
        [{ kind: "add", id: Number.NaN, amount: 1, done: true }],
        'Record 0: "id" must be an integer',
      ],
      [[{ kind: "add", id: Infinity, amount: 1, done: true }], 'Record 0: "id" must be an integer'],
      [[{ kind: "add", id: 2 ** 53, amount: 1, done: true }], 'Record 0: "id" must be an integer'],
      [[{ kind: "add", id: "1", amount: 1, done: true }], 'Record 0: "id" must be an integer'],
      [[{ kind: "add", id: 1, amount: "1", done: true }], 'Record 0: "amount" must be a number'],
      [[{ kind: "add", id: 1, amount: true, done: true }], 'Record 0: "amount" must be a number'],
      [[{ kind: "add", id: 1, amount: 1, done: 1 }], 'Record 0: "done" must be a boolean'],
      [[{ kind: "add", id: 1, amount: 1, done: "true" }], 'Record 0: "done" must be a boolean'],
      [[{ kind: "add", id: 1, amount: 1 }], 'Record 0: "done" must be a boolean'],
      [
        [
          { kind: "add", id: 1, amount: 1, done: true },
          { kind: "add", id: 2, amount: 2, done: false },
          { kind: "add", id: 3, amount: 3, done: true },
          { kind: "add", id: "four", amount: 4, done: false },
        ],
        'Record 3: "id" must be an integer',
      ],
    ]);

    expect(failures).toStrictEqual([]);
  });

  it("round-trips a thousand random records of random schemas", () => {
    const { failures, total } = randomRoundTrip();

    expect(total).toBe(1000);
    expect(failures).toStrictEqual([]);
  });

  it("rejects another schema with the same hashes header", () => {
    expect(alternateSchemaFailures()).toStrictEqual([]);
  });

  it("checks the buffer, header, count, and every cell", () => {
    expect(bufferFailures()).toStrictEqual([]);
  });

  it("packs a snapshot of the rows when getters shrink or grow the list for every column", () => {
    const fieldNames = ["kind", "id", "amount", "done"] as const;

    const mutations: readonly (readonly [string, (rows: Row[]) => void])[] = [
      [
        "shrink",
        (rows) => {
          rows.pop();
        },
      ],
      [
        "grow-front",
        (rows) => {
          rows.unshift({ kind: "remove", id: 99, amount: 9.5, done: true });
        },
      ],
      [
        "grow-back",
        (rows) => {
          rows.push({ kind: "remove", id: 99, amount: 9.5, done: true });
        },
      ],
    ];

    const expected = [
      { kind: "add", id: 1, amount: 1.5, done: false },
      { kind: "remove", id: 2, amount: 2.5, done: true },
    ];

    for (const field of fieldNames) {
      for (const [mode, mutate] of mutations) {
        const first: Row = { kind: "add", id: 1, amount: 1.5, done: false };
        const second: Row = { kind: "remove", id: 2, amount: 2.5, done: true };
        const rows: Row[] = [first, second];

        const fieldReads = installChangingGetter(first, field, () => {
          mutate(rows);
        });

        const decoded = codec.unpack(codec.pack(rows));

        expect({ decoded, reads: fieldReads() }, `${field} ${mode}`).toStrictEqual({
          decoded: expected,
          reads: 1,
        });
      }
    }

    const sparse: Row[] = [];
    sparse.length = 2;
    sparse[0] = { kind: "add", id: 1, amount: 1.5, done: false };

    expect(messageOf(() => loose(codec).pack(sparse))).toBe("Record 1 must be an object");
  });

  it("rejects a minus-zero count even when the payload is empty and keeps positive zero", () => {
    const empty = codec.pack([]);
    const negativeZero = new Float64Array(empty);
    negativeZero[1] = -0;

    expect(Object.is(negativeZero[1], -0)).toBe(true);
    expect(messageOf(() => codec.unpack(negativeZero))).toBe("Invalid record count");

    const positiveZero = new Float64Array(empty);
    positiveZero[1] = 0;

    expect(codec.unpack(positiveZero)).toStrictEqual([]);
  });
});

describe("record codec enum kind spellings", () => {
  it("keeps enum kinds exact and refuses plain spellings", () => {
    const enumSchema = { kind: [EnumCodecKind.Admin, EnumCodecKind.User] } as const;
    const enumCodec = recordCodec(enumSchema);
    const packed = enumCodec.pack([{ kind: EnumCodecKind.Admin }, { kind: EnumCodecKind.User }]);
    const unpacked = enumCodec.unpack(packed);

    expectTypeOf(enumCodec.pack([{ kind: EnumCodecKind.Admin }])).toEqualTypeOf<
      Float64Array<ArrayBuffer>
    >();

    expect([...unpacked]).toStrictEqual([{ kind: "admin" }, { kind: "user" }]);

    const rejected = (): void => {
      // @ts-expect-error -- a plain literal is not an enum kind
      enumCodec.pack([{ kind: "admin" }]);
    };

    expect(rejected).toBeTypeOf("function");
  });
});
