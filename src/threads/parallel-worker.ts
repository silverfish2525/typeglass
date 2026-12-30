import { attachWorker, workerPort } from "./parallel-worker-core";

const port = workerPort(globalThis);

if (port !== undefined) {
  attachWorker(port);
}
