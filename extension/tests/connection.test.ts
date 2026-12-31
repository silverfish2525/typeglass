import { describe, expect, it } from "vite-plus/test";

import { createConnection } from "../src/connection";

describe("createConnection", () => {
  it("forgets a failed connection and connects again", async () => {
    let attempts = 0;

    let connect = (): Promise<string> => {
      attempts += 1;

      return Promise.reject(new Error("connection failed"));
    };

    const connection = createConnection(
      () => connect(),
      () => Promise.resolve()
    );

    await expect(connection.get(undefined)).rejects.toThrow("connection failed");

    connect = () => {
      attempts += 1;

      return Promise.resolve("connected");
    };

    await expect(connection.get(undefined)).resolves.toBe("connected");
    expect(attempts).toBe(2);
  });

  it("closes the current connection", async () => {
    let closed = "";

    const connection = createConnection(
      () => Promise.resolve("connected"),
      async (client) => {
        closed = await client;
      }
    );

    const active = connection.get(undefined);

    await expect(active).resolves.toBe("connected");

    connection.close();

    expect(connection.get(undefined)).not.toBe(active);

    await Promise.resolve();

    expect(closed).toBe("connected");
  });
});
