"use client";

import { useState } from "react";

interface ResizeHandleProps {
  direction: "horizontal" | "vertical";
  onResize: (deltaPx: number) => void;
  onReset: () => void;
  className?: string;
  ariaLabel?: string;
}

export function ResizeHandle({
  direction,
  onResize,
  onReset,
  className = "",
  ariaLabel = "Resize panel",
}: ResizeHandleProps) {
  const [dragging, setDragging] = useState(false);

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(true);
    let lastPos = direction === "horizontal" ? e.clientX : e.clientY;

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor =
      direction === "horizontal" ? "col-resize" : "row-resize";
    document.body.style.userSelect = "none";

    function handlePointerMove(ev: PointerEvent) {
      const currentPos = direction === "horizontal" ? ev.clientX : ev.clientY;
      const delta = currentPos - lastPos;
      if (delta !== 0) {
        lastPos = currentPos;
        onResize(delta);
      }
    }

    function handlePointerUp() {
      setDragging(false);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
  }

  if (direction === "horizontal") {
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={ariaLabel}
        title="Drag to resize · Double-click to reset"
        onPointerDown={handlePointerDown}
        onDoubleClick={onReset}
        className={`group relative z-10 flex w-2.5 shrink-0 cursor-col-resize items-center justify-center select-none ${className}`}
      >
        <div
          className={`h-full w-px transition-colors ${
            dragging
              ? "bg-indigo-500"
              : "bg-slate-200/80 group-hover:bg-indigo-400"
          }`}
        />
        <div
          className={`absolute h-9 w-1 rounded-full transition-all ${
            dragging
              ? "h-12 bg-indigo-600 shadow-xs"
              : "bg-slate-300 group-hover:bg-indigo-500"
          }`}
        />
      </div>
    );
  }

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={ariaLabel}
      title="Drag to resize · Double-click to reset"
      onPointerDown={handlePointerDown}
      onDoubleClick={onReset}
      className={`group relative z-10 flex h-2.5 shrink-0 cursor-row-resize items-center justify-center select-none ${className}`}
    >
      <div
        className={`h-px w-full transition-colors ${
          dragging
            ? "bg-indigo-500"
            : "bg-slate-200/80 group-hover:bg-indigo-400"
        }`}
      />
      <div
        className={`absolute h-1 w-9 rounded-full transition-all ${
          dragging
            ? "w-12 bg-indigo-600 shadow-xs"
            : "bg-slate-300 group-hover:bg-indigo-500"
        }`}
      />
    </div>
  );
}
