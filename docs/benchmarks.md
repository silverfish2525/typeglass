# Benchmarks

Nanoseconds per item, lower is better. Measured on 2026-12-30 with Node 26.15.1 on an Apple laptop. The dictionary and the threads were measured again for version 0.4.0. Differences below about 20% are noise.

Every library runs in its own process, and all of them must return the same result for a case. Run them yourself with `vp run build`, then `npm install --ignore-scripts` and `node run.mjs [items]` in `benchmarks`.

## 50,000 items

| Case | typeglass | Others |
| --- | --: | --- |
| Heap: add all, remove all | 81 | data-structure-typed **79**, mnemonist 81, js-sdsl 81, heap-js 92, @datastructures-js 102 |
| Deque: add at the back, remove at the front | 8.3 | denque **6.2**, data-structure-typed 7.1 |
| Sorted map: insert random keys | 125 | js-sdsl **121**, sorted-btree 143, data-structure-typed 186 |
| Sorted map: insert keys in order | **17** | js-sdsl 30, data-structure-typed 63, sorted-btree 71 |
| Sorted map: look up | **11** | data-structure-typed 14, sorted-btree 89, js-sdsl 95 |
| Sorted map: nearest key | 115 | sorted-btree **103**, data-structure-typed 168, js-sdsl 187 |
| LRU cache: read, add when missing | **52** | lru-cache 53, mnemonist 114 |
| Immutable stack: add all, remove all | 11 | immutable **10** |
| Immutable queue: add all, remove all | **22** | immutable 163 |
| Immutable list: add all, remove all | **51** | immutable 93 |
| Immutable list: change items | **96** | immutable 103 |
| Immutable dictionary: add all | **124** | immutable 163 |
| Immutable dictionary: read | **24** | immutable 33 |
| Immutable map of 1,000 fields: update | **67** | immutable 99 |
| Immutable map of 1,000 fields: read | 29 | immutable **21** |

## 1,000 items

| Case | typeglass | Others |
| --- | --: | --- |
| Heap: add all, remove all | 26 | js-sdsl **21**, data-structure-typed 24, mnemonist 27, heap-js 36, @datastructures-js 39 |
| Deque: add at the back, remove at the front | 8.5 | denque **6.6**, data-structure-typed 8.3 |
| Sorted map: insert random keys | 28 | js-sdsl **23**, sorted-btree 69, data-structure-typed 87 |
| Sorted map: insert keys in order | **18** | js-sdsl 21, sorted-btree 50, data-structure-typed 50 |
| Sorted map: look up | **5.9** | data-structure-typed 7.7, js-sdsl 16, sorted-btree 21 |
| Sorted map: nearest key | **20** | sorted-btree 32, data-structure-typed 65, js-sdsl 121 |
| LRU cache: read, add when missing | **37** | lru-cache 39, mnemonist 97 |
| Immutable stack: add all, remove all | **9.6** | immutable **9.6** |
| Immutable queue: add all, remove all | **19** | immutable 113 |
| Immutable list: add all, remove all | **44** | immutable 83 |
| Immutable list: change items | **42** | immutable 51 |
| Immutable dictionary: add all | **66** | immutable 68 |
| Immutable dictionary: read | **10** | immutable 18 |
| Immutable map of 1,000 fields: update | 64 | immutable **34** |
| Immutable map of 1,000 fields: read | 33 | immutable **21** |

js-sdsl counts positions in its sorted map only when asked. The other libraries that offer positions always count them, so it does here too.

## Threads

`node threads.mjs` in `benchmarks` sends records with four fields to worker threads and lets them work. Measured on 10 cores.

| Send to one thread             | Nanoseconds for each record |
| ------------------------------ | --------------------------: |
| `recordCodec`, 1,000 at a time |                      **22** |
| `recordCodec`, 100 at a time   |                          35 |
| Objects, 1,000 at a time       |                         155 |
| Objects, one by one            |                         773 |

| Work for each record | 2 threads | 4 threads | 8 threads |
| -------------------- | --------: | --------: | --------: |
| 0.4 µs               |      1.9× |      3.7× |      5.7× |
| 4.3 µs               |      1.9× |      3.8× |      6.6× |
| 43 µs                |      1.9× |      3.8× |      6.7× |
| 432 µs               |      1.9× |      3.7× |      6.8× |

The factors compare with one thread that does all the work without sending anything.

`node parallel.mjs` in `benchmarks` runs the four heavy jobs of `typeglass/parallel` with full results. The factors compare with the normal method on one thread. Measured on 10 cores, 4 of them fast.

| Job                                        | One thread | 2 threads | 4 threads | 8 threads |
| ------------------------------------------ | ---------: | --------: | --------: | --------: |
| Multiply 1,000 × 1,000                     |     305 ms |      1.4× |      2.3× |      2.9× |
| All distances, 2,000 vertices              |      76 ms |      1.4× |      2.0× |      2.6× |
| All distances with weights, 2,000 vertices |   1,579 ms |      2.9× |      5.0× |      7.9× |
| 1,000 words in 10 MB of text               |     563 ms |      2.4× |      4.2× |      5.6× |
| Nearest 10 for 100,000 points              |   1,748 ms |      1.9× |      2.4× |      2.3× |

Copying the data and building the results stays on the calling thread, so 8 threads gain less than 8 times. A factor above the number of threads means that the job also ran faster inside a fresh worker than on the thread that started it. More than 4 threads do not help the nearest points on this machine.

## Where typeglass loses

- **Deque:** denque is about 1.3 times as fast when a large deque is filled and then emptied. With a steady flow they are level.
- **`TypedMap` with 1,000 fields:** immutable is up to twice as fast for a short run of updates, and about 1.5 times as fast for reads. `Dictionary` does not have this problem, but has no type for each field.
- **Heap with 1,000 items:** js-sdsl is about 1.2 times as fast.
