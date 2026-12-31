/** Write every TypeScript example of the documentation to a file, so that the compiler checks it. */
import * as FileSystem from "node:fs";

import { configDiagnostics, formatCompilerDiagnostic } from "./compiler";

const output = ".vp/doc-examples";

const writeExamples = (): void => {
  FileSystem.rmSync(output, { force: true, recursive: true });

  FileSystem.mkdirSync(output, { recursive: true });

  for (const document of ["README.md", "docs/guide.md", "docs/const-generics.md"]) {
    const examples = FileSystem.readFileSync(document, "utf-8").matchAll(
      /^```ts\n(?<code>.*?)^```$/gmsu
    );

    for (const [index, example] of [...examples].entries()) {
      const name = `${document.replaceAll(/\W/gu, "-")}-${index}.ts`;
      FileSystem.writeFileSync(
        `${output}/${name}`,
        `${example.groups?.["code"] ?? ""}\nexport {};\n`
      );
    }
  }

  FileSystem.writeFileSync(
    `${output}/tsconfig.json`,
    JSON.stringify({
      compilerOptions: {
        lib: ["ESNext"],
        module: "NodeNext",
        noEmit: true,
        strict: true,
        target: "ESNext",
        types: ["node"],
      },
      include: ["*.ts"],
    })
  );
};

writeExamples();

const diagnostics = configDiagnostics(`${output}/tsconfig.json`);

for (const diagnostic of diagnostics) {
  process.stderr.write(`${formatCompilerDiagnostic(diagnostic)}\n`);
}

if (diagnostics.length > 0) {
  process.exitCode = 1;
}
