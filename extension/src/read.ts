import type { Checker, IntersectionType, Type } from "typescript/async";

import type { GraphVertex, HeapOrder, Item, StructureModel } from "./draw";

const classDeclarationKind = 264;
const itemLimit = 8;
const multiplicationLimit = 100_000;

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

interface ClassInfo {
  readonly kind: ClassKind;
  readonly directory: "persistent" | "mutable";
  readonly sourceFile: string;
  readonly packageFile: string;
}

const persistentClass = (kind: ClassKind, file: string): ClassInfo => ({
  kind,
  directory: "persistent",
  sourceFile: `${file}.ts`,
  packageFile: `${file}.d.ts`,
});

const mutableClass = (kind: ClassKind, source: string, packageName: string): ClassInfo => ({
  kind,
  directory: "mutable",
  sourceFile: `${source}.ts`,
  packageFile: `${packageName}.d.ts`,
});

const classInfoByName = new Map<string, ClassInfo>([
  ["Stack", persistentClass("Stack", "stack")],
  ["Queue", persistentClass("Queue", "queue")],
  ["Heap", persistentClass("Heap", "heap")],
  ["Graph", persistentClass("Graph", "graph")],
  ["Matrix", persistentClass("Matrix", "matrix")],
  ["List", persistentClass("List", "list")],
  ["OrderedSet", persistentClass("OrderedSet", "ordered-set")],
  ["TypedMap", persistentClass("TypedMap", "typed-map")],
  ["Trie", persistentClass("Trie", "trie")],
  ["Bits", persistentClass("Bits", "bits")],
  ["MutableStack", mutableClass("MutableStack", "stack", "mutable-stack")],
  ["MutableQueue", mutableClass("MutableQueue", "queue", "mutable-queue")],
]);

const orderByDirection = new Map<string, HeapOrder>([
  ["ascending", "smallest"],
  ["descending", "largest"],
]);

const quoteString = (value: string): string =>
  `"${value
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("\n", "\\n")
    .replaceAll("\r", "\\r")
    .replaceAll("\t", "\\t")}"`;

