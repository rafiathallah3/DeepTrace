"use client";

import { useEffect, useMemo } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  Position,
  useReactFlow,
  type Node,
  type Edge,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { TraceStep } from "@/types/trace";

type StmtKind = "loop" | "condition" | "assign" | "print" | "allocate" | "return";

interface FlowStmt {
  kind: StmtKind;
  line: number;
  label: string;
  children?: FlowStmt[];
  elseChildren?: FlowStmt[];
}

interface FlowUnit {
  id: string;
  title: string;
  isFunction: boolean;
  stmts: FlowStmt[];
}

function parseRange(lines: string[], from: number, to: number): [FlowStmt[], number] {
  const stmts: FlowStmt[] = [];
  let i = from;
  while (i < to) {
    const t = lines[i].trim();
    const lineNum = i + 1;
    if (
      !t ||
      t.startsWith("{{") ||
      t === "endprogram" ||
      t === "endfunction"
    ) {
      i++;
      continue;
    }
    if (t === "endfor" || t === "endwhile" || t === "endif" || t === "else") {
      return [stmts, i];
    }
    if ((t.startsWith("for ") || t.startsWith("while ")) && t.endsWith(" do")) {
      const [children, endIdx] = parseRange(lines, i + 1, to);
      stmts.push({
        kind: "loop",
        line: lineNum,
        label: t.replace(/\s+do$/, ""),
        children,
      });
      i = endIdx + 1;
      continue;
    }
    if (t.startsWith("if ") && t.endsWith(" then")) {
      const [thenChildren, stopIdx] = parseRange(lines, i + 1, to);
      let elseChildren: FlowStmt[] | undefined;
      let finalIdx = stopIdx;
      if (stopIdx < to && lines[stopIdx].trim() === "else") {
        const [eChildren, endIfIdx] = parseRange(lines, stopIdx + 1, to);
        elseChildren = eChildren;
        finalIdx = endIfIdx;
      }
      stmts.push({
        kind: "condition",
        line: lineNum,
        label: t.replace(/^if\s+/, "").replace(/\s+then$/, ""),
        children: thenChildren,
        elseChildren,
      });
      i = finalIdx + 1;
      continue;
    }
    if (t.startsWith("print ")) {
      stmts.push({ kind: "print", line: lineNum, label: t });
    } else if (t.startsWith("allocate(")) {
      stmts.push({ kind: "allocate", line: lineNum, label: t });
    } else if (t.startsWith("return ")) {
      stmts.push({ kind: "return", line: lineNum, label: t });
    } else if (t.includes("<-")) {
      stmts.push({ kind: "assign", line: lineNum, label: t });
    }
    i++;
  }
  return [stmts, i];
}

function parseDapFlowUnits(source: string): FlowUnit[] {
  const lines = source.split("\n");
  const units: FlowUnit[] = [];

  // 1. Parse main algorithm (outside function blocks)
  let inFunc = false;
  let mainStart = -1;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.startsWith("function ")) inFunc = true;
    else if (t === "endfunction") inFunc = false;
    else if (!inFunc && (t === "algorithm" || t === "algoritma")) {
      mainStart = i + 1;
      break;
    }
  }
  if (mainStart >= 0) {
    const [stmts] = parseRange(lines, mainStart, lines.length);
    if (stmts.length > 0) {
      units.push({
        id: "main",
        title: "Main Algorithm",
        isFunction: false,
        stmts,
      });
    }
  }

  // 2. Parse helper functions as separate sub-flow columns
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.startsWith("function ")) {
      let endIdx = lines.length;
      let bodyStart = i + 1;
      for (let j = i + 1; j < lines.length; j++) {
        const tj = lines[j].trim();
        if (tj === "algorithm" || tj === "algoritma") {
          bodyStart = j + 1;
        } else if (tj === "endfunction") {
          endIdx = j;
          break;
        }
      }
      const sig = t.replace(/^function\s+/, "").replace(/\s*->.*$/, "");
      const [stmts] = parseRange(lines, bodyStart, endIdx);
      if (stmts.length > 0) {
        units.push({
          id: `fn-${i}`,
          title: `fn ${sig}`,
          isFunction: true,
          stmts,
        });
      }
      i = endIdx;
    }
  }

  return units;
}

// --- Custom ISO Flowchart Node Types ---

