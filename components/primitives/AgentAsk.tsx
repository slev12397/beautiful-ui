"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/atoms/Button";
import { Shimmer } from "@/components/atoms/Shimmer";
import { ToolLogo } from "@/components/atoms/ToolLogo";

/* ─────────────────────────────────────────────────────────
 * AGENT ASK
 * The agent asks for the one thing that would let it do more,
 * outside a conversation. One card: what it would let the agent
 * do, the evidence that made it ask, and the action, which names
 * what gets connected. A small well on the right shows that
 * evidence. The asks still waiting peek out behind as a stack:
 * point at the card's top edge and they fan up at a slight angle,
 * and pressing one flips it to the front.
 *
 * It only moves as a reply:
 *    Not now   card drops down and out             120ms
 *              next comes forward from the stack   280ms
 *    Point     the cards behind rise and tilt          220ms
 *    Flip      the picked card lifts clear             140ms
 *              then drops in front as the old front
 *              tucks in behind                         240ms
 *    Connect   buttons give way to a shimmer line   → working
 *              then a green "connected" result      ~1.5s later
 *              then the next comes forward          ~1.2s later
 *    Fold      the card shrinks into a pill         180ms
 *    Open      the pill grows back into the card    280ms
 *              (one surface, measured size; focus → primary)
 *
 * Demo loop: fan → flip → flip back → fold → open → connect
 * Figma → not now → not now
 * → caught up → restart. Any pointer or key hands it over.
 * ───────────────────────────────────────────────────────── */

const EASE = "cubic-bezier(0.23,1,0.32,1)";
const EXIT_MS = 120;
const OPEN_MS = 280;
const FOLD_MS = 180;
const WORK_MS = 1500;
const RESULT_MS = 1200;
const LIFT_MS = 140;
const DROP_MS = 240;

/* where a waiting card sits behind the front one, by depth */
const slot = (depth: number, fanned: boolean) =>
  fanned
    ? `translateY(${depth === 0 ? -32 : -60}px) rotate(${depth === 0 ? -2.2 : 2.4}deg) scale(${depth === 0 ? 0.97 : 0.93})`
    : `translateY(${-(depth + 1) * 7}px) rotate(0deg) scale(${1 - (depth + 1) * 0.045}, 1)`;
const lifted = (depth: number) => `translateY(-84px) rotate(${depth === 0 ? -3.5 : 3.5}deg) scale(0.98)`;

/* The stack answers to its top edge only, not the card's body: the fan
 * opens above this line, and a little slack keeps it from flickering. */
const FAN_OPEN = 12; // px below the front card's top: its padding, no text
const FAN_CLOSE = 24;

type Ask = {
  id: string;
  tool: string;
  mark: (size: number) => React.ReactNode;
  title: string;
  reason: string;
  action: string;
  doing: string;
  done: string;
  evidence: {
    channel: string;
    when: string;
    rows: string[];
    chip: string;
  };
};

function Tile({ children, size = 24 }: { children: React.ReactNode; size?: number }) {
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-chip bg-surface shadow-hairline"
      style={{ width: size, height: size }}
    >
      {children}
    </span>
  );
}

