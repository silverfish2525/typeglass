// oxlint-disable-next-line import/no-nodejs-modules -- The extension runs in Node.js.
import { once } from "node:events";

import { API } from "tsrs/async";
import type { ExtensionAPI, LspMiddlewareContext, TypeScriptSDK } from "tsrs/vscode";
import * as vscode from "vscode";

import { createConnection } from "./connection";
import { drawingAt, withDrawing } from "./hover";

type Client = Promise<API<true>>;

const connect = async (sdk: TypeScriptSDK): Client =>
  await API.fromLSPConnection({ pipe: await sdk.initializeAPIConnection() });

const draw = async (
  client: Client,
  params: LspMiddlewareContext<"textDocument/hover">["params"],
  signal: AbortSignal
): Promise<string | undefined> => {
  signal.throwIfAborted();
  const api = await client;
  signal.throwIfAborted();
  await using snapshot = await api.getCurrentLanguageServerSnapshot();
  signal.throwIfAborted();

  return await drawingAt(snapshot, params, signal);
};

const close = async (client: Client): Promise<void> => {
  const api = await client;
  await api.close();
};

export const activate = async ({ subscriptions }: vscode.ExtensionContext): Promise<void> => {
  const typescript = await vscode.extensions
    .getExtension<ExtensionAPI>("TypeScriptTeam.native-preview")
    ?.activate();

  if (typescript === undefined) {
    return;
  }

  let sdk: TypeScriptSDK | null = null;
  let connection: ReturnType<typeof createConnection<TypeScriptSDK, API<true>>> | null = null;

  const disconnect = (): void => {
    connection?.close();
    connection = null;
    sdk = null;
  };

  subscriptions.push(
    typescript.onLanguageServerInitialized((current) => {
      disconnect();
      sdk = current;
      connection = createConnection(connect, close);
    }),
    // TypeScript's own extension logs an error in here and then shows the normal hover.
    typescript.registerLspMiddleware("textDocument/hover", async (hover, { params }) => {
      if (hover === null || sdk === null || connection === null) {
        return hover;
      }

      const signal = AbortSignal.timeout(150);

      const drawing = await Promise.race([
        draw(connection.get(sdk), params, signal),
        once(signal, "abort"),
      ]);

      return typeof drawing === "string" ? withDrawing(hover, drawing) : hover;
    }),
    { dispose: disconnect }
  );
};
