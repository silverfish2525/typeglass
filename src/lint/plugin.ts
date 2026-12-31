import type { Plugin } from "vite-plus/lint/plugins";

import { noIgnoredResult } from "./ignored-result";

const plugin = {
  meta: { name: "typeglass" },
  rules: { "no-ignored-result": noIgnoredResult },
} satisfies Plugin;

export interface PublishedPlugin {
  readonly meta: { readonly name: string };
  readonly rules: { readonly "no-ignored-result": object };
}

const published: PublishedPlugin = plugin;

/** A Vite+ lint plugin. Load it with `jsPlugins: ["typeglass/lint-plugin"]`. */
export default published;
