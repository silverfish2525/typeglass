import type { Checker, DocumentIdentifier } from "typescript/async";
import type { OutputChannel } from "vscode";

import { draw } from "./draw";
import type { StructureModel } from "./draw";
import { readModel } from "./read";

export interface Disposable {
  readonly dispose: () => void;
}

interface HoverProgram {
  readonly getSourceFile: (
    file: DocumentIdentifier
  ) => Promise<{ readonly text: string } | undefined>;
}

interface HoverProject {
  readonly program: HoverProgram;
  readonly checker: Checker;
}

interface HoverSnapshot {
  readonly getDefaultProjectForFile: (
    file: DocumentIdentifier
  ) => Promise<HoverProject | undefined>;
  readonly dispose: () => Promise<void>;
}

interface HoverApi {
  readonly getCurrentLanguageServerSnapshot: () => Promise<HoverSnapshot>;
  readonly close: () => Promise<void>;
}

export interface TypeScriptApiModule {
  readonly API: {
    readonly fromLSPConnection: (options: { readonly pipe: string }) => Promise<HoverApi>;
  };
}

export interface TypeScriptSdk {
  readonly version: string;
  readonly initializeAPIConnection: () => Promise<string>;
  readonly importModule: (exportPath: "typescript/async") => Promise<TypeScriptApiModule>;
}

export interface MarkupContent {
  readonly kind: "markdown" | "plaintext";
  readonly value: string;
}

export interface MarkedString {
  readonly language: string;
  readonly value: string;
}

export type HoverContents = MarkupContent | string | readonly MarkedString[];

export interface HoverResult {
  readonly contents: HoverContents;
}

export interface HoverPosition {
  readonly line: number;
  readonly character: number;
}

export interface HoverParams {
  readonly textDocument: { readonly uri: string };
  readonly position: HoverPosition;
}

export interface HoverContext {
  readonly params: HoverParams;
}

export type HoverTransformer = (
  result: HoverResult | null,
  context: HoverContext
) => HoverResult | null | Promise<HoverResult | null>;

export interface ExtensionApi {
  readonly onLanguageServerInitialized: (listener: (sdk: TypeScriptSdk) => void) => Disposable;
  readonly registerLspMiddleware: (
    method: "textDocument/hover",
    transformer: HoverTransformer
  ) => Disposable;
}

export interface HoverOptions {
  readonly log?: (message: string) => void;
  readonly loadFallbackClient?: () => TypeScriptApiModule;
}

interface HoverConnection {
  readonly api: HoverApi;
  readonly snapshots: Set<HoverSnapshot>;
  disposed: boolean;
}

type Log = (message: string) => void;

const bundledVersion = "7.1.2";
const bundledClientSpecifier = "./typescript-client.cjs";
const hoverTimeoutMs = 150;
const drawingPrefix = "```text\n";
const drawingSuffix = "\n```\n\n";

let outputChannel: OutputChannel | null = null;

const loadVscode = (): typeof import("vscode") => {
  // oxlint-disable-next-line typescript/no-unsafe-assignment, typescript/no-require-imports, typescript/no-var-requires, node/global-require, unicorn/prefer-module -- VS Code injects the vscode module through CommonJS require.
  const vscode: typeof import("vscode") = require("vscode");

  return vscode;
};

const writeOutputChannel = (message: string): void => {
  outputChannel ??= loadVscode().window.createOutputChannel("typeglass");
  outputChannel.appendLine(message);
};

const loadBundledClient = (): TypeScriptApiModule => {
  // oxlint-disable-next-line typescript/no-unsafe-assignment, typescript/no-require-imports, typescript/no-var-requires, node/global-require, unicorn/prefer-module, import/no-dynamic-require -- The bundled TypeScript client is loaded lazily from the extension's dist folder.
  const client: TypeScriptApiModule = require(bundledClientSpecifier);

  return client;
};

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Errors from the TypeScript preview API are untrusted.
const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const majorMinor = (version: string): string => version.split(".").slice(0, 2).join(".");

