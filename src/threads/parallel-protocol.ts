import manifest from "../../package.json" with { type: "json" };
import { at as readAt } from "../internal/array";

export { at } from "../internal/array";

export const PARALLEL_PROTOCOL = "typeglass/parallel";
export const PARALLEL_VERSION: string = manifest.version;

export const check: (condition: boolean, message: string) => asserts condition = (
  condition,
  message
) => {
  if (!condition) {
    throw new TypeError(message);
  }
};

export interface FrameData {
  readonly ints: readonly Int32Array[];
  readonly floats: readonly Float64Array[];
  readonly texts: readonly string[];
}

export interface Frame extends FrameData {
  readonly protocol: string;
  readonly version: string;
  readonly kind: string;
  readonly job: number;
  readonly part: number;
}

export interface Split<Snapshot> {
  readonly shared: FrameData;
  readonly parts: readonly FrameData[];
  readonly snapshot: Snapshot;
}

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Messages and events arrive from another thread checked by parseFrame.
export type Listener = (value: unknown) => void;

export interface EventPort {
  readonly postMessage: (message: Frame, transfer: ArrayBuffer[]) => void;
  readonly on?: (type: string, listener: Listener) => void;
  readonly off?: (type: string, listener: Listener) => void;
  readonly addEventListener?: (type: string, listener: Listener) => void;
  readonly removeEventListener?: (type: string, listener: Listener) => void;
  readonly ref?: () => void;
  readonly unref?: () => void;
}

export interface WorkerLike extends EventPort {
  // oxlint-disable-next-line typescript/no-invalid-void-type -- Browser workers terminate synchronously while Node returns a promise.
  readonly terminate?: () => Promise<number> | void;
}

// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Frames arrive as unknown fields until parseFrame checks them.
type Fields = Readonly<Record<string, unknown>>;

const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null;
const isList = (value: unknown): value is readonly unknown[] => Array.isArray(value);

const isInt32 = (value: unknown): value is Int32Array =>
  ArrayBuffer.isView(value) && Object.prototype.toString.call(value) === "[object Int32Array]";

const isFloat64 = (value: unknown): value is Float64Array =>
  ArrayBuffer.isView(value) && Object.prototype.toString.call(value) === "[object Float64Array]";

const EMPTY: FrameData = { ints: [], floats: [], texts: [] };

const viewList = <Value>(
  values: Fields,
  key: string,
  guard: (item: unknown) => item is Value
): Value[] => {
  const raw = Object.hasOwn(values, key) ? values[key] : undefined;
  check(isList(raw), `Parallel frame ${key} must be a list`);
  const result: Value[] = [];

  for (const item of raw) {
    check(guard(item), `Parallel frame ${key} contains a wrong value`);
    result.push(item);
  }

  return result;
};

const textField = (values: Fields, key: string): string => {
  const value = Object.hasOwn(values, key) ? values[key] : undefined;
  check(typeof value === "string", `Parallel frame ${key} must be a string`);

  return value;
};

const integerField = (values: Fields, key: string, minimum: number): number => {
  const value = Object.hasOwn(values, key) ? values[key] : undefined;
  check(
    typeof value === "number" && Number.isSafeInteger(value) && value >= minimum,
    `Parallel frame ${key} must be an integer`
  );

  return value;
};

export const sizeAt = (view: Int32Array, index: number, message: string): number => {
  const value = readAt(view, index);

  check(value >= 0, message);

  return value;
};

export const checkViews = (
  data: FrameData,
  name: string,
  ints: number,
  floats: number,
  texts?: number
): void => {
  check(
    data.ints.length === ints &&
      data.floats.length === floats &&
      (texts === undefined || data.texts.length === texts),
    `${name} has the wrong number of views`
  );
};

export const makeFrame = (
  kind: string,
  job: number,
  part: number,
  data: FrameData = EMPTY
): Frame => ({
  protocol: PARALLEL_PROTOCOL,
  version: PARALLEL_VERSION,
  kind,
  job,
  part,
  ...data,
});

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- The frame is untrusted input from another thread.
export const parseFrame = (value: unknown): Frame => {
  check(isFields(value), "Parallel frame must be an object");
  const protocol = textField(value, "protocol");
  check(protocol === PARALLEL_PROTOCOL, `Unexpected parallel protocol ${protocol}`);
  const version = textField(value, "version");
  check(
    version === PARALLEL_VERSION,
    `Parallel worker version ${version} does not match ${PARALLEL_VERSION}`
  );
  const kind = textField(value, "kind");
  check(kind.length > 0, "Parallel frame kind must not be empty");
  const job = integerField(value, "job", 0);
  const part = integerField(value, "part", -1);

  return makeFrame(kind, job, part, {
    ints: viewList(value, "ints", (item): item is Int32Array => isInt32(item)),
    floats: viewList(value, "floats", (item): item is Float64Array => isFloat64(item)),
    texts: viewList(value, "texts", (item): item is string => typeof item === "string"),
  });
};

export interface ListenHandlers {
  readonly message: Listener;
  readonly error?: Listener;
  readonly exit?: Listener;
  readonly messageerror?: Listener;
}

export const listen = (port: EventPort, handlers: ListenHandlers): (() => void) => {
  const add = (port.on ?? port.addEventListener)?.bind(port);
  const remove = (port.off ?? port.removeEventListener)?.bind(port);

  check(add !== undefined && remove !== undefined, "Parallel port has no message listener");

  const node = port.on !== undefined;

  const entries: (readonly [string, Listener | undefined])[] = [
    ["message", handlers.message],
    ["error", handlers.error],
    ["exit", handlers.exit],
    ["messageerror", handlers.messageerror],
  ];

  const pairs: (readonly [string, Listener])[] = [];

  for (const [type, handler] of entries) {
    if (handler === undefined || (!node && type === "exit")) {
      continue;
    }

    const listener: Listener = node
      ? handler
      : (event) => {
          if (typeof event === "object" && event !== null && "data" in event) {
            handler(event.data);
          } else {
            handler(event);
          }
        };

    add(type, listener);
    pairs.push([type, listener]);
  }

  return () => {
    for (const [type, listener] of pairs.splice(0)) {
      remove(type, listener);
    }
  };
};

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Thrown values from workers are untrusted.
export const describeError = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  if (typeof error === "object" && error !== null && "message" in error) {
    const { message } = error;

    if (typeof message === "string") {
      return message;
    }
  }

  if (typeof error === "object" && error !== null && "type" in error && error.type === "error") {
    return "the worker file could not be loaded";
  }

  return String(error);
};

export const buffersOf = (data: FrameData): ArrayBuffer[] => {
  const buffers: ArrayBuffer[] = [];

  for (const view of [...data.ints, ...data.floats]) {
    const { buffer } = view;

    if (buffer instanceof ArrayBuffer) {
      buffers.push(buffer);
    }
  }

  return buffers;
};

export const splitRanges = (total: number, parts: number): (readonly [number, number])[] => {
  const count = Math.min(total, Math.max(1, parts));
  const ranges: [number, number][] = [];

  for (let index = 0; index < count; index += 1) {
    const start = Math.floor((index * total) / count);
    ranges.push([start, Math.floor(((index + 1) * total) / count) - start]);
  }

  return ranges;
};

export const countMatches = (
  counts: Int32Array,
  length: number,
  factor: number,
  name: string,
  exact?: number
): void => {
  let sum = 0;

  for (const value of counts) {
    check(value >= 0 && (exact === undefined || value === exact), `${name} counts are invalid`);
    sum += value;
  }

  check(sum * factor === length, `${name} counts do not add up`);
};
