import { readFileSync } from "node:fs";
import Path from "node:path";
import { fileURLToPath } from "node:url";

import { API } from "typescript/async";
import type { Project, Snapshot } from "typescript/async";

export const fixturePath = fileURLToPath(new URL("fixtures/structures.ts", import.meta.url));
export const fixtureText = readFileSync(fixturePath, "utf-8");

export const positionOfExport = (source: string, name: string): number => {
  const marker = `export const ${name}`;
  const start = source.indexOf(marker);

  if (start === -1) {
    throw new Error(`Missing export ${name}`);
  }

  return start + "export const ".length + 1;
};

export interface RealProjectSession {
  readonly api: API;
  readonly snapshot: Snapshot;
  readonly project: Project;
}

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
export const startRealProject = async (): Promise<RealProjectSession> => {
  const repositoryRoot = Path.dirname(Path.dirname(Path.dirname(Path.dirname(fixturePath))));
  const api = new API({ cwd: repositoryRoot });
  const snapshot = await api.createSnapshot({ openFiles: [fixturePath] });
  const project = await snapshot.getDefaultProjectForFile(fixturePath);

  if (project === undefined) {
    throw new Error("Missing fixture project");
  }

  return { api, snapshot, project };
};
