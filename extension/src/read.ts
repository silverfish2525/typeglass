// oxlint-disable-next-line import/no-nodejs-modules -- The extension runs in Node.js.
import { existsSync, readFileSync } from "node:fs";
// oxlint-disable-next-line import/no-nodejs-modules -- The extension runs in Node.js.
import Path from "node:path";

import { isClassDeclaration } from "tsrs/ast/is";
import { ElementFlags } from "tsrs/async";
import type { Checker, IntersectionType, Type } from "tsrs/async";

import type { Contents, GraphVertex, HeapOrder, StructureModel } from "./draw";

const itemLimit = 8;
const workLimit = 100_000;
const valueDepthLimit = 3;

/** The field that holds the formula of a calculated matrix. Before typeglass 0.4 it was a symbol. */
const isExpressionName = (name: string): boolean =>
  name === "~expression" || name.startsWith("__@expression@");

// oxlint-disable-next-line unicorn/custom-error-definition -- The budget error is named OverBudget.
export class OverBudget extends Error {
  public override readonly name = "OverBudget";
}

export class Budget {
  public spent = 0;
  readonly #limit: number;

  public constructor(limit = workLimit) {
    this.#limit = limit;
  }

  public spend(amount = 1): void {
    if (this.spent + amount > this.#limit) {
      throw new OverBudget("The drawing needs too much work");
    }

    this.spent += amount;
  }
}

interface ReadContext {
  readonly signal: AbortSignal;
  readonly budget: Budget;
  readonly depth: number;
}

type ClassKind =
  | "Stack"
  | "Queue"
  | "Heap"
  | "Graph"
  | "Matrix"
  | "List"
  | "OrderedSet"
  | "TypedMap"
  | "Trie"
  | "Bits"
  | "MutableStack"
  | "MutableQueue";

const orderByDirection = new Map<string, HeapOrder>([
  ["ascending", "smallest"],
  ["descending", "largest"],
]);

const literalString = (type: Type): string | undefined =>
  type.isStringLiteralType() ? type.value : undefined;

const literalNumber = (type: Type): number | undefined =>
  type.isNumberLiteralType() ? type.value : undefined;

const isNeverType = (type: Type | undefined): boolean =>
  type !== undefined && type.isIntrinsicType() && type.intrinsicName === "never";

const isClosedKeySet = async (keysType: Type | undefined): Promise<boolean> => {
  if (keysType === undefined || isNeverType(keysType)) {
    return true;
  }

  if (keysType.isStringLiteralType()) {
    return true;
  }

  if (keysType.isUnionType()) {
    const parts = await keysType.getTypes();

    return parts.every((part) => part.isStringLiteralType());
  }

  return false;
};

interface ContentsValue {
  readonly name: string;
  readonly contents: Contents;
}

const withMore = (items: readonly string[], more: number): readonly string[] =>
  more > 0 ? [...items, `… ${more} more`] : items;

const formatContentsValue = ({ name, contents }: ContentsValue): string | null => {
  if (!("items" in contents)) {
    return null;
  }

  return `${name}(${withMore(contents.items, contents.more).join(", ")})`;
};

const formatModelValue = (model: StructureModel): string | null => {
  if (
    model.kind === "stack" ||
    model.kind === "queue" ||
    model.kind === "heap" ||
    model.kind === "list" ||
    model.kind === "ordered-set"
  ) {
    const names = {
      stack: "Stack",
      queue: "Queue",
      heap: "Heap",
      list: "List",
      "ordered-set": "OrderedSet",
    } as const;

    return formatContentsValue({ name: names[model.kind], contents: model.contents });
  }

  if (model.kind === "typed-map") {
    if (!("entries" in model)) {
      return null;
    }

    const entries = model.entries.map((entry) => `${entry.name}: ${entry.value}`);

    const parts =
      model.maybeMore === true
        ? [...withMore(entries, model.more), "… maybe more"]
        : withMore(entries, model.more);

    return `TypedMap { ${parts.join(", ")} }`;
  }

  if (model.kind === "matrix") {
    if (model.rows === null || model.cols === null) {
      return null;
    }

    return `Matrix ${model.rows} × ${model.cols}`;
  }

  if (model.kind === "trie") {
    if (model.mayAlsoHold !== undefined) {
      return null;
    }

    const words = model.words.map((word) => JSON.stringify(word));

    return `Trie(${withMore(words, model.more).join(", ")})`;
  }

  if (model.kind === "bits") {
    return model.unknown.length === 0 ? `Bits(${model.on.join(", ")})` : null;
  }

  return null;
};

