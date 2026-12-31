import type { CanonicalDigits, IsPlainNumberLiteral, UnsignedIntegerLess } from "../types/integer";
import type { Checked, IsUnion, IsUntyped } from "../types/literal";

interface BloomOptions {
  readonly capacity: number;
  readonly errorRate: number;
}

type BadCapacity<N extends number> =
  IsUntyped<N> extends true
    ? false
    : number extends N
      ? false
      : true extends IsUnion<N>
        ? false
        : IsPlainNumberLiteral<N> extends true
          ? `${N}` extends `-${string}` | `${string}.${string}` | `${string}e${string}`
            ? true
            : [CanonicalDigits<`${N}`>] extends [never]
              ? true
              : true extends UnsignedIntegerLess<`${N}`, "1">
                ? true
                : true extends UnsignedIntegerLess<"9007199254740991", `${N}`>
                  ? true
                  : false
          : false;

type BadErrorRate<R extends number> =
  IsUntyped<R> extends true
    ? false
    : number extends R
      ? false
      : true extends IsUnion<R>
        ? false
        : IsPlainNumberLiteral<R> extends true
          ? `${R}` extends `-${string}` | "0"
            ? true
            : `${R}` extends `0.${string}` | `${string}e-${string}`
              ? false
              : true
          : false;

type CapacityProblem<Options extends BloomOptions> =
  IsUntyped<Options> extends true
    ? never
    : true extends BadCapacity<Options["capacity"]>
      ? "BloomFilter capacity must be a positive safe integer."
      : never;

type ErrorRateProblem<Options extends BloomOptions> =
  IsUntyped<Options> extends true
    ? never
    : true extends BadErrorRate<Options["errorRate"]>
      ? "BloomFilter errorRate must be strictly between 0 and 1."
      : never;

type ValidOptions<Options extends BloomOptions> =
  | CapacityProblem<Options>
  | ErrorRateProblem<Options>;

const wordAt = (words: Uint32Array, index: number): number => Number(words[index]);

const hash = (value: string, seed: number, prime: number): number => {
  let result = seed;

  for (const character of value) {
    result ^= Number(character.codePointAt(0));
    result = Math.imul(result, prime);
  }

  result ^= result >>> 16;
  result = Math.imul(result, 2_246_822_507);
  result ^= result >>> 13;
  result = Math.imul(result, 3_266_489_909);
  result ^= result >>> 16;

  return result >>> 0;
};

const hashes = (value: string): readonly [number, number] => {
  const first = hash(value, 2_166_136_261, 16_777_619);
  const second = (hash(value, 2_538_058_380, 1_540_483_477) | 1) >>> 0;

  return [first, second];
};

/** Mutable Bloom filter over strings; membership may report a false positive but never a false negative. */
export class BloomFilter<const Options extends BloomOptions = BloomOptions> {
  readonly #capacity: number;
  readonly #errorRate: number;
  readonly #bitCount: number;
  readonly #hashCount: number;
  readonly #words: Uint32Array;

  constructor(options: Checked<ValidOptions<Options>, Options>);
  constructor(options: BloomOptions) {
    const capacity: number = options.capacity;
    const errorRate: number = options.errorRate;

    if (!Number.isSafeInteger(capacity) || capacity < 1) {
      throw new RangeError("Invalid BloomFilter capacity");
    }

    if (!Number.isFinite(errorRate) || errorRate <= 0 || errorRate >= 1) {
      throw new RangeError("Invalid BloomFilter errorRate");
    }

    const bits = Math.max(1, Math.ceil((-capacity * Math.log(errorRate)) / (Math.LN2 * Math.LN2)));
    const hashTotal = Math.max(1, Math.round((bits / capacity) * Math.LN2));

    this.#capacity = capacity;
    this.#errorRate = errorRate;
    this.#bitCount = bits;
    this.#hashCount = hashTotal;
    this.#words = new Uint32Array(Math.ceil(bits / 32));
  }

  get bitCount(): number {
    return this.#bitCount;
  }

  get hashCount(): number {
    return this.#hashCount;
  }

  add(value: string): this {
    const [first, second] = hashes(value);

    for (let step = 0; step < this.#hashCount; step += 1) {
      const bit = (first + step * second) % this.#bitCount;
      const word = Math.floor(bit / 32);
      const offset = bit % 32;

      this.#words[word] = (wordAt(this.#words, word) | ((1 << offset) >>> 0)) >>> 0;
    }

    return this;
  }

  mightHave(value: string): boolean {
    const [first, second] = hashes(value);

    for (let step = 0; step < this.#hashCount; step += 1) {
      const bit = (first + step * second) % this.#bitCount;
      const word = Math.floor(bit / 32);
      const offset = bit % 32;

      if ((wordAt(this.#words, word) & ((1 << offset) >>> 0)) === 0) {
        return false;
      }
    }

    return true;
  }

  clear(): void {
    this.#words.fill(0);
  }

  unionWith(other: BloomFilter): this {
    if (other.#capacity !== this.#capacity || other.#errorRate !== this.#errorRate) {
      throw new RangeError("BloomFilter options differ");
    }

    const words = this.#words;
    const otherWords = other.#words;

    for (let index = 0; index < words.length; index += 1) {
      words[index] = (wordAt(words, index) | wordAt(otherWords, index)) >>> 0;
    }

    return this;
  }

  toBytes(): Uint8Array {
    const bytes = new Uint8Array(Math.ceil(this.#bitCount / 8));

    for (let index = 0; index < bytes.length; index += 1) {
      const word = wordAt(this.#words, Math.floor(index / 4));
      bytes[index] = (word >>> ((index % 4) * 8)) & 255;
    }

    return bytes;
  }

  static fromBytes<const Options extends BloomOptions>(
    bytes: Uint8Array,
    options: Checked<ValidOptions<Options>, Options>
  ): BloomFilter;
  static fromBytes(bytes: Uint8Array, options: BloomOptions): BloomFilter {
    const filter = new BloomFilter<BloomOptions>(options);

    if (bytes.length !== Math.ceil(filter.bitCount / 8)) {
      throw new RangeError("BloomFilter byte length does not match options");
    }

    for (let index = 0; index < bytes.length; index += 1) {
      const word = Math.floor(index / 4);
      const byte = Number(bytes[index]);
      filter.#words[word] = (wordAt(filter.#words, word) | (byte << ((index % 4) * 8))) >>> 0;
    }

    return filter;
  }
}
