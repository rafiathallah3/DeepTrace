import type { TraceResult } from "@/types/trace";

const WATCHDOG_TIMEOUT_MS = 3000;

export function runDapInWorker(
  source: string,
  maxSteps = 1000
): Promise<TraceResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker("/wasm/dap.worker.js");
    const requestId = Math.random().toString(36).slice(2);

    const timer = window.setTimeout(() => {
      worker.terminate();
      reject(
        new Error(
          `Execution aborted: exceeded ${WATCHDOG_TIMEOUT_MS / 1000}s watchdog timeout.`
        )
      );
    }, WATCHDOG_TIMEOUT_MS);

    worker.onmessage = (event: MessageEvent) => {
      const { id, ok, result, error } = event.data;
      if (id !== requestId) return;
      window.clearTimeout(timer);
      worker.terminate();
      if (ok) {
        resolve(result as TraceResult);
      } else {
        reject(new Error(error || "WASM execution failed"));
      }
    };

    worker.onerror = (err) => {
      window.clearTimeout(timer);
      worker.terminate();
      reject(new Error(err.message || "Web Worker error"));
    };

    worker.postMessage({ id: requestId, source, maxSteps });
  });
}
