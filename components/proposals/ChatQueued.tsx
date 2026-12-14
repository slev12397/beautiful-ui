"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { Shimmer } from "@/components/atoms/Shimmer";

/* ─────────────────────────────────────────────────────────
 * CHAT — QUEUED
 * A variant of Chat: while the agent works, anything you send
 * waits in a small queue above the composer instead of cutting
 * in. Each queued message can be taken back (its words return
 * to the composer) or sent now (the run stops for it). When the
 * run ends, the first one rises into the thread and the agent
 * starts on it; the queue eases shut as it empties.
 *
 *     0ms   thread: "Enough pistachio for the weekend?"
 *           working line shimmers "Checking freezer stock…"
 *   900ms   demo types "Check mint chip too" → queued (row grows 220ms)
 *  2300ms   demo types a second message → "Queued · 2"
 *  4200ms   reply lands; first queued row folds (180ms) and
 *           rises into the thread as a bubble (300ms)
 *  7000ms   second reply; last queued row goes, queue closes
 * 10000ms   last reply · 13.5s loop
 *
 * Any pointer or key hands the demo over; runs keep going.
 * ───────────────────────────────────────────────────────── */

const EASE = "cubic-bezier(0.23,1,0.32,1)";

type Run = {
  id: number;
  working: string;
  title: string;
  sub: string;
  reply: string;
  ms: number;
};

type Msg =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "agent"; title: string; sub: string; secs: number; text: string }
  | { id: number; role: "stopped"; title: string };

type Queued = { id: number; text: string };

type State = { seq: number; thread: Msg[]; run: Run | null; queue: Queued[] };

type Action =
  | { type: "send"; text: string }
  | { type: "finish"; runId: number }
  | { type: "sendNow"; id: number }
  | { type: "remove"; id: number }
  | { type: "reset" };

const OPENER = "Do we have enough pistachio for the weekend?";
const DEMO_QUEUE = ["Check mint chip too", "Draft a pistachio reorder if we're low"];

const SCRIPT: Record<string, Omit<Run, "id">> = {
  [OPENER]: {
    working: "Checking freezer stock…",
    title: "Freezer stock",
    sub: "Inventory",
    reply: "Pistachio covers Saturday. Sunday runs short at the Elm St and Harbor shops.",
    ms: 4200,
  },
  [DEMO_QUEUE[0]]: {
    working: "Counting mint chip tubs…",
    title: "Mint chip",
    sub: "Inventory",
    reply: "Mint chip is fine: 14 tubs across all three freezers.",
    ms: 2800,
  },
  [DEMO_QUEUE[1]]: {
    working: "Drafting a reorder…",
    title: "Reorder",
    sub: "Suppliers",
    reply: "Drafted 6 tubs of pistachio from Verde Farms for Friday delivery.",
    ms: 3000,
  },
};

function runFor(text: string, id: number): Run {
  const scripted = SCRIPT[text];
  if (scripted) return { id, ...scripted };
  const short = text.length > 42 ? `${text.slice(0, 40)}…` : text;
  return {
    id,
    working: "Reading the shop notes…",
    title: "Follow-up",
    sub: "Notes",
    reply: `Added to today's list: “${short}”. I'll fold it into the weekend plan.`,
    ms: 2600,
  };
}

