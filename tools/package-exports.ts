/** Package export-map entries shared by docs, size checks and package tests. */
import manifest from "../package.json" with { type: "json" };

export interface PackageExport {
  readonly key: string;
  readonly name: string;
  readonly target: string;
}

/** Every public export-map key except `./package.json`, in manifest order. */
export const packageExports = (): readonly PackageExport[] => {
  const entries: PackageExport[] = [];

  for (const [key, value] of Object.entries(manifest.exports)) {
    if (key === "./package.json") {
      continue;
    }

    entries.push({
      key,
      name: key.slice(2),
      target: value,
    });
  }

  return entries;
};
