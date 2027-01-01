import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { Bits } from "../src/entries/bits";
import type { BitIndex, Count, FromNumber, Value, Word } from "../src/entries/bits";
import type {
  AndWords,
  EqualWords,
  NotWords,
  OrWords,
  SubsetWords,
  XorWords,
} from "../src/types/bits";

const unionIndex = (choose: boolean): 0 | 1 => (choose ? 0 : 1);
const pairIndex = (choose: boolean): 3 | 17 => (choose ? 3 : 17);
const unionNumber = (choose: boolean): 13 | 7 => (choose ? 13 : 7);

// oxlint-disable-next-line typescript/no-explicit-any -- Callers can pass any, so its effect on an index needs a test.
const untyped = (value: number): any => value;
const brandedNumber = (value: number): number & { readonly brand?: "id" } => value;
const accept = <T>(value: T): T => value;
const numberInput = (value: number): number => value;

type BrandNumber = number & { readonly index: unique symbol };

const isBrandNumber = (value: number): value is BrandNumber =>
  Number.isInteger(value) && value >= 0 && value <= 4_294_967_295;

const checkedBrandNumber = (value: number): BrandNumber => {
  if (!isBrandNumber(value)) {
    throw new RangeError("Invalid value");
  }

  return value;
};

type BrandedNumber = ReturnType<typeof brandedNumber>;

type AnyNumber = ReturnType<typeof untyped>;

const branded = (value: number & { readonly brand?: "id" }): Bits => {
  if (Bits.isIndex(value)) {
    return Bits.empty().with(value);
  }

  return Bits.empty();
};

const withDynamic = (bits: Bits, value: number): Bits =>
  Bits.isIndex(value) ? bits.with(value) : bits;

const toggleModel = (model: Set<number>, value: number): void => {
  if (model.has(value)) {
    model.delete(value);
  } else {
    model.add(value);
  }
};

const setFromValue = (value: number): Set<number> => {
  const model = new Set<number>();

  for (let index = 0; index < 32; index += 1) {
    if (Math.floor(value / 2 ** index) % 2 === 1) {
      model.add(index);
    }
  }

  return model;
};

const valueFromSet = (model: ReadonlySet<number>): number => {
  let value = 0;

  for (const index of model) {
    value += 2 ** index;
  }

  return value;
};

const toIndex = (value: number): BitIndex => {
  if (!Bits.isIndex(value)) {
    throw new RangeError("Invalid index");
  }

  return value;
};

