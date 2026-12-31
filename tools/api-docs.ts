/** Render the public declarations editors see, grouped by their real declaration file. */
import * as FileSystem from "node:fs";
import Path from "node:path";

import { SymbolFlags } from "tsrs/sync";
import type { Checker, Symbol as CompilerSymbol, Program } from "tsrs/sync";

import { isErrorDiagnostic, withCompiler } from "./compiler";
import { packageExports } from "./package-exports";

interface DeclarationGroup {
  readonly entries: Set<string>;
  readonly file: string;
  readonly names: Set<string>;
}

interface ApiEntry {
  readonly dts: string;
  readonly importName: string;
  readonly name: string;
}

interface ExportTable {
  readonly entriesByFile: Map<string, string[]>;
  readonly entryFiles: Map<string, Set<string>>;
  readonly entryNames: Map<string, Set<string>>;
  readonly groups: Map<string, DeclarationGroup>;
  readonly rootNames: Set<string>;
}

const root = process.cwd();

const exportEntries: readonly ApiEntry[] = packageExports().map((entry) => ({
  dts: Path.resolve(root, entry.target.replace(/\.js$/u, ".d.ts")),
  importName: entry.key === "." ? "typeglass" : `typeglass/${entry.name}`,
  name: entry.name,
}));

const isAlias = (symbol: CompilerSymbol): boolean =>
  // oxlint-disable-next-line no-bitwise -- SymbolFlags is a bit mask.
  (symbol.flags & SymbolFlags.Alias) !== 0;

const resolveAlias = (checker: Checker, symbol: CompilerSymbol): CompilerSymbol => {
  let current = symbol;

  while (isAlias(current)) {
    const next = checker.getAliasedSymbol(current);

    if (next === current) {
      break;
    }

    current = next;
  }

  return current;
};

const isInternal = (checker: Checker, symbol: CompilerSymbol): boolean =>
  symbol.getJsDocTags(checker).some((tag) => tag.name === "internal");

const declarationFile = (symbol: CompilerSymbol): string | undefined => {
  const [declaration] = symbol.declarations;

  if (declaration === undefined) {
    return undefined;
  }

  const node = declaration.resolve();

  return node === undefined ? undefined : Path.resolve(node.getSourceFile().fileName);
};

const declarationText = (source: string, program: Program): string => {
  const file = program.getSourceFile(source);

  if (file === undefined) {
    throw new Error(`Missing declaration file ${source}`);
  }

  const parts: string[] = [];

  for (const statement of file.statements) {
    const leading = file.text.slice(statement.pos, statement.getStart(file));
    const text = statement.getText(file);

    if (leading.includes("@internal") || text.startsWith("export {}")) {
      continue;
    }

    parts.push(statement.getFullText(file).trim());
  }

  return parts.join("\n");
};

const newTable = (): ExportTable => ({
  entriesByFile: new Map(),
  entryFiles: new Map(),
  entryNames: new Map(),
  groups: new Map(),
  rootNames: new Set(),
});

const addEntryFile = (table: ExportTable, file: string, entry: string): void => {
  const existing = table.entriesByFile.get(file) ?? [];

  if (!existing.includes(entry)) {
    existing.push(entry);
  }

  table.entriesByFile.set(file, existing);
};

const groupFor = (table: ExportTable, file: string): DeclarationGroup => {
  let group = table.groups.get(file);

  if (group === undefined) {
    group = { entries: new Set(), file, names: new Set() };
    table.groups.set(file, group);
  }

  return group;
};

const recordExport = (table: ExportTable, entry: ApiEntry, name: string, file: string): void => {
  const group = groupFor(table, file);

  group.names.add(name);
  group.entries.add(entry.name);

  const files = table.entryFiles.get(entry.name) ?? new Set<string>();

  files.add(file);
  table.entryFiles.set(entry.name, files);
};

const collectEntry = (
  table: ExportTable,
  program: Program,
  checker: Checker,
  entry: ApiEntry
): void => {
  if (entry.name !== ".") {
    addEntryFile(table, entry.dts, entry.name);
  }

  const source = program.getSourceFile(entry.dts);

  if (source === undefined) {
    throw new Error(`Missing declaration file ${entry.dts}`);
  }

  const moduleSymbol = checker.getSymbolAtLocation(source);

  if (moduleSymbol === undefined) {
    throw new Error(`No module symbol for ${entry.dts}`);
  }

  const exposedNames = new Set<string>();

  for (const exported of checker.getExportsOfModule(moduleSymbol)) {
    const target = resolveAlias(checker, exported);

    if (isInternal(checker, exported) || isInternal(checker, target)) {
      continue;
    }

    const file = declarationFile(target);

    if (file === undefined) {
      throw new Error(`No declaration for public export ${exported.name}`);
    }

    recordExport(table, entry, exported.name, file);
    exposedNames.add(exported.name);

    if (entry.name === ".") {
      table.rootNames.add(exported.name);
    }
  }

  table.entryNames.set(entry.name, exposedNames);

  if (exposedNames.size === 0 && entry.name !== ".") {
    groupFor(table, entry.dts).entries.add(entry.name);
    addEntryFile(table, entry.dts, entry.name);
  }
};

