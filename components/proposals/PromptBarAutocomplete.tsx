"use client";

import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";

/* ─────────────────────────────────────────────────────────
 * PROMPT BAR — AUTOCOMPLETE
 * A variant of Prompt Bar that finishes what you're typing.
 * A recognized start — "@pis", "#sup", "/sum" — shows the rest
 * as faint ghost text after the caret; Tab or → takes it, and
 * what it takes becomes an inline token. Click a token to swap
 * it for another or remove it; Backspace right after a token
 * removes it whole. When several things fit, the choices sit
 * under the text and ↑↓ glide between them.
 *
 * Model: the line is an array of text / token parts followed by
 * one real <input> holding only the phrase being typed, so the
 * browser owns the caret and the line wraps like text. Words
 * settle into the parts as you finish them; Backspace at the
 * start of the input pulls the last word back.
 *
 *     0ms   empty composer
 *   700ms   types "Ask @pis" → ghost "tachio sales" (Tab 900ms later)
 *  2600ms   types " to /sum" → ghost → becomes /summarize
 *  4800ms   types " the week in #s" → 3 choices, ↓ glides, Tab
 *  7600ms   opens the #shop-ops token → menu glides ↑ → #support-team
 * 10500ms   send → clears · ~11.5s loop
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

type Kind = "source" | "channel" | "command";
type Option = { id: string; kind: Kind; label: string; hint: string };

const OPTIONS: Option[] = [
  { id: "pistachio", kind: "source", label: "@Pistachio sales", hint: "Weekly sales, 14 shops" },
  { id: "mission", kind: "source", label: "@Mission shop", hint: "Scoop shop on 24th St" },
  { id: "freezer", kind: "source", label: "@Freezer logs", hint: "Temps, every 5 min" },
  { id: "flavors", kind: "source", label: "@Flavor records", hint: "26 makers, tags, links" },
  { id: "linear", kind: "source", label: "@Linear", hint: "Issues and projects" },
  { id: "support", kind: "channel", label: "#support-team", hint: "Slack · 18 people" },
  { id: "shop-ops", kind: "channel", label: "#shop-ops", hint: "Slack · 42 people" },
  { id: "summer", kind: "channel", label: "#summer-menu", hint: "Slack · 9 people" },
  { id: "flavor-lab", kind: "channel", label: "#flavor-lab", hint: "Slack · 6 people" },
  { id: "summarize", kind: "command", label: "/summarize", hint: "Digest the thread" },
  { id: "compare", kind: "command", label: "/compare", hint: "Flavor vs. last summer" },
  { id: "restock", kind: "command", label: "/restock", hint: "Build a reorder list" },
  { id: "draft-email", kind: "command", label: "/draft-email", hint: "Write a supplier email" },
];

const KIND_GLYPH: Record<Kind, React.ReactNode> = {
  source: <g><path d="M12 2 2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5M2 12l10 5 10-5" /></g>,
  channel: <path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18" />,
  command: <path d="m7 20 10-16" />,
};

/* A rule says when a phrase can be finished: what must come before it,
 * and which options it may become. */
type Rule = { after: RegExp; options: Option[]; min?: number };
const RULES: Rule[] = [{ after: /(^|\s)$/, options: OPTIONS }];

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

type Step = { wait: number; a: Action | "send" };
const typeOut = (text: string, first = 70): Step[] =>
  [...text].map((ch, i) => ({ wait: i === 0 ? first : 55 + ((i * 37) % 30), a: { t: "type", ch } }));

