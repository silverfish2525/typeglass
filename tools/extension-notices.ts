import license from "rollup-plugin-license";
import type { Dependency } from "rollup-plugin-license";

const noticeOf = ({ name, version, licenseText, noticeText }: Dependency): string => {
  if (name === null || version === null || licenseText === null || licenseText === "") {
    throw new Error(`No license text for ${name ?? "a bundled package"}`);
  }

  const texts = noticeText === null ? [licenseText] : [licenseText, noticeText];

  return [
    `typeglass-hover includes code from ${name} ${version}`,
    ...texts.map((text) => text.replaceAll("\r\n", "\n").trim()),
  ].join("\n\n");
};

/** Writes the licenses of every package that ends up in the bundle of the editor extension. */
export const extensionNotices = (file: string): ReturnType<typeof license> =>
  license({
    thirdParty: {
      multipleVersions: true,
      output: {
        file,
        template: (dependencies) =>
          `${dependencies.map((dependency) => noticeOf(dependency)).join("\n\n")}\n`,
      },
    },
  });
