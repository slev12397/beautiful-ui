"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/* ─────────────────────────────────────────────────────────
 * FILTER SENTENCE
 * Filter Table's tasks, filtered by sentences. Each filter
 * is one pill that reads "Status is To do": the field, an
 * operator you click to flip between "is" and "is not", and
 * the picked values. "Filter" opens a list of fields; picking
 * one swaps the button for the new pill with its values
 * already open, the menu growing from the field list as one
 * move. The pill eases to its new width as values change, and
 * the rows fold away live under a quiet count.
 *
 * STORYBOARD (demo loop, until the first touch or key)
 *    0ms  empty, "5 of 5 tasks"
 *  700ms  Filter opens its field list
 * 1700ms  Status picked: pill appears, values menu grows open
 * 2650ms  "To do", then "In Progress" ticked; pill widens
 * 3900ms  menu closes
 * 5100ms  Advisor picked, "Kumo Creamery" ticked
 * 7700ms  "is" flips to "is not"
 * 10.2s   cleared, loop
 *
 *  pill width  240ms ease-out-strong (measured)
 *  menu        160ms pop in · instant handover · 200ms grow
 *  rows        300ms fold + fade
 * ───────────────────────────────────────────────────────── */

const EASE = "cubic-bezier(0.23,1,0.32,1)";

type Status = "todo" | "progress" | "done";
type Row = { task: string; date: string; status: Status; owner: string };

const ROWS: Row[] = [
  { task: "Restock mango sorbet", date: "Dec 03", status: "todo", owner: "Mango Moon Gelato" },
  { task: "Churn black sesame", date: "Sep 22", status: "progress", owner: "Kumo Creamery" },
  { task: "Print summer menu", date: "Jan 02", status: "todo", owner: "Coral Coast Sorbet" },
  { task: "Taste-test batch 42", date: "Nov 08", status: "progress", owner: "Maple Orbit" },
  { task: "Order waffle cones", date: "Apr 14", status: "done", owner: "Aurora Scoops" },
];

const PILLS: Record<Status, { label: string; cls: string }> = {
  todo: { label: "To do", cls: "filter-status-todo" },
  progress: { label: "In Progress", cls: "filter-status-progress" },
  done: { label: "Completed", cls: "filter-status-done" },
};
const STATUS_BY_LABEL: Record<string, Status> = { "To do": "todo", "In Progress": "progress", Completed: "done" };

type Field = "status" | "owner" | "month";
const FIELD_ORDER: Field[] = ["status", "owner", "month"];
const FIELDS: Record<Field, { label: string; plural: string; options: string[]; of: (r: Row) => string }> = {
  status: { label: "Status", plural: "statuses", options: ["To do", "In Progress", "Completed"], of: (r) => PILLS[r.status].label },
  owner: {
    label: "Advisor",
    plural: "advisors",
    options: ["Mango Moon Gelato", "Kumo Creamery", "Coral Coast Sorbet", "Maple Orbit", "Aurora Scoops"],
    of: (r) => r.owner,
  },
  month: { label: "Month", plural: "months", options: ["Jan", "Apr", "Sep", "Nov", "Dec"], of: (r) => r.date.slice(0, 3) },
};

type Filter = { field: Field; negate: boolean; values: string[] };
type Open = Field | "add" | null;

const GRID = "grid grid-cols-[minmax(0,1.3fr)_minmax(0,0.6fr)_minmax(0,0.95fr)_minmax(0,0.9fr)]";
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-accent";

const reduced = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const STYLE = `
.p-filter-sentence-pop { animation: p-filter-sentence-pop 160ms ${EASE} both; transform-origin: top left; }
@keyframes p-filter-sentence-pop { from { opacity: 0; transform: translateY(-2px) scale(0.97); } }
.p-filter-sentence-fade { animation: p-filter-sentence-fade 200ms ${EASE} both; }
@keyframes p-filter-sentence-fade { from { opacity: 0; } }
.p-filter-sentence-x { opacity: 0; transition: opacity 150ms ease-out; }
.p-filter-sentence-tok:hover .p-filter-sentence-x,
.p-filter-sentence-tok:has(:focus-visible):not([data-returned]) .p-filter-sentence-x { opacity: 1; }
.p-filter-sentence-tok[data-open] .p-filter-sentence-x { opacity: 0; pointer-events: none; }
@media (pointer: coarse) { .p-filter-sentence-x { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  @keyframes p-filter-sentence-pop { from { opacity: 0; } }
}
`;

