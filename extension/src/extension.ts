// oxlint-disable-next-line import/no-nodejs-modules -- The extension runs in Node.js.
import { setTimeout as delay } from "node:timers/promises";

import { API } from "tsrs/async";
import type { ExtensionAPI, LspMiddlewareContext, TypeScriptSDK } from "tsrs/vscode";
import * as vscode from "vscode";

import { drawingAt, withDrawing } from "./hover";

type Client = Promise<API<true>>;

const connect = async (sdk: TypeScriptSDK): Client =>
  await API.fromLSPConnection({ pipe: await sdk.initializeAPIConnection() });

const draw = async (
  client: Client,
  params: LspMiddlewareContext<"textDocument/hover">["params"]
): Promise<string | undefined> => {
  const api = await client;
  await using snapshot = await api.getCurrentLanguageServerSnapshot();

  return await drawingAt(snapshot, params);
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
  let client: Client | null = null;

  // A connection that failed or whose server stopped has nothing left to close.
  const disconnect = (): void => {
    if (client !== null) {
      void Promise.allSettled([close(client)]);
      client = null;
    }
  };

  subscriptions.push(
    typescript.onLanguageServerInitialized((current) => {
      disconnect();
      sdk = current;
    }),
    // TypeScript's own extension logs an error in here and then shows the normal hover.
    typescript.registerLspMiddleware("textDocument/hover", async (hover, { params }) => {
      if (hover === null || sdk === null) {
        return hover;
      }

      client ??= connect(sdk);
      const drawing = await Promise.race([draw(client, params), delay(150, null)]);

      return typeof drawing === "string" ? withDrawing(hover, drawing) : hover;
    }),
    { dispose: disconnect }
  );
};
