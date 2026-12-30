/**
 * List the fields of a plain record. Reject inherited and hidden fields, because the type cannot
 * tell them apart from own fields.
 */
// oxlint-disable-next-line anti-slop/no-object-parameters -- This function is the validation, so it must accept any object.
export const plainKeys = (source: object, name: string): readonly string[] => {
  const prototype: object | null = Reflect.getPrototypeOf(source);

  if (prototype !== null && prototype !== Object.prototype) {
    throw new TypeError(`${name} requires a plain record`);
  }

  const keys = Object.keys(source);

  if (keys.length !== Object.getOwnPropertyNames(source).length) {
    throw new TypeError(`${name} requires enumerable string fields`);
  }

  return keys;
};