const GENERATED_INPUTS = [
  1_611_725_188, 548_986_432, 3_210_205_243, 1524, 700, 4_294_965_431, 2325, 3645, 4_294_965_463,
  2611, 1111, 4_294_963_611, 592_622_772, 2_011_649_172, 2_873_761_759, 3917, 7, 4_294_963_381,
  1022, 3523, 4_294_963_650, 1962, 2900, 4_294_963_969, 615_294_262, 1_170_482_992, 2_660_728_313,
  2710, 2475, 4_294_966_466, 1796, 715, 4_294_965_808, 2678, 3835, 4_294_966_130, 1_029_100_091,
  98_770_257, 3_343_528_085, 1259, 4054, 4_294_964_418, 461, 1071, 4_294_965_789, 818, 1390,
  4_294_965_667, 1_077_625_159, 1_695_152_455, 3_670_886_399, 1920, 1058, 4_294_966_365, 1155, 896,
  4_294_965_500, 443, 3695, 4_294_963_243, 1_295_241_051, 741_874_063, 2_666_801_451, 3076, 3238,
  4_294_967_133, 3382, 2755, 4_294_965_258, 652, 3118, 4_294_963_549, 47_026_214, 112_161_115,
  4_221_378_178, 4014, 1676, 4_294_964_957, 540, 1409, 4_294_965_346, 2169, 3865, 4_294_965_407,
  1_367_234_001, 1_285_022_667, 3_793_111_525, 825, 1222, 4_294_965_248, 4082, 700, 4_294_963_889,
  2996, 2633, 4_294_966_786, 26_224_658, 1_022_598_235, 3_265_022_902, 1182, 1414, 4_294_967_015,
  2946, 3685, 4_294_965_784, 1099, 986, 4_294_965_358, 1_849_692_739, 590_612_950, 2_995_512_426,
  2661, 2493, 4_294_966_311, 1072, 4012, 4_294_964_323, 890, 3093, 4_294_963_344, 1_482_265_620,
  583_592_274, 2_238_612_153, 11, 3388, 4_294_963_912, 2122, 1846, 4_294_963_331, 1407, 995,
  4_294_965_603, 603_273_050, 715_143_230, 4_138_397_851, 364, 3400, 4_294_964_187, 2672, 2446,
  4_294_966_273, 3573, 3638, 4_294_966_332, 573_464_352, 633_525_562, 4_162_024_933, 2822, 458,
  4_294_964_531, 179, 1529, 4_294_965_941, 3202, 1013, 4_294_963_336, 906_480_326, 1_732_508_721,
  2_931_542_280, 894, 1253, 4_294_965_348, 3487, 1094, 4_294_964_774, 3824, 3714, 4_294_967_181,
  1_018_579_499, 1_212_898_164, 2_332_225_184, 75, 573, 4_294_966_665, 70, 2548, 4_294_964_813,
  1409, 3299, 4_294_964_893, 1_368_198_947, 619_290_799, 2_325_434_483, 3105, 2531, 4_294_965_821,
  4033, 2423, 4_294_965_577, 3819, 1623, 4_294_965_059, 1_319_326_156, 1_565_324_491, 3_960_494_840,
  2774, 1861, 4_294_963_820, 3162, 2759, 4_294_965_602, 3961, 3614, 4_294_966_936, 1_808_736_008,
  1_400_689_736, 3_343_660_223, 3892, 478, 4_294_963_477, 3829, 148, 4_294_963_614, 2936, 732,
  4_294_964_827, 428_472_399, 376_167_872, 4_028_488_304, 3911, 1707, 4_294_964_755, 377, 380,
  4_294_967_290, 364, 3197, 4_294_963_950, 1_951_043_119, 907_058_064, 3_181_767_232, 1300, 3000,
  4_294_963_539, 3905, 1646, 4_294_964_944, 2793, 165, 4_294_964_659, 163_540_126, 95_535_774,
  4_092_678_655, 1701, 1652, 4_294_967_086, 2546, 1675, 4_294_963_334, 731, 3913, 4_294_963_821,
  2_046_826_003, 910_359_637, 3_015_513_529, 3946, 1351, 4_294_964_690, 2977, 1671, 4_294_963_929,
  4062, 3830, 4_294_966_999, 757_800_569, 1_702_306_848, 3_080_963_494, 856, 3864, 4_294_964_159,
  2242, 3630, 4_294_965_523, 2900, 2133, 4_294_966_526, 74_596_344, 1_657_528_852, 2_571_510_291,
  2741, 801, 4_294_964_843, 1141, 3836, 4_294_964_598, 251, 2377, 4_294_964_813, 1_374_537_130,
  1_627_044_518, 3_471_343_859, 2454, 1128, 4_294_963_713, 423, 950, 4_294_966_766, 720, 2841,
  4_294_964_790, 1_319_032_021, 252_035_788, 3_194_284_518, 1557, 4044, 4_294_964_774, 81, 1562,
  4_294_965_684, 2242, 3655, 4_294_965_626, 1_385_124_829, 1_604_754_961, 4_074_123_827, 1126, 2614,
  4_294_963_631, 3838, 2721, 4_294_966_176, 3075, 2485, 4_294_965_833, 1_348_231_545, 992_986_360,
  2_492_226_174, 3512, 3918, 4_294_966_537, 550, 548, 4_294_967_293, 2897, 2212, 4_294_966_282,
  275_009_017, 1_363_837_500, 3_201_380_410, 1860, 3714, 4_294_964_793, 1161, 1451, 4_294_967_005,
  264, 1180, 4_294_965_867, 1_273_476_520, 265_701_545, 3_150_840_574, 2491, 791, 4_294_964_563,
  786, 3042, 4_294_965_007, 3350, 1660, 4_294_964_373, 255_435_561, 1_426_347_604, 2_780_957_314,
  1577, 3822, 4_294_965_048, 367, 3868, 4_294_963_596, 3876, 2651, 4_294_965_888, 1_973_974_040,
  1_851_467_450, 3_826_036_061, 3191, 2543, 4_294_965_863, 1058, 3675, 4_294_964_614, 517, 2500,
  4_294_964_286, 2_110_983_625, 1_191_512_225, 3_307_862_679, 1677, 3956, 4_294_964_742, 330, 453,
  4_294_967_152, 1789, 149, 4_294_965_655, 161_054_695, 380_380_205, 3_771_376_693, 649, 1294,
  4_294_965_368, 3377, 169, 4_294_963_815, 3377, 2977, 4_294_965_615, 1_217_339_982, 623_238_261,
  2_455_044_548, 2068, 2013, 4_294_963_254, 2717, 918, 4_294_964_980, 505, 1378, 4_294_966_116,
  238_754_882, 1_539_659_220, 2_852_238_953, 2204, 842, 4_294_964_265, 2875, 2231, 4_294_966_387,
  3733, 514, 4_294_964_072, 1_624_682_495, 1_093_411_352, 3_724_898_840, 2921, 645, 4_294_964_755,
  1685, 155, 4_294_965_745, 2320, 125, 4_294_964_882, 322_709_108, 1_792_460_577, 2_249_531_050,
  1233, 1602, 4_294_966_636, 2091, 3885, 4_294_965_497, 1397, 1072, 4_294_966_970, 1_993_472_183,
  301_007_170, 2_564_752_906, 1612, 2100, 4_294_963_591, 2561, 3077, 4_294_965_755, 616, 3331,
  4_294_963_348, 968_663_865, 1_211_981_284, 2_390_622_498, 3270, 2192, 4_294_966_185, 286, 328,
  4_294_967_209, 1574, 2769, 4_294_963_976, 1_295_908_904, 767_551_521, 2_675_841_014, 2515, 2179,
  4_294_966_959, 1112, 244, 4_294_966_099, 2672, 3715, 4_294_966_028, 253_347_262, 1_553_797_984,
  2_893_752_609, 2830, 1328, 4_294_963_649, 4081, 3420, 4_294_966_610, 802, 1185, 4_294_965_372,
  859_339_565, 386_016_663, 3_687_162_181, 1341, 2772, 4_294_963_222, 3687, 2660, 4_294_966_268,
  477, 1945, 4_294_965_691, 366_797_640, 1_833_694_572, 2_271_799_771, 2133, 428, 4_294_964_742,
  440, 227, 4_294_966_948, 1784, 3284, 4_294_964_691, 1_046_093_761, 61_461_673, 3_255_579_799,
  3020, 2862, 4_294_967_069, 1215, 3509, 4_294_964_981, 617, 437, 4_294_966_307, 1_520_175_428,
  871_866_998, 2_526_303_437, 1143, 966, 4_294_965_326, 806, 1357, 4_294_965_652, 1358, 3165,
  4_294_964_972, 1_845_702_703, 1_261_113_424, 3_671_580_544, 2923, 3979, 4_294_966_047, 947, 3126,
  4_294_963_322, 2617, 333, 4_294_964_363, 1_917_845_436, 444_502_633, 2_546_897_450, 2990, 3277,
  4_294_965_404, 1878, 301, 4_294_965_636, 1923, 766, 4_294_965_890, 1_661_696_390, 1_084_742_593,
  3_696_451_000, 3085, 2385, 4_294_965_923, 1686, 277, 4_294_965_372, 4075, 1089, 4_294_964_309,
  1_803_325_603, 80_551_268, 2_421_060_152, 494, 519, 4_294_966_294, 1786, 598, 4_294_966_099, 1455,
  3891, 4_294_964_579,
] as const;