interface PackageManifest {
  readonly name?: string;
}

const packageNames = new Map<string, string | null>();

const readPackageName = (manifestPath: string): string | null => {
  // oxlint-disable-next-line node/no-sync, typescript/no-unsafe-assignment -- Class identity needs the nearest package name synchronously.
  const manifest: PackageManifest = JSON.parse(readFileSync(manifestPath, "utf-8"));

  return manifest.name ?? null;
};

const packageNameFor = (fileName: string): string | null => {
  const directory = Path.dirname(fileName);
  const cached = packageNames.get(directory);

  if (cached !== undefined) {
    return cached;
  }

  let current = directory;
  let name: string | null = null;

  for (;;) {
    const manifestPath = Path.join(current, "package.json");

    // oxlint-disable-next-line node/no-sync -- Class identity needs the nearest package name synchronously.
    if (existsSync(manifestPath)) {
      name = readPackageName(manifestPath);
      break;
    }

    const parent = Path.dirname(current);

    if (parent === current) {
      break;
    }

    current = parent;
  }

  packageNames.set(directory, name);

  return name;
};

const arrayElementType = async (type: Type, checker: Checker): Promise<Type | undefined> => {
  if (!type.isTypeReference() || !(await checker.isArrayType(type))) {
    return undefined;
  }

  const [elementType] = await checker.getTypeArguments(type);

  return elementType;
};

const sequenceItemTypeText = async (itemsType: Type, checker: Checker): Promise<string> => {
  if (itemsType.isTupleType()) {
    const elements = await checker.getTypeArguments(itemsType);
    const texts = await Promise.all(elements.map((element) => checker.typeToString(element)));
    const uniqueTexts = [...new Set(texts)];

    if (uniqueTexts.length > 0) {
      return uniqueTexts.join(" | ");
    }
  }

  const elementType = await arrayElementType(itemsType, checker);

  if (elementType !== undefined) {
    return await checker.typeToString(elementType);
  }

  return await checker.typeToString(itemsType);
};

const formatValueText = async (
  type: Type,
  checker: Checker,
  context: ReadContext
): Promise<string> => {
  if (type.isStringLiteralType()) {
    return JSON.stringify(type.value);
  }

  if (type.isNumberLiteralType()) {
    return String(type.value);
  }

  if (type.isBigIntLiteralType()) {
    return `${type.value}n`;
  }

  if (type.isBooleanLiteralType()) {
    return String(type.value);
  }

  if (context.depth < valueDepthLimit) {
    context.budget.spend();

    const model = await readModelFromType(type, checker, {
      ...context,
      depth: context.depth + 1,
    });

    if (model !== null) {
      const text = formatModelValue(model);

      if (text !== null) {
        return text;
      }
    }
  }

  return await checker.typeToString(type);
};

const parseSequence = async (
  itemsType: Type,
  checker: Checker,
  keepLast: boolean,
  context: ReadContext
): Promise<Contents> => {
  context.signal.throwIfAborted();

  if (itemsType.isTupleType()) {
    const { elementFlags } = await itemsType.getTarget();

    if (elementFlags.every((flag) => flag === ElementFlags.Required)) {
      const elements = await checker.getTypeArguments(itemsType);
      const total = elements.length;

      const shown = keepLast
        ? elements.slice(Math.max(0, total - itemLimit))
        : elements.slice(0, itemLimit);

      const items = await Promise.all(
        shown.map((element) => formatValueText(element, checker, context))
      );

      return { items, more: total - shown.length };
    }
  }

  return { itemType: await sequenceItemTypeText(itemsType, checker) };
};

