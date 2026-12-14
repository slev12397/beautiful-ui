"use client";

import { useEffect, useState } from "react";
import { Shimmer } from "@/components/atoms/Shimmer";

/* ─────────────────────────────────────────────────────────
 * TASK ROWS — RECOVERED
 *
 * Task Rows today can only fail → retry. Here a step hits a
 * problem, finds its own way round, and settles; another can't,
 * and offers exactly one way forward. Only the mark takes color —
 * the words stay calm in ink-2.
 *
 *     0ms   rows enter staggered (80ms apart); row 1 already done
 *   600ms   row 2 ring sweeps — reading freezer sensors
 *  1800ms   row 2 mark → orange warning; "Sensor API timed out"
 *           drops in under the label, "Looking for another way"
 *           shimmers beneath it
 *  3200ms   workaround line lands; warning morphs into a check,
 *           "Recovered" pill fades in
 *  3700ms   row 3 runs → 4900ms can't finish: Stripe access expired,
 *           one button — Reconnect Stripe
 *  5200ms   row 4 runs → 6500ms completed
 *  7700ms   (demo) Reconnect Stripe pressed → row 3 reruns, completes
 *  9500ms   (demo) row 2 expands: the tried call and the fallback
 * 12500ms   collapses; 13500ms loop restarts
 * Any pointer or key hands control over; rows stay expandable.
 * ───────────────────────────────────────────────────────── */

const EASE = "cubic-bezier(0.23,1,0.32,1)";

/* Agent timeline: delay before each tick advances. */
const TICKS = [600, 1200, 1400, 500, 1200, 300, 1300];
const LAST_TICK = TICKS.length;

type Detail = { label: string; code?: string; meta: string };

type Mark = "pending" | "running" | "done" | "warning" | "recovered" | "failed";

