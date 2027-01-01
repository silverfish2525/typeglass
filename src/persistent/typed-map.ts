import { FieldTable } from "../internal/field-table";
import { plainKeys } from "../internal/record";
import type {
  AcceptsName,
  FieldKeys,
  IsClosedKeys,
  NameLookup,
  SourceFields,
} from "../types/fields";
import type {
  IsDynamicName,
  IsOpenKey,
  IsUnion,
  IsUntyped,
  Settle,
  Simplify,
} from "../types/literal";

type StringKeyOf<Fields> = Extract<keyof Fields, string>;

type HasStringIndex<Fields> = true extends IsOpenKey<StringKeyOf<Fields>> ? true : false;

/** An untyped key can name a field that does not exist. */
type IsPresent<Fields, Key extends StringKeyOf<Fields>> = true extends
  | IsUntyped<Key>
  | IsOpenKey<Key>
  ? boolean
  : Pick<Fields, Key> extends Required<Pick<Fields, Key>>
    ? [Fields] extends [Required<Pick<Fields, Key>>]
      ? true
      : boolean
    : boolean;

type LookupValue<Fields, Key extends StringKeyOf<Fields>> =
  IsPresent<Fields, Key> extends true
    ? Fields[Key]
    : Fields[Settle<Key, StringKeyOf<Fields>>] | undefined;

type WidenKeys<Fields, Keys extends PropertyKey, Value> = {
  [Property in keyof Fields]: Property extends Keys ? Fields[Property] | Value : Fields[Property];
};

type WidenStringKeys<Fields, Value> = {
  [Property in keyof Fields]: Property extends string ? Fields[Property] | Value : Fields[Property];
};

type ReplaceKey<Fields, Key extends PropertyKey, Value> = Simplify<
  Omit<Fields, Key> & Readonly<Record<Key, Value>>
>;

type UpdatedFields<Fields, Key extends StringKeyOf<Fields>, Value> =
  HasStringIndex<Fields> extends true
    ? true extends IsUnion<Key> | IsOpenKey<Key>
      ? WidenStringKeys<Fields, Value>
      : {
          [P in keyof Fields as P extends Key ? never : P]: Key extends P
            ? Fields[P] | Value
            : Fields[P];
        } & Readonly<Record<Key, Value>>
    : IsUnion<Key> extends true
      ? WidenKeys<Fields, Key, Value>
      : ReplaceKey<Fields, Key, Value>;

type Removed<Fields, Key extends StringKeyOf<Fields>> =
  HasStringIndex<Fields> extends true
    ? true extends IsUnion<Key> | IsOpenKey<Key>
      ? Partial<Fields>
      : { [P in keyof Fields as P extends Key ? never : P]: Fields[P] } & Readonly<
          Partial<Record<Key, never>>
        >
    : true extends IsUnion<Key>
      ? Simplify<Omit<Fields, Key> & Partial<Pick<Fields, Key>>>
      : Omit<Fields, Key>;

/** Read an own field only, so an inherited name such as "constructor" is absent. */
const readField = <Fields extends object, Key extends keyof Fields>(
  entries: Fields,
  key: Key
): Fields[Key] | undefined => (Object.hasOwn(entries, key) ? entries[key] : undefined);

/** The keys that any possible map has. */
type AnyMapKey<S> =
  S extends TypedMap<infer _F, infer MapKeys>
    ? IsClosedKeys<MapKeys> extends true
      ? Extract<MapKeys, string>
      : string
    : never;

type IsFullStringIndex<Fields extends object> = string extends StringKeyOf<Fields> ? true : false;

type HasNumericIndex<Fields extends object> =
  IsFullStringIndex<Fields> extends true
    ? false
    : `${number}` extends StringKeyOf<Fields>
      ? true
      : false;

/** A numeric-looking literal that is not its canonical number spelling. */
type IsBadNumberName<Name extends string> = Name extends `${infer NumberValue extends number}`
  ? `${NumberValue}` extends Name
    ? false
    : true
  : false;

type DynamicValueOne<Fields extends object, Key extends string> = [Key] extends [
  StringKeyOf<Fields>,
]
  ? HasNumericIndex<Fields> extends true
    ? true extends IsBadNumberName<Key>
      ? unknown
      : Fields[Key & keyof Fields] | undefined
    : Fields[Key & keyof Fields] | undefined
  : unknown;

type DynamicValue<Fields extends object, Key extends string> = Fields extends unknown
  ? DynamicValueOne<Fields, Key>
  : never;