/* ── measured width: the pill eases to whatever its content needs ── */
function EaseWidth({ children, className }: { children: ReactNode; className: string }) {
  const inner = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.offsetWidth));
    ro.observe(el);
    // First size lands without a transition; only later changes ease.
    const frame = requestAnimationFrame(() => setReady(true));
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <span
      className={className}
      style={{ width: width ?? undefined, transition: ready ? `width 240ms ${EASE}` : "none" }}
    >
      <span ref={inner} className="inline-flex w-max items-center">
        {children}
      </span>
    </span>
  );
}

/* ── grows once from the add menu's height to its own, then lets go ── */
function GrowFrom({ from, children }: { from: number | null; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(from);

  useLayoutEffect(() => {
    const el = ref.current;
    if (from === null || !el) return;
    const frame = requestAnimationFrame(() => {
      const target = el.scrollHeight;
      setHeight(target === from ? null : target);
    });
    return () => cancelAnimationFrame(frame);
    // Only on appearing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={ref}
      onTransitionEnd={(e) => {
        if (e.target === ref.current) setHeight(null);
      }}
      style={
        height === null
          ? undefined
          : { height, overflow: "hidden", transition: `height 200ms ${EASE}` }
      }
    >
      {children}
    </div>
  );
}

/* ── a menu with one gliding highlight ── */
type Item = { key: string; label: ReactNode; checked?: boolean; onSelect: () => void };

function Menu({
  label,
  items,
  instant,
  growFrom,
  autoFocus,
  demoIndex,
  listRef,
  onClose,
}: {
  label: string;
  items: Item[];
  instant: boolean;
  growFrom: number | null;
  autoFocus: boolean;
  demoIndex: number | null;
  listRef?: React.RefObject<HTMLDivElement | null>;
  onClose: (returnFocus: boolean) => void;
}) {
  const rows = useRef<(HTMLButtonElement | null)[]>([]);
  const [hover, setHover] = useState<number | null>(null);
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  const index = demoIndex ?? hover;

  useEffect(() => {
    if (autoFocus) rows.current[0]?.focus({ preventScroll: true });
    // Only when the menu appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const row = index === null ? null : rows.current[index];
    if (row) setBox({ top: row.offsetTop, height: row.offsetHeight });
  }, [index]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = rows.current.findIndex((r) => r === document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = (at + step + items.length) % items.length;
      rows.current[next]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose(true);
    } else if (e.key === "Tab") {
      onClose(false);
    }
  };

  return (
    <div
      role="menu"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`absolute left-0 top-[calc(100%+6px)] z-30 w-[200px] rounded-card bg-surface p-1 shadow-overlay
        ${instant ? "" : "p-filter-sentence-pop"}`}
    >
      <GrowFrom from={growFrom}>
        <div ref={listRef} className="relative" onMouseLeave={() => setHover(null)}>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 rounded-[7px] bg-hover"
            style={{
              top: box?.top ?? 0,
              height: box?.height ?? 0,
              opacity: box && index !== null ? 1 : 0,
              transition: `top 220ms ${EASE}, height 220ms ${EASE}, opacity 150ms ease`,
            }}
          />
          {items.map((item, i) => (
            <button
              key={item.key}
              ref={(el) => {
                rows.current[i] = el;
              }}
              type="button"
              role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"}
              aria-checked={item.checked}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onClick={item.onSelect}
              className="relative flex h-8 w-full items-center gap-2 rounded-[7px] px-2 text-left text-[12.5px] text-ink outline-none"
            >
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.checked !== undefined && (
                <svg
                  viewBox="0 0 24 24"
                  className={`size-3.5 shrink-0 text-ink transition-opacity duration-150 ${item.checked ? "opacity-100" : "opacity-0"}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              )}
            </button>
          ))}
        </div>
      </GrowFrom>
    </div>
  );
}

/* ── one filter, as a sentence ── */
function Token({
  filter,
  open,
  instant,
  growFrom,
  returned,
  autoFocus,
  demoIndex,
  triggerRef,
  onToggleOpen,
  onFlip,
  onToggleValue,
  onClose,
  onRemove,
  onSettle,
}: {
  filter: Filter;
  open: boolean;
  instant: boolean;
  growFrom: number | null;
  returned: boolean;
  autoFocus: boolean;
  demoIndex: number | null;
  triggerRef: (el: HTMLButtonElement | null) => void;
  onToggleOpen: () => void;
  onFlip: () => void;
  onToggleValue: (v: string) => void;
  onClose: (returnFocus: boolean) => void;
  onRemove: () => void;
  /** Any key or leaving the pill: focus there is the user's again. */
  onSettle: () => void;
}) {
  const field = FIELDS[filter.field];
  const [flipped, setFlipped] = useState(false);
  const shown =
    filter.values.length > 2 ? `${filter.values.length} ${field.plural}` : filter.values.join(", ");

  return (
    <div
      className="p-filter-sentence-tok relative"
      data-open={open || undefined}
      data-returned={returned || undefined}
      onKeyDown={onSettle}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onSettle();
      }}
    >
      <EaseWidth className="relative inline-flex h-7 overflow-hidden rounded-control bg-surface align-top shadow-btn">
        <span className="flex h-7 items-center whitespace-nowrap p-0.5 text-[12.5px]">
          <span className="cursor-default pl-2 pr-1 text-ink" onClick={onToggleOpen}>
            {field.label}
          </span>
          <button
            type="button"
            onClick={() => {
              setFlipped(true);
              onFlip();
            }}
            aria-label={`${field.label} ${filter.negate ? "is not" : "is"}, switch to ${filter.negate ? "is" : "is not"}`}
            className={`h-6 rounded-chip px-1 text-ink-3 transition-colors duration-150 hover:bg-hover hover:text-ink-2 ${FOCUS} focus-visible:ring-inset`}
          >
            <span key={String(filter.negate)} className={flipped ? "p-filter-sentence-fade" : undefined}>
              {filter.negate ? "is not" : "is"}
            </span>
          </button>
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label={`${field.label} values: ${filter.values.join(", ") || "none"}`}
            onClick={onToggleOpen}
            className={`ml-0.5 flex h-6 items-center rounded-chip font-medium transition-colors duration-150 ${FOCUS} focus-visible:ring-inset
              ${filter.values.length ? "bg-accent-tint px-1.5 text-accent-ink" : "w-2"}`}
          >
            {shown}
          </button>
        </span>
        {/* Laid over the pill's end, so showing it moves nothing. */}
        <span
          className="p-filter-sentence-x pointer-events-none absolute inset-y-0.5 right-0.5 flex items-center rounded-r-[6px] pl-6"
          style={{ background: "linear-gradient(to right, transparent, var(--surface) 55%)" }}
        >
          <button
            type="button"
            aria-label={`Remove ${field.label.toLowerCase()} filter`}
            onClick={onRemove}
            className={`pointer-events-auto flex size-6 items-center justify-center rounded-chip text-ink-3 transition-colors duration-150 hover:bg-hover hover:text-ink ${FOCUS} focus-visible:ring-inset`}
          >
            <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M7 7l10 10M17 7L7 17" />
            </svg>
          </button>
        </span>
      </EaseWidth>
      {open && (
        <Menu
          label={`${field.label} values`}
          instant={instant}
          growFrom={growFrom}
          autoFocus={autoFocus}
          demoIndex={demoIndex}
          onClose={onClose}
          items={field.options.map((option) => ({
            key: option,
            checked: filter.values.includes(option),
            onSelect: () => onToggleValue(option),
            label:
              filter.field === "status" ? (
                <span
                  className={`inline-flex h-5 items-center rounded-[6px] border px-1.5 text-[12px] font-medium ${PILLS[STATUS_BY_LABEL[option]].cls}`}
                >
                  {option}
                </span>
              ) : (
                option
              ),
          }))}
        />
      )}
    </div>
  );
}

export default function FilterSentence(_props: { variant?: string }) {
  const [filters, setFilters] = useState<Filter[]>([]);
  const [open, setOpen] = useState<Open>(null);
  const [handed, setHanded] = useState<{ field: Field; from: number } | null>(null);
  const [returned, setReturned] = useState<Field | null>(null);
  const [auto, setAuto] = useState(true);
  const [demoHover, setDemoHover] = useState<{ menu: Open; index: number } | null>(null);

  const barRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const addListRef = useRef<HTMLDivElement>(null);
  const triggers = useRef<Partial<Record<Field, HTMLButtonElement | null>>>({});

  const used = new Set(filters.map((f) => f.field));
  const unused = FIELD_ORDER.filter((f) => !used.has(f));

  /* ── actions ── */
  const pick = (field: Field) => {
    const from = reduced() ? null : (addListRef.current?.offsetHeight ?? null);
    setFilters((fs) => (fs.some((f) => f.field === field) ? fs : [...fs, { field, negate: false, values: [] }]));
    setHanded(from === null ? null : { field, from });
    setOpen(field);
  };
  const toggleValue = (field: Field, value: string) =>
    setFilters((fs) =>
      fs.map((f) =>
        f.field !== field
          ? f
          : { ...f, values: f.values.includes(value) ? f.values.filter((v) => v !== value) : [...f.values, value] },
      ),
    );
  const flip = (field: Field) =>
    setFilters((fs) => fs.map((f) => (f.field === field ? { ...f, negate: !f.negate } : f)));
  const remove = (field: Field) => {
    setFilters((fs) => fs.filter((f) => f.field !== field));
    if (open === field) setOpen(null);
    requestAnimationFrame(() => addRef.current?.focus({ preventScroll: true }));
  };
  const close = (returnFocus: boolean) => {
    const was = open;
    setOpen(null);
    setHanded(null);
    setDemoHover(null);
    if (was === null) return;
    if (was === "add") {
      if (returnFocus) addRef.current?.focus({ preventScroll: true });
      return;
    }
    // Closed with nothing picked: it was never a filter.
    const empty = filters.find((f) => f.field === was)?.values.length === 0;
    if (empty) {
      setFilters((fs) => fs.filter((f) => f.field !== was));
      if (returnFocus) requestAnimationFrame(() => addRef.current?.focus({ preventScroll: true }));
    } else if (returnFocus) {
      // Focus comes home to the pill, but that alone shouldn't summon the ×.
      setReturned(was);
      triggers.current[was]?.focus({ preventScroll: true });
    }
  };
  const clear = () => {
    setFilters([]);
    setOpen(null);
    setHanded(null);
  };

  /* outside click closes whatever is open */
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (open === null) return;
    const onDown = (e: PointerEvent) => {
      if (!barRef.current?.contains(e.target as Node)) closeRef.current(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  /* ── demo: a scripted run until the first touch or key ── */
  const api = useRef({ pick, toggleValue, flip, close, clear, setOpen, setDemoHover });
  api.current = { pick, toggleValue, flip, close, clear, setOpen, setDemoHover };
  useEffect(() => {
    if (!auto) return;
    const a = () => api.current;
    const script: [number, () => void][] = [
      [700, () => a().setOpen("add")],
      [500, () => a().setDemoHover({ menu: "add", index: 0 })],
      [500, () => { a().setDemoHover(null); a().pick("status"); }],
      [500, () => a().setDemoHover({ menu: "status", index: 0 })],
      [350, () => a().toggleValue("status", "To do")],
      [450, () => a().setDemoHover({ menu: "status", index: 1 })],
      [350, () => a().toggleValue("status", "In Progress")],
      [700, () => a().close(false)],
      [700, () => a().setOpen("add")],
      [500, () => a().setDemoHover({ menu: "add", index: 0 })],
      [500, () => { a().setDemoHover(null); a().pick("owner"); }],
      [500, () => a().setDemoHover({ menu: "owner", index: 1 })],
      [350, () => a().toggleValue("owner", "Kumo Creamery")],
      [700, () => a().close(false)],
      [900, () => a().flip("owner")],
      [2500, () => a().clear()],
    ];
    const timers: number[] = [];
    let at = 0;
    const run = () => {
      at = 0;
      script.forEach(([delay, fn]) => {
        at += delay;
        timers.push(window.setTimeout(fn, at));
      });
      timers.push(window.setTimeout(run, at + 1000));
    };
    run();
    return () => timers.forEach(clearTimeout);
  }, [auto]);

  const takeOver = () => {
    if (!auto) return;
    setAuto(false);
    setDemoHover(null);
  };

  /* ── rows ── */
  const matches = (row: Row) =>
    filters.every((f) => f.values.length === 0 || f.values.includes(FIELDS[f.field].of(row)) !== f.negate);
  const count = ROWS.filter(matches).length;

  return (
    <div className="w-full max-w-105" onPointerDownCapture={takeOver} onKeyDownCapture={takeOver}>
      <style>{STYLE}</style>

      {/* filter sentences */}
      <div ref={barRef} className="mb-2 flex min-h-7 flex-wrap items-center gap-1.5">
        {filters.map((f) => (
          <Token
            key={f.field}
            filter={f}
            open={open === f.field}
            instant={handed?.field === f.field}
            growFrom={handed?.field === f.field ? handed.from : null}
            returned={returned === f.field}
            autoFocus={!auto}
            demoIndex={demoHover?.menu === f.field ? demoHover.index : null}
            triggerRef={(el) => {
              triggers.current[f.field] = el;
            }}
            onToggleOpen={() => {
              if (open === f.field) return close(false);
              setHanded(null);
              setOpen(f.field);
            }}
            onFlip={() => flip(f.field)}
            onToggleValue={(v) => toggleValue(f.field, v)}
            onClose={close}
            onRemove={() => remove(f.field)}
            onSettle={() => {
              if (returned === f.field) setReturned(null);
            }}
          />
        ))}
        {unused.length > 0 && (
          <div className="relative">
            <button
              ref={addRef}
              type="button"
              aria-haspopup="menu"
              aria-expanded={open === "add"}
              onClick={() => (open === "add" ? close(false) : setOpen("add"))}
              className={`flex h-7 items-center gap-1 rounded-control px-2 text-[12.5px] text-ink-2 transition-colors duration-150 hover:bg-hover hover:text-ink
                ${open === "add" ? "bg-hover text-ink" : ""} ${FOCUS}`}
            >
              <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M12 5v14M5 12h14" />
              </svg>
              Filter
            </button>
            {open === "add" && (
              <Menu
                label="Filter by"
                instant={false}
                growFrom={null}
                autoFocus={!auto}
                demoIndex={demoHover?.menu === "add" ? demoHover.index : null}
                listRef={addListRef}
                onClose={close}
                items={unused.map((field) => ({ key: field, label: FIELDS[field].label, onSelect: () => pick(field) }))}
              />
            )}
          </div>
        )}
      </div>

      {/* table — Filter Table's, unchanged */}
      <div
        aria-label="Scrollable task table"
        className="overflow-x-auto rounded-card bg-surface shadow-card"
        role="region"
        tabIndex={0}
        style={{ scrollbarWidth: "none" }}
      >
        <div className="min-w-[420px]">
          <div className={`${GRID} border-b border-[var(--grid-line)] text-[12.5px] font-medium text-ink-2`}>
            <span className="border-r border-[var(--grid-line)] px-3 py-2">Task name</span>
            <span className="border-r border-[var(--grid-line)] px-3 py-2">Date</span>
            <span className="border-r border-[var(--grid-line)] px-3 py-2">Status</span>
            <span className="px-3 py-2">Advisor</span>
          </div>
          {ROWS.map((row) => {
            const shown = matches(row);
            const pill = PILLS[row.status];
            return (
              <div
                key={row.task}
                aria-hidden={!shown}
                className="grid transition-[grid-template-rows,opacity] duration-300 motion-reduce:transition-opacity"
                style={{ gridTemplateRows: shown ? "1fr" : "0fr", opacity: shown ? 1 : 0, transitionTimingFunction: EASE }}
              >
                <div className="overflow-hidden">
                  <div className={`${GRID} border-b border-[var(--grid-line)] text-[13px] transition-colors duration-100 hover:bg-hover`}>
                    <span className="flex min-w-0 items-center border-r border-[var(--grid-line)] px-3 py-2">
                      <span className="truncate font-medium text-ink">{row.task}</span>
                    </span>
                    <span className="flex items-center whitespace-nowrap border-r border-[var(--grid-line)] px-3 py-2 text-ink-2 tabular-nums">
                      {row.date}
                    </span>
                    <span className="flex items-center border-r border-[var(--grid-line)] px-3 py-2">
                      <span
                        className={`inline-flex h-[23px] shrink-0 items-center whitespace-nowrap rounded-[8px] border px-[7px] text-[13px] font-medium ${pill.cls}`}
                      >
                        {pill.label}
                      </span>
                    </span>
                    <span className="flex min-w-0 items-center px-3 py-2 text-ink-2">
                      <span className="truncate">{row.owner}</span>
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* quiet count */}
      <div className="mt-2 flex h-5 items-center justify-between px-1 text-[11.5px] text-ink-3">
        <span aria-live="polite">
          <span className="font-mono tabular-nums">{count}</span> of{" "}
          <span className="font-mono tabular-nums">{ROWS.length}</span> tasks
        </span>
        {filters.length > 0 && (
          <button
            type="button"
            onClick={() => {
              clear();
              requestAnimationFrame(() => addRef.current?.focus({ preventScroll: true }));
            }}
            className={`p-filter-sentence-fade rounded-chip px-1 text-ink-2 underline-offset-2 transition-colors duration-150 hover:text-ink hover:underline ${FOCUS}`}
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
