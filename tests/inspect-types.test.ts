// oxlint-disable import/no-nodejs-modules -- Node's inspect declarations are the compatibility target.
import type {
  InspectContext,
  Inspectable,
  InspectOptions as NodeInspectOptions,
  inspect,
} from "node:util";

import { describe, expectTypeOf, it } from "vite-plus/test";

import type { InspectMethod, InspectOptions, Inspector } from "../src/inspect";

describe("inspect adapter types", () => {
  it("matches Node's inspect option and hook types", () => {
    expectTypeOf<InspectContext>().toExtend<InspectOptions>();
    expectTypeOf<NodeInspectOptions>().toExtend<InspectOptions>();
    expectTypeOf<typeof inspect>().toExtend<Inspector>();
    expectTypeOf<InspectMethod>().toExtend<Inspectable[typeof inspect.custom]>();
  });
});
