import { read as readAt } from "../internal/array";
import { plainKeys } from "../internal/record";
import type { Checked, IsUntyped, Rejected } from "../types/literal";

type KindValue<Kind> =
  IsUntyped<Kind> extends true
    ? number | boolean | string
    : [Kind] extends ["number" | "integer"]
      ? number
      : [Kind] extends ["boolean"]
        ? boolean
        : Kind extends readonly string[]
          ? Kind[number]
          : number | boolean | string;

/** The record type described by a schema. */
export type RecordOf<Schema> =
  IsUntyped<Schema> extends true
    ? Readonly<Record<string, number | boolean | string>>
    : Schema extends object
      ? { readonly [Key in keyof Schema]: KindValue<Schema[Key]> }
      : Readonly<Record<string, number | boolean | string>>;

type KindItemProblem<
  List extends readonly string[],
  Seen extends string = never,
  Count extends readonly unknown[] = [],
> = Count["length"] extends 256
  ? never
  : List extends readonly [infer Head extends string, ...infer Rest extends readonly string[]]
    ? Head extends Seen
      ? Rejected<"A field kind list repeats a string">
      : KindItemProblem<Rest, Seen | Head, readonly [...Count, unknown]>
    : never;

type ValidKindList<List> = List extends readonly []
  ? Rejected<"A field kind list must not be empty">
  : List extends readonly string[]
    ? KindItemProblem<List>
    : Rejected<"A field kind list must contain strings">;

type SchemaConst = Rejected<"Declare the schema with `as const`, or write it in the call">;

type HasProblem<Problem> = [Problem] extends [never] ? false : true;

type BadKind<Kind> = string extends Kind
  ? "const"
  : Kind extends "number" | "integer" | "boolean"
    ? false
    : Kind extends readonly unknown[]
      ? HasProblem<ValidKindList<Kind>> extends true
        ? true
        : string extends Kind[number]
          ? number extends Kind["length"]
            ? Kind extends unknown[]
              ? "const"
              : false
            : "const"
          : false
      : true;

type ValidKind<Kind> =
  IsUntyped<Kind> extends true
    ? never
    : true extends BadKind<Kind>
      ? Rejected<"Unknown field kind">
      : "const" extends BadKind<Kind>
        ? SchemaConst
        : never;

type ValidSchema<Schema> =
  IsUntyped<Schema> extends true
    ? never
    : Schema extends readonly unknown[]
      ? Rejected<"Schema must be a plain object">
      : Schema extends object
        ? keyof Schema extends never
          ? Rejected<"Schema must have at least one field">
          : {
              readonly [Key in keyof Schema]: Key extends "__proto__"
                ? Rejected<"The field name __proto__ is not allowed">
                : Key extends symbol
                  ? Rejected<"Symbol field names are not allowed">
                  : ValidKind<Schema[Key]>;
            }[keyof Schema]
        : Rejected<"Schema must be a plain object">;

type DynamicRecord = Record<string, number | boolean | string>;

type FieldWriter = (
  records: readonly DynamicRecord[],
  field: Field,
  data: Float64Array,
  offset: number,
  stride: number
) => void;

type FieldReader = (
  data: Float64Array,
  output: DynamicRecord[],
  field: Field,
  offset: number,
  stride: number
) => void;

interface Field {
  readonly name: string;
  readonly type: string;
  readonly expected: string;
  readonly values: readonly string[];
  readonly positions: ReadonlyMap<string, number>;
  readonly write: FieldWriter;
  readonly read: FieldReader;
}

export interface RecordCodec<Record> {
  readonly pack: (records: readonly Record[]) => Float64Array<ArrayBuffer>;
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- unpack validates data from another thread.
  readonly unpack: (data: unknown) => Record[];
}

const HEADER = 4;
const MAGIC = 1_413_956_401;

const fail = (record: number, field: string, expected: string): TypeError =>
  new TypeError(`Record ${record}: "${field}" must be ${expected}`);

const expectedFor = (kind: string): string => {
  if (kind === "number") {
    return "a number";
  }

  if (kind === "integer") {
    return "an integer";
  }

  return "a boolean";
};

