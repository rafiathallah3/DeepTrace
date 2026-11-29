#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_DIR="${SCRIPT_DIR}/../frontend/public/wasm"
mkdir -p "${OUT_DIR}"

echo "Building Go-to-WASM DAP sandbox..."
cd "${SCRIPT_DIR}"
GOOS=js GOARCH=wasm go build -o "${OUT_DIR}/dap.wasm" .

GOROOT="$(go env GOROOT)"
if [ -f "${GOROOT}/lib/wasm/wasm_exec.js" ]; then
  cp "${GOROOT}/lib/wasm/wasm_exec.js" "${OUT_DIR}/wasm_exec.js"
elif [ -f "${GOROOT}/misc/wasm/wasm_exec.js" ]; then
  cp "${GOROOT}/misc/wasm/wasm_exec.js" "${OUT_DIR}/wasm_exec.js"
else
  echo "Warning: wasm_exec.js not found in GOROOT (${GOROOT})" >&2
  exit 1
fi

echo "Done: ${OUT_DIR}/dap.wasm and wasm_exec.js"