type FlowNodeData = {
  label: string;
  line?: number;
  subKind?: "start" | "end" | "return" | "loop" | "condition" | "assign" | "allocate" | "print";
  isActive: boolean;
  isVisited: boolean;
  isError: boolean;
  hitCount: number;
  detail?: string;
  action?: string;
};

function TerminalNode({ data }: NodeProps<Node<FlowNodeData>>) {
  const isStart = data.subKind === "start";
  const isReturn = data.subKind === "return";

  const style = data.isError
    ? "border-rose-400 bg-rose-50 text-rose-900 ring-2 ring-rose-200"
    : data.isActive
    ? "border-purple-500 bg-purple-600 text-white shadow-md ring-4 ring-purple-200"
    : isStart
    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
    : isReturn
    ? data.isVisited
      ? "border-purple-300 bg-purple-50 text-purple-900"
      : "border-purple-200 bg-white text-purple-800"
    : "border-slate-300 bg-slate-100 text-slate-700";

  return (
    <div
      className={`relative flex min-w-[148px] items-center justify-center gap-2 rounded-full border-2 px-4 py-2 text-center font-mono text-xs font-semibold transition-all ${style}`}
    >
      {!isStart && (
        <Handle
          id="top"
          type="target"
          position={Position.Top}
          className="!h-2 !w-2 !border-0 !bg-slate-400"
        />
      )}
      <span className="truncate max-w-[190px]">{data.label}</span>
      {data.line && (
        <span
          className={`text-[10px] ${
            data.isActive ? "text-purple-100" : "text-slate-400"
          }`}
        >
          L{data.line}
        </span>
      )}
      {isStart && (
        <Handle
          id="bottom"
          type="source"
          position={Position.Bottom}
          className="!h-2 !w-2 !border-0 !bg-emerald-500"
        />
      )}
    </div>
  );
}

function DecisionNode({ data }: NodeProps<Node<FlowNodeData>>) {
  const isLoop = data.subKind === "loop";

  const stroke = data.isError
    ? "#F43F5E"
    : data.isActive
    ? isLoop
      ? "#D97706"
      : "#7C3AED"
    : isLoop
    ? data.isVisited
      ? "#F59E0B"
      : "#FCD34D"
    : data.isVisited
    ? "#8B5CF6"
    : "#C4B5FD";

  const fill = data.isError
    ? "#FFF1F2"
    : data.isActive
    ? isLoop
      ? "#FEF3C7"
      : "#EDE9FE"
    : isLoop
    ? "#FFFBEB"
    : "#F5F3FF";

  return (
    <div className="relative flex h-[96px] w-[224px] items-center justify-center">
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        className="!h-2 !w-2 !border-0 !bg-slate-400"
      />
      <Handle
        id="left"
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border-0 !bg-amber-500"
      />

      <svg
        width="224"
        height="96"
        viewBox="0 0 224 96"
        className={`absolute inset-0 overflow-visible transition-all ${
          data.isActive ? "drop-shadow-[0_0_10px_rgba(217,119,6,0.35)]" : "drop-shadow-xs"
        }`}
      >
        <polygon
          points="112,3 220,48 112,93 4,48"
          fill={fill}
          stroke={stroke}
          strokeWidth={data.isActive || data.isError ? 2.5 : 1.75}
          strokeLinejoin="round"
        />
      </svg>

      <div className="relative z-10 flex max-w-[150px] flex-col items-center px-2 text-center">
        <span
          className={`text-[9px] font-bold uppercase tracking-wider ${
            isLoop ? "text-amber-600" : "text-violet-600"
          }`}
        >
          {isLoop ? "LOOP" : "IF"} · L{data.line}
        </span>
        <span className="mt-0.5 line-clamp-2 font-mono text-[11px] font-semibold leading-tight text-slate-800">
          {data.label}
        </span>
      </div>

      {/* Hit count badge */}
      {data.hitCount > 0 && (
        <span
          className={`absolute -top-2 right-6 z-20 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow-xs ${
            isLoop ? "bg-amber-600" : "bg-violet-600"
          }`}
        >
          ×{data.hitCount}
        </span>
      )}

      {/* Live condition result pill */}
      {data.isActive && data.detail && (
        <span
          className={`absolute -bottom-2.5 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 font-mono text-[10px] font-bold text-white shadow-sm ${
            data.action === "branch_false" ? "bg-slate-600" : "bg-emerald-600"
          }`}
        >
          {data.detail}
        </span>
      )}

      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className="!h-2 !w-2 !border-0 !bg-emerald-500"
      />
      <Handle
        id="right"
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border-0 !bg-slate-400"
      />
    </div>
  );
}

