# Security policy

## Reporting a vulnerability

Please report security issues privately through GitHub security advisories: <https://github.com/silverfish2525/typeglass/security/advisories/new>. Do not open a public issue for a problem that could be exploited before a fix is available.

## Supported versions

Only the latest published release receives security fixes.

## Boundaries

- The library has no `eval`, no file or network access of its own, and no runtime dependencies. Only `typeglass/parallel` starts threads, from the worker file in the package or the one that you pass.
- Messages from other threads are checked before use, in `typeglass/parallel` and `typeglass/record-codec`.
- `__proto__` and inherited keys are treated as ordinary or absent keys rather than as prototype access.
- Comparators are caller code. The library does not check that a comparator is consistent.
- Sizes, lengths, counts, and other dimensions derived from untrusted input can cause large allocations or long loops. Callers should bound untrusted inputs before passing them to a data structure.