type ExactMapValueOne<Fields extends object, Key extends string> =
  Key extends StringKeyOf<Fields>
    ? IsPresent<Fields, Key> extends true
      ? Fields[Key]
      : HasNumericIndex<Fields> extends true
        ? true extends IsBadNumberName<Key>
          ? unknown
          : LookupValue<Fields, Key>
        : LookupValue<Fields, Key>
    : undefined;

type ExactMapValue<Fields extends object, Key extends string> = Fields extends unknown
  ? ExactMapValueOne<Fields, Key>
  : never;

type ExactMapHasOne<Fields extends object, Key extends string> =
  Key extends StringKeyOf<Fields> ? IsPresent<Fields, Key> : false;

type ExactMapHas<Fields extends object, Key extends string> = Fields extends unknown
  ? ExactMapHasOne<Fields, Key>
  : never;

type MapFieldsOf<S> = S extends TypedMap<infer F, infer _Keys> ? F : never;

type AcceptsRead<S, Key extends string> =
  S extends TypedMap<infer F, infer MapKeys> ? AcceptsName<F, MapKeys, Key> : false;

type AcceptsWriteName<Fields extends object, MapKeys extends PropertyKey, Key extends string> =
  true extends IsOpenKey<Key>
    ? IsClosedKeys<MapKeys> extends true
      ? false
      : true
    : [Key] extends [keyof Fields]
      ? true
      : IsUntyped<Key> extends true
        ? true
        : false;

/** A dynamic name can only be written when an index signature gives it a value type. */
type AcceptsWrite<S, Key extends string> =
  S extends TypedMap<infer F, infer MapKeys>
    ? AcceptsWriteName<F, MapKeys, Key> extends true
      ? true extends IsOpenKey<Key>
        ? HasStringIndex<F>
        : true
      : false
    : false;

/**
 * A declared name, or another accepted name. The declared names of several possible maps are the
 * shared ones, and listing them first reports a typo against the real choices.
 */
type MapReadKey<S, Key extends string> =
  | StringKeyOf<MapFieldsOf<S>>
  | (false extends AcceptsRead<S, Key> ? never : Key);

type MapWriteKey<S, Key extends string> =
  | StringKeyOf<MapFieldsOf<S>>
  | (false extends AcceptsWrite<S, Key> ? never : Key);

type MapHas<S, Key extends string> =
  S extends TypedMap<infer F, infer MapKeys>
    ? IsClosedKeys<MapKeys> extends true
      ? ExactMapHas<F, Key>
      : NameLookup<F, MapKeys, Key, ExactMapHas<F, Key>, boolean>
    : never;

type MapGet<S, Key extends string> =
  S extends TypedMap<infer F, infer MapKeys>
    ? IsClosedKeys<MapKeys> extends true
      ? ExactMapValue<F, Key>
      : NameLookup<F, MapKeys, Key, ExactMapValue<F, Key>, DynamicValue<F, Key>>
    : never;

type MapSelected<S, Keys extends readonly string[]> =
  S extends TypedMap<infer _F, infer _Keys>
    ? { readonly [I in keyof Keys]: MapGet<S, Keys[I]> }
    : never;

type RemovedKeyList<MapKeys extends PropertyKey, Key extends PropertyKey> =
  IsClosedKeys<MapKeys> extends true
    ? true extends IsUnion<Key>
      ? MapKeys
      : Exclude<MapKeys, Key>
    : MapKeys;

type SettledKeyOne<Fields, Key extends string> = {
  [Field in StringKeyOf<Fields>]: [`${Field}`] extends [`${Key}`]
    ? [`${Key}`] extends [`${Field}`]
      ? Field
      : never
    : never;
}[StringKeyOf<Fields>];

type MapSettledKey<Fields, Key extends string> = [`${Key}`] extends [Key]
  ? Settle<Key & StringKeyOf<Fields>, StringKeyOf<Fields>>
  : Settle<
      ([SettledKeyOne<Fields, Key>] extends [never] ? Key : SettledKeyOne<Fields, Key>) &
        StringKeyOf<Fields>,
      StringKeyOf<Fields>
    >;

type PatternKey<Key> = Key extends string ? (IsOpenKey<Key> extends true ? Key : never) : never;

/** One tuple for each named field: its name, its type, and whether it may be missing. */
type FieldEntries<Fields> = {
  [Key in keyof Fields as Key extends PatternKey<Key> ? never : Key]-?: readonly [
    Key,
    Required<Fields>[Key],
    IsPresent<Fields, Key & StringKeyOf<Fields>>,
  ];
};

type EntryUnion<Entries> = Entries[keyof Entries];

type RequiredEntry = readonly [PropertyKey, unknown, true];

