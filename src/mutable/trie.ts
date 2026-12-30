import { read } from "../internal/array";

interface TrieNode {
  readonly children: Map<string, TrieNode>;
  isWord: boolean;
  words: number;
}

const createNode = (): TrieNode => ({
  children: new Map<string, TrieNode>(),
  isWord: false,
  words: 0,
});

/**
 * A mutable set of words stored one UTF-16 code unit per trie node.
 *
 * Every operation takes time proportional to the word or prefix length, plus sorting children
 * during iteration. Removal drops nodes that no longer lead to a word. Iteration is lazy and in
 * ascending UTF-16 code unit order; changing the trie during iteration gives unspecified results,
 * though a word deleted before the iterator reaches it is skipped.
 */
export class MutableTrie implements Iterable<string> {
  #root: TrieNode = createNode();
  #size = 0;

  /**
   * Create a trie, optionally adding initial words.
   * @param words - Words to add in iteration order.
   * @remarks Time O(total characters), Space O(total characters).
   */
  constructor(words?: Iterable<string>) {
    if (words !== undefined) {
      for (const word of words) {
        this.add(word);
      }
    }
  }

  /**
   * Build a trie from words.
   * @param words - Words to add in iteration order.
   * @returns A new mutable trie.
   * @remarks Time O(total characters), Space O(total characters).
   */
  static from(words: Iterable<string>): MutableTrie {
    return new MutableTrie(words);
  }

  /**
   * Number of stored words.
   * @remarks Time O(1), Space O(1).
   */
  get size(): number {
    return this.#size;
  }

  /**
   * Add a word if it is not stored yet.
   * @param word - Word to add; the empty string is a valid word.
   * @returns This trie, for chaining.
   * @remarks Time O(word length), Space O(word length).
   */
  add(word: string): this {
    const path: TrieNode[] = [this.#root];
    let node = this.#root;

    for (let index = 0; index < word.length; index += 1) {
      const unit = word.charAt(index);
      let child = node.children.get(unit);

      if (child === undefined) {
        child = createNode();
        node.children.set(unit, child);
      }

      node = child;
      path.push(node);
    }

    if (!node.isWord) {
      node.isWord = true;
      this.#size += 1;

      for (const visited of path) {
        visited.words += 1;
      }
    }

    return this;
  }

  /**
   * Remove a word and prune nodes that became empty.
   * @param word - Word to remove.
   * @returns `true` when the word was stored.
   * @remarks Time O(word length), Space O(word length).
   */
  delete(word: string): boolean {
    const path: TrieNode[] = [this.#root];
    let node = this.#root;

    for (let index = 0; index < word.length; index += 1) {
      const child = node.children.get(word.charAt(index));

      if (child === undefined) {
        return false;
      }

      node = child;
      path.push(node);
    }

    if (!node.isWord) {
      return false;
    }

    node.isWord = false;
    this.#size -= 1;

    for (const visited of path) {
      visited.words -= 1;
    }

    let depth = path.length - 1;

    while (depth > 0) {
      const current = read(path, depth);

      if (current.words > 0) {
        break;
      }

      read(path, depth - 1).children.delete(word.charAt(depth - 1));
      depth -= 1;
    }

    return true;
  }

  /**
   * Test whether a word is stored.
   * @param word - Word to test.
   * @returns `true` when the word is present.
   * @remarks Time O(word length), Space O(1).
   */
  has(word: string): boolean {
    let node = this.#root;

    for (let index = 0; index < word.length; index += 1) {
      const child = node.children.get(word.charAt(index));

      if (child === undefined) {
        return false;
      }

      node = child;
    }

    return node.isWord;
  }

  /**
   * Test whether any stored word starts with a prefix.
   * @param prefix - Prefix to test.
   * @returns `true` when at least one stored word has the prefix.
   * @remarks Time O(prefix length), Space O(1).
   */
  hasPrefix(prefix: string): boolean {
    return this.countPrefix(prefix) > 0;
  }

  /**
   * Count stored words that start with a prefix.
   * @param prefix - Prefix to match.
   * @returns Number of matching words.
   * @remarks Time O(prefix length), Space O(1).
   */
  countPrefix(prefix: string): number {
    let node: TrieNode | undefined = this.#root;

    for (let index = 0; index < prefix.length && node !== undefined; index += 1) {
      node = node.children.get(prefix.charAt(index));
    }

    return node === undefined ? 0 : node.words;
  }

  /**
   * Find the longest stored word that starts `text`.
   * @param text - Text to scan.
   * @returns The longest matching stored word, or `undefined`.
   * @remarks Time O(text length), Space O(1).
   */
  longestPrefixOf(text: string): string | undefined {
    let node = this.#root;
    let found: string | undefined = node.isWord ? "" : undefined;

    for (let index = 0; index < text.length; index += 1) {
      const child = node.children.get(text.charAt(index));

      if (child === undefined) {
        break;
      }

      node = child;

      if (node.isWord) {
        found = text.slice(0, index + 1);
      }
    }

    return found;
  }

  /**
   * Lazily iterate stored words that start with a prefix in ascending UTF-16 code unit order.
   * @param prefix - Prefix to match.
   * @returns A lazy iterator over matching words.
   * @remarks Time O(prefix length + returned characters), Space O(depth).
   */
  *withPrefix(prefix: string): IterableIterator<string, undefined, unknown> {
    let start: TrieNode | undefined = this.#root;

    for (let index = 0; index < prefix.length && start !== undefined; index += 1) {
      start = start.children.get(prefix.charAt(index));
    }

    if (start === undefined) {
      return;
    }

    const stack: [TrieNode, string][] = [[start, prefix]];

    for (let frame = stack.pop(); frame !== undefined; frame = stack.pop()) {
      const [node, word] = frame;

      if (node.isWord) {
        yield word;
      }

      const keys = [...node.children.keys()].toSorted();

      for (let index = keys.length - 1; index >= 0; index -= 1) {
        const key = read(keys, index);
        const child = node.children.get(key);

        if (child !== undefined) {
          stack.push([child, word + key]);
        }
      }
    }
  }

  /**
   * Remove every word.
   * @remarks Time O(1), Space O(1). Invalidates active iterators.
   */
  clear(): void {
    this.#root = createNode();
    this.#size = 0;
  }

  /**
   * Iterate all stored words in ascending UTF-16 code unit order.
   * @returns A lazy iterator over stored words.
   * @remarks Time O(total returned characters), Space O(depth).
   */
  [Symbol.iterator](): IterableIterator<string, undefined, unknown> {
    return this.withPrefix("");
  }
}
