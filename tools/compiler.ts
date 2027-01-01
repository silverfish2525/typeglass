/** Structured project loading and diagnostic collection through tsrs/sync. */
import {
  API,
  DiagnosticCategory,
  formatDiagnostics,
  sortAndDeduplicateDiagnostics,
} from "tsrs/sync";
import type { Checker, Diagnostic, Program } from "tsrs/sync";

const errorCategory: number = DiagnosticCategory.Error;

export const isErrorDiagnostic = (diagnostic: Diagnostic): boolean =>
  diagnostic.category === errorCategory;

const diagnosticHost = {
  getCurrentDirectory: () => process.cwd(),
  getCanonicalFileName: (fileName: string) => fileName,
  getNewLine: () => "\n",
};

export const formatCompilerDiagnostic = (diagnostic: Diagnostic): string =>
  formatDiagnostics([diagnostic], diagnosticHost).trimEnd();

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
): readonly Diagnostic[] =>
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

      return sortAndDeduplicateDiagnostics(
        raw.filter((diagnostic) => isErrorDiagnostic(diagnostic))
      );
    },
    extraRoots
  );