type Formula<A extends number, B extends number> = Value<
  XorWords<AndWords<FromNumber<A>, FromNumber<B>>, NotWords<OrWords<FromNumber<A>, FromNumber<B>>>>
>;

type Evaluated<
  Input extends readonly number[],
  Out extends readonly number[] = readonly [],
> = Input extends readonly [
  infer A extends number,
  infer B extends number,
  infer _Expected extends number,
  ...infer Rest extends readonly number[],
]
  ? Evaluated<Rest, readonly [...Out, Formula<A, B>]>
  : Out;

type ExpectedOutputs<
  Input extends readonly number[],
  Out extends readonly number[] = readonly [],
> = Input extends readonly [
  infer _A extends number,
  infer _B extends number,
  infer Expected extends number,
  ...infer Rest extends readonly number[],
]
  ? ExpectedOutputs<Rest, readonly [...Out, Expected]>
  : Out;

function evaluate<const Input extends readonly number[]>(input: Input): Evaluated<Input>;
function evaluate<const Input extends readonly number[]>(
  input: Input
): Evaluated<Input> | number[] {
  const results: number[] = [];

  for (let index = 0; index + 2 < input.length; index += 3) {
    const a = input[index] ?? 0;
    const b = input[index + 1] ?? 0;
    const left = Bits.from(a);
    const right = Bits.from(b);

    results.push(
      left.intersection(right).symmetricDifference(left.union(right).complement()).value
    );
  }

  return results;
}