const ASKS: Ask[] = [
  {
    id: "figma",
    tool: "Figma",
    mark: (s) => <ToolLogo tool="figma" size={s} />,
    title: "Let Scoop Ops read your Figma files",
    reason: "Your team pasted 38 Figma links in #design this month. Scoop Ops can't open any of them yet.",
    action: "Connect Figma",
    doing: "Connecting Figma…",
    done: "Figma connected",
    evidence: {
      channel: "design",
      when: "this month",
      rows: ["figma.com/design/pistachio-tub", "figma.com/design/summer-menu"],
      chip: "38 links, 6 files",
    },
  },
  {
    id: "stripe",
    tool: "Stripe",
    mark: (s) => <ToolLogo tool="stripe" size={s} />,
    title: "Let Scoop Ops check shop payouts",
    reason: "Three scoop shops asked about late payouts in #ops this week. Scoop Ops can't see Stripe yet.",
    action: "Connect Stripe",
    doing: "Connecting Stripe…",
    done: "Stripe connected",
    evidence: {
      channel: "ops",
      when: "this week",
      rows: ["Mission St: payout still pending?", "Harbor: missing Friday payout"],
      chip: "3 questions",
    },
  },
  {
    id: "linear",
    tool: "Linear",
    mark: (s) => <ToolLogo tool="linear" size={s} />,
    title: "Let Scoop Ops file freezer repairs",
    reason: "Freezer 4 at the Mission St shop was reported warm twice in #shops. Scoop Ops could open the ticket.",
    action: "Connect Linear",
    doing: "Connecting Linear…",
    done: "Linear connected",
    evidence: {
      channel: "shops",
      when: "today",
      rows: ["Freezer 4 reading −4°F again", "Pistachio tubs going soft"],
      chip: "2 reports",
    },
  },
];

const ALL = ASKS.map((_, i) => i);

type Phase = "idle" | "leaving" | "busy" | "done";
type Face = "pill" | "card";

function Ico({ d, size = 14, sw = 2 }: { d: React.ReactNode; size?: number; sw?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {d}
    </svg>
  );
}

/* ── the evidence: a bit of the channel running off the card's edge ── */
function Evidence({ ask, arrived }: { ask: Ask; arrived: boolean }) {
  const e = ask.evidence;
  return (
    <div
      aria-hidden
      className="relative w-[176px] shrink-0 overflow-hidden bg-[color-mix(in_oklab,var(--ink)_4%,var(--surface))] @max-[400px]:hidden"
    >
      {/* no right edge: it carries on past the card */}
      <div className="absolute top-3.5 -right-3 left-3.5 rounded-chip bg-surface py-2 pl-2.5 shadow-btn">
        <div className="flex items-center gap-1 text-[11.5px] leading-4">
          <span className="font-medium text-ink-3">#</span>
          <span className="font-medium text-ink">{e.channel}</span>
          <span className="text-ink-3">· {e.when}</span>
        </div>
        <div className="mt-1 flex flex-col gap-0.5">
          {e.rows.map((row) => (
            <div key={row} className="flex items-center gap-1.5 text-[11.5px] leading-4 whitespace-nowrap">
              <span className="flex shrink-0">{ask.mark(11)}</span>
              <span className={ask.id === "figma" ? "text-accent" : "text-ink-2"}>{row}</span>
            </div>
          ))}
        </div>
      </div>
      <span
        className="p-agent-ask-chip absolute bottom-3 left-3.5 inline-flex items-center gap-1.5 text-[11.5px] leading-4 font-medium text-ink"
        style={{ animationName: arrived ? undefined : "none" }}
      >
        <span className="flex">{ask.mark(13)}</span>
        <span className="tabular-nums">{e.chip}</span>
      </span>
    </div>
  );
}

