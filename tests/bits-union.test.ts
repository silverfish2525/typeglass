import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { Bits } from "../src";

const either = <First, Second>(first: First, second: Second, useFirst: boolean): First | Second =>
  useFirst ? first : second;

const user = Bits.of(0);
const admin = user.with(1);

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
});
