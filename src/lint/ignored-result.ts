import type { Context, ESTree, Rule } from "vite-plus/lint/plugins";

export interface PersistentMethods {
  readonly Bits: readonly string[];
  readonly Dictionary: readonly string[];
  readonly Graph: readonly string[];
  readonly Heap: readonly string[];
  readonly KdTree: readonly string[];
  readonly List: readonly string[];
  readonly Matrix: readonly string[];
  readonly OrderedSet: readonly string[];
  readonly Queue: readonly string[];
  readonly Rope: readonly string[];
  readonly SparseTable: readonly string[];
  readonly Stack: readonly string[];
  readonly SuffixArray: readonly string[];
  readonly Trie: readonly string[];
  readonly TypedMap: readonly string[];
  readonly WordMatcher: readonly string[];
}

/**
 * Instance methods that produce a new persistent collection, directly or in a tuple.
 * The rule reports calls whose result is ignored.
 */
export const persistentMethods: PersistentMethods = {
  Bits: [
    "complement",
    "difference",
    "intersection",
    "symmetricDifference",
    "toggle",
    "union",
    "without",
    "with",
  ],
  Dictionary: ["delete", "merge", "set", "update"],
  Graph: [],
  Heap: ["pop", "push", "tryPop"],
  KdTree: [],
  List: ["concat", "pop", "push", "slice", "tryPop", "with"],
  Matrix: ["add", "multiply", "transpose"],
  OrderedSet: ["add", "delete", "difference", "intersection", "union"],
  Queue: ["dequeue", "enqueue", "reverse", "tryDequeue"],
  Rope: ["concat", "delete", "insert", "replace", "slice"],
  SparseTable: [],
  Stack: ["pop", "push", "reverse", "tryPop"],
  SuffixArray: [],
  Trie: [],
  TypedMap: ["delete", "set"],
  WordMatcher: [],
};

type PersistentClassName = keyof PersistentMethods;

const factories = new Set(["empty", "from", "full", "of", "zeros"]);

const isPersistentClass = (name: string): name is PersistentClassName =>
  Object.hasOwn(persistentMethods, name);

const packagePattern = /^typeglass(?:\/|$)|\/src\/index$/u;

const variableOf = (context: Context, name: string, node: ESTree.Node) => {
  for (let scope = context.sourceCode.getScope(node); ; scope = scope.upper) {
    const variable = scope.set.get(name);

    if (variable !== undefined || scope.upper === null) {
      return variable;
    }
  }
};

/** The persistent class name imported by an identifier, if any. */
const importedClassName = (
  context: Context,
  node: ESTree.Node
): PersistentClassName | undefined => {
  if (node.type !== "Identifier") {
    return undefined;
  }

  const definition = variableOf(context, node.name, node)?.defs[0]?.node;

  if (definition?.type !== "ImportSpecifier") {
    return undefined;
  }

  const { imported, parent } = definition;

  return parent.type === "ImportDeclaration" &&
    packagePattern.test(parent.source.value) &&
    imported.type === "Identifier" &&
    isPersistentClass(imported.name)
    ? imported.name
    : undefined;
};

/** The persistent class of an expression that this file can prove immutable. */
const persistentClassOf = (
  context: Context,
  node: ESTree.Node
): PersistentClassName | undefined => {
  if (node.type === "Identifier") {
    const imported = importedClassName(context, node);

    if (imported !== undefined) {
      return imported;
    }

    const definition = variableOf(context, node.name, node)?.defs[0]?.node;

    return definition?.type === "VariableDeclarator" &&
      definition.id.type === "Identifier" &&
      definition.parent.type === "VariableDeclaration" &&
      definition.parent.kind === "const" &&
      definition.init?.type === "CallExpression"
      ? persistentClassOf(context, definition.init)
      : undefined;
  }

  if (
    node.type !== "CallExpression" ||
    node.callee.type !== "MemberExpression" ||
    node.callee.property.type !== "Identifier"
  ) {
    return undefined;
  }

  const method = node.callee.property.name;

  if (factories.has(method)) {
    return importedClassName(context, node.callee.object);
  }

  const receiver = persistentClassOf(context, node.callee.object);

  return receiver !== undefined && persistentMethods[receiver].includes(method)
    ? receiver
    : undefined;
};

export const noIgnoredResult: Rule = {
  create: (context) => ({
    ExpressionStatement({ expression }) {
      if (
        expression.type !== "CallExpression" ||
        expression.callee.type !== "MemberExpression" ||
        expression.callee.property.type !== "Identifier"
      ) {
        return;
      }

      const method = expression.callee.property.name;
      const receiver = persistentClassOf(context, expression.callee.object);

      if (receiver !== undefined && persistentMethods[receiver].includes(method)) {
        context.report({
          message: `This collection never changes. Use the result of ${method}().`,
          node: expression,
        });
      }
    },
  }),
};