export default function AgentAsk(_props: { variant?: string }) {
  const [queue, setQueue] = useState<number[]>(ALL);
  const [phase, setPhase] = useState<Phase>("idle");
  const [folded, setFolded] = useState(false);
  const [outgoing, setOutgoing] = useState<Face | null>(null);
  const [arrived, setArrived] = useState(false);
  const [auto, setAuto] = useState(true);
  /* said yes and it's in: the result stays while the card leaves */
  const [resolved, setResolved] = useState(false);
  const [fanned, setFanned] = useState(false);

  const queueRef = useRef(queue);
  const backs = useRef(new Map<string, HTMLElement>());
  /* a flip in progress: who was lifted, from where, and who it replaces */
  const flipping = useRef<{ depth: number; was: string; focus: boolean } | null>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const pillRef = useRef<HTMLButtonElement>(null);
  const fromSize = useRef<{ w: number; h: number } | null>(null);
  const focusAfter = useRef<"primary" | "pill" | null>(null);
  const phaseRef = useRef<Phase>("idle");
  const foldedRef = useRef(false);
  const actionTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const scriptTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    phaseRef.current = phase;
    foldedRef.current = folded;
    queueRef.current = queue;
  }, [phase, folded, queue]);

  const later = (fn: () => void, ms: number) => {
    actionTimers.current.push(setTimeout(fn, ms));
  };

  const current = queue.length ? ASKS[queue[0]] : null;
  const waiting = queue.slice(1).map((i) => ASKS[i]);

  /* ── actions (shared by the demo and the user) ── */

  const advance = useCallback(() => {
    setPhase("leaving");
    phaseRef.current = "leaving";
    later(() => {
      setQueue((q) => q.slice(1));
      setResolved(false);
      setArrived(true);
      setPhase("idle");
      phaseRef.current = "idle";
    }, EXIT_MS);
  }, []);

  const dismiss = useCallback(() => {
    if (phaseRef.current !== "idle") return;
    advance();
  }, [advance]);

  const connect = useCallback(() => {
    if (phaseRef.current !== "idle") return;
    setPhase("busy");
    phaseRef.current = "busy";
    later(() => {
      setPhase("done");
      setResolved(true);
      phaseRef.current = "done";
      later(advance, RESULT_MS);
    }, WORK_MS);
  }, [advance]);

  /* Bring a waiting card forward: it lifts clear of the stack, then the two
   * trade places. Only the pair moves; the third card stays put. */
  const flip = useCallback((depth: number, focus: boolean) => {
    const q = queueRef.current;
    const picked = q[depth + 1];
    if (picked === undefined || phaseRef.current !== "idle" || foldedRef.current || flipping.current) return;
    const swap = () => {
      setArrived(false);
      setQueue((now) => {
        const next = [...now];
        [next[0], next[depth + 1]] = [next[depth + 1], next[0]];
        return next;
      });
    };
    flipping.current = { depth, was: ASKS[q[0]].id, focus };
    const el = backs.current.get(ASKS[picked].id);
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return swap();
    el.animate([{ transform: getComputedStyle(el).transform }, { transform: lifted(depth) }], {
      duration: LIFT_MS,
      easing: "ease-out",
      fill: "forwards",
    }).onfinish = swap;
  }, []);

  useLayoutEffect(() => {
    const f = flipping.current;
    if (!f) return;
    flipping.current = null;
    if (f.focus) primaryRef.current?.focus({ preventScroll: true });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timing = { duration: DROP_MS, easing: EASE };
    surfaceRef.current?.animate([{ transform: lifted(f.depth) }, { transform: "none" }], timing);
    const back = backs.current.get(f.was);
    back?.animate([{ transform: "none" }, { transform: getComputedStyle(back).transform }], timing);
  }, [queue]);

  const fold = useCallback((next: boolean, focus: boolean) => {
    if (foldedRef.current === next) return;
    const el = surfaceRef.current;
    fromSize.current = el ? { w: el.offsetWidth, h: el.offsetHeight } : null;
    focusAfter.current = focus ? (next ? "pill" : "primary") : null;
    foldedRef.current = next;
    setFanned(false);
    setOutgoing(next ? "card" : "pill");
    setFolded(next);
  }, []);

  const restart = useCallback(() => {
    setQueue(ALL);
    setArrived(true);
    setPhase("idle");
    phaseRef.current = "idle";
  }, []);

  /* ── the morph: one surface easing from its old size to its new ── */
  useLayoutEffect(() => {
    const el = surfaceRef.current;
    if (!el || outgoing === null) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const opening = !folded;
    const ms = opening ? OPEN_MS : FOLD_MS;
    el.style.transition = "none";
    el.style.width = "";
    el.style.height = "";
    const to = { w: el.offsetWidth, h: el.offsetHeight };
    const from = fromSize.current;
    if (from && !reduce) {
      el.style.width = `${from.w}px`;
      el.style.height = `${from.h}px`;
      void el.offsetWidth;
      el.style.transition = `width ${ms}ms ${EASE}, height ${ms}ms ${EASE}, border-radius ${ms}ms ${EASE}`;
      el.style.width = `${to.w}px`;
      el.style.height = `${to.h}px`;
    }
    if (focusAfter.current === "primary") primaryRef.current?.focus({ preventScroll: true });
    if (focusAfter.current === "pill") pillRef.current?.focus({ preventScroll: true });
    focusAfter.current = null;
    const t = setTimeout(() => {
      el.style.transition = "";
      el.style.width = "";
      el.style.height = "";
      setOutgoing(null);
    }, reduce ? 160 : ms);
    return () => clearTimeout(t);
  }, [outgoing, folded]);

  /* ── demo script ── */
  useEffect(() => {
    if (!auto) return;
    const steps: [number, () => void][] = [
      [1800, () => setFanned(true)],
      [1300, () => flip(0, false)],
      [1500, () => flip(0, false)],
      [1300, () => setFanned(false)],
      [1600, () => fold(true, false)],
      [1900, () => fold(false, false)],
      [2000, () => connect()],
      [WORK_MS + RESULT_MS + EXIT_MS + 2400, () => dismiss()],
      [2600, () => dismiss()],
      [2200, () => restart()],
    ];
    let elapsed = 0;
    const run = () => {
      elapsed = 0;
      steps.forEach(([delay, fn], i) => {
        elapsed += delay;
        scriptTimers.current.push(
          setTimeout(() => {
            fn();
            if (i === steps.length - 1) run();
          }, elapsed),
        );
      });
    };
    run();
    const timers = scriptTimers;
    return () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, [auto, flip, fold, connect, dismiss, restart]);

  useEffect(() => {
    const timers = actionTimers;
    return () => timers.current.forEach(clearTimeout);
  }, []);

  const takeOver = () => {
    if (auto) setAuto(false);
  };

  const fanFromTop = (e: React.PointerEvent) => {
    takeOver(); // the demo mustn't fan the stack under a resting pointer
    const top = surfaceRef.current?.getBoundingClientRect().top;
    if (top === undefined) return;
    const y = e.clientY - top;
    if (y < FAN_OPEN) setFanned(true);
    else if (y > FAN_CLOSE) setFanned(false);
  };

  const face: Face = folded ? "pill" : "card";
  const count = queue.length;
  const stacked = face === "card" && outgoing === null && phase !== "leaving";
  const open = fanned && stacked && phase === "idle";

  /* ── faces ── */

  const faceIn = outgoing ? "p-agent-ask-face-in" : "";
  const faceOut = "p-agent-ask-face-out pointer-events-none absolute bottom-0 left-1/2";

  const pill = (gone = false) => (
    <button
      key={gone ? "pill-out" : "pill"}
      ref={gone ? undefined : pillRef}
      type="button"
      tabIndex={gone ? -1 : undefined}
      aria-hidden={gone || undefined}
      aria-expanded={false}
      aria-label={`Show ${count} ${count === 1 ? "suggestion" : "suggestions"}`}
      onClick={() => fold(false, true)}
      className={`inline-flex h-9 w-max shrink-0 items-center gap-2 rounded-full p-1.5 pr-3.5 outline-none
        transition-colors duration-150 hover:bg-hover ${gone ? faceOut : faceIn}`}
    >
      <span className="flex -space-x-1.5">
        {queue.slice(0, 3).map((i) => (
          <span key={ASKS[i].id} className="flex rounded-chip ring-2 ring-surface">
            <Tile>{ASKS[i].mark(14)}</Tile>
          </span>
        ))}
      </span>
      <span className="text-[12.5px] font-medium whitespace-nowrap text-ink">
        <span className="font-mono tabular-nums">{count}</span> {count === 1 ? "suggestion" : "suggestions"}
      </span>
    </button>
  );

  const card = (ask: Ask, gone = false, behind = false) => (
    <section
      key={gone ? `${ask.id}-out` : ask.id}
      aria-label={ask.title}
      aria-hidden={gone || undefined}
      inert={gone || undefined}
      className={`flex min-h-[132px] w-[100cqw] shrink-0 gap-3 ${
        behind ? "" : gone ? faceOut : outgoing ? faceIn : arrived ? "p-agent-ask-forward" : ""
      }`}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-3 py-3 pl-3.5">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-[14px] leading-snug font-medium text-ink">{ask.title}</h3>
          <p className="line-clamp-3 text-[12.5px] leading-relaxed text-ink-2">{ask.reason}</p>
        </div>
        <div className="mt-auto flex h-[27px] items-center" aria-live="polite">
          {!behind && phase === "busy" ? (
            <span className="p-agent-ask-fade flex items-center gap-2 text-[12.5px] font-medium">
              <span className="p-agent-ask-pulse size-1.5 rounded-full bg-accent" aria-hidden />
              <Shimmer>{ask.doing}</Shimmer>
            </span>
          ) : !behind && resolved ? (
            <span className="p-agent-ask-pop inline-flex items-center gap-1.5 rounded-full bg-green-tint py-1 pr-2.5 pl-1 text-[12.5px] font-medium text-green">
              <span className="flex size-4.5 items-center justify-center rounded-full bg-green text-white">
                <Ico size={11} sw={3} d={<path d="M20 6L9 17l-5-5" />} />
              </span>
              {ask.done}
            </span>
          ) : (
            <div className="-ml-0.5 flex items-center gap-1">
              <button
                ref={gone ? undefined : primaryRef}
                type="button"
                disabled={!behind && phase !== "idle"}
                onClick={connect}
                className={`${buttonVariants({ variant: "accent", size: "sm" })} text-[12.5px] outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface`}
              >
                {ask.action}
              </button>
              <Button
                variant="quiet"
                size="sm"
                disabled={phase !== "idle"}
                onClick={dismiss}
                className="px-2.5 text-[12.5px] text-ink-2 outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Not now
              </Button>
              <button
                type="button"
                aria-label="Fold suggestions"
                aria-expanded
                disabled={phase !== "idle"}
                onClick={() => fold(true, true)}
                className="flex size-[27px] items-center justify-center rounded-full text-ink-3 outline-none transition-colors
                  duration-150 hover:bg-hover hover:text-ink focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
              >
                <Ico size={14} d={<path d="M6 9l6 6 6-6" />} />
              </button>
            </div>
          )}
        </div>
      </div>
      <Evidence ask={ask} arrived={arrived} />
    </section>
  );

  const empty = (
    <div key="empty" className="p-agent-ask-fade flex h-11 w-[100cqw] items-center justify-between gap-3 pr-1.5 pl-3.5">
      <span className="text-[12.5px] text-ink-3">No more suggestions for now</span>
      <Button variant="quiet" size="sm" onClick={restart} className="text-[12.5px] outline-none focus-visible:ring-2 focus-visible:ring-accent">
        Show them again
      </Button>
    </div>
  );

  return (
    <div
      className="@container relative isolate flex w-full max-w-120 items-end justify-center pt-8"
      onPointerDownCapture={takeOver}
      onKeyDownCapture={(e) => {
        takeOver();
        if (e.key === "Escape" && !folded && current) {
          e.preventDefault();
          fold(true, true);
        }
      }}
    >
      <style>{STYLES}</style>

      <div
        className="relative max-w-full"
        onPointerEnter={fanFromTop}
        onPointerMove={fanFromTop}
        onPointerLeave={(e) => {
          if (e.pointerType !== "touch") setFanned(false);
        }}
        onFocusCapture={(e) => {
          if ((e.target as HTMLElement).matches("[data-behind]:focus-visible")) setFanned(true);
        }}
        onBlurCapture={(e) => {
          if ((e.target as HTMLElement).matches("[data-behind]") && !e.currentTarget.matches(":hover")) setFanned(false);
        }}
      >
      {/* the asks still waiting: whole cards, so there is something to fan */}
      {current &&
        waiting.slice(0, 2).map((ask, depth) => (
          <div
            key={ask.id}
            ref={(el) => {
              if (el) backs.current.set(ask.id, el);
              else backs.current.delete(ask.id);
            }}
            className="absolute inset-0 overflow-hidden rounded-card bg-surface shadow-card"
            style={{
              zIndex: -1 - depth,
              opacity: stacked ? 1 : 0,
              transform: stacked ? slot(depth, open) : "translateY(0) scale(0.96, 1)",
              transformOrigin: "50% 100%",
              transition: stacked
                ? `transform ${open ? 220 : 180}ms ${EASE}, opacity 180ms ease-out`
                : `transform ${EXIT_MS}ms ease-out, opacity ${EXIT_MS}ms ease-out`,
            }}
          >
            {card(ask, true, true)}
            <button
              type="button"
              data-behind
              aria-label={`Bring forward: ${ask.title}`}
              disabled={!stacked || phase !== "idle"}
              onClick={(e) => flip(depth, e.detail === 0)}
              className="absolute inset-0 rounded-card outline-none transition-colors duration-150 hover:bg-[color-mix(in_oklab,var(--ink)_3%,transparent)]
                focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
            />
          </div>
        ))}

      <div
        className={`relative max-w-full ${phase === "leaving" ? "p-agent-ask-leaving" : ""}`}
        style={{
          transition: phase === "leaving" ? `transform ${EXIT_MS}ms ease-in, opacity ${EXIT_MS}ms ease-in` : undefined,
        }}
      >
        <div
          ref={surfaceRef}
          className={`relative flex max-w-full items-end justify-center overflow-hidden bg-surface ${
            face === "pill" ? "rounded-[18px] shadow-raised has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent" : "rounded-card shadow-card"
          }`}
        >
          {!current ? (
            empty
          ) : face === "card" ? (
            card(current)
          ) : (
            pill()
          )}
          {current && outgoing === "card" && card(current, true)}
          {current && outgoing === "pill" && pill(true)}
        </div>
      </div>
      </div>
    </div>
  );
}

