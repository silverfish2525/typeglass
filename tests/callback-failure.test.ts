import { describe, expect, it } from "vite-plus/test";

import { compareNumbers, compareStrings } from "../src/comparator";
import type { Comparator } from "../src/comparator";
import { MutableHeap } from "../src/mutable/heap";
import { IndexedHeap } from "../src/mutable/indexed-heap";
import { MutableIntervalMap } from "../src/mutable/interval-map";
import { MutableMultiMap } from "../src/mutable/multi-map";
import { MutableMultiSet } from "../src/mutable/multi-set";
import { MutableOrderedMap } from "../src/mutable/ordered-map";
import { MutableOrderedSet } from "../src/mutable/ordered-set";
import { SegmentTree } from "../src/mutable/segment-tree";

const failure = new Error("user function failed");

interface Fault {
  readonly call: <Value>(operation: () => Value) => Value;
  readonly reset: (limit: number) => void;
  readonly disarm: () => void;
}

const createFault = (): Fault => {
  let limit = Number.POSITIVE_INFINITY;
  let calls = 0;

  return {
    call: <Value>(operation: () => Value): Value => {
      calls += 1;

      if (calls === limit) {
        throw failure;
      }

      return operation();
    },
    reset: (nextLimit: number): void => {
      calls = 0;
      limit = nextLimit;
    },
    disarm: (): void => {
      limit = Number.POSITIVE_INFINITY;
    },
  };
};

const trapComparator =
  (fault: Fault): Comparator<number> =>
  (left, right) =>
    fault.call(() => compareNumbers(left, right));

interface UnchangedCase<Target> {
  readonly build: (fault: Fault) => Target;
  readonly operate: (target: Target) => void;
  readonly snapshot: (target: Target) => string;
}

const expectUnchanged = <Target>({ build, operate, snapshot }: UnchangedCase<Target>): number => {
  const expected = snapshot(build(createFault()));
  let limit = 1;

  for (;;) {
    const fault = createFault();
    const target = build(fault);

    fault.reset(limit);

    let threw = false;

    try {
      operate(target);
    } catch (error) {
      if (error !== failure) {
        throw error;
      }

      threw = true;
    }

    if (!threw) {
      break;
    }

    fault.disarm();

    expect(snapshot(target)).toBe(expected);

    limit += 1;
  }

  expect(limit).toBeGreaterThan(1);

  return limit - 1;
};

const heap = (fault: Fault): MutableHeap<number> => {
  const result = new MutableHeap<number>(trapComparator(fault));

  for (const value of [5, 2, 8, 1, 9, 3, 7]) {
    result.push(value);
  }

  return result;
};

const heapSnapshot = (target: MutableHeap<number>): string => {
  const content = [...target].join(",");

  target.push(4);

  const drained: number[] = [];
  let item = target.pop();

  while (item !== undefined) {
    drained.push(item);
    item = target.pop();
  }

  return `${content}|${drained.join(",")}`;
};

const indexedHeap = (fault: Fault): IndexedHeap<string, number> => {
  const result = new IndexedHeap<string, number>(trapComparator(fault));

  for (const [key, priority] of [
    ["a", 5],
    ["b", 1],
    ["c", 3],
    ["d", 4],
    ["e", 2],
    ["f", 6],
    ["g", 7],
  ] as const) {
    result.set(key, priority);
  }

  return result;
};

const indexedHeapSnapshot = (target: IndexedHeap<string, number>): string => {
  const content = [...target]
    .map(([key, priority]) => `${key}:${priority}`)
    .toSorted(compareStrings)
    .join(",");

  target.set("y", 3);
  target.delete("c");
  const popped = target.pop();

  return `${content}|${String(popped?.[0])}:${String(popped?.[1])}`;
};

const orderedMap = (fault: Fault): MutableOrderedMap<number, string> => {
  const result = new MutableOrderedMap<number, string>(trapComparator(fault));

  for (const [key, value] of [
    [10, "a"],
    [20, "b"],
    [30, "c"],
    [40, "d"],
    [50, "e"],
    [60, "f"],
    [70, "g"],
  ] as const) {
    result.set(key, value);
  }

  return result;
};