const hash = (text: string, seed: number, prime: number): number => {
  let result = seed;

  for (const character of text) {
    result = (result * prime + (character.codePointAt(0) ?? 0)) % 4_294_967_296;
  }

  return result;
};

/**
 * Refuse inherited fields. A plain record can only have own fields, so one look at its prototype
 * replaces a check of every field, unless a schema field is also a name on `Object.prototype`.
 */
const checkRecordFields = (
  records: readonly DynamicRecord[],
  fields: readonly Field[],
  sharesPrototypeName: boolean
): void => {
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];

    if (!record || typeof record !== "object") {
      throw new TypeError(`Record ${index} must be an object`);
    }

    const prototype: unknown = Object.getPrototypeOf(record);

    if (!sharesPrototypeName && (prototype === null || prototype === Object.prototype)) {
      continue;
    }

    for (const field of fields) {
      if (!Object.hasOwn(record, field.name)) {
        throw fail(index, field.name, field.expected);
      }
    }
  }
};

const writeNumber: FieldWriter = (records, { name, expected }, data, offset, stride) => {
  for (let cell = offset, index = 0; index < records.length; cell += stride, index += 1) {
    const value = readAt(records, index)[name];

    if (typeof value !== "number") {
      throw fail(index, name, expected);
    }

    data[cell] = value;
  }
};

const writeInteger: FieldWriter = (records, { name, expected }, data, offset, stride) => {
  for (let cell = offset, index = 0; index < records.length; cell += stride, index += 1) {
    const value = readAt(records, index)[name];

    if (typeof value !== "number" || !Number.isSafeInteger(value)) {
      throw fail(index, name, expected);
    }

    data[cell] = value;
  }
};

const writeBoolean: FieldWriter = (records, { name, expected }, data, offset, stride) => {
  for (let cell = offset, index = 0; index < records.length; cell += stride, index += 1) {
    const value = readAt(records, index)[name];

    if (typeof value !== "boolean") {
      throw fail(index, name, expected);
    }

    data[cell] = value ? 1 : 0;
  }
};

const writeList: FieldWriter = (records, { name, expected, positions }, data, offset, stride) => {
  for (let cell = offset, index = 0; index < records.length; cell += stride, index += 1) {
    const value = readAt(records, index)[name];
    const position = typeof value === "string" ? positions.get(value) : undefined;

    if (position === undefined) {
      throw fail(index, name, expected);
    }

    data[cell] = position;
  }
};

const readNumber: FieldReader = (data, output, { name }, offset, stride) => {
  for (let cell = offset, index = 0; index < output.length; cell += stride, index += 1) {
    readAt(output, index)[name] = Number(data[cell]);
  }
};

const readInteger: FieldReader = (data, output, { name }, offset, stride) => {
  for (let cell = offset, index = 0; index < output.length; cell += stride, index += 1) {
    const value = Number(data[cell]);

    if (!Number.isSafeInteger(value)) {
      throw fail(index, name, "an integer");
    }

    readAt(output, index)[name] = value;
  }
};

const readBoolean: FieldReader = (data, output, { name }, offset, stride) => {
  for (let cell = offset, index = 0; index < output.length; cell += stride, index += 1) {
    const value = Number(data[cell]);

    if (value !== 0 && value !== 1) {
      throw fail(index, name, "a boolean");
    }

    readAt(output, index)[name] = value === 1;
  }
};

const readList: FieldReader = (data, output, { name, values }, offset, stride) => {
  for (let cell = offset, index = 0; index < output.length; cell += stride, index += 1) {
    const value = Number(data[cell]);
    const text = values[value];

    if (text === undefined) {
      throw fail(index, name, "a listed string");
    }

    readAt(output, index)[name] = text;
  }
};

const isFloat64Array = (value: unknown): value is Float64Array =>
  ArrayBuffer.isView(value) && Object.prototype.toString.call(value) === "[object Float64Array]";

const isList = (value: unknown): value is readonly unknown[] => Array.isArray(value);

