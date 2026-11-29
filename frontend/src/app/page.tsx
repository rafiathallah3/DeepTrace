"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  Check,
  Copy,
  Cpu,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Users,
} from "lucide-react";
import { DapEditor } from "@/components/DapEditor";
import { MemoryCanvas } from "@/components/MemoryCanvas";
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
    id: "linked-list-insert",
    title: "Singly Linked List Pointer Trace",
    topic: "Pointers & Linked Lists",
    difficulty: "intermediate",
    source_code: `program LinkedListIntro
dictionary
    head, nodeA, nodeB : pointer
algorithm
    {{ Allocate two linked-list nodes }}
    allocate(nodeA)
    allocate(nodeB)
    nodeA^.info <- 10
    nodeB^.info <- 20
    head <- nodeA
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
];

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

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
  const [status, setStatus] = useState<string>("Ready · WASM Sandbox");
  const [isRunning, setIsRunning] = useState(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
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
      .catch(() => {
        // Keep local fallback modules if backend is offline
      });
  }, []);

  const currentStep =
    trace && trace.steps.length > 0 ? trace.steps[stepIdx] : null;

  function handleSelectModule(moduleId: string) {
    const mod = modules.find((m) => m.id === moduleId);
    if (!mod) return;
    setSelectedModuleId(mod.id);
    setEditorSeed(mod.source_code);
    setCode(mod.source_code);
    setTrace(null);
    setStepIdx(0);
    setMentorHint(null);
    setStatus(`Loaded "${mod.title}"`);
  }

  async function handleRunTrace() {
    setIsRunning(true);
    setStatus("Executing in Go-to-WASM Web Worker...");
    try {
      const result = await runDapInWorker(code, 1000);
      setTrace(result);
      setStepIdx(0);
      setStatus(
        result.fuelExhausted
          ? `Stopped at 1,000-step fuel cap (${result.steps.length} steps)`
          : `Traced ${result.steps.length} steps locally`
      );
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Trace error");
    } finally {
      setIsRunning(false);
    }
  }

  async function handleCreateRoom() {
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
      setStatus(`Study Room ${data.invite_code} live (Yjs synced)`);
    } catch {
      setStatus("Could not reach FastAPI backend at " + API_URL);
    }
  }

  function handleCopyRoom() {
    if (!roomCode) return;
    navigator.clipboard.writeText(roomCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleAskMentor() {
    setIsLoadingHint(true);
    try {
      const res = await fetch(`${API_URL}/api/mentor/hint`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_code: code,
          current_line: currentStep?.line ?? 1,
          current_frame: currentStep?.locals ?? {},
          next_frame: trace?.steps[stepIdx + 1]?.locals ?? {},
        }),
      });
      if (!res.ok) throw new Error("Mentor unavailable");
      const data = await res.json();
      setMentorHint(data.hint);
    } catch {
      setMentorHint(
        "Start the FastAPI backend to enable the Socratic AI Mentor."
      );
    } finally {
      setIsLoadingHint(false);
    }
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

        <div className="flex items-center gap-2.5">
          {/* Status Pill */}
          <span className="hidden items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 xl:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {status}
          </span>

          {/* Study Room Control */}
          {roomCode ? (
            <button
              onClick={handleCopyRoom}
              className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
              title="Copy Study Room Invite Code"
            >
              <Users className="h-3.5 w-3.5 text-emerald-600" />
              Room: {roomCode}
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3 w-3 text-emerald-500" />
              )}
            </button>
          ) : (
            <button
              onClick={handleCreateRoom}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <Users className="h-3.5 w-3.5 text-slate-500" />
              New Study Room
            </button>
          )}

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

      {/* Focused Split-Pane Workspace */}
      <div className="grid flex-1 grid-cols-1 gap-4 overflow-hidden p-4 lg:grid-cols-12">
        {/* Left Pane: DAP Pseudocode Editor */}
        <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-700">
                program.dap
              </span>
              <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                CodeMirror 6 · Yjs
              </span>
            </div>
            {currentStep && (
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200">
                Executing Line {currentStep.line}
              </span>
            )}
          </div>
          <div className="flex-1 overflow-hidden">
            <DapEditor
              key={`${selectedModuleId}-${roomCode ?? "solo"}`}
              initialCode={editorSeed}
              roomCode={roomCode}
              activeLine={currentStep?.line ?? null}
              onChange={setCode}
            />
          </div>
        </section>

        {/* Right Pane: Memory Canvas + Scrubber + Socratic Mentor */}
        <section className="flex flex-col gap-3 overflow-hidden lg:col-span-7">
          {/* Interactive Memory Canvas Card */}
          <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
              <span className="text-xs font-semibold text-slate-700">
                Interactive Memory Canvas
              </span>
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-indigo-500" />
                  Stack Frame
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Heap / Pointer
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-hidden">
              <MemoryCanvas step={currentStep} />
            </div>

            {/* Playback Timeline Scrubber */}
            <div className="flex items-center gap-3 border-t border-slate-200 bg-white px-4 py-2.5">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  disabled={!trace || stepIdx === 0}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                  title="Previous step"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() =>
                    setStepIdx((i) =>
                      trace ? Math.min(trace.steps.length - 1, i + 1) : 0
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
                onChange={(e) => setStepIdx(Number(e.target.value))}
                className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-200 accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
              />

              <span className="min-w-[82px] text-right font-mono text-xs font-medium text-slate-600">
                {trace
                  ? `Step ${stepIdx + 1} / ${trace.steps.length}`
                  : "Step 0 / 0"}
              </span>
            </div>
          </div>

          {/* Socratic AI Mentor Card */}
          <div className="flex items-start justify-between gap-4 rounded-xl border border-indigo-100 bg-gradient-to-r from-indigo-50/70 via-white to-white p-3.5 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  Socratic AI Mentor
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  {mentorHint ||
                    "Stuck on a pointer reassignment or loop invariant? Ask the mentor for a guiding question without spoiling the answer."}
                </p>
              </div>
            </div>

            <button
              onClick={handleAskMentor}
              disabled={isLoadingHint}
              className="shrink-0 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 shadow-xs transition hover:bg-indigo-50 disabled:opacity-60"
            >
              {isLoadingHint ? "Thinking..." : "Ask Mentor"}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