const literalText = (type: Type): string | undefined => {
  if (type.isStringLiteralType()) {
    return quoteString(type.value);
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

  return undefined;
};

const literalString = (type: Type): string | undefined =>
  type.isStringLiteralType() ? type.value : undefined;

const literalNumber = (type: Type): number | undefined =>
  type.isNumberLiteralType() ? type.value : undefined;

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const formatValueText = async (type: Type, checker: Checker): Promise<string> => {
  const literal = literalText(type);

  if (literal !== undefined) {
    return literal;
  }

  return await checker.typeToString(type);
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const typeglassClassInfo = async (type: Type): Promise<ClassInfo | undefined> => {
  if (type.isUnionType()) {
    return undefined;
  }

  const symbol = await type.getSymbol();

  if (symbol === undefined) {
    return undefined;
  }

  const info = classInfoByName.get(symbol.name);

  if (info === undefined) {
    return undefined;
  }

  for (const declaration of symbol.declarations) {
    // oxlint-disable-next-line no-await-in-loop -- The TypeScript preview API returns promises.
    const node = await declaration.resolve();

    // oxlint-disable-next-line typescript/no-unsafe-enum-comparison -- ClassDeclaration is the preview API's numeric SyntaxKind.
    const isClassDeclaration = node?.kind === classDeclarationKind;

    if (isClassDeclaration) {
      const parts = node.getSourceFile().fileName.replaceAll("\\", "/").toLowerCase().split("/");
      const baseName = parts.at(-1) ?? "";

      const matches =
        (parts.at(-3) === "src" &&
          parts.at(-2) === info.directory &&
          baseName === info.sourceFile) ||
        (parts.includes("typeglass") &&
          (parts.includes("dist") || parts.includes("src")) &&
          (baseName === info.packageFile || baseName === info.sourceFile));

      if (matches) {
        return info;
      }
    }
  }

  return undefined;
};

type SequenceContent =
  | { readonly items: readonly Item[]; readonly more: number }
  | { readonly itemType: string };

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const arrayElementType = async (type: Type, checker: Checker): Promise<Type | undefined> => {
  if (!type.isTypeReference()) {
    return undefined;
  }

  const symbol = await type.getSymbol();

  if (symbol?.name !== "ReadonlyArray" && symbol?.name !== "Array") {
    return undefined;
  }

  const [elementType] = await checker.getTypeArguments(type);

  return elementType;
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const sequenceItemTypeText = async (itemsType: Type, checker: Checker): Promise<string> => {
  if (itemsType.isTupleType()) {
    const elements = await checker.getTypeArguments(itemsType);
    // oxlint-disable-next-line typescript/promise-function-async -- The TypeScript preview API returns promises.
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

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const parseSequence = async (
  itemsType: Type,
  checker: Checker,
  keepLast: boolean
): Promise<SequenceContent> => {
  if (itemsType.isTupleType()) {
    const { elementFlags } = await itemsType.getTarget();

    // oxlint-disable-next-line typescript/no-unsafe-enum-comparison -- ElementFlags.Required is 1 in the preview API.
    if (elementFlags.every((flag) => flag === 1)) {
      const elements = await checker.getTypeArguments(itemsType);
      const total = elements.length;

      const shown = keepLast
        ? elements.slice(Math.max(0, total - itemLimit))
        : elements.slice(0, itemLimit);

      // oxlint-disable-next-line typescript/promise-function-async -- The TypeScript preview API returns promises.
      const texts = await Promise.all(shown.map((element) => formatValueText(element, checker)));

      return { items: texts.map((text) => ({ text })), more: total - shown.length };
    }
  }

  return { itemType: await sequenceItemTypeText(itemsType, checker) };
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const parseLinear = async (
  kind: "stack" | "queue",
  argumentsList: readonly Type[],
  checker: Checker,
  keepLast: boolean
): Promise<StructureModel | null> => {
  const [itemsType] = argumentsList;

  if (itemsType === undefined) {
    return null;
  }

  const content = await parseSequence(itemsType, checker, keepLast);

  if ("itemType" in content) {
    return kind === "stack"
      ? { kind: "stack", itemType: content.itemType }
      : { kind: "queue", itemType: content.itemType };
  }

  return kind === "stack"
    ? { kind: "stack", items: content.items, more: content.more }
    : { kind: "queue", items: content.items, more: content.more };
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const parseHeap = async (
  argumentsList: readonly Type[],
  checker: Checker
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

  const content = await parseSequence(valuesType, checker, false);

  return "items" in content && content.items.length > 0
    ? { kind: "heap", order, items: content.items, more: content.more }
    : null;
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const parseGraphTargets = async (type: Type, checker: Checker): Promise<readonly string[]> => {
  if (!type.isTupleType()) {
    return [];
  }

  const elements = await checker.getTypeArguments(type);
  const targets: string[] = [];

  for (const element of elements) {
    const literal = literalString(element);
    // oxlint-disable-next-line no-await-in-loop -- The TypeScript preview API returns promises.
    targets.push(literal ?? (await checker.typeToString(element)));
  }

  return targets;
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const parseGraph = async (
  argumentsList: readonly Type[],
  checker: Checker
): Promise<StructureModel | null> => {
  const [adjacencyType, keysType] = argumentsList;

  if (adjacencyType === undefined || adjacencyType.isUnionType()) {
    return null;
  }

  const properties = await adjacencyType.getProperties();

  if (properties.length === 0) {
    return {
      kind: "graph",
      itemType: keysType === undefined ? "vertex" : await checker.typeToString(keysType),
    };
  }

  const shown = properties.slice(0, itemLimit);
  const vertices: GraphVertex[] = [];

  for (const property of shown) {
    // oxlint-disable-next-line no-await-in-loop -- The TypeScript preview API returns promises.
    const propertyType = await checker.getTypeOfSymbol(property);
    // oxlint-disable-next-line no-await-in-loop -- The TypeScript preview API returns promises.
    const targets = await parseGraphTargets(propertyType, checker);
    vertices.push({ name: property.name, targets });
  }

  return { kind: "graph", vertices, more: properties.length - shown.length };
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const parseList = async (
  argumentsList: readonly Type[],
  checker: Checker
): Promise<StructureModel | null> => {
  const [itemsType] = argumentsList;

  if (itemsType === undefined) {
    return null;
  }

  const content = await parseSequence(itemsType, checker, false);

  return "itemType" in content
    ? { kind: "list", itemType: content.itemType }
    : { kind: "list", items: content.items, more: content.more };
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const parseOrderedSet = async (
  argumentsList: readonly Type[],
  checker: Checker
): Promise<StructureModel | null> => {
  const [itemTypeArgument, valuesType, orderType] = argumentsList;

  if (itemTypeArgument === undefined || valuesType === undefined || orderType === undefined) {
    return null;
  }

  const orderText = literalString(orderType);
  const order = orderText === undefined ? undefined : orderByDirection.get(orderText);

  if (order === undefined) {
    return null;
  }

  const content = await parseSequence(valuesType, checker, false);

  return "itemType" in content
    ? { kind: "ordered-set", order, itemType: await checker.typeToString(itemTypeArgument) }
    : { kind: "ordered-set", order, items: content.items, more: content.more };
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const parseTypedMap = async (
  argumentsList: readonly Type[],
  checker: Checker
): Promise<StructureModel | null> => {
  const [fieldsType] = argumentsList;

  if (fieldsType === undefined || fieldsType.isUnionType()) {
    return null;
  }

  const properties = await fieldsType.getProperties();

  if (properties.length === 0) {
    return { kind: "typed-map", entries: [], more: 0 };
  }

  const shown = properties.slice(0, itemLimit);
  const entries: { name: string; value: string }[] = [];

  for (const property of shown) {
    // oxlint-disable-next-line no-await-in-loop -- The TypeScript preview API returns promises.
    const propertyType = await checker.getTypeOfSymbol(property);
    // oxlint-disable-next-line no-await-in-loop -- The TypeScript preview API returns promises.
    entries.push({ name: property.name, value: await formatValueText(propertyType, checker) });
  }

  return { kind: "typed-map", entries, more: properties.length - shown.length };
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const stringLiteralValues = async (type: Type): Promise<string[]> => {
  if (type.isUnionType()) {
    const parts = await type.getTypes();
    const values: string[] = [];

    for (const part of parts) {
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

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const parseTrie = async (
  argumentsList: readonly Type[],
  checker: Checker
): Promise<StructureModel | null> => {
  const [wordsType, knownType] = argumentsList;

  if (wordsType === undefined || knownType === undefined) {
    return null;
  }

  const known = await stringLiteralValues(knownType);
  const shown = known.toSorted().slice(0, itemLimit);
  const more = known.length - shown.length;
  let mayAlsoHold: string | null = null;

  if (wordsType.isUnionType()) {
    const parts = await wordsType.getTypes();
    const literals: string[] = [];
    let allLiterals = true;

    for (const part of parts) {
      const value = literalString(part);

      if (value === undefined) {
        allLiterals = false;
        break;
      }

      literals.push(value);
    }

    if (allLiterals) {
      const extra = literals.filter((value) => !known.includes(value)).toSorted();

      if (extra.length > 0) {
        mayAlsoHold = extra.map(quoteString).join(", ");
      }
    } else {
      mayAlsoHold = await checker.typeToString(wordsType);
    }
  } else if (wordsType.isStringLiteralType()) {
    if (!known.includes(wordsType.value)) {
      mayAlsoHold = quoteString(wordsType.value);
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

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const parseBits = async (
  argumentsList: readonly Type[],
  checker: Checker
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

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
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

  const itemTypeText = await checker.typeToString(itemType);

  return kind === "stack"
    ? { kind: "stack", label, itemType: itemTypeText }
    : { kind: "queue", label, itemType: itemTypeText };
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

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const isZerosArray = async (type: Type, checker: Checker): Promise<boolean> => {
  const innerType = await arrayElementType(type, checker);

  if (innerType === undefined) {
    return false;
  }

  const cellType = await arrayElementType(innerType, checker);

  return cellType !== undefined && literalNumber(cellType) === 0;
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const parseMatrixOperation = async (
  operationType: Type,
  checker: Checker
): Promise<MatrixExpression> => {
  if (!operationType.isTupleType()) {
    return { kind: "unknown" };
  }

  const [operation, second, third, fourth] = await checker.getTypeArguments(operationType);
  const name = operation === undefined ? undefined : literalString(operation);

  if (name === "transpose" && second !== undefined) {
    return { kind: "transpose", source: await parseMatrixExpression(second, checker) };
  }

  if (name === "add" && second !== undefined && third !== undefined) {
    return {
      kind: "add",
      left: await parseMatrixExpression(second, checker),
      right: await parseMatrixExpression(third, checker),
    };
  }

  if (name === "multiply" && second !== undefined && third !== undefined && fourth !== undefined) {
    const inner = literalNumber(second);

    if (inner !== undefined) {
      return {
        kind: "multiply",
        inner,
        left: await parseMatrixExpression(third, checker),
        right: await parseMatrixExpression(fourth, checker),
      };
    }
  }

  return { kind: "unknown" };
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const formulaOperation = async (
  dataType: IntersectionType,
  checker: Checker
): Promise<Type | undefined> => {
  const parts = await dataType.getTypes();
  // oxlint-disable-next-line typescript/promise-function-async -- The TypeScript preview API returns promises.
  const propertyLists = await Promise.all(parts.map((part) => part.getProperties()));

  const expressionProperty = propertyLists
    .flat()
    .find((property) => property.name.startsWith("__@expression@"));

  return expressionProperty === undefined
    ? undefined
    : await checker.getTypeOfSymbol(expressionProperty);
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const parseMatrixExpression = async (
  dataType: Type,
  checker: Checker
): Promise<MatrixExpression> => {
  if (dataType.isIntersectionType()) {
    const operationType = await formulaOperation(dataType, checker);

    return operationType === undefined
      ? { kind: "unknown" }
      : await parseMatrixOperation(operationType, checker);
  }

  if (dataType.isTupleType()) {
    const rows = await checker.getTypeArguments(dataType);
    const values: (number | undefined)[][] = [];

    for (const rowType of rows) {
      if (!rowType.isTupleType()) {
        return { kind: "unknown" };
      }

      // oxlint-disable-next-line no-await-in-loop -- The TypeScript preview API returns promises.
      const cells = await checker.getTypeArguments(rowType);
      values.push(cells.map((cellType) => literalNumber(cellType)));
    }

    return { kind: "rows", values };
  }

  return (await isZerosArray(dataType, checker)) ? { kind: "zeros" } : { kind: "unknown" };
};

const expressionCost = (expression: MatrixExpression): number => {
  if (expression.kind === "transpose") {
    return expressionCost(expression.source);
  }

  if (expression.kind === "add") {
    return expressionCost(expression.left) + expressionCost(expression.right);
  }

  if (expression.kind === "multiply") {
    return (
      expression.inner * (expressionCost(expression.left) + expressionCost(expression.right) + 1)
    );
  }

  return 0;
};

const evaluateCell = (
  expression: MatrixExpression,
  row: number,
  column: number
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
    return evaluateCell(expression.source, column, row);
  }

  if (expression.kind === "add") {
    const left = evaluateCell(expression.left, row, column);

    if (left === undefined) {
      return undefined;
    }

    const right = evaluateCell(expression.right, row, column);

    return right === undefined ? undefined : left + right;
  }

  let sum = 0;

  for (let innerIndex = 0; innerIndex < expression.inner; innerIndex += 1) {
    const left = evaluateCell(expression.left, row, innerIndex);
    const right = evaluateCell(expression.right, innerIndex, column);

    if (left === undefined || right === undefined) {
      return undefined;
    }

    sum += left * right;
  }

  return sum;
};

const formatMatrixNumber = (value: number): string => (Object.is(value, -0) ? "-0" : String(value));

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const parseMatrix = async (
  argumentsList: readonly Type[],
  checker: Checker
): Promise<StructureModel | null> => {
  const [rowsType, colsType, dataType] = argumentsList;

  if (rowsType === undefined || colsType === undefined || dataType === undefined) {
    return null;
  }

  const rows = literalNumber(rowsType);
  const cols = literalNumber(colsType);
  const expression = await parseMatrixExpression(dataType, checker);

  if (rows === undefined || cols === undefined) {
    if (rows === undefined && cols === undefined && expression.kind === "unknown") {
      return null;
    }

    return {
      kind: "matrix",
      rows: rows ?? null,
      cols: cols ?? null,
      itemType: expression.kind === "zeros" ? "0" : "number",
    };
  }

  const totalCost = rows * cols * expressionCost(expression);

  if (!Number.isFinite(totalCost) || totalCost > multiplicationLimit) {
    return { kind: "matrix", rows, cols, sizeOnly: true };
  }

  const shownRows = Math.min(rows, itemLimit);
  const shownCols = Math.min(cols, itemLimit);

  const cells = Array.from({ length: shownRows }, (_rowValue, row) =>
    Array.from({ length: shownCols }, (_columnValue, column) => {
      const value = evaluateCell(expression, row, column);

      return value === undefined ? "·" : formatMatrixNumber(value);
    })
  );

  return { kind: "matrix", rows, cols, cells };
};

type Parser = (argumentsList: readonly Type[], checker: Checker) => Promise<StructureModel | null>;

const parserByKind: Readonly<Record<ClassKind, Parser>> = {
  // oxlint-disable-next-line typescript/promise-function-async -- The TypeScript preview API returns promises.
  Stack: (argumentsList, checker) => parseLinear("stack", argumentsList, checker, true),
  // oxlint-disable-next-line typescript/promise-function-async -- The TypeScript preview API returns promises.
  Queue: (argumentsList, checker) => parseLinear("queue", argumentsList, checker, false),
  Heap: parseHeap,
  Graph: parseGraph,
  Matrix: parseMatrix,
  List: parseList,
  OrderedSet: parseOrderedSet,
  TypedMap: parseTypedMap,
  Trie: parseTrie,
  Bits: parseBits,
  // oxlint-disable-next-line typescript/promise-function-async -- The TypeScript preview API returns promises.
  MutableStack: (argumentsList, checker) =>
    parseMutable("stack", "MutableStack", argumentsList, checker),
  // oxlint-disable-next-line typescript/promise-function-async -- The TypeScript preview API returns promises.
  MutableQueue: (argumentsList, checker) =>
    parseMutable("queue", "MutableQueue", argumentsList, checker),
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
export const readModel = async (type: Type, checker: Checker): Promise<StructureModel | null> => {
  const info = await typeglassClassInfo(type);

  if (info === undefined || !type.isTypeReference()) {
    return null;
  }

  const argumentsList = await checker.getTypeArguments(type);

  return await parserByKind[info.kind](argumentsList, checker);
};
