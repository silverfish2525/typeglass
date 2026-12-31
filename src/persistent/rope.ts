import { read } from "../internal/array";

const MAX_LEAF = 1024;

interface Leaf {
  readonly text: string;
  readonly length: number;
  readonly lines: number;
}

interface Branch {
  readonly left: RopeNode;
  readonly right: RopeNode;
  readonly length: number;
  readonly lines: number;
  readonly height: number;
}

type RopeNode = Leaf | Branch;

const isLeaf = (node: RopeNode): node is Leaf => "text" in node;

const countNewlines = (text: string, end = text.length): number => {
  let count = 0;
  let from = 0;

  while (from < end) {
    const position = text.indexOf("\n", from);

    if (position === -1 || position >= end) {
      break;
    }

    count += 1;
    from = position + 1;
  }

  return count;
};

const leaf = (text: string): Leaf => ({ text, length: text.length, lines: countNewlines(text) });

const emptyLeaf = leaf("");

const heightOf = (node: RopeNode): number => (isLeaf(node) ? 1 : node.height);

const branch = (left: RopeNode, right: RopeNode): RopeNode => {
  if (left.length === 0) {
    return right;
  }

  if (right.length === 0) {
    return left;
  }

  const length = left.length + right.length;

  if (!Number.isSafeInteger(length)) {
    throw new RangeError("Rope too long");
  }

  if (isLeaf(left) && isLeaf(right) && length <= MAX_LEAF) {
    return leaf(left.text + right.text);
  }

  return {
    left,
    right,
    length,
    lines: left.lines + right.lines,
    height: Math.max(heightOf(left), heightOf(right)) + 1,
  };
};

const rebalance = (left: RopeNode, right: RopeNode): RopeNode => {
  const leftHeight = heightOf(left);
  const rightHeight = heightOf(right);

  if (leftHeight > rightHeight + 1 && !isLeaf(left)) {
    const { left: outer, right: inner } = left;

    if (heightOf(outer) >= heightOf(inner)) {
      return branch(outer, branch(inner, right));
    }

    if (!isLeaf(inner)) {
      return branch(branch(outer, inner.left), branch(inner.right, right));
    }
  }

  if (rightHeight > leftHeight + 1 && !isLeaf(right)) {
    const { left: inner, right: outer } = right;

    if (heightOf(outer) >= heightOf(inner)) {
      return branch(branch(left, inner), outer);
    }

    if (!isLeaf(inner)) {
      return branch(branch(left, inner.left), branch(inner.right, outer));
    }
  }

  return branch(left, right);
};

const join = (left: RopeNode, right: RopeNode): RopeNode => {
  if (left.length === 0) {
    return right;
  }

  if (right.length === 0) {
    return left;
  }

  const leftHeight = heightOf(left);
  const rightHeight = heightOf(right);

  if (leftHeight > rightHeight + 1 && !isLeaf(left)) {
    return rebalance(left.left, join(left.right, right));
  }

  if (rightHeight > leftHeight + 1 && !isLeaf(right)) {
    return rebalance(join(left, right.left), right.right);
  }

  return branch(left, right);
};

const split = (node: RopeNode, index: number): readonly [RopeNode, RopeNode] => {
  if (index <= 0) {
    return [emptyLeaf, node];
  }

  if (index >= node.length) {
    return [node, emptyLeaf];
  }

  if (isLeaf(node)) {
    return [leaf(node.text.slice(0, index)), leaf(node.text.slice(index))];
  }

  const leftLength = node.left.length;

  if (index < leftLength) {
    const [before, after] = split(node.left, index);

    return [before, join(after, node.right)];
  }

  if (index === leftLength) {
    return [node.left, node.right];
  }

  const [before, after] = split(node.right, index - leftLength);

  return [join(node.left, before), after];
};

const buildBalanced = (leaves: readonly Leaf[], start: number, end: number): RopeNode => {
  if (end - start === 1) {
    return read(leaves, start);
  }

  const middle = start + Math.floor((end - start) / 2);

  return branch(buildBalanced(leaves, start, middle), buildBalanced(leaves, middle, end));
};

const fromText = (text: string): RopeNode => {
  if (text.length === 0) {
    return emptyLeaf;
  }

  const leaves: Leaf[] = [];

  for (let start = 0; start < text.length; start += MAX_LEAF) {
    leaves.push(leaf(text.slice(start, start + MAX_LEAF)));
  }

  return buildBalanced(leaves, 0, leaves.length);
};

const checkPosition = (position: number, length: number): void => {
  if (!Number.isInteger(position) || position < 0 || position > length) {
    throw new RangeError("Rope position must be an integer from 0 to length");
  }
};

const cut = (root: RopeNode, start: number, end: number): readonly [RopeNode, RopeNode] => {
  const { length } = root;

  checkPosition(start, length);
  checkPosition(end, length);

  if (start > end) {
    throw new RangeError("Rope range start must not exceed end");
  }

  const [before, rest] = split(root, start);
  const [, after] = split(rest, end - start);

  return [before, after];
};

