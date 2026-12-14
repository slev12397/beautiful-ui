"use client";

import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/atoms/Button";
import { Shimmer } from "@/components/atoms/Shimmer";

/* ─────────────────────────────────────────────────────────
 * TASK ROWS — PLAN
 *
 * The agent proposes a plan; Run plan turns the same card into
 * the live run. Each step's line has two tenses sharing one grid
 * cell ("Pulling sales" shimmers → "Pull sales" settles), so the
 * line never shifts.
 *
 *     0ms   card proposed — dashed rings, Edit + Run plan ⏎
 *  1800ms   Run plan pressed — tag fades in "Running", clock starts
 *  +1.8s    step 1 → check (marks land with a 75% → 100% scale-in)
 *  +2.0s    step 2 → check
 *  +1.7s    step 3 → check; step 4 asks — orange clock, tag
 *           crossfades to "Waiting for you", Approve / Skip drop in
 *  +2.0s    Approve — step 4 runs, then step 5
 *   done    card folds to one line (260ms); opened again, the
 *           header keeps only the title and the foot says how long
 *  +3.2s    loop resets to the proposal
 *
 * Edit turns the marks into drag handles and the titles into
 * fields, with "Add step" under them. A dragged row follows the
 * pointer 1:1 while the rest glide aside (180ms); arrow keys on a
 * handle move it too. Enter adds a step below, Backspace in an
 * empty one removes it, Escape finishes.
 *
 * Any pointer or key hands control over: Run, Edit, Approve,
 * Skip, Stop, Run again and the fold all work by hand.
 * ───────────────────────────────────────────────────────── */

const EASE = "cubic-bezier(0.23,1,0.32,1)";
const MOVE = "cubic-bezier(0.2,0,0,1)";
const GLIDE_MS = 180;

type StepState = "todo" | "running" | "done" | "waiting" | "stopped" | "skipped";
type Status = "proposed" | "running" | "waiting" | "done" | "stopped";

type PlanStep = {
  id: string;
  title: string;
  doing: string;
  result: string;
  ms: number;
  ask?: string;
};

const PLAN_TITLE = "Restock pistachio for the weekend";

const STEPS: PlanStep[] = [
  { id: "sales", title: "Pull last summer's pistachio sales", doing: "Pulling last summer's pistachio sales", result: "1,284 tubs", ms: 1800 },
  { id: "weekends", title: "Compare scoop-shop weekends", doing: "Comparing scoop-shop weekends", result: "6 shops", ms: 2000 },
  { id: "draft", title: "Draft the restock order", doing: "Drafting the restock order", result: "38 tubs", ms: 1700 },
  {
    id: "send",
    title: "Send order to Frostline Supply",
    doing: "Sending order to Frostline Supply",
    result: "Sent",
    ms: 1200,
    ask: "Send 38 tubs of pistachio to Frostline Supply? They bill on delivery.",
  },
  { id: "post", title: "Post summary to #ops", doing: "Posting summary to #ops", result: "Slack", ms: 1400 },
];

/* ── run state ─────────────────────────────────────────── */

type Run = {
  steps: PlanStep[];
  states: StepState[];
  status: Status;
  startedAt: number;
  endedAt: number | null;
};

type Action =
  | { type: "run"; at: number }
  | { type: "finish-step"; index: number; at: number }
  | { type: "approve" }
  | { type: "skip"; at: number }
  | { type: "stop"; at: number }
  | { type: "remove"; id: string }
  | { type: "add"; id: string; after?: string }
  | { type: "rename"; id: string; title: string }
  | { type: "move"; from: number; to: number }
  | { type: "tidy" }
  | { type: "reset" };

const fresh = (): Run => ({
  steps: STEPS,
  states: STEPS.map(() => "todo"),
  status: "proposed",
  startedAt: 0,
  endedAt: null,
});

const propose = (run: Run, steps: PlanStep[]): Run => ({ ...run, steps, states: steps.map(() => "todo") });

/* Hand over to step `next`: ask first if it needs you, else run it. */
function moveTo(run: Run, states: StepState[], next: number, at: number): Run {
  if (next >= run.steps.length) return { ...run, states, status: "done", endedAt: at };
  const asks = !!run.steps[next].ask;
  states[next] = asks ? "waiting" : "running";
  return { ...run, states, status: asks ? "waiting" : "running" };
}

