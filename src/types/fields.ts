import type { IsOpenKey, IsUnion, IsUntyped } from "./literal";

/** Fields with their current modifiers; comparing these detects readonly, which assignability ignores. */
// oxlint-disable-next-line typescript/consistent-indexed-object-style -- The mapped type preserves property modifiers.
type MutableFields<Fields> = { [Property in keyof Fields]: Fields[Property] };

// oxlint-disable-next-line typescript/consistent-indexed-object-style -- The mapped type preserves property modifiers.
type ReadonlyFields<Fields> = { readonly [Property in keyof Fields]: Fields[Property] };

/** The usual equal-type test, which notices readonly modifiers. */
type SameType<Left, Right> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- The equal-type test needs a deferred conditional parameter.
  (<T>() => T extends Left ? 1 : 2) extends <T>() => T extends Right ? 1 : 2 ? true : false;

/** Whether every property of a type is readonly, as const inference and `as const` produce. */
type AllReadonlyFields<Fields> = SameType<MutableFields<Fields>, ReadonlyFields<Fields>>;

type HasOpenStringKey<Fields> =
  true extends IsOpenKey<Extract<keyof Fields, string>> ? true : false;

type HasProtoKey<Fields> =
  HasOpenStringKey<Fields> extends true ? false : "__proto__" extends keyof Fields ? true : false;

/** Numeric property names become their string spelling; readonly and optional stay. */
type NormalizedFields<Fields> = {
  [Key in keyof Fields as Key extends number ? `${Key}` : Key]: Fields[Key];
};

type HasNumericKey<Fields> = [Extract<keyof Fields, number>] extends [never] ? false : true;

type NormalizedSourceFields<Fields> =
  HasProtoKey<Fields> extends true
    ? Omit<NormalizedFields<Fields>, "__proto__"> & {
        [
          Key in Extract<keyof NormalizedFields<Fields>, "__proto__">
        ]?: NormalizedFields<Fields>[Key];
      }
    : HasNumericKey<Fields> extends true
      ? NormalizedFields<Fields>
      : Fields;

type PrototypeMembers = typeof Object.prototype;

/**
 * An empty object satisfies `{ toString(): string }` through its prototype, yet has no such own
 * field. A field that the prototype could supply is therefore optional.
 */
type InheritedKeys<Fields> = Extract<keyof Fields, keyof PrototypeMembers> & string;

type CompatibleInheritedKey<Fields, Key extends keyof Fields> = Key extends keyof PrototypeMembers
  ? [PrototypeMembers[Key]] extends [Fields[Key]]
    ? true
    : false
  : false;

type OptionalInheritedKeys<Fields> = [InheritedKeys<Fields>] extends [never]
  ? never
  : {
      [Key in InheritedKeys<Fields>]: CompatibleInheritedKey<Fields, Key> extends true
        ? Key
        : never;
    }[InheritedKeys<Fields>];

type RelaxInheritedFields<Fields> = [OptionalInheritedKeys<Fields>] extends [never]
  ? Fields
  : {
      [Key in keyof Fields as Key extends OptionalInheritedKeys<Fields> ? never : Key]: Fields[Key];
    } & {
      [
        Key in keyof Fields as Key extends OptionalInheritedKeys<Fields> ? Key : never
      ]?: Fields[Key];
    };

type SourceFieldsOne<Fields> = RelaxInheritedFields<NormalizedSourceFields<Fields>>;

/** Normalize each shape when a numeric or `__proto__` key needs it, keeping other field types untouched. */
export type SourceFields<Fields> = Fields extends unknown ? SourceFieldsOne<Fields> : never;

type IsCanonicalNumericName<Name extends string> =
  Name extends `${infer NumberValue extends number}`
    ? `${NumberValue}` extends Name
      ? true
      : false
    : false;

type HasCanonicalNumericKey<Fields> = true extends {
  [Key in Extract<keyof Fields, string>]: IsCanonicalNumericName<Key>;
}[Extract<keyof Fields, string>]
  ? true
  : false;

type NumericIndexValue<Fields> = Fields extends Record<number, infer Value> ? Value : never;

/**
 * A numeric enum object exposes string reverse lookups through a number index that `keyof` hides.
 * Infer that index value while the shape has no numeric key of its own. A shape without such an
 * index infers `unknown` or `never` here, and a plain object with canonical numeric keys is not an
 * enum shape.
 */
type HasHiddenNumericIndex<Fields> =
  HasNumericKey<Fields> extends true
    ? false
    : HasCanonicalNumericKey<Fields> extends true
      ? false
      : [NumericIndexValue<Fields>] extends [never]
        ? false
        : unknown extends NumericIndexValue<Fields>
          ? false
          : true;

type HasKnownFields<Fields> = [Extract<keyof Fields, string | number>] extends [never]
  ? false
  : HasHiddenNumericIndex<Fields> extends true
    ? false
    : true;

type FieldKeysOne<Fields extends object> =
  HasOpenStringKey<Fields> extends true
    ? PropertyKey
    : HasKnownFields<Fields> extends false
      ? PropertyKey
      : AllReadonlyFields<Fields> extends true
        ? keyof Fields
        : PropertyKey;

/**
 * Finite closed keys stay literal; an open string index or a mutable field opens the set. A union of
 * shapes gives the keys of every alternative, and one open alternative opens them all.
 */
export type FieldKeys<Fields extends object> = Fields extends unknown
  ? FieldKeysOne<Fields>
  : never;

/** Whether a key list proves all keys are known. */
export type IsClosedKeys<Keys extends PropertyKey> = [Keys] extends [never]
  ? true
  : [Keys] extends [string]
    ? true extends IsOpenKey<Keys>
      ? false
      : true
    : false;

/**
 * The literal names a lookup accepts. One name must be in every alternative of Fields, so a typo or
 * a name that may be missing is refused. A union, as a guard produces, may span the alternatives of
 * a closed key set.
 */
type KnownNames<Fields extends object, Keys extends PropertyKey, Name extends string> = [
  IsUnion<Name>,
  IsClosedKeys<Keys>,
] extends [true, true]
  ? Extract<Keys, string>
  : Extract<keyof Fields, string>;

/**
 * Known literal names keep Exact. A string that is not one literal gets Wide on an open key set;
 * unknown literals are never accepted.
 */
export type NameLookup<
  Fields extends object,
  Keys extends PropertyKey,
  Name extends string,
  Exact,
  Wide,
> =
  IsUntyped<Name> extends true
    ? IsClosedKeys<Keys> extends true
      ? Exact
      : Wide
    : true extends IsOpenKey<Name>
      ? IsClosedKeys<Keys> extends true
        ? never
        : Wide
      : [Name] extends [KnownNames<Fields, Keys, Name>]
        ? Exact
        : never;

/** Whether a name is one of Fields' literal keys, or a non-literal string on an open key set. */
export type AcceptsName<Fields extends object, Keys extends PropertyKey, Name extends string> =
  true extends IsOpenKey<Name>
    ? IsClosedKeys<Keys> extends true
      ? false
      : true
    : [Name] extends [KnownNames<Fields, Keys, Name>]
      ? true
      : IsUntyped<Name>;
