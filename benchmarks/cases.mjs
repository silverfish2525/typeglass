import { PriorityQueue } from "@datastructures-js/priority-queue";
import * as Dst from "data-structure-typed";
import Denque from "denque";
import { Heap as HeapJs } from "heap-js";
import Immutable from "immutable";
import * as Sdsl from "js-sdsl";
import { LRUCache } from "lru-cache";
import * as Mnemonist from "mnemonist";
import BTreeModule from "sorted-btree";

import { compareNumbers } from "../dist/comparator.js";
import { Dictionary } from "../dist/dictionary.js";
import { List } from "../dist/list.js";
import { LruCache } from "../dist/lru-cache.js";
import { MutableDeque } from "../dist/mutable-deque.js";
import { MutableHeap } from "../dist/mutable-heap.js";
import { MutableOrderedMap } from "../dist/mutable-ordered-map.js";
import { Queue } from "../dist/queue.js";
import { Stack } from "../dist/stack.js";
import { TypedMap } from "../dist/typed-map.js";

const BTree = BTreeModule.default ?? BTreeModule;

/**
 * js-sdsl counts positions in its sorted map only when asked. The others that have positions always
 * do, so it does here too.
 *
 * Each case gives one function for each library. A function returns a checksum, and all libraries
 * of a case must return the same one, so that none can win by doing less work.
 */