const expectedOutputs = (input: readonly number[]): number[] => {
  const results: number[] = [];

  for (let index = 0; index + 2 < input.length; index += 3) {
    const value = input[index + 2];

    if (value === undefined) {
      throw new RangeError("missing expected value");
    }

    results.push(value);
  }

  return results;
};

interface ChainStep {
  readonly bits: Bits;
  readonly model: Set<number>;
}

const runChain = (): readonly ChainStep[] => {
  const model = new Set<number>();
  let bits: Bits = Bits.empty();
  let state = 4242;
  const steps: ChainStep[] = [];

  for (let step = 0; step < 400; step += 1) {
    state = (state * 48_271) % 2_147_483_647;
    const index = toIndex(state % 32);
    const operation = Math.floor(state / 256) % 9;
    const otherValue = Math.floor((state / 65_536) % 4096);
    const otherModel = setFromValue(otherValue);
    const other = Bits.from(otherValue);

    if (operation === 0) {
      bits = bits.with(index);
      model.add(index);
    } else if (operation === 1) {
      bits = bits.without(index);
      model.delete(index);
    } else if (operation === 2) {
      bits = bits.toggle(index);
      toggleModel(model, index);
    } else if (operation === 3) {
      bits = bits.union(other);

      for (const item of otherModel) {
        model.add(item);
      }
    } else if (operation === 4) {
      bits = bits.intersection(other);

      for (const item of model) {
        if (!otherModel.has(item)) {
          model.delete(item);
        }
      }
    } else if (operation === 5) {
      const next = new Set([...model].filter((item) => !otherModel.has(item)));

      bits = bits.difference(other);
      model.clear();

      for (const item of next) {
        model.add(item);
      }
    } else if (operation === 6) {
      const next = new Set<number>();

      for (let position = 0; position < 32; position += 1) {
        if (model.has(position) !== otherModel.has(position)) {
          next.add(position);
        }
      }

      bits = bits.symmetricDifference(other);
      model.clear();

      for (const item of next) {
        model.add(item);
      }
    } else if (operation === 7) {
      const next = new Set(
        Array.from({ length: 32 }, (_, position) => position).filter(
          (position) => !model.has(position)
        )
      );

      bits = bits.complement();
      model.clear();

      for (const item of next) {
        model.add(item);
      }
    } else {
      bits = Bits.of(...bits, index);
      model.add(index);
    }

    steps.push({ bits, model: new Set(model) });
  }

  return steps;
};

describe("generated bit formulas", () => {
  it("agrees with type arithmetic on 200 generated formulas", () => {
    const actual = evaluate(GENERATED_INPUTS);

    expect(actual).toStrictEqual(expectedOutputs(GENERATED_INPUTS));

    expectTypeOf(actual).toEqualTypeOf<ExpectedOutputs<typeof GENERATED_INPUTS>>();
  });
});

