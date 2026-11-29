"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  Columns2,
  Copy,
  Cpu,
  Layers,
  LogOut,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Terminal,
  Users,
  Workflow,
  X,
} from "lucide-react";
import { DapEditor } from "@/components/DapEditor";
import { FlowBlocks } from "@/components/FlowBlocks";
import { FlowChart } from "@/components/FlowChart";
import { MemoryCanvas } from "@/components/MemoryCanvas";
import { ResizeHandle } from "@/components/ResizeHandle";
import { runDapInWorker } from "@/lib/dapWorker";
import type { TraceResult } from "@/types/trace";

interface StarterModule {
  id: string;
  title: string;
  topic: string;
  difficulty: string;
  source_code: string;
}

const FALLBACK_MODULES: StarterModule[] = [
  {
    id: "linked-list-traversal",
    title: "Singly Linked List Traversal",
    topic: "Pointers & Linked Lists",
    difficulty: "intermediate",
    source_code: `program LinkedListTraversal
dictionary
    head, nodeA, nodeB, nodeC, curr : pointer
algorithm
    {{ Allocate and link three nodes }}
    allocate(nodeA)
    allocate(nodeB)
    allocate(nodeC)
    nodeA^.info <- 10
    nodeB^.info <- 20
    nodeC^.info <- 30
    nodeA^.next <- nodeB
    nodeB^.next <- nodeC
    nodeC^.next <- NIL
    head <- nodeA

    {{ Traverse and print each node }}
    curr <- head
    while curr != NIL do
        print curr^.info
        curr <- curr^.next
    endwhile
endprogram`,
  },
  {
    id: "factorial-loop",
    title: "Factorial with For Loop",
    topic: "Loops",
    difficulty: "intro",
    source_code: `program FactorialLoop
dictionary
    n, i : integer
algorithm
    {{ Compute 5! iteratively }}
    n <- 1
    for i = 1 to 5 do
        n <- n * i
    endfor
    print n
endprogram`,
  },
  {
    id: "binary-search",
    title: "Binary Search on Array",
    topic: "Searching & Arrays",
    difficulty: "intermediate",
    source_code: `program BinarySearch
dictionary
    arr : array of integer
    low, high, mid, target, found : integer
algorithm
    {{ Sorted array search for 23 }}
    arr <- [4, 9, 15, 23, 42, 56, 71]
    target <- 23
    low <- 0
    high <- 6
    found <- -1
    while low <= high do
        mid <- (low + high) div 2
        if arr[mid] == target then
            found <- mid
            low <- high + 1
        else
            if arr[mid] < target then
                low <- mid + 1
            else
                high <- mid - 1
            endif
        endif
    endwhile
    print found
endprogram`,
  },
  {
    id: "stack-push-pop",
    title: "Stack Push & Pop (Pointers)",
    topic: "Stacks",
    difficulty: "intermediate",
    source_code: `program StackPointerDemo
dictionary
    top, n1, n2, popped : pointer
algorithm
    {{ Push 100 then 200 onto linked stack }}
    top <- NIL
    allocate(n1)
    n1^.info <- 100
    n1^.next <- top
    top <- n1

    allocate(n2)
    n2^.info <- 200
    n2^.next <- top
    top <- n2
    print top^.info

    {{ Pop top element }}
    popped <- top
    top <- top^.next
    print top^.info
endprogram`,
  },
  {
    id: "bubble-sort",
    title: "Bubble Sort Pass",
    topic: "Sorting",
    difficulty: "intermediate",
    source_code: `program BubbleSortDemo
dictionary
    arr : array of integer
    i, j, temp : integer
algorithm
    {{ Sort 4 elements ascending }}
    arr <- [34, 12, 25, 9]
    for i = 0 to 2 do
        for j = 0 to 2 - i do
            if arr[j] > arr[j + 1] then
                temp <- arr[j]
                arr[j] <- arr[j + 1]
                arr[j + 1] <- temp
            endif
        endfor
    endfor
    print arr
endprogram`,
  },
  {
    id: "recursive-fibonacci",
    title: "Recursive Fibonacci",
    topic: "Recursion",
    difficulty: "advanced",
    source_code: `program RecursiveFibonacci
function fib(n : integer) -> integer
algorithm
    if n <= 1 then
        return n
    endif
    return fib(n - 1) + fib(n - 2)
endfunction

dictionary
    ans : integer
algorithm
    {{ Compute fib(4) recursively }}
    ans <- fib(4)
    print ans
endprogram`,
  },
];

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const LAYOUT_STORAGE_KEY = "deeptrace:layout-sizes";
const DEFAULT_EDITOR_PCT = 34;
const DEFAULT_MEMORY_PCT = 56;
const DEFAULT_OUTPUT_PX = 148;