const SCRIPT: Step[] = [
  ...typeOut("Ask @pis", 700),
  { wait: 900, a: { t: "accept" } },
  ...typeOut("to /sum", 450),
  { wait: 800, a: { t: "accept" } },
  ...typeOut("the week in #s", 450),
  { wait: 700, a: { t: "move", dir: 1 } },
  { wait: 650, a: { t: "accept" } },
  { wait: 900, a: { t: "openMenuAt", n: 2 } },
  { wait: 600, a: { t: "menuMove", dir: -1 } },
  { wait: 650, a: { t: "menuPick" } },
  { wait: 1900, a: "send" },
  { wait: 900, a: { t: "reset" } },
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
  const base =
    "p-pba-chip mx-px my-[2px] inline-flex h-5 items-center gap-1 align-top text-[12px] leading-none transition-[background-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent";
  if (option.kind === "command") {
    return (
      <button
        ref={chipRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${option.label}, change or remove`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
        className={`${base} rounded-md px-1.5 font-mono ${open ? "bg-accent text-white" : "bg-accent-tint text-accent-ink hover:brightness-[0.97]"}`}
      >
        {option.label}
      </button>
    );
  }
  return (
    <button
      ref={chipRef}
      type="button"
      aria-haspopup="menu"
      aria-expanded={open}
      aria-label={`${option.label}, change or remove`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`${base} rounded-full py-px pr-1.5 pl-[3px] font-medium text-ink shadow-hairline ${open ? "bg-hover" : "bg-field hover:bg-hover"}`}
    >
      <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-inset text-ink-2">
        <Icon size={10} strokeWidth={2.2}>{KIND_GLYPH[option.kind]}</Icon>
      </span>
      {option.label.slice(1)}
    </button>
  );
}

/* ── component ───────────────────────────────────────────── */

export default function PromptBarAutocomplete(_props: { variant?: string }) {
  const [state, dispatch] = useReducer(reducer, EMPTY);
  const [auto, setAuto] = useState(true);
  const [focused, setFocused] = useState(false);
  const [caretEnd, setCaretEnd] = useState(true);
  const [inputW, setInputW] = useState(2);
  const [listBox, setListBox] = useState<{ top: number; height: number } | null>(null);
  const [menuBox, setMenuBox] = useState<{ top: number; height: number } | null>(null);
  const [menuPos, setMenuPos] = useState({ left: 0, top: 0 });
  const [sent, setSent] = useState<string | null>(null);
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
  const canSend = !empty;

  /* the input is exactly as wide as its text, so ghost text and the
   * rest of the line flow right after it */
  useLayoutEffect(() => {
    if (mirrorRef.current) setInputW(Math.ceil(mirrorRef.current.offsetWidth) + 2);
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

  /* token menu: anchor under its chip, clamped to the line */
  useLayoutEffect(() => {
    if (!state.menu || !lineRef.current) return;
    const chip = chipRefs.current.get(state.menu.key);
    if (!chip) return;
    const width = 208;
    setMenuPos({
      left: Math.max(0, Math.min(chip.offsetLeft, lineRef.current.offsetWidth - width)),
      top: chip.offsetTop - 6,
    });
  }, [state.menu, state.parts]);

  useLayoutEffect(() => {
    if (!state.menu) return;
    const row = menuRows.current[state.menu.active];
    if (row) setMenuBox({ top: row.offsetTop, height: row.offsetHeight });
  }, [state.menu]);

  /* a user opening a token menu gets focus in it, for ↑↓ / Enter / Esc */
  const menuKey = state.menu?.key;
  useEffect(() => {
    if (menuKey !== undefined && !auto) menuRef.current?.focus({ preventScroll: true });
  }, [menuKey, auto]);

  /* close the token menu on an outside press */
  useEffect(() => {
    if (menuKey === undefined) return;
    const close = (e: PointerEvent) => {
      const t = e.target as Element;
      if (!t.closest("[data-pba-menu]") && !t.closest(".p-pba-chip")) dispatch({ t: "closeMenu" });
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuKey]);

  const send = () => {
    const text = (partsText(state.parts) + state.value).trim();
    if (!text) return;
    setSent(text);
    dispatch({ t: "reset" });
  };
  const sendRef = useRef(send);
  sendRef.current = send;

  /* self-running script; any interaction hands it over */
  useEffect(() => {
    if (!auto) return;
    let i = 0;
    let t = 0;
    dispatch({ t: "reset" });
    setSent(null);
    const run = () => {
      const step = SCRIPT[i % SCRIPT.length];
      t = window.setTimeout(() => {
        if (step.a === "send") sendRef.current();
        else {
          if (step.a.t === "reset") setSent(null);
          dispatch(step.a);
        }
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
      send();
    }
  };

  const onMenuKey = (e: React.KeyboardEvent) => {
    if (!state.menu || !menuToken || menuToken.type !== "token") return;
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
      className="flex min-h-[340px] w-full max-w-105 flex-col justify-end pb-8"
      onPointerDownCapture={takeOver}
      onKeyDownCapture={takeOver}
    >
      <style>{`
        .p-pba-chip { animation: pop-in 200ms ${EASE} both; }
        .p-pba-caret { display:inline-block; width:1.5px; height:15px; margin:4px 0 0 -1px; vertical-align:top; background:var(--ink); border-radius:1px; animation: caret-blink 1s step-end infinite; }
        @media (prefers-reduced-motion: reduce) {
          .p-pba-chip { animation: fade-in 200ms ease both; }
          .p-pba-pop { animation: fade-in 150ms ease both !important; }
        }
      `}</style>

      {/* last sent message — a quiet echo so sending reads as done */}
      <div className="mb-3 flex min-h-[30px] justify-end">
        {sent && (
          <div
            key={sent}
            className="max-w-[85%] rounded-[14px] bg-inset px-3 py-1.5 text-[12.5px] leading-[18px] text-ink"
            style={{ animation: `fade-in 200ms ${EASE} both` }}
          >
            {sent}
          </div>
        )}
      </div>

      <div className="relative isolate flex flex-col gap-1.5 rounded-[14px] border border-line bg-surface p-1.5 shadow-card transition-[border-color] duration-150 focus-within:border-line-strong">
        {/* ── the line ── */}
        <div
          ref={lineRef}
          className="relative min-h-[48px] cursor-text px-1.5 py-[1px] text-[13px] leading-6 text-ink [overflow-wrap:anywhere]"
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
            aria-label="Prompt"
            role="combobox"
            aria-expanded={showList}
            aria-controls="p-pba-list"
            aria-autocomplete="inline"
            autoComplete="off"
            spellCheck={false}
            style={{ width: inputW }}
            className="inline-block h-6 max-w-full min-w-[2px] bg-transparent p-0 align-top text-[13px] leading-6 text-ink outline-none"
          />
          {auto && !focused && <span className="p-pba-caret" aria-hidden="true" />}
          {ghost && (
            <span aria-hidden="true" className="pointer-events-none whitespace-pre-wrap text-ink-3">
              {ghost}
            </span>
          )}
          {empty && (
            <span aria-hidden="true" className="pointer-events-none absolute top-[1px] left-1.5 text-ink-3">
              Ask anything — try @, # or /
            </span>
          )}
          <span ref={mirrorRef} aria-hidden="true" className="invisible absolute top-0 left-0 whitespace-pre text-[13px]">
            {state.value}
          </span>

          {/* ── token menu ── */}
          {state.menu && menuToken && menuToken.type === "token" && (
            <div
              ref={menuRef}
              data-pba-menu
              role="menu"
              tabIndex={-1}
              aria-label={`Change ${menuToken.option.label}`}
              onKeyDown={onMenuKey}
              className="p-pba-pop absolute z-20 w-52 rounded-[10px] bg-surface p-1 shadow-raised outline-none"
              style={{ left: menuPos.left, top: menuPos.top, translate: "0 -100%", animation: `pop-in 180ms ${EASE} both`, transformOrigin: "bottom left" }}
            >
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-1 rounded-[6px] bg-hover"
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
          )}
        </div>

        {/* ── choices under the text ── */}
        {showList && s && (
          <div
            id="p-pba-list"
            role="listbox"
            aria-label="Suggestions"
            className="p-pba-pop relative border-t border-line px-0 pt-1"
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
                  <Icon size={14}>{KIND_GLYPH[o.kind]}</Icon>
                </span>
                <span className="shrink-0 text-[12.5px] font-medium text-ink">
                  <span>{o.label.slice(0, s.typed.length)}</span>
                  <span className="text-ink-2">{o.label.slice(s.typed.length)}</span>
                </span>
                <span className="min-w-0 flex-1 truncate text-[12px] text-ink-3">{o.hint}</span>
                {i === state.active && (
                  <span className="shrink-0 text-[11px] text-ink-3">Tab</span>
                )}
              </button>
            ))}
          </div>
        )}

        {/* ── control row ── */}
        <div className="flex h-7 items-center gap-1">
          <button
            type="button"
            aria-label="Add a source"
            onClick={() => {
              const el = inputRef.current;
              const v = state.value;
              dispatch({ t: "input", value: v && !v.endsWith(" ") ? `${v} @` : `${v}@`, atEnd: true });
              el?.focus();
            }}
            className="flex size-7 shrink-0 items-center justify-center rounded-[8px] text-ink-3 transition-[background-color,color,transform,translate,scale] duration-150 hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-accent active:scale-[0.94]"
          >
            <Icon size={16} strokeWidth={2}><path d="M12 5v14M5 12h14" /></Icon>
          </button>
          <span className="flex-1 truncate px-1 text-[11.5px] text-ink-3">
            {showList ? "↑↓ to choose · Tab to take" : ghost ? "Tab or → to complete" : ""}
          </span>
          <button
            type="button"
            aria-label="Send"
            disabled={!canSend}
            onClick={send}
            className="flex size-7 shrink-0 items-center justify-center rounded-[8px] transition-[background-color,color,transform,translate,scale] duration-200 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent enabled:active:scale-[0.94]"
            style={{
              background: canSend ? "var(--ink)" : "var(--line-strong)",
              color: canSend ? "var(--surface)" : "var(--ink-2)",
            }}
          >
            <Icon size={16} strokeWidth={2.4}><path d="M12 19V5M5 12l7-7 7 7" /></Icon>
          </button>
        </div>
      </div>
    </div>
  );
}
