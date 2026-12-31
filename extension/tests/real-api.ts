import { readFileSync } from "node:fs";
import Path from "node:path";
import { fileURLToPath } from "node:url";

import { API } from "tsrs/async";
import type { Project, Snapshot } from "tsrs/async";

export const fixturePath = fileURLToPath(new URL("fixtures/structures.ts", import.meta.url));
export const fixtureText = readFileSync(fixturePath, "utf-8");

const positionOfMember = (source: string, prefix: string, name: string): number => {
  const marker = `${prefix} ${name}`;
  const start = source.indexOf(marker);

  if (start === -1) {
    throw new Error(`Missing export ${name}`);
  }

  return start + prefix.length + 1;
};

export const positionOfExport = (source: string, name: string): number =>
  positionOfMember(source, "export const", name);

export const positionOfDeclaredExport = (source: string, name: string): number =>
  positionOfMember(source, "export declare const", name);

export interface RealProjectSession {
  readonly api: API;
  readonly snapshot: Snapshot;
  readonly project: Project;
}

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