const parseLinear = async (
  kind: "stack" | "queue",
  argumentsList: readonly Type[],
  checker: Checker,
  keepLast: boolean,
  context: ReadContext
): Promise<StructureModel | null> => {
  const [itemsType] = argumentsList;

  if (itemsType === undefined) {
    return null;
  }

  return { kind, contents: await parseSequence(itemsType, checker, keepLast, context) };
};

const parseHeap = async (
  argumentsList: readonly Type[],
  checker: Checker,
  context: ReadContext
): Promise<StructureModel | null> => {
  const [_itemType, , valuesType, orderType] = argumentsList;

  if (valuesType === undefined || orderType === undefined) {
    return null;
  }

  const orderText = literalString(orderType);
  const order = orderText === undefined ? undefined : orderByDirection.get(orderText);

  if (order === undefined) {
    return null;
  }

  const contents = await parseSequence(valuesType, checker, false, context);

  return "items" in contents ? { kind: "heap", order, contents } : null;
};

interface GraphTargets {
  readonly targets: readonly string[] | null;
  readonly moreTargets: number;
}

const parseGraphTargets = async (
  type: Type,
  checker: Checker,
  context: ReadContext
): Promise<GraphTargets> => {
  if (!type.isTupleType()) {
    return { targets: null, moreTargets: 0 };
  }

  const elements = await checker.getTypeArguments(type);
  const shown = elements.slice(0, itemLimit);
  const targets: string[] = [];

  for (const element of shown) {
    context.signal.throwIfAborted();
    const literal = literalString(element);
    targets.push(literal ?? (await checker.typeToString(element)));
  }

  return { targets, moreTargets: elements.length - shown.length };
};

const parseGraph = async (
  argumentsList: readonly Type[],
  checker: Checker,
  context: ReadContext
): Promise<StructureModel | null> => {
  const [adjacencyType, keysType] = argumentsList;

  if (adjacencyType === undefined || adjacencyType.isUnionType()) {
    return null;
  }

  context.signal.throwIfAborted();
  const properties = await adjacencyType.getProperties();
  const openKeys = !(await isClosedKeySet(keysType));

  if (properties.length === 0) {
    if (isNeverType(keysType)) {
      return { kind: "graph", vertices: [], more: 0 };
    }

    let itemType = "vertex";

    if (openKeys) {
      itemType = "unknown";
    } else if (keysType !== undefined) {
      itemType = await checker.typeToString(keysType);
    }

    return { kind: "graph", itemType };
  }

  const shown = properties.slice(0, itemLimit);
  const vertices: GraphVertex[] = [];

  for (const property of shown) {
    context.signal.throwIfAborted();
    const propertyType = await checker.getTypeOfSymbol(property);
    const { targets, moreTargets } = await parseGraphTargets(propertyType, checker, context);
    const vertex: GraphVertex = { name: property.name, targets };

    vertices.push(moreTargets > 0 ? { ...vertex, moreTargets } : vertex);
  }

  const more = properties.length - shown.length;

  return openKeys
    ? { kind: "graph", vertices, more, maybeMore: true }
    : { kind: "graph", vertices, more };
};

const parseList = async (
  argumentsList: readonly Type[],
  checker: Checker,
  context: ReadContext
): Promise<StructureModel | null> => {
  const [itemsType] = argumentsList;

  if (itemsType === undefined) {
    return null;
  }

  return { kind: "list", contents: await parseSequence(itemsType, checker, false, context) };
};

