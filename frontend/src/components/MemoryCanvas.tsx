"use client";

import { useMemo } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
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
};

type HeapNodeData = {
  address: string;
  label: string;
  fields: Record<string, string>;
};

function StackFrameNode({ data }: NodeProps<Node<StackNodeData>>) {
  const entries = Object.entries(data.locals);
  return (
    <div className="min-w-[240px] overflow-hidden rounded-xl border border-indigo-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/80 px-3.5 py-2">
        <span className="text-xs font-semibold tracking-wide text-indigo-900">
          STACK · {data.frame}()
        </span>
        <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-indigo-600 ring-1 ring-indigo-200">
          Line {data.line}
        </span>
      </div>
      <div className="divide-y divide-slate-100 px-3.5 py-2 font-mono text-xs">
        {entries.length === 0 ? (
          <div className="py-2 text-center font-sans text-xs italic text-slate-400">
            No local variables assigned yet
          </div>
        ) : (
          entries.map(([key, val]) => (
            <div
              key={key}
              className="flex items-center justify-between gap-4 py-1.5"
            >
              <span className="font-medium text-slate-700">{key}</span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-indigo-700">
                {val}
              </span>
            </div>
          ))
        )}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !border-2 !border-white !bg-indigo-500"
      />
    </div>
  );
}

function HeapBlockNode({ data }: NodeProps<Node<HeapNodeData>>) {
  const fields = Object.entries(data.fields);
  return (
    <div className="min-w-[190px] overflow-hidden rounded-xl border border-emerald-200 bg-white shadow-sm">
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !border-2 !border-white !bg-emerald-500"
      />
      <div className="flex items-center justify-between border-b border-emerald-100 bg-emerald-50/70 px-3 py-1.5">
        <span className="text-xs font-semibold text-emerald-900">
          {data.label}
        </span>
        <span className="font-mono text-[10px] font-medium text-emerald-700">
          {data.address}
        </span>
      </div>
      <div className="divide-y divide-slate-100 px-3 py-1.5 font-mono text-xs">
        {fields.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 py-1">
            <span className="text-slate-500">{k}</span>
            <span className="font-semibold text-slate-800">{v}</span>
          </div>
        ))}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !border-2 !border-white !bg-emerald-500"
      />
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

export function MemoryCanvas({ step }: MemoryCanvasProps) {
  const { nodes, edges } = useMemo(() => {
    if (!step) {
      return { nodes: [] as Node[], edges: [] as Edge[] };
    }

    const flowNodes: Node[] = [
      {
        id: "stack-frame",
        type: "stackFrame",
        position: { x: 40, y: 60 },
        data: {
          frame: step.frame,
          line: step.line,
          locals: step.locals,
        },
      },
    ];

    const flowEdges: Edge[] = [];

    step.heap.forEach((heapNode, idx) => {
      flowNodes.push({
        id: heapNode.id,
        type: "heapBlock",
        position: { x: 360 + idx * 230, y: 70 },
        data: {
          address: heapNode.id,
          label: heapNode.label,
          fields: heapNode.data,
        },
      });

      flowEdges.push({
        id: `e-stack-${heapNode.id}`,
        source: "stack-frame",
        target: heapNode.id,
        animated: true,
        style: { stroke: "#6366f1", strokeWidth: 2 },
      });
    });

    return { nodes: flowNodes, edges: flowEdges };
  }, [step]);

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
          to execute your DAP pseudocode inside the local WebAssembly sandbox
          and inspect stack frames and heap pointers step-by-step.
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
