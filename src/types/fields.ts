import type { IsOpenKey, IsUntyped } from "./literal";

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

/** Normalize only when a numeric or `__proto__` key needs it, keeping other field types untouched. */
export type SourceFields<Fields> =
  HasProtoKey<Fields> extends true
    ? Omit<NormalizedFields<Fields>, "__proto__"> & {
        [
          Key in Extract<keyof NormalizedFields<Fields>, "__proto__">
        ]?: NormalizedFields<Fields>[Key];
      }
    : HasNumericKey<Fields> extends true
      ? NormalizedFields<Fields>
      : Fields;

/** Finite closed keys stay literal; an open string index or a mutable field opens the set. */
export type FieldKeys<Fields extends object> =
  HasOpenStringKey<Fields> extends true
    ? PropertyKey
    : AllReadonlyFields<Fields> extends true
      ? keyof Fields
      : PropertyKey;

/** Whether a key list proves all keys are known. */
export type IsClosedKeys<Keys extends PropertyKey> = [Keys] extends [never]
  ? true
  : [Keys] extends [string]
    ? true extends IsOpenKey<Keys>
      ? false
      : true
    : false;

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
      : [Name] extends [Extract<keyof Fields, string>]
        ? Exact
        : never;

/** Whether a name is one of Fields' literal keys, or a non-literal string on an open key set. */
export type AcceptsName<Fields extends object, Keys extends PropertyKey, Name extends string> =
  true extends IsOpenKey<Name>
    ? IsClosedKeys<Keys> extends true
      ? false
      : true
    : [Name] extends [keyof Fields]
      ? true
      : IsUntyped<Name> extends true
        ? true
        : false;
