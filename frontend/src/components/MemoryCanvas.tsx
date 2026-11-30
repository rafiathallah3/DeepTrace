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

type StackNodeData = {
  frame: string;
  line: number;
  locals: Record<string, string>;
  localTypes: Record<string, string>;
};

type HeapNodeData = {
  address: string;
  label: string;
  fields: Record<string, string>;
  next: string;
  pointedBy: string[];
};

function StackFrameNode({ data }: NodeProps<Node<StackNodeData>>) {
  const entries = Object.entries(data.locals);
  return (
    <div className="min-w-[290px] overflow-hidden rounded-xl border border-indigo-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/80 px-3.5 py-2">
        <span className="text-xs font-semibold tracking-wide text-indigo-900">
          MEMORY · {data.frame}
        </span>
        <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-indigo-600 ring-1 ring-indigo-200">
          Line {data.line}
        </span>
      </div>
      <div className="divide-y divide-slate-100 px-3.5 py-1.5 font-mono text-xs">
        {entries.length === 0 ? (
          <div className="py-2 text-center font-sans text-xs italic text-slate-400">
            No variables declared in dictionary
          </div>
        ) : (
          entries.map(([key, val]) => {
            const varType = data.localTypes[key] || "";
            const isPtr = val.startsWith("0x");
            const isNil = val === "NIL";
            const isUninit = val === "null" || val === "uninitialized";
            return (
              <div
                key={key}
                className="flex items-center justify-between gap-4 py-1.5"
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-800">{key}</span>
                  {varType && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                      {varType}
                    </span>
                  )}
                </div>
                <span
                  className={
                    isUninit
                      ? "rounded bg-amber-50 px-1.5 py-0.5 text-[11px] italic text-amber-700 ring-1 ring-amber-200/70"
                      : isPtr
                      ? "rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700 ring-1 ring-emerald-200"
                      : isNil
                      ? "rounded bg-slate-100 px-1.5 py-0.5 text-slate-400"
                      : "rounded bg-indigo-50/70 px-1.5 py-0.5 font-semibold text-indigo-700"
                  }
                >
                  {val}
                </span>
              </div>
            );
          })
        )}
      </div>
      <Handle
        id="stack-out"
        type="source"
        position={Position.Bottom}
        className="!h-2.5 !w-2.5 !border-2 !border-white !bg-indigo-500"
      />
    </div>
  );
}

