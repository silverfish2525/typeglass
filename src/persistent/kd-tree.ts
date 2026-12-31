import { isArray, read, toItems } from "../internal/array";
import { MutableHeap } from "../mutable/heap";
import type { Checked, IsMutableInput, IsUnion, IsUntyped, Widen } from "../types/literal";

type Entry = readonly [readonly number[], unknown];

type PointLength<Point> =
  IsUntyped<Point> extends true
    ? number
    : Point extends readonly number[]
      ? true extends IsMutableInput<Point>
        ? number
        : number extends Point["length"]
          ? number
          : Point["length"]
      : never;

type LengthsOf<Entries extends readonly Entry[]> =
  IsUntyped<Entries> extends true ? number : PointLength<Entries[number][0]>;

type ValidLengths<Entries extends readonly Entry[]> =
  IsUntyped<Entries> extends true
    ? never
    : Entries extends readonly []
      ? never
      : number extends LengthsOf<Entries>
        ? never
        : true extends IsUnion<LengthsOf<Entries>>
          ? "All points must have the same number of coordinates."
          : never;

type PlainPoint<Point extends readonly number[]> =
  IsUntyped<Point> extends true
    ? readonly number[]
    : true extends IsMutableInput<Point>
      ? readonly number[]
      : number extends Point["length"]
        ? readonly number[]
        : { readonly [Index in keyof Point]: number };

type PointOf<Entries extends readonly Entry[]> =
  IsUntyped<Entries> extends true
    ? readonly number[]
    : Entries extends readonly []
      ? readonly number[]
      : number extends LengthsOf<Entries>
        ? readonly number[]
        : PlainPoint<Entries[number][0]>;

type WidenValue<Value> = IsUntyped<Value> extends true ? unknown : Widen<Value>;

type ValueOf<Entries extends readonly Entry[]> =
  IsUntyped<Entries> extends true
    ? unknown
    : Entries extends readonly []
      ? unknown
      : WidenValue<Entries[number][1]>;

type HasEntries<Entries extends readonly Entry[]> =
  IsUntyped<Entries> extends true
    ? boolean
    : true extends IsMutableInput<Entries>
      ? boolean
      : number extends Entries["length"]
        ? boolean
        : true extends IsUnion<Entries>
          ? boolean
          : Entries extends readonly []
            ? false
            : true;

interface Hit {
  readonly index: number;
  readonly distance: number;
  /** The distance times SHRINK when it is too large for a number, otherwise 0. */
  readonly shrunk: number;
}

const treeToken: unique symbol = Symbol("KdTree");

/** @internal */
export interface KdTreeData {
  readonly points: readonly (readonly number[])[];
  readonly values: readonly unknown[];
  readonly coords: readonly (readonly number[])[];
  readonly width: number;
}

/** @internal */
// oxlint-disable-next-line import/no-mutable-exports, init-declarations -- Filled by the class static block.
export let readKdTree: (tree: KdTree<readonly number[], unknown>) => KdTreeData;

/** Two infinite distances subtract to NaN, which passes the decision on like an exact tie. */
const compareHits = (left: Hit, right: Hit): number =>
  left.distance - right.distance || left.shrunk - right.shrunk || left.index - right.index;

const LOWER_DISTANCE = 1e-150;
const UPPER_DISTANCE = 1e154;

/** A power of two keeps large coordinates exact, and the longest distance fits after shrinking. */
const SHRINK = 2 ** -32;

const swap = (items: number[], left: number, right: number): void => {
  const value = read(items, left);
  items[left] = read(items, right);
  items[right] = value;
};

const nthElement = (
  order: number[],
  start: number,
  end: number,
  target: number,
  coords: readonly (readonly number[])[],
  axis: number
): void => {
  let low = start;
  let high = end;

  while (low < high) {
    const first = read(order, low);
    const last = read(order, high - 1);
    const middle = read(order, Math.floor((low + high) / 2));
    const firstValue = read(read(coords, first), axis);
    const middleValue = read(read(coords, middle), axis);
    const lastValue = read(read(coords, last), axis);
    let pivot = middle;

    if (firstValue <= middleValue) {
      if (middleValue <= lastValue) {
        pivot = middle;
      } else if (firstValue <= lastValue) {
        pivot = last;
      } else {
        pivot = first;
      }
    } else if (firstValue <= lastValue) {
      pivot = first;
    } else if (middleValue <= lastValue) {
      pivot = last;
    }

    const pivotValue = read(read(coords, pivot), axis);
    let less = low;
    let index = low;
    let greater = high - 1;

    while (index <= greater) {
      const value = read(read(coords, read(order, index)), axis);

      if (value < pivotValue) {
        swap(order, less, index);
        less += 1;
        index += 1;
      } else if (value > pivotValue) {
        swap(order, index, greater);
        greater -= 1;
      } else {
        index += 1;
      }
    }

    if (target < less) {
      high = less;
    } else if (target > greater) {
      low = greater + 1;
    } else {
      return;
    }
  }
};

