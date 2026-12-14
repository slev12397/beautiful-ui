"use client";

import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Switch } from "@/components/atoms/Switch";
import { ToolLogo, type ToolName } from "@/components/atoms/ToolLogo";

/* ─────────────────────────────────────────────────────────
 * AUTOMATION SENTENCE
 * Write an automation the way you'd say it. The sentence
 * finishes the parts it recognizes — a trigger after "When",
 * a filter after "mentioning", an action after a comma, a
 * #channel, an "every…" schedule — as faint ghost text; Tab
 * or → takes it and it becomes a tag: tinted by what it does,
 * led by the tool's real logo where it has one. A tag lands with
 * a short sheen, and its words roll over when you pick another.
 * "Turn on" becomes a switch once it's live.
 *
 *     0ms   empty sentence
 *   600ms   types "When a r" → ghost → trigger token (Tab)
 *  2700ms   " mentioning mel" → filter token
 *  4300ms   ", sum" → action token
 *  5600ms   " and post to #sh" → channel token
 *  7600ms   " every wee" → choices, then schedule token, "."
 *  9900ms   Turn on → switch on (fade 200ms)
 * 12500ms   clears · ~13s loop
 *
 * Any pointer or key hands the demo over.
 * ───────────────────────────────────────────────────────── */

const EASE = "cubic-bezier(0.23,1,0.32,1)";