function IoNode({ data }: NodeProps<Node<FlowNodeData>>) {
  const stroke = data.isError
    ? "#F43F5E"
    : data.isActive
    ? "#0284C7"
    : data.isVisited
    ? "#38BDF8"
    : "#BAE6FD";
  const fill = data.isError
    ? "#FFF1F2"
    : data.isActive
    ? "#E0F2FE"
    : "#F0F9FF";

  return (
    <div className="relative flex h-[54px] w-[224px] items-center justify-center">
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        className="!h-2 !w-2 !border-0 !bg-slate-400"
      />

      <svg
        width="224"
        height="54"
        viewBox="0 0 224 54"
        className={`absolute inset-0 overflow-visible ${
          data.isActive ? "drop-shadow-[0_0_8px_rgba(2,132,199,0.3)]" : "drop-shadow-xs"
        }`}
      >
        <polygon
          points="18,2 222,2 206,52 2,52"
          fill={fill}
          stroke={stroke}
          strokeWidth={data.isActive || data.isError ? 2.5 : 1.75}
          strokeLinejoin="round"
        />
      </svg>

      <div className="relative z-10 flex max-w-[175px] flex-col items-center px-3 text-center">
        <span className="text-[9px] font-bold uppercase tracking-wider text-sky-600">
          OUTPUT · L{data.line}
        </span>
        <span className="w-full truncate font-mono text-[11px] font-semibold text-slate-800">
          {data.label}
        </span>
      </div>

      {data.isActive && data.detail && (
        <span className="absolute -bottom-2.5 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-sky-600 px-2 py-0.5 font-mono text-[10px] font-bold text-white shadow-sm">
          {data.detail}
        </span>
      )}

      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className="!h-2 !w-2 !border-0 !bg-sky-500"
      />
    </div>
  );
}