const checkPoint = (point: readonly number[], width: number): void => {
  if (point.length === 0 || (width > 0 && point.length !== width)) {
    throw new RangeError("Invalid point coordinates");
  }

  for (let axis = 0; axis < point.length; axis += 1) {
    if (!Number.isFinite(read(point, axis))) {
      throw new RangeError("Coordinates must be finite numbers");
    }
  }
};

/** Immutable k-d tree over fixed points; queries reuse arrays without nodes. */
export class KdTree<
  Point extends readonly number[],
  Value,
  NonEmpty extends boolean = boolean,
> implements Iterable<readonly [Point, Value]> {
  /** Phantom evidence, never set at runtime. Without it, TypeScript accepts a stronger claim. */
  declare readonly "~evidence"?: NonEmpty;
  readonly #points: readonly Point[];
  readonly #values: readonly Value[];
  readonly #coords: readonly (readonly number[])[];
  readonly #order: readonly number[];
  readonly #width: number;
  static {
    readKdTree = (tree: KdTree<readonly number[], unknown>): KdTreeData => ({
      points: tree.#points,
      values: tree.#values,
      coords: tree.#coords,
      width: tree.#width,
    });
  }
  constructor(key: typeof treeToken, points: readonly Point[], values: readonly Value[]) {
    if (key !== treeToken) {
      throw new TypeError("Use KdTree.from");
    }

    const size = points.length;
    const coords: number[][] = [];
    let width = 0;

    for (let index = 0; index < size; index += 1) {
      const point = read(points, index);
      checkPoint(point, width);
      width = point.length;
      coords.push(toItems(point));
    }

    const order = Array.from({ length: size }, (_value, index) => index);

    const build = (start: number, end: number, axis: number): void => {
      if (start >= end) {
        return;
      }

      const middle = Math.floor((start + end) / 2);
      nthElement(order, start, end, middle, coords, axis);
      const next = (axis + 1) % width;
      build(start, middle, next);
      build(middle + 1, end, next);
    };

    if (size > 0) {
      build(0, size, 0);
    }

    this.#points = points;
    this.#values = values;
    this.#coords = coords;
    this.#order = order;
    this.#width = width;
  }
  /**
   * Build a tree from point-value pairs. Searches use a copy of each point's coordinates, so later
   * changes to the input points do not affect them. A hit still returns your original point object
   * and value from `entries`.
   */
  static from<const Entries extends readonly Entry[]>(
    entries: Checked<ValidLengths<Entries>, Entries>
  ): KdTree<PointOf<Entries>, ValueOf<Entries>, HasEntries<Entries>>;
  static from<Point extends readonly number[], Value>(
    entries: Iterable<readonly [Point, Value]> & { readonly length?: never }
  ): KdTree<PlainPoint<Point>, WidenValue<Value>>;
  static from(
    entries: Iterable<readonly [readonly number[], unknown]>
  ): KdTree<readonly number[], unknown> {
    const points: (readonly number[])[] = [];
    const values: unknown[] = [];

    // A generator may reuse its pair, so each pair is read before the next step.
    for (const entry of isArray(entries) ? toItems(entries) : entries) {
      points.push(entry[0]);
      values.push(entry[1]);
    }

    return new KdTree<readonly number[], unknown>(treeToken, points, values);
  }
  get size(): number {
    return this.#points.length;
  }
  nearest(
    point: Point
  ): NonEmpty extends true
    ? readonly [Point, Value, number]
    : readonly [Point, Value, number] | undefined;
  nearest(point: Point): readonly [Point, Value, number] | undefined {
    const query = this.#checkQuery(point);

    if (this.#points.length === 0) {
      return undefined;
    }

    return this.#result(read(this.#collect(query, 1, Infinity), 0));
  }
  nearestMany(point: Point, count: number): readonly (readonly [Point, Value, number])[] {
    if (!Number.isInteger(count) || count < 0) {
      throw new RangeError("Count must be a nonnegative integer");
    }

    const query = this.#checkQuery(point);

    if (count === 0 || this.#points.length === 0) {
      return Object.freeze([]);
    }

    return Object.freeze(this.#collect(query, count, Infinity).map((hit) => this.#result(hit)));
  }
  within(point: Point, radius: number): readonly (readonly [Point, Value, number])[] {
    if (Number.isNaN(radius) || radius < 0) {
      throw new RangeError("Radius must be a nonnegative number");
    }

    const query = this.#checkQuery(point);

    if (this.#points.length === 0) {
      return Object.freeze([]);
    }

    return Object.freeze(this.#collect(query, Infinity, radius).map((hit) => this.#result(hit)));
  }
  inside(low: Point, high: Point): readonly (readonly [Point, Value])[] {
    const lower = this.#checkQuery(low);
    checkPoint(high, lower.length);

    for (let axis = 0; axis < lower.length; axis += 1) {
      if (read(lower, axis) > read(high, axis)) {
        throw new RangeError("Box lower bound must not exceed its upper bound");
      }
    }

    if (this.#points.length === 0) {
      return Object.freeze([]);
    }

    const indices: number[] = [];

    const visit = (start: number, end: number, axis: number): void => {
      if (start >= end) {
        return;
      }

      const middle = Math.floor((start + end) / 2);
      const index = read(this.#order, middle);
      const coordinates = read(this.#coords, index);
      const split = read(coordinates, axis);
      const next = (axis + 1) % this.#width;
      let contained = true;

      for (let dimension = 0; dimension < this.#width; dimension += 1) {
        const value = read(coordinates, dimension);

        if (value < read(lower, dimension) || value > read(high, dimension)) {
          contained = false;
        }
      }

      if (contained) {
        indices.push(index);
      }

      if (read(lower, axis) <= split) {
        visit(start, middle, next);
      }

      if (split <= read(high, axis)) {
        visit(middle + 1, end, next);
      }
    };

    visit(0, this.#points.length, 0);
    const ordered = indices.toSorted((left, right) => left - right);

    return Object.freeze(
      ordered.map((index) => {
        const pair: readonly [Point, Value] = [
          read(this.#points, index),
          read(this.#values, index),
        ];

        return Object.freeze(pair);
      })
    );
  }
  *[Symbol.iterator](): IterableIterator<readonly [Point, Value], undefined, unknown> {
    for (let index = 0; index < this.#points.length; index += 1) {
      yield [read(this.#points, index), read(this.#values, index)];
    }
  }
  #result(hit: Hit): readonly [Point, Value, number] {
    const result: readonly [Point, Value, number] = [
      read(this.#points, hit.index),
      read(this.#values, hit.index),
      hit.distance,
    ];

    return Object.freeze(result);
  }
  #checkQuery(point: readonly number[]): readonly number[] {
    checkPoint(point, this.#width);

    return point;
  }
  #distance(point: readonly number[], index: number): number {
    const coordinates = read(this.#coords, index);
    let total = 0;

    for (let axis = 0; axis < this.#width; axis += 1) {
      const difference = read(coordinates, axis) - read(point, axis);

      total += difference * difference;
    }

    return Math.sqrt(total);
  }
  #scaledDistance(point: readonly number[], coordinates: readonly number[], factor = 1): number {
    let scale = 0;

    for (let axis = 0; axis < this.#width; axis += 1) {
      const absolute = Math.abs(read(coordinates, axis) * factor - read(point, axis) * factor);

      if (absolute > scale) {
        scale = absolute;
      }
    }

    if (scale === 0) {
      return 0;
    }

    if (!Number.isFinite(scale)) {
      return Number.POSITIVE_INFINITY;
    }

    let total = 0;

    for (let axis = 0; axis < this.#width; axis += 1) {
      const scaled = (read(coordinates, axis) * factor - read(point, axis) * factor) / scale;

      total += scaled * scaled;
    }

    return scale * Math.sqrt(total);
  }
  /** The hits within the radius, nearest first. With more than `count`, the farthest ones go. */
  #collect(point: readonly number[], count: number, radius: number): readonly Hit[] {
    const farthest = new MutableHeap<Hit>((left, right) => compareHits(right, left));

    const visit = (start: number, end: number, axis: number): void => {
      if (start >= end) {
        return;
      }

      const middle = Math.floor((start + end) / 2);
      const index = read(this.#order, middle);
      let distance = this.#distance(point, index);
      let shrunk = 0;

      if (distance < LOWER_DISTANCE || distance > UPPER_DISTANCE) {
        const coordinates = read(this.#coords, index);
        distance = this.#scaledDistance(point, coordinates);

        if (distance === Infinity) {
          shrunk = this.#scaledDistance(point, coordinates, SHRINK);
        }
      }

      if (distance <= radius) {
        farthest.push({ distance, shrunk, index });

        if (farthest.size > count) {
          farthest.pop();
        }
      }

      const difference = read(point, axis) - read(read(this.#coords, index), axis);
      const next = (axis + 1) % this.#width;
      const isLower = difference < 0;

      if (isLower) {
        visit(start, middle, next);
      } else {
        visit(middle + 1, end, next);
      }

      const worst = farthest.size === count ? farthest.peek() : undefined;

      if (Math.abs(difference) > Math.min(radius, worst?.distance ?? Infinity)) {
        return;
      }

      if (isLower) {
        visit(middle + 1, end, next);
      } else {
        visit(start, middle, next);
      }
    };

    visit(0, this.#points.length, 0);

    return [...farthest].toSorted(compareHits);
  }
}
