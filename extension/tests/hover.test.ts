// oxlint-disable import/no-nodejs-modules, node/no-sync -- The end-of-file test writes a temporary source file.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import Path from "node:path";

import type { Hover, LspMiddlewareContext } from "tsrs/vscode";
import { afterAll, describe, expect, it } from "vite-plus/test";

import { drawingAt, withDrawing } from "../src/hover";
import { fixturePath, fixtureText, positionOfExport, startRealProject } from "./real-api";

const positionAt = (source: string, offset: number): { line: number; character: number } => {
  const lines = source.slice(0, offset).split("\n");

  return { line: lines.length - 1, character: lines.at(-1)?.length ?? 0 };
};

const paramsFor = (name: string): LspMiddlewareContext<"textDocument/hover">["params"] => ({
  textDocument: { uri: `file://${fixturePath}` },
  position: positionAt(fixtureText, positionOfExport(fixtureText, name)),
});

const original: Hover = {
  contents: { kind: "markdown", value: "Original TypeScript hover" },
};

const stackDrawing = [
  "Stack, last in is first out:",
  "   push ↓  ↑ pop",
  '     │ "three" │ ← top',
  "     │    2    │",
  "     │    1    │",
  "     └─────────┘",
].join("\n");

// oxlint-disable-next-line node/no-top-level-await -- The test module starts the shared TypeScript API.
const { api, snapshot } = await startRealProject();
const { signal } = new AbortController();

describe("drawingAt", () => {
  // oxlint-disable-next-line vitest/no-hooks -- The real TypeScript API server is shared by the assertions.
  afterAll(async () => {
    await snapshot.dispose();
    await api.close();
  });

  it("draws a typeglass stack", async () => {
    await expect(drawingAt(snapshot, paramsFor("stack"), signal)).resolves.toBe(stackDrawing);
  });

  it("returns undefined for a value that is not ours", async () => {
    await expect(drawingAt(snapshot, paramsFor("plain"), signal)).resolves.toBeUndefined();
  });

  it("returns undefined for another package's Stack", async () => {
    await expect(drawingAt(snapshot, paramsFor("otherStack"), signal)).resolves.toBeUndefined();
  });

  it("shows unknown graph edges instead of an empty vertex", async () => {
    await expect(drawingAt(snapshot, paramsFor("dynamicGraph"), signal)).resolves.toBe(
      ["Graph:", "  a → ?", "  b"].join("\n")
    );
  });

  it("draws a typeglass value with the cursor exactly at the end of the file", async () => {
    const filePath = Path.resolve(".vp/extension-tests/hover-eof.ts");
    const source = `import { Stack } from "../../src/persistent/stack";\nexport const stack = Stack.of(1, 2, "three");\nstack`;

    mkdirSync(Path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, source);
    const eofSnapshot = await api.createSnapshot({ openFiles: [filePath] });

    try {
      await expect(
        drawingAt(
          eofSnapshot,
          {
            textDocument: { uri: `file://${filePath}` },
            position: positionAt(source, source.length),
          },
          signal
        )
      ).resolves.toBe(stackDrawing);
    } finally {
      await eofSnapshot.dispose();
      rmSync(filePath, { force: true });
    }
  });

  it("returns undefined for positions past the end of the file", async () => {
    const base = paramsFor("stack");
    const lines = fixtureText.split("\n");
    const lastLineLength = fixtureText.length - fixtureText.lastIndexOf("\n") - 1;
    const pastLine = { ...base, position: { line: lines.length, character: 0 } };

    const pastCharacter = {
      ...base,
      position: { line: lines.length - 1, character: lastLineLength + 1 },
    };

    await expect(drawingAt(snapshot, pastLine, signal)).resolves.toBeUndefined();
    await expect(drawingAt(snapshot, pastCharacter, signal)).resolves.toBeUndefined();
  });
});

describe("withDrawing", () => {
  it("prepends the drawing to markup content", () => {
    expect(withDrawing(original, stackDrawing)).toStrictEqual({
      contents: {
        kind: "markdown",
        value: `\`\`\`text\n${stackDrawing}\n\`\`\`\n\nOriginal TypeScript hover`,
      },
    });
    expect(original.contents).toStrictEqual({
      kind: "markdown",
      value: "Original TypeScript hover",
    });
  });

  it("uses a fence that backticks in the drawing cannot close", () => {
    expect(withDrawing(original, "Trie:\n  ````")).toStrictEqual({
      contents: {
        kind: "markdown",
        value: "`````text\nTrie:\n  ````\n`````\n\nOriginal TypeScript hover",
      },
    });
  });

  it("keeps a string hover unchanged", () => {
    const hover: Hover = { contents: "Original TypeScript hover" };

    expect(withDrawing(hover, stackDrawing)).toBe(hover);
  });

  it("keeps an array hover unchanged", () => {
    const hover: Hover = {
      contents: [{ language: "typescript", value: "Original TypeScript hover" }],
    };

    expect(withDrawing(hover, stackDrawing)).toBe(hover);
  });
});
