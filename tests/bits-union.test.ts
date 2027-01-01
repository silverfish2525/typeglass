import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { Bits } from "../src/entries/bits";
import type { BitIndex, Value } from "../src/entries/bits";

const either = <First, Second>(first: First, second: Second, useFirst: boolean): First | Second =>
  useFirst ? first : second;

const user = Bits.of(0);
const admin = user.with(1);

type WordOf<B> = B extends Bits<infer W> ? W : never;

const build = (index: 1 | 2) => Bits.of(index);
const emptySet = Bits.empty();

type UnionWord = WordOf<typeof emptySet> | WordOf<ReturnType<typeof build>>;

const fromUnionWord = (chooseFirst: boolean): Bits<UnionWord> =>
  chooseFirst ? emptySet : build(2);

const knownLeft = Bits.of(1);
const knownRight = Bits.of(2);

type KnownUnionWord = WordOf<typeof knownLeft> | WordOf<typeof knownRight>;

const fromKnownUnion = (chooseLeft: boolean): Bits<KnownUnionWord> =>
  chooseLeft ? knownLeft : knownRight;

const highLeft = Bits.empty();
const highRight = Bits.of(31);

type HighUnionWord = WordOf<typeof highLeft> | WordOf<typeof highRight>;

const fromHighUnion = (chooseLeft: boolean): Bits<HighUnionWord> =>
  chooseLeft ? highLeft : highRight;

describe("one of several bit sets", () => {
  it("knows only what all of them agree on", () => {
    const someone = either(user, admin, false);
    const read = someone.has(0);
    const write = someone.has(1);
    const other = someone.has(2);

    expectTypeOf(read).toEqualTypeOf<true>();
    expectTypeOf(write).toEqualTypeOf<boolean>();
    expectTypeOf(other).toEqualTypeOf<false>();

    expect([read, write, other]).toStrictEqual([true, true, false]);
  });

  it("does not decide a comparison that differs between them", () => {
    const someone = either(user, admin, true);
    const equal = someone.equals(user);
    const reversed = user.equals(someone);
    const subset = someone.isSubsetOf(user);
    const empty = either(user, Bits.empty(), false).isEmpty();

    expectTypeOf(equal).toEqualTypeOf<boolean>();
    expectTypeOf(reversed).toEqualTypeOf<boolean>();
    expectTypeOf(subset).toEqualTypeOf<boolean>();
    expectTypeOf(empty).toEqualTypeOf<boolean>();

    expect([equal, reversed, subset, empty]).toStrictEqual([true, true, true, true]);
  });

  it("gives the exact members of a known set", () => {
    const members = admin.with(31).toArray();

    expectTypeOf(members).toEqualTypeOf<readonly [0, 1, 31]>();

    expect(members).toStrictEqual([0, 1, 31]);
  });

  it("distributes computed results over a union of words", () => {
    const mixed = fromUnionWord(true);
    const known = fromKnownUnion(true);
    const high = fromHighUnion(false);

    expectTypeOf<Value<UnionWord>>().toEqualTypeOf<number>();
    expectTypeOf(mixed.value).toEqualTypeOf<number>();
    expectTypeOf(mixed.count).toEqualTypeOf<number>();
    expectTypeOf(mixed.toArray()).toEqualTypeOf<readonly BitIndex[]>();
    expectTypeOf(mixed.has(1)).toEqualTypeOf<boolean>();
    expectTypeOf(mixed.isEmpty()).toEqualTypeOf<boolean>();

    expectTypeOf<Value<KnownUnionWord>>().toEqualTypeOf<2 | 4>();
    expectTypeOf(known.value).toEqualTypeOf<2 | 4>();
    expectTypeOf(known.count).toEqualTypeOf<1>();
    expectTypeOf(known.has(1)).toEqualTypeOf<boolean>();

    expectTypeOf(high.value).toEqualTypeOf<0 | 2_147_483_648>();
    expectTypeOf(high.has(31)).toEqualTypeOf<boolean>();
    expectTypeOf(high.with(31).has(31)).toEqualTypeOf<true>();
    expectTypeOf(high.without(31).has(31)).toEqualTypeOf<false>();
    expectTypeOf(high.toggle(31).has(31)).toEqualTypeOf<boolean>();
    expectTypeOf(high.with(31).value).toEqualTypeOf<2_147_483_648>();
    expectTypeOf(high.complement().value).toEqualTypeOf<number>();

    expectTypeOf(mixed.with(31).value).toEqualTypeOf<number>();
    expectTypeOf(mixed.without(31).value).toEqualTypeOf<number>();
    expectTypeOf(mixed.toggle(31).value).toEqualTypeOf<number>();
    expectTypeOf(mixed.union(high).value).toEqualTypeOf<number>();
    expectTypeOf(mixed.intersection(high).value).toEqualTypeOf<0>();
    expectTypeOf(mixed.difference(high).value).toEqualTypeOf<number>();
    expectTypeOf(mixed.symmetricDifference(high).value).toEqualTypeOf<number>();
    expectTypeOf(mixed.complement().count).toEqualTypeOf<number>();

    expect([
      mixed.value,
      mixed.count,
      mixed.toArray().length,
      known.value,
      known.count,
      high.value,
      high.has(31),
      high.with(31).has(31),
      high.without(31).has(31),
      high.toggle(31).has(31),
      high.with(31).value,
      high.complement().value,
      mixed.with(31).value,
      mixed.without(31).value,
      mixed.toggle(31).value,
      mixed.union(high).value,
      mixed.intersection(high).value,
      mixed.difference(high).value,
      mixed.symmetricDifference(high).value,
    ]).toStrictEqual([
      0,
      0,
      0,
      2,
      1,
      2_147_483_648,
      true,
      true,
      false,
      false,
      2_147_483_648,
      2_147_483_647,
      2_147_483_648,
      0,
      2_147_483_648,
      2_147_483_648,
      0,
      0,
      2_147_483_648,
    ]);
  });
});