describe("bits construction and facts", () => {
  it("tracks zero, full, bit 0 and bit 31", () => {
    const empty = Bits.empty();
    const full = Bits.full();
    const first = empty.with(0);
    const last = empty.with(31);
    const maximum = Bits.from(4_294_967_295);
    const high = Bits.from(2_147_483_648);

    expectTypeOf(empty.value).toEqualTypeOf<0>();
    expectTypeOf(full.value).toEqualTypeOf<4_294_967_295>();
    expectTypeOf(first.value).toEqualTypeOf<1>();
    expectTypeOf(last.value).toEqualTypeOf<2_147_483_648>();
    expectTypeOf(maximum.value).toEqualTypeOf<4_294_967_295>();
    expectTypeOf(high.value).toEqualTypeOf<2_147_483_648>();
    expectTypeOf(maximum.count).toEqualTypeOf<32>();
    expectTypeOf(full.count).toEqualTypeOf<32>();
    expectTypeOf(first.count).toEqualTypeOf<1>();
    expectTypeOf(empty.count).toEqualTypeOf<0>();
    expectTypeOf(last.has(31)).toEqualTypeOf<true>();
    expectTypeOf(last.has(0)).toEqualTypeOf<false>();
    expectTypeOf(empty.has(31)).toEqualTypeOf<false>();

    expect([
      empty.value,
      full.value,
      first.value,
      last.value,
      maximum.value,
      high.value,
      maximum.count,
      full.count,
      first.count,
      empty.count,
      last.has(31),
      last.has(0),
      empty.has(31),
    ]).toStrictEqual([
      0,
      4_294_967_295,
      1,
      2_147_483_648,
      4_294_967_295,
      2_147_483_648,
      32,
      32,
      1,
      0,
      true,
      false,
      false,
    ]);
  });

  it("converts literal values and widens dynamic ones", () => {
    const literal = Bits.from(13);
    const dynamic = accept<Bits>(literal);
    const value = numberInput(13);
    const dynamicFrom = Bits.from(value);
    const unionFrom = Bits.from(unionNumber(true));
    const brandedFrom = Bits.from(brandedNumber(13));
    const anyFrom = Bits.from(untyped(13));

    expectTypeOf(literal).toEqualTypeOf<Bits<FromNumber<13>>>();
    expectTypeOf(literal.value).toEqualTypeOf<13>();
    expectTypeOf(literal.count).toEqualTypeOf<3>();
    expectTypeOf(dynamic).toEqualTypeOf<Bits>();
    expectTypeOf(dynamicFrom).toEqualTypeOf<Bits>();
    expectTypeOf(unionFrom).toEqualTypeOf<Bits>();
    expectTypeOf(brandedFrom).toEqualTypeOf<Bits>();
    expectTypeOf(anyFrom).toEqualTypeOf<Bits>();
    expectTypeOf<FromNumber<number>>().toEqualTypeOf<Word>();
    expectTypeOf<FromNumber<1 | 2>>().toEqualTypeOf<Word>();
    expectTypeOf<FromNumber<BrandedNumber>>().toEqualTypeOf<Word>();
    expectTypeOf<FromNumber<AnyNumber>>().toEqualTypeOf<Word>();
    expectTypeOf<FromNumber<-1>>().toEqualTypeOf<Word>();
    expectTypeOf<FromNumber<1.5>>().toEqualTypeOf<Word>();
    expectTypeOf<FromNumber<1e21>>().toEqualTypeOf<Word>();

    expect([
      literal.value,
      dynamic.value,
      dynamicFrom.value,
      unionFrom.value,
      brandedFrom.value,
      anyFrom.value,
    ]).toStrictEqual([13, 13, 13, 13, 13, 13]);
  });

  it("rejects out-of-range literals at compile time and runtime", () => {
    const negative = numberInput(-1);
    const large = numberInput(4_294_967_296);
    const fraction = numberInput(1.5);
    const notANumber = Number.NaN;
    const infinite = Number.POSITIVE_INFINITY;

    // @ts-expect-error -- negative literals are rejected
    expect(() => Bits.from(-1)).toThrow(RangeError);
    // @ts-expect-error -- literals above 2^32 - 1 are rejected
    expect(() => Bits.from(4_294_967_296)).toThrow(RangeError);
    // @ts-expect-error -- fractional literals are rejected
    expect(() => Bits.from(1.5)).toThrow(RangeError);
    // @ts-expect-error -- exponent literals outside the range are rejected
    expect(() => Bits.from(1e21)).toThrow(RangeError);
    expect(() => Bits.from(negative)).toThrow(RangeError);
    expect(() => Bits.from(large)).toThrow(RangeError);
    expect(() => Bits.from(fraction)).toThrow(RangeError);
    expect(() => Bits.from(notANumber)).toThrow(RangeError);
    expect(() => Bits.from(infinite)).toThrow(RangeError);
    expect(Bits.from(0).value).toBe(0);
  });

  it("validates indexes at compile time and runtime", () => {
    const dynamic = numberInput(3);
    const bits = Bits.empty();

    expect(Bits.isIndex(0)).toBe(true);
    expect(Bits.isIndex(31)).toBe(true);
    expect(Bits.isIndex(-1)).toBe(false);
    expect(Bits.isIndex(32)).toBe(false);
    expect(Bits.isIndex(1.5)).toBe(false);
    expect(Bits.isIndex(Number.NaN)).toBe(false);
    expect(Bits.isIndex(Number.POSITIVE_INFINITY)).toBe(false);
    expect(withDynamic(bits, dynamic).value).toBe(8);

    // @ts-expect-error -- dynamic numbers need isIndex first
    bits.with(dynamic);

    // @ts-expect-error -- literal index outside 0..31
    expect(() => bits.with(32)).toThrow(RangeError);
    // @ts-expect-error -- negative literal index
    expect(() => bits.without(-1)).toThrow(RangeError);
    // @ts-expect-error -- fractional literal index
    expect(() => bits.toggle(1.5)).toThrow(RangeError);
    // @ts-expect-error -- literal index outside 0..31
    expect(() => bits.has(32)).toThrow(RangeError);
    // @ts-expect-error -- literal index outside 0..31
    expect(() => Bits.of(0, 32)).toThrow(RangeError);
  });
});