const parseOrderedSet = async (
  argumentsList: readonly Type[],
  checker: Checker,
  context: ReadContext
): Promise<StructureModel | null> => {
  const [itemType, valuesType, orderType] = argumentsList;

  if (itemType === undefined || valuesType === undefined || orderType === undefined) {
    return null;
  }

  const orderText = literalString(orderType);
  const order = orderText === undefined ? undefined : orderByDirection.get(orderText);

  if (order === undefined) {
    return null;
  }

  const contents = await parseSequence(valuesType, checker, false, context);

  return {
    kind: "ordered-set",
    order,
    contents: "items" in contents ? contents : { itemType: await checker.typeToString(itemType) },
  };
};

const parseTypedMap = async (
  argumentsList: readonly Type[],
  checker: Checker,
  context: ReadContext
): Promise<StructureModel | null> => {
  const [fieldsType, keysType] = argumentsList;

  if (fieldsType === undefined || fieldsType.isUnionType()) {
    return null;
  }

  context.signal.throwIfAborted();
  const properties = await fieldsType.getProperties();
  const openKeys = !(await isClosedKeySet(keysType));

  if (properties.length === 0) {
    const stringIndex = await fieldsType.getStringIndexType();

    if (stringIndex !== undefined) {
      return {
        kind: "typed-map",
        keyType: "string",
        itemType: await checker.typeToString(stringIndex),
      };
    }

    const numberIndex = await fieldsType.getNumberIndexType();

    if (numberIndex !== undefined) {
      return {
        kind: "typed-map",
        keyType: "number",
        itemType: await checker.typeToString(numberIndex),
      };
    }

    return isNeverType(keysType)
      ? { kind: "typed-map", entries: [], more: 0 }
      : { kind: "typed-map", keyType: "unknown", itemType: "unknown" };
  }

  const shown = properties.slice(0, itemLimit);
  const entries: { name: string; value: string }[] = [];

  for (const property of shown) {
    context.signal.throwIfAborted();
    const propertyType = await checker.getTypeOfSymbol(property);
    entries.push({
      name: property.name,
      value: await formatValueText(propertyType, checker, context),
    });
  }

  const more = properties.length - shown.length;

  return openKeys
    ? { kind: "typed-map", entries, more, maybeMore: true }
    : { kind: "typed-map", entries, more };
};

const stringLiteralValues = async (type: Type, context: ReadContext): Promise<string[]> => {
  if (type.isUnionType()) {
    const parts = await type.getTypes();
    const values: string[] = [];

    for (const part of parts) {
      context.signal.throwIfAborted();
      const value = literalString(part);

      if (value !== undefined) {
        values.push(value);
      }
    }

    return values;
  }

  const value = literalString(type);

  return value === undefined ? [] : [value];
};

const parseTrie = async (
  argumentsList: readonly Type[],
  checker: Checker,
  context: ReadContext
): Promise<StructureModel | null> => {
  const [wordsType, knownType] = argumentsList;

  if (wordsType === undefined || knownType === undefined) {
    return null;
  }

  const knownValues = await stringLiteralValues(knownType, context);
  const knownSet = new Set(knownValues);
  const shown = knownValues.toSorted().slice(0, itemLimit);
  const more = knownValues.length - shown.length;
  let mayAlsoHold: string | null = null;

  if (wordsType.isUnionType()) {
    const parts = await wordsType.getTypes();
    const literals: string[] = [];
    let allLiterals = true;

    for (const part of parts) {
      context.signal.throwIfAborted();
      const value = literalString(part);

      if (value === undefined) {
        allLiterals = false;
        break;
      }

      literals.push(value);
    }

    if (allLiterals) {
      const extra = literals.filter((value) => !knownSet.has(value)).toSorted();

      if (extra.length > 0) {
        mayAlsoHold = extra.map((value) => JSON.stringify(value)).join(", ");
      }
    } else {
      mayAlsoHold = await checker.typeToString(wordsType);
    }
  } else if (wordsType.isStringLiteralType()) {
    if (!knownSet.has(wordsType.value)) {
      mayAlsoHold = JSON.stringify(wordsType.value);
    }
  } else {
    const possibleText = await checker.typeToString(wordsType);

    if (possibleText !== "never") {
      mayAlsoHold = possibleText;
    }
  }

  if (mayAlsoHold === null) {
    return { kind: "trie", words: shown, more };
  }

  return { kind: "trie", words: shown, more, mayAlsoHold };
};

