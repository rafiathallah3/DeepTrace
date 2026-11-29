/* global importScripts, Go, runDapTrace */

let wasmReadyPromise = null;

function initWasm() {
  if (wasmReadyPromise) return wasmReadyPromise;
  wasmReadyPromise = (async () => {
    importScripts("/wasm/wasm_exec.js");
    const go = new Go();
    const response = await fetch("/wasm/dap.wasm");
    const bytes = await response.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, go.importObject);
    go.run(instance);
  })();
  return wasmReadyPromise;
}

self.onmessage = async (event) => {
  const { id, source, maxSteps = 1000 } = event.data;
  try {
    await initWasm();
    const rawJson = runDapTrace(source, maxSteps);
    const result = JSON.parse(rawJson);
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