function clamp(val: number, min: number, max: number) {
  return Math.min(max, Math.max(min, val));
}

type ViewMode = "split" | "memory" | "flow";
type FlowStyle = "flowchart" | "blocks";

export default function HomePage() {
  const [modules, setModules] = useState<StarterModule[]>(FALLBACK_MODULES);
  const [selectedModuleId, setSelectedModuleId] = useState<string>(
    FALLBACK_MODULES[0].id
  );
  const [editorSeed, setEditorSeed] = useState<string>(
    FALLBACK_MODULES[0].source_code
  );
  const [code, setCode] = useState<string>(FALLBACK_MODULES[0].source_code);
  const [trace, setTrace] = useState<TraceResult | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [flowStyle, setFlowStyle] = useState<FlowStyle>("flowchart");
  const [status, setStatus] = useState<string>("Ready · WASM Sandbox");
  const [isRunning, setIsRunning] = useState(false);

  // Resizable pane layout state (persisted in localStorage)
  const [editorPct, setEditorPct] = useState<number>(DEFAULT_EDITOR_PCT);
  const [memoryPct, setMemoryPct] = useState<number>(DEFAULT_MEMORY_PCT);
  const [outputPx, setOutputPx] = useState<number>(DEFAULT_OUTPUT_PX);
  const [layoutLoaded, setLayoutLoaded] = useState(false);
  const mainWorkspaceRef = useRef<HTMLDivElement | null>(null);
  const splitCanvasRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.editorPct === "number") {
          setEditorPct(clamp(parsed.editorPct, 20, 62));
        }
        if (typeof parsed.memoryPct === "number") {
          setMemoryPct(clamp(parsed.memoryPct, 22, 78));
        }
        if (typeof parsed.outputPx === "number") {
          setOutputPx(clamp(parsed.outputPx, 84, 420));
        }
      }
    } catch {
      // Ignore storage errors
    } finally {
      setLayoutLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!layoutLoaded) return;
    try {
      window.localStorage.setItem(
        LAYOUT_STORAGE_KEY,
        JSON.stringify({ editorPct, memoryPct, outputPx })
      );
    } catch {
      // Ignore storage errors
    }
  }, [editorPct, memoryPct, outputPx, layoutLoaded]);

  const handleResizeMain = useCallback((deltaPx: number) => {
    const container = mainWorkspaceRef.current;
    if (!container) return;
    const width = container.getBoundingClientRect().width;
    if (width <= 0) return;
    setEditorPct((prev) => clamp(prev + (deltaPx / width) * 100, 20, 62));
  }, []);

  const handleResizeSplit = useCallback((deltaPx: number) => {
    const container = splitCanvasRef.current;
    if (!container) return;
    const width = container.getBoundingClientRect().width;
    if (width <= 0) return;
    setMemoryPct((prev) => clamp(prev + (deltaPx / width) * 100, 22, 78));
  }, []);

  const handleResizeOutput = useCallback((deltaPx: number) => {
    setOutputPx((prev) => clamp(prev - deltaPx, 84, 420));
  }, []);

  // Study Room state
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [peerCount, setPeerCount] = useState<number>(0);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [joinInput, setJoinInput] = useState("");
  const [roomError, setRoomError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const broadcastStepRef = useRef<((stepIdx: number) => void) | null>(null);

  // Socratic Mentor state (auto-triggered on errors / infinite loops)
  const [mentorOpen, setMentorOpen] = useState(false);
  const [mentorTriggerLabel, setMentorTriggerLabel] = useState<string | null>(
    null
  );
  const [mentorHint, setMentorHint] = useState<string | null>(null);
  const [isLoadingHint, setIsLoadingHint] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/api/modules`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: StarterModule[] | null) => {
        if (data && data.length > 0) {
          setModules(data);
        }
      })
      .catch(() => {});
  }, []);

  const currentStep =
    trace && trace.steps.length > 0 ? trace.steps[stepIdx] : null;

  const updateStep = useCallback((nextIdx: number, broadcast = true) => {
    setStepIdx(nextIdx);
    if (broadcast && broadcastStepRef.current) {
      broadcastStepRef.current(nextIdx);
    }
  }, []);

  const requestMentorHint = useCallback(
    async (opts?: {
      sourceCode?: string;
      line?: number;
      errorMessage?: string;
      errorType?: string;
      triggerLabel?: string;
      currentFrame?: Record<string, string>;
      nextFrame?: Record<string, string>;
    }) => {
      setMentorOpen(true);
      setMentorTriggerLabel(opts?.triggerLabel ?? "On-Demand Help");
      setIsLoadingHint(true);
      try {
        const res = await fetch(`${API_URL}/api/mentor/hint`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source_code: opts?.sourceCode ?? code,
            current_line: opts?.line ?? currentStep?.line ?? 1,
            current_frame: opts?.currentFrame ?? currentStep?.locals ?? {},
            next_frame:
              opts?.nextFrame ?? trace?.steps[stepIdx + 1]?.locals ?? {},
            error_message: opts?.errorMessage,
            error_type: opts?.errorType,
          }),
        });
        if (!res.ok) throw new Error("Mentor unavailable");
        const data = await res.json();
        setMentorHint(data.hint);
      } catch {
        setMentorHint(
          opts?.errorType === "undeclared_variable"
            ? `Check your dictionary/kamus section — every variable used at line ${opts.line} must be declared with its type first. Which variable is missing?`
            : opts?.errorType === "infinite_loop"
            ? `Your loop hit the 1,000-step safety cap near line ${opts.line}. What condition controls the loop, and does the body change it toward stopping?`
            : "Start the FastAPI backend to enable live Gemini Socratic hints."
        );
      } finally {
        setIsLoadingHint(false);
      }
    },
    [code, currentStep, stepIdx, trace]
  );

  function handleSelectModule(moduleId: string) {
    const mod = modules.find((m) => m.id === moduleId);
    if (!mod) return;
    setSelectedModuleId(mod.id);
    setEditorSeed(mod.source_code);
    setCode(mod.source_code);
    setTrace(null);
    setStepIdx(0);
    setMentorOpen(false);
    setMentorHint(null);
    setStatus(`Loaded "${mod.title}"`);
  }

  async function handleRunTrace() {
    setIsRunning(true);
    setStatus("Executing in Go-to-WASM Web Worker...");
    try {
      const result = await runDapInWorker(code, 1000);
      setTrace(result);
      const initialStep =
        result.error && result.steps.length > 0 ? result.steps.length - 1 : 0;
      updateStep(initialStep, true);

      if (result.error) {
        setStatus(
          result.errorType === "infinite_loop"
            ? "Infinite loop detected (1,000-step cap)"
            : `Error at Line ${result.errorLine || "?"}`
        );
        // Auto-trigger Socratic AI Mentor on errors or infinite loops!
        const lastStep =
          result.steps.length > 0 ? result.steps[result.steps.length - 1] : null;
        requestMentorHint({
          sourceCode: code,
          line: result.errorLine || lastStep?.line || 1,
          errorMessage: result.error,
          errorType: result.errorType,
          triggerLabel:
            result.errorType === "infinite_loop"
              ? "Auto-Triggered · Infinite Loop"
              : "Auto-Triggered · Undeclared Variable / Error",
          currentFrame: lastStep?.locals ?? {},
          nextFrame: {},
        });
      } else {
        setMentorOpen(false);
        setStatus(`Traced ${result.steps.length} steps locally`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Trace error";
      setStatus(msg);
      requestMentorHint({
        sourceCode: code,
        line: 1,
        errorMessage: msg,
        errorType: "infinite_loop",
        triggerLabel: "Auto-Triggered · Timeout",
      });
    } finally {
      setIsRunning(false);
    }
  }

  async function handleCreateRoom() {
    setRoomError(null);
    try {
      const res = await fetch(`${API_URL}/api/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          module_id: selectedModuleId,
          guest_nickname: "Student",
        }),
      });
      if (!res.ok) throw new Error("Backend offline");
      const data = await res.json();
      setRoomCode(data.invite_code);
      setPeerCount(1);
      setStatus(`Study Room ${data.invite_code} live`);
    } catch {
      setRoomError("Could not reach FastAPI backend at " + API_URL);
    }
  }

  async function handleJoinRoom() {
    const cleanCode = joinInput.trim().toUpperCase();
    if (!cleanCode) return;
    setRoomError(null);
    try {
      const res = await fetch(`${API_URL}/api/rooms/${cleanCode}`);
      if (!res.ok) {
        setRoomError(`Room "${cleanCode}" not found. Check the invite code.`);
        return;
      }
      const data = await res.json();
      setRoomCode(data.invite_code);
      setJoinInput("");
      setRoomModalOpen(false);
      setStatus(`Joined Study Room ${data.invite_code}`);
    } catch {
      setRoomError("Could not reach FastAPI backend at " + API_URL);
    }
  }

  function handleLeaveRoom() {
    setRoomCode(null);
    setPeerCount(0);
    setRoomModalOpen(false);
    setStatus("Left Study Room (Solo mode)");
  }

  function handleCopyRoom() {
    if (!roomCode) return;
    navigator.clipboard.writeText(roomCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <main className="flex h-screen flex-col bg-[#F8FAFC] text-slate-900">
      {/* Slim Elevated Navbar */}
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <Cpu className="h-4 w-4" />
            </div>
            <div>
              <span className="text-sm font-bold tracking-tight text-slate-900">
                DeepTrace
              </span>
              <span className="ml-2 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-indigo-100">
                DAP Lab
              </span>
            </div>
          </div>

          <div className="h-5 w-px bg-slate-200" />

          {/* Starter Module Switcher */}
          <div className="flex items-center gap-2">
            <BookOpen className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={selectedModuleId}
              onChange={(e) => handleSelectModule(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus:outline-none"
            >
              {modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({m.topic})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 2xl:inline-flex">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                trace?.error ? "bg-rose-500" : "bg-emerald-500"
              }`}
            />
            {status}
          </span>

          {/* Study Room Button */}
          <button
            onClick={() => setRoomModalOpen(true)}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-xs transition ${
              roomCode
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Users
              className={`h-3.5 w-3.5 ${
                roomCode ? "text-emerald-600" : "text-slate-500"
              }`}
            />
            {roomCode ? (
              <>
                <span>Room {roomCode}</span>
                <span className="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                  {peerCount || 1} online
                </span>
              </>
            ) : (
              "Study Room"
            )}
          </button>

          {/* Optional Manual Mentor Trigger */}
          <button
            onClick={() => requestMentorHint()}
            className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100"
            title="Ask Socratic AI Mentor"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Mentor
          </button>

          {/* Primary Run Button */}
          <button
            onClick={handleRunTrace}
            disabled={isRunning}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {isRunning ? "Running..." : "Run Trace"}
          </button>
        </div>
      </header>

      {/* Main Resizable Split Workspace */}
      <div
        ref={mainWorkspaceRef}
        className="flex flex-1 flex-col gap-2 overflow-hidden p-3 lg:flex-row lg:gap-0"
      >
        {/* Left Pane: DAP Editor + Vertical Resizer + Docked Output Console */}
        <section
          style={{ flexBasis: `${editorPct}%` }}
          className="flex min-h-0 min-w-0 flex-col overflow-hidden lg:shrink-0 lg:grow-0"
        >
          <div className="flex min-h-[140px] flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  program.dap
                </span>
                {roomCode && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                    Yjs Live
                  </span>
                )}
              </div>
              {currentStep && (
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200">
                  Line {currentStep.line}
                </span>
              )}
            </div>
            <div className="flex-1 overflow-hidden">
              <DapEditor
                key={`${selectedModuleId}-${roomCode ?? "solo"}`}
                initialCode={editorSeed}
                roomCode={roomCode}
                activeLine={trace?.errorLine ?? currentStep?.line ?? null}
                onChange={setCode}
                onPeersChange={setPeerCount}
                onRemoteStep={(remoteIdx) => setStepIdx(remoteIdx)}
                broadcastStepRef={broadcastStepRef}
              />
            </div>
          </div>

          <ResizeHandle
            direction="vertical"
            onResize={handleResizeOutput}
            onReset={() => setOutputPx(DEFAULT_OUTPUT_PX)}
            ariaLabel="Resize editor and output console"
          />

          {/* Docked Output Console */}
          <div
            style={{ height: `${outputPx}px` }}
            className="flex shrink-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Terminal className="h-3.5 w-3.5 text-indigo-600" />
                Output Console
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                stdout (step {trace ? stepIdx + 1 : 0})
              </span>
            </div>
            <pre className="flex-1 overflow-auto bg-slate-50/40 px-4 py-2.5 font-mono text-xs leading-relaxed text-slate-800">
              {trace?.error && (
                <span className="mb-1.5 block font-semibold text-rose-600">
                  [ERROR] {trace.error}
                </span>
              )}
              {currentStep?.stdout
                ? currentStep.stdout
                : trace && !trace.error
                ? "(no output printed up to this step)"
                : !trace
                ? "Click Run Trace to see program output here..."
                : ""}
            </pre>
          </div>
        </section>

        <ResizeHandle
          direction="horizontal"
          onResize={handleResizeMain}
          onReset={() => setEditorPct(DEFAULT_EDITOR_PCT)}
          className="hidden lg:flex"
          ariaLabel="Resize editor and visualizer"
        />

        {/* Right Pane: 2-Column Visualization (Memory + Flowchart / Flow Blocks) */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden">
          <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            {/* View Mode Header */}
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2">
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold text-slate-700">
                  Execution Visualizer
                </span>
                <div className="flex items-center gap-2.5 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-indigo-500" />
                    Memory
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    Heap
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    Flow
                  </span>
                </div>
              </div>

              {/* Segmented Toggle: Split | Memory | Flow */}
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-[11px] font-medium">
                <button
                  onClick={() => setViewMode("split")}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                    viewMode === "split"
                      ? "bg-white text-indigo-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Columns2 className="h-3 w-3" />
                  Split
                </button>
                <button
                  onClick={() => setViewMode("memory")}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                    viewMode === "memory"
                      ? "bg-white text-indigo-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Layers className="h-3 w-3" />
                  Memory
                </button>
                <button
                  onClick={() => setViewMode("flow")}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                    viewMode === "flow"
                      ? "bg-white text-indigo-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Workflow className="h-3 w-3" />
                  Flow
                </button>
              </div>
            </div>

            {/* Error Alert Strip */}
            {trace?.error && (
              <div className="flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                <span className="font-medium">{trace.error}</span>
              </div>
            )}

            {/* Split / Memory / Flow Canvas Area */}
            <div
              ref={splitCanvasRef}
              className={`flex flex-1 overflow-hidden ${
                viewMode === "split" ? "flex-col md:flex-row" : "flex-col"
              }`}
            >
              {(viewMode === "split" || viewMode === "memory") && (
                <div
                  style={
                    viewMode === "split"
                      ? { flexBasis: `${memoryPct}%` }
                      : undefined
                  }
                  className={`flex min-h-0 min-w-0 flex-col overflow-hidden ${
                    viewMode === "split"
                      ? "md:shrink-0 md:grow-0"
                      : "flex-1"
                  }`}
                >
                  {viewMode === "split" && (
                    <div className="border-b border-slate-100 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-500">
                      Memory & Pointers (Declared Types + Heap)
                    </div>
                  )}
                  <div className="flex-1 overflow-hidden">
                    <MemoryCanvas step={currentStep} />
                  </div>
                </div>
              )}

              {viewMode === "split" && (
                <ResizeHandle
                  direction="horizontal"
                  onResize={handleResizeSplit}
                  onReset={() => setMemoryPct(DEFAULT_MEMORY_PCT)}
                  className="hidden bg-slate-50/60 md:flex"
                  ariaLabel="Resize memory and flow panes"
                />
              )}

              {(viewMode === "split" || viewMode === "flow") && (
                <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                  <div className="flex items-center justify-between border-b border-slate-100 bg-white px-3 py-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">
                      {flowStyle === "flowchart"
                        ? "Execution Flowchart (ISO)"
                        : "Visual Flow Blocks"}
                    </span>
                    <div className="inline-flex rounded-md border border-slate-200 bg-slate-100/80 p-0.5 text-[10px] font-semibold">
                      <button
                        onClick={() => setFlowStyle("flowchart")}
                        className={`rounded px-2 py-0.5 transition ${
                          flowStyle === "flowchart"
                            ? "bg-white text-indigo-700 shadow-xs"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        Flowchart
                      </button>
                      <button
                        onClick={() => setFlowStyle("blocks")}
                        className={`rounded px-2 py-0.5 transition ${
                          flowStyle === "blocks"
                            ? "bg-white text-indigo-700 shadow-xs"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        Blocks
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-hidden">
                    {flowStyle === "flowchart" ? (
                      <FlowChart
                        source={code}
                        steps={trace?.steps ?? []}
                        currentStepIdx={stepIdx}
                        errorLine={trace?.errorLine}
                        onSelectStep={(idx) => updateStep(idx, true)}
                      />
                    ) : (
                      <FlowBlocks
                        source={code}
                        step={currentStep}
                        errorLine={trace?.errorLine}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Playback Timeline Scrubber */}
            <div className="flex items-center gap-3 border-t border-slate-200 bg-white px-4 py-2.5">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => updateStep(Math.max(0, stepIdx - 1))}
                  disabled={!trace || stepIdx === 0}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                  title="Previous step"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() =>
                    updateStep(
                      trace ? Math.min(trace.steps.length - 1, stepIdx + 1) : 0
                    )
                  }
                  disabled={!trace || stepIdx >= trace.steps.length - 1}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                  title="Next step"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                </button>
              </div>

              <input
                type="range"
                min={0}
                max={trace ? Math.max(0, trace.steps.length - 1) : 0}
                value={stepIdx}
                disabled={!trace || trace.steps.length <= 1}
                onChange={(e) => updateStep(Number(e.target.value))}
                className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-200 accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
              />

              <span className="min-w-[88px] text-right font-mono text-xs font-medium text-slate-600">
                {trace
                  ? `Step ${stepIdx + 1} / ${trace.steps.length}`
                  : "Step 0 / 0"}
              </span>
            </div>
          </div>

          {/* Smart Auto-Triggered Socratic AI Mentor Card */}
          {mentorOpen && (
            <div className="flex items-start justify-between gap-4 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50/90 via-white to-white p-3.5 shadow-sm">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      Socratic AI Mentor
                    </span>
                    {mentorTriggerLabel && (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                        {mentorTriggerLabel}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">
                    {isLoadingHint
                      ? "Analyzing your DAP trace to craft a guiding question..."
                      : mentorHint}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setMentorOpen(false)}
                className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                title="Dismiss mentor"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Online Study Room Modal */}
      {roomModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-slate-900">
                  Collaborative Study Room
                </h2>
              </div>
              <button
                onClick={() => setRoomModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <p className="text-xs leading-relaxed text-slate-600">
                Study together in real time! Peers in the same room share the{" "}
                <strong className="text-slate-800">DAP code editor</strong>{" "}
                (via Yjs CRDTs) and{" "}
                <strong className="text-slate-800">
                  synchronized playback steps
                </strong>{" "}
                while running code safely in their own browser WASM sandbox.
              </p>

              {roomCode ? (
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-900">
                      Active Room Invite Code
                    </span>
                    <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                      {peerCount || 1} peer{(peerCount || 1) > 1 ? "s" : ""}{" "}
                      online
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-center font-mono text-base font-bold tracking-widest text-emerald-900">
                      {roomCode}
                    </code>
                    <button
                      onClick={handleCopyRoom}
                      className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                  <button
                    onClick={handleLeaveRoom}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-white py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Leave Study Room
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <button
                    onClick={handleCreateRoom}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500"
                  >
                    <Users className="h-4 w-4" />
                    Create New Study Room
                  </button>

                  <div className="flex items-center gap-3 text-[11px] text-slate-400">
                    <div className="h-px flex-1 bg-slate-200" />
                    <span>OR JOIN WITH CODE</span>
                    <div className="h-px flex-1 bg-slate-200" />
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={joinInput}
                      onChange={(e) => setJoinInput(e.target.value)}
                      placeholder="Enter 8-char invite code..."
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs uppercase tracking-wider text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      onClick={handleJoinRoom}
                      disabled={!joinInput.trim()}
                      className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                    >
                      Join
                    </button>
                  </div>
                </div>
              )}

              {roomError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {roomError}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