const normalizeSlice = (value: number | undefined, length: number, fallback: number): number => {
  if (value === undefined) {
    return fallback;
  }

  if (Number.isNaN(value)) {
    return 0;
  }

  const integer = Math.trunc(value);

  return integer < 0 ? Math.max(length + integer, 0) : Math.min(integer, length);
};

const ropeToken: unique symbol = Symbol("Rope");

/**
 * An immutable rope for long text with many edits.
 *
 * Leaves hold at most 1,024 UTF-16 code units and internal nodes keep the AVL balance, so edits
 * copy O(log n) nodes and old versions share the rest. Positions are UTF-16 code units.
 */
export class Rope {
  readonly #root: RopeNode;

  constructor(key: typeof ropeToken, root: RopeNode) {
    if (key !== ropeToken) {
      throw new TypeError("Rope instances must be created with Rope.empty or Rope.from");
    }

    this.#root = root;
  }

  /** Number of UTF-16 code units. */
  get length(): number {
    return this.#root.length;
  }

  /** Number of lines. An empty text has one line. */
  get lineCount(): number {
    return this.#root.lines + 1;
  }

  /** Create the empty rope. */
  static empty(): Rope {
    return new Rope(ropeToken, emptyLeaf);
  }

  /** Create a rope over `text`. */
  static from(text: string): Rope {
    return new Rope(ropeToken, fromText(text));
  }

  /** Return a new rope with `text` inserted at `index`. */
  insert(index: number, text: string): Rope {
    checkPosition(index, this.#root.length);

    if (text.length === 0) {
      return this;
    }

    const [before, after] = split(this.#root, index);

    return new Rope(ropeToken, join(join(before, fromText(text)), after));
  }

  /** Return a new rope with the range `[start, end)` removed. */
  delete(start: number, end: number): Rope {
    const [before, after] = cut(this.#root, start, end);

    return new Rope(ropeToken, join(before, after));
  }

  /** Return a new rope with the range `[start, end)` replaced by `text`. */
  replace(start: number, end: number, text: string): Rope {
    const [before, after] = cut(this.#root, start, end);

    return new Rope(ropeToken, join(join(before, fromText(text)), after));
  }

  /** Concatenate another rope or string to the end. */
  concat(other: Rope | string): Rope {
    const node = typeof other === "string" ? fromText(other) : other.#root;

    return new Rope(ropeToken, join(this.#root, node));
  }

  /** Select a range with the same bounds rules as `String.prototype.slice`. */
  slice(start?: number, end?: number): Rope {
    const { length } = this.#root;
    const from = normalizeSlice(start, length, 0);
    const to = normalizeSlice(end, length, length);

    if (from >= to) {
      return Rope.empty();
    }

    if (from === 0 && to === length) {
      return this;
    }

    const [, rest] = split(this.#root, from);
    const [middle] = split(rest, to - from);

    return new Rope(ropeToken, middle);
  }

  /** Character at a UTF-16 code unit position, or `undefined` outside the text. */
  charAt(index: number): string | undefined {
    if (!Number.isInteger(index) || index < 0 || index >= this.#root.length) {
      return undefined;
    }

    let node = this.#root;
    let position = index;

    while (!isLeaf(node)) {
      if (position < node.left.length) {
        node = node.left;
      } else {
        position -= node.left.length;
        node = node.right;
      }
    }

    return node.text[position];
  }

  /** Zero-based line number containing the UTF-16 position `index`. */
  lineAt(index: number): number {
    checkPosition(index, this.#root.length);

    let node = this.#root;
    let position = index;
    let line = 0;

    while (!isLeaf(node)) {
      if (position < node.left.length) {
        node = node.left;
      } else {
        position -= node.left.length;
        line += node.left.lines;
        node = node.right;
      }
    }

    return line + countNewlines(node.text, position);
  }

  /** UTF-16 offset where zero-based line `line` starts. */
  lineStart(line: number): number {
    if (!Number.isInteger(line) || line < 0 || line >= this.lineCount) {
      throw new RangeError("Rope line out of range");
    }

    let node = this.#root;
    let target = line;
    let offset = 0;

    while (!isLeaf(node)) {
      if (target <= node.left.lines) {
        node = node.left;
      } else {
        target -= node.left.lines;
        offset += node.left.length;
        node = node.right;
      }
    }

    if (target === 0) {
      return offset;
    }

    let from = 0;

    for (let found = 0; found < target; found += 1) {
      from = node.text.indexOf("\n", from) + 1;
    }

    return offset + from;
  }

  /** Lazily yield leaf strings in order. */
  *chunks(): IterableIterator<string, undefined, unknown> {
    const stack: RopeNode[] = [this.#root];

    while (stack.length > 0) {
      const node = stack.pop();

      if (node === undefined) {
        continue;
      }

      if (isLeaf(node)) {
        if (node.text.length > 0) {
          yield node.text;
        }
      } else {
        stack.push(node.right, node.left);
      }
    }
  }

  /** Materialize the full text as one string. */
  toString(): string {
    const parts: string[] = [];

    for (const chunk of this.chunks()) {
      parts.push(chunk);
    }

    return parts.join("");
  }
}
