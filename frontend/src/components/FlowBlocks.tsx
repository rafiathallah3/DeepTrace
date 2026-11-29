"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  ArrowRight,
  CornerDownRight,
  GitBranch,
  HardDrive,
  Repeat,
  Terminal,
} from "lucide-react";
import type { TraceStep } from "@/types/trace";

type BlockKind =
  | "loop"
  | "condition"
  | "else"
  | "assign"
  | "print"
  | "allocate"
  | "return";

interface FlowBlock {
  kind: BlockKind;
  line: number;
  label: string;
  children?: FlowBlock[];
  elseChildren?: FlowBlock[];
}

function parseDapToBlocks(source: string): FlowBlock[] {
  const lines = source.split("\n");
  // Find main algorithm block (outside function definitions)
  let start = 0;
  let inFunc = false;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.startsWith("function ")) inFunc = true;
    else if (t === "endfunction") inFunc = false;
    else if (!inFunc && (t === "algorithm" || t === "algoritma")) {
      start = i + 1;
      break;
    }
  }

  function parseRange(from: number, to: number): [FlowBlock[], number] {
    const blocks: FlowBlock[] = [];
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
        return [blocks, i];
      }
      if (
        (t.startsWith("for ") || t.startsWith("while ")) &&
        t.endsWith(" do")
      ) {
        const [children, endIdx] = parseRange(i + 1, to);
        blocks.push({
          kind: "loop",
          line: lineNum,
          label: t.replace(/\s+do$/, ""),
          children,
        });
        i = endIdx + 1;
        continue;
      }
      if (t.startsWith("if ") && t.endsWith(" then")) {
        const [thenChildren, stopIdx] = parseRange(i + 1, to);
        let elseChildren: FlowBlock[] | undefined;
        let finalIdx = stopIdx;
        if (stopIdx < to && lines[stopIdx].trim() === "else") {
          const [eChildren, endIfIdx] = parseRange(stopIdx + 1, to);
          elseChildren = eChildren;
          finalIdx = endIfIdx;
        }
        blocks.push({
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
        blocks.push({ kind: "print", line: lineNum, label: t });
      } else if (t.startsWith("allocate(")) {
        blocks.push({ kind: "allocate", line: lineNum, label: t });
      } else if (t.startsWith("return ")) {
        blocks.push({ kind: "return", line: lineNum, label: t });
      } else if (t.includes("<-")) {
        blocks.push({ kind: "assign", line: lineNum, label: t });
      }
      i++;
    }
    return [blocks, i];
  }

  const [root] = parseRange(start, lines.length);
  return root;
}

interface FlowBlocksProps {
  source: string;
  step: TraceStep | null;
  errorLine?: number;
}

export function FlowBlocks({ source, step, errorLine }: FlowBlocksProps) {
  const blocks = useMemo(() => parseDapToBlocks(source), [source]);
  const activeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [step?.step]);

  function renderBlock(block: FlowBlock) {
    const isActive = step?.line === block.line;
    const isError = errorLine === block.line;

    if (block.kind === "loop") {
      return (
        <div
          key={`loop-${block.line}`}
          ref={isActive ? activeRef : undefined}
          className={`rounded-xl border transition-all ${
            isError
              ? "border-rose-400 bg-rose-50/70 ring-2 ring-rose-200"
              : isActive
              ? "border-amber-400 bg-amber-50/60 shadow-sm ring-2 ring-amber-200"
              : "border-amber-200/80 bg-amber-50/25"
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-amber-200/60 px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-amber-100 text-amber-700">
                <Repeat className="h-3 w-3" />
              </span>
              <span className="font-mono text-xs font-semibold text-amber-950">
                {block.label}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {isActive && step?.detail && (
                <span className="rounded-full bg-amber-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                  {step.detail}
                </span>
              )}
              <span className="font-mono text-[10px] text-slate-400">
                L{block.line}
              </span>
            </div>
          </div>
          <div className="space-y-1.5 p-2.5 pl-4">
            {block.children?.map(renderBlock)}
          </div>
        </div>
      );
    }

    if (block.kind === "condition") {
      return (
        <div
          key={`cond-${block.line}`}
          ref={isActive ? activeRef : undefined}
          className={`rounded-xl border transition-all ${
            isError
              ? "border-rose-400 bg-rose-50/70 ring-2 ring-rose-200"
              : isActive
              ? "border-violet-400 bg-violet-50/60 shadow-sm ring-2 ring-violet-200"
              : "border-violet-200/80 bg-violet-50/25"
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-violet-200/60 px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-violet-100 text-violet-700">
                <GitBranch className="h-3 w-3" />
              </span>
              <span className="font-mono text-xs font-semibold text-violet-950">
                if {block.label}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {isActive && step?.detail && (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold text-white ${
                    step.action === "branch_true"
                      ? "bg-emerald-600"
                      : "bg-slate-500"
                  }`}
                >
                  {step.detail}
                </span>
              )}
              <span className="font-mono text-[10px] text-slate-400">
                L{block.line}
              </span>
            </div>
          </div>
          <div className="space-y-1.5 p-2.5 pl-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-violet-500">
              Then
            </div>
            {block.children?.map(renderBlock)}
            {block.elseChildren && block.elseChildren.length > 0 && (
              <>
                <div className="pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Else
                </div>
                {block.elseChildren.map(renderBlock)}
              </>
            )}
          </div>
        </div>
      );
    }

    const meta =
      block.kind === "print"
        ? {
            icon: <Terminal className="h-3 w-3" />,
            badge: "bg-sky-100 text-sky-700",
            tag: "OUTPUT",
          }
        : block.kind === "allocate"
        ? {
            icon: <HardDrive className="h-3 w-3" />,
            badge: "bg-emerald-100 text-emerald-700",
            tag: "HEAP",
          }
        : block.kind === "return"
        ? {
            icon: <CornerDownRight className="h-3 w-3" />,
            badge: "bg-purple-100 text-purple-700",
            tag: "RETURN",
          }
        : {
            icon: <ArrowRight className="h-3 w-3" />,
            badge: "bg-indigo-100 text-indigo-700",
            tag: "SET",
          };

    return (
      <div
        key={`stmt-${block.line}`}
        ref={isActive ? activeRef : undefined}
        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-all ${
          isError
            ? "border-rose-400 bg-rose-50 ring-2 ring-rose-200"
            : isActive
            ? "border-indigo-400 bg-indigo-50/90 shadow-xs ring-2 ring-indigo-200"
            : "border-slate-200 bg-white hover:border-slate-300"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${meta.badge}`}
          >
            {meta.icon}
          </span>
          <span className="truncate font-mono text-xs font-medium text-slate-800">
            {block.label}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {isActive && step?.detail && (
            <span className="rounded bg-indigo-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
              {step.detail}
            </span>
          )}
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-slate-500">
            {meta.tag}
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            L{block.line}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-auto bg-[#F8FAFC] p-3">
      {blocks.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
          Write DAP statements inside algorithm ... endprogram to see visual flow blocks.
        </div>
      ) : (
        <div className="space-y-2">{blocks.map(renderBlock)}</div>
      )}
    </div>
  );
}