const initial: State = {
  seq: 2,
  thread: [{ id: 0, role: "user", text: OPENER }],
  run: runFor(OPENER, 1),
  queue: [],
};

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "send": {
      const id = state.seq;
      if (state.run) return { ...state, seq: id + 1, queue: [...state.queue, { id, text: action.text }] };
      return {
        ...state,
        seq: id + 2,
        thread: [...state.thread, { id, role: "user", text: action.text }],
        run: runFor(action.text, id + 1),
      };
    }
    case "finish": {
      const run = state.run;
      if (!run || run.id !== action.runId) return state;
      const reply: Msg = { id: run.id, role: "agent", title: run.title, sub: run.sub, secs: Math.round(run.ms / 1000), text: run.reply };
      const [next, ...rest] = state.queue;
      if (!next) return { ...state, thread: [...state.thread, reply], run: null };
      return {
        seq: state.seq + 1,
        thread: [...state.thread, reply, { id: next.id, role: "user", text: next.text }],
        run: runFor(next.text, state.seq),
        queue: rest,
      };
    }
    case "sendNow": {
      const item = state.queue.find((q) => q.id === action.id);
      if (!item) return state;
      const stopped: Msg[] = state.run ? [{ id: state.run.id, role: "stopped", title: state.run.title }] : [];
      return {
        seq: state.seq + 1,
        thread: [...state.thread, ...stopped, { id: item.id, role: "user", text: item.text }],
        run: runFor(item.text, state.seq),
        queue: state.queue.filter((q) => q.id !== action.id),
      };
    }
    case "remove":
      return { ...state, queue: state.queue.filter((q) => q.id !== action.id) };
    case "reset":
      return initial;
  }
}

/* Keeps removed rows around for their exit, so the queue can ease shut. */
function useLeaving<T extends { id: number }>(items: T[], ms: number) {
  const [prev, setPrev] = useState(items);
  const [shown, setShown] = useState<{ item: T; leaving: boolean }[]>(() =>
    items.map((item) => ({ item, leaving: false })),
  );
  if (prev !== items) {
    setPrev(items);
    const ids = new Set(items.map((i) => i.id));
    const merged: { item: T; leaving: boolean }[] = [];
    let j = 0;
    for (const old of shown) {
      if (ids.has(old.item.id)) {
        while (j < items.length) {
          const next = items[j++];
          merged.push({ item: next, leaving: false });
          if (next.id === old.item.id) break;
        }
      } else merged.push({ item: old.item, leaving: true });
    }
    while (j < items.length) merged.push({ item: items[j++], leaving: false });
    setShown(merged);
  }
  const hasLeaving = shown.some((s) => s.leaving);
  useEffect(() => {
    if (!hasLeaving) return;
    const t = setTimeout(() => setShown((all) => all.filter((s) => !s.leaving)), ms);
    return () => clearTimeout(t);
  }, [hasLeaving, ms]);
  return shown;
}

function WorkingLine({ label }: { label: string }) {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="p-chat-queued-rise flex items-center gap-1.5 text-[12.5px] leading-[1.3]" role="status">
      <span className="p-chat-queued-pulse size-1.5 shrink-0 rounded-full bg-ink-3" aria-hidden />
      <Shimmer>{label}</Shimmer>
      <span className="font-mono text-[11.5px] tabular-nums text-ink-3">{secs}s</span>
    </div>
  );
}