type FromEntries<Entry> = [Entry] extends [RequiredEntry]
  ? { readonly [Item in Entry as Item[0]]: Item[1] }
  : FromEntries<Extract<Entry, RequiredEntry>> & {
      readonly [Item in Exclude<Entry, RequiredEntry> & OptionalEntry as Item[0]]?: Item[1];
    };

type OptionalEntry = readonly [PropertyKey, unknown, boolean];

/**
 * Build the fields again from plain entries. Without this every update would wrap the type of the
 * one before, and a chain of about 30 updates would exceed the depth that TypeScript allows.
 */
type SettledFields<Fields> =
  HasStringIndex<Fields> extends true
    ? FromEntries<EntryUnion<FieldEntries<Fields>>> &
        Readonly<Record<PatternKey<keyof Fields>, Fields[PatternKey<keyof Fields> & keyof Fields]>>
    : FromEntries<EntryUnion<FieldEntries<Fields>>>;

type MapRemovedFields<F, Key extends string> = F extends unknown
  ? SettledFields<Removed<F, MapSettledKey<F, Key>>>
  : never;

type MapUpdatedFields<F, Key extends string, Value> = F extends unknown
  ? SettledFields<UpdatedFields<F, MapSettledKey<F, Key>, Value>>
  : never;

type MapDelete<S, Key extends string> =
  S extends TypedMap<infer F, infer MapKeys>
    ? TypedMap<MapRemovedFields<F, Key>, RemovedKeyList<MapKeys, Key>>
    : never;

type MapSet<S, Key extends string, Value> =
  S extends TypedMap<infer F, infer MapKeys>
    ? TypedMap<MapUpdatedFields<F, Key, Value>, MapKeys>
    : never;

type AllClosedMaps<S> =
  S extends TypedMap<object, infer MapKeys>
    ? IsClosedKeys<MapKeys> extends true
      ? true
      : false
    : false;

type MapGuard<S, Key extends string> =
  false extends AllClosedMaps<S> ? never : IsDynamicName<Key> extends true ? unknown : never;

/** A structural evidence shape for overload implementations. */
interface TypedMapEvidence {
  readonly "~evidence"?: readonly [object, PropertyKey];
}

// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- The implementation signature is the honest dynamic map type.
type DynamicFields = Readonly<Record<PropertyKey, unknown>>;

/**
 * Engines copy a small record in one step. V8 stops doing so just above this many fields, and
 * then a copy is about 15 times slower.
 */
const MAX_RECORD_FIELDS = 120;

const token: unique symbol = Symbol("TypedMap");

interface TypedMapData {
  readonly size: number;
  readonly entries: Iterable<readonly [string, unknown]>;
}

/** @internal */
// oxlint-disable-next-line import/no-mutable-exports -- Filled by the class static block.
export let readTypedMap: <Fields extends object, Keys extends PropertyKey>(
  map: TypedMap<Fields, Keys>
) => TypedMapData;

/** Reads fields from a large map. The key is generic per call, so the view stays covariant in Fields. */
interface FieldReader<out Fields extends object> {
  readonly get: <Key extends StringKeyOf<Fields>>(key: Key) => Fields[Key] | undefined;
  readonly has: (key: string) => boolean;
}

const tableFromRecord = <Fields extends object>(
  entries: Fields
): FieldTable<string, Fields[StringKeyOf<Fields>] | undefined> => {
  const pairs: (readonly [string, Fields[StringKeyOf<Fields>] | undefined])[] = [];

  for (const key in entries) {
    if (Object.hasOwn(entries, key)) {
      pairs.push([key, entries[key]]);
    }
  }

  return FieldTable.from<string, Fields[StringKeyOf<Fields>] | undefined>(pairs);
};

/**
 * An immutable, statically keyed map inferred from an object literal.
 *
 * `TypedMap.of({ name: "Alice", age: 21 })` preserves literal property types, so `get("name")`
 * returns `"Alice"`. Keys are restricted to the string keys of the inferred source, and `set`
 * returns a new map with the replaced key narrowed to the new value's literal type. The source
 * must be a plain record with enumerable own string fields; `of` throws `TypeError` otherwise.
 * Only own enumerable properties are copied, and all lookups check own properties so keys such as
 * `"__proto__"`, `"constructor"`, and `"toString"` never resolve through `Object.prototype`.
 *
 * Maps are shallowly immutable and share unchanged value references. Maps of up to 120 fields
 * copy their property table in O(n) time on `set` and `delete`. Larger maps convert lazily on
 * their first `set` or `delete` to a shared slot index and persistent 32-way value tree, so an
 * update copies O(1) small nodes and a read-only map never builds the table. A chain of large-map
 * updates is amortized O(1) expected time; an update that compacts takes O(n) time and space for
 * `n` live fields. `get` and `has` run in O(1) expected time, bounded by the radix depth.
 *
 * @typeParam Fields - Object whose string keys and value types define the map.
 */
