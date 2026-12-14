"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Shimmer } from "@/components/atoms/Shimmer";

/* ─────────────────────────────────────────────────────────
 * APPROVAL CARD · LAPSED
 * An approval that wasn't answered (or didn't work) never ends as
 * a dead button. The card stays as it was; the strip tucked behind
 * its top edge — normally the agent's "why" — takes the status's
 * tint and says what became of it, and the footer offers exactly
 * one way on: Ask again, Resume or Retry. Approved, the card folds
 * to one muted line with a gray check disc.
 *
 * Storyboard (self-running; any pointer or key hands over control)
 *     0ms   waiting — "Expires in 0:12" ticks down (mono, tabular)
 *  3200ms   lapses → strip tint crossfades (200ms), its text and
 *           the footer swap in (220ms), card height eases (260ms)
 *  6000ms   the one action is pressed → waiting again
 *           order: expired → timed out → failed (via Approve →
 *           Sending…) → approved (card folds to a line, 260ms)
 * ───────────────────────────────────────────────────────── */

type Status = "waiting" | "sending" | "expired" | "timedout" | "failed" | "approved" | "declined";
type Tab = "waiting" | "expired" | "timedout" | "failed" | "approved";

const EASE = "cubic-bezier(0.23,1,0.32,1)";
const COUNTDOWN = 12;

const TABS: { id: Tab; label: string }[] = [
  { id: "waiting", label: "Waiting" },
  { id: "expired", label: "Expired" },
  { id: "timedout", label: "Timed out" },
  { id: "failed", label: "Failed" },
  { id: "approved", label: "Approved" },
];

const STRIP: Record<"why" | "expired" | "timedout" | "failed", { tone: string; label: string; text: string }> = {
  why: { tone: "bg-inset text-ink-2", label: "Why", text: "Pistachio is down to 2 tubs at Mission St." },
  expired: { tone: "bg-orange-tint text-orange", label: "Expired", text: "Nobody answered in time" },
  timedout: { tone: "bg-hover-2 text-ink-2", label: "Timed out", text: "Scoop moved on and held the order" },
  failed: { tone: "bg-red-tint text-red", label: "Failed", text: "Supplier didn't respond" },
};

const LAPSED_ACTION: Record<"expired" | "timedout" | "failed", string> = {
  expired: "Ask again",
  timedout: "Resume",
  failed: "Retry",
};

/* demo script: each step = [status to show, ms to hold it] */
const SCRIPT: { status: Status; hold: number; press?: "approve" | "action" }[] = [
  { status: "waiting", hold: 3200 },
  { status: "expired", hold: 2800, press: "action" },
  { status: "waiting", hold: 2600 },
  { status: "timedout", hold: 2800, press: "action" },
  { status: "waiting", hold: 2400, press: "approve" },
  { status: "sending", hold: 1100 },
  { status: "failed", hold: 2800, press: "action" },
  { status: "sending", hold: 1100 },
  { status: "approved", hold: 3000 },
];

function useMeasuredHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [height, setHeight] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setHeight(el.offsetHeight);
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, height] as const;
}

function FreezerTile() {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-inset text-ink-2 shadow-hairline" aria-hidden>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.5 7h11v9h-11zM14.5 10h3.5l2.5 3v3h-6" />
        <circle cx="7.5" cy="17.5" r="1.6" />
        <circle cx="17" cy="17.5" r="1.6" />
        <path d="M9 9.5v4M7.3 10.5l3.4 2M10.7 10.5l-3.4 2" />
      </svg>
    </span>
  );
}