const parseBits = async (
  argumentsList: readonly Type[],
  checker: Checker,
  context: ReadContext
): Promise<StructureModel | null> => {
  const [wordType] = argumentsList;

  if (wordType === undefined) {
    return null;
  }

  const on: number[] = [];
  const unknown: number[] = [];

  if (wordType.isTupleType()) {
    const elements = await checker.getTypeArguments(wordType);

    for (const [index, element] of elements.entries()) {
      context.signal.throwIfAborted();

      if (element.isBooleanLiteralType()) {
        if (element.value) {
          on.push(index);
        }
      } else {
        unknown.push(index);
      }
    }
  } else {
    for (let index = 0; index < 32; index += 1) {
      unknown.push(index);
    }
  }

  return { kind: "bits", on, offCount: 32 - on.length - unknown.length, unknown };
};

const parseMutable = async (
  kind: "stack" | "queue",
  label: string,
  argumentsList: readonly Type[],
  checker: Checker
): Promise<StructureModel | null> => {
  const [itemType] = argumentsList;

  if (itemType === undefined) {
    return null;
  }

  return {
    kind,
    label,
    contents: { itemType: await checker.typeToString(itemType) },
  };
};

type MatrixExpression =
  | { readonly kind: "rows"; readonly values: readonly (readonly (number | undefined)[])[] }
  | { readonly kind: "zeros" }
  | { readonly kind: "unknown" }
  | { readonly kind: "transpose"; readonly source: MatrixExpression }
  | { readonly kind: "add"; readonly left: MatrixExpression; readonly right: MatrixExpression }
  | {
      readonly kind: "multiply";
      readonly inner: number;
      readonly left: MatrixExpression;
      readonly right: MatrixExpression;
    };

const isZerosArray = async (type: Type, checker: Checker): Promise<boolean> => {
  const innerType = await arrayElementType(type, checker);

  if (innerType === undefined) {
    return false;
  }

  const cellType = await arrayElementType(innerType, checker);

  return cellType !== undefined && literalNumber(cellType) === 0;
};

const parseMatrixOperation = async (
  operationType: Type,
  checker: Checker,
  context: ReadContext,
  seen: Map<number, MatrixExpression>
): Promise<MatrixExpression> => {
  context.signal.throwIfAborted();
  context.budget.spend();

  if (!operationType.isTupleType()) {
    return { kind: "unknown" };
  }

  const [operation, second, third, fourth] = await checker.getTypeArguments(operationType);
  const name = operation === undefined ? undefined : literalString(operation);

  if (name === "transpose" && second !== undefined) {
    return {
      kind: "transpose",
      source: await parseMatrixExpression(second, checker, context, seen),
    };
  }

  if (name === "add" && second !== undefined && third !== undefined) {
    return {
      kind: "add",
      left: await parseMatrixExpression(second, checker, context, seen),
      right: await parseMatrixExpression(third, checker, context, seen),
    };
  }

  if (name === "multiply" && second !== undefined && third !== undefined && fourth !== undefined) {
    const inner = literalNumber(second);

    if (inner !== undefined) {
      return {
        kind: "multiply",
        inner,
        left: await parseMatrixExpression(third, checker, context, seen),
        right: await parseMatrixExpression(fourth, checker, context, seen),
      };
    }
  }

  return { kind: "unknown" };
};