export class TypedMap<Fields extends object, Keys extends PropertyKey = FieldKeys<Fields>> {
  declare readonly "~evidence"?: readonly [Fields, Keys];
  readonly #source: Fields | undefined;
  readonly #reader: FieldReader<Fields> | undefined;
  #table: FieldTable<string, unknown> | undefined;
  readonly #count: number;

  static {
    readTypedMap = <MapFields extends object, MapKeys extends PropertyKey>(
      map: TypedMap<MapFields, MapKeys>
    ): TypedMapData => ({
      size: map.#count,
      entries: {
        *[Symbol.iterator](): Generator<readonly [string, unknown], void, unknown> {
          const source = map.#source;

          if (source !== undefined) {
            for (const key in source) {
              if (Object.hasOwn(source, key)) {
                yield [key, source[key]];
              }
            }

            return;
          }

          const table = map.#table;

          if (table !== undefined) {
            yield* table.entries();
          }
        },
      },
    });
  }

  constructor(
    key: typeof token,
    source: Fields | undefined,
    count: number,
    table: (FieldTable<string, unknown> & FieldReader<Fields>) | undefined
  ) {
    if (key !== token) {
      throw new TypeError("TypedMap must be created with TypedMap.of");
    }

    this.#source = source;
    this.#count = count;
    this.#table = table;
    this.#reader = table;
  }

  /**
   * Create a map from a plain record's own enumerable properties.
   *
   * Const inference preserves property literal types. The input is copied so later mutation of
   * the source object does not affect the map. Throws `TypeError` when `source` is not a plain
   * record or has an own non-enumerable string field. Runs in O(n) time and O(n) space for `n`
   * properties, sharing value references with the source.
   *
   * @typeParam Fields - Inferred object type.
   * @param source - Source plain record with string keys.
   * @returns An immutable map over the copied own properties of `source`.
   */
  static of<const Fields extends object>(
    source: Fields
  ): TypedMap<SourceFields<Fields>, FieldKeys<SourceFields<Fields>>>;
  static of<Fields extends object>(source: Fields): TypedMap<object, PropertyKey> {
    const keys = plainKeys(source, "TypedMap");

    return new TypedMap<object, PropertyKey>(token, { ...source }, keys.length, undefined);
  }

  /**
   * Test whether an own property exists, including one whose stored value is `undefined`. Known
   * literal keys keep their answer; a non-literal string on an open map returns `boolean`.
   *
   * Runs in O(1) time.
   *
   * @typeParam Key - String key of the inferred source.
   * @param key - Property name to test.
   * @returns `true` when the map owns `key`.
   */
  has<S extends TypedMap<object, PropertyKey>, const Key extends string>(
    this: S,
    key: MapReadKey<S, Key>
  ): MapHas<S, Key>;
  has(key: StringKeyOf<Fields>): boolean {
    return this.#present(key);
  }

  /**
   * Test whether an own property exists and narrow a dynamic string key to the known fields.
   *
   * Returns a type predicate only for a dynamic key on a closed field set. An open dictionary or
   * a finite literal key returns plain `boolean`, because an optional field may be absent. Runs in
   * O(1) time.
   *
   * @typeParam Key - Property name to test.
   * @param key - Property name to test.
   * @returns `true` when the map owns `key`.
   */
  hasKey<S extends TypedMap<object, PropertyKey>, const Key extends string>(
    this: S,
    key: Key & MapGuard<S, Key>
  ): key is Key & AnyMapKey<S> & MapGuard<S, Key>;
  hasKey(key: string): boolean;
  hasKey(key: string): boolean {
    return this.#present(key);
  }

  /**
   * Look up an own property's value.
   *
   * Required literal keys return their exact inferred type. Optional keys include `undefined`.
   * Open dictionaries widen a non-literal key to `Value | undefined`; a finite open map returns
   * `unknown` because a hidden field can have any type. Unknown literal keys are rejected at
   * compile time, and closed maps also reject broad dynamic keys. Runs in O(1) expected time; use
   * {@link TypedMap.has} to distinguish a stored `undefined` from an absent optional key.
   *
   * @typeParam Key - String key of the inferred source.
   * @param key - Property name to read.
   * @returns The stored value, or `undefined` when an optional or dynamic key is absent.
   */
  get<S extends TypedMap<object, PropertyKey>, const Key extends string>(
    this: S,
    key: MapReadKey<S, Key>
  ): MapGet<S, Key>;
  get(key: StringKeyOf<Fields>): Fields[StringKeyOf<Fields>] | undefined {
    return this.#read(key);
  }