function reducer(run: Run, action: Action): Run {
  switch (action.type) {
    case "run": {
      if (run.status === "running" || run.status === "waiting") return run;
      const states = run.steps.map((): StepState => "todo");
      return moveTo({ ...run, startedAt: action.at, endedAt: null }, states, 0, action.at);
    }
    case "finish-step": {
      if (run.states[action.index] !== "running") return run;
      const states = [...run.states];
      states[action.index] = "done";
      return moveTo(run, states, action.index + 1, action.at);
    }
    case "approve": {
      const i = run.states.indexOf("waiting");
      if (i < 0) return run;
      const states = [...run.states];
      states[i] = "running";
      return { ...run, states, status: "running" };
    }
    case "skip": {
      const i = run.states.indexOf("waiting");
      if (i < 0) return run;
      const states = [...run.states];
      states[i] = "skipped";
      return moveTo(run, states, i + 1, action.at);
    }
    case "stop": {
      if (run.status !== "running" && run.status !== "waiting") return run;
      const states = run.states.map((s) => (s === "running" || s === "waiting" ? "stopped" : s));
      return { ...run, states, status: "stopped", endedAt: action.at };
    }
    case "remove": {
      if (run.status !== "proposed" || run.steps.length <= 1) return run;
      return propose(run, run.steps.filter((s) => s.id !== action.id));
    }
    case "add": {
      if (run.status !== "proposed") return run;
      const step: PlanStep = { id: action.id, title: "", doing: "", result: "Done", ms: 1500 };
      const at = action.after ? run.steps.findIndex((s) => s.id === action.after) + 1 : run.steps.length;
      return propose(run, [...run.steps.slice(0, at), step, ...run.steps.slice(at)]);
    }
    case "rename": {
      if (run.status !== "proposed") return run;
      /* Reworded, a step loses its written tense and its exact ask, but a
       * step that needed a yes still needs one. */
      return propose(run, run.steps.map((s) =>
        s.id === action.id
          ? { ...s, title: action.title, doing: action.title, ask: s.ask && `${action.title.trim()}?` }
          : s,
      ));
    }
    case "move": {
      if (run.status !== "proposed" || action.from === action.to) return run;
      const steps = [...run.steps];
      const [step] = steps.splice(action.from, 1);
      steps.splice(action.to, 0, step);
      return propose(run, steps);
    }
    case "tidy": {
      if (run.status !== "proposed") return run;
      const steps = run.steps.filter((s) => s.title.trim());
      return propose(run, steps.length ? steps : STEPS);
    }
    case "reset":
      /* keeps the plan as edited */
      return { ...fresh(), steps: run.steps, states: run.steps.map(() => "todo") };
  }
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* One of the card's two faces. Both fold on the same curve, so the card's
 * height is their sum and nothing has to measure or chase it. */
function FaceFold({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div
      inert={!open}
      className="grid transition-[grid-template-rows,opacity]"
      style={{
        gridTemplateRows: open ? "1fr" : "0fr",
        opacity: open ? 1 : 0,
        transitionDuration: open ? "260ms, 220ms" : "260ms, 120ms",
        transitionTimingFunction: EASE,
      }}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

/* ── marks ─────────────────────────────────────────────── */

const CheckIcon = (
  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
);
const ClockIcon = (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v7.5l4.5 2.5" /></svg>
);
const StopSquare = <span className="size-1.5 rounded-[1.5px] bg-current" />;

function Ring({ dashed, active }: { dashed?: boolean; active?: boolean }) {
  const size = 16, stroke = 1.75;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg
      width={size} height={size}
      style={active ? { animation: "spin 1.1s linear infinite" } : undefined}
    >
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none"
        stroke={dashed ? "var(--line-strong)" : "var(--line)"} strokeWidth={stroke}
        strokeDasharray={dashed ? "1.9 2.9" : undefined} strokeLinecap="round"
      />
      {active && (
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke="var(--ink-3)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${c * 0.28} ${c * 0.72}`}
        />
      )}
    </svg>
  );
}

function Disc({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <span className={`flex size-4 items-center justify-center rounded-full ${tone}`}>{children}</span>
  );
}

const MARK_LABEL: Record<StepState, string> = {
  todo: "To do",
  running: "Working",
  done: "Done",
  waiting: "Waiting for you",
  stopped: "Stopped",
  skipped: "Skipped",
};

function StepMark({ state }: { state: StepState }) {
  return (
    <span key={state} className="p-trp-mark flex size-4 shrink-0 items-center justify-center">
      {state === "running" ? (
        <Ring active />
      ) : state === "done" ? (
        <Disc tone="bg-green text-white">{CheckIcon}</Disc>
      ) : state === "waiting" ? (
        <Disc tone="bg-orange text-white">{ClockIcon}</Disc>
      ) : state === "stopped" ? (
        <Disc tone="bg-ink-3 text-surface">{StopSquare}</Disc>
      ) : (
        <Ring dashed />
      )}
      <span className="sr-only">{MARK_LABEL[state]}</span>
    </span>
  );
}

/* Header tag: every label stacked in one cell, crossfading in place. */
const TAGS: { status: Status; label: string; tone: string }[] = [
  { status: "running", label: "Running", tone: "bg-green-tint text-green" },
  { status: "waiting", label: "Waiting for you", tone: "bg-orange-tint text-orange" },
  { status: "stopped", label: "Stopped", tone: "bg-inset text-ink-2" },
];

const ChevronIcon = ({ up }: { up?: boolean }) => (
  <svg
    width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
    className="transition-transform duration-300"
    style={{ transform: up ? "rotate(180deg)" : "rotate(0)", transitionTimingFunction: EASE }}
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
);

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-accent/60";

const GripIcon = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <circle cx="9" cy="6" r="1.7" /><circle cx="15" cy="6" r="1.7" />
    <circle cx="9" cy="12" r="1.7" /><circle cx="15" cy="12" r="1.7" />
    <circle cx="9" cy="18" r="1.7" /><circle cx="15" cy="18" r="1.7" />
  </svg>
);

/* ── drag to reorder ───────────────────────────────────── */

type Drag = {
  pointer: number;
  row: HTMLElement;
  rows: HTMLElement[];
  from: number;
  to: number;
  startY: number;
  moved: boolean;
  settle?: ReturnType<typeof setTimeout>;
};

/* Writes straight to the rows while dragging; React hears about it once,
 * when the row has landed. */
function useReorder(onMove: (from: number, to: number) => void) {
  const drag = useRef<Drag | null>(null);

  const finish = () => {
    const d = drag.current;
    if (!d) return;
    clearTimeout(d.settle);
    drag.current = null;
    flushSync(() => onMove(d.from, d.to));
    d.rows.forEach((row) => {
      row.style.transition = "";
      row.style.translate = "";
      delete row.dataset.dragging;
    });
  };

  useEffect(() => () => clearTimeout(drag.current?.settle), []);

  const offsetTo = (d: Drag, index: number) => {
    const target = d.rows[index];
    return index > d.from
      ? target.offsetTop + target.offsetHeight - d.row.offsetTop - d.row.offsetHeight
      : target.offsetTop - d.row.offsetTop;
  };

  const handlers = (index: number) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      if (drag.current) {
        if (drag.current.settle === undefined) return; // a second finger
        finish();
      }
      const row = e.currentTarget.closest("li");
      if (!row?.parentElement) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const rows = Array.from(row.parentElement.children) as HTMLElement[];
      const from = rows.indexOf(row);
      drag.current = { pointer: e.pointerId, row, rows, from: from < 0 ? index : from, to: from, startY: e.clientY, moved: false };
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d || d.pointer !== e.pointerId || d.settle !== undefined) return;
      // the preview may be zoomed: work in the row's own pixels
      const zoom = d.row.getBoundingClientRect().height / d.row.offsetHeight || 1;
      let dy = (e.clientY - d.startY) / zoom;
      if (!d.moved) {
        if (Math.abs(dy) < 4) return;
        d.moved = true;
        d.row.dataset.dragging = "";
        d.rows.forEach((row) => {
          if (row !== d.row) row.style.transition = calm() ? "none" : `translate ${GLIDE_MS}ms ${MOVE}`;
        });
      }
      const min = offsetTo(d, 0);
      const max = offsetTo(d, d.rows.length - 1);
      const give = (over: number) => (over * 14) / (over + 40);
      const middle = d.row.offsetTop + d.row.offsetHeight / 2 + Math.min(max, Math.max(min, dy));
      if (dy < min) dy = min - give(min - dy);
      else if (dy > max) dy = max + give(dy - max);
      d.row.style.translate = `0 ${dy}px`;

      let to = d.from;
      d.rows.forEach((row, i) => {
        const centre = row.offsetTop + row.offsetHeight / 2;
        if (i < d.from && middle < centre) to = Math.min(to, i);
        if (i > d.from && middle > centre) to = Math.max(to, i);
      });
      if (to === d.to) return;
      d.to = to;
      d.rows.forEach((row, i) => {
        if (row === d.row) return;
        const shift = i > d.from && i <= to ? -1 : i < d.from && i >= to ? 1 : 0;
        row.style.translate = shift ? `0 ${shift * d.row.offsetHeight}px` : "";
      });
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => land(e.pointerId),
    onPointerCancel: (e: React.PointerEvent<HTMLElement>) => land(e.pointerId),
  });

  const land = (pointer: number) => {
    const d = drag.current;
    if (!d || d.pointer !== pointer || d.settle !== undefined) return;
    if (!d.moved) {
      drag.current = null;
      return;
    }
    if (calm()) return finish();
    d.row.style.transition = `translate ${GLIDE_MS}ms ${MOVE}`;
    d.row.style.translate = `0 ${offsetTo(d, d.to)}px`;
    d.settle = setTimeout(finish, GLIDE_MS);
  };

  return { handlers, finish };
}