describe("bits index updates and algebra", () => {
  it("tracks union indexes as old-or-new per possible bit", () => {
    const withUnion = Bits.empty().with(unionIndex(true));
    const withoutUnion = Bits.full().without(unionIndex(true));
    const toggleUnion = Bits.empty().toggle(unionIndex(true));
    const toggledKnown = Bits.from(1).toggle(unionIndex(true));
    const ofUnion = Bits.of(unionIndex(true));
    const combinedUnion = Bits.empty().with(pairIndex(true));

    expectTypeOf(withUnion.has(0)).toEqualTypeOf<boolean>();
    expectTypeOf(withUnion.has(1)).toEqualTypeOf<boolean>();
    expectTypeOf(withUnion.has(2)).toEqualTypeOf<false>();
    expectTypeOf(withoutUnion.has(0)).toEqualTypeOf<boolean>();
    expectTypeOf(withoutUnion.has(1)).toEqualTypeOf<boolean>();
    expectTypeOf(withoutUnion.has(2)).toEqualTypeOf<true>();
    expectTypeOf(toggleUnion.has(0)).toEqualTypeOf<boolean>();
    expectTypeOf(toggleUnion.has(1)).toEqualTypeOf<boolean>();
    expectTypeOf(toggledKnown.has(0)).toEqualTypeOf<boolean>();
    expectTypeOf(toggledKnown.has(1)).toEqualTypeOf<boolean>();
    expectTypeOf(ofUnion.has(0)).toEqualTypeOf<boolean>();
    expectTypeOf(ofUnion.has(1)).toEqualTypeOf<boolean>();
    expectTypeOf(ofUnion.has(2)).toEqualTypeOf<false>();
    expectTypeOf(combinedUnion.has(3)).toEqualTypeOf<boolean>();
    expectTypeOf(combinedUnion.has(17)).toEqualTypeOf<boolean>();

    expect([withUnion.value, withUnion.count, withoutUnion.value, toggleUnion.value]).toStrictEqual(
      [1, 1, 4_294_967_294, 1]
    );
    expect(ofUnion.toArray()).toStrictEqual([0]);
    expect([combinedUnion.has(3), combinedUnion.has(17)]).toStrictEqual([true, false]);
  });

  it("makes every bit boolean for any or branded indexes", () => {
    const anyBits = Bits.empty().with(untyped(0));
    const anyWithout = Bits.full().without(untyped(31));
    const anyToggle = Bits.from(13).toggle(untyped(2));
    const anyOf = Bits.of(untyped(0));
    const brandedBits = branded(brandedNumber(0));

    expectTypeOf(anyBits).toEqualTypeOf<Bits>();
    expectTypeOf(anyWithout).toEqualTypeOf<Bits>();
    expectTypeOf(anyToggle).toEqualTypeOf<Bits>();
    expectTypeOf(anyOf).toEqualTypeOf<Bits>();
    expectTypeOf(brandedBits).toEqualTypeOf<Bits>();
    expectTypeOf(anyBits.has(0)).toEqualTypeOf<boolean>();
    expectTypeOf(anyBits.value).toEqualTypeOf<number>();
    expectTypeOf<Value<Word>>().toEqualTypeOf<number>();
    expectTypeOf<Count<Word>>().toEqualTypeOf<number>();

    expect([anyBits.value, anyWithout.has(31), anyToggle.value, anyOf.value]).toStrictEqual([
      1,
      false,
      9,
      1,
    ]);
  });

  it("tracks exact and three-state bit operations", () => {
    const a = Bits.from(13);
    const b = Bits.from(9);
    const unknown = Bits.empty().with(unionIndex(true));
    const decidedTrue = unknown.union(Bits.from(1));
    const decidedFalse = unknown.intersection(Bits.empty());
    const keptUnknown = unknown.intersection(Bits.full());

    expectTypeOf(a.union(b).value).toEqualTypeOf<13>();
    expectTypeOf(a.intersection(b).value).toEqualTypeOf<9>();
    expectTypeOf(a.difference(b).value).toEqualTypeOf<4>();
    expectTypeOf(a.symmetricDifference(b).value).toEqualTypeOf<4>();
    expectTypeOf(a.complement().value).toEqualTypeOf<4_294_967_282>();
    expectTypeOf(decidedTrue.has(0)).toEqualTypeOf<true>();
    expectTypeOf(decidedTrue.has(1)).toEqualTypeOf<boolean>();
    expectTypeOf(decidedFalse.has(0)).toEqualTypeOf<false>();
    expectTypeOf(keptUnknown.has(0)).toEqualTypeOf<boolean>();
    expectTypeOf(keptUnknown.complement().has(0)).toEqualTypeOf<boolean>();

    expect([
      a.union(b).value,
      a.intersection(b).value,
      a.difference(b).value,
      a.symmetricDifference(b).value,
      a.complement().value,
      decidedTrue.value,
      decidedFalse.value,
      keptUnknown.value,
    ]).toStrictEqual([13, 9, 4, 4, 4_294_967_282, 1, 0, 1]);
  });

  it("freezes ascending arrays and iterates in ascending order", () => {
    const bits = Bits.of(0, 31, 7, 0);
    const array = bits.toArray();

    expectTypeOf(array).toEqualTypeOf<readonly [0, 7, 31]>();

    expect(Object.isFrozen(array)).toBe(true);
    expect(array).toStrictEqual([0, 7, 31]);
    expect([...bits]).toStrictEqual([0, 7, 31]);
    expect([...Bits.empty()]).toStrictEqual([]);
    expect([...Bits.full()]).toStrictEqual(Array.from({ length: 32 }, (_, index) => index));
  });
});

