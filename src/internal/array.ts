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
