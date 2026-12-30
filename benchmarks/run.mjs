/**
 * Compare typeglass with other libraries. Every measurement runs in its own process, because
 * code that another library warmed up changes the result.
 *
 * Usage: node run.mjs [items]
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { createCases } from "./cases.mjs";

const [, , countText = "50000", caseName, library] = process.argv;
const count = Number(countText);
const cases = createCases(count);

const measure = () => {
  const prepared = cases[caseName][library];
  const first = prepared();
  const run = typeof first === "function" ? first : prepared;
  const checksum = run();
  const times = [];
  const start = performance.now();

  while (times.length < 15 || (performance.now() - start < 400 && times.length < 500)) {
    const before = performance.now();
    run();
    times.push(performance.now() - before);
  }

  times.sort((left, right) => left - right);

  return { checksum, nanoseconds: (times[times.length >> 1] / count) * 1e6 };
};

if (library !== undefined) {
  process.stdout.write(JSON.stringify(measure()));
} else {
  for (const [name, libraries] of Object.entries(cases)) {
    const results = Object.keys(libraries).map((other) => {
      const child = spawnSync(
        process.execPath,
        [fileURLToPath(import.meta.url), countText, name, other],
        { encoding: "utf8" }
      );

      if (child.status !== 0) {
        throw new Error(`${name}, ${other}: ${child.stderr}`);
      }

      return { library: other, ...JSON.parse(child.stdout) };
    });

    if (new Set(results.map((result) => result.checksum)).size > 1) {
      throw new Error(`${name}: the libraries disagree ${JSON.stringify(results)}`);
    }

    results.sort((left, right) => left.nanoseconds - right.nanoseconds);
    console.log(
      `${name}\n  ${results.map((r) => `${r.library} ${r.nanoseconds.toFixed(r.nanoseconds < 10 ? 1 : 0)}`).join(" | ")}`
    );
  }
}
