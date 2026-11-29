# DeepTrace

**Collaborative Algorithm Visualizer and Study Lab for Introductory Programming (STACK 2026)**

DeepTrace runs **DAP** (academic pseudocode) 100% client-side in a Go-to-WebAssembly Web Worker, visualizes execution traces (call stack, variables, pointers, linked lists) with React Flow + HTML5 Canvas, syncs collaborative study rooms via Yjs CRDTs over FastAPI WebSockets, and provides an on-demand Socratic AI Mentor powered by Google Gemini.

## Monorepo Structure

```text
DeepTrace/
├── docker-compose.yml     # PostgreSQL 16 for local dev
├── .env.example           # Shared environment template
├── frontend/              # Next.js App Router + TypeScript + Tailwind + CodeMirror 6 + Yjs + React Flow
├── backend/               # FastAPI + SQLAlchemy (async) + Alembic + Yjs WS Relay + Gemini Socratic Proxy
└── wasm/                  # Go-to-WASM bridge targeting DAP (compiles to frontend/public/wasm/dap.wasm)
```

## Quickstart

### 1. Start PostgreSQL
```bash
cp .env.example .env
docker compose up -d
```

### 2. Build the Go-to-WASM DAP Sandbox
```bash
cd wasm
./build.sh
```

### 3. Run the FastAPI Backend
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 4. Run the Next.js Frontend
```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).
