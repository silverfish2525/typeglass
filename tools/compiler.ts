/** Structured project loading and diagnostic collection through tsrs/sync. */
import { API, DiagnosticCategory } from "tsrs/sync";
import type { Checker, Diagnostic, Program } from "tsrs/sync";

const errorCategory: number = DiagnosticCategory.Error;

export const isErrorDiagnostic = (diagnostic: Diagnostic): boolean =>
  diagnostic.category === errorCategory;

export interface CompilerDiagnostic {
  readonly code: number;
  readonly column: number;
  readonly file: string;
  readonly line: number;
  readonly message: string;
}

export const formatCompilerDiagnostic = (diagnostic: CompilerDiagnostic): string =>
  `${diagnostic.file}(${String(diagnostic.line)},${String(diagnostic.column)}) TS${String(diagnostic.code)}: ${diagnostic.message}`;

export const withCompiler = <Result>(
  config: string,
  use: (program: Program, checker: Checker, configDiagnostics: readonly Diagnostic[]) => Result,
  extraRoots: readonly string[] = []
): Result => {
  const api = new API({ cwd: process.cwd() });

  try {
    const parsed = api.parseConfigFile(config);
    const roots = extraRoots.length === 0 ? parsed.fileNames : [...parsed.fileNames, ...extraRoots];

    const program = api.createProgram(roots, parsed.options, {
      configFileParsingDiagnostics: parsed.errors,
    });

    return use(program, program.getProject().checker, parsed.errors);
  } finally {
    api.close();
  }
};

export const configDiagnostics = (
  config: string,
  extraRoots: readonly string[] = []
): readonly CompilerDiagnostic[] =>
  withCompiler(
    config,
    (program, _checker, configErrors) => {
      const raw: readonly Diagnostic[] = [
        ...configErrors,
        ...program.getProgramDiagnostics(),
        ...program.getSyntacticDiagnostics(),
        ...program.getSemanticDiagnostics(),
        ...program.getGlobalDiagnostics(),
      ];

      const seen = new Set<string>();

      const diagnostics: CompilerDiagnostic[] = [];

      for (const diagnostic of raw) {
        if (!isErrorDiagnostic(diagnostic)) {
          continue;
        }

        const file = diagnostic.fileName ?? "";
        const line = (diagnostic.startPosition?.line ?? 0) + 1;
        const column = (diagnostic.startPosition?.character ?? 0) + 1;
        const key = `${file}:${String(line)}:${String(column)}:${String(diagnostic.code)}:${diagnostic.text}`;

        if (seen.has(key)) {
          continue;
        }

        seen.add(key);
        diagnostics.push({
          code: diagnostic.code,
          column,
          file,
          line,
          message: diagnostic.text,
        });
      }

      return diagnostics.toSorted(
        (left, right) =>
          left.file.localeCompare(right.file) ||
          left.line - right.line ||
          left.column - right.column ||
          left.code - right.code
      );
    },
    extraRoots
  );
