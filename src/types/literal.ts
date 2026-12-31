declare const rejected: unique symbol;

/** A compile-time rejection carrying a readable explanation. */
export interface Rejected<Message extends string> {
  readonly [rejected]: Message;
}

interface WriteEvidence<in out T> {
  readonly "~writes"?: (item: T) => T;
}

/**
 * The receiver of a method that stores T. Comparing receivers is invariant, so a wider view such as
 * Pick or Readonly is rejected; method parameters alone are compared loosely.
 */
export type Writes<T> = object & WriteEvidence<T>;

/** A finite string key requires a property. A string index or template pattern can be empty. */
export type IsOpenKey<K extends string> = K extends string
  ? // oxlint-disable-next-line typescript/no-generated-empty-object-type -- The empty record checks whether K requires an own property.
    Record<never, never> extends Record<K, 1>
    ? true
    : false
  : never;

/** A set of stored names is open as soon as one of them is a pattern. */
export type IsOpenKeySet<Keys extends string> = true extends IsOpenKey<Keys> ? true : false;

/**
 * A guard narrows a name only when every alternative is dynamic. A literal may be missing from the
 * collection, and a failed check would then rule it out.
 */
export type IsDynamicName<Name extends string> = false extends IsOpenKey<Name> ? false : true;

/**
 * Whether a type is any or unknown. The usual `0 extends 1 & Value` test fails on a constrained
 * parameter, because the compiler reduces `1 & string` to never before it sees the argument.
 */
export type IsUntyped<Value> = unknown extends Value ? true : false;

/** Replace any or unknown with the widest honest type, so it can never select a literal answer. */
export type Settle<Value, Wide> = IsUntyped<Value> extends true ? Wide : Value;

/** Reject a receiver view that lost the collection's phantom evidence. */
export type ViewEvidence<S> = false extends (
  S extends unknown ? ("~evidence" extends keyof S ? true : false) : never
)
  ? "This view lost the type of the collection. Use the collection itself."
  : never;

/** The value itself, or the message that explains why it is refused. */
export type Checked<Problem, Value> = [Problem] extends [never] ? Value : Problem;

/** Flatten an intersection so that hovers and errors show plain fields. */
export type Simplify<Fields> = { [Key in keyof Fields]: Fields[Key] };

/** Whether a type can stand for more than one value. The types any and unknown always can. */
export type IsUnion<Value, All = Value> = Value extends unknown
  ? [All] extends [Value]
    ? IsUntyped<Value>
    : true
  : never;

export type Primitive = bigint | boolean | number | string | symbol | null | undefined;

/** The ordinary type of a literal. Collections accept it on writes while reads stay exact. */
export type Widen<Value> = Value extends string
  ? string
  : Value extends number
    ? number
    : Value extends boolean
      ? boolean
      : Value extends bigint
        ? bigint
        : Value;

/**
 * What a union of one-item tuples has in common: `[A] | [B]` gives `A & B`. An argument for one of
 * several collections must fit all of them.
 */
export type Meet<Boxes> = (
  Boxes extends readonly [infer Item] ? (item: Item) => void : never
) extends (item: infer Shared) => void
  ? Shared
  : never;

/** Only a required tuple slot holding a single concrete literal proves membership. */
type CertainWord<W extends string> =
  true extends IsUnion<W> ? never : IsOpenKey<W> extends true ? never : W;

/** A mutable array or tuple can change length after its type was written. */
export type IsMutableInput<Items extends readonly unknown[]> = Items extends unknown[]
  ? true
  : false;

export type Guaranteed<Input extends readonly string[]> =
  IsUntyped<Input> extends true
    ? never
    : true extends IsMutableInput<Input>
      ? never
      : true extends IsUnion<Input>
        ? never
        : { [I in keyof Input]: CertainWord<Input[I]> }[Exclude<
            keyof Input,
            keyof (readonly string[])
          > &
            `${number}`];