const collectExports = (program: Program, checker: Checker): ExportTable => {
  const table = newTable();

  for (const entry of exportEntries) {
    collectEntry(table, program, checker, entry);
  }

  return table;
};

const displayName = (table: ExportTable, group: DeclarationGroup): string => {
  const matched = table.entriesByFile.get(group.file)?.find((entry) => entry !== ".");

  if (matched !== undefined) {
    return matched;
  }

  for (const entry of exportEntries) {
    if (entry.name === ".") {
      continue;
    }

    const files = table.entryFiles.get(entry.name);

    if (files?.size === 1 && files.has(group.file)) {
      return entry.name;
    }
  }

  const relative = Path.relative(root, group.file).replaceAll("\\", "/");
  const prefix = relative.startsWith("dist/") ? relative.slice(5) : relative;

  return prefix.endsWith(".d.ts") ? prefix.slice(0, -5) : prefix;
};

const coveringEntry = (table: ExportTable, group: DeclarationGroup): ApiEntry | undefined => {
  const names = [...group.names];

  const covering = exportEntries
    .filter((entry) => entry.name !== ".")
    .filter((entry) =>
      names.every((symbol) => table.entryNames.get(entry.name)?.has(symbol) === true)
    )
    .toSorted((left, right) => left.name.localeCompare(right.name));

  return covering[0];
};

const subpathLabels = (table: ExportTable, group: DeclarationGroup): readonly string[] => {
  if (group.names.size === 0) {
    const entry = [...group.entries].find((candidate) => candidate !== ".") ?? "";

    return [`Import from \`typeglass/${entry}\`.`];
  }

  const subpathOnly = [...group.names].filter((symbol) => !table.rootNames.has(symbol)).toSorted();

  if (subpathOnly.length === 0) {
    return [];
  }

  const covering = coveringEntry(table, group);

  if (covering !== undefined) {
    return [`Import from \`${covering.importName}\`.`];
  }

  const labels: string[] = [];
  const remaining = new Set(subpathOnly);

  for (const entry of exportEntries) {
    if (entry.name === ".") {
      continue;
    }

    const names = [...remaining].filter(
      (symbol) => table.entryNames.get(entry.name)?.has(symbol) === true
    );

    if (names.length === 0) {
      continue;
    }

    for (const symbol of names) {
      remaining.delete(symbol);
    }

    labels.push(
      `Import ${names.map((symbol) => `\`${symbol}\``).join(", ")} from \`${entry.importName}\`.`
    );
  }

  return labels;
};

const renderSection = (table: ExportTable, group: DeclarationGroup, program: Program): string => {
  const name = displayName(table, group);
  const labels = subpathLabels(table, group);
  const body = group.names.size === 0 ? "" : declarationText(group.file, program);
  const parts = [`## ${name}`, ""];

  if (labels.length > 0) {
    parts.push(...labels, "");
  }

  if (body.length > 0) {
    parts.push("```ts", body, "```");
  } else {
    parts.push("No exported declarations; import it for its side effects.");
  }

  return parts.join("\n");
};

const renderDocs = (program: Program, checker: Checker): readonly string[] => {
  const diagnostics = [
    ...program.getProgramDiagnostics(),
    ...program.getSyntacticDiagnostics(),
    ...program.getSemanticDiagnostics(),
  ].filter(isErrorDiagnostic);

  if (diagnostics.length > 0) {
    for (const diagnostic of diagnostics) {
      process.stderr.write(`${diagnostic.fileName ?? ""}: ${diagnostic.text}\n`);
    }

    throw new Error(`Declaration program has ${String(diagnostics.length)} errors`);
  }

  const table = collectExports(program, checker);

  const groups = [...table.groups.values()].toSorted((left, right) =>
    displayName(table, left).localeCompare(displayName(table, right))
  );

  return groups.map((group) => renderSection(table, group, program));
};

const generated = withCompiler(
  "tsconfig.dist.json",
  (program, checker) => renderDocs(program, checker),
  exportEntries.map((entry) => entry.dts)
);

FileSystem.mkdirSync(Path.join(root, "docs"), { recursive: true });

FileSystem.writeFileSync(
  Path.join(root, "docs/api.md"),
  `# typeglass API\n\nGenerated by \`vp run build:docs\` from the package export map and declarations. Import public names from \`typeglass\`, or from the subpath shown below when a section names one.\n\n${generated.join("\n\n")}\n`
);
