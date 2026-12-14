"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/atoms/Button";

/* ─────────────────────────────────────────────────────────
 * APPROVAL CARD · PERMISSION
 * An agent asks to use a tool, in one sentence, limited to one
 * place. Three answers — Always allow (⏎), Allow once, Deny (Esc).
 * Once answered, the actions fold into one quiet result line with
 * a way back (Change / Undo), which re-opens the actions.
 *
 * Storyboard (self-running; any pointer or key hands over control)
 *     0ms   card waits on its three answers
 *  2400ms   a button is pressed (scale 0.96, 160ms)
 *  2560ms   footer height eases to the result line (240ms),
 *           the line fades in, its mark lands from 50% scale
 *  5000ms   Change / Undo — the actions open again
 *           next loop picks the next answer: always → once → deny
 * ───────────────────────────────────────────────────────── */

type Decision = "always" | "once" | "denied";

const EASE = "cubic-bezier(0.23,1,0.32,1)";
const ORDER: Decision[] = ["always", "once", "denied"];

const RESULT: Record<Decision, { text: string; action: string }> = {
  always: { text: "Allowed always", action: "Change" },
  once: { text: "Allowed once", action: "Change" },
  denied: { text: "Denied", action: "Undo" },
};

function NotionMark({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="4" y="3.5" width="16" height="17" rx="3" />
      <path d="M9 16.5v-9l6 9v-9" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="5" y="11" width="14" height="9.5" rx="2.2" />
      <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
    </svg>
  );
}

function AgentMark() {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-canvas" aria-hidden>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z" />
        <path d="M18.5 16v4M16.5 18h4" />
      </svg>
    </span>
  );
}

/* height that eases to whatever its content measures — no jump */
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