function SpinnerRing({ active, children }: { active?: boolean; children?: React.ReactNode }) {
  const size = 24, stroke = 2;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg
        width={size} height={size} className="absolute inset-0"
        style={active ? { animation: "spin 1.1s linear infinite" } : undefined}
      >
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
        {active && (
          <circle
            cx={size / 2} cy={size / 2} r={r} fill="none"
            stroke="var(--ink-3)" strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${c * 0.28} ${c * 0.72}`}
          />
        )}
      </svg>
      <span className="relative text-[10.5px] font-semibold tabular-nums text-ink">{children}</span>
    </span>
  );
}

const CheckIcon = (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
);
const XIcon = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
);
const BangIcon = (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round"><path d="M12 6.5v6.5M12 17.5v.01" /></svg>
);
const DetourIcon = (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19V11a5 5 0 0 1 5-5h11M16 2l4 4-4 4" /></svg>
);

/* Warning → check share one cell and morph (scale + fade), so the
 * recovery reads as the same mark changing its mind. */
function MarkCell({ mark, n }: { mark: Mark; n: number }) {
  if (mark === "pending" || mark === "running")
    return <SpinnerRing active={mark === "running"}>{n}</SpinnerRing>;
  if (mark === "done")
    return <Disc key="done" tone="bg-green">{CheckIcon}</Disc>;
  if (mark === "failed")
    return <Disc key="failed" tone="bg-red">{XIcon}</Disc>;
  const ok = mark === "recovered";
  return (
    <span className="p-trr-pop relative grid size-5.5 place-items-center">
      <span
        className="p-trr-morph col-start-1 row-start-1 flex size-5.5 items-center justify-center rounded-full bg-orange text-white"
        style={{ opacity: ok ? 0 : 1, transform: ok ? "scale(0.6) rotate(-45deg)" : "scale(1)" }}
      >
        {BangIcon}
      </span>
      <span
        className="p-trr-morph col-start-1 row-start-1 flex size-5.5 items-center justify-center rounded-full bg-green text-white"
        style={{ opacity: ok ? 1 : 0, transform: ok ? "scale(1)" : "scale(0.6) rotate(45deg)" }}
      >
        {CheckIcon}
      </span>
    </span>
  );
}

function Disc({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <span className={`p-trr-pop flex size-5.5 shrink-0 items-center justify-center rounded-full text-white ${tone}`}>
      {children}
    </span>
  );
}

const MARK_WORDS: Record<Mark, string> = {
  pending: "Not started",
  running: "Working",
  done: "Completed",
  warning: "Hit a problem",
  recovered: "Recovered",
  failed: "Couldn't finish",
};

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-accent/60";

export default function TaskRowsRecovered(_props: { variant?: string }) {
  const [tick, setTick] = useState(0);
  const [reconnect, setReconnect] = useState<"idle" | "busy" | "done">("idle");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [manual, setManual] = useState(false);

  /* The agent's own timeline. */
  useEffect(() => {
    if (tick >= LAST_TICK) return;
    const t = setTimeout(() => setTick((x) => x + 1), TICKS[tick]);
    return () => clearTimeout(t);
  }, [tick]);

  /* Reconnecting reruns the step. */
  useEffect(() => {
    if (reconnect !== "busy") return;
    const t = setTimeout(() => setReconnect("done"), 1200);
    return () => clearTimeout(t);
  }, [reconnect]);

  /* Demo pilot — press the fix, show what happened, loop. */
  useEffect(() => {
    if (manual || tick < LAST_TICK) return;
    const timers = [
      setTimeout(() => setReconnect((r) => (r === "idle" ? "busy" : r)), 1200),
      setTimeout(() => setOpen({ sensors: true }), 3000),
      setTimeout(() => setOpen({}), 6000),
      setTimeout(() => {
        setTick(0);
        setReconnect("idle");
      }, 7000),
    ];
    return () => timers.forEach(clearTimeout);
  }, [manual, tick]);

  const takeOver = () => {
    if (!manual) setManual(true);
  };

  /* Derived row states. */
  const sensors: Mark = tick < 1 ? "pending" : tick === 1 ? "running" : tick === 2 ? "warning" : "recovered";
  const charge: Mark =
    reconnect === "busy" ? "running"
    : reconnect === "done" ? "done"
    : tick < 4 ? "pending" : tick === 4 ? "running" : "failed";
  const report: Mark = tick < 6 ? "pending" : tick === 6 ? "running" : "done";

  const rows: {
    key: string;
    label: string;
    amount: string;
    mark: Mark;
    note?: React.ReactNode;
    details: Detail[];
  }[] = [
    {
      key: "log",
      label: "Load overnight freezer log",
      amount: "4 freezers",
      mark: "done",
      details: [
        { label: "Fetched", code: "logs.overnight()", meta: "0.6s" },
        { label: "Freezers reporting", meta: "4/4" },
      ],
    },
    {
      key: "sensors",
      label: "Check Mission St. freezer temps",
      amount: "−18 °C",
      mark: sensors,
      note:
        sensors === "warning" || sensors === "recovered" ? (
          <>
            <p className="text-[12px] text-ink-2">Freezer sensor API timed out after 30s.</p>
            <p className="grid text-[12px] text-ink-2">
              <span
                className="col-start-1 row-start-1 transition-opacity duration-200"
                style={{ opacity: sensors === "warning" ? 1 : 0 }}
                aria-hidden={sensors !== "warning"}
              >
                <Shimmer>Looking for another way</Shimmer>
              </span>
              <span
                className="col-start-1 row-start-1 transition-opacity duration-300"
                style={{ opacity: sensors === "recovered" ? 1 : 0 }}
                aria-hidden={sensors !== "recovered"}
              >
                Used yesterday&apos;s readings from the export instead.
              </span>
            </p>
          </>
        ) : null,
      details: [
        { label: "Tried", code: "sensors.read(mission-st)", meta: "timed out · 30s" },
        { label: "Fell back to", code: "exports/2026-10-27.csv", meta: "0.4s" },
        { label: "Readings used", meta: "48 rows" },
      ],
    },
    {
      key: "charge",
      label: "Charge Hayes Valley invoice",
      amount: "$412.00",
      mark: charge,
      note:
        charge === "failed" || reconnect !== "idle" ? (
          <>
            <p className="text-[12px] text-ink-2">
              {reconnect === "done"
                ? "Reconnected Stripe and charged the card on file."
                : "Stripe access expired, so the invoice wasn't charged."}
            </p>
            {reconnect !== "done" && (
              <div className="pt-1">
                <button
                  type="button"
                  disabled={reconnect === "busy"}
                  onClick={() => setReconnect("busy")}
                  className={`inline-flex h-[27px] items-center gap-1.5 rounded-full bg-surface px-3 text-[12.5px] font-medium text-ink shadow-btn transition-[background-color,transform,translate,scale] duration-150 hover:bg-inset active:scale-[0.96] disabled:opacity-60 ${focusRing}`}
                >
                  {reconnect === "busy" ? (
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" style={{ animation: "spin 0.9s linear infinite" }} aria-hidden>
                      <path d="M21 12a9 9 0 1 1-6.2-8.56" />
                    </svg>
                  ) : (
                    <span aria-hidden className="size-2.5 rounded-[3px] bg-accent" />
                  )}
                  {reconnect === "busy" ? "Reconnecting Stripe" : "Reconnect Stripe"}
                </button>
              </div>
            )}
          </>
        ) : null,
      details: [
        { label: "Tried", code: "stripe.invoices.pay(HV-1042)", meta: "401 · expired" },
        ...(reconnect === "done"
          ? [{ label: "Retried after reconnect", code: "stripe.invoices.pay(HV-1042)", meta: "0.8s" }]
          : [{ label: "Fallback", meta: "none — needs access" }]),
      ],
    },
    {
      key: "report",
      label: "Post freezer report to #ops",
      amount: "Slack",
      mark: report,
      details: [
        { label: "Posted to", code: "#ops", meta: "1.1s" },
        { label: "Flagged", meta: "1 recovered" },
      ],
    },
  ];

  const allSettled = tick >= LAST_TICK && reconnect !== "busy";

  return (
    <div
      className="flex min-h-[236px] w-full max-w-110 flex-col gap-2 self-start"
      onPointerDownCapture={takeOver}
      onKeyDownCapture={(e) => {
        takeOver();
        if (e.key === "Escape") setOpen({});
      }}
    >
      <style>{`
        .p-trr-pop { animation: p-trr-pop 260ms ${EASE} both; }
        @keyframes p-trr-pop { from { opacity: 0; transform: scale(0.75); } to { opacity: 1; transform: scale(1); } }
        .p-trr-morph { transition: opacity 220ms ${EASE}, transform 300ms ${EASE}; }
        @media (prefers-reduced-motion: reduce) {
          .p-trr-pop { animation-name: fade-in; }
          .p-trr-morph { transform: none !important; }
        }
      `}</style>

      <div aria-live="polite" className="sr-only">
        {sensors === "warning" ? "Sensor API timed out. Looking for another way." : ""}
        {sensors === "recovered" ? "Recovered using yesterday's export." : ""}
        {charge === "failed" ? " Charge couldn't finish: Stripe access expired." : ""}
      </div>

      {rows.map((row, i) => {
        const isOpen = !!open[row.key];
        const hasNote = !!row.note;
        return (
          <div
            key={row.key}
            className="self-stretch overflow-hidden bg-surface shadow-card transition-[border-radius,background-color] duration-300"
            style={{
              borderRadius: isOpen || hasNote ? 14 : 22,
              animation: `fade-up 450ms ${EASE} ${i * 80}ms both`,
            }}
          >
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen((cur) => ({ ...cur, [row.key]: !isOpen }))}
              className={`flex h-11 w-full items-center gap-2.5 px-2.5 text-left transition-colors hover:bg-inset ${focusRing} focus-visible:ring-inset`}
              style={{ borderRadius: "inherit" }}
            >
              <span className="flex size-6 shrink-0 items-center justify-center">
                <MarkCell mark={row.mark} n={i + 1} />
                <span className="sr-only">{MARK_WORDS[row.mark]}: </span>
              </span>
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">{row.label}</span>
              <span className="text-[12.5px] text-ink-2 tabular-nums">{row.amount}</span>
              {row.mark === "done" && (
                <span
                  className="inline-flex h-5.5 items-center rounded-full bg-green-tint px-2 text-[11.5px] font-medium text-green"
                  style={{ animation: "fade-in 200ms ease-out both" }}
                >
                  Completed
                </span>
              )}
              {row.mark === "recovered" && (
                <span
                  className="inline-flex h-5.5 items-center gap-1 rounded-full bg-inset px-2 text-[11.5px] font-medium text-ink-2"
                  style={{ animation: "fade-in 200ms ease-out both" }}
                >
                  <span className="text-green">{DetourIcon}</span>
                  Recovered
                </span>
              )}
              <span aria-hidden className="-ml-2 flex size-7 shrink-0 items-center justify-center rounded-full text-ink-3">
                <svg
                  width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
                  className="transition-transform duration-300"
                  style={{ transform: isOpen ? "rotate(180deg)" : "rotate(0)" }}
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </span>
            </button>

            {/* calm one-liner under the label — only the mark is colored */}
            <div
              className="grid transition-[grid-template-rows,opacity] duration-300"
              style={{ gridTemplateRows: hasNote ? "1fr" : "0fr", opacity: hasNote ? 1 : 0, transitionTimingFunction: EASE }}
            >
              <div className="overflow-hidden">
                <div className="flex flex-col gap-0.5 pr-3 pb-2.5 pl-[46px]">{row.note}</div>
              </div>
            </div>

            {/* what happened — Task Rows' expansion grammar */}
            <div
              className="grid transition-[grid-template-rows,opacity] duration-300"
              style={{ gridTemplateRows: isOpen ? "1fr" : "0fr", opacity: isOpen ? 1 : 0, transitionTimingFunction: EASE }}
            >
              <div className="overflow-hidden">
                <div className="mb-2.5 grid grid-cols-[24px_1fr] gap-2.5 px-2.5">
                  <span aria-hidden className="mx-auto h-full w-px bg-line" />
                  <div className="flex flex-col gap-1.5">
                    {row.details.map((d, j) => (
                      <div
                        key={d.label}
                        className="flex items-center gap-2"
                        style={isOpen ? { animation: `fade-up 300ms ${EASE} ${120 + j * 100}ms both` } : undefined}
                      >
                        <span className="shrink-0 text-[12px] text-ink-2">{d.label}</span>
                        {d.code && (
                          <code className="min-w-0 truncate font-mono text-[11.5px] text-ink">{d.code}</code>
                        )}
                        <span className="ml-auto shrink-0 font-mono text-[11.5px] text-ink-3 tabular-nums">{d.meta}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {manual && allSettled && (
        <button
          type="button"
          onClick={() => {
            setTick(0);
            setReconnect("idle");
            setOpen({});
          }}
          className={`self-start rounded-full px-2.5 py-1 text-[12px] text-ink-3 transition-colors hover:bg-hover hover:text-ink ${focusRing}`}
          style={{ animation: "fade-in 200ms ease-out both" }}
        >
          Run again
        </button>
      )}
    </div>
  );
}