const formulaOperation = async (
  dataType: IntersectionType,
  checker: Checker
): Promise<Type | undefined> => {
  const parts = await dataType.getTypes();
  const propertyLists = await Promise.all(parts.map((part) => part.getProperties()));

  const expressionProperty = propertyLists
    .flat()
    .find((property) => isExpressionName(property.name));

  return expressionProperty === undefined
    ? undefined
    : await checker.getTypeOfSymbol(expressionProperty);
};

const parseMatrixValue = async (
  dataType: Type,
  checker: Checker,
  context: ReadContext,
  seen: Map<number, MatrixExpression>
): Promise<MatrixExpression> => {
  if (dataType.isIntersectionType()) {
    const operationType = await formulaOperation(dataType, checker);

    return operationType === undefined
      ? { kind: "unknown" }
      : await parseMatrixOperation(operationType, checker, context, seen);
  }

  if (dataType.isTupleType()) {
    const rows = await checker.getTypeArguments(dataType);
    const values: (number | undefined)[][] = [];

    for (const rowType of rows) {
      context.signal.throwIfAborted();
      context.budget.spend();

      if (!rowType.isTupleType()) {
        return { kind: "unknown" };
      }

      const cells = await checker.getTypeArguments(rowType);
      const row: (number | undefined)[] = [];

      for (const cellType of cells) {
        context.signal.throwIfAborted();
        context.budget.spend();
        row.push(literalNumber(cellType));
      }

      values.push(row);
    }

    return { kind: "rows", values };
  }

  return (await isZerosArray(dataType, checker)) ? { kind: "zeros" } : { kind: "unknown" };
};

const parseMatrixExpression = async (
  dataType: Type,
  checker: Checker,
  context: ReadContext,
  seen: Map<number, MatrixExpression>
): Promise<MatrixExpression> => {
  context.signal.throwIfAborted();
  const cached = seen.get(dataType.id);

  if (cached !== undefined) {
    return cached;
  }

  context.budget.spend();
  const expression = await parseMatrixValue(dataType, checker, context, seen);

  seen.set(dataType.id, expression);

  return expression;
};

const computeCell = (
  expression: MatrixExpression,
  row: number,
  column: number,
  evaluate: (expression: MatrixExpression, row: number, column: number) => number | undefined
): number | undefined => {
  if (expression.kind === "rows") {
    return expression.values[row]?.[column];
  }

  if (expression.kind === "zeros") {
    return 0;
  }

  if (expression.kind === "unknown") {
    return undefined;
  }

  if (expression.kind === "transpose") {
    return evaluate(expression.source, column, row);
  }

  if (expression.kind === "add") {
    const left = evaluate(expression.left, row, column);

    if (left === undefined) {
      return undefined;
    }

    const right = evaluate(expression.right, row, column);

    return right === undefined ? undefined : left + right;
  }

  let sum = 0;

  for (let innerIndex = 0; innerIndex < expression.inner; innerIndex += 1) {
    const left = evaluate(expression.left, row, innerIndex);
    const right = evaluate(expression.right, innerIndex, column);

    if (left === undefined || right === undefined) {
      return undefined;
    }

    sum += left * right;
  }

  return sum;
};

const evaluateCell = (
  expression: MatrixExpression,
  row: number,
  column: number,
  context: ReadContext,
  memo: Map<MatrixExpression, Map<string, number | undefined>>
): number | undefined => {
  const key = `${row},${column}`;
  const cached = memo.get(expression);

  if (cached?.has(key) === true) {
    return cached.get(key);
  }

  context.signal.throwIfAborted();
  context.budget.spend(expression.kind === "multiply" ? 1 + expression.inner : 1);

  const value = computeCell(expression, row, column, (child, childRow, childColumn) =>
    evaluateCell(child, childRow, childColumn, context, memo)
  );

  let entries = memo.get(expression);

  if (entries === undefined) {
    entries = new Map();
    memo.set(expression, entries);
  }

  entries.set(key, value);

  return value;
};

const formatMatrixNumber = (value: number): string => (Object.is(value, -0) ? "-0" : String(value));

