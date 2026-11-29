"use client";

import { useEffect, useMemo, useRef } from "react";
import type { TraceStep } from "@/types/trace";

type BlockKind =
  | "loop"
  | "condition"
  | "assign"
  | "print"
  | "allocate"
  | "return";

interface FlowBlock {
  kind: BlockKind;
  line: number;
  label: string;
  keyword?: string;
  pillText?: string;
  children?: FlowBlock[];
  elseChildren?: FlowBlock[];
}

interface BlockStack {
  id: string;
  hatTitle: string;
  isFunction: boolean;
  blocks: FlowBlock[];
}

function parseRange(lines: string[], from: number, to: number): [FlowBlock[], number] {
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
    if ((t.startsWith("for ") || t.startsWith("while ")) && t.endsWith(" do")) {
      const [children, endIdx] = parseRange(lines, i + 1, to);
      const isWhile = t.startsWith("while ");
      const pill = t
        .replace(/^(while|for)\s+/, "")
        .replace(/\s+do$/, "");
      blocks.push({
        kind: "loop",
        line: lineNum,
        label: t.replace(/\s+do$/, ""),
        keyword: isWhile ? "while" : "for",
        pillText: pill,
        children,
      });
      i = endIdx + 1;
      continue;
    }
    if (t.startsWith("if ") && t.endsWith(" then")) {
      const [thenChildren, stopIdx] = parseRange(lines, i + 1, to);
      let elseChildren: FlowBlock[] | undefined;
      let finalIdx = stopIdx;
      if (stopIdx < to && lines[stopIdx].trim() === "else") {
        const [eChildren, endIfIdx] = parseRange(lines, stopIdx + 1, to);
        elseChildren = eChildren;
        finalIdx = endIfIdx;
      }
      blocks.push({
        kind: "condition",
        line: lineNum,
        label: t.replace(/^if\s+/, "").replace(/\s+then$/, ""),
        keyword: "if",
        pillText: t.replace(/^if\s+/, "").replace(/\s+then$/, ""),
        children: thenChildren,
        elseChildren,
      });
      i = finalIdx + 1;
      continue;
    }
    if (t.startsWith("print ")) {
      blocks.push({
        kind: "print",
        line: lineNum,
        label: t,
        keyword: "print",
        pillText: t.replace(/^print\s+/, ""),
      });
    } else if (t.startsWith("allocate(")) {
      const inner = t.replace(/^allocate\(/, "").replace(/\)$/, "");
      blocks.push({
        kind: "allocate",
        line: lineNum,
        label: t,
        keyword: "allocate",
        pillText: inner,
      });
    } else if (t.startsWith("return ")) {
      blocks.push({
        kind: "return",
        line: lineNum,
        label: t,
        keyword: "return",
        pillText: t.replace(/^return\s+/, ""),
      });
    } else if (t.includes("<-")) {
      const [lhs, ...rest] = t.split("<-");
      blocks.push({
        kind: "assign",
        line: lineNum,
        label: t,
        keyword: lhs.trim(),
        pillText: rest.join("<-").trim(),
      });
    }
    i++;
  }
  return [blocks, i];
}

function parseDapStacks(source: string): BlockStack[] {
  const lines = source.split("\n");
  const stacks: BlockStack[] = [];

  let programName = "Start code here";
  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith("program ")) {
      programName = t;
      break;
    }
  }

  // Main algorithm stack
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
    const [blocks] = parseRange(lines, mainStart, lines.length);
    if (blocks.length > 0) {
      stacks.push({
        id: "main",
        hatTitle: programName,
        isFunction: false,
        blocks,
      });
    }
  }

  // Helper function stacks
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
      const [blocks] = parseRange(lines, bodyStart, endIdx);
      if (blocks.length > 0) {
        stacks.push({
          id: `fn-${i}`,
          hatTitle: t.replace(/\s*->.*$/, ""),
          isFunction: true,
          blocks,
        });
      }
      i = endIdx;
    }
  }

  return stacks;
}

/** Small protruding puzzle tab on the bottom of a Scratch block */
function PuzzleTab({ color }: { color: string }) {
  return (
    <div
      className="pointer-events-none absolute -bottom-[6px] left-5 z-20 h-[7px] w-7 rounded-b-md"
      style={{ backgroundColor: color }}
    />
  );
}

/** Small top notch indent so upper block's tab snaps into this block */
function TopNotch({ bg = "#F8FAFC" }: { bg?: string }) {
  return (
    <div
      className="pointer-events-none absolute -top-[1px] left-5 z-10 h-[5px] w-7 rounded-b-sm opacity-45"
      style={{ backgroundColor: bg }}
    />
  );
}

