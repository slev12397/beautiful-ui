"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Shimmer } from "@/components/atoms/Shimmer";

/* ─────────────────────────────────────────────────────────
 * SIDEBAR NAV — THREADS
 * A variant of Sidebar Nav: chats sorted under the agent they
 * are with. A thin solid line hangs from the agent's mark and
 * turns into the open chat's row on a 5px curve; pointing at
 * another chat draws a dashed thread to it. One preview card
 * serves the whole list: it waits for the pointer to rest the
 * first time, then glides row to row without closing.
 *
 *     0ms   Freezer temps open under Scoop Ops (solid thread)
 *   900ms   pointer rests on Pistachio swirl → dashed thread (180ms)
 *  1400ms   preview card fades in (500ms rest, 180ms in)
 *  2300ms   opens it: solid thread glides there (250ms), dot clears
 *  3600ms   Dairy invoices: preview glides over (180ms), opens
 *  6800ms   Flavor Lab folds (220ms height), unfolds at 9000ms
 *  10.9s    Weekend restock opens · 13s back to Freezer temps
 *  14.5s    loop
 *
 * Any pointer or key hands the demo over.
 * ───────────────────────────────────────────────────────── */

const EASE = "cubic-bezier(0.23,1,0.32,1)";
const WIDTH = 264;
const ROW = 32;
const GAP = 1;
const PAD = 2;
const BEND = 5;
const PEEK_OPEN_MS = 500;
const PEEK_CLOSE_MS = 150;

type Tone = "accent" | "green" | "orange";
type ChatState = "working" | "waiting" | "unread" | undefined;

type Chat = {
  id: string;
  title: string;
  snippet: string;
  time: string;
  state?: ChatState;
  doing?: string;
};

type Agent = { id: string; name: string; initial: string; tone: Tone; chats: Chat[] };

const AGENTS: Agent[] = [
  {
    id: "ops",
    name: "Scoop Ops",
    initial: "S",
    tone: "accent",
    chats: [
      { id: "freezer", title: "Freezer temps overnight", snippet: "Freezer 2 drifted to −14°C at 3am and was back at −18°C by 5.", time: "2m", state: "working", doing: "Reading freezer logs…" },
      { id: "restock", title: "Weekend restock plan", snippet: "Pistachio runs short Sunday at Elm St. A reorder is drafted for you to approve.", time: "1h", state: "waiting" },
      { id: "harbor", title: "Harbor shop schedule", snippet: "Two shifts still open Saturday afternoon.", time: "3h" },
    ],
  },
  {
    id: "lab",
    name: "Flavor Lab",
    initial: "F",
    tone: "green",
    chats: [
      { id: "pistachio", title: "Pistachio swirl test", snippet: "Batch 3 scored 8.6 with the tasting panel. Less salt next round.", time: "20m", state: "unread" },
      { id: "fall", title: "Fall flavor shortlist", snippet: "Maple pecan and chai lead the staff vote.", time: "Yesterday" },
    ],
  },
  {
    id: "books",
    name: "Books",
    initial: "B",
    tone: "orange",
    chats: [
      { id: "invoices", title: "Dairy invoices", snippet: "Three Verde Farms invoices matched to purchase orders.", time: "5m", state: "unread" },
      { id: "payroll", title: "October payroll", snippet: "Ready for review. Totals within 2% of last month.", time: "2d" },
    ],
  },
];

const TONE: Record<Tone, string> = {
  accent: "bg-accent-tint text-accent-ink",
  green: "bg-green-tint text-green",
  orange: "bg-orange-tint text-orange",
};

const INITIAL_OPEN = "freezer";
const INITIAL_UNREAD = ["pistachio", "invoices"];

const chatById = (id: string) => {
  for (const agent of AGENTS) {
    const index = agent.chats.findIndex((c) => c.id === id);
    if (index >= 0) return { agent, chat: agent.chats[index], index };
  }
  return null;
};

/* from the thread's start to the middle of row `index` */
const reach = (index: number) => PAD + index * (ROW + GAP) + ROW / 2;

type Box = { top: number; left: number; width: number; height: number };