const parseMatrix = async (
  argumentsList: readonly Type[],
  checker: Checker,
  context: ReadContext
): Promise<StructureModel | null> => {
  const [rowsType, colsType, dataType] = argumentsList;

  if (rowsType === undefined || colsType === undefined || dataType === undefined) {
    return null;
  }

  const rows = literalNumber(rowsType);
  const cols = literalNumber(colsType);

  try {
    const expression = await parseMatrixExpression(dataType, checker, context, new Map());

    if (rows !== undefined && cols !== undefined) {
      const shownRows = Math.min(rows, itemLimit);
      const shownCols = Math.min(cols, itemLimit);
      const memo = new Map<MatrixExpression, Map<string, number | undefined>>();

      const cells = Array.from({ length: shownRows }, (_rowValue, row) =>
        Array.from({ length: shownCols }, (_columnValue, column) => {
          const value = evaluateCell(expression, row, column, context, memo);

          return value === undefined ? "·" : formatMatrixNumber(value);
        })
      );

      return { kind: "matrix", rows, cols, cells };
    }

    if (rows === undefined && cols === undefined && expression.kind === "unknown") {
      return null;
    }

    return {
      kind: "matrix",
      rows: rows ?? null,
      cols: cols ?? null,
      itemType: expression.kind === "zeros" ? "0" : "number",
    };
  } catch (error) {
    if (!(error instanceof OverBudget)) {
      throw error;
    }

    return rows !== undefined && cols !== undefined
      ? { kind: "matrix", rows, cols, cells: null }
      : null;
  }
};

type Parser = (
  argumentsList: readonly Type[],
  checker: Checker,
  context: ReadContext
) => Promise<StructureModel | null>;

const parserByKind: Readonly<Record<ClassKind, Parser>> = {
  Stack: (argumentsList, checker, context) =>
    parseLinear("stack", argumentsList, checker, true, context),
  Queue: (argumentsList, checker, context) =>
    parseLinear("queue", argumentsList, checker, false, context),
  Heap: parseHeap,
  Graph: parseGraph,
  Matrix: parseMatrix,
  List: parseList,
  OrderedSet: parseOrderedSet,
  TypedMap: parseTypedMap,
  Trie: parseTrie,
  Bits: parseBits,
  MutableStack: (argumentsList, checker) =>
    parseMutable("stack", "MutableStack", argumentsList, checker),
  MutableQueue: (argumentsList, checker) =>
    parseMutable("queue", "MutableQueue", argumentsList, checker),
};

const isClassKind = (name: string): name is ClassKind => Object.hasOwn(parserByKind, name);

const typeglassClassKind = async (type: Type): Promise<ClassKind | undefined> => {
  if (type.isUnionType()) {
    return undefined;
  }

  const symbol = await type.getSymbol();

  if (symbol === undefined || !isClassKind(symbol.name)) {
    return undefined;
  }

  for (const declaration of symbol.declarations) {
    const node = await declaration.resolve();

    if (node !== undefined && isClassDeclaration(node)) {
      const fileName = node.getSourceFile().fileName.replaceAll("\\", "/");

      if (packageNameFor(fileName) === "typeglass") {
        return symbol.name;
      }
    }
  }

  return undefined;
};

const readModelFromType = async (
  type: Type,
  checker: Checker,
  context: ReadContext
): Promise<StructureModel | null> => {
  context.signal.throwIfAborted();
  const kind = await typeglassClassKind(type);

  if (kind === undefined || !type.isTypeReference()) {
    return null;
  }

  const argumentsList = await checker.getTypeArguments(type);

  return await parserByKind[kind](argumentsList, checker, context);
};

export const readModel = async (
  type: Type,
  checker: Checker,
  signal: AbortSignal,
  budget = new Budget()
): Promise<StructureModel | null> => {
  const context: ReadContext = { signal, budget, depth: 0 };

  return await readModelFromType(type, checker, context);
};