export const createCases = (count) => {
  let state = 1;

  const random = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;

    return state >>> 0;
  };

  const keys = Array.from({ length: count }, () => random() % (count * 4));
  const entries = keys.map((key) => [key, key]);
  const capacity = Math.max(1, count >> 2);
  const dictionarySize = Math.max(1, count >> 2);
  const dictionaryEntries = Array.from({ length: dictionarySize }, (_, index) => [index, index]);
  const fieldNames = Array.from({ length: 1000 }, (_, index) => `k${index}`);
  const record = Object.fromEntries(fieldNames.map((name, index) => [name, index]));

  const sum = (read) => {
    let total = 0;

    for (const key of keys) {
      total += read(key);
    }

    return total;
  };

  const ordered = keys.toSorted((left, right) => left - right);

  const sumInOrder = (read) => {
    let total = 0;

    for (const key of ordered) {
      total += read(key);
    }

    return total;
  };

  const drain = (add, take, size) => {
    let total = 0;

    for (const key of keys) {
      add(key);
    }

    while (size() > 0) {
      total += take();
    }

    return total;
  };

  const cache = (lru) => {
    let misses = 0;

    for (const key of keys) {
      if (lru.get(key) === undefined) {
        lru.set(key, key);
        misses += 1;
      }
    }

    return misses;
  };

  return {
    "Heap: add all, remove all": {
      typeglass: () => {
        const heap = new MutableHeap(compareNumbers);
        return drain(
          (key) => heap.push(key),
          () => heap.pop(),
          () => heap.size
        );
      },
      "data-structure-typed": () => {
        const heap = new Dst.MinHeap();
        return drain(
          (key) => heap.add(key),
          () => heap.poll(),
          () => heap.size
        );
      },
      "heap-js": () => {
        const heap = new HeapJs(compareNumbers);
        return drain(
          (key) => heap.push(key),
          () => heap.pop(),
          () => heap.length
        );
      },
      "@datastructures-js/priority-queue": () => {
        const heap = new PriorityQueue(compareNumbers);
        return drain(
          (key) => heap.enqueue(key),
          () => heap.dequeue(),
          () => heap.size()
        );
      },
      mnemonist: () => {
        const heap = new Mnemonist.Heap(compareNumbers);
        return drain(
          (key) => heap.push(key),
          () => heap.pop(),
          () => heap.size
        );
      },
      "js-sdsl": () => {
        const heap = new Sdsl.PriorityQueue([], (left, right) => left - right);
        return drain(
          (key) => heap.push(key),
          () => heap.pop(),
          () => heap.size()
        );
      },
    },
    "Deque: add at the back, remove at the front": {
      typeglass: () => {
        const deque = new MutableDeque();
        return drain(
          (key) => deque.pushBack(key),
          () => deque.popFront(),
          () => deque.size
        );
      },
      "data-structure-typed": () => {
        const deque = new Dst.Deque();
        return drain(
          (key) => deque.push(key),
          () => deque.shift(),
          () => deque.length
        );
      },
      denque: () => {
        const deque = new Denque();
        return drain(
          (key) => deque.push(key),
          () => deque.shift(),
          () => deque.length
        );
      },
    },
    "Sorted map: insert random keys": {
      typeglass: () => {
        const map = new MutableOrderedMap(compareNumbers);
        sum((key) => (map.set(key, key), 0));
        return map.size;
      },
      "data-structure-typed": () => {
        const map = new Dst.TreeMap();
        sum((key) => (map.set(key, key), 0));
        return map.size;
      },
      "sorted-btree": () => {
        const map = new BTree(undefined, compareNumbers);
        sum((key) => (map.set(key, key), 0));
        return map.size;
      },
      "js-sdsl": () => {
        const map = new Sdsl.OrderedMap([], (left, right) => left - right, true);
        sum((key) => (map.setElement(key, key), 0));
        return map.size();
      },
    },
    "Sorted map: insert keys in order": {
      typeglass: () => {
        const map = new MutableOrderedMap(compareNumbers);
        sumInOrder((key) => (map.set(key, key), 0));
        return map.size;
      },
      "data-structure-typed": () => {
        const map = new Dst.TreeMap();
        sumInOrder((key) => (map.set(key, key), 0));
        return map.size;
      },
      "sorted-btree": () => {
        const map = new BTree(undefined, compareNumbers);
        sumInOrder((key) => (map.set(key, key), 0));
        return map.size;
      },
      "js-sdsl": () => {
        const map = new Sdsl.OrderedMap([], (left, right) => left - right, true);
        sumInOrder((key) => (map.setElement(key, key), 0));
        return map.size();
      },
    },
    "Sorted map: look up": {
      typeglass: () => {
        const map = new MutableOrderedMap(compareNumbers, entries);
        return () => sum((key) => map.get(key));
      },
      "data-structure-typed": () => {
        const map = new Dst.TreeMap(entries);
        return () => sum((key) => map.get(key));
      },
      "sorted-btree": () => {
        const map = new BTree(entries, compareNumbers);
        return () => sum((key) => map.get(key));
      },
      "js-sdsl": () => {
        const map = new Sdsl.OrderedMap(entries, (left, right) => left - right, true);
        return () => sum((key) => map.getElementByKey(key));
      },
    },
    "Sorted map: nearest key": {
      typeglass: () => {
        const map = new MutableOrderedMap(compareNumbers, entries);
        return () => sum((key) => map.lowerBound(key - 1)[0]);
      },
      "data-structure-typed": () => {
        const map = new Dst.TreeMap(entries);
        return () => sum((key) => map.ceiling(key - 1)[0]);
      },
      "sorted-btree": () => {
        const map = new BTree(entries, compareNumbers);
        return () => sum((key) => map.nextHigherPair(key - 2)[0]);
      },
      "js-sdsl": () => {
        const map = new Sdsl.OrderedMap(entries, (left, right) => left - right, true);
        return () => sum((key) => map.lowerBound(key - 1).pointer[0]);
      },
    },
    "LRU cache: read, add when missing": {
      typeglass: () => cache(new LruCache(capacity)),
      "lru-cache": () => cache(new LRUCache({ max: capacity })),
      mnemonist: () => cache(new Mnemonist.LRUCache(capacity)),
    },
    "Immutable stack: add all, remove all": {
      typeglass: () => {
        let stack = Stack.empty();
        return drain(
          (key) => {
            stack = stack.push(key);
          },
          () => {
            const [value, rest] = stack.tryPop();
            stack = rest;
            return value;
          },
          () => stack.size
        );
      },
      immutable: () => {
        let stack = Immutable.Stack();
        return drain(
          (key) => {
            stack = stack.push(key);
          },
          () => {
            const value = stack.peek();
            stack = stack.pop();
            return value;
          },
          () => stack.size
        );
      },
    },
    "Immutable queue: add all, remove all": {
      typeglass: () => {
        let queue = Queue.empty();
        return drain(
          (key) => {
            queue = queue.enqueue(key);
          },
          () => {
            const [value, rest] = queue.tryDequeue();
            queue = rest;
            return value;
          },
          () => queue.size
        );
      },
      immutable: () => {
        let queue = Immutable.List();
        return drain(
          (key) => {
            queue = queue.push(key);
          },
          () => {
            const value = queue.first();
            queue = queue.shift();
            return value;
          },
          () => queue.size
        );
      },
    },
    "Immutable list: add all, remove all": {
      typeglass: () => {
        let list = List.empty();
        return drain(
          (key) => {
            list = list.push(key);
          },
          () => {
            const [value, rest] = list.tryPop();
            list = rest;
            return value;
          },
          () => list.size
        );
      },
      immutable: () => {
        let list = Immutable.List();
        return drain(
          (key) => {
            list = list.push(key);
          },
          () => {
            const value = list.last();
            list = list.pop();
            return value;
          },
          () => list.size
        );
      },
    },
    "Immutable list: change items": {
      typeglass: () => {
        const start = List.from(keys);
        return () => {
          let list = start;
          sum((key) => {
            list = list.with(key % count, key);
            return 0;
          });
          return list.at(0);
        };
      },
      immutable: () => {
        const start = Immutable.List(keys);
        return () => {
          let list = start;
          sum((key) => {
            list = list.set(key % count, key);
            return 0;
          });
          return list.get(0);
        };
      },
    },
    "Immutable dictionary: add all": {
      typeglass: () => {
        let map = Dictionary.empty();
        sum((key) => {
          map = map.set(key, key);
          return 0;
        });
        return map.size;
      },
      immutable: () => {
        let map = Immutable.Map();
        sum((key) => {
          map = map.set(key, key);
          return 0;
        });
        return map.size;
      },
    },
    "Immutable dictionary: read": {
      typeglass: () => {
        const map = Dictionary.from(entries);
        return () => sum((key) => map.get(key));
      },
      immutable: () => {
        const map = Immutable.Map(entries);
        return () => sum((key) => map.get(key));
      },
    },
    "Immutable dictionary: delete and reinsert at fixed size": {
      typeglass: () => {
        const start = Dictionary.from(dictionaryEntries);
        return () => {
          let map = start;
          let index = 0;
          sum(() => {
            map = map.delete(index).set(dictionarySize + index, index);
            index += 1;
            return 0;
          });
          return map.size;
        };
      },
      immutable: () => {
        const start = Immutable.Map(dictionaryEntries);
        return () => {
          let map = start;
          let index = 0;
          sum(() => {
            map = map.delete(index).set(dictionarySize + index, index);
            index += 1;
            return 0;
          });
          return map.size;
        };
      },
    },
    "Immutable map of 1,000 fields: update": {
      typeglass: () => {
        const start = TypedMap.of(record);
        return () => {
          let map = start;
          let index = 0;
          sum(() => {
            map = map.set(fieldNames[index % 1000], index + 1);
            index += 1;
            return 0;
          });
          return map.get("k1");
        };
      },
      immutable: () => {
        const start = Immutable.Map(record);
        return () => {
          let map = start;
          let index = 0;
          sum(() => {
            map = map.set(fieldNames[index % 1000], index + 1);
            index += 1;
            return 0;
          });
          return map.get("k1");
        };
      },
    },
    "Immutable map of 1,000 fields: read": {
      typeglass: () => {
        const map = TypedMap.of(record);
        return () => {
          let index = 0;
          return sum(() => map.get(fieldNames[index++ % 1000]));
        };
      },
      immutable: () => {
        const map = Immutable.Map(record);
        return () => {
          let index = 0;
          return sum(() => map.get(fieldNames[index++ % 1000]));
        };
      },
    },
  };
};
