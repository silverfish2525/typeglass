# typeglass

See your data structures while you type. Hover over a [typeglass](https://github.com/silverfish2525/typeglass) structure, and the editor draws it.

![Hovers that draw a stack, a queue, a heap, a graph, a multiplied matrix and a trie](https://raw.githubusercontent.com/silverfish2525/typeglass/main/extension/images/hovers.png)

Nothing runs. typeglass keeps the exact content in the type, and this extension draws that type. It even finishes the calculation of a multiplied matrix.

## What it draws

| Structure               | Drawing                                              |
| ----------------------- | ---------------------------------------------------- |
| `Stack`, `MutableStack` | A container with the top item marked                 |
| `Queue`, `MutableQueue` | A pipe with an entrance and an exit                  |
| `Heap`                  | A tree with the first item on top                    |
| `Graph`                 | Boxes and arrows, or a list when it is large         |
| `Matrix`                | A grid, also after `multiply`, `add` and `transpose` |
| `List`, `OrderedSet`    | A row of cells                                       |
| `TypedMap`              | A table of fields                                    |
| `Trie`                  | A tree of shared beginnings                          |
| `Bits`                  | Which flags are on, off or unknown                   |

The normal TypeScript hover stays below the drawing.

## Install

1. Install Microsoft's [TypeScript 7 extension](https://marketplace.visualstudio.com/items?itemName=TypeScriptTeam.native-preview) and switch it on.
2. Download [typeglass-hover-0.1.0.vsix](https://github.com/silverfish2525/typeglass/releases/download/extension-v0.1.0/typeglass-hover-0.1.0.vsix).
3. In the editor, run **Extensions: Install from VSIX…** and choose that file.
4. Add the library to your project: `npm install typeglass`

It is made for VS Code and editors based on it. So far it was tested in RSCode, so please [report](https://github.com/silverfish2525/typeglass/issues) a problem in another editor.

## Good to know

- **Data from a network or a file** has no known content in its type. You then see the empty shape and the type of the items, or only the normal hover.
- The heap is drawn from its sorted values, so its order in memory can differ.
- Large structures are cut: 8 items, or 8 × 8 cells of a matrix.
- No drawing? The reason is in the output panel, under "typeglass".
- The extension sends nothing over the network.

## Try it from the source

```sh
vp run build:extension
code --extensionDevelopmentPath="$PWD/extension" extension/sample/demo.ts
```

MIT license. Ideas and bugs: [GitHub issues](https://github.com/silverfish2525/typeglass/issues).
