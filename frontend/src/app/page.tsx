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
  MessageSquare,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
  Sparkles,
  Target,
  Terminal,
  User,
  Users,
  Workflow,
  X,
} from "lucide-react";
import { DapEditor } from "@/components/DapEditor";
import { FlowBlocks } from "@/components/FlowBlocks";
import { FlowChart } from "@/components/FlowChart";
import { MemoryCanvas } from "@/components/MemoryCanvas";
import { ResizeHandle } from "@/components/ResizeHandle";
import { RoomChat } from "@/components/RoomChat";
import { runDapInWorker } from "@/lib/dapWorker";
import type {
  ChatMessage,
  RoomMember,
  RoomMeta,
  RoomSummary,
  StepRef,
} from "@/types/room";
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
    nodeA->info <- 10
    nodeB->info <- 20
    nodeC->info <- 30
    nodeA->next <- nodeB
    nodeB->next <- nodeC
    nodeC->next <- NIL
    head <- nodeA

    {{ Traverse and print each node }}
    curr <- head
    while curr != NIL do
        print curr->info
        curr <- curr->next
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
    n1->info <- 100
    n1->next <- top
    top <- n1

    allocate(n2)
    n2->info <- 200
    n2->next <- top
    top <- n2
    print top->info

    {{ Pop top element }}
    popped <- top
    top <- top->next
    print top->info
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
  const [roomMeta, setRoomMeta] = useState<RoomMeta>({
    title: "",
    topic: "",
    hostName: "",
  });
  const [peerCount, setPeerCount] = useState<number>(0);
  const [roomMembers, setRoomMembers] = useState<RoomMember[]>([]);
  const [selfMember, setSelfMember] = useState<RoomMember | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;

  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [activeRooms, setActiveRooms] = useState<RoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [roomTitleInput, setRoomTitleInput] = useState("");
  const [roomTopicInput, setRoomTopicInput] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [identityLoaded, setIdentityLoaded] = useState(false);

  const [joinInput, setJoinInput] = useState("");
  const [roomError, setRoomError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const broadcastStepRef = useRef<((stepIdx: number) => void) | null>(null);
  const broadcastRunRef = useRef<((stepIdx: number) => void) | null>(null);
  const replaceCodeRef = useRef<((nextCode: string) => void) | null>(null);
  const sendChatRef = useRef<
    ((text: string, stepRef: StepRef | null) => void) | null
  >(null);
  const codeRef = useRef<string>(code);
  codeRef.current = code;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("deeptrace:user-identity");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.displayName === "string") {
          setDisplayName(parsed.displayName);
        }
        if (typeof parsed.isAnonymous === "boolean") {
          setIsAnonymous(parsed.isAnonymous);
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      setIdentityLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!identityLoaded) return;
    try {
      window.localStorage.setItem(
        "deeptrace:user-identity",
        JSON.stringify({ displayName, isAnonymous })
      );
    } catch {
      // ignore storage errors
    }
  }, [displayName, isAnonymous, identityLoaded]);

  const fetchActiveRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch(`${API_URL}/api/rooms`);
      if (res.ok) {
        const data: RoomSummary[] = await res.json();
        setActiveRooms(data);
      }
    } catch {
      // ignore network error when listing
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    if (roomModalOpen) {
      fetchActiveRooms();
    }
  }, [roomModalOpen, fetchActiveRooms]);

  const handleChatHistory = useCallback((history: ChatMessage[]) => {
    setChatMessages(history);
  }, []);

  const handleChatMessage = useCallback((msg: ChatMessage) => {
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
    if (!chatOpenRef.current && msg.kind === "user") {
      setUnreadCount((c) => c + 1);
    }
  }, []);

  const handleSendChat = useCallback((text: string, stepRef: StepRef | null) => {
    sendChatRef.current?.(text, stepRef);
  }, []);

  const handleToggleChat = useCallback(() => {
    setChatOpen((prev) => {
      const next = !prev;
      if (next) setUnreadCount(0);
      return next;
    });
  }, []);

  // Socratic Mentor state (auto-triggered on errors / infinite loops / wrong predictions)
  const [mentorOpen, setMentorOpen] = useState(false);
  const [mentorTriggerLabel, setMentorTriggerLabel] = useState<string | null>(
    null
  );
  const [mentorHint, setMentorHint] = useState<string | null>(null);
  const [isLoadingHint, setIsLoadingHint] = useState(false);

  // Guided State Prediction state
  const [predictMode, setPredictMode] = useState(false);
  const [pendingPrediction, setPendingPrediction] = useState<{
    targetStepIdx: number;
    line: number;
    varName: string;
    expectedValue: string;
  } | null>(null);
  const [predictionInput, setPredictionInput] = useState("");
  const [predictionFeedback, setPredictionFeedback] = useState<{
    kind: "correct" | "wrong";
    message: string;
  } | null>(null);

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
    setPendingPrediction(null);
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
      studentGuess?: string;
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
            student_guess: opts?.studentGuess,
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

  const findPredictionTarget = useCallback(
    (
      cur: TraceResult["steps"][number],
      next: TraceResult["steps"][number]
    ): { varName: string; expectedValue: string } | null => {
      for (const [key, nextVal] of Object.entries(next.locals)) {
        if (key === "return" || nextVal === "null") continue;
        if (cur.locals[key] !== nextVal) {
          return { varName: key, expectedValue: nextVal };
        }
      }
      const prevHeap = new Map(cur.heap.map((h) => [h.id, h]));
      for (const node of next.heap) {
        const old = prevHeap.get(node.id);
        for (const [field, val] of Object.entries(node.data)) {
          if (val !== "?" && old?.data[field] !== val) {
            return { varName: `${node.label}->${field}`, expectedValue: val };
          }
        }
        if (old && node.next && old.next !== node.next) {
          return { varName: `${node.label}->next`, expectedValue: node.next };
        }
      }
      return null;
    },
    []
  );

  const handleStepForward = useCallback(() => {
    if (!trace || stepIdx >= trace.steps.length - 1) return;
    const nextIdx = stepIdx + 1;
    if (predictMode) {
      const target = findPredictionTarget(
        trace.steps[stepIdx],
        trace.steps[nextIdx]
      );
      if (target) {
        setPendingPrediction({
          targetStepIdx: nextIdx,
          line: trace.steps[nextIdx].line,
          varName: target.varName,
          expectedValue: target.expectedValue,
        });
        setPredictionInput("");
        setPredictionFeedback(null);
        return;
      }
    }
    setPredictionFeedback(null);
    updateStep(nextIdx);
  }, [findPredictionTarget, predictMode, stepIdx, trace, updateStep]);

  const handleCheckPrediction = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!pendingPrediction) return;
      const guess = predictionInput.trim();
      if (!guess) return;
      const expected = pendingPrediction.expectedValue.trim();
      if (guess.toLowerCase() === expected.toLowerCase()) {
        setPredictionFeedback({
          kind: "correct",
          message: `Correct! ${pendingPrediction.varName} becomes ${expected}.`,
        });
        const nextIdx = pendingPrediction.targetStepIdx;
        setPendingPrediction(null);
        setPredictionInput("");
        updateStep(nextIdx);
      } else {
        setPredictionFeedback({
          kind: "wrong",
          message: `Not quite — try again or use the Socratic hint below.`,
        });
        requestMentorHint({
          triggerLabel: "Prediction Hint",
          line: pendingPrediction.line,
          studentGuess: `${pendingPrediction.varName} = ${guess}`,
          currentFrame: trace?.steps[stepIdx]?.locals ?? {},
          nextFrame:
            trace?.steps[pendingPrediction.targetStepIdx]?.locals ?? {},
        });
      }
    },
    [pendingPrediction, predictionInput, requestMentorHint, stepIdx, trace, updateStep]
  );

  function handleSelectModule(moduleId: string) {
    const mod = modules.find((m) => m.id === moduleId);
    if (!mod) return;
    setSelectedModuleId(mod.id);
    setEditorSeed(mod.source_code);
    setCode(mod.source_code);
    codeRef.current = mod.source_code;
    if (roomCode && replaceCodeRef.current) {
      replaceCodeRef.current(mod.source_code);
    }
    setTrace(null);
    setStepIdx(0);
    setMentorOpen(false);
    setMentorHint(null);
    setStatus(`Loaded "${mod.title}"`);
  }

  const executeTrace = useCallback(
    async (
      sourceToRun: string,
      opts?: { broadcast?: boolean; targetStepIdx?: number }
    ) => {
      setIsRunning(true);
      setStatus("Executing in Go-to-WASM Web Worker...");
      try {
        const result = await runDapInWorker(sourceToRun, 1000);
        setTrace(result);
        const maxIdx = Math.max(0, result.steps.length - 1);
        const initialStep =
          typeof opts?.targetStepIdx === "number"
            ? clamp(opts.targetStepIdx, 0, maxIdx)
            : result.error && result.steps.length > 0
            ? maxIdx
            : 0;

        setStepIdx(initialStep);
        if (opts?.broadcast) {
          broadcastRunRef.current?.(initialStep);
        }

        if (result.error) {
          setStatus(
            result.errorType === "infinite_loop"
              ? "Infinite loop detected (1,000-step cap)"
              : `Error at Line ${result.errorLine || "?"}`
          );
          const lastStep =
            result.steps.length > 0
              ? result.steps[result.steps.length - 1]
              : null;
          requestMentorHint({
            sourceCode: sourceToRun,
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
          setStatus(
            opts?.broadcast
              ? `Traced ${result.steps.length} steps locally`
              : `Synced trace (${result.steps.length} steps)`
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Trace error";
        setStatus(msg);
        requestMentorHint({
          sourceCode: sourceToRun,
          line: 1,
          errorMessage: msg,
          errorType: "infinite_loop",
          triggerLabel: "Auto-Triggered · Timeout",
        });
      } finally {
        setIsRunning(false);
      }
    },
    [requestMentorHint]
  );

  function handleRunTrace() {
    executeTrace(codeRef.current, { broadcast: true });
  }

  const handleRemoteRun = useCallback(
    (targetStepIdx: number) => {
      executeTrace(codeRef.current, { broadcast: false, targetStepIdx });
    },
    [executeTrace]
  );

  const handleEditorChange = useCallback((nextCode: string) => {
    codeRef.current = nextCode;
    setCode(nextCode);
  }, []);

  async function handleCreateRoom() {
    setRoomError(null);
    const activeMod = modules.find((m) => m.id === selectedModuleId);
    const finalTitle =
      roomTitleInput.trim() ||
      (activeMod ? `${activeMod.title} Study` : "Algorithm Study Session");
    try {
      const res = await fetch(`${API_URL}/api/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: finalTitle,
          topic: roomTopicInput.trim(),
          module_id: selectedModuleId,
          guest_nickname: isAnonymous ? "" : displayName.trim(),
          is_anonymous: isAnonymous,
        }),
      });
      if (!res.ok) throw new Error("Backend offline");
      const data: RoomSummary = await res.json();
      setEditorSeed(codeRef.current);
      setRoomMeta({
        title: data.title,
        topic: data.topic,
        hostName: data.host_name,
      });
      setRoomCode(data.invite_code);
      setPeerCount(1);
      setUnreadCount(0);
      setChatOpen(true);
      setRoomTitleInput("");
      setRoomTopicInput("");
      setRoomModalOpen(false);
      setStatus(`Study Room ${data.invite_code} live`);
    } catch {
      setRoomError("Could not reach FastAPI backend at " + API_URL);
    }
  }

  async function handleJoinRoom(codeOverride?: string) {
    const cleanCode = (codeOverride ?? joinInput).trim().toUpperCase();
    if (!cleanCode) return;
    setRoomError(null);
    try {
      const res = await fetch(`${API_URL}/api/rooms/${cleanCode}`);
      if (!res.ok) {
        setRoomError(`Room "${cleanCode}" not found. Check the invite code.`);
        return;
      }
      const data: RoomSummary = await res.json();
      setRoomMeta({
        title: data.title,
        topic: data.topic,
        hostName: data.host_name,
      });
      setRoomCode(data.invite_code);
      setJoinInput("");
      setUnreadCount(0);
      setChatOpen(true);
      setRoomModalOpen(false);
      setStatus(`Joined ${data.title} (${data.invite_code})`);
    } catch {
      setRoomError("Could not reach FastAPI backend at " + API_URL);
    }
  }

  function handleLeaveRoom() {
    setRoomCode(null);
    setRoomMeta({ title: "", topic: "", hostName: "" });
    setPeerCount(0);
    setRoomMembers([]);
    setSelfMember(null);
    setChatMessages([]);
    setChatOpen(false);
    setUnreadCount(0);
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
                <span className="max-w-[140px] truncate">
                  {roomMeta.title || `Room ${roomCode}`}
                </span>
                <span className="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                  {peerCount || 1} online
                </span>
              </>
            ) : (
              "Study Room"
            )}
          </button>

          {/* Room Chat Toggle Button (when inside a Study Room) */}
          {roomCode && (
            <button
              onClick={handleToggleChat}
              className={`relative flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-xs transition ${
                chatOpen
                  ? "border-indigo-300 bg-indigo-600 text-white hover:bg-indigo-500"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
              title="Toggle Study Room Chat"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Chat</span>
              {unreadCount > 0 && !chatOpen && (
                <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>
          )}

          {/* Guided State Prediction Mode Toggle */}
          <button
            onClick={() => {
              setPredictMode((prev) => {
                const next = !prev;
                if (!next) {
                  setPendingPrediction(null);
                  setPredictionFeedback(null);
                }
                return next;
              });
            }}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              predictMode
                ? "border-amber-300 bg-amber-50 text-amber-800 shadow-xs"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
            title="Toggle Guided State Prediction before stepping"
          >
            <Target className="h-3.5 w-3.5" />
            <span>{predictMode ? "Predict: ON" : "Predict"}</span>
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
                key={roomCode ? `room-${roomCode}` : `solo-${selectedModuleId}`}
                initialCode={editorSeed}
                roomCode={roomCode}
                displayName={displayName}
                isAnonymous={isAnonymous}
                activeLine={trace?.errorLine ?? currentStep?.line ?? null}
                onChange={handleEditorChange}
                onPeersChange={setPeerCount}
                onMembersChange={setRoomMembers}
                onSelfMember={setSelfMember}
                onRoomMeta={setRoomMeta}
                onChatHistory={handleChatHistory}
                onChatMessage={handleChatMessage}
                onRemoteStep={(remoteIdx) => setStepIdx(remoteIdx)}
                onRemoteRun={handleRemoteRun}
                broadcastStepRef={broadcastStepRef}
                broadcastRunRef={broadcastRunRef}
                replaceCodeRef={replaceCodeRef}
                sendChatRef={sendChatRef}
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
                        steps={trace?.steps ?? []}
                        currentStepIdx={stepIdx}
                        errorLine={trace?.errorLine}
                        onSelectStep={(idx) => updateStep(idx, true)}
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
                  onClick={handleStepForward}
                  disabled={!trace || stepIdx >= trace.steps.length - 1}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                  title={predictMode ? "Predict & step forward" : "Next step"}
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

          {/* Guided State Prediction Card */}
          {(pendingPrediction || predictionFeedback) && (
            <div className="rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50/90 via-white to-white p-3.5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-white">
                    <Target className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        Guided State Prediction
                      </span>
                      {pendingPrediction && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
                          Line {pendingPrediction.line}
                        </span>
                      )}
                    </div>

                    {pendingPrediction && (
                      <>
                        <p className="mt-1 text-xs text-slate-700">
                          Before Step {pendingPrediction.targetStepIdx + 1} runs,
                          what will{" "}
                          <code className="rounded bg-amber-100/80 px-1.5 py-0.5 font-mono font-semibold text-amber-950">
                            {pendingPrediction.varName}
                          </code>{" "}
                          become?
                        </p>
                        <form
                          onSubmit={handleCheckPrediction}
                          className="mt-2 flex flex-wrap items-center gap-2"
                        >
                          <input
                            type="text"
                            value={predictionInput}
                            onChange={(e) => setPredictionInput(e.target.value)}
                            placeholder="Type predicted value (e.g. 100, NIL, 0x100)..."
                            autoFocus
                            className="w-56 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                          />
                          <button
                            type="submit"
                            className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-600"
                          >
                            Check Guess
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const nextIdx = pendingPrediction.targetStepIdx;
                              setPendingPrediction(null);
                              setPredictionFeedback(null);
                              updateStep(nextIdx);
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                          >
                            Skip & Step
                          </button>
                        </form>
                      </>
                    )}

                    {predictionFeedback && (
                      <p
                        className={`mt-1.5 text-xs font-medium ${
                          predictionFeedback.kind === "correct"
                            ? "text-emerald-700"
                            : "text-rose-600"
                        }`}
                      >
                        {predictionFeedback.message}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => {
                    setPendingPrediction(null);
                    setPredictionFeedback(null);
                  }}
                  className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  title="Dismiss prediction"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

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

      {/* Floating Study Room Chat Drawer */}
      {roomCode && chatOpen && (
        <RoomChat
          roomCode={roomCode}
          roomTitle={roomMeta.title}
          roomTopic={roomMeta.topic}
          selfMember={selfMember}
          members={roomMembers}
          messages={chatMessages}
          currentStepIdx={stepIdx}
          currentLine={currentStep?.line ?? null}
          hasTrace={Boolean(trace && trace.steps.length > 0)}
          onSendMessage={handleSendChat}
          onJumpToStep={(idx) => {
            if (trace && idx >= 0 && idx < trace.steps.length) {
              updateStep(idx, true);
            }
          }}
          onClose={() => setChatOpen(false)}
        />
      )}

      {/* Online Study Room Modal */}
      {roomModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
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

            <div className="space-y-4 overflow-y-auto p-5">
              {roomCode ? (
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                        Active Study Room
                      </span>
                      <h3 className="truncate text-sm font-bold text-emerald-950">
                        {roomMeta.title || `Room ${roomCode}`}
                      </h3>
                      {roomMeta.topic && (
                        <p className="mt-0.5 text-xs text-emerald-800/80">
                          {roomMeta.topic}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                      {peerCount || 1} peer{(peerCount || 1) > 1 ? "s" : ""}{" "}
                      online
                    </span>
                  </div>

                  {selfMember && (
                    <div className="flex items-center gap-1.5 text-[11px] text-emerald-900">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: selfMember.color }}
                      />
                      <span>
                        Joined as <strong>{selfMember.name}</strong>
                        {selfMember.isAnonymous ? " (Anonymous)" : ""}
                      </span>
                    </div>
                  )}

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

                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setRoomModalOpen(false);
                        setChatOpen(true);
                        setUnreadCount(0);
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Open Room Chat
                    </button>
                    <button
                      onClick={handleLeaveRoom}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Leave
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Your Identity */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                        <User className="h-3.5 w-3.5 text-indigo-600" />
                        Your Display Name
                      </label>
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600">
                        <input
                          type="checkbox"
                          checked={isAnonymous}
                          onChange={(e) => setIsAnonymous(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        Join anonymously
                      </label>
                    </div>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      disabled={isAnonymous}
                      maxLength={32}
                      placeholder={
                        isAnonymous
                          ? "Anonymous handle will be assigned (e.g. Anon #4821)"
                          : "Type your name (optional — leave blank for Anon)"
                      }
                      className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </div>

                  {/* Create New Room */}
                  <div className="space-y-2.5 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5">
                    <div className="text-[11px] font-semibold text-indigo-900">
                      Create a New Study Room
                    </div>
                    <input
                      type="text"
                      value={roomTitleInput}
                      onChange={(e) => setRoomTitleInput(e.target.value)}
                      maxLength={100}
                      placeholder="Room title (e.g. Linked List Pointers Practice)"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={roomTopicInput}
                      onChange={(e) => setRoomTopicInput(e.target.value)}
                      maxLength={180}
                      placeholder="What are we learning together? (optional topic / goal)"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      onClick={handleCreateRoom}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500"
                    >
                      <Users className="h-4 w-4" />
                      Create Study Room &amp; Open Chat
                    </button>
                  </div>

                  {/* Active Rooms Lobby */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Active Study Rooms ({activeRooms.length})
                      </span>
                      <button
                        type="button"
                        onClick={fetchActiveRooms}
                        disabled={loadingRooms}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${loadingRooms ? "animate-spin" : ""}`}
                        />
                        Refresh
                      </button>
                    </div>

                    {activeRooms.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-3 py-4 text-center text-[11px] text-slate-400">
                        No open study rooms right now. Create one above to start
                        studying together!
                      </div>
                    ) : (
                      <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                        {activeRooms.map((r) => (
                          <div
                            key={r.invite_code}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 transition hover:border-indigo-200 hover:bg-indigo-50/30"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-xs font-semibold text-slate-800">
                                  {r.title}
                                </span>
                                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.2 font-mono text-[10px] font-semibold text-slate-500">
                                  {r.invite_code}
                                </span>
                              </div>
                              {r.topic && (
                                <p className="truncate text-[11px] text-slate-500">
                                  {r.topic}
                                </p>
                              )}
                              <div className="mt-0.5 flex items-center gap-2 text-[10px] text-slate-400">
                                <span>Host: {r.host_name}</span>
                                <span>·</span>
                                <span className="font-medium text-emerald-600">
                                  {r.connected_peers} online
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleJoinRoom(r.invite_code)}
                              className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-indigo-600"
                            >
                              Join
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Join by Invite Code */}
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
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && joinInput.trim()) {
                          handleJoinRoom();
                        }
                      }}
                      placeholder="Enter 8-char invite code..."
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs uppercase tracking-wider text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      onClick={() => handleJoinRoom()}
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
