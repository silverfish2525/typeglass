import type { Project } from "typescript/async";
import { afterAll, describe, expect, it } from "vite-plus/test";

import { registerHover } from "../src/extension";
import type {
  ExtensionApi,
  HoverParams,
  HoverResult,
  HoverTransformer,
  TypeScriptApiModule,
  TypeScriptSdk,
} from "../src/extension";
import { fixturePath, fixtureText, positionOfExport, startRealProject } from "./real-api";

type SnapshotMode = "project" | "throw" | "timeout";

interface FakeState {
  readonly logs: string[];
  readonly closeCalls: string[];
  readonly disposedSnapshots: number[];
  nextSnapshotId: number;
}

interface FakeSnapshot {
  readonly getDefaultProjectForFile: () => Promise<Project | undefined>;
  readonly dispose: () => Promise<void>;
}

interface FakeApi {
  readonly getCurrentLanguageServerSnapshot: () => Promise<FakeSnapshot>;
  readonly close: () => Promise<void>;
}

interface FakeExtension {
  readonly api: ExtensionApi;
  readonly trigger: (sdk: TypeScriptSdk) => void;
  readonly hover: (result: HoverResult | null, params: HoverParams) => Promise<HoverResult | null>;
}

const createState = (): FakeState => ({
  logs: [],
  closeCalls: [],
  disposedSnapshots: [],
  nextSnapshotId: 0,
});

const createFakeModule = (
  project: Project,
  mode: SnapshotMode,
  name: string,
  state: FakeState
): TypeScriptApiModule => ({
  API: {
    // oxlint-disable-next-line typescript/promise-function-async -- The fake TypeScript API returns settled promises.
    fromLSPConnection: () =>
      Promise.resolve({
        // oxlint-disable-next-line typescript/promise-function-async -- The fake TypeScript API returns settled promises.
        getCurrentLanguageServerSnapshot: () => {
          if (mode === "timeout") {
            return Promise.withResolvers<FakeSnapshot>().promise;
          }

          state.nextSnapshotId += 1;
          const snapshotId = state.nextSnapshotId;

          const snapshot: FakeSnapshot = {
            // oxlint-disable-next-line typescript/promise-function-async -- The fake TypeScript API returns settled promises.
            getDefaultProjectForFile: () =>
              mode === "throw" ? Promise.reject(new Error("boom")) : Promise.resolve(project),
            // oxlint-disable-next-line typescript/promise-function-async -- The fake TypeScript API returns settled promises.
            dispose: () => {
              state.disposedSnapshots.push(snapshotId);

              return Promise.resolve();
            },
          };

          return Promise.resolve(snapshot);
        },
        // oxlint-disable-next-line typescript/promise-function-async -- The fake TypeScript API returns settled promises.
        close: () => {
          state.closeCalls.push(`pipe-${name}`);

          return Promise.resolve();
        },
      } satisfies FakeApi),
  },
});

const createSdk = (
  name: string,
  version: string,
  project: Project,
  mode: SnapshotMode,
  state: FakeState
): TypeScriptSdk => ({
  version,
  // oxlint-disable-next-line typescript/promise-function-async -- The fake TypeScript API returns settled promises.
  initializeAPIConnection: () => Promise.resolve(`pipe-${name}`),
  // oxlint-disable-next-line typescript/promise-function-async -- The fake TypeScript API returns settled promises.
  importModule: () => Promise.resolve(createFakeModule(project, mode, name, state)),
});

const createFakeExtension = (): FakeExtension => {
  let initializedListener: ((sdk: TypeScriptSdk) => void) | null = null;
  let hoverTransformer: HoverTransformer | null = null;

  const api: ExtensionApi = {
    onLanguageServerInitialized: (listener) => {
      initializedListener = listener;

      return {
        dispose: () => {
          initializedListener = null;
        },
      };
    },
    registerLspMiddleware: (_method, transformer) => {
      hoverTransformer = transformer;

      return {
        dispose: () => {
          hoverTransformer = null;
        },
      };
    },
  };

  return {
    api,
    trigger: (sdk) => {
      initializedListener?.(sdk);
    },
    // oxlint-disable-next-line typescript/promise-function-async -- The fake extension returns settled promises.
    hover: (result, params) => {
      if (hoverTransformer === null) {
        throw new Error("Missing hover middleware");
      }

      return Promise.resolve(hoverTransformer(result, { params }));
    },
  };
};

// oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
const settle = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

const positionAt = (source: string, offset: number): HoverParams["position"] => {
  const lines = source.slice(0, offset).split("\n");

  return { line: lines.length - 1, character: lines.at(-1)?.length ?? 0 };
};

const paramsFor = (name: string): HoverParams => ({
  textDocument: { uri: `file://${fixturePath}` },
  position: positionAt(fixtureText, positionOfExport(fixtureText, name)),
});

const original: HoverResult = {
  contents: { kind: "markdown", value: "Original TypeScript hover" },
};

const expectedStackValue = `\`\`\`text\n${[
  "Stack, last in is first out:",
  "   push ↓  ↑ pop",
  '     │ "three" │ ← top',
  "     │    2    │",
  "     │    1    │",
  "     └─────────┘",
].join("\n")}\n\`\`\`\n\nOriginal TypeScript hover`;

// oxlint-disable-next-line node/no-top-level-await -- The test module starts the shared TypeScript API.
const session = await startRealProject();

const createFlakyPipe = (): (() => Promise<string>) => {
  let calls = 0;

  // oxlint-disable-next-line typescript/promise-function-async -- The fake TypeScript API returns settled promises.
  return () => {
    calls += 1;

    return calls === 1
      ? Promise.reject(new Error("primary down"))
      : Promise.resolve("pipe-fallback");
  };
};