const orderedMapSnapshot = (target: MutableOrderedMap<number, string>): string => {
  const content = [...target].map(([key, value]) => `${key}:${value}`).join(",");

  target.set(25, "y");
  target.delete(40);

  return `${content}|${target.size}|${String(target.first()?.[0])}|${target.rank(35)}`;
};

const orderedSet = (fault: Fault): MutableOrderedSet<number> => {
  const result = new MutableOrderedSet<number>(trapComparator(fault));

  for (const value of [10, 20, 30, 40, 50, 60, 70]) {
    result.add(value);
  }

  return result;
};

const orderedSetSnapshot = (target: MutableOrderedSet<number>): string => {
  const content = [...target].join(",");

  target.add(25);
  target.delete(40);

  return `${content}|${target.size}|${[...target.range(15, 55)].join(",")}`;
};

const segmentTree = (fault: Fault): SegmentTree<number> =>
  SegmentTree.from([1, 2, 3, 4, 5], (left, right) => fault.call(() => left + right), 0);

const segmentTreeSnapshot = (target: SegmentTree<number>): string => {
  const content = [...target].join(",");
  const all = target.query();
  const middle = target.query(1, 4);

  target.set(0, 7);

  return `${content}|${all}|${middle}|${target.query()}`;
};

const intervalMap = (fault: Fault): MutableIntervalMap<number, string> => {
  const result = new MutableIntervalMap<number, string>(trapComparator(fault));

  result.set(0, 10, "a");
  result.set(20, 30, "b");
  result.set(40, 50, "c");
  result.set(60, 70, "d");

  return result;
};

const multiMap = (fault: Fault): MutableMultiMap<number, string> => {
  const result = new MutableMultiMap<number, string>(trapComparator(fault));

  result.add(1, "a");
  result.add(1, "b");
  result.add(2, "c");
  result.add(3, "d");

  return result;
};

const multiSet = (fault: Fault): MutableMultiSet<number> => {
  const result = new MutableMultiSet<number>(trapComparator(fault));

  result.add(1);
  result.add(1);
  result.add(2);
  result.add(3);

  return result;
};

interface ValidCase<Target> {
  readonly build: (fault: Fault) => Target;
  readonly operate: (target: Target) => void;
  readonly check: (target: Target) => string;
}

const expectValidAfterThrows = <Target>({ build, operate, check }: ValidCase<Target>): number => {
  let limit = 1;

  for (;;) {
    const fault = createFault();
    const target = build(fault);

    fault.reset(limit);

    let threw = false;

    try {
      operate(target);
    } catch (error) {
      if (error !== failure) {
        throw error;
      }

      threw = true;
    }

    if (!threw) {
      break;
    }

    fault.disarm();

    expect(check(target)).toBe("");

    limit += 1;
  }

  expect(limit).toBeGreaterThan(1);

  return limit - 1;
};

const checkIntervalMap = (
  target: MutableIntervalMap<number, string>,
  allowed: readonly string[]
): string => {
  const entries = [...target];

  if (target.size !== entries.length) {
    return "size does not match entry count";
  }

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];

    if (entry === undefined) {
      return "missing entry";
    }

    const [start, end, value] = entry;

    if (compareNumbers(start, end) >= 0 || !allowed.includes(value)) {
      return "invalid range or value";
    }

    if (index > 0) {
      const previous = entries[index - 1];

      if (previous === undefined || compareNumbers(previous[0], start) >= 0) {
        return "ranges not sorted";
      }

      if (compareNumbers(previous[1], start) > 0) {
        return "ranges overlap";
      }

      if (compareNumbers(previous[1], start) === 0 && Object.is(previous[2], value)) {
        return "touching equal ranges were not joined";
      }
    }
  }

  target.set(100, 110, "z");

  return target.entryAt(105)?.[2] === "z" ? "" : "map is unusable after failure";
};