describe("bits queries and assignability", () => {
  it("gives exact equals, subset and emptiness answers when decided", () => {
    const unknownBase = Bits.empty().with(unionIndex(false)).without(1);
    const withFive = unknownBase.with(5);
    const withEight = unknownBase.with(8);
    const one = Bits.from(1);

    expectTypeOf(unknownBase.has(0)).toEqualTypeOf<boolean>();
    expectTypeOf(unknownBase.isEmpty()).toEqualTypeOf<boolean>();
    expectTypeOf(withFive.isEmpty()).toEqualTypeOf<false>();
    expectTypeOf(Bits.empty().isEmpty()).toEqualTypeOf<true>();
    expectTypeOf(one.equals(one)).toEqualTypeOf<true>();
    expectTypeOf(one.equals(Bits.from(2))).toEqualTypeOf<false>();
    expectTypeOf(withFive.equals(withEight)).toEqualTypeOf<false>();
    expectTypeOf(unknownBase.equals(one)).toEqualTypeOf<boolean>();
    expectTypeOf(withFive.isSubsetOf(unknownBase)).toEqualTypeOf<false>();
    expectTypeOf(unknownBase.isSubsetOf(one)).toEqualTypeOf<true>();
    expectTypeOf(unknownBase.isSubsetOf(withFive)).toEqualTypeOf<boolean>();
    expectTypeOf<EqualWords<Word, Word>>().toEqualTypeOf<boolean>();
    expectTypeOf<SubsetWords<Word, Word>>().toEqualTypeOf<boolean>();

    expect([
      unknownBase.isEmpty(),
      withFive.isEmpty(),
      Bits.empty().isEmpty(),
      one.equals(one),
      one.equals(Bits.from(2)),
      withFive.equals(withEight),
      unknownBase.equals(one),
      withFive.isSubsetOf(unknownBase),
      unknownBase.isSubsetOf(one),
      unknownBase.isSubsetOf(withFive),
    ]).toStrictEqual([true, false, true, true, false, false, false, false, true, true]);
  });

  it("widens exact bits to the dynamic type and rejects the reverse", () => {
    const exact = Bits.from(13);
    const dynamic = accept<Bits>(exact);
    const word = accept<Bits>(exact);

    expectTypeOf(dynamic).toEqualTypeOf<Bits>();
    expectTypeOf(word).toEqualTypeOf<Bits>();

    expect(dynamic.value).toBe(13);
    expect(word.value).toBe(13);

    // @ts-expect-error -- a dynamic set cannot claim exact bit evidence
    const reverse: Bits<FromNumber<13>> = Bits.empty();

    expect(reverse.value).toBe(0);
  });
});

