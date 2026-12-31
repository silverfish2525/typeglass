// oxlint-disable import/no-nodejs-modules, node/no-process-env, node/no-sync -- The editor test reads the sample file and receives its path from the runner.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as vscode from "vscode";

const extensionId = "silverfish2525.typeglass-hover";
const typescriptId = "TypeScriptTeam.native-preview";
const samplePath = process.env["TYPEGLASS_SAMPLE"];

const positionOf = (source: string, name: string): vscode.Position => {
  const marker = `export const ${name} `;
  const start = source.indexOf(marker);

  if (start === -1) {
    throw new Error(`Missing export ${name}`);
  }

  const offset = start + `export const ${name}`.length - name.length;
  const before = source.slice(0, offset).split("\n");

  return new vscode.Position(before.length - 1, before.at(-1)?.length ?? 0);
};

const hoverText = (hover: vscode.Hover): string =>
  hover.contents
    .map((part) => {
      if (typeof part === "string") {
        return part;
      }

      // oxlint-disable-next-line typescript/no-deprecated -- Hover contents can use the MarkedString shape.
      return part.value;
    })
    .join("\n");

const hoverAt = async (uri: vscode.Uri, position: vscode.Position): Promise<string> => {
  const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
    "vscode.executeHoverProvider",
    uri,
    position
  );

  return hovers.map(hoverText).join("\n");
};

const waitForDiagnostics = (uri: vscode.Uri): Promise<boolean> => {
  const { promise, resolve, reject } = Promise.withResolvers<boolean>();
  const timeout = AbortSignal.timeout(30_000);

  const subscription = vscode.languages.onDidChangeDiagnostics((event) => {
    if (event.uris.some((item) => item.toString() === uri.toString())) {
      subscription.dispose();
      resolve(true);
    }
  });

  timeout.addEventListener(
    "abort",
    () => {
      subscription.dispose();
      reject(new Error("TypeScript 7 did not report diagnostics"));
    },
    { once: true }
  );

  return promise;
};

export const run = async (): Promise<void> => {
  if (samplePath === undefined) {
    throw new Error("Missing TYPEGLASS_SAMPLE");
  }

  const extension = vscode.extensions.getExtension(extensionId);

  assert.ok(extension !== undefined, "typeglass extension is installed");

  const uri = vscode.Uri.file(samplePath);
  const diagnostics = waitForDiagnostics(uri);

  await vscode.window.showTextDocument(uri);
  await diagnostics;

  await extension.activate();
  assert.equal(extension.isActive, true, "typeglass extension is active");

  const typescript = vscode.extensions.getExtension(typescriptId);

  assert.ok(typescript !== undefined, "TypeScript 7 extension is installed");
  assert.equal(typescript.isActive, true, "TypeScript 7 is active");

  const source = readFileSync(samplePath, "utf-8");
  const stackHover = await hoverAt(uri, positionOf(source, "stack"));

  assert.match(stackHover, /Stack, last in is first out:/u, "stack drawing in hover");
  assert.match(stackHover, /│ "three" │ ← top/u, "stack top in hover");

  const plainHover = await hoverAt(uri, positionOf(source, "plain"));

  assert.equal(plainHover.includes("```text"), false, "no drawing on a plain number");

  const nestedHover = await hoverAt(uri, positionOf(source, "nested"));

  assert.match(nestedHover, /List\(1, 2, 3\)/u, "nested collection value in hover");
  assert.match(nestedHover, /List\(4\)/u, "second nested collection value in hover");
  // Live disabling cannot be triggered from inside the extension host; shutdown disposal is covered when this host exits.
};