const checkMultiMap = (
  target: MutableMultiMap<number, string>,
  allowed: readonly (readonly [number, string])[]
): string => {
  const entries = [...target];
  const keys = [1, 2, 3, 0];

  if (target.size !== entries.length) {
    return "size does not match entry count";
  }

  const seen = new Set<string>();

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];

    if (entry === undefined) {
      return "missing entry";
    }

    const [key, value] = entry;
    const label = `${key}:${value}`;

    if (seen.has(label) || !allowed.some(([k, v]) => k === key && v === value)) {
      return "duplicated or invented entry";
    }

    seen.add(label);

    if (index > 0) {
      const previous = entries[index - 1];

      if (previous === undefined || compareNumbers(previous[0], key) > 0) {
        return "entries not sorted by key";
      }
    }
  }

  for (const key of keys) {
    const expected: string[] = [];

    for (const [entryKey, value] of entries) {
      if (entryKey === key) {
        expected.push(value);
      }
    }

    const actual = target.getAll(key);

    if (target.count(key) !== expected.length || actual.join(",") !== expected.join(",")) {
      return "key counts disagree with entries";
    }
  }

  target.add(9, "q");

  return target.first(9) === "q" ? "" : "multimap is unusable after failure";
};

const checkMultiSet = (target: MutableMultiSet<number>, allowed: readonly number[]): string => {
  const values = [...target];

  if (target.size !== values.length) {
    return "size does not match value count";
  }

  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];

    if (value === undefined || !allowed.includes(value)) {
      return "invented value";
    }

    if (index > 0) {
      const previous = values[index - 1];

      if (previous === undefined || compareNumbers(previous, value) > 0) {
        return "values not sorted";
      }
    }
  }

  for (const value of allowed) {
    const count = values.filter((item) => item === value).length;

    if (target.count(value) !== count) {
      return "counts disagree with values";
    }
  }

  target.add(9);

  return target.count(9) === 1 ? "" : "multiset is unusable after failure";
};

const originalMapEntries: readonly (readonly [number, string])[] = [
  [1, "a"],
  [1, "b"],
  [2, "c"],
  [3, "d"],
];

const originalSetValues: readonly number[] = [1, 1, 2, 3];