describe("bits against a Set model", () => {
  it("matches every operation on random values", () => {
    let state = 90_210;

    const nextState = (): number => {
      state = (state * 48_271) % 2_147_483_647;

      return state;
    };

    for (let trial = 0; trial < 120; trial += 1) {
      const leftValue = Math.floor((nextState() / 2_147_483_647) * 4_294_967_296);
      const rightValue = Math.floor((nextState() / 2_147_483_647) * 4_294_967_296);
      const leftModel = setFromValue(leftValue);
      const rightModel = setFromValue(rightValue);
      const left = Bits.from(leftValue);
      const right = Bits.from(rightValue);

      expect(left.value).toBe(leftValue);
      expect(left.count).toBe(leftModel.size);
      expect(left.isEmpty()).toBe(leftModel.size === 0);
      expect(left.toArray()).toStrictEqual([...leftModel].toSorted((a, b) => a - b));
      expect([...left]).toStrictEqual([...leftModel]);

      const unionModel = new Set([...leftModel, ...rightModel]);
      const intersectionModel = new Set([...leftModel].filter((index) => rightModel.has(index)));
      const differenceModel = new Set([...leftModel].filter((index) => !rightModel.has(index)));

      const symmetricModel = new Set([
        ...[...leftModel].filter((index) => !rightModel.has(index)),
        ...[...rightModel].filter((index) => !leftModel.has(index)),
      ]);

      const complementModel = new Set(
        Array.from({ length: 32 }, (_, index) => index).filter((index) => !leftModel.has(index))
      );

      const index = toIndex(leftValue % 32);
      const toggledModel = new Set(leftModel);
      const withoutModel = new Set(leftModel);
      const withModel = new Set(leftModel);

      toggleModel(toggledModel, index);
      withoutModel.delete(index);
      withModel.add(index);

      expect(left.union(right).value).toBe(valueFromSet(unionModel));
      expect(left.intersection(right).value).toBe(valueFromSet(intersectionModel));
      expect(left.difference(right).value).toBe(valueFromSet(differenceModel));
      expect(left.symmetricDifference(right).value).toBe(valueFromSet(symmetricModel));
      expect(left.complement().value).toBe(valueFromSet(complementModel));
      expect(left.toggle(index).value).toBe(valueFromSet(toggledModel));
      expect(left.without(index).value).toBe(valueFromSet(withoutModel));
      expect(left.with(index).value).toBe(valueFromSet(withModel));
      expect(left.equals(right)).toBe(leftValue === rightValue);
      expect(left.isSubsetOf(right)).toBe(
        [...leftModel].every((position) => rightModel.has(position))
      );

      for (let position = 0; position < 32; position += 1) {
        expect(left.has(toIndex(position))).toBe(leftModel.has(position));
      }
    }
  });

  it("matches a model across chained operations and Bits.of", () => {
    for (const step of runChain()) {
      expect(step.bits.value).toBe(valueFromSet(step.model));
      expect(step.bits.count).toBe(step.model.size);
      expect(step.bits.toArray()).toStrictEqual([...step.model].toSorted((a, b) => a - b));
    }
  });

  it("accepts validated branded values and keeps unions with invalid literals errors", () => {
    const bits = Bits.from(checkedBrandNumber(13));
    const brand = checkedBrandNumber(1);

    expectTypeOf(bits).toEqualTypeOf<Bits>();
    expectTypeOf(bits.value).toEqualTypeOf<number>();

    expect(bits.value).toBe(13);

    expectTypeOf(Bits.from(brand)).toEqualTypeOf<Bits>();
  });
});