interface FlowBlocksProps {
  source: string;
  step: TraceStep | null;
  steps?: TraceStep[];
  currentStepIdx?: number;
  errorLine?: number;
  onSelectStep?: (stepIdx: number) => void;
}

export function FlowBlocks({
  source,
  step,
  steps = [],
  currentStepIdx = 0,
  errorLine,
  onSelectStep,
}: FlowBlocksProps) {
  const stacks = useMemo(() => parseDapStacks(source), [source]);
  const activeRef = useRef<HTMLDivElement | null>(null);

  const hitCountByLine = useMemo(() => {
    const map = new Map<number, number>();
    for (let i = 0; i <= currentStepIdx && i < steps.length; i++) {
      const ln = steps[i].line;
      map.set(ln, (map.get(ln) ?? 0) + 1);
    }
    return map;
  }, [steps, currentStepIdx]);

  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [step?.step]);

  function jumpToLine(targetLine: number) {
    if (!onSelectStep || steps.length === 0) return;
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

  function renderBlock(block: FlowBlock) {
    const isActive = step?.line === block.line;
    const isError = errorLine === block.line;
    const hitCount = hitCountByLine.get(block.line) ?? 0;

    const ringClass = isError
      ? "ring-4 ring-rose-400/90 z-30"
      : isActive
      ? "ring-4 ring-yellow-300 shadow-lg scale-[1.01] z-30"
      : "hover:brightness-105";

    // --- C-BLOCK: LOOP (Scratch Deep Purple #5B449E) ---
    if (block.kind === "loop") {
      const bg = "#5B449E";
      return (
        <div
          key={`loop-${block.line}`}
          ref={isActive ? activeRef : undefined}
          className="relative -mt-[1px] select-none"
        >
          {/* Top header bar */}
          <div
            onClick={() => jumpToLine(block.line)}
            style={{ backgroundColor: bg }}
            className={`relative flex cursor-pointer items-center justify-between gap-2 rounded-t-lg rounded-br-lg border border-[#453180] px-3 py-2 text-white shadow-xs transition-all ${ringClass}`}
          >
            <TopNotch />
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs font-bold">
              <span>{block.keyword}</span>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-800 shadow-inner">
                {block.pillText}
              </span>
              <span>:</span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {isActive && step?.detail && (
                <span className="rounded-full bg-yellow-300 px-2 py-0.5 font-mono text-[10px] font-extrabold text-slate-900 shadow-xs">
                  {step.detail}
                </span>
              )}
              {hitCount > 0 && (
                <span className="rounded-full bg-black/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  ×{hitCount}
                </span>
              )}
              <span className="font-mono text-[10px] text-white/70">
                L{block.line}
              </span>
            </div>
          </div>

          {/* C-mouth: left spine + indented inner stack */}
          <div className="flex">
            <div
              className="w-4 shrink-0 border-l border-[#453180]"
              style={{ backgroundColor: bg }}
            />
            <div className="flex-1 space-y-0.5 py-1 pl-0.5 pr-1">
              {block.children && block.children.length > 0 ? (
                block.children.map(renderBlock)
              ) : (
                <div className="rounded-md border border-dashed border-purple-300 px-2 py-1 text-[10px] italic text-slate-400">
                  empty body
                </div>
              )}
            </div>
          </div>

          {/* Bottom closing lip with puzzle tab */}
          <div
            style={{ backgroundColor: bg }}
            className="relative h-5 w-44 rounded-b-lg rounded-tr-lg border border-t-0 border-[#453180] shadow-xs"
          >
            <span className="pl-3 font-mono text-[9px] font-bold uppercase tracking-wider text-white/60">
              end{block.keyword}
            </span>
            <PuzzleTab color={bg} />
          </div>
        </div>
      );
    }

    // --- C / E-BLOCK: IF / ELSE (Scratch Royal Violet #6D4AFF) ---
    if (block.kind === "condition") {
      const bg = "#6D4AFF";
      const hasElse = (block.elseChildren?.length ?? 0) > 0;
      return (
        <div
          key={`cond-${block.line}`}
          ref={isActive ? activeRef : undefined}
          className="relative -mt-[1px] select-none"
        >
          <div
            onClick={() => jumpToLine(block.line)}
            style={{ backgroundColor: bg }}
            className={`relative flex cursor-pointer items-center justify-between gap-2 rounded-t-lg rounded-br-lg border border-[#5333D6] px-3 py-2 text-white shadow-xs transition-all ${ringClass}`}
          >
            <TopNotch />
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs font-bold">
              <span>if</span>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-800 shadow-inner">
                {block.pillText}
              </span>
              <span>then</span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {isActive && step?.detail && (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold shadow-xs ${
                    step.action === "branch_true"
                      ? "bg-emerald-300 text-emerald-950"
                      : "bg-slate-200 text-slate-800"
                  }`}
                >
                  {step.detail}
                </span>
              )}
              <span className="font-mono text-[10px] text-white/70">
                L{block.line}
              </span>
            </div>
          </div>

          {/* Then mouth */}
          <div className="flex">
            <div
              className="w-4 shrink-0 border-l border-[#5333D6]"
              style={{ backgroundColor: bg }}
            />
            <div className="flex-1 space-y-0.5 py-1 pl-0.5 pr-1">
              {block.children?.map(renderBlock)}
            </div>
          </div>

          {/* Optional Else bar + mouth */}
          {hasElse && (
            <>
              <div
                style={{ backgroundColor: bg }}
                className="flex h-6 w-36 items-center rounded-r-lg border-y border-r border-[#5333D6] pl-3 font-mono text-[11px] font-bold text-white"
              >
                else
              </div>
              <div className="flex">
                <div
                  className="w-4 shrink-0 border-l border-[#5333D6]"
                  style={{ backgroundColor: bg }}
                />
                <div className="flex-1 space-y-0.5 py-1 pl-0.5 pr-1">
                  {block.elseChildren?.map(renderBlock)}
                </div>
              </div>
            </>
          )}

          {/* Closing lip */}
          <div
            style={{ backgroundColor: bg }}
            className="relative h-5 w-40 rounded-b-lg rounded-tr-lg border border-t-0 border-[#5333D6] shadow-xs"
          >
            <span className="pl-3 font-mono text-[9px] font-bold uppercase tracking-wider text-white/60">
              endif
            </span>
            <PuzzleTab color={bg} />
          </div>
        </div>
      );
    }

    // --- STACK BLOCKS: print (Orange), allocate (Crimson Pink), return (Emerald), assign (Blue) ---
    const palette =
      block.kind === "print"
        ? { bg: "#E69126", border: "#C57614" }
        : block.kind === "allocate"
        ? { bg: "#D92B5A", border: "#B31D46" }
        : block.kind === "return"
        ? { bg: "#10B981", border: "#059669" }
        : { bg: "#4C97FF", border: "#3373CC" };

    return (
      <div
        key={`stmt-${block.line}`}
        ref={isActive ? activeRef : undefined}
        onClick={() => jumpToLine(block.line)}
        style={{ backgroundColor: palette.bg, borderColor: palette.border }}
        className={`relative -mt-[1px] flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-white shadow-xs transition-all select-none ${ringClass}`}
      >
        <TopNotch />
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 font-mono text-xs font-bold">
          {block.kind === "print" ? (
            <>
              <span>print(</span>
              <span className="max-w-[180px] truncate rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-800 shadow-inner">
                {block.pillText}
              </span>
              <span>)</span>
            </>
          ) : block.kind === "allocate" ? (
            <>
              <span>allocate(</span>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-800 shadow-inner">
                {block.pillText}
              </span>
              <span>)</span>
            </>
          ) : block.kind === "return" ? (
            <>
              <span>return</span>
              <span className="max-w-[180px] truncate rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-800 shadow-inner">
                {block.pillText}
              </span>
            </>
          ) : (
            <>
              <span className="truncate">{block.keyword}</span>
              <span className="text-white/80">←</span>
              <span className="max-w-[180px] truncate rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-800 shadow-inner">
                {block.pillText}
              </span>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isActive && step?.detail && (
            <span className="max-w-[110px] truncate rounded-full bg-yellow-300 px-2 py-0.5 font-mono text-[10px] font-extrabold text-slate-900 shadow-xs">
              {step.detail}
            </span>
          )}
          <span className="font-mono text-[10px] text-white/75">
            L{block.line}
          </span>
        </div>

        {block.kind !== "return" && <PuzzleTab color={palette.bg} />}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-auto bg-[#F1F5F9] p-4">
      {stacks.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
          Write DAP statements inside algorithm ... endprogram to see Scratch-style blocks.
        </div>
      ) : (
        <div className="space-y-6 pb-6">
          {stacks.map((stack) => (
            <div key={stack.id} className="inline-block min-w-[270px] max-w-full">
              {/* Scratch Hat Block */}
              <div
                style={{
                  backgroundColor: stack.isFunction ? "#0EA5E9" : "#F5B82E",
                  borderColor: stack.isFunction ? "#0284C7" : "#D99B16",
                }}
                className="relative inline-flex items-center gap-2 rounded-t-[26px] rounded-br-lg border px-4 pb-2 pt-3 font-mono text-xs font-extrabold text-white shadow-xs select-none"
              >
                <span># {stack.hatTitle}</span>
                <PuzzleTab
                  color={stack.isFunction ? "#0EA5E9" : "#F5B82E"}
                />
              </div>

              {/* Interlocking Stack */}
              <div className="mt-1 space-y-1">
                {stack.blocks.map(renderBlock)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