describe("callback failure safety", () => {
  it("keeps promises of unchanged structures when user functions throw", () => {
    let checked = 0;

    checked += expectUnchanged<MutableHeap<number>>({
      build: heap,
      operate: (target) => target.push(0),
      snapshot: heapSnapshot,
    });
    checked += expectUnchanged<MutableHeap<number>>({
      build: heap,
      operate: (target) => {
        target.pop();
      },
      snapshot: heapSnapshot,
    });
    checked += expectUnchanged<IndexedHeap<string, number>>({
      build: indexedHeap,
      operate: (target) => {
        target.set("z", 0);
      },
      snapshot: indexedHeapSnapshot,
    });
    checked += expectUnchanged<IndexedHeap<string, number>>({
      build: indexedHeap,
      operate: (target) => {
        target.set("g", 0);
      },
      snapshot: indexedHeapSnapshot,
    });
    checked += expectUnchanged<IndexedHeap<string, number>>({
      build: indexedHeap,
      operate: (target) => {
        target.set("a", 100);
      },
      snapshot: indexedHeapSnapshot,
    });
    checked += expectUnchanged<IndexedHeap<string, number>>({
      build: indexedHeap,
      operate: (target) => {
        target.improve("z", 0);
      },
      snapshot: indexedHeapSnapshot,
    });
    checked += expectUnchanged<IndexedHeap<string, number>>({
      build: indexedHeap,
      operate: (target) => {
        target.delete("d");
      },
      snapshot: indexedHeapSnapshot,
    });
    checked += expectUnchanged<IndexedHeap<string, number>>({
      build: indexedHeap,
      operate: (target) => {
        target.pop();
      },
      snapshot: indexedHeapSnapshot,
    });
    checked += expectUnchanged<MutableOrderedMap<number, string>>({
      build: orderedMap,
      operate: (target) => {
        target.set(35, "x");
      },
      snapshot: orderedMapSnapshot,
    });
    checked += expectUnchanged<MutableOrderedMap<number, string>>({
      build: orderedMap,
      operate: (target) => {
        target.set(40, "x");
      },
      snapshot: orderedMapSnapshot,
    });
    checked += expectUnchanged<MutableOrderedMap<number, string>>({
      build: orderedMap,
      operate: (target) => {
        target.delete(30);
      },
      snapshot: orderedMapSnapshot,
    });
    checked += expectUnchanged<MutableOrderedSet<number>>({
      build: orderedSet,
      operate: (target) => {
        target.add(35);
      },
      snapshot: orderedSetSnapshot,
    });
    checked += expectUnchanged<MutableOrderedSet<number>>({
      build: orderedSet,
      operate: (target) => {
        target.delete(30);
      },
      snapshot: orderedSetSnapshot,
    });
    checked += expectUnchanged<SegmentTree<number>>({
      build: segmentTree,
      operate: (target) => {
        target.set(2, 10);
      },
      snapshot: segmentTreeSnapshot,
    });
    checked += expectUnchanged<SegmentTree<number>>({
      build: segmentTree,
      operate: (target) => {
        target.query(1, 4);
      },
      snapshot: segmentTreeSnapshot,
    });
    checked += expectUnchanged<SegmentTree<number>>({
      build: segmentTree,
      operate: (target) => {
        target.findEnd(0, (value) => value <= 6);
      },
      snapshot: segmentTreeSnapshot,
    });

    expect(checked).toBeGreaterThan(0);
  });

  it("keeps restored containers valid after a comparator throw", () => {
    let checked = 0;

    const intervalAllowed: readonly (readonly string[])[] = [
      ["a", "b", "c", "d", "x"],
      ["a", "b", "c", "d", "all"],
    ];

    for (const allowed of intervalAllowed) {
      for (const operate of [
        (target: MutableIntervalMap<number, string>) => {
          target.set(5, 25, "x");
        },
        (target: MutableIntervalMap<number, string>) => {
          target.set(0, 75, "all");
        },
        (target: MutableIntervalMap<number, string>) => {
          target.delete(5, 25);
        },
      ]) {
        checked += expectValidAfterThrows<MutableIntervalMap<number, string>>({
          build: intervalMap,
          operate,
          check: (target) => checkIntervalMap(target, allowed),
        });
      }
    }

    const mapAllowed: readonly (readonly (readonly [number, string])[])[] = [
      [...originalMapEntries, [1, "e"]],
      [...originalMapEntries, [0, "z"]],
    ];

    for (const allowed of mapAllowed) {
      for (const operate of [
        (target: MutableMultiMap<number, string>) => {
          target.add(1, "e");
        },
        (target: MutableMultiMap<number, string>) => {
          target.add(0, "z");
        },
        (target: MutableMultiMap<number, string>) => {
          target.delete(1, "a");
        },
        (target: MutableMultiMap<number, string>) => {
          target.deleteAll(1);
        },
      ]) {
        checked += expectValidAfterThrows<MutableMultiMap<number, string>>({
          build: multiMap,
          operate,
          check: (target) => checkMultiMap(target, allowed),
        });
      }
    }

    const setAllowed: readonly (readonly number[])[] = [
      [...originalSetValues, 1],
      [...originalSetValues, 0],
    ];

    for (const allowed of setAllowed) {
      for (const operate of [
        (target: MutableMultiSet<number>) => {
          target.add(1);
        },
        (target: MutableMultiSet<number>) => {
          target.add(0);
        },
        (target: MutableMultiSet<number>) => {
          target.delete(1);
        },
        (target: MutableMultiSet<number>) => {
          target.deleteAll(1);
        },
      ]) {
        checked += expectValidAfterThrows<MutableMultiSet<number>>({
          build: multiSet,
          operate,
          check: (target) => checkMultiSet(target, allowed),
        });
      }
    }

    expect(checked).toBeGreaterThan(0);
  });
});
