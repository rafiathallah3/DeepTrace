"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Hash,
  MessageSquare,
  Send,
  Users,
  X,
} from "lucide-react";
import type { ChatMessage, RoomMember, StepRef } from "@/types/room";

interface RoomChatProps {
  roomCode: string;
  roomTitle: string;
  roomTopic: string;
  selfMember: RoomMember | null;
  members: RoomMember[];
  messages: ChatMessage[];
  currentStepIdx: number;
  currentLine: number | null;
  hasTrace: boolean;
  onSendMessage: (text: string, stepRef: StepRef | null) => void;
  onJumpToStep: (stepIdx: number) => void;
  onClose: () => void;
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function RoomChat({
  roomCode,
  roomTitle,
  roomTopic,
  selfMember,
  members,
  messages,
  currentStepIdx,
  currentLine,
  hasTrace,
  onSendMessage,
  onJumpToStep,
  onClose,
}: RoomChatProps) {
  const [draft, setDraft] = useState("");
  const [attachStep, setAttachStep] = useState(false);
  const [copied, setCopied] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    const stepRef: StepRef | null =
      attachStep && hasTrace
        ? { stepIdx: currentStepIdx, line: currentLine ?? 0 }
        : null;
    onSendMessage(cleaned, stepRef);
    setDraft("");
    setAttachStep(false);
  }

  function handleCopyCode() {
    navigator.clipboard.writeText(roomCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <aside
      aria-label="Study Room Chat"
      className="fixed bottom-4 right-4 top-16 z-40 flex w-[340px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/15"
    >
      {/* Header */}
      <div className="border-b border-slate-200 bg-slate-50/90 px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <MessageSquare className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
              <h2 className="truncate text-xs font-bold text-slate-900">
                {roomTitle || `Study Room ${roomCode}`}
              </h2>
            </div>
            {roomTopic ? (
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500">
                {roomTopic}
              </p>
            ) : (
              <p className="mt-0.5 text-[11px] text-slate-400">
                Live collaborative study chat
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-600"
            title="Close chat drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Invite code + Online count bar */}
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <button
            onClick={handleCopyCode}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-700"
            title="Copy invite code"
          >
            <span>{roomCode}</span>
            {copied ? (
              <Check className="h-3 w-3 text-emerald-600" />
            ) : (
              <Copy className="h-3 w-3 text-slate-400" />
            )}
          </button>

          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            <Users className="h-3 w-3" />
            {members.length || 1} online
          </span>
        </div>

        {/* Online Members Pills */}
        {members.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {members.map((m) => {
              const isSelf = selfMember?.id === m.id;
              return (
                <span
                  key={m.id}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: m.color }}
                  />
                  <span className="max-w-[96px] truncate">{m.name}</span>
                  {isSelf && (
                    <span className="text-[9px] font-semibold text-indigo-600">
                      (you)
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Message Feed */}
      <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#F8FAFC] px-3.5 py-3">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <MessageSquare className="h-7 w-7 text-slate-300" />
            <p className="mt-2 text-xs font-medium text-slate-500">
              No messages yet
            </p>
            <p className="mt-0.5 max-w-[220px] text-[11px] text-slate-400">
              Discuss the algorithm, ask questions, or tag a trace step to point
              peers to the exact line.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.kind === "system") {
              return (
                <div key={msg.id} className="flex justify-center">
                  <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 text-[10px] font-medium text-slate-500">
                    {msg.text}
                  </span>
                </div>
              );
            }

            const isMine = Boolean(
              selfMember && msg.senderId && msg.senderId === selfMember.id
            );

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
              >
                <div className="mb-0.5 flex items-center gap-1.5 px-1">
                  {!isMine && (
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: msg.color || "#4f46e5" }}
                    />
                  )}
                  <span className="text-[10px] font-semibold text-slate-600">
                    {isMine ? "You" : msg.senderName || "Peer"}
                  </span>
                  {msg.isAnonymous && (
                    <span className="rounded bg-slate-200/80 px-1 py-0.2 text-[9px] font-medium text-slate-500">
                      anon
                    </span>
                  )}
                  <span className="text-[10px] text-slate-400">
                    {formatTime(msg.timestamp)}
                  </span>
                </div>

                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed shadow-2xs ${
                    isMine
                      ? "rounded-tr-sm bg-indigo-600 text-white"
                      : "rounded-tl-sm border border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  {msg.stepRef && (
                    <button
                      type="button"
                      onClick={() => onJumpToStep(msg.stepRef!.stepIdx)}
                      className={`mb-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                        isMine
                          ? "bg-white/20 text-white hover:bg-white/30"
                          : "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100"
                      }`}
                      title="Jump to this execution step"
                    >
                      <Hash className="h-2.5 w-2.5" />
                      Step {msg.stepRef.stepIdx + 1}
                      {msg.stepRef.line > 0 ? ` · Line ${msg.stepRef.line}` : ""}
                    </button>
                  )}
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-slate-200 bg-white p-3"
      >
        {hasTrace && (
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setAttachStep((prev) => !prev)}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-mono text-[10px] font-semibold transition ${
                attachStep
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "border border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300 hover:text-indigo-700"
              }`}
            >
              <Hash className="h-3 w-3" />
              {attachStep
                ? `Tagging Step ${currentStepIdx + 1}${currentLine ? ` · L${currentLine}` : ""}`
                : `Tag Step ${currentStepIdx + 1}${currentLine ? ` · L${currentLine}` : ""}`}
            </button>
            {selfMember && (
              <span className="truncate text-[10px] text-slate-400">
                as <strong className="text-slate-600">{selfMember.name}</strong>
              </span>
            )}
          </div>
        )}

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={500}
            placeholder="Message the study room..."
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-2xs transition hover:bg-indigo-500 disabled:opacity-40"
            title="Send message"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </aside>
  );
}