function Icon({ children, size = 15, strokeWidth = 1.8 }: { children: React.ReactNode; size?: number; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

/* ── vocabulary ──────────────────────────────────────────── */

type Kind = "trigger" | "filter" | "action" | "channel" | "schedule";
type Option = { id: string; kind: Kind; label: string; hint: string; tool?: ToolName };

const OPTIONS: Option[] = [
  { id: "review", kind: "trigger", label: "a review lands in Google Reviews", hint: "Trigger", tool: "google" },
  { id: "ticket", kind: "trigger", label: "a ticket comes in on Zendesk", hint: "Trigger" },
  { id: "order", kind: "trigger", label: "an order ships on Stripe", hint: "Trigger", tool: "stripe" },
  { id: "freezer", kind: "trigger", label: "a freezer runs warm", hint: "Trigger" },
  { id: "melted", kind: "filter", label: "melted", hint: "Filter" },
  { id: "pistachio", kind: "filter", label: "pistachio", hint: "Filter" },
  { id: "late", kind: "filter", label: "late delivery", hint: "Filter" },
  { id: "sweet", kind: "filter", label: "too sweet", hint: "Filter" },
  { id: "summarize", kind: "action", label: "summarize it", hint: "Action" },
  { id: "reply", kind: "action", label: "draft a reply", hint: "Action" },
  { id: "issue", kind: "action", label: "open a Linear issue", hint: "Action", tool: "linear" },
  { id: "notion", kind: "action", label: "log it in Notion", hint: "Action", tool: "notion" },
  { id: "shop-ops", kind: "channel", label: "#shop-ops", hint: "Slack · 42 people", tool: "slack" },
  { id: "support", kind: "channel", label: "#support-team", hint: "Slack · 18 people", tool: "slack" },
  { id: "flavor-lab", kind: "channel", label: "#flavor-lab", hint: "Slack · 6 people", tool: "slack" },
  { id: "freezer-alerts", kind: "channel", label: "#freezer-alerts", hint: "Slack · 11 people", tool: "slack" },
  { id: "weekdays", kind: "schedule", label: "every weekday at 9 am", hint: "Monday to Friday" },
  { id: "daily", kind: "schedule", label: "every day at 8 am", hint: "Daily" },
  { id: "monday", kind: "schedule", label: "every Monday at 9 am", hint: "Weekly" },
  { id: "friday", kind: "schedule", label: "every Friday at 4 pm", hint: "Weekly" },
  { id: "now", kind: "schedule", label: "right away", hint: "As each one lands" },
];

const of = (kind: Kind) => OPTIONS.filter((o) => o.kind === kind);

const KIND_GLYPH: Record<Kind, React.ReactNode> = {
  trigger: <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />,
  filter: <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" />,
  action: <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />,
  channel: <path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18" />,
  schedule: <g><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></g>,
};

const KIND_NAME: Record<Kind, string> = {
  trigger: "Trigger",
  filter: "Filter",
  action: "Action",
  channel: "Channel",
  schedule: "Schedule",
};

/* Each kind has one hue, so a sentence can be read at a glance. The words
 * stay full ink; only the fill and the icon carry the colour. */
const KIND_HUE: Record<Kind, string> = {
  trigger: "var(--accent)",
  filter: "var(--orange)",
  action: "color-mix(in oklab, var(--accent) 50%, var(--red))",
  channel: "var(--ink-3)",
  schedule: "var(--green)",
};

/* A rule says when a phrase can be finished: what must come before it,
 * and which options it may become. */
type Rule = { after: RegExp; options: Option[]; min?: number };
const RULES: Rule[] = [
  { after: /\bwhen\s+$/i, options: of("trigger") },
  { after: /\bmentioning\s+$/i, options: of("filter") },
  { after: /,\s+$/, options: of("action") },
  { after: /(^|\s)$/, options: of("channel") },
  { after: /(^|\s)$/, options: of("schedule"), min: 3 },
];

/* ── autocomplete engine (self-contained; duplicated per file) ── */

type Part = { type: "text"; text: string } | { type: "token"; key: number; option: Option };
type Suggestion = { start: number; typed: string; options: Option[] };

const partsText = (parts: Part[]) => parts.map((p) => (p.type === "text" ? p.text : p.option.label)).join("");

/* The longest phrase at the end of `value` that some option starts with. */
function suggest(context: string, value: string): Suggestion | null {
  for (let start = 0; start < value.length; start++) {
    if (start > 0 && value[start - 1] !== " ") continue;
    const typed = value.slice(start);
    if (!typed.trim() || typed.startsWith(" ")) continue;
    const before = context + value.slice(0, start);
    const lower = typed.toLowerCase();
    for (const rule of RULES) {
      if (typed.length < (rule.min ?? 1) || !rule.after.test(before)) continue;
      const options = rule.options.filter((o) => o.label.toLowerCase().startsWith(lower));
      if (options.length) return { start, typed, options: options.slice(0, 5) };
    }
  }
  return null;
}

type State = {
  parts: Part[];
  value: string;
  active: number;
  dismissed: boolean;
  nextKey: number;
  menu: { key: number; active: number } | null;
  caret: { pos: number; n: number } | null;
};

type Action =
  | { t: "input"; value: string; atEnd: boolean }
  | { t: "type"; ch: string }
  | { t: "accept"; index?: number }
  | { t: "move"; dir: 1 | -1 }
  | { t: "setActive"; index: number }
  | { t: "backspace" }
  | { t: "dismiss" }
  | { t: "openMenu"; key: number }
  | { t: "openMenuAt"; n: number }
  | { t: "menuMove"; dir: 1 | -1 }
  | { t: "menuHover"; index: number }
  | { t: "menuPick" }
  | { t: "closeMenu" }
  | { t: "replace"; key: number; option: Option }
  | { t: "remove"; key: number }
  | { t: "reset" };

const EMPTY: State = { parts: [], value: "", active: 0, dismissed: false, nextKey: 1, menu: null, caret: null };

function appendText(parts: Part[], text: string): Part[] {
  if (!text) return parts;
  const last = parts[parts.length - 1];
  if (last?.type === "text") return [...parts.slice(0, -1), { type: "text", text: last.text + text }];
  return [...parts, { type: "text", text }];
}

const alternatives = (option: Option) => OPTIONS.filter((o) => o.kind === option.kind);

function input(state: State, raw: string, atEnd: boolean): State {
  let parts = state.parts;
  let next = raw;
  /* punctuation straight after a token takes the place of its auto space */
  const last = parts[parts.length - 1];
  const prev = parts[parts.length - 2];
  if (!state.value && /^[,.;:!?]/.test(next) && last?.type === "text" && last.text === " " && prev?.type === "token") {
    parts = parts.slice(0, -1);
  }
  if (!atEnd) return { ...state, parts, value: next, dismissed: false, active: 0 };
  /* settle finished words into the parts, keeping only the phrase that
   * could still be completed in the input */
  const s = suggest(partsText(parts), next);
  const cut = s ? s.start : next.lastIndexOf(" ") + 1;
  if (cut > 0) {
    parts = appendText(parts, next.slice(0, cut));
    next = next.slice(cut);
  }
  return { ...state, parts, value: next, dismissed: false, active: 0, menu: null };
}

function reducer(state: State, a: Action): State {
  const s = state.dismissed ? null : suggest(partsText(state.parts), state.value);
  switch (a.t) {
    case "input":
      return input(state, a.value, a.atEnd);
    case "type":
      return input(state, state.value + a.ch, true);
    case "accept": {
      if (!s) return state;
      const option = s.options[a.index ?? state.active] ?? s.options[0];
      let parts = appendText(state.parts, state.value.slice(0, s.start));
      parts = [...parts, { type: "token", key: state.nextKey, option }, { type: "text", text: " " }];
      return { ...state, parts, value: "", active: 0, nextKey: state.nextKey + 1, caret: { pos: 0, n: (state.caret?.n ?? 0) + 1 } };
    }
    case "move":
      if (!s) return state;
      return { ...state, active: (state.active + a.dir + s.options.length) % s.options.length };
    case "setActive":
      return { ...state, active: a.index };
    case "backspace": {
      const parts = [...state.parts];
      const last = parts.pop();
      if (!last) return state;
      if (last.type === "token") return { ...state, parts, menu: null };
      /* pull the last word back into the input, minus one character */
      const text = last.text.slice(0, -1);
      const cut = text.lastIndexOf(" ") + 1;
      const kept = text.slice(0, cut);
      const pulled = text.slice(cut);
      const nextParts = kept ? [...parts, { type: "text" as const, text: kept }] : parts;
      return {
        ...state,
        parts: nextParts,
        value: pulled + state.value,
        dismissed: false,
        caret: { pos: pulled.length, n: (state.caret?.n ?? 0) + 1 },
      };
    }
    case "dismiss":
      return { ...state, dismissed: true, menu: null };
    case "openMenu": {
      const token = state.parts.find((p) => p.type === "token" && p.key === a.key);
      if (!token || token.type !== "token") return state;
      if (state.menu?.key === a.key) return { ...state, menu: null };
      const active = Math.max(0, alternatives(token.option).findIndex((o) => o.id === token.option.id));
      return { ...state, menu: { key: a.key, active } };
    }
    case "openMenuAt": {
      const tokens = state.parts.filter((p) => p.type === "token");
      const token = tokens[a.n];
      return token && token.type === "token" ? reducer(state, { t: "openMenu", key: token.key }) : state;
    }
    case "menuMove": {
      if (!state.menu) return state;
      const token = state.parts.find((p) => p.type === "token" && p.key === state.menu!.key);
      if (!token || token.type !== "token") return state;
      const n = alternatives(token.option).length + 1; // + Remove
      return { ...state, menu: { ...state.menu, active: (state.menu.active + a.dir + n) % n } };
    }
    case "menuHover":
      return state.menu ? { ...state, menu: { ...state.menu, active: a.index } } : state;
    case "menuPick": {
      if (!state.menu) return state;
      const token = state.parts.find((p) => p.type === "token" && p.key === state.menu!.key);
      if (!token || token.type !== "token") return state;
      const option = alternatives(token.option)[state.menu.active];
      return option
        ? reducer(state, { t: "replace", key: token.key, option })
        : reducer(state, { t: "remove", key: token.key });
    }
    case "closeMenu":
      return { ...state, menu: null };
    case "replace":
      return {
        ...state,
        parts: state.parts.map((p) => (p.type === "token" && p.key === a.key ? { ...p, option: a.option } : p)),
        menu: null,
      };
    case "remove": {
      const i = state.parts.findIndex((p) => p.type === "token" && p.key === a.key);
      if (i < 0) return state;
      const parts = [...state.parts];
      parts.splice(i, 1);
      /* fold the neighbouring text back together, without a doubled space */
      const prev = parts[i - 1];
      const next = parts[i];
      if (prev?.type === "text" && next?.type === "text") {
        const joined = prev.text.endsWith(" ") && next.text.startsWith(" ") ? prev.text + next.text.slice(1) : prev.text + next.text;
        parts.splice(i - 1, 2, { type: "text", text: joined });
      }
      return { ...state, parts, menu: null };
    }
    case "reset":
      return { ...EMPTY, nextKey: state.nextKey };
  }
}


/* ── demo script ─────────────────────────────────────────── */

type Step = { wait: number; a: Action | "on" | "off" };
const typeOut = (text: string, first = 70): Step[] =>
  [...text].map((ch, i) => ({ wait: i === 0 ? first : 50 + ((i * 37) % 30), a: { t: "type", ch } }));

const SCRIPT: Step[] = [
  ...typeOut("When a r", 600),
  { wait: 900, a: { t: "accept" } },
  ...typeOut("mentioning mel", 350),
  { wait: 600, a: { t: "accept" } },
  ...typeOut(", sum", 300),
  { wait: 600, a: { t: "accept" } },
  ...typeOut("and post to #sh", 300),
  { wait: 600, a: { t: "accept" } },
  ...typeOut("every", 300),
  { wait: 650, a: { t: "type", ch: " " } },
  ...typeOut("wee", 120),
  { wait: 600, a: { t: "accept" } },
  { wait: 250, a: { t: "type", ch: "." } },
  { wait: 1100, a: "on" },
  { wait: 2600, a: "off" },
  { wait: 0, a: { t: "reset" } },
  { wait: 700, a: { t: "closeMenu" } },
];

/* ── token chip ──────────────────────────────────────────── */

function TokenChip({
  option,
  open,
  onClick,
  chipRef,
}: {
  option: Option;
  open: boolean;
  onClick: () => void;
  chipRef: (el: HTMLButtonElement | null) => void;
}) {
  return (
    <button
      ref={chipRef}
      type="button"
      aria-haspopup="menu"
      aria-expanded={open}
      aria-label={`${KIND_NAME[option.kind]}: ${option.label}. Change or remove`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      data-open={open || undefined}
      className="p-as-chip relative mx-0.5 my-[3px] inline-flex h-[26px] items-center gap-1.5 overflow-hidden rounded-chip pr-2 pl-1.5 align-top text-[13.5px] leading-none font-medium whitespace-nowrap text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
      style={{ "--hue": KIND_HUE[option.kind] } as React.CSSProperties}
    >
      <span className="flex size-4 shrink-0 items-center justify-center" style={{ color: "var(--hue)" }}>
        {option.tool ? (
          <ToolLogo tool={option.tool} size={14} />
        ) : (
          <Icon size={14} strokeWidth={2.2}>{KIND_GLYPH[option.kind]}</Icon>
        )}
      </span>
      <span key={option.id} className="p-as-words">{option.label}</span>
    </button>
  );
}

/* ── component ───────────────────────────────────────────── */

export default function AutomationSentence(_props: { variant?: string }) {
  const [state, dispatch] = useReducer(reducer, EMPTY);
  const [auto, setAuto] = useState(true);
  const [on, setOn] = useState<boolean | null>(null); // null = never turned on
  const [focused, setFocused] = useState(false);
  const [caretEnd, setCaretEnd] = useState(true);
  const [inputW, setInputW] = useState(2);
  const [listBox, setListBox] = useState<{ top: number; height: number } | null>(null);
  const [menuBox, setMenuBox] = useState<{ top: number; height: number } | null>(null);
  const [menuPos, setMenuPos] = useState({ left: 0, top: 0 });
  const lineRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mirrorRef = useRef<HTMLSpanElement>(null);
  const chipRefs = useRef(new Map<number, HTMLButtonElement>());
  const listRows = useRef<(HTMLButtonElement | null)[]>([]);
  const menuRows = useRef<(HTMLButtonElement | null)[]>([]);
  const menuRef = useRef<HTMLDivElement>(null);

  const s = state.dismissed ? null : suggest(partsText(state.parts), state.value);
  const live = focused || auto;
  const current = s?.options[state.active];
  const ghost =
    s && current && live && caretEnd && current.label.toLowerCase().startsWith(s.typed.toLowerCase())
      ? current.label.slice(s.typed.length)
      : "";
  const showList = !!s && s.options.length > 1 && live;
  const menuToken = state.menu ? state.parts.find((p) => p.type === "token" && p.key === state.menu!.key) : undefined;
  const menuOptions = menuToken && menuToken.type === "token" ? alternatives(menuToken.option) : [];
  const empty = state.parts.length === 0 && !state.value;

  /* what the sentence adds up to */
  const tokens = state.parts.flatMap((p) => (p.type === "token" ? [p.option] : []));
  const pick = (kind: Kind) => tokens.find((t) => t.kind === kind);
  const trigger = pick("trigger");
  const action = pick("action");
  const ready = !!trigger && !!action;

  useLayoutEffect(() => {
    if (mirrorRef.current) setInputW(mirrorRef.current.getBoundingClientRect().width + 1);
  }, [state.value]);

  useLayoutEffect(() => {
    const c = state.caret;
    const el = inputRef.current;
    if (!c || !el || document.activeElement !== el) return;
    el.setSelectionRange(c.pos, c.pos);
  }, [state.caret]);

  useLayoutEffect(() => {
    const row = listRows.current[state.active];
    if (showList && row) setListBox({ top: row.offsetTop, height: row.offsetHeight });
  }, [showList, state.active, s?.options.length, s?.typed]);

  useLayoutEffect(() => {
    if (!state.menu || !lineRef.current) return;
    const chip = chipRefs.current.get(state.menu.key);
    if (!chip) return;
    const width = 232;
    setMenuPos({
      left: Math.max(0, Math.min(chip.offsetLeft, lineRef.current.offsetWidth - width)),
      top: chip.offsetTop + chip.offsetHeight + 6,
    });
  }, [state.menu, state.parts]);

  useLayoutEffect(() => {
    if (!state.menu) return;
    const row = menuRows.current[state.menu.active];
    if (row) setMenuBox({ top: row.offsetTop, height: row.offsetHeight });
  }, [state.menu]);

  const menuKey = state.menu?.key;
  useEffect(() => {
    if (menuKey !== undefined && !auto) menuRef.current?.focus({ preventScroll: true });
  }, [menuKey, auto]);

  useEffect(() => {
    if (menuKey === undefined) return;
    const close = (e: PointerEvent) => {
      const t = e.target as Element;
      if (!t.closest("[data-as-menu]") && !t.closest(".p-as-chip")) dispatch({ t: "closeMenu" });
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuKey]);

  /* self-running script; any interaction hands it over */
  useEffect(() => {
    if (!auto) return;
    let i = 0;
    let t = 0;
    dispatch({ t: "reset" });
    setOn(null);
    const run = () => {
      const step = SCRIPT[i % SCRIPT.length];
      t = window.setTimeout(() => {
        if (step.a === "on") setOn(true);
        else if (step.a === "off") setOn(null);
        else dispatch(step.a);
        i++;
        run();
      }, step.wait);
    };
    run();
    return () => window.clearTimeout(t);
  }, [auto]);

  const takeOver = () => {
    if (auto) setAuto(false);
  };

  const syncCaret = () => {
    const el = inputRef.current;
    if (el) setCaretEnd(el.selectionStart === el.value.length && el.selectionEnd === el.value.length);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    if (e.nativeEvent.isComposing) return;
    if (showList && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      dispatch({ t: "move", dir: e.key === "ArrowDown" ? 1 : -1 });
      return;
    }
    if (s && (e.key === "Tab" || (e.key === "Enter" && showList))) {
      e.preventDefault();
      dispatch({ t: "accept" });
      return;
    }
    if (e.key === "ArrowRight" && ghost && el.selectionStart === el.value.length) {
      e.preventDefault();
      dispatch({ t: "accept" });
      return;
    }
    if (e.key === "Escape") {
      dispatch({ t: "dismiss" });
      return;
    }
    if (e.key === "Backspace" && el.selectionStart === 0 && el.selectionEnd === 0 && state.parts.length) {
      e.preventDefault();
      dispatch({ t: "backspace" });
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (ready && !on) setOn(true);
    }
  };

  const onMenuKey = (e: React.KeyboardEvent) => {
    if (!state.menu) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      dispatch({ t: "menuMove", dir: e.key === "ArrowDown" ? 1 : -1 });
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      dispatch({ t: "menuPick" });
      inputRef.current?.focus();
    } else if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      const chip = chipRefs.current.get(state.menu.key);
      dispatch({ t: "closeMenu" });
      chip?.focus();
    }
  };

  return (
    <div
      className="flex min-h-[340px] w-full max-w-[460px] flex-col justify-start pt-6"
      onPointerDownCapture={takeOver}
      onKeyDownCapture={takeOver}
    >
      <style>{`
        .p-as-chip {
          background: color-mix(in oklab, var(--hue) 14%, var(--surface));
          box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--hue) 20%, transparent);
          transition: background-color 120ms ease-out, box-shadow 120ms ease-out, scale 120ms ease-out;
          animation: pop-in 200ms ${EASE} both;
        }
        .p-as-chip:hover, .p-as-chip[data-open] {
          background: color-mix(in oklab, var(--hue) 22%, var(--surface));
          box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--hue) 36%, transparent);
        }
        .p-as-chip:active { scale: 0.98; }
        /* one pass of light as it lands */
        .p-as-chip::after {
          content: ""; position: absolute; inset: 0; pointer-events: none; opacity: 0;
          background: linear-gradient(100deg, transparent 30%, color-mix(in oklab, var(--hue) 34%, transparent) 50%, transparent 70%);
          animation: p-as-sheen 520ms ease-out 80ms;
        }
        @keyframes p-as-sheen { from { translate: -100% 0; opacity: 1; } to { translate: 100% 0; opacity: 1; } }
        .p-as-words { animation: p-as-words 220ms ${EASE} both; }
        @keyframes p-as-words { from { opacity: 0; translate: 0 5px; } to { opacity: 1; translate: 0 0; } }
        .p-as-caret { display:inline-block; width:1.5px; height:16px; margin:8px 0 0 -1px; vertical-align:top; background:var(--ink); border-radius:1px; animation: caret-blink 1s step-end infinite; }
        .p-as-fade { animation: fade-in 200ms ${EASE} both; }
        @media (prefers-reduced-motion: reduce) {
          .p-as-chip, .p-as-words { animation: fade-in 200ms ease both; }
          .p-as-chip::after { animation: none; }
          .p-as-pop { animation: fade-in 150ms ease both !important; }
        }
      `}</style>

      <div className="rounded-window bg-surface shadow-card">
        <div className="flex items-center gap-1.5 px-3.5 pt-3 text-[11.5px] font-medium text-ink-3">
          <Icon size={12} strokeWidth={2}>{KIND_GLYPH.trigger}</Icon>
          New automation
        </div>

        {/* ── the sentence ── */}
        <div
          ref={lineRef}
          className="relative min-h-[64px] cursor-text px-3.5 pt-1.5 pb-2 text-[14px] leading-8 text-ink [overflow-wrap:anywhere]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              e.preventDefault();
              const el = inputRef.current;
              el?.focus();
              el?.setSelectionRange(el.value.length, el.value.length);
            }
          }}
        >
          {state.parts.map((p, i) =>
            p.type === "text" ? (
              <span key={`t${i}`} className="whitespace-pre-wrap">{p.text}</span>
            ) : (
              <TokenChip
                key={p.key}
                option={p.option}
                open={state.menu?.key === p.key}
                chipRef={(el) => {
                  if (el) chipRefs.current.set(p.key, el);
                  else chipRefs.current.delete(p.key);
                }}
                onClick={() => dispatch({ t: "openMenu", key: p.key })}
              />
            ),
          )}
          {/* input + its fake caret share one inline box so the ghost text
              sits flush against what's typed */}
          <span className="relative inline-block align-top">
          <input
            ref={inputRef}
            value={state.value}
            onChange={(e) => {
              const el = e.currentTarget;
              dispatch({ t: "input", value: el.value, atEnd: el.selectionStart === el.value.length });
              setCaretEnd(el.selectionStart === el.value.length);
            }}
            onKeyDown={onKeyDown}
            onSelect={syncCaret}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            aria-label="Automation sentence"
            role="combobox"
            aria-expanded={showList}
            aria-controls="p-as-list"
            aria-autocomplete="inline"
            autoComplete="off"
            spellCheck={false}
            style={{ width: inputW }}
            className="inline-block h-8 max-w-full min-w-[2px] bg-transparent p-0 align-top text-[14px] leading-8 text-ink outline-none"
          />
          {auto && !focused && <span className="p-as-caret absolute top-0 right-0" aria-hidden="true" />}
          </span>
          {ghost && (
            <span aria-hidden="true" className="pointer-events-none -ml-px whitespace-pre-wrap text-ink-3">
              {ghost}
            </span>
          )}
          {empty && (
            <span aria-hidden="true" className="pointer-events-none absolute top-1.5 left-3.5 text-ink-3">
              When something happens, do something…
            </span>
          )}
          <span ref={mirrorRef} aria-hidden="true" className="invisible absolute top-0 left-0 whitespace-pre text-[14px]">
            {state.value}
          </span>

          {/* ── token picker ── */}
          {state.menu && menuToken && menuToken.type === "token" && (
            <div
              ref={menuRef}
              data-as-menu
              role="menu"
              tabIndex={-1}
              aria-label={`Change ${KIND_NAME[menuToken.option.kind].toLowerCase()}`}
              onKeyDown={onMenuKey}
              className="p-as-pop absolute z-20 w-58 rounded-[10px] bg-surface p-1 shadow-raised outline-none"
              style={{ left: menuPos.left, top: menuPos.top, animation: `pop-in 180ms ${EASE} both`, transformOrigin: "top left" }}
            >
              <div className="px-2 pt-1 pb-1 text-[11px] font-medium text-ink-3">{KIND_NAME[menuToken.option.kind]}</div>
              <div className="relative">
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 rounded-[6px] bg-hover"
                  style={{
                    top: menuBox?.top ?? 0,
                    height: menuBox?.height ?? 0,
                    opacity: menuBox ? 1 : 0,
                    transition: `top 220ms ${EASE}, height 220ms ${EASE}, opacity 150ms ease`,
                  }}
                />
                {menuOptions.map((o, i) => (
                  <button
                    key={o.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={o.id === menuToken.option.id}
                    tabIndex={-1}
                    ref={(el) => {
                      menuRows.current[i] = el;
                    }}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => dispatch({ t: "menuHover", index: i })}
                    onClick={() => {
                      dispatch({ t: "replace", key: menuToken.key, option: o });
                      inputRef.current?.focus();
                    }}
                    className="relative z-10 flex h-7.5 w-full items-center gap-2 rounded-[6px] px-2 text-left"
                  >
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">{o.label}</span>
                    <span className={`shrink-0 text-ink ${o.id === menuToken.option.id ? "" : "invisible"}`}>
                      <Icon size={13} strokeWidth={2.5}><path d="M20 6L9 17l-5-5" /></Icon>
                    </span>
                  </button>
                ))}
                <div className="mx-1 my-1 border-t border-line" />
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  ref={(el) => {
                    menuRows.current[menuOptions.length] = el;
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => dispatch({ t: "menuHover", index: menuOptions.length })}
                  onClick={() => {
                    dispatch({ t: "remove", key: menuToken.key });
                    inputRef.current?.focus();
                  }}
                  className="relative z-10 flex h-7.5 w-full items-center gap-2 rounded-[6px] px-2 text-left text-[12.5px] text-ink-2"
                >
                  <Icon size={12} strokeWidth={2.2}><path d="M18 6L6 18M6 6l12 12" /></Icon>
                  Remove
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── choices under the text ── */}
        {showList && s && (
          <div
            id="p-as-list"
            role="listbox"
            aria-label="Suggestions"
            className="p-as-pop relative mx-2 mb-2 border-t border-line pt-1"
            style={{ animation: `fade-in 160ms ${EASE} both` }}
          >
            <span
              aria-hidden
              className="pointer-events-none absolute inset-x-0 rounded-[8px] bg-hover"
              style={{
                top: listBox?.top ?? 0,
                height: listBox?.height ?? 0,
                opacity: listBox ? 1 : 0,
                transition: `top 220ms ${EASE}, height 220ms ${EASE}, opacity 150ms ease`,
              }}
            />
            {s.options.map((o, i) => (
              <button
                key={o.id}
                type="button"
                role="option"
                aria-selected={i === state.active}
                tabIndex={-1}
                ref={(el) => {
                  listRows.current[i] = el;
                }}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => dispatch({ t: "setActive", index: i })}
                onClick={() => {
                  dispatch({ t: "accept", index: i });
                  inputRef.current?.focus();
                }}
                className="relative z-10 flex h-8 w-full items-center gap-2.5 rounded-[8px] px-2 text-left"
              >
                <span className="flex size-5 shrink-0 items-center justify-center text-ink-2">
                  {o.tool ? <ToolLogo tool={o.tool} size={14} /> : <Icon size={14}>{KIND_GLYPH[o.kind]}</Icon>}
                </span>
                <span className="shrink-0 text-[12.5px] font-medium text-ink">
                  <span>{o.label.slice(0, s.typed.length)}</span>
                  <span className="text-ink-2">{o.label.slice(s.typed.length)}</span>
                </span>
                <span className="min-w-0 flex-1 truncate text-right text-[11.5px] text-ink-3">{o.hint}</span>
              </button>
            ))}
          </div>
        )}

        {/* ── readout + turn on ── */}
        <div className="flex min-h-[48px] items-center gap-3 border-t border-line px-3.5 py-2.5">
          <p aria-live="polite" className="min-w-0 flex-1 truncate text-[11.5px] text-ink-3">
            {on !== null ? null : ghost ? "Tab to complete" : empty ? "Start with “When…”" : null}
          </p>
          {on === null ? (
            <Button
              key="turn-on"
              variant="primary"
              size="sm"
              disabled={!ready}
              onClick={() => setOn(true)}
              className="p-as-fade focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Turn on
            </Button>
          ) : (
            <span key="switch" className="p-as-fade flex items-center gap-2 text-[12px] font-medium text-ink-2">
              <span className="flex items-center gap-1.5">
                <span className={`size-1.5 rounded-full transition-colors duration-200 ${on ? "bg-green" : "bg-line-strong"}`} />
                {on ? "On" : "Off"}
              </span>
              <Switch checked={on} onChange={setOn} label="Automation on" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