function HeapBlockNode({ data }: NodeProps<Node<HeapNodeData>>) {
  const fields = Object.entries(data.fields);
  const isNil = !data.next || data.next === "NIL";
  return (
    <div className="relative min-w-[205px]">
      {data.pointedBy.length > 0 && (
        <div className="mb-1.5 flex flex-wrap justify-center gap-1">
          {data.pointedBy.map((varName) => (
            <span
              key={varName}
              className="rounded-full bg-indigo-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white shadow-xs"
            >
              {varName}
            </span>
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border-2 border-emerald-200 bg-white shadow-sm">
        <Handle
          id="ptr-in"
          type="target"
          position={Position.Top}
          className="!h-2.5 !w-2.5 !border-2 !border-white !bg-indigo-500"
        />
        <Handle
          id="next-in"
          type="target"
          position={Position.Left}
          className="!h-2.5 !w-2.5 !border-2 !border-white !bg-emerald-500"
        />

        <div className="flex items-center justify-between border-b border-emerald-100 bg-emerald-50/90 px-3 py-1.5">
          <span className="text-xs font-bold text-emerald-950">
            {data.label}
          </span>
          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
            {data.address}
          </span>
        </div>

        <div className="divide-y divide-slate-100 px-3 py-1.5 font-mono text-xs">
          {fields.map(([k, v]) => (
            <div
              key={k}
              className="flex items-center justify-between gap-3 py-1"
            >
              <span className="text-slate-500">{k}</span>
              <span className="font-bold text-slate-900">{v}</span>
            </div>
          ))}
          <div className="flex items-center justify-between gap-3 py-1">
            <span className="text-slate-500">next</span>
            <span
              className={
                isNil
                  ? "rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-400"
                  : "rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700"
              }
            >
              {isNil ? "NIL" : data.next}
            </span>
          </div>
        </div>

        <Handle
          id="next-out"
          type="source"
          position={Position.Right}
          className="!h-2.5 !w-2.5 !border-2 !border-white !bg-emerald-500"
        />
      </div>
    </div>
  );
}

const nodeTypes = {
  stackFrame: StackFrameNode,
  heapBlock: HeapBlockNode,
};

interface MemoryCanvasProps {
  step: TraceStep | null;
}

function MemoryCanvasInner({ step }: MemoryCanvasProps) {
  const { fitView } = useReactFlow();

  const { nodes, edges } = useMemo(() => {
    if (!step) {
      return { nodes: [] as Node[], edges: [] as Edge[] };
    }

    const heapIds = new Set(step.heap.map((h) => h.id));
    const targetToVars = new Map<string, string[]>();
    for (const [varName, val] of Object.entries(step.locals)) {
      if (heapIds.has(val)) {
        const list = targetToVars.get(val) ?? [];
        list.push(varName);
        targetToVars.set(val, list);
      }
    }

    const heapCount = step.heap.length;
    const heapSpacing = 290;
    const totalHeapWidth = Math.max(290, (heapCount - 1) * heapSpacing + 205);
    const stackX = Math.max(40, Math.round((totalHeapWidth - 290) / 2));

    const flowNodes: Node[] = [
      {
        id: "stack-frame",
        type: "stackFrame",
        position: { x: stackX, y: 20 },
        data: {
          frame: step.frame,
          line: step.line,
          locals: step.locals,
          localTypes: step.localTypes || {},
        },
      },
    ];

    const flowEdges: Edge[] = [];
    const stackHeightEstimate = Math.max(
      140,
      70 + Object.keys(step.locals).length * 32
    );
    const heapY = stackHeightEstimate + 95;

    step.heap.forEach((heapNode, idx) => {
      const pointedBy = targetToVars.get(heapNode.id) ?? [];
      flowNodes.push({
        id: heapNode.id,
        type: "heapBlock",
        position: { x: 40 + idx * heapSpacing, y: heapY },
        data: {
          address: heapNode.id,
          label: heapNode.label,
          fields: heapNode.data,
          next: heapNode.next || "NIL",
          pointedBy,
        },
      });

      if (
        heapNode.next &&
        heapNode.next !== "NIL" &&
        heapIds.has(heapNode.next)
      ) {
        flowEdges.push({
          id: `e-next-${heapNode.id}-${heapNode.next}`,
          source: heapNode.id,
          sourceHandle: "next-out",
          target: heapNode.next,
          targetHandle: "next-in",
          type: "straight",
          label: "next",
          animated: true,
          markerEnd: { type: MarkerType.ArrowClosed, color: "#10b981" },
          style: { stroke: "#10b981", strokeWidth: 2.25 },
          labelStyle: { fill: "#047857", fontSize: 11, fontWeight: 700 },
          labelBgStyle: { fill: "#ecfdf5", fillOpacity: 0.95 },
          labelBgPadding: [6, 3],
          labelBgBorderRadius: 6,
        });
      }
    });

    for (const [targetId] of targetToVars.entries()) {
      flowEdges.push({
        id: `e-stack-${targetId}`,
        source: "stack-frame",
        sourceHandle: "stack-out",
        target: targetId,
        targetHandle: "ptr-in",
        type: "smoothstep",
        markerEnd: { type: MarkerType.ArrowClosed, color: "#6366f1" },
        style: {
          stroke: "#6366f1",
          strokeWidth: 1.5,
          strokeDasharray: "5 4",
          opacity: 0.75,
        },
      });
    }

    return { nodes: flowNodes, edges: flowEdges };
  }, [step]);

  useEffect(() => {
    if (!step) return;
    const timer = window.setTimeout(() => {
      fitView({ padding: 0.2, duration: 220 });
    }, 30);
    return () => window.clearTimeout(timer);
  }, [step?.heap.length, step?.frame, fitView, step]);

  if (!step) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#F8FAFC] p-6 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
          <svg
            className="h-6 w-6"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.75}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"
            />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </div>
        <h3 className="text-sm font-semibold text-slate-800">
          Memory & Pointer Canvas
        </h3>
        <p className="mt-1 max-w-xs text-xs text-slate-500">
          Click <span className="font-semibold text-indigo-600">Run Trace</span>{" "}
          to populate declared variables from{" "}
          <code className="font-mono text-indigo-700">dictionary</code> and
          visualize pointers.
        </p>
      </div>
    );
  }

  return (
    <div className="h-full w-full bg-[#F8FAFC]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        colorMode="light"
      >
        <Background
          variant={BackgroundVariant.Dots}
          color="#cbd5e1"
          gap={20}
          size={1.2}
        />
        <Controls className="!rounded-lg !border !border-slate-200 !bg-white !shadow-sm" />
      </ReactFlow>
    </div>
  );
}

export function MemoryCanvas({ step }: MemoryCanvasProps) {
  return (
    <ReactFlowProvider>
      <MemoryCanvasInner step={step} />
    </ReactFlowProvider>
  );
}