/* ── component ─────────────────────────────────────────── */

export default function TaskRowsPlan(_props: { variant?: string }) {
  const [run, dispatch] = useReducer(reducer, undefined, fresh);
  const [manual, setManual] = useState(false);
  const [editing, setEditing] = useState(false);
  const [reopened, setReopened] = useState(false);
  const [now, setNow] = useState(0);
  const [said, setSaid] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  const nextId = useRef(0);
  const arriving = useRef<string | null>(null);
  const leaving = useRef(new Set<string>());
  const refocus = useRef<{ id: string; on: "field" | "handle" } | null>(null);
  const { handlers: dragHandlers, finish: finishDrag } = useReorder((from, to) => dispatch({ type: "move", from, to }));

  const { steps, states, status } = run;
  const live = status === "running" || status === "waiting";
  const folded = status === "done" && !reopened;
  const editable = editing && status === "proposed";

  /* The agent: each running step finishes after its own time. */
  useEffect(() => {
    if (status !== "running") return;
    const i = states.indexOf("running");
    if (i < 0) return;
    const t = setTimeout(() => dispatch({ type: "finish-step", index: i, at: Date.now() }), steps[i].ms);
    return () => clearTimeout(t);
  }, [status, states, steps]);

  /* Elapsed clock. */
  useEffect(() => {
    if (!live) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [live]);

  /* Demo pilot — stops for good once the user touches anything. */
  useEffect(() => {
    if (manual) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    if (status === "proposed") t = setTimeout(() => dispatch({ type: "run", at: Date.now() }), 1800);
    else if (status === "waiting") t = setTimeout(() => dispatch({ type: "approve" }), 2000);
    else if (status === "done") t = setTimeout(() => dispatch({ type: "reset" }), 3200);
    return () => clearTimeout(t);
  }, [manual, status]);

  const takeOver = () => {
    if (!manual) setManual(true);
  };

  const rowFor = (id: string) => listRef.current?.querySelector<HTMLElement>(`[data-step="${id}"]`) ?? null;

  /* A new step grows in, and focus follows a step that was added or moved. */
  useLayoutEffect(() => {
    if (arriving.current) {
      const row = rowFor(arriving.current);
      arriving.current = null;
      if (row && !calm()) {
        row.animate(
          [{ height: "0px", opacity: 0, overflow: "clip" }, { height: `${row.offsetHeight}px`, opacity: 1, overflow: "clip" }],
          { duration: GLIDE_MS, easing: MOVE },
        );
      }
    }
    if (refocus.current) {
      const { id, on } = refocus.current;
      refocus.current = null;
      rowFor(id)?.querySelector<HTMLElement>(on === "field" ? "input" : "[data-grip]")?.focus({ preventScroll: true });
    }
  }, [steps]);

  const addStep = (after?: string) => {
    finishDrag();
    const id = `added-${nextId.current++}`;
    arriving.current = id;
    refocus.current = { id, on: "field" };
    dispatch({ type: "add", id, after });
  };

  const removeStep = (id: string, index: number) => {
    if (steps.length - leaving.current.size <= 1 || leaving.current.has(id)) return;
    finishDrag();
    const near = steps[index - 1] ?? steps[index + 1];
    const row = rowFor(id);
    const done = () => {
      leaving.current.delete(id);
      dispatch({ type: "remove", id });
    };
    leaving.current.add(id);
    if (near) rowFor(near.id)?.querySelector("input")?.focus({ preventScroll: true });
    if (!row || calm()) return done();
    row.animate(
      [{ height: `${row.offsetHeight}px`, opacity: 1, overflow: "clip" }, { height: "0px", opacity: 0, overflow: "clip" }],
      { duration: GLIDE_MS, easing: MOVE, fill: "forwards" },
    ).onfinish = done;
  };

  const nudge = (index: number, by: number) => {
    finishDrag();
    const to = index + by;
    if (to < 0 || to >= steps.length) return;
    refocus.current = { id: steps[index].id, on: "handle" };
    dispatch({ type: "move", from: index, to });
    setSaid(`${steps[index].title || "New step"}, now step ${to + 1} of ${steps.length}`);
  };

  const finishEditing = () => {
    finishDrag();
    dispatch({ type: "tidy" });
    setEditing(false);
    setSaid("");
  };

  const start = () => {
    if (editing) finishEditing();
    setReopened(false);
    dispatch({ type: "run", at: Date.now() });
  };

  const elapsed = (run.endedAt ?? (live ? now : run.startedAt)) - run.startedAt;
  const doneCount = states.filter((s) => s === "done").length;
  const summary =
    doneCount === steps.length ? `${steps.length} steps` : `${doneCount} of ${steps.length} steps`;

  const onKeyDown = (e: React.KeyboardEvent) => {
    takeOver();
    const onButton = (e.target as HTMLElement).closest("button");
    if (e.key === "Escape") {
      if (editing) finishEditing();
      else if (live) dispatch({ type: "stop", at: Date.now() });
      else if (status === "done" && reopened) setReopened(false);
    } else if (e.key === "Enter" && !onButton) {
      if (status === "proposed" && !editing) start();
      else if (status === "waiting") dispatch({ type: "approve" });
    }
  };

  return (
    <div
      className="w-full max-w-110 self-start"
      onPointerDownCapture={takeOver}
      onKeyDownCapture={onKeyDown}
    >
      <style>{`
        .p-trp-mark { animation: p-trp-mark-in 220ms ${EASE} both; }
        @keyframes p-trp-mark-in { from { opacity: 0; transform: scale(0.75); } to { opacity: 1; transform: scale(1); } }
        @media (prefers-reduced-motion: reduce) {
          .p-trp-mark { animation-name: fade-in; }
        }
      `}</style>

      <div aria-live="polite" className="sr-only">
        {status === "proposed" ? said : status === "done" ? "Done" : status === "waiting" ? `Waiting for you: ${steps[states.indexOf("waiting")]?.title}` : TAGS.find((t) => t.status === status)?.label}
      </div>

      <div className="overflow-hidden rounded-card bg-surface shadow-card">
        <FaceFold open={folded}>
          <button
            type="button"
            aria-expanded={false}
            onClick={() => setReopened(true)}
            className={`flex h-11 w-full items-center gap-2.5 pr-2.5 pl-3.5 text-left transition-colors hover:bg-inset ${focusRing} focus-visible:ring-inset`}
          >
            <Disc tone="bg-green text-white">{CheckIcon}</Disc>
            <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2">
              Plan finished in <span className="font-mono tabular-nums">{clock(elapsed)}</span> · {summary}
            </span>
            <span aria-hidden className="flex size-7 items-center justify-center text-ink-3">
              <ChevronIcon />
            </span>
          </button>
        </FaceFold>
        <FaceFold open={!folded}>
              {/* header */}
              <div className="flex min-h-11 items-center gap-2 pr-2.5 pl-3.5 pt-1">
                <h3 className="min-w-0 truncate text-[13px] font-medium text-ink">{PLAN_TITLE}</h3>
                {status === "proposed" && (
                  <span className="shrink-0 text-[12px] text-ink-3 tabular-nums">
                    {steps.length} {steps.length === 1 ? "step" : "steps"}
                  </span>
                )}
                <span className="flex-1" />
                {/* finished, the foot says how long; the header keeps its title */}
                {status === "done" ? (
                  <button
                    type="button"
                    aria-expanded
                    aria-label="Fold the plan"
                    onClick={() => setReopened(false)}
                    className={`flex size-7 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-hover hover:text-ink ${focusRing}`}
                  >
                    <ChevronIcon up />
                  </button>
                ) : (
                  <>
                    <span
                      className="font-mono text-[11.5px] text-ink-3 tabular-nums transition-opacity duration-200"
                      style={{ opacity: status === "proposed" ? 0 : 1 }}
                      aria-hidden
                    >
                      {clock(elapsed)}
                    </span>
                    <span className="grid justify-items-end" aria-hidden>
                      {TAGS.map((t) => (
                        <span
                          key={t.status}
                          className={`col-start-1 row-start-1 inline-flex h-5.5 items-center rounded-full px-2 text-[11.5px] font-medium whitespace-nowrap transition-opacity duration-200 ${t.tone}`}
                          style={{ opacity: status === t.status ? 1 : 0 }}
                        >
                          {t.label}
                        </span>
                      ))}
                    </span>
                  </>
                )}
              </div>

              {/* steps — offsetParent for the drag maths */}
              <ol ref={listRef} className="relative flex flex-col px-3.5 pb-1">
                {steps.map((step, i) => {
                  const state = states[i];
                  const running = state === "running";
                  const settled = state === "done";
                  return (
                    <li
                      key={step.id}
                      data-step={step.id}
                      className="relative flex shrink-0 flex-col pb-1.5
                        before:pointer-events-none before:absolute before:-inset-x-2 before:inset-y-0 before:rounded-control before:bg-surface
                        before:opacity-0 before:shadow-raised before:transition-opacity before:duration-[120ms] before:content-['']
                        data-[dragging]:z-10 data-[dragging]:before:opacity-100"
                    >
                      {/* 6px under the line lives on the row, so an ask sits tight to its title */}
                      <div className="relative flex min-h-7.5 items-center gap-2.5 pt-1.5">
                        {editable ? (
                          <button
                            type="button"
                            data-grip
                            aria-label={`Move step ${i + 1}: ${step.title || "New step"}. Use the up and down arrow keys`}
                            onKeyDown={(e) => {
                              if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                              e.preventDefault();
                              nudge(i, e.key === "ArrowUp" ? -1 : 1);
                            }}
                            {...dragHandlers(i)}
                            className={`relative flex size-4 shrink-0 cursor-grab touch-none items-center justify-center rounded-[4px] text-ink-3 transition-colors after:absolute after:-inset-2.5 after:content-[''] hover:text-ink active:cursor-grabbing ${focusRing}`}
                            style={{ animation: `fade-in 180ms ${EASE} both` }}
                          >
                            {GripIcon}
                          </button>
                        ) : (
                          <StepMark state={state} />
                        )}
                        {editable ? (
                          <input
                            value={step.title}
                            placeholder="Describe the step"
                            aria-label={`Step ${i + 1}`}
                            onChange={(e) => dispatch({ type: "rename", id: step.id, title: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                                e.preventDefault();
                                if (step.title.trim()) addStep(step.id);
                              } else if (e.key === "Backspace" && !step.title && steps.length > 1) {
                                e.preventDefault();
                                removeStep(step.id, i);
                              }
                            }}
                            className="-mx-1.5 min-w-0 flex-1 rounded-chip bg-transparent px-1.5 text-[13px] leading-6 text-ink outline-none transition-colors placeholder:text-ink-3 hover:bg-hover focus:bg-hover"
                          />
                        ) : (
                          <span
                            className={`grid min-w-0 flex-1 text-[13px] leading-6 transition-colors duration-200 ${
                              settled || state === "stopped" ? "text-ink-2" : state === "skipped" ? "text-ink-3 line-through" : "text-ink"
                            }`}
                          >
                            <span
                              aria-hidden={running || undefined}
                              className="col-start-1 row-start-1 truncate transition-opacity duration-200"
                              style={{ opacity: running ? 0 : 1 }}
                            >
                              {step.title}
                            </span>
                            <span
                              aria-hidden={!running || undefined}
                              className="col-start-1 row-start-1 truncate transition-opacity duration-200"
                              style={{ opacity: running ? 1 : 0 }}
                            >
                              <Shimmer>{step.doing}</Shimmer>
                            </span>
                          </span>
                        )}
                        {editable ? (
                          <button
                            type="button"
                            aria-label={`Remove step ${i + 1}: ${step.title || "New step"}`}
                            disabled={steps.length <= 1}
                            onClick={() => removeStep(step.id, i)}
                            className={`-mr-1 flex size-6 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-hover hover:text-ink disabled:opacity-40 ${focusRing}`}
                            style={{ animation: `fade-in 180ms ${EASE} both` }}
                          >
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
                          </button>
                        ) : settled || state === "skipped" ? (
                          <span
                            key={state}
                            className={`shrink-0 text-[11.5px] text-ink-3 tabular-nums ${settled ? "font-mono" : ""}`}
                            style={{ animation: `fade-in 250ms ${EASE} both` }}
                          >
                            {settled ? step.result : "Skipped"}
                          </span>
                        ) : null}
                      </div>

                      {step.ask && (
                        <div
                          inert={state !== "waiting"}
                          className="grid transition-[grid-template-rows,opacity] duration-[260ms]"
                          style={{
                            gridTemplateRows: state === "waiting" ? "1fr" : "0fr",
                            opacity: state === "waiting" ? 1 : 0,
                            transitionTimingFunction: EASE,
                          }}
                        >
                          <div className="min-h-0 overflow-hidden">
                            <div className="grid grid-cols-[16px_1fr] gap-2.5">
                              <span aria-hidden className="mx-auto mt-1 mb-1.5 w-px bg-line" />
                              <div className="pb-1.5">
                                <p className="text-[12px] leading-[17px] text-ink-2 text-pretty">{step.ask}</p>
                                <div className="mt-3 flex items-center gap-1.5">
                                  <Button
                                    variant="primary" size="sm"
                                    onClick={() => dispatch({ type: "approve" })}
                                    className={`${focusRing} focus-visible:ring-inset`}
                                  >
                                    Approve
                                  </Button>
                                  <Button
                                    variant="quiet" size="sm"
                                    onClick={() => dispatch({ type: "skip", at: Date.now() })}
                                    className={`${focusRing} focus-visible:ring-inset`}
                                  >
                                    Skip
                                  </Button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>

              <div
                inert={!editable}
                className="grid transition-[grid-template-rows,opacity]"
                style={{
                  gridTemplateRows: editable ? "1fr" : "0fr",
                  opacity: editable ? 1 : 0,
                  transitionDuration: `${GLIDE_MS}ms`,
                  transitionTimingFunction: MOVE,
                }}
              >
                <div className="min-h-0 overflow-hidden px-1.5">
                  <button
                    type="button"
                    onClick={() => addStep()}
                    className={`mb-1.5 flex h-8 w-full items-center gap-2.5 rounded-control px-2 text-left text-[13px] text-ink-2 transition-colors hover:bg-hover hover:text-ink ${focusRing} focus-visible:ring-inset`}
                  >
                    <span aria-hidden className="flex size-4 items-center justify-center">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                    </span>
                    Add step
                  </button>
                </div>
              </div>

              {/* footer */}
              <div className="flex h-12 items-center gap-1.5 border-t border-line pr-2.5 pl-3.5">
                <span className="flex-1 text-[12px] text-ink-3">
                  {status === "proposed" ? null
                    : status === "waiting" ? "Paused on step " + (states.indexOf("waiting") + 1)
                    : status === "stopped" ? `Stopped after ${doneCount} of ${steps.length}`
                    : status === "done" ? <>{summary} in <span className="font-mono tabular-nums">{clock(elapsed)}</span></>
                    : `Step ${states.indexOf("running") + 1} of ${steps.length}`}
                </span>
                {status === "proposed" && (
                  <>
                    <Button
                      variant="quiet" size="sm"
                                            onClick={() => (editing ? finishEditing() : setEditing(true))}
                      className={focusRing}
                    >
                      {editing ? "Finish editing" : "Edit"}
                    </Button>
                    <Button variant="primary" size="sm" onClick={start} className={focusRing}>
                      Run plan
                      <span aria-hidden className="text-[11px] opacity-60">⏎</span>
                    </Button>
                  </>
                )}
                {live && (
                  <Button
                    variant="quiet" size="sm"
                    onClick={() => dispatch({ type: "stop", at: Date.now() })}
                    className={focusRing}
                  >
                    <span className="size-2 rounded-[2px] bg-current" aria-hidden />
                    Stop
                  </Button>
                )}
                {(status === "stopped" || status === "done") && (
                  <Button
                    variant="quiet" size="sm"
                    onClick={() => {
                      setReopened(false);
                      dispatch({ type: "reset" });
                    }}
                    className={focusRing}
                  >
                    Start over
                  </Button>
                )}
              </div>
        </FaceFold>
      </div>
    </div>
  );
}