const isMarkupContent = (contents: HoverContents): contents is MarkupContent => {
  if (typeof contents !== "object" || Array.isArray(contents)) {
    return false;
  }

  return "kind" in contents && "value" in contents;
};

const withDrawing = (result: HoverResult, drawing: string): HoverResult => {
  const { contents } = result;

  if (!isMarkupContent(contents)) {
    return result;
  }

  return {
    ...result,
    contents: {
      ...contents,
      value: `${drawingPrefix}${drawing}${drawingSuffix}${contents.value}`,
    },
  };
};

const offsetAt = (text: string, position: HoverPosition): number | undefined => {
  if (position.line < 0 || position.character < 0) {
    return undefined;
  }

  let lineStart = 0;
  let currentLine = 0;

  while (currentLine < position.line) {
    const next = text.indexOf("\n", lineStart);

    if (next === -1) {
      return undefined;
    }

    lineStart = next + 1;
    currentLine += 1;
  }

  const lineEnd = text.indexOf("\n", lineStart);
  const lineLength = (lineEnd === -1 ? text.length : lineEnd) - lineStart;

  return position.character > lineLength ? undefined : lineStart + position.character;
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const quiet = async <Value>(
  label: string,
  action: () => Promise<Value>,
  log: Log
): Promise<void> => {
  try {
    await action();
  } catch (error) {
    log(`${label}: ${errorMessage(error)}`);
  }
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const disposeConnection = async (connection: HoverConnection, log: Log): Promise<void> => {
  connection.disposed = true;
  const snapshots = [...connection.snapshots];
  connection.snapshots.clear();
  const disposals: Promise<void>[] = [];

  for (const snapshot of snapshots) {
    // oxlint-disable-next-line typescript/promise-function-async -- The TypeScript preview API returns promises.
    disposals.push(quiet("Failed to dispose TypeScript snapshot", () => snapshot.dispose(), log));
  }

  await Promise.all(disposals);
  // oxlint-disable-next-line typescript/promise-function-async -- The TypeScript preview API returns promises.
  await quiet("Failed to close TypeScript API connection", () => connection.api.close(), log);
};

// oxlint-disable-next-line oxc/no-async-await -- The hover timeout races a timer-backed promise.
const withTimeout = async <Value>(
  promise: Promise<Value>,
  timeoutMs: number,
  fallback: Value
): Promise<Value> => {
  const timeout = Promise.withResolvers<Value>();

  const timer = setTimeout(() => {
    timeout.resolve(fallback);
  }, timeoutMs);

  try {
    return await Promise.race([promise, timeout.promise]);
  } finally {
    clearTimeout(timer);
  }
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const createDrawing = async (
  connection: HoverConnection,
  params: HoverParams,
  log: Log
): Promise<string | null> => {
  try {
    const snapshot = await connection.api.getCurrentLanguageServerSnapshot();

    if (connection.disposed) {
      // oxlint-disable-next-line typescript/promise-function-async -- The TypeScript preview API returns promises.
      await quiet("Failed to dispose TypeScript snapshot", () => snapshot.dispose(), log);

      return null;
    }

    connection.snapshots.add(snapshot);

    try {
      const document: DocumentIdentifier = { uri: params.textDocument.uri };
      const project = await snapshot.getDefaultProjectForFile(document);

      if (project === undefined) {
        return null;
      }

      const sourceFile = await project.program.getSourceFile(document);

      if (sourceFile === undefined) {
        return null;
      }

      const offset = offsetAt(sourceFile.text, params.position);

      if (offset === undefined) {
        return null;
      }

      const type = await project.checker.getTypeAtPosition(document, offset);

      if (type === undefined) {
        return null;
      }

      const model: StructureModel | null = await readModel(type, project.checker);

      return model === null ? null : draw(model);
    } finally {
      connection.snapshots.delete(snapshot);
      // oxlint-disable-next-line typescript/promise-function-async -- The TypeScript preview API returns promises.
      await quiet("Failed to dispose TypeScript snapshot", () => snapshot.dispose(), log);
    }
  } catch (error) {
    log(`Hover drawing failed: ${errorMessage(error)}`);

    return null;
  }
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const connect = async (
  sdk: TypeScriptSdk,
  log: Log,
  loadFallback: () => TypeScriptApiModule
): Promise<HoverApi | undefined> => {
  try {
    const pipe = await sdk.initializeAPIConnection();
    const module = await sdk.importModule("typescript/async");

    return await module.API.fromLSPConnection({ pipe });
  } catch (primaryError) {
    const reason = errorMessage(primaryError);

    if (majorMinor(sdk.version) !== majorMinor(bundledVersion)) {
      log(
        `TypeScript API connection failed: ${reason}; bundled client ${bundledVersion} does not match SDK ${sdk.version}`
      );

      return undefined;
    }

    log(`TypeScript API connection failed: ${reason}; trying bundled client ${bundledVersion}`);

    try {
      const pipe = await sdk.initializeAPIConnection();

      return await loadFallback().API.fromLSPConnection({ pipe });
    } catch (fallbackError) {
      log(`Bundled TypeScript client connection failed: ${errorMessage(fallbackError)}`);

      return undefined;
    }
  }
};

export const registerHover = (api: ExtensionApi, options: HoverOptions = {}): Disposable => {
  const writeLog = options.log ?? writeOutputChannel;
  const loadFallback = options.loadFallbackClient ?? loadBundledClient;
  const loggedMessages = new Set<string>();

  const log: Log = (message) => {
    if (loggedMessages.has(message)) {
      return;
    }

    loggedMessages.add(message);
    writeLog(message);
  };

  let connection: HoverConnection | null = null;
  let generation = 0;

  // oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
  const initialize = async (sdk: TypeScriptSdk): Promise<void> => {
    generation += 1;
    const current = generation;
    const previous = connection;
    connection = null;

    if (previous !== null) {
      await disposeConnection(previous, log);
    }

    const nextApi = await connect(sdk, log, loadFallback);

    if (nextApi === undefined) {
      return;
    }

    if (current !== generation) {
      // oxlint-disable-next-line typescript/promise-function-async -- The TypeScript preview API returns promises.
      await quiet("Failed to close TypeScript API connection", () => nextApi.close(), log);

      return;
    }

    connection = { api: nextApi, snapshots: new Set(), disposed: false };
  };

  const initializedListener = api.onLanguageServerInitialized((sdk) => {
    void initialize(sdk);
  });

  // oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
  const middleware = api.registerLspMiddleware("textDocument/hover", async (result, context) => {
    if (result === null) {
      return null;
    }

    const active = connection;

    if (active === null || active.disposed) {
      return result;
    }

    const drawing = await withTimeout(
      createDrawing(active, context.params, log),
      hoverTimeoutMs,
      null
    );

    return drawing === null ? result : withDrawing(result, drawing);
  });

  return {
    dispose() {
      generation += 1;
      middleware.dispose();
      initializedListener.dispose();
      const previous = connection;
      connection = null;

      if (previous !== null) {
        void disposeConnection(previous, log);
      }
    },
  };
};

let registration: Disposable | null = null;

// oxlint-disable-next-line oxc/no-async-await -- The editor extension API returns promises.
export const activate = async (): Promise<void> => {
  const vscode = loadVscode();

  const nativePreview = vscode.extensions.getExtension<ExtensionApi>(
    "TypeScriptTeam.native-preview"
  );

  if (nativePreview === undefined) {
    return;
  }

  registration = registerHover(await nativePreview.activate());
};

export const deactivate = (): void => {
  registration?.dispose();
  registration = null;
};