function ProcessNode({ data }: NodeProps<Node<FlowNodeData>>) {
  const isAlloc = data.subKind === "allocate";
  const borderClass = data.isError
    ? "border-rose-400 bg-rose-50 ring-2 ring-rose-200"
    : data.isActive
    ? isAlloc
      ? "border-emerald-500 bg-emerald-50 shadow-md ring-4 ring-emerald-200/80"
      : "border-indigo-500 bg-indigo-50 shadow-md ring-4 ring-indigo-200/80"
    : data.isVisited
    ? isAlloc
      ? "border-emerald-300 bg-white"
      : "border-indigo-200 bg-white"
    : "border-slate-200 bg-white";

  return (
    <div
      className={`relative flex w-[224px] flex-col justify-center rounded-lg border-2 px-3 py-2 transition-all ${borderClass}`}
    >
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        className="!h-2 !w-2 !border-0 !bg-slate-400"
      />
      <div className="flex items-center justify-between gap-2">
        <span
          className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
            isAlloc
              ? "bg-emerald-100 text-emerald-700"
              : "bg-indigo-50 text-indigo-700"
          }`}
        >
          {isAlloc ? "HEAP" : "SET"}
        </span>
        <div className="flex items-center gap-1">
          {data.hitCount > 1 && (
            <span className="rounded bg-slate-100 px-1 font-mono text-[9px] font-semibold text-slate-500">
              ×{data.hitCount}
            </span>
          )}
          <span className="font-mono text-[10px] text-slate-400">
            L{data.line}
          </span>
        </div>
      </div>
      <div className="mt-1 truncate font-mono text-xs font-medium text-slate-800">
        {data.label}
      </div>

      {data.isActive && data.detail && (
        <span className="absolute -bottom-2.5 left-1/2 z-20 -translate-x-1/2 max-w-[210px] truncate rounded-full bg-indigo-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white shadow-sm">
          {data.detail}
        </span>
      )}

      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className="!h-2 !w-2 !border-0 !bg-slate-400"
      />
    </div>
  );
}

function MergeNode() {
  return (
    <div className="relative h-3 w-3 rounded-full border-2 border-slate-300 bg-white">
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        className="!h-1 !w-1 !opacity-0"
      />
      <Handle
        id="left"
        type="target"
        position={Position.Left}
        className="!h-1 !w-1 !opacity-0"
      />
      <Handle
        id="right"
        type="target"
        position={Position.Right}
        className="!h-1 !w-1 !opacity-0"
      />
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className="!h-1 !w-1 !opacity-0"
      />
    </div>
  );
}

const nodeTypes = {
  terminal: TerminalNode,
  decision: DecisionNode,
  io: IoNode,
  process: ProcessNode,
  merge: MergeNode,
};

// --- Recursive Flowchart Layout Builder ---

interface ExitPort {
  nodeId: string;
  sourceHandle: string;
  label?: string;
  color?: string;
}

interface LayoutBox {
  entryId: string;
  exits: ExitPort[];
  minX: number;
  maxX: number;
  bottomY: number;
}

const NODE_W = 224;
const PROCESS_H = 58;
const DECISION_H = 96;
const TERMINAL_H = 38;
const V_GAP = 42;

function buildFlowGraph(
  units: FlowUnit[],
  steps: TraceStep[],
  currentStepIdx: number,
  errorLine?: number
): { nodes: Node[]; edges: Edge[]; activeNodeId: string | null } {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  let idSeq = 0;
  const nextId = (prefix: string) => `${prefix}-${++idSeq}`;

  const currentStep =
    steps.length > 0 && currentStepIdx >= 0 && currentStepIdx < steps.length
      ? steps[currentStepIdx]
      : null;

  const hitCountByLine = new Map<number, number>();
  for (let i = 0; i <= currentStepIdx && i < steps.length; i++) {
    const ln = steps[i].line;
    hitCountByLine.set(ln, (hitCountByLine.get(ln) ?? 0) + 1);
  }

  let activeNodeId: string | null = null;

  function makeEdge(
    source: string,
    target: string,
    opts?: {
      sourceHandle?: string;
      targetHandle?: string;
      label?: string;
      color?: string;
      animated?: boolean;
      dashed?: boolean;
    }
  ) {
    const color = opts?.color ?? "#94A3B8";
    edges.push({
      id: `e-${source}-${opts?.sourceHandle ?? "b"}-${target}-${opts?.targetHandle ?? "t"}-${++idSeq}`,
      source,
      target,
      sourceHandle: opts?.sourceHandle ?? "bottom",
      targetHandle: opts?.targetHandle ?? "top",
      type: "smoothstep",
      animated: opts?.animated ?? false,
      label: opts?.label,
      labelStyle: {
        fill: color,
        fontSize: 10,
        fontWeight: 700,
        fontFamily: "var(--font-jetbrains-mono), monospace",
      },
      labelBgStyle: {
        fill: "#F8FAFC",
        fillOpacity: 0.92,
      },
      labelBgPadding: [4, 2],
      labelBgBorderRadius: 4,
      style: {
        stroke: color,
        strokeWidth: opts?.animated ? 2 : 1.5,
        strokeDasharray: opts?.dashed ? "5 4" : undefined,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color,
        width: 14,
        height: 14,
      },
    });
  }

  function layoutSequence(
    stmts: FlowStmt[],
    centerX: number,
    startY: number
  ): LayoutBox | null {
    if (stmts.length === 0) return null;

    let firstEntryId: string | null = null;
    let prevExits: ExitPort[] = [];
    let curY = startY;
    let minX = centerX - NODE_W / 2;
    let maxX = centerX + NODE_W / 2;

    for (const stmt of stmts) {
      const box = layoutStmt(stmt, centerX, curY);
      if (!firstEntryId) {
        firstEntryId = box.entryId;
      } else {
        for (const ex of prevExits) {
          makeEdge(ex.nodeId, box.entryId, {
            sourceHandle: ex.sourceHandle,
            targetHandle: "top",
            label: ex.label,
            color: ex.color,
          });
        }
      }
      prevExits = box.exits;
      minX = Math.min(minX, box.minX);
      maxX = Math.max(maxX, box.maxX);
      curY = box.bottomY + V_GAP;
    }

    return {
      entryId: firstEntryId!,
      exits: prevExits,
      minX,
      maxX,
      bottomY: curY - V_GAP,
    };
  }

  function layoutStmt(stmt: FlowStmt, centerX: number, topY: number): LayoutBox {
    const isActive = currentStep?.line === stmt.line;
    const isError = errorLine === stmt.line;
    const hitCount = hitCountByLine.get(stmt.line) ?? 0;
    const isVisited = hitCount > 0;

    if (stmt.kind === "loop") {
      const id = nextId("loop");
      if (isActive) activeNodeId = id;
      nodes.push({
        id,
        type: "decision",
        position: { x: centerX - NODE_W / 2, y: topY },
        data: {
          label: stmt.label,
          line: stmt.line,
          subKind: "loop",
          isActive,
          isVisited,
          isError,
          hitCount,
          detail: isActive ? currentStep?.detail : undefined,
          action: isActive ? currentStep?.action : undefined,
        } satisfies FlowNodeData,
      });

      const bodyY = topY + DECISION_H + V_GAP + 6;
      const bodyBox = layoutSequence(stmt.children ?? [], centerX, bodyY);

      if (bodyBox) {
        makeEdge(id, bodyBox.entryId, {
          sourceHandle: "bottom",
          targetHandle: "top",
          label: "True",
          color: "#059669",
          animated: isActive,
        });
        for (const ex of bodyBox.exits) {
          makeEdge(ex.nodeId, id, {
            sourceHandle: ex.sourceHandle,
            targetHandle: "left",
            label: "Loop",
            color: "#D97706",
            animated: true,
          });
        }
        return {
          entryId: id,
          exits: [
            {
              nodeId: id,
              sourceHandle: "right",
              label: "False",
              color: "#64748B",
            },
          ],
          minX: Math.min(centerX - NODE_W / 2 - 48, bodyBox.minX - 24),
          maxX: Math.max(centerX + NODE_W / 2 + 44, bodyBox.maxX + 24),
          bottomY: bodyBox.bottomY + 12,
        };
      }

      return {
        entryId: id,
        exits: [
          {
            nodeId: id,
            sourceHandle: "right",
            label: "False",
            color: "#64748B",
          },
        ],
        minX: centerX - NODE_W / 2,
        maxX: centerX + NODE_W / 2,
        bottomY: topY + DECISION_H,
      };
    }

    if (stmt.kind === "condition") {
      const id = nextId("cond");
      if (isActive) activeNodeId = id;
      nodes.push({
        id,
        type: "decision",
        position: { x: centerX - NODE_W / 2, y: topY },
        data: {
          label: stmt.label,
          line: stmt.line,
          subKind: "condition",
          isActive,
          isVisited,
          isError,
          hitCount,
          detail: isActive ? currentStep?.detail : undefined,
          action: isActive ? currentStep?.action : undefined,
        } satisfies FlowNodeData,
      });

      const branchY = topY + DECISION_H + V_GAP + 6;
      const hasElse = (stmt.elseChildren?.length ?? 0) > 0;

      if (hasElse) {
        const halfSpread = 155;
        const thenBox = layoutSequence(
          stmt.children ?? [],
          centerX - halfSpread,
          branchY
        );
        const elseBox = layoutSequence(
          stmt.elseChildren ?? [],
          centerX + halfSpread,
          branchY
        );

        const maxBranchBottom = Math.max(
          thenBox?.bottomY ?? branchY,
          elseBox?.bottomY ?? branchY
        );
        const mergeId = nextId("merge");
        const mergeY = maxBranchBottom + V_GAP;

        nodes.push({
          id: mergeId,
          type: "merge",
          position: { x: centerX - 6, y: mergeY },
          data: {},
        });

        if (thenBox) {
          makeEdge(id, thenBox.entryId, {
            sourceHandle: "bottom",
            targetHandle: "top",
            label: "True",
            color: "#059669",
          });
          for (const ex of thenBox.exits) {
            makeEdge(ex.nodeId, mergeId, {
              sourceHandle: ex.sourceHandle,
              targetHandle: "left",
            });
          }
        }
        if (elseBox) {
          makeEdge(id, elseBox.entryId, {
            sourceHandle: "right",
            targetHandle: "top",
            label: "False",
            color: "#64748B",
          });
          for (const ex of elseBox.exits) {
            makeEdge(ex.nodeId, mergeId, {
              sourceHandle: ex.sourceHandle,
              targetHandle: "right",
            });
          }
        }

        return {
          entryId: id,
          exits: [{ nodeId: mergeId, sourceHandle: "bottom" }],
          minX: Math.min(
            centerX - NODE_W / 2,
            thenBox?.minX ?? centerX - halfSpread
          ),
          maxX: Math.max(
            centerX + NODE_W / 2,
            elseBox?.maxX ?? centerX + halfSpread
          ),
          bottomY: mergeY + 12,
        };
      }

      // Single-branch if (no else)
      const thenBox = layoutSequence(stmt.children ?? [], centerX, branchY);
      const mergeY = (thenBox?.bottomY ?? branchY) + V_GAP;
      const mergeId = nextId("merge");

      nodes.push({
        id: mergeId,
        type: "merge",
        position: { x: centerX - 6, y: mergeY },
        data: {},
      });

      if (thenBox) {
        makeEdge(id, thenBox.entryId, {
          sourceHandle: "bottom",
          targetHandle: "top",
          label: "True",
          color: "#059669",
        });
        for (const ex of thenBox.exits) {
          makeEdge(ex.nodeId, mergeId, {
            sourceHandle: ex.sourceHandle,
            targetHandle: "top",
          });
        }
      }
      makeEdge(id, mergeId, {
        sourceHandle: "right",
        targetHandle: "right",
        label: "False",
        color: "#64748B",
      });

      return {
        entryId: id,
        exits: [{ nodeId: mergeId, sourceHandle: "bottom" }],
        minX: Math.min(centerX - NODE_W / 2, thenBox?.minX ?? centerX - NODE_W / 2),
        maxX: Math.max(centerX + NODE_W / 2 + 40, thenBox?.maxX ?? centerX + NODE_W / 2),
        bottomY: mergeY + 12,
      };
    }

    if (stmt.kind === "print") {
      const id = nextId("io");
      if (isActive) activeNodeId = id;
      nodes.push({
        id,
        type: "io",
        position: { x: centerX - NODE_W / 2, y: topY },
        data: {
          label: stmt.label,
          line: stmt.line,
          subKind: "print",
          isActive,
          isVisited,
          isError,
          hitCount,
          detail: isActive ? currentStep?.detail : undefined,
        } satisfies FlowNodeData,
      });
      return {
        entryId: id,
        exits: [{ nodeId: id, sourceHandle: "bottom" }],
        minX: centerX - NODE_W / 2,
        maxX: centerX + NODE_W / 2,
        bottomY: topY + 54,
      };
    }

    if (stmt.kind === "return") {
      const id = nextId("ret");
      if (isActive) activeNodeId = id;
      nodes.push({
        id,
        type: "terminal",
        position: { x: centerX - 96, y: topY },
        data: {
          label: stmt.label,
          line: stmt.line,
          subKind: "return",
          isActive,
          isVisited,
          isError,
          hitCount,
        } satisfies FlowNodeData,
      });
      return {
        entryId: id,
        exits: [], // Return terminates current path
        minX: centerX - 96,
        maxX: centerX + 96,
        bottomY: topY + TERMINAL_H,
      };
    }

    // assign or allocate -> Process rectangle
    const id = nextId("proc");
    if (isActive) activeNodeId = id;
    nodes.push({
      id,
      type: "process",
      position: { x: centerX - NODE_W / 2, y: topY },
      data: {
        label: stmt.label,
        line: stmt.line,
        subKind: stmt.kind,
        isActive,
        isVisited,
        isError,
        hitCount,
        detail: isActive ? currentStep?.detail : undefined,
      } satisfies FlowNodeData,
    });
    return {
      entryId: id,
      exits: [{ nodeId: id, sourceHandle: "bottom" }],
      minX: centerX - NODE_W / 2,
      maxX: centerX + NODE_W / 2,
      bottomY: topY + PROCESS_H,
    };
  }

  // Lay out each flow unit (Main Algorithm + helper functions) side by side
  let colCenterX = 180;
  for (const unit of units) {
    const startId = nextId("start");
    nodes.push({
      id: startId,
      type: "terminal",
      position: { x: colCenterX - 88, y: 20 },
      data: {
        label: unit.isFunction ? `Start ${unit.title}` : "Start",
        subKind: "start",
        isActive: false,
        isVisited: steps.length > 0,
        isError: false,
        hitCount: 0,
      } satisfies FlowNodeData,
    });

    const seqBox = layoutSequence(unit.stmts, colCenterX, 20 + TERMINAL_H + V_GAP);
    let unitMaxX = colCenterX + NODE_W / 2;

    if (seqBox) {
      makeEdge(startId, seqBox.entryId, {
        sourceHandle: "bottom",
        targetHandle: "top",
        color: "#10B981",
      });

      if (seqBox.exits.length > 0) {
        const endId = nextId("end");
        nodes.push({
          id: endId,
          type: "terminal",
          position: { x: colCenterX - 74, y: seqBox.bottomY + V_GAP },
          data: {
            label: unit.isFunction ? "End fn" : "End",
            subKind: "end",
            isActive: false,
            isVisited: false,
            isError: false,
            hitCount: 0,
          } satisfies FlowNodeData,
        });

        for (const ex of seqBox.exits) {
          makeEdge(ex.nodeId, endId, {
            sourceHandle: ex.sourceHandle,
            targetHandle: "top",
            label: ex.label,
            color: ex.color,
          });
        }
      }
      unitMaxX = seqBox.maxX;
    }

    colCenterX = unitMaxX + 260;
  }

  return { nodes, edges, activeNodeId };
}

interface FlowChartProps {
  source: string;
  steps: TraceStep[];
  currentStepIdx: number;
  errorLine?: number;
  onSelectStep?: (stepIdx: number) => void;
}

function FlowChartInner({
  source,
  steps,
  currentStepIdx,
  errorLine,
  onSelectStep,
}: FlowChartProps) {
  const { fitView, setCenter, getNode } = useReactFlow();
  const units = useMemo(() => parseDapFlowUnits(source), [source]);

  const { nodes, edges, activeNodeId } = useMemo(
    () => buildFlowGraph(units, steps, currentStepIdx, errorLine),
    [units, steps, currentStepIdx, errorLine]
  );

  // Fit entire flowchart whenever source code changes
  useEffect(() => {
    const t = setTimeout(() => {
      fitView({ padding: 0.18, duration: 220 });
    }, 40);
    return () => clearTimeout(t);
  }, [source, fitView]);

  // Gently pan to active node when stepping through trace
  useEffect(() => {
    if (!activeNodeId) return;
    const node = getNode(activeNodeId);
    if (!node) return;
    setCenter(node.position.x + NODE_W / 2, node.position.y + 40, {
      zoom: 0.92,
      duration: 240,
    });
  }, [activeNodeId, currentStepIdx, getNode, setCenter]);

  function handleNodeClick(_: React.MouseEvent, node: Node) {
    if (!onSelectStep || steps.length === 0) return;
    const data = node.data as FlowNodeData | undefined;
    const targetLine = data?.line;
    if (!targetLine) return;

    // Prefer next occurrence after currentStepIdx, otherwise first occurrence
    const nextMatch = steps.findIndex(
      (s, idx) => idx > currentStepIdx && s.line === targetLine
    );
    if (nextMatch >= 0) {
      onSelectStep(nextMatch);
      return;
    }
    const firstMatch = steps.findIndex((s) => s.line === targetLine);
    if (firstMatch >= 0) {
      onSelectStep(firstMatch);
    }
  }

  if (units.length === 0) {
    return (
      <div className="flex h-full items-center justify-center bg-[#F8FAFC] p-4 text-xs text-slate-400">
        Write DAP statements inside algorithm ... endprogram to generate the flowchart.
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-[#F8FAFC]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={handleNodeClick}
        fitView
        fitViewOptions={{ padding: 0.18 }}
        minZoom={0.35}
        maxZoom={1.5}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1}
          color="#CBD5E1"
        />
        <Controls
          showInteractive={false}
          className="!rounded-lg !border !border-slate-200 !bg-white !shadow-xs"
        />
      </ReactFlow>

      {/* Subtle legend pill */}
      <div className="pointer-events-none absolute right-3 top-3 flex items-center gap-2 rounded-full border border-slate-200/80 bg-white/90 px-2.5 py-1 text-[10px] font-medium text-slate-500 shadow-xs backdrop-blur-xs">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-2 rotate-45 border border-amber-500 bg-amber-100" />
          Loop/If
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-2.5 -skew-x-12 border border-sky-500 bg-sky-100" />
          I/O
        </span>
        <span className="text-slate-400">Click node to jump</span>
      </div>
    </div>
  );
}

export function FlowChart(props: FlowChartProps) {
  return (
    <ReactFlowProvider>
      <FlowChartInner {...props} />
    </ReactFlowProvider>
  );
}