const Icon = ({ children, size = 14, sw = 2 }: { children: React.ReactNode; size?: number; sw?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);

export default function ChatQueued(_props: { variant?: string }) {
  const [state, dispatch] = useReducer(reducer, initial);
  const [draft, setDraft] = useState("");
  const [auto, setAuto] = useState(true);
  const [cycle, setCycle] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const queue = useLeaving(state.queue, 200);
  const working = state.run !== null;
  const canSend = draft.trim().length > 0;
  const liveCount = state.queue.length;

  /* the run: finishes after its scripted time, then the queue moves */
  useEffect(() => {
    const run = state.run;
    if (!run) return;
    const t = setTimeout(() => dispatch({ type: "finish", runId: run.id }), run.ms);
    return () => clearTimeout(t);
  }, [state.run]);

  /* keep the newest turn in view */
  useEffect(() => {
    const el = threadRef.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [state.thread.length, working]);

  /* the demo: type two messages while the agent works, then loop */
  useEffect(() => {
    if (!auto) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
    if (cycle > 0) at(0, () => dispatch({ type: "reset" }));
    const type = (start: number, text: string) => {
      for (let i = 1; i <= text.length; i++) at(start + i * 28, () => setDraft(text.slice(0, i)));
      const end = start + text.length * 28 + 260;
      at(end, () => {
        setDraft("");
        dispatch({ type: "send", text });
      });
    };
    type(900, DEMO_QUEUE[0]);
    type(2300, DEMO_QUEUE[1]);
    at(13500, () => setCycle((c) => c + 1));
    return () => timers.forEach(clearTimeout);
  }, [auto, cycle]);

  const takeOver = () => {
    if (!auto) return;
    setAuto(false);
    setDraft("");
  };

  const send = () => {
    if (!canSend) return;
    dispatch({ type: "send", text: draft.trim() });
    setDraft("");
  };

  const takeBack = (item: Queued) => {
    dispatch({ type: "remove", id: item.id });
    setDraft((d) => (d.trim() ? `${d.trim()} ${item.text}` : item.text));
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  return (
    <div
      onPointerDown={takeOver}
      onKeyDown={takeOver}
      className="flex h-[340px] w-full max-w-95 flex-col self-start overflow-hidden rounded-[14px] bg-surface shadow-card"
    >
      <style>{`
        @keyframes p-chat-queued-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
        @keyframes p-chat-queued-row-in { from { grid-template-rows: 0fr; opacity: 0; } to { grid-template-rows: 1fr; opacity: 1; } }
        @keyframes p-chat-queued-pulse { 0%, 100% { opacity: 0.35; transform: scale(0.8); } 50% { opacity: 1; transform: scale(1); } }
        .p-chat-queued-rise { animation: p-chat-queued-rise 300ms ${EASE} both; }
        .p-chat-queued-pulse { animation: p-chat-queued-pulse 1.2s ease-in-out infinite; }
        .p-chat-queued-row { display: grid; grid-template-rows: 1fr; transition: grid-template-rows 180ms ${EASE}, opacity 150ms ease, transform 180ms ${EASE}; animation: p-chat-queued-row-in 220ms ${EASE} both; }
        .p-chat-queued-row[data-leaving="true"] { grid-template-rows: 0fr; opacity: 0; transform: translateY(-6px); pointer-events: none; }
        .p-chat-queued-shell { display: grid; transition: grid-template-rows 220ms ${EASE}, opacity 180ms ease; }
        @media (prefers-reduced-motion: reduce) {
          @keyframes p-chat-queued-rise { from { opacity: 0; } to { opacity: 1; } }
          .p-chat-queued-pulse { animation: none; }
          .p-chat-queued-row, .p-chat-queued-shell { transition: opacity 150ms ease; animation: none; }
          .p-chat-queued-row[data-leaving="true"] { transform: none; }
        }
      `}</style>

      {/* header — matches Chat */}
      <div className="flex shrink-0 items-center justify-between border-b border-line p-1.5">
        <div className="flex items-center">
          <span className="rounded-[6px] bg-field px-2 py-[3px] text-[13px] text-ink">Flavors</span>
          <span className="px-2 py-[3px] text-[13px] text-ink opacity-50">Suppliers</span>
        </div>
        <span className="mr-1.5 flex items-center gap-1.5 text-[11.5px] text-ink-3" aria-live="polite">
          <span className={`size-1.5 rounded-full transition-colors duration-200 ${working ? "bg-green" : "bg-line-strong"}`} />
          {working ? "Working" : "Idle"}
        </span>
      </div>

      {/* conversation */}
      <div ref={threadRef} className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3 pt-2.5 pb-2" aria-live="polite">
        {state.thread.map((m) =>
          m.role === "user" ? (
            <div key={`u${m.id}`} className="p-chat-queued-rise flex justify-end pl-14">
              <div className="rounded-xl bg-field px-3 py-1.5 text-[13px] leading-[1.4] text-ink">{m.text}</div>
            </div>
          ) : m.role === "agent" ? (
            <div key={`a${m.id}`} className="p-chat-queued-rise flex w-full flex-col gap-1.5">
              <div className="flex items-center gap-1 text-[12px] leading-[1.3]">
                <span className="font-medium text-ink">{m.title}</span>
                <span className="text-ink-2">{m.sub}</span>
                <span className="text-ink">
                  for <span className="tabular-nums">{m.secs}s</span>
                </span>
              </div>
              <p className="text-[13px] leading-normal text-ink">{m.text}</p>
            </div>
          ) : (
            <div key={`s${m.id}`} className="p-chat-queued-rise flex items-center gap-1.5 text-[12px] text-ink-3">
              <Icon size={12}>
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </Icon>
              {m.title} stopped for your message
            </div>
          ),
        )}
        {state.run && <WorkingLine key={state.run.id} label={state.run.working} />}
      </div>

      {/* queue + composer */}
      <div className="mt-auto shrink-0 p-1.5 pt-0">
        <div
          className="p-chat-queued-shell"
          style={{ gridTemplateRows: liveCount > 0 ? "1fr" : "0fr", opacity: liveCount > 0 ? 1 : 0 }}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="mx-1.5 rounded-t-[10px] border border-b-0 border-line bg-inset px-1 pt-1 pb-1">
              <div className="flex h-6 items-center gap-1.5 px-1.5 text-[11.5px] font-medium text-ink-3">
                <Icon size={12}>
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </Icon>
                <span>
                  Queued · <span className="font-mono tabular-nums">{liveCount}</span>
                </span>
                <span className="ml-auto font-normal">Sends after this run</span>
              </div>
              <ul aria-label="Queued messages">
                {queue.map(({ item, leaving }) => (
                  <li key={item.id} className="p-chat-queued-row" data-leaving={leaving}>
                    <div className="min-h-0 overflow-hidden">
                      <div className="group flex h-7 items-center gap-1 rounded-[7px] pl-1.5 pr-0.5 transition-colors duration-150 hover:bg-hover">
                        <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2">{item.text}</span>
                        <button
                          type="button"
                          tabIndex={leaving ? -1 : 0}
                          onClick={() => dispatch({ type: "sendNow", id: item.id })}
                          aria-label={`Send now: ${item.text}`}
                          title="Send now"
                          className="flex h-6 shrink-0 items-center gap-1 rounded-[6px] px-1.5 text-[11.5px] font-medium text-ink-3 transition-[background-color,color,transform,translate,scale] duration-150 hover:bg-hover-2 hover:text-ink active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-accent"
                        >
                          <Icon size={12}>
                            <path d="M12 19V5M5 12l7-7 7 7" />
                          </Icon>
                          Send now
                        </button>
                        <button
                          type="button"
                          tabIndex={leaving ? -1 : 0}
                          onClick={() => takeBack(item)}
                          aria-label={`Take back: ${item.text}`}
                          title="Take back"
                          className="flex size-6 shrink-0 items-center justify-center rounded-[6px] text-ink-3 transition-[background-color,color,transform,translate,scale] duration-150 hover:bg-hover-2 hover:text-ink active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-accent"
                        >
                          <Icon size={13}>
                            <path d="M9 14 4 9l5-5" />
                            <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
                          </Icon>
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div
          role="presentation"
          onClick={() => inputRef.current?.focus()}
          className="flex cursor-text flex-col gap-2 rounded-control border border-line bg-field p-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.035)] transition-[border-color,box-shadow] duration-150 focus-within:border-line-strong"
        >
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") send();
              if (e.key === "Escape") setDraft("");
            }}
            placeholder={working ? "Queue a message for after this run" : "Ask about flavors or stock"}
            aria-label="Chat prompt"
            className="min-h-4.5 bg-transparent text-[13px] leading-[1.4] text-ink outline-none placeholder:text-ink-3"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] text-ink-3 transition-opacity duration-200" style={{ opacity: working ? 1 : 0 }}>
              Enter queues · it won&apos;t interrupt
            </span>
            <button
              type="button"
              aria-label={working ? "Queue message" : "Send"}
              disabled={!canSend}
              onClick={send}
              className="flex size-7 items-center justify-center rounded-[8px] transition-[background-color,color,transform,translate,scale] duration-200 enabled:active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              style={{
                background: canSend ? "var(--ink)" : "var(--line-strong)",
                color: canSend ? "var(--surface)" : "var(--ink-2)",
              }}
            >
              <Icon size={16} sw={2.4}>
                <path d="M12 19V5M5 12l7-7 7 7" />
              </Icon>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
