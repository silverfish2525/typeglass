# Changelog

## Unreleased

- The formula of a calculated matrix is drawn only with typeglass 0.4 or later.

## 0.2.0

- Items use the width of the hover, up to 70 characters, and are no longer cut at 16.
- Collections inside a collection show their values, for example `List(1, 2, 3)`.
- A map or graph with unknown content is no longer drawn as empty, and one made from a variable says that there may be more.
- Names that would look alike, such as `a` and `a` with a space, are quoted, and a graph with repeated edges is drawn as a list.
- Only classes of the typeglass package are drawn, not another class with the same name.
- A large graph or matrix can no longer keep the editor busy.
- Long type names and matrix cells stay within the width as well.
- Hidden items are counted, for example `… 2 more`, also inside a nested collection.
- Empty and blank names show in quotes, a line break in a name shows as `\n`, and the empty word of a trie is drawn.
- A very long word no longer stops the drawing of a trie.
- After a failed connection, the next hover tries again.

## 0.1.1

- The extension is built from modern ES modules only.
- It uses the client of tsrs, so it works when the editor runs tsrs or Microsoft's TypeScript 7.

## 0.1.0

- Initial release.