function Mark({ agent, size = 20 }: { agent: Agent; size?: number }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${TONE[agent.tone]}`}
      style={{ width: size, height: size, fontSize: size * 0.52 }}
    >
      {agent.initial}
    </span>
  );
}

function WorkingDots() {
  return (
    <span className="flex items-center gap-[2px] text-ink-3" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="p-sidebar-threads-dot size-[3px] rounded-full bg-current" style={{ animationDelay: `${i * 160}ms` }} />
      ))}
    </span>
  );
}

function Indicator({ state }: { state: ChatState }) {
  if (!state) return null;
  return (
    <span className="flex h-5 w-3.5 shrink-0 items-center justify-center">
      {state === "working" ? (
        <WorkingDots />
      ) : (
        <span aria-hidden className={`size-1.5 rounded-full ${state === "waiting" ? "bg-orange" : "bg-accent"}`} />
      )}
      <span className="sr-only">
        {state === "working" ? ", working" : state === "waiting" ? ", waiting for you" : ", new"}
      </span>
    </span>
  );
}

/* One thread: a 1.5px line from under the mark, bending on a 5px curve into a row. */
function Thread({ length, dashed, visible, instant }: { length: number; dashed?: boolean; visible: boolean; instant?: boolean }) {
  const ms = dashed ? 180 : 250;
  const glide = `${ms}ms ${EASE}`;
  return (
    <span
      aria-hidden
      className="p-sidebar-threads-thread pointer-events-none absolute top-0 z-20 h-0 w-3"
      style={{
        left: 16 + 10 - 0.75,
        color: "color-mix(in oklab, var(--ink-3) 70%, transparent)",
        opacity: visible ? 1 : 0,
        transition: instant ? "none" : `opacity ${visible ? 150 : 200}ms ease`,
      }}
    >
      <span
        className="absolute top-0 left-0 w-[1.5px] rounded-full"
        style={{
          height: Math.max(1.5, length - BEND + 0.75),
          background: dashed ? "repeating-linear-gradient(to bottom, currentColor 0 2px, transparent 2px 5px)" : "currentColor",
          transition: `height ${glide}`,
        }}
      />
      <svg width="12" height="8" className="absolute left-0 overflow-visible" style={{ top: length - BEND, transition: `top ${glide}` }}>
        <path
          d={`M0.75 0 A${BEND} ${BEND} 0 0 0 ${BEND + 0.75} ${BEND} H8`}
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeDasharray={dashed ? "2 3" : undefined}
          fill="none"
        />
      </svg>
    </span>
  );
}

const Chevron = ({ className = "" }: { className?: string }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
    <path d="m7 10 5 5 5-5" />
  </svg>
);

export default function SidebarThreads(_props: { variant?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(INITIAL_OPEN);
  const [unread, setUnread] = useState<string[]>(INITIAL_UNREAD);
  const [folded, setFolded] = useState<string[]>([]);
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [lastPoint, setLastPoint] = useState<Record<string, number>>({});
  const [held, setHeld] = useState<Record<string, number>>(() => {
    const found = chatById(INITIAL_OPEN);
    return found ? { [found.agent.id]: found.index } : {};
  });
  const [peek, setPeek] = useState<{ id: string; top: number } | null>(null);
  const [peekShown, setPeekShown] = useState(false);
  const peekShownRef = useRef(false);
  const openTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [auto, setAuto] = useState(true);
  const [cycle, setCycle] = useState(0);

  const setShown = (next: boolean) => {
    peekShownRef.current = next;
    setPeekShown(next);
  };

  const hidePeek = (now = false) => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    if (now) setShown(false);
    else closeTimer.current = setTimeout(() => setShown(false), PEEK_CLOSE_MS);
  };

  /* point at a row: glide the highlight, draw the dashed thread, move the preview */
  const point = (key: string, el: HTMLElement) => {
    const root = rootRef.current;
    if (!root) return;
    const r = root.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    setBox({ top: b.top - r.top, left: b.left - r.left, width: b.width, height: b.height });
    setHoverKey(key);
    const found = chatById(key);
    if (!found) return hidePeek();
    setLastPoint((all) => ({ ...all, [found.agent.id]: found.index }));
    clearTimeout(closeTimer.current);
    setPeek({ id: key, top: b.top - r.top - 6 });
    if (peekShownRef.current) return;
    clearTimeout(openTimer.current);
    openTimer.current = setTimeout(() => setShown(true), PEEK_OPEN_MS);
  };

  const leave = () => {
    setHoverKey(null);
    hidePeek();
  };

  const openChat = (id: string) => {
    const found = chatById(id);
    if (!found) return;
    setOpen(id);
    setHeld((all) => ({ ...all, [found.agent.id]: found.index }));
    setUnread((all) => all.filter((u) => u !== id));
  };

  const toggle = (agentId: string) => {
    hidePeek(true);
    setFolded((all) => (all.includes(agentId) ? all.filter((a) => a !== agentId) : [...all, agentId]));
  };

  useEffect(
    () => () => {
      clearTimeout(openTimer.current);
      clearTimeout(closeTimer.current);
    },
    [],
  );

  /* the demo: rest on a chat, open it, fold a group, loop */
  useEffect(() => {
    if (!auto) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
    const hover = (key: string) => {
      const el = rootRef.current?.querySelector<HTMLElement>(`[data-key="${key}"]`);
      if (el) point(key, el);
    };
    if (cycle > 0)
      at(0, () => {
        openChat(INITIAL_OPEN);
        setUnread(INITIAL_UNREAD);
        setFolded([]);
      });
    at(900, () => hover("pistachio"));
    at(2300, () => openChat("pistachio"));
    at(2700, leave);
    at(3600, () => hover("invoices"));
    at(4900, () => openChat("invoices"));
    at(5300, leave);
    at(6300, () => hover("agent-lab"));
    at(6800, () => toggle("lab"));
    at(7600, leave);
    at(8500, () => hover("agent-lab"));
    at(9000, () => toggle("lab"));
    at(9700, () => hover("restock"));
    at(10900, () => openChat("restock"));
    at(11300, leave);
    at(12100, () => hover("freezer"));
    at(13000, () => openChat("freezer"));
    at(13400, leave);
    at(14500, () => setCycle((c) => c + 1));
    return () => timers.forEach(clearTimeout);
    // demo timeline only restarts on hand-off or loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, cycle]);

  const takeOver = (event: { target: EventTarget | null }) => {
    if (!auto) return;
    setAuto(false);
    const onRow = event.target instanceof Element && event.target.closest("[data-row]");
    if (!onRow) leave();
  };

  const peekFound = peek ? chatById(peek.id) : null;
  const stateOf = (chat: Chat): ChatState => (chat.state === "unread" ? (unread.includes(chat.id) ? "unread" : undefined) : chat.state);

  return (
    <div
      ref={rootRef}
      onPointerMove={takeOver}
      onPointerDown={takeOver}
      onKeyDown={(event) => {
        takeOver(event);
        if (event.key === "Escape") hidePeek(true);
      }}
      className="relative w-full max-w-[480px] self-start"
    >
      <style>{`
        @keyframes p-sidebar-threads-dot { 0%, 100% { opacity: 0.3; } 50% { opacity: 1; } }
        .p-sidebar-threads-dot { animation: p-sidebar-threads-dot 1s ease-in-out infinite; }
        .p-sidebar-threads-fold { display: grid; transition: grid-template-rows 220ms ${EASE}, opacity 180ms ease; }
        @media (prefers-reduced-motion: reduce) {
          .p-sidebar-threads-fold { transition: opacity 150ms ease; }
          .p-sidebar-threads-thread * , .p-sidebar-threads-glide, .p-sidebar-threads-peek { transition-property: opacity !important; }
          .p-sidebar-threads-chevron { transition: none !important; }
        }
      `}</style>

      <nav
        aria-label="Chats by agent"
        className="relative flex flex-col py-1"
        style={{ width: WIDTH }}
        onMouseLeave={leave}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) leave();
        }}
      >
        {/* the single gliding hover */}
        <span
          aria-hidden
          className="p-sidebar-threads-glide pointer-events-none absolute rounded-[8px] bg-hover-2"
          style={{
            top: box?.top ?? 0,
            left: box?.left ?? 0,
            width: box?.width ?? 0,
            height: box?.height ?? 0,
            opacity: box && hoverKey ? 1 : 0,
            transition: `top 220ms ${EASE}, left 220ms ${EASE}, width 220ms ${EASE}, height 220ms ${EASE}, opacity 150ms ease`,
          }}
        />

        <div className="mx-2 flex h-8 items-center px-2 text-[12.5px] font-medium text-ink-3">Agents</div>

        <div className="flex flex-col gap-1">
          {AGENTS.map((agent) => {
            const isFolded = folded.includes(agent.id);
            const selected = agent.chats.findIndex((c) => c.id === open);
            const pointing = hoverKey ? agent.chats.findIndex((c) => c.id === hoverKey) : -1;
            const states = agent.chats.map(stateOf);
            const summary: ChatState = states.includes("working")
              ? "working"
              : states.includes("waiting")
                ? "waiting"
                : states.includes("unread")
                  ? "unread"
                  : undefined;
            const agentKey = `agent-${agent.id}`;
            const listId = `p-sidebar-threads-${agent.id}`;
            return (
              <div key={agent.id} className="flex flex-col">
                <button
                  type="button"
                  data-row
                  data-key={agentKey}
                  aria-expanded={!isFolded}
                  aria-controls={listId}
                  onClick={() => toggle(agent.id)}
                  onPointerEnter={(e) => point(agentKey, e.currentTarget)}
                  onFocus={(e) => point(agentKey, e.currentTarget)}
                  className="group relative z-10 mx-2 flex h-8 items-center rounded-[8px] px-2 text-left outline-none transition-transform duration-150 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Mark agent={agent} />
                  <span className="ml-1.5 min-w-0 flex-1 truncate text-[14px] font-medium text-ink-2">{agent.name}</span>
                  {isFolded && summary && (
                    <span className="absolute right-2 transition-opacity duration-150 group-hover:opacity-0 group-focus-visible:opacity-0">
                      <Indicator state={summary} />
                    </span>
                  )}
                  <span
                    className={`p-sidebar-threads-chevron ml-1 flex shrink-0 text-ink-3 transition-[opacity,transform,translate,scale] duration-200 ${
                      isFolded ? "-rotate-90 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" : "rotate-0 opacity-100"
                    }`}
                    style={{ transitionTimingFunction: EASE }}
                  >
                    <Chevron />
                  </span>
                </button>

                <div className="p-sidebar-threads-fold" style={{ gridTemplateRows: isFolded ? "0fr" : "1fr", opacity: isFolded ? 0 : 1 }}>
                  <div className="min-h-0 overflow-hidden">
                    <ul id={listId} className="relative flex flex-col gap-px" style={{ paddingTop: PAD }} inert={isFolded}>
                      <Thread length={reach(selected >= 0 ? selected : held[agent.id] ?? 0)} visible={selected >= 0} />
                      <Thread
                        dashed
                        length={reach(pointing >= 0 ? pointing : lastPoint[agent.id] ?? 0)}
                        visible={pointing >= 0 && pointing !== selected}
                        instant={pointing >= 0 && pointing === selected}
                      />
                      {agent.chats.map((chat) => {
                        const active = chat.id === open;
                        const state = stateOf(chat);
                        return (
                          <li key={chat.id} className="relative">
                            <button
                              type="button"
                              data-row
                              data-key={chat.id}
                              aria-current={active ? "page" : undefined}
                              aria-describedby={peekShown && peek?.id === chat.id ? "p-sidebar-threads-peek" : undefined}
                              onClick={() => openChat(chat.id)}
                              onPointerEnter={(e) => point(chat.id, e.currentTarget)}
                              onFocus={(e) => point(chat.id, e.currentTarget)}
                              className={`relative z-10 mr-2 flex h-8 w-[calc(100%-44px)] items-center gap-1.5 rounded-[8px] px-1.5 text-left outline-none transition-[background-color,transform,translate,scale] duration-150 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-accent ${
                                active && !hoverKey ? "bg-hover-2" : ""
                              }`}
                              style={{ marginLeft: 36 }}
                            >
                              <span className={`min-w-0 flex-1 truncate text-[14px] font-medium ${active || hoverKey === chat.id ? "text-ink" : "text-ink-2"}`}>
                                {chat.title}
                              </span>
                              <Indicator state={state} />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </nav>

      {/* one preview for the whole list: waits once, then glides row to row */}
      {peek && peekFound && (
        <div
          id="p-sidebar-threads-peek"
          role="tooltip"
          onPointerEnter={() => clearTimeout(closeTimer.current)}
          onPointerLeave={() => hidePeek()}
          className="p-sidebar-threads-peek absolute z-30 flex w-[200px] flex-col gap-1.5 rounded-card bg-surface p-3 shadow-overlay"
          style={{
            left: WIDTH + 8,
            top: peek.top,
            opacity: peekShown ? 1 : 0,
            transform: peekShown ? "scale(1)" : "scale(0.96)",
            transformOrigin: "left top",
            pointerEvents: peekShown ? "auto" : "none",
            transition: peekShown
              ? `top 180ms ${EASE}, opacity 180ms ease, transform 180ms ${EASE}`
              : `opacity 120ms ease, transform 120ms ease`,
          }}
        >
          <PeekBody agent={peekFound.agent} chat={peekFound.chat} state={stateOf(peekFound.chat)} />
        </div>
      )}
    </div>
  );
}

function PeekBody({ agent, chat, state }: { agent: Agent; chat: Chat; state: ChatState }) {
  let status: ReactNode = null;
  if (state === "working")
    status = (
      <span className="flex items-center gap-1.5 text-[12px]">
        <WorkingDots />
        <Shimmer>{chat.doing ?? "Working…"}</Shimmer>
      </span>
    );
  else if (state === "waiting")
    status = (
      <span className="flex items-center gap-1.5 text-[12px] font-medium text-orange">
        <span className="size-1.5 rounded-full bg-orange" />
        Waiting for you
      </span>
    );
  else if (state === "unread")
    status = (
      <span className="flex items-center gap-1.5 text-[12px] text-ink-2">
        <span className="size-1.5 rounded-full bg-accent" />
        New since you looked
      </span>
    );
  return (
    <>
      <span className="flex items-center gap-1.5 text-[11.5px] text-ink-3">
        <Mark agent={agent} size={14} />
        <span className="min-w-0 flex-1 truncate">{agent.name}</span>
        <span className="font-mono tabular-nums">{chat.time}</span>
      </span>
      <span className="text-[13px] leading-[1.35] font-medium text-ink">{chat.title}</span>
      <span className="line-clamp-2 text-[12.5px] leading-[1.4] text-ink-2">{chat.snippet}</span>
      {status && <span className="mt-0.5 border-t border-line pt-2">{status}</span>}
    </>
  );
}