export default function ApprovalPermission(_props: { variant?: string }) {
  const [decision, setDecision] = useState<Decision | null>(null);
  const [pressed, setPressed] = useState<Decision | null>(null);
  const [auto, setAuto] = useState(true);
  const loopIndex = useRef(0);
  const [footRef, footH] = useMeasuredHeight<HTMLDivElement>();
  const reopenRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const alwaysButton = () => cardRef.current?.querySelector<HTMLButtonElement>("[data-primary]") ?? null;
  const userMoved = useRef(false);

  const takeOver = useCallback(() => {
    setAuto(false);
    setPressed(null);
  }, []);

  /* self-running loop */
  useEffect(() => {
    if (!auto) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (decision === null) {
      const next = ORDER[loopIndex.current % ORDER.length];
      timers.push(setTimeout(() => setPressed(next), 2400));
      timers.push(
        setTimeout(() => {
          setPressed(null);
          setDecision(next);
          loopIndex.current += 1;
        }, 2560),
      );
    } else {
      timers.push(setTimeout(() => setDecision(null), 2600));
    }
    return () => timers.forEach(clearTimeout);
  }, [auto, decision]);

  /* keep focus with the user as the footer swaps */
  useEffect(() => {
    if (!userMoved.current) return;
    if (decision) reopenRef.current?.focus();
    else alwaysButton()?.focus();
  }, [decision]);

  const decide = (d: Decision) => {
    userMoved.current = true;
    takeOver();
    setDecision(d);
  };
  const reopen = () => {
    userMoved.current = true;
    takeOver();
    setDecision(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    takeOver();
    if (decision) return;
    const target = e.target as HTMLElement;
    if (e.key === "Enter" && target.tagName !== "BUTTON") {
      e.preventDefault();
      decide("always");
    } else if (e.key === "Enter" && target === alwaysButton()) {
      e.preventDefault();
      decide("always");
    } else if (e.key === "Escape") {
      e.preventDefault();
      decide("denied");
    }
  };

  const pressStyle = (d: Decision) => (pressed === d ? { transform: "scale(0.96)" } : undefined);

  return (
    <div className="w-full max-w-[360px]">
      <style>{`
        @keyframes p-approval-permission-land {
          from { opacity: 0; transform: scale(0.5); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes p-approval-permission-in {
          from { opacity: 0; transform: translateY(3px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .p-approval-permission-land { animation: p-approval-permission-land 280ms ${EASE} both; }
        .p-approval-permission-in { animation: p-approval-permission-in 220ms ${EASE} both; }
        .p-approval-permission-foot { transition: height 240ms ${EASE}; }
        @media (prefers-reduced-motion: reduce) {
          @keyframes p-approval-permission-fade { from { opacity: 0; } to { opacity: 1; } }
          .p-approval-permission-land,
          .p-approval-permission-in { animation-name: p-approval-permission-fade; }
          .p-approval-permission-foot { transition: none; }
        }
      `}</style>

      <div
        ref={cardRef}
        role="group"
        aria-label="Permission request"
        tabIndex={0}
        aria-keyshortcuts="Enter Escape"
        onPointerDown={takeOver}
        onKeyDown={onKeyDown}
        className="relative overflow-hidden rounded-card bg-surface shadow-card outline-none focus-visible:ring-2 focus-visible:ring-accent"
        style={{ animation: `fade-up 380ms ${EASE} both` }}
      >
        <div className="primitive-card-pad flex gap-2.5">
          <AgentMark />
          <div className="min-w-0 flex-1 pt-[1px]">
            <p className="text-[13px] leading-[18px] text-ink-2">
              <span className="font-medium text-ink">Scoop</span> wants to create pages in{" "}
              <span className="inline-flex translate-y-[2px] items-center gap-1 font-medium text-ink">
                <NotionMark />
                Notion
              </span>
            </p>
            <p className="mt-0.5 text-[12px] leading-[17px] text-ink-3">
              To draft launch notes for the pistachio drop.
            </p>
            <p className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] text-ink-2">
              <span className="text-ink-3"><LockIcon /></span>
              <span>Only in</span>
              <span className="inline-flex h-[22px] items-center gap-1 rounded-chip bg-inset px-1.5 text-ink shadow-hairline">
                <span className="text-ink-2"><NotionMark size={12} /></span>
                <span>Flavor Lab</span>
                <span className="text-ink-3" aria-hidden>›</span>
                <span>Launch notes</span>
              </span>
            </p>
          </div>
        </div>

        {/* footer — actions fold into the result line on a measured height */}
        <div
          className="p-approval-permission-foot overflow-hidden"
          style={{ height: footH }}
        >
          <div ref={footRef} aria-live="polite">
            {decision === null ? (
              <div key="actions" className="p-approval-permission-in primitive-card-footer flex items-center justify-between gap-2 pt-1">
                <Button
                  variant="quiet"
                  size="sm"
                  onClick={() => decide("denied")}
                  style={pressStyle("denied")}
                  className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Deny
                </Button>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => decide("once")}
                    style={pressStyle("once")}
                    className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    Allow once
                  </Button>
                  <Button
                    data-primary="true"
                    variant="primary"
                    size="sm"
                    onClick={() => decide("always")}
                    style={pressStyle("always")}
                    aria-keyshortcuts="Enter"
                    className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                  >
                    Always allow
                    <span aria-hidden className="text-[12px] opacity-60">⏎</span>
                  </Button>
                </div>
              </div>
            ) : (
              <div key={decision} className="p-approval-permission-in flex items-center gap-2 border-t border-line px-3 py-2.5 text-[12.5px] text-ink-2">
                <span
                  className={`p-approval-permission-land flex size-4 shrink-0 items-center justify-center rounded-full ${
                    decision === "denied" ? "bg-hover-2 text-ink-2" : "bg-green-tint text-green"
                  }`}
                  style={{ animationDelay: "60ms" }}
                  aria-hidden
                >
                  {decision === "denied" ? (
                    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round"><path d="M17 7L7 17M7 7l10 10" /></svg>
                  ) : (
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
                  )}
                </span>
                <span className="text-ink">{RESULT[decision].text}</span>
                <span className="text-ink-3" aria-hidden>·</span>
                <button
                  ref={reopenRef}
                  type="button"
                  onClick={reopen}
                  className="rounded-chip font-medium text-ink-3 transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {RESULT[decision].action}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
