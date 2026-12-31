import type { Snapshot } from "tsrs/async";
import type { Hover, LspMiddlewareContext } from "tsrs/vscode";

import { draw } from "./draw";
import { readModel } from "./read";

export const drawingAt = async (
  snapshot: Snapshot,
  { textDocument: document, position }: LspMiddlewareContext<"textDocument/hover">["params"],
  signal: AbortSignal
): Promise<string | undefined> => {
  signal.throwIfAborted();
  const project = await snapshot.getDefaultProjectForFile(document);
  const file = await project?.program.getSourceFile(document);

  if (project === undefined || file === undefined || position.line >= file.getLineStarts().length) {
    return undefined;
  }

  const offset = file.getPositionOfLineAndCharacter(position.line, position.character);

  if (offset > file.text.length) {
    return undefined;
  }

  const type = await project.checker.getTypeAtPosition(document, offset);

  const model = type === undefined ? null : await readModel(type, project.checker, signal);

  return model === null ? undefined : draw(model);
};

export const withDrawing = (hover: Hover, drawing: string): Hover => {
  const { contents } = hover;

  return typeof contents === "object" && "kind" in contents
    ? {
        ...hover,
        contents: { ...contents, value: `\`\`\`text\n${drawing}\n\`\`\`\n\n${contents.value}` },
      }
    : hover;
};