function Check({ size = 10 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export default function ApprovalExpired(_props: { variant?: string }) {
  const [status, setStatus] = useState<Status>("waiting");
  const [left, setLeft] = useState(COUNTDOWN);
  const [auto, setAuto] = useState(true);
  const [pressed, setPressed] = useState<"approve" | "action" | null>(null);
  const step = useRef(0);
  const [bodyRef, bodyH] = useMeasuredHeight<HTMLDivElement>();
  const sendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const takeOver = useCallback(() => {
    setAuto(false);
    setPressed(null);
  }, []);

  const go = useCallback((next: Status) => {
    if (sendTimer.current) clearTimeout(sendTimer.current);
    if (next === "waiting") setLeft(COUNTDOWN);
    setStatus(next);
  }, []);

  /* countdown — when it reaches 0:00 the ask expires on its own */
  useEffect(() => {
    if (status !== "waiting") return;
    const id = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [status]);
  useEffect(() => {
    if (status === "waiting" && left === 0) go("expired");
  }, [left, status, go]);

  /* self-running script */
  useEffect(() => {
    if (!auto) return;
    const cur = SCRIPT[step.current % SCRIPT.length];
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (cur.press) timers.push(setTimeout(() => setPressed(cur.press!), cur.hold - 160));
    timers.push(
      setTimeout(() => {
        setPressed(null);
        step.current = (step.current + 1) % SCRIPT.length;
        go(SCRIPT[step.current].status);
      }, cur.hold),
    );
    return () => timers.forEach(clearTimeout);
  }, [auto, status, go]);

  useEffect(() => () => { if (sendTimer.current) clearTimeout(sendTimer.current); }, []);

  const approve = () => {
    takeOver();
    go("sending");
    sendTimer.current = setTimeout(() => setStatus("approved"), 900);
  };
  const decline = () => {
    takeOver();
    go("declined");
  };
  const lapsedAction = () => {
    takeOver();
    if (status === "failed") approve();
    else go("waiting");
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    takeOver();
    if (status !== "waiting") return;
    const target = e.target as HTMLElement;
    if (e.key === "Enter" && (target.tagName !== "BUTTON" || target.dataset.primary)) {
      e.preventDefault();
      approve();
    } else if (e.key === "Escape") {
      e.preventDefault();
      decline();
    }
  };

  const folded = status === "approved" || status === "declined";
  const lapsed = status === "expired" || status === "timedout" || status === "failed";
  const strip = STRIP[lapsed ? status : "why"];
  const tab: Tab | null = status === "sending" ? "waiting" : status === "declined" ? null : status;
  const tabIndex = tab ? TABS.findIndex((t) => t.id === tab) : -1;
  const urgent = status === "waiting" && left <= 5;
  const press = (k: "approve" | "action") => (pressed === k ? { transform: "scale(0.96)" } : undefined);

  return (
    <div className="flex w-full max-w-[380px] flex-col items-center gap-4" onPointerDown={takeOver}>
      <style>{`
        @keyframes p-approval-expired-in {
          from { opacity: 0; transform: translateY(3px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes p-approval-expired-land {
          from { opacity: 0; transform: scale(0.5); }
          to { opacity: 1; transform: scale(1); }
        }
        .p-approval-expired-in { animation: p-approval-expired-in 220ms ${EASE} both; }
        .p-approval-expired-land { animation: p-approval-expired-land 280ms ${EASE} 60ms both; }
        .p-approval-expired-height { transition: height 260ms ${EASE}; }
        .p-approval-expired-thumb { transition: transform 240ms ${EASE}, opacity 150ms ease-out; }
        @media (prefers-reduced-motion: reduce) {
          @keyframes p-approval-expired-fade { from { opacity: 0; } to { opacity: 1; } }
          .p-approval-expired-in,
          .p-approval-expired-land { animation-name: p-approval-expired-fade; }
          .p-approval-expired-height { transition: none; }
          .p-approval-expired-thumb { transition: opacity 150ms ease-out; }
        }
      `}</style>

      {/* state switcher — a small segmented control, one gliding thumb */}
      <div
        role="tablist"
        aria-label="Approval state"
        className="relative grid h-7 w-full select-none rounded-full bg-hover-2 p-0.5"
        style={{ gridTemplateColumns: `repeat(${TABS.length}, 1fr)` }}
      >
        <span
          aria-hidden
          className="p-approval-expired-thumb absolute inset-y-0.5 left-0.5 rounded-full bg-surface shadow-hairline"
          style={{
            width: `calc((100% - 4px) / ${TABS.length})`,
            transform: `translateX(${Math.max(tabIndex, 0) * 100}%)`,
            opacity: tabIndex < 0 ? 0 : 1,
          }}
        />
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={t.id === tab}
            onClick={() => {
              takeOver();
              go(t.id);
            }}
            className={`relative z-10 rounded-full px-1 text-[11.5px] font-medium whitespace-nowrap transition-colors duration-150 ${ring} ${
              t.id === tab ? "text-ink" : "text-ink-3 hover:text-ink-2"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* the card — height eases between card and folded line; padding keeps the shadow unclipped */}
      <div
        className="p-approval-expired-height -mx-2 -my-2 w-[calc(100%+16px)] overflow-hidden"
        style={{ height: bodyH }}
      >
        <div ref={bodyRef} className="p-2" aria-live="polite" onKeyDown={onKeyDown}>
          {folded ? (
            <div key="folded" className="p-approval-expired-in flex h-8 items-center gap-2 px-1 text-[12.5px] text-ink-3">
              <span className="p-approval-expired-land flex size-4 shrink-0 items-center justify-center rounded-full bg-hover-2 text-ink-2">
                {status === "approved" ? (
                  <Check size={9} />
                ) : (
                  <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.4} strokeLinecap="round" aria-hidden><path d="M17 7L7 17M7 7l10 10" /></svg>
                )}
              </span>
              <span className="min-w-0 truncate">
                {status === "approved" ? "Approved restock order to Polar Freezer Co." : "Declined restock order to Polar Freezer Co."}
              </span>
              <button
                type="button"
                onClick={() => {
                  takeOver();
                  go("waiting");
                }}
                className={`ml-auto shrink-0 rounded-chip font-medium text-ink-3 transition-colors duration-150 hover:text-ink ${ring}`}
              >
                Undo
              </button>
            </div>
          ) : (
            <div key="card" className="p-approval-expired-in flex flex-col">
              {/* the why strip: 16px in from each side, tucked behind the card's top edge */}
              <div
                className={`mx-4 -mb-2 rounded-t-control px-3 pt-[5px] pb-[13px] text-[12px] shadow-hairline transition-colors duration-200 ${strip.tone}`}
              >
                <p key={strip.label} className="p-approval-expired-in flex min-w-0 items-baseline gap-1.5">
                  <span className="shrink-0 font-medium">{strip.label}</span>
                  <span className="opacity-50" aria-hidden>·</span>
                  <span className="truncate opacity-90">{strip.text}</span>
                </p>
              </div>

              <div
                role="group"
                aria-label="Restock approval"
                tabIndex={0}
                aria-keyshortcuts={status === "waiting" ? "Enter Escape" : undefined}
                className={`relative rounded-card bg-surface shadow-card outline-none ${ring}`}
              >
                <div className="primitive-card-pad flex gap-2.5">
                  <FreezerTile />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] leading-[18px] font-medium text-ink">
                      Send the restock order to Polar Freezer Co.?
                    </p>
                    <p className="mt-0.5 text-[12px] leading-[17px] text-ink-3">
                      12 tubs pistachio, 8 salted caramel ·{" "}
                      <span className="font-mono tabular-nums">$486.00</span>
                    </p>
                  </div>
                </div>

                <div className="primitive-card-footer flex min-h-[47px] items-center justify-between gap-2 pt-0.5 pl-3">
                  <div key={lapsed ? "lapsed" : "live"} className="p-approval-expired-in min-w-0 text-[12px] text-ink-3">
                    {status === "waiting" && (
                      <span className="inline-flex items-center gap-1.5">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={urgent ? "text-orange" : ""}>
                          <circle cx="12" cy="12" r="8.5" />
                          <path d="M12 7.5V12l3 2" />
                        </svg>
                        <span>
                          Expires in{" "}
                          <span className={`font-mono tabular-nums transition-colors duration-200 ${urgent ? "text-orange" : "text-ink-2"}`}>
                            0:{String(left).padStart(2, "0")}
                          </span>
                        </span>
                      </span>
                    )}
                    {status === "sending" && <Shimmer>Sending order…</Shimmer>}
                    {lapsed && (
                      <span>
                        Asked at <span className="font-mono tabular-nums">2:41</span> PM
                      </span>
                    )}
                  </div>

                  <div key={lapsed ? "one" : "two"} className="p-approval-expired-in -mr-0.5 flex shrink-0 items-center gap-1.5">
                    {lapsed ? (
                      <Button variant="secondary" size="sm" onClick={lapsedAction} style={press("action")} className={ring}>
                        {LAPSED_ACTION[status]}
                      </Button>
                    ) : (
                      <>
                        <Button variant="quiet" size="sm" disabled={status === "sending"} onClick={decline} className={ring}>
                          Decline
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          data-primary="true"
                          disabled={status === "sending"}
                          onClick={approve}
                          style={press("approve")}
                          aria-keyshortcuts="Enter"
                          className={`${ring} focus-visible:ring-offset-2 focus-visible:ring-offset-surface`}
                        >
                          Approve
                          <span aria-hidden className="text-[12px] opacity-60">⏎</span>
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
