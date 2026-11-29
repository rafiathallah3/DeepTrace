"use client";

import { useEffect, useRef } from "react";
import { EditorState, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import { basicSetup } from "codemirror";
import * as Y from "yjs";
import { yCollab } from "y-codemirror.next";
import { dapSyntaxExtension } from "@/lib/dapHighlight";
import type { ChatMessage, RoomMember, RoomMeta, StepRef } from "@/types/room";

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
  displayName?: string;
  isAnonymous?: boolean;
  activeLine: number | null;
  onChange: (code: string) => void;
  onPeersChange?: (count: number) => void;
  onMembersChange?: (members: RoomMember[]) => void;
  onSelfMember?: (self: RoomMember | null) => void;
  onRoomMeta?: (meta: RoomMeta) => void;
  onChatHistory?: (messages: ChatMessage[]) => void;
  onChatMessage?: (message: ChatMessage) => void;
  onRemoteStep?: (stepIdx: number) => void;
  onRemoteRun?: (stepIdx: number) => void;
  broadcastStepRef?: React.MutableRefObject<((stepIdx: number) => void) | null>;
  broadcastRunRef?: React.MutableRefObject<((stepIdx: number) => void) | null>;
  replaceCodeRef?: React.MutableRefObject<((nextCode: string) => void) | null>;
  sendChatRef?: React.MutableRefObject<
    ((text: string, stepRef: StepRef | null) => void) | null
  >;
}

export function DapEditor({
  initialCode,
  roomCode,
  displayName = "",
  isAnonymous = false,
  activeLine,
  onChange,
  onPeersChange,
  onMembersChange,
  onSelfMember,
  onRoomMeta,
  onChatHistory,
  onChatMessage,
  onRemoteStep,
  onRemoteRun,
  broadcastStepRef,
  broadcastRunRef,
  replaceCodeRef,
  sendChatRef,
}: DapEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const initialCodeRef = useRef(initialCode);
  initialCodeRef.current = initialCode;

  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;
  const isAnonymousRef = useRef(isAnonymous);
  isAnonymousRef.current = isAnonymous;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onPeersRef = useRef(onPeersChange);
  onPeersRef.current = onPeersChange;
  const onMembersRef = useRef(onMembersChange);
  onMembersRef.current = onMembersChange;
  const onSelfRef = useRef(onSelfMember);
  onSelfRef.current = onSelfMember;
  const onRoomMetaRef = useRef(onRoomMeta);
  onRoomMetaRef.current = onRoomMeta;
  const onChatHistoryRef = useRef(onChatHistory);
  onChatHistoryRef.current = onChatHistory;
  const onChatMessageRef = useRef(onChatMessage);
  onChatMessageRef.current = onChatMessage;
  const onRemoteStepRef = useRef(onRemoteStep);
  onRemoteStepRef.current = onRemoteStep;
  const onRemoteRunRef = useRef(onRemoteRun);
  onRemoteRunRef.current = onRemoteRun;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const ydoc = new Y.Doc();
    const ytext = ydoc.getText("dap-source");

    // In solo mode, populate initialCode immediately.
    // In room mode, wait for server's sync_init so joiners never overwrite/duplicate existing room code!
    if (!roomCode && initialCodeRef.current) {
      ytext.insert(0, initialCodeRef.current);
    }

    let ws: WebSocket | null = null;
    if (roomCode) {
      const wsBase = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000";
      const params = new URLSearchParams();
      if (displayNameRef.current.trim()) {
        params.set("name", displayNameRef.current.trim());
      }
      if (isAnonymousRef.current) {
        params.set("anonymous", "true");
      }
      const query = params.toString();
      ws = new WebSocket(
        `${wsBase}/ws/rooms/${roomCode}${query ? `?${query}` : ""}`
      );
      ws.binaryType = "arraybuffer";

      ydoc.on("update", (update: Uint8Array, origin: unknown) => {
        if (origin !== "remote" && ws && ws.readyState === WebSocket.OPEN) {
          ws.send(update);
        }
      });

      ws.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) {
          Y.applyUpdate(ydoc, new Uint8Array(event.data), "remote");
          onChangeRef.current(ytext.toString());
        } else if (typeof event.data === "string") {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === "sync_init") {
              if (typeof msg.peers === "number") {
                onPeersRef.current?.(msg.peers);
              }
              if (Array.isArray(msg.members)) {
                onMembersRef.current?.(msg.members);
              }
              if (msg.self) {
                onSelfRef.current?.(msg.self);
              }
              if (typeof msg.title === "string") {
                onRoomMetaRef.current?.({
                  title: msg.title,
                  topic: typeof msg.topic === "string" ? msg.topic : "",
                  hostName:
                    typeof msg.hostName === "string" ? msg.hostName : "Anonymous",
                });
              }
              if (Array.isArray(msg.messages)) {
                onChatHistoryRef.current?.(msg.messages);
              }
              if (!msg.hasDoc && ytext.length === 0 && initialCodeRef.current) {
                ydoc.transact(() => {
                  ytext.insert(0, initialCodeRef.current);
                });
              }
              onChangeRef.current(ytext.toString());
              if (msg.hasRun) {
                onRemoteRunRef.current?.(
                  typeof msg.stepIdx === "number" ? msg.stepIdx : 0
                );
              }
            } else if (msg.type === "presence") {
              if (typeof msg.peers === "number") {
                onPeersRef.current?.(msg.peers);
              }
              if (Array.isArray(msg.members)) {
                onMembersRef.current?.(msg.members);
              }
            } else if (msg.type === "chat" && msg.message) {
              onChatMessageRef.current?.(msg.message);
            } else if (msg.type === "run") {
              onRemoteRunRef.current?.(
                typeof msg.stepIdx === "number" ? msg.stepIdx : 0
              );
            } else if (msg.type === "step" && typeof msg.stepIdx === "number") {
              onRemoteStepRef.current?.(msg.stepIdx);
            }
          } catch {
            // ignore non-JSON text
          }
        }
      };

      if (broadcastStepRef) {
        broadcastStepRef.current = (stepIdx: number) => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "step", stepIdx }));
          }
        };
      }
      if (broadcastRunRef) {
        broadcastRunRef.current = (stepIdx: number) => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "run", stepIdx }));
          }
        };
      }
      if (sendChatRef) {
        sendChatRef.current = (text: string, stepRef: StepRef | null) => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "chat", text, stepRef }));
          }
        };
      }
    } else {
      if (broadcastStepRef) broadcastStepRef.current = null;
      if (broadcastRunRef) broadcastRunRef.current = null;
      if (sendChatRef) sendChatRef.current = null;
      onMembersRef.current?.([]);
      onSelfRef.current?.(null);
      onChatHistoryRef.current?.([]);
    }

    if (replaceCodeRef) {
      replaceCodeRef.current = (nextCode: string) => {
        ydoc.transact(() => {
          ytext.delete(0, ytext.length);
          ytext.insert(0, nextCode);
        });
      };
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
        dapSyntaxExtension,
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
      if (broadcastRunRef) broadcastRunRef.current = null;
      if (replaceCodeRef) replaceCodeRef.current = null;
      if (sendChatRef) sendChatRef.current = null;
      ydoc.destroy();
    };
  }, [roomCode, broadcastStepRef, broadcastRunRef, replaceCodeRef, sendChatRef]);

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
