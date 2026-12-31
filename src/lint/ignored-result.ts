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

const definitionOf = (
  context: Context,
  name: string,
  node: ESTree.Node
): ESTree.Node | undefined => {
  for (let scope = context.sourceCode.getScope(node); ; scope = scope.upper) {
    const variable = scope.set.get(name);

    if (variable !== undefined || scope.upper === null) {
      return variable?.defs[0]?.node;
    }
  }
};

/** The declared property name of a member access, when its key is fully static. */
const propertyName = (node: ESTree.MemberExpression): string | undefined => {
  const { property } = node;

  if (node.computed) {
    if ("value" in property && typeof property.value === "string") {
      return property.value;
    }

    return "quasis" in property && property.expressions.length === 0
      ? (property.quasis[0]?.value.cooked ?? undefined)
      : undefined;
  }

  return property.type === "Identifier" ? property.name : undefined;
};

const isPackage = (node: ESTree.Node | null): node is ESTree.ImportDeclaration =>
  node?.type === "ImportDeclaration" && packagePattern.test(node.source.value);

/** The persistent class named directly or through a namespace import, if any. */
const importedClass = (context: Context, node: ESTree.Node): PersistentClassName | undefined => {
  if (node.type === "MemberExpression") {
    const name = propertyName(node);

    if (name === undefined || !isPersistentClass(name) || node.object.type !== "Identifier") {
      return undefined;
    }

    const definition = definitionOf(context, node.object.name, node.object);

    return definition?.type === "ImportNamespaceSpecifier" && isPackage(definition.parent)
      ? name
      : undefined;
  }

  if (node.type !== "Identifier") {
    return undefined;
  }

  const definition = definitionOf(context, node.name, node);

  if (definition?.type !== "ImportSpecifier" || !isPackage(definition.parent)) {
    return undefined;
  }

  const { imported } = definition;

  return imported.type === "Identifier" && isPersistentClass(imported.name)
    ? imported.name
    : undefined;
};

const aliasInitializer = (
  context: Context,
  name: string,
  node: ESTree.Node,
  seen: Set<ESTree.Node>
): ESTree.Expression | undefined => {
  const definition = definitionOf(context, name, node);

  if (
    definition?.type !== "VariableDeclarator" ||
    definition.id.type !== "Identifier" ||
    !("kind" in definition.parent) ||
    definition.parent.kind !== "const" ||
    definition.init === null ||
    seen.has(definition)
  ) {
    return undefined;
  }

  seen.add(definition);

  return definition.init;
};

/** The persistent class of an expression that this file can prove immutable. */
const classOf = (
  context: Context,
  node: ESTree.Node,
  seen: Set<ESTree.Node> = new Set<ESTree.Node>()
): PersistentClassName | undefined => {
  if (node.type === "Identifier") {
    const init = aliasInitializer(context, node.name, node, seen);

    return init === undefined ? undefined : classOf(context, init, seen);
  }

  if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression") {
    return undefined;
  }

  const method = propertyName(node.callee);

  if (method === undefined) {
    return undefined;
  }

  if (factories.has(method)) {
    return importedClass(context, node.callee.object);
  }

  const receiver = classOf(context, node.callee.object, seen);

  return receiver !== undefined && persistentMethods[receiver].includes(method)
    ? receiver
    : undefined;
};

export const noIgnoredResult: Rule = {
  create: (context) => ({
    ExpressionStatement({ expression }) {
      if (expression.type === "CallExpression" && expression.callee.type === "MemberExpression") {
        const method = propertyName(expression.callee);
        const receiver = classOf(context, expression.callee.object);

        if (
          method !== undefined &&
          receiver !== undefined &&
          persistentMethods[receiver].includes(method)
        ) {
          context.report({
            message: `This collection never changes. Use the result of ${method}().`,
            node: expression,
          });
        }
      }
    },
  }),
};
