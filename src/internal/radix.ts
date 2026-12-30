import { read } from "./array";

interface RadixLeaf<Value> {
  readonly kind: "leaf";
  readonly items: readonly Value[];
}

interface RadixInner<Value> {
  readonly kind: "inner";
  readonly children: readonly RadixNode<Value>[];
}

export type RadixNode<Value> = RadixLeaf<Value> | RadixInner<Value>;

export interface RadixTree<Value> {
  readonly root: RadixNode<Value>;
  readonly width: number;
}

/** Build a dense 32-way radix tree over `values` in O(n) time and space. */
export const buildRadix = <Value>(values: readonly Value[]): RadixTree<Value> => {
  const leaves: RadixNode<Value>[] = [];

  for (let start = 0; start < values.length; start += 32) {
    leaves.push({ kind: "leaf", items: values.slice(start, start + 32) });
  }

  if (leaves.length === 0) {
    leaves.push({ kind: "leaf", items: [] });
  }

  let level: RadixNode<Value>[] = leaves;
  let width = 1;

  while (level.length > 1) {
    const parents: RadixNode<Value>[] = [];

    for (let start = 0; start < level.length; start += 32) {
      parents.push({ kind: "inner", children: level.slice(start, start + 32) });
    }

    level = parents;
    width *= 32;
  }

  return { root: read(level, 0), width };
};

/** The leaf that holds a slot. */
export const readLeaf = <Value>(tree: RadixTree<Value>, slot: number): readonly Value[] => {
  let node = tree.root;
  let span = tree.width;

  while (node.kind === "inner") {
    node = read(node.children, Math.floor(slot / span) % 32);
    span /= 32;
  }

  return node.items;
};

/** Read an occupied slot. */
export const readRadix = <Value>(tree: RadixTree<Value>, slot: number): Value =>
  read(readLeaf(tree, slot), slot % 32);

const setNode = <Value>(
  node: RadixNode<Value> | undefined,
  width: number,
  slot: number,
  value: Value
): RadixNode<Value> => {
  if (node?.kind === "leaf") {
    const items = [...node.items];
    items[Math.floor(slot / width) % 32] = value;

    return { kind: "leaf", items };
  }

  if (width === 1) {
    const items: Value[] = [];
    items[Math.floor(slot / width) % 32] = value;

    return { kind: "leaf", items };
  }

  const children = node === undefined ? [] : [...node.children];
  const index = Math.floor(slot / width) % 32;
  children[index] = setNode(children[index], width / 32, slot, value);

  return { kind: "inner", children };
};

/** Replace one occupied slot, copying only the root-to-leaf path in O(log n) time. */
export const setRadix = <Value>(
  tree: RadixTree<Value>,
  slot: number,
  value: Value
): RadixTree<Value> => ({
  root: setNode(tree.root, tree.width, slot, value),
  width: tree.width,
});

/** Append a slot, growing the root by one level when the current capacity is full. */
export const appendRadix = <Value>(
  tree: RadixTree<Value>,
  slot: number,
  value: Value
): RadixTree<Value> => {
  const grownWidth = tree.width * 32;

  if (slot >= grownWidth) {
    const root: RadixNode<Value> = { kind: "inner", children: [tree.root] };

    return { root: setNode(root, grownWidth, slot, value), width: grownWidth };
  }

  return setRadix(tree, slot, value);
};

const appendLeafTo = <Value>(
  node: RadixNode<Value> | undefined,
  width: number,
  slot: number,
  leaf: RadixLeaf<Value>
): RadixNode<Value> => {
  if (width === 1) {
    return leaf;
  }

  const children = node?.kind === "inner" ? [...node.children] : [];
  const index = Math.floor(slot / width) % 32;
  children[index] = appendLeafTo(children[index], width / 32, slot, leaf);

  return { kind: "inner", children };
};

/** Add 32 values after the first `count`, a multiple of 32. Copies one path. */
export const appendLeaf = <Value>(
  tree: RadixTree<Value>,
  count: number,
  items: readonly Value[]
): RadixTree<Value> => {
  const leaf: RadixLeaf<Value> = { kind: "leaf", items };

  if (count < tree.width * 32) {
    return { root: appendLeafTo(tree.root, tree.width, count, leaf), width: tree.width };
  }

  const root: RadixNode<Value> = { kind: "inner", children: [tree.root] };
  const width = tree.width * 32;

  return { root: appendLeafTo(root, width, count, leaf), width };
};

const truncate = <Value>(
  node: RadixNode<Value>,
  width: number,
  count: number
): RadixNode<Value> => {
  if (node.kind === "leaf") {
    return node;
  }

  const last = Math.ceil(count / width) - 1;
  const children = node.children.slice(0, last + 1);
  children[last] = truncate(read(children, last), width / 32, count - last * width);

  return { kind: "inner", children };
};

/** Keep only the first `count` values, a multiple of 32, so that the others can be freed. */
export const truncateRadix = <Value>(tree: RadixTree<Value>, count: number): RadixTree<Value> => {
  if (count === 0) {
    return buildRadix<Value>([]);
  }

  let { root, width } = tree;

  while (root.kind === "inner" && count <= width) {
    root = read(root.children, 0);
    width /= 32;
  }

  return { root: truncate(root, width, count), width };
};

/**
 * Yield the first `count` slots in order. Traversal is iterative, so each item costs O(1) time
 * after the first O(log n) step, and the stack holds only tree nodes.
 */
export const iterateRadix = function* <Value>(
  tree: RadixTree<Value>,
  count: number
): IterableIterator<Value, undefined, unknown> {
  if (count <= 0) {
    return;
  }

  const nodes: RadixNode<Value>[] = [tree.root];
  let yielded = 0;

  while (nodes.length > 0 && yielded < count) {
    const node = nodes.pop();

    if (node === undefined) {
      return;
    }

    if (node.kind === "leaf") {
      for (const item of node.items) {
        if (yielded >= count) {
          return;
        }

        yield item;
        yielded += 1;
      }
    } else {
      for (let index = node.children.length - 1; index >= 0; index -= 1) {
        const child = node.children[index];

        if (child !== undefined) {
          nodes.push(child);
        }
      }
    }
  }
};
