"use client";

import { useEffect, useRef } from "react";
import { EditorState, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import { basicSetup } from "codemirror";
import * as Y from "yjs";
import { yCollab } from "y-codemirror.next";

const setExecLineEffect = StateEffect.define<number | null>();

const execLineField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    decorations = decorations.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setExecLineEffect)) {
        if (e.value === null || e.value < 1 || e.value > tr.state.doc.lines) {
          return Decoration.none;
        }
        const line = tr.state.doc.line(e.value);
        return Decoration.set([
          Decoration.line({ class: "cm-exec-line" }).range(line.from),
        ]);
      }
    }
    return decorations;
  },
  provide: (f) => EditorView.decorations.from(f),
});

interface DapEditorProps {
  initialCode: string;
  roomCode: string | null;
  activeLine: number | null;
  onChange: (code: string) => void;
  onPeersChange?: (count: number) => void;
  onRemoteStep?: (stepIdx: number) => void;
  broadcastStepRef?: React.MutableRefObject<((stepIdx: number) => void) | null>;
}

export function DapEditor({
  initialCode,
  roomCode,
  activeLine,
  onChange,
  onPeersChange,
  onRemoteStep,
  broadcastStepRef,
}: DapEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onPeersRef = useRef(onPeersChange);
  onPeersRef.current = onPeersChange;
  const onRemoteStepRef = useRef(onRemoteStep);
  onRemoteStepRef.current = onRemoteStep;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const ydoc = new Y.Doc();
    const ytext = ydoc.getText("dap-source");

    if (ytext.length === 0 && initialCode) {
      ytext.insert(0, initialCode);
    }

    let ws: WebSocket | null = null;
    if (roomCode) {
      const wsBase = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000";
      ws = new WebSocket(`${wsBase}/ws/rooms/${roomCode}`);
      ws.binaryType = "arraybuffer";

      ws.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) {
          Y.applyUpdate(ydoc, new Uint8Array(event.data), "remote");
        } else if (typeof event.data === "string") {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === "presence" && typeof msg.peers === "number") {
              onPeersRef.current?.(msg.peers);
            } else if (msg.type === "step" && typeof msg.stepIdx === "number") {
              onRemoteStepRef.current?.(msg.stepIdx);
            }
          } catch {
            // ignore non-JSON text
          }
        }
      };

      ydoc.on("update", (update: Uint8Array, origin: unknown) => {
        if (origin !== "remote" && ws && ws.readyState === WebSocket.OPEN) {
          ws.send(update);
        }
      });

      if (broadcastStepRef) {
        broadcastStepRef.current = (stepIdx: number) => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "step", stepIdx }));
          }
        };
      }
    } else if (broadcastStepRef) {
      broadcastStepRef.current = null;
    }

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        onChangeRef.current(update.state.doc.toString());
      }
    });

    const lightTheme = EditorView.theme({
      "&": {
        height: "100%",
        fontSize: "13.5px",
        fontFamily: "var(--font-mono), monospace",
        backgroundColor: "#ffffff",
        color: "#0f172a",
      },
      ".cm-content": {
        padding: "12px 0",
        caretColor: "#4f46e5",
      },
      ".cm-gutters": {
        backgroundColor: "#f8fafc",
        color: "#94a3b8",
        borderRight: "1px solid #e2e8f0",
        paddingRight: "6px",
      },
      ".cm-activeLineGutter": {
        backgroundColor: "#eef2ff",
        color: "#4f46e5",
        fontWeight: "600",
      },
      ".cm-activeLine": {
        backgroundColor: "rgba(241, 245, 249, 0.7)",
      },
      ".cm-cursor": {
        borderLeftColor: "#4f46e5",
        borderLeftWidth: "2px",
      },
      "&.cm-focused .cm-selectionBackground, ::selection": {
        backgroundColor: "#e0e7ff",
      },
    });

    const state = EditorState.create({
      doc: ytext.toString(),
      extensions: [
        basicSetup,
        yCollab(ytext, null),
        execLineField,
        updateListener,
        lightTheme,
      ],
    });

    const view = new EditorView({ state, parent: container });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
      if (ws) ws.close();
      if (broadcastStepRef) broadcastStepRef.current = null;
      ydoc.destroy();
    };
  }, [roomCode, initialCode, broadcastStepRef]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: setExecLineEffect.of(activeLine) });
  }, [activeLine]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full overflow-hidden bg-white"
    />
  );
}