describe("hover middleware", () => {
  // oxlint-disable-next-line vitest/no-hooks, oxc/no-async-await -- The real TypeScript API server is shared by the assertions.
  afterAll(async () => {
    await session.snapshot.dispose();
    await session.api.close();
  });

  // oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
  it("returns null for a null hover", async () => {
    const state = createState();
    const extension = createFakeExtension();
    registerHover(extension.api, {
      log: (message) => {
        state.logs.push(message);
      },
    });
    extension.trigger(createSdk("first", "7.1.2", session.project, "project", state));
    await settle();

    await expect(extension.hover(null, paramsFor("stack"))).resolves.toBeNull();
    expect(state.disposedSnapshots).toStrictEqual([]);
  });

  // oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
  it("draws above the original hover and keeps it unchanged", async () => {
    const state = createState();
    const extension = createFakeExtension();
    registerHover(extension.api, {
      log: (message) => {
        state.logs.push(message);
      },
    });
    extension.trigger(createSdk("first", "7.1.2", session.project, "project", state));
    await settle();

    const result = await extension.hover(original, paramsFor("stack"));

    expect(result?.contents).toStrictEqual({ kind: "markdown", value: expectedStackValue });
    expect(state.disposedSnapshots).toStrictEqual([1]);
    expect(state.logs).toStrictEqual([]);
  });

  // oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
  it("leaves a type that is not ours unchanged", async () => {
    const state = createState();
    const extension = createFakeExtension();
    registerHover(extension.api, {
      log: (message) => {
        state.logs.push(message);
      },
    });
    extension.trigger(createSdk("first", "7.1.2", session.project, "project", state));
    await settle();

    await expect(extension.hover(original, paramsFor("plain"))).resolves.toBe(original);
    expect(state.disposedSnapshots).toStrictEqual([1]);
  });

  // oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
  it("logs a checker failure once and keeps the original hover", async () => {
    const state = createState();
    const extension = createFakeExtension();
    registerHover(extension.api, {
      log: (message) => {
        state.logs.push(message);
      },
    });
    extension.trigger(createSdk("first", "7.1.2", session.project, "throw", state));
    await settle();

    await expect(extension.hover(original, paramsFor("stack"))).resolves.toBe(original);
    await expect(extension.hover(original, paramsFor("stack"))).resolves.toBe(original);
    expect(state.logs).toStrictEqual(["Hover drawing failed: boom"]);
  });

  // oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
  it("uses the original hover after 150 ms", async () => {
    const state = createState();
    const extension = createFakeExtension();
    registerHover(extension.api, {
      log: (message) => {
        state.logs.push(message);
      },
    });
    extension.trigger(createSdk("first", "7.1.2", session.project, "timeout", state));
    await settle();

    await expect(extension.hover(original, paramsFor("stack"))).resolves.toBe(original);
  });

  // oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
  it("recreates the connection and disposes old snapshots on server restart", async () => {
    const state = createState();
    const extension = createFakeExtension();
    registerHover(extension.api, {
      log: (message) => {
        state.logs.push(message);
      },
    });
    extension.trigger(createSdk("first", "7.1.2", session.project, "project", state));
    await settle();

    const first = await extension.hover(original, paramsFor("stack"));

    expect(first?.contents).toStrictEqual({ kind: "markdown", value: expectedStackValue });

    extension.trigger(createSdk("second", "7.1.2", session.project, "project", state));
    await settle();

    expect(state.closeCalls).toStrictEqual(["pipe-first"]);

    const second = await extension.hover(original, paramsFor("stack"));

    expect(second?.contents).toStrictEqual({ kind: "markdown", value: expectedStackValue });
    expect(state.disposedSnapshots).toStrictEqual([1, 2]);
  });

  // oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
  it("uses the bundled client when the first connection fails", async () => {
    const state = createState();
    const extension = createFakeExtension();
    const nextPipe = createFlakyPipe();
    let fallbackCalls = 0;
    registerHover(extension.api, {
      log: (message) => {
        state.logs.push(message);
      },
      loadFallbackClient: () => {
        fallbackCalls += 1;

        return createFakeModule(session.project, "project", "fallback", state);
      },
    });

    const sdk: TypeScriptSdk = {
      version: "7.1.2",
      initializeAPIConnection: nextPipe,
      // oxlint-disable-next-line typescript/promise-function-async -- The fake TypeScript API returns settled promises.
      importModule: () => Promise.reject(new Error("sdk module unavailable")),
    };

    extension.trigger(sdk);
    await settle();

    const result = await extension.hover(original, paramsFor("stack"));

    expect(result?.contents).toStrictEqual({ kind: "markdown", value: expectedStackValue });
    expect(fallbackCalls).toBe(1);
    expect(state.logs).toStrictEqual([
      "TypeScript API connection failed: primary down; trying bundled client 7.1.2",
    ]);
  });

  // oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
  it("logs both failures when the fallback also fails", async () => {
    const state = createState();
    const extension = createFakeExtension();

    const failingModule: TypeScriptApiModule = {
      API: {
        // oxlint-disable-next-line typescript/promise-function-async -- The fake TypeScript API returns settled promises.
        fromLSPConnection: () => Promise.reject(new Error("fallback down")),
      },
    };

    const nextPipe = createFlakyPipe();
    let fallbackCalls = 0;
    registerHover(extension.api, {
      log: (message) => {
        state.logs.push(message);
      },
      loadFallbackClient: () => {
        fallbackCalls += 1;

        return failingModule;
      },
    });

    const sdk: TypeScriptSdk = {
      version: "7.1.2",
      initializeAPIConnection: nextPipe,
      // oxlint-disable-next-line typescript/promise-function-async -- The fake TypeScript API returns settled promises.
      importModule: () =>
        Promise.resolve(createFakeModule(session.project, "project", "primary", state)),
    };

    extension.trigger(sdk);
    await settle();

    await expect(extension.hover(original, paramsFor("stack"))).resolves.toBe(original);
    expect(fallbackCalls).toBe(1);
    expect(state.logs).toStrictEqual([
      "TypeScript API connection failed: primary down; trying bundled client 7.1.2",
      "Bundled TypeScript client connection failed: fallback down",
    ]);
  });

  // oxlint-disable-next-line oxc/no-async-await -- The TypeScript preview API returns promises.
  it("does not use the fallback when the SDK version differs", async () => {
    const state = createState();
    const extension = createFakeExtension();
    let fallbackCalls = 0;
    registerHover(extension.api, {
      log: (message) => {
        state.logs.push(message);
      },
      loadFallbackClient: () => {
        fallbackCalls += 1;

        return createFakeModule(session.project, "project", "fallback", state);
      },
    });

    const sdk: TypeScriptSdk = {
      version: "7.2.0",
      // oxlint-disable-next-line typescript/promise-function-async -- The fake TypeScript API returns settled promises.
      initializeAPIConnection: () => Promise.reject(new Error("primary down")),
      // oxlint-disable-next-line typescript/promise-function-async -- The fake TypeScript API returns settled promises.
      importModule: () =>
        Promise.resolve(createFakeModule(session.project, "project", "primary", state)),
    };

    extension.trigger(sdk);
    await settle();

    await expect(extension.hover(original, paramsFor("stack"))).resolves.toBe(original);
    expect(fallbackCalls).toBe(0);
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0]).toContain("does not match SDK 7.2.0");
  });
});