  /** Read a tuple of values in caller order, including repeated keys. O(k) time and space. */
  getMany<S extends TypedMap<object, PropertyKey>, const Keys extends readonly string[]>(
    this: S,
    ...keys: { readonly [I in keyof Keys]: MapReadKey<S, Keys[I]> }
  ): MapSelected<S, Keys>;
  getMany(...keys: StringKeyOf<Fields>[]): readonly (Fields[StringKeyOf<Fields>] | undefined)[] {
    return Object.freeze(keys.map((key) => this.#read(key)));
  }

  /**
   * Remove a field. Copies the property table in O(n) on small maps. On a large map a chain of
   * deletes is amortized O(1) expected time: it copies one radix path and marks the slot empty,
   * or compacts in O(n) time and space for `n` live fields when the slots exceed twice the live
   * entries plus 32. Deleting one literal key from a closed key list removes it from that list. A
   * dynamic key is accepted only when the record has a string index signature.
   */
  delete<S extends TypedMap<object, PropertyKey>, const Key extends string>(
    this: S,
    key: MapWriteKey<S, Key>
  ): MapDelete<S, Key>;
  delete(key: StringKeyOf<Fields>): TypedMap<DynamicFields> {
    const source = this.#source;

    if (source !== undefined && this.#count <= MAX_RECORD_FIELDS) {
      const existed = Object.hasOwn(source, key);
      const { [key]: _removed, ...rest } = source;
      const count = this.#count - (existed ? 1 : 0);

      return new TypedMap<DynamicFields>(token, rest satisfies DynamicFields, count, undefined);
    }

    const table = this.#large();
    const existed = table.has(key);
    const next = table.delete(key);
    const count = this.#count - (existed ? 1 : 0);

    return new TypedMap<DynamicFields>(token, undefined, count, next);
  }

  /**
   * Return a new map with one key set to a new value.
   *
   * For a single literal key the result narrows that key to the new value's const-inferred type.
   * A union of keys widens every affected key to its old type or the new value type, and a
   * literal key written into an open dictionary becomes required while the index signature
   * includes the new value type. Unknown keys are rejected at compile time; a dynamic key is
   * accepted only when the record has a string index signature. Small maps copy the
   * property table in O(n); large maps copy one radix path in O(1) time and copy the key index
   * only when adding a new key.
   *
   * @typeParam Key - String key of the inferred source.
   * @typeParam Value - New value, inferred with const semantics.
   * @param key - Property name to replace.
   * @param value - Replacement value.
   * @returns A new map with the updated fields.
   */
  set<S extends TypedMap<object, PropertyKey>, const Key extends string, const Value>(
    this: S,
    key: MapWriteKey<S, Key>,
    value: Value
  ): MapSet<S, Key, Value>;
  set<Value>(key: StringKeyOf<Fields>, value: Value): TypedMapEvidence | never {
    const source = this.#source;

    if (source !== undefined && this.#count <= MAX_RECORD_FIELDS) {
      const existed = Object.hasOwn(source, key);
      const count = this.#count + (existed ? 0 : 1);
      const entries = { ...source, [key]: value } satisfies DynamicFields;

      if (count <= MAX_RECORD_FIELDS) {
        return new TypedMap<DynamicFields>(token, entries, count, undefined);
      }

      return new TypedMap<DynamicFields>(token, undefined, count, tableFromRecord(entries));
    }

    const table = this.#large();
    const existed = table.has(key);
    const next = table.set(key, value);
    const count = this.#count + (existed ? 0 : 1);

    return new TypedMap<DynamicFields>(token, undefined, count, next);
  }

  #large(): FieldTable<string, unknown> {
    let table = this.#table;

    if (table !== undefined) {
      return table;
    }

    const source = this.#source;

    if (source === undefined) {
      throw new TypeError("TypedMap has no source record");
    }

    table = tableFromRecord(source);
    this.#table = table;

    return table;
  }

  #present(key: string): boolean {
    const reader = this.#reader;

    if (reader !== undefined) {
      return reader.has(key);
    }

    const source = this.#source;

    return source !== undefined && Object.hasOwn(source, key);
  }

  #read<Key extends StringKeyOf<Fields>>(key: Key): Fields[Key] | undefined {
    const reader = this.#reader;

    if (reader !== undefined) {
      return reader.get(key);
    }

    const source = this.#source;

    return source === undefined ? undefined : readField(source, key);
  }
}