/** Build a codec that packs records into one `Float64Array` and unpacks them again. */
export function recordCodec<const Schema extends object>(
  schema: Checked<ValidSchema<Schema>, Schema>
): RecordCodec<RecordOf<Schema>>;
// oxlint-disable-next-line anti-slop/no-object-parameters -- The implementation validates the schema at runtime.
export function recordCodec(schema: object): RecordCodec<DynamicRecord> {
  const names = plainKeys(schema, "recordCodec");

  if (Object.getOwnPropertySymbols(schema).length > 0) {
    throw new TypeError("Symbol field names are not allowed");
  }

  if (names.length === 0) {
    throw new TypeError("Schema must have at least one field");
  }

  const entries: readonly (readonly [string, unknown])[] = Object.entries(schema);

  if (entries.length !== names.length || entries.some(([name], index) => name !== names[index])) {
    throw new TypeError("recordCodec requires enumerable string fields");
  }

  const fields: Field[] = [];

  for (const [name, kind] of entries) {
    if (name === "__proto__") {
      throw new TypeError("The field name __proto__ is not allowed");
    }

    if (kind === "number" || kind === "integer" || kind === "boolean") {
      let write: FieldWriter = writeNumber;
      let read: FieldReader = readNumber;

      if (kind === "integer") {
        write = writeInteger;
        read = readInteger;
      } else if (kind === "boolean") {
        write = writeBoolean;
        read = readBoolean;
      }

      fields.push({
        name,
        type: kind,
        expected: expectedFor(kind),
        values: [],
        positions: new Map(),
        write,
        read,
      });
    } else if (isList(kind) && kind.length > 0) {
      const positions = new Map<string, number>();

      for (const item of kind) {
        if (typeof item !== "string") {
          throw new TypeError(`Kind list for "${name}" needs strings`);
        }

        if (positions.has(item)) {
          throw new TypeError(`Kind list for "${name}" repeats a string`);
        }

        positions.set(item, positions.size);
      }

      const values = [...positions.keys()];

      fields.push({
        name,
        type: "list",
        expected: "a listed string",
        values,
        positions,
        write: writeList,
        read: readList,
      });
    } else {
      throw new TypeError(`Unknown kind for "${name}"`);
    }
  }

  const canonical = JSON.stringify(fields.map((field) => [field.name, field.type, field.values]));
  const firstHash = hash(canonical, 2_166_136_261, 1_000_003);
  const secondHash = hash(canonical, 2_538_058_380, 1_000_033);
  const stride = fields.length;

  const sharesPrototypeName = fields.some((field) => field.name in Object.prototype);

  const pack = (records: readonly DynamicRecord[]): Float64Array<ArrayBuffer> => {
    const rows = [...records];

    checkRecordFields(rows, fields, sharesPrototypeName);

    const data = new Float64Array(HEADER + rows.length * stride);

    data.set([MAGIC, rows.length, firstHash, secondHash]);

    let offset = HEADER;

    for (const field of fields) {
      field.write(rows, field, data, offset, stride);
      offset += 1;
    }

    return data;
  };

  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- unpack validates data from another thread.
  const unpack = (data: unknown): DynamicRecord[] => {
    if (!isFloat64Array(data)) {
      throw new TypeError("Not a Float64Array");
    }

    if (data.length < HEADER || data[0] !== MAGIC) {
      throw new TypeError("Not a record buffer");
    }

    if (data[2] !== firstHash || data[3] !== secondHash) {
      throw new TypeError("Packed with a different schema");
    }

    const count = Number(data[1]);

    if (
      !Number.isSafeInteger(count) ||
      count < 0 ||
      Object.is(count, -0) ||
      count * stride + HEADER !== data.length
    ) {
      throw new TypeError("Invalid record count");
    }

    const output: DynamicRecord[] = [];

    for (let index = 0; index < count; index += 1) {
      output.push({});
    }

    let offset = HEADER;

    for (const field of fields) {
      field.read(data, output, field, offset, stride);
      offset += 1;
    }

    return output;
  };

  return Object.freeze({ pack, unpack });
}
