/** A total order. A negative result puts left first, zero denotes equality. */
export type Comparator<T> = (left: T, right: T) => number;

export type Direction = "ascending" | "descending";

export type Opposite<D extends Direction> = D extends "ascending" ? "descending" : "ascending";

const direction: unique symbol = Symbol("direction");

const registered = /* @__PURE__ */ new WeakSet<object>();

/**
 * A comparator that records which built-in order it follows. The record exists at runtime, and only
 * this module can create it, so a collection can trust it to compute an order in the type system.
 */
export interface NaturalComparator<T, out D extends Direction = Direction> {
  (left: T, right: T): number;
  readonly [direction]: D;
}

const natural = <T, D extends Direction>(
  compare: Comparator<T>,
  order: D
): NaturalComparator<T, D> => {
  const tagged = Object.freeze(Object.assign(compare, { [direction]: order }));

  registered.add(tagged);

  return tagged;
};

/**
 * Check a comparator once when a container is created. A copied direction mark claims an order the
 * function does not have, so it is refused; returns whether the comparator is a built-in order.
 * @internal
 */
export const requireRealOrder = <T>(compare: Comparator<T>): compare is NaturalComparator<T> => {
  if (!Object.hasOwn(compare, direction)) {
    return false;
  }

  if (!registered.has(compare)) {
    throw new TypeError(
      "Copied built-in comparator cannot be used; pass the original comparator or a reverseOrder result"
    );
  }

  return true;
};

/** Ascending numerical order with NaN last. Signed zeros compare equal. */
export const compareNumbers: NaturalComparator<number, "ascending"> = /* @__PURE__ */ natural(
  (left: number, right: number) => {
    if (left === right) {
      return 0;
    }

    if (Number.isNaN(left)) {
      return Number.isNaN(right) ? 0 : 1;
    }

    return left < right || Number.isNaN(right) ? -1 : 1;
  },
  "ascending"
);

/** Ascending bigint order. Signed zero equals zero. */
export const compareBigInts: NaturalComparator<bigint, "ascending"> = /* @__PURE__ */ natural(
  (left: bigint, right: bigint) => {
    if (left === right) {
      return 0;
    }

    return left < right ? -1 : 1;
  },
  "ascending"
);

/** Ascending UTF-16 code unit order, independent of locale. */
export const compareStrings: NaturalComparator<string, "ascending"> = /* @__PURE__ */ natural(
  (left: string, right: string) => {
    if (left === right) {
      return 0;
    }

    return left < right ? -1 : 1;
  },
  "ascending"
);

/**
 * Reverse the ordering without changing which elements compare equal. Reversing a built-in order
 * keeps the direction in the type.
 */
export function reverseOrder<T, D extends Direction>(
  compare: NaturalComparator<T, D>
): NaturalComparator<T, Opposite<D>>;
export function reverseOrder<T>(compare: Comparator<T>): Comparator<T>;
export function reverseOrder<T>(compare: Comparator<T>): Comparator<T> {
  const reversed: Comparator<T> = (left, right) => compare(right, left);

  if (requireRealOrder(compare)) {
    return natural(reversed, compare[direction] === "ascending" ? "descending" : "ascending");
  }

  return reversed;
}

/** Two reversals of one built-in order are separate functions that agree on every pair. */
export const isSameOrder = <T>(left: Comparator<T>, right: Comparator<T>): boolean => {
  const same = left === right;
  const leftNatural = requireRealOrder(left);
  const rightNatural = requireRealOrder(right);

  if (leftNatural && rightNatural) {
    return same || left[direction] === right[direction];
  }

  return same;
};
