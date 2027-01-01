export interface Connection<Input, Value> {
  readonly get: (input: Input) => Promise<Value>;
  readonly close: () => void;
}

export const createConnection = <Input, Value>(
  connect: (input: Input) => Promise<Value>,
  close: (client: Promise<Value>) => Promise<void>
): Connection<Input, Value> => {
  let current: Promise<Value> | null = null;

  return {
    get: (input): Promise<Value> => {
      if (current === null) {
        const client = connect(input);
        current = client;
        void (async (): Promise<void> => {
          const [result] = await Promise.allSettled([client]);

          if (result.status === "rejected") {
            current = null;
          }
        })();
      }

      return current;
    },
    close: (): void => {
      if (current !== null) {
        const client = current;
        current = null;
        void Promise.allSettled([close(client)]);
      }
    },
  };
};