const STYLES = `
.p-agent-ask-forward { animation: p-agent-ask-forward 280ms ${EASE} both; }
.p-agent-ask-face-in { animation: p-agent-ask-face-in 240ms ${EASE} 60ms backwards; }
.p-agent-ask-face-out { animation: p-agent-ask-face-out ${EXIT_MS}ms ease-out forwards; translate: -50% 0; }
.p-agent-ask-fade { animation: p-agent-ask-fade 180ms ease-out both; }
.p-agent-ask-pop { animation: p-agent-ask-pop 260ms ${EASE} both; }
.p-agent-ask-chip { animation: p-agent-ask-chip 300ms ${EASE} 160ms backwards; }
.p-agent-ask-pulse { animation: p-agent-ask-pulse 1.2s ease-in-out infinite; }
.p-agent-ask-leaving { transform: translateY(8px) scale(0.98); opacity: 0; }

@keyframes p-agent-ask-forward { from { opacity: 0; transform: translateY(-8px) scale(0.96); } to { opacity: 1; transform: none; } }
@keyframes p-agent-ask-face-in { from { opacity: 0; transform: translateY(6px) scale(0.98); } to { opacity: 1; transform: none; } }
@keyframes p-agent-ask-face-out { to { opacity: 0; transform: scale(0.98); } }
@keyframes p-agent-ask-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes p-agent-ask-pop { from { opacity: 0; transform: scale(0.94); } to { opacity: 1; transform: none; } }
@keyframes p-agent-ask-chip { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes p-agent-ask-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }

@media (prefers-reduced-motion: reduce) {
  .p-agent-ask-leaving { transform: none; }
  @keyframes p-agent-ask-forward { from { opacity: 0; } to { opacity: 1; } }
  @keyframes p-agent-ask-face-in { from { opacity: 0; } to { opacity: 1; } }
  @keyframes p-agent-ask-face-out { to { opacity: 0; } }
  @keyframes p-agent-ask-pop { from { opacity: 0; } to { opacity: 1; } }
  @keyframes p-agent-ask-chip { from { opacity: 0; } to { opacity: 1; } }
}
`;
