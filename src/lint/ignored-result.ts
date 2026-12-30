import type { Context, ESTree, Rule } from "vite-plus/lint/plugins";

const classes = new Set(["Heap", "Matrix", "OrderedSet", "Queue", "Stack", "TypedMap"]);

/** Methods that only return something new. Calling one without using its result does nothing. */
const methods = new Set(
  "add delete dequeue difference enqueue intersection multiply pop push reverse set transpose tryDequeue tryPop union".split(
    " "
  )
);

const packagePattern = /^typeglass(?:\/|$)|\/src\/index$/u;

const creatorPattern =
  /^(?:add|delete|difference|empty|enqueue|from|intersection|multiply|of|push|reverse|set|transpose|union|zeros)$/u;

const variableOf = (context: Context, name: string, node: ESTree.Node) => {
  for (let scope = context.sourceCode.getScope(node); ; scope = scope.upper) {
    const variable = scope.set.get(name);

    if (variable !== undefined || scope.upper === null) {
      return variable;
    }
  }
};

/** Whether a name is imported from typeglass as a class that never changes. */
const isImportedClass = ({ imported, parent }: ESTree.ImportSpecifier): boolean =>
  parent.type === "ImportDeclaration" &&
  packagePattern.test(parent.source.value) &&
  imported.type === "Identifier" &&
  classes.has(imported.name);

/** Whether this file alone proves that an expression is a collection that never changes. */
const isPersistent = (context: Context, node: ESTree.Node): boolean => {
  if (node.type === "Identifier") {
    const definition = variableOf(context, node.name, node)?.defs[0]?.node;

    return definition?.type === "ImportSpecifier"
      ? isImportedClass(definition)
      : definition?.type === "VariableDeclarator" &&
          definition.id.type === "Identifier" &&
          definition.parent.type === "VariableDeclaration" &&
          definition.parent.kind === "const" &&
          definition.init?.type === "CallExpression" &&
          isPersistent(context, definition.init);
  }

  // `Stack.of(...)` creates a collection, and `stack.push(...)` returns one. `pop` returns a pair.
  return (
    node.type === "CallExpression" &&
    node.callee.type === "MemberExpression" &&
    node.callee.property.type === "Identifier" &&
    creatorPattern.test(node.callee.property.name) &&
    isPersistent(context, node.callee.object)
  );
};

export const noIgnoredResult: Rule = {
  create: (context) => ({
    ExpressionStatement({ expression }) {
      if (
        expression.type === "CallExpression" &&
        expression.callee.type === "MemberExpression" &&
        expression.callee.property.type === "Identifier" &&
        methods.has(expression.callee.property.name) &&
        isPersistent(context, expression.callee.object)
      ) {
        context.report({
          message: `This collection never changes. Use the result of ${expression.callee.property.name}().`,
          node: expression,
        });
      }
    },
  }),
};
