import { noIgnoredResult } from "./ignored-result";

interface LintPlugin {
  readonly meta: { readonly name: string };
  readonly rules: { readonly "no-ignored-result": object };
}

/** A Vite+ lint plugin. Load it with `jsPlugins: ["typeglass/lint-plugin"]`. */
const plugin: LintPlugin = {
  meta: { name: "typeglass" },
  rules: { "no-ignored-result": noIgnoredResult },
};

export default plugin;
