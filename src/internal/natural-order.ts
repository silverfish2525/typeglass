export const direction: unique symbol = Symbol("direction");

export type OrderDirection = "ascending" | "descending";

type Compare<T> = (left: T, right: T) => number;

type TaggedOrder<T, D extends OrderDirection = OrderDirection> = Compare<T> & {
  readonly [direction]: D;
};

const registered = /* @__PURE__ */ new WeakSet<object>();

export const natural = <T, D extends OrderDirection>(
  compare: Compare<T>,
  order: D
): TaggedOrder<T, D> => {
  const tagged = Object.freeze(Object.assign(compare, { [direction]: order }));

  registered.add(tagged);

  return tagged;
};

/**
 * Check a comparator once when a container is created. A copied direction mark claims an order the
 * function does not have, so it is refused; returns whether the comparator is a built-in order.
 * @internal
 */
export const requireRealOrder = <T>(compare: Compare<T>): compare is TaggedOrder<T> => {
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
