/** Read an occupied position of a private dense array, including stored undefined. */
export function read<T>(items: readonly T[], index: number): T;
export function read<T>(items: readonly T[], index: number): T | undefined {
  const item = items[index];

  // Only undefined is ambiguous, so occupied slots skip the property lookup.
  if (item === undefined && !Object.hasOwn(items, index)) {
    throw new RangeError("Missing array element");
  }

  return item;
}

/** Array.isArray alone would lose the item type. */
export const isArray = <T>(items: Iterable<T>): items is readonly T[] => Array.isArray(items);

/**
 * Copy the items of an iterable. An array type promises one item for every position, but a hole or
 * an iterator of its own can break that. So an array is copied by position without calling its
 * slice, iterator, or species, and a position that is not an own property throws.
 */
export const toItems = <T>(items: Iterable<T>): T[] => {
  if (!isArray(items)) {
    return [...items];
  }

  const { length } = items;
  const values: T[] = [];
  const ordinary = Object.getPrototypeOf(items) === Array.prototype;

  values.length = length;

  for (let index = 0; index < length; index += 1) {
    // Only undefined can be read through Array.prototype, so other ordinary positions skip the own check.
    if (!ordinary && !Object.hasOwn(items, index)) {
      throw new RangeError("Missing array element");
    }

    values[index] = read(items, index);
  }

  return values;
};

/** Outside of `at`, so that engines still inline the read itself. */
export const missingTypedValue = (): never => {
  throw new RangeError("Missing typed array element");
};

/** Read a validated position of a typed array. */
export const at = (view: Float64Array | Int32Array | Uint8Array, index: number): number =>
  view[index] ?? missingTypedValue();
