# Changelog

## 0.2.0

- Items use the width of the hover, up to 70 characters, and are no longer cut at 16.
- Collections inside a collection show their values, for example `List(1, 2, 3)`.
- A map or graph with unknown content is no longer drawn as empty.
- Only classes of the typeglass package are drawn, not another class with the same name.
- A large graph or matrix can no longer keep the editor busy.
- After a failed connection, the next hover tries again.

## 0.1.1

- The extension is built from modern ES modules only.
- It uses the client of tsrs, so it works when the editor runs tsrs or Microsoft's TypeScript 7.

## 0.1.0

- Initial release.
