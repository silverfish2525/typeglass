import { compareNumbers } from "../comparator";
import { read } from "../internal/array";
import { IndexedHeap } from "../mutable/indexed-heap";
import type { IsUntyped, Widen } from "../types/literal";

type SearchState<State> = IsUntyped<State> extends true ? unknown : Widen<State>;

interface FindPathOptions<State> {
  readonly isGoal: (state: NoInfer<State>) => boolean;
  readonly neighbors: (state: NoInfer<State>) => Iterable<readonly [NoInfer<State>, number]>;
  readonly estimate?: (state: NoInfer<State>) => number;
  readonly key?: (state: NoInfer<State>) => PropertyKey | object;
  readonly limit?: number;
}

interface StateRecord<State> {
  readonly state: State;
}

interface KeyRecord<Key> {
  readonly key: Key;
}

/**
 * Shortest path (A*) in a graph described only by functions, so the graph may be infinite.
 *
 * An optional `estimate` must be admissible: it must never exceed the real remaining cost to a
 * goal, or the returned path may not be shortest. Negative or NaN estimates and visited edge costs
 * throw `RangeError`.
 */
export function findPath<State>(
  options: FindPathOptions<SearchState<State>> & { readonly start: State }
): { path: readonly [SearchState<State>, ...SearchState<State>[]]; cost: number } | undefined;
export function findPath<State>(
  options: FindPathOptions<SearchState<State>> & { readonly start: SearchState<State> }
): { path: readonly [SearchState<State>, ...SearchState<State>[]]; cost: number } | undefined {
  type StateValue = SearchState<State>;

  type Key = StateValue | PropertyKey | object;

  const pathOf = (values: StateValue[]): readonly [StateValue, ...StateValue[]] => {
    const tuple: readonly [StateValue, ...StateValue[]] = [read(values, 0), ...values.slice(1)];

    return Object.freeze(tuple);
  };

  const { start } = options;

  if (options.isGoal(start)) {
    return { path: pathOf([start]), cost: 0 };
  }

  const keyOf = (state: StateValue): Key =>
    options.key === undefined ? state : options.key(state);

  const heuristic = (state: StateValue): number => {
    if (options.estimate === undefined) {
      return 0;
    }

    const value = options.estimate(state);

    if (!(value >= 0)) {
      throw new RangeError("Estimate must be a non-negative number");
    }

    return value;
  };

  const states = new Map<Key, StateRecord<StateValue>>();
  const distances = new Map<Key, number>();
  const parents = new Map<Key, KeyRecord<Key>>();
  const heap = new IndexedHeap<Key, number>(compareNumbers);
  const startKey = keyOf(start);
  const limit = options.limit ?? Infinity;

  states.set(startKey, { state: start });
  distances.set(startKey, 0);
  heap.set(startKey, heuristic(start));
  let expanded = 0;

  while (heap.size > 0) {
    const entry = heap.pop();

    if (entry === undefined) {
      break;
    }

    const [key] = entry;
    const record = states.get(key);

    if (record === undefined) {
      throw new RangeError("Missing search state");
    }

    const current = record.state;

    if (options.isGoal(current)) {
      const reversed: StateValue[] = [];
      let cursor: Key = key;

      for (;;) {
        const currentRecord = states.get(cursor);

        if (currentRecord === undefined) {
          throw new RangeError("Missing path state");
        }

        reversed.push(currentRecord.state);
        const parent = parents.get(cursor);

        if (parent === undefined) {
          break;
        }

        cursor = parent.key;
      }

      const cost = distances.get(key);

      if (cost === undefined) {
        throw new RangeError("Missing path cost");
      }

      return { path: pathOf(reversed.toReversed()), cost };
    }

    if (expanded >= limit) {
      return undefined;
    }

    expanded += 1;
    const currentDistance = distances.get(key);

    if (currentDistance === undefined) {
      throw new RangeError("Missing state distance");
    }

    for (const edge of options.neighbors(current)) {
      // oxlint-disable-next-line eslint/prefer-destructuring -- Reading positions must not run an edge's iterator.
      const next = edge[0];
      // oxlint-disable-next-line eslint/prefer-destructuring -- Reading positions must not run an edge's iterator.
      const cost = edge[1];

      if (!(cost >= 0)) {
        throw new RangeError("Edge cost must be a non-negative number");
      }

      const total = currentDistance + cost;
      const nextKey = keyOf(next);
      const known = distances.get(nextKey);

      if (total === Infinity || (known !== undefined && total >= known)) {
        continue;
      }

      states.set(nextKey, { state: next });
      distances.set(nextKey, total);
      parents.set(nextKey, { key });
      heap.set(nextKey, total + heuristic(next));
    }
  }

  return undefined;
}
