"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* ─────────────────────────────────────────────────────────
 * PROMPT BAR — DICTATION
 * A variant of Prompt Bar with a full listening state. Press
 * the mic and the control row becomes a listening row: a live
 * waveform that pops out of the mic bar by bar, a m:ss timer,
 * Cancel and Done. Words land in the input as they're heard —
 * settled words in ink, the still-uncertain tail in ink-3,
 * each fading in and firming up as more arrive. Done keeps the
 * text in the draft; Cancel puts the draft back as it was.
 * Enter finishes, Esc cancels.
 *
 * The speech is simulated behind a recognizer-shaped interface
 * (start / stop / cancel, onPartial / onFinal, level()). A real
 * Web Speech API hook only has to fill the same `Recognizer`
 * shape: feed `onPartial(final, interim)` from `onresult`,
 * `onFinal(text)` on stop, and `level()` from an AnalyserNode.
 *
 *     0ms   idle, empty draft
 *   900ms   mic → row swaps; bars pop out of the mic (280ms)
 *  1500ms   first word fades in (≈ 1 word / 300ms, 2 stay unsure)
 *  5100ms   Done → bars retract (120ms), text stays in the draft
 *  6500ms   mic again → a second sentence starts to arrive
 *  8400ms   Cancel → the draft is restored to the first sentence
 * 10000ms   send → clears · ~11s loop
 *
 * Any pointer or key hands the demo over. Reduced motion:
 * static bars, no pop; words still fade.
 * ───────────────────────────────────────────────────────── */

const EASE = "cubic-bezier(0.23,1,0.32,1)";

function Icon({ children, size = 15, strokeWidth = 1.8 }: { children: React.ReactNode; size?: number; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const MODELS = ["Vanilla 1", "Sprinkles 5", "Freezer Burn 0.4"];

/* ── recognizer ──────────────────────────────────────────── */

type RecognizerHandlers = {
  /** words it is sure of, and words it is still working out */
  onPartial: (final: string, interim: string) => void;
  /** everything heard, delivered once on stop() */
  onFinal: (text: string) => void;
};

type Recognizer = {
  start: () => void;
  /** stop listening and deliver what was heard through onFinal */
  stop: () => void;
  /** stop listening and throw away what was heard */
  cancel: () => void;
  /** the voice's level right now, 0–1; read it per frame */
  level: () => number;
};

const SAMPLES = [
  "Compare pistachio weekends to last summer at the Mission shop",
  "and flag any freezer that ran warm overnight",
  "Draft a restock note for the Valencia scoop shop",
];
const WORD_MS = 230;
const WORD_JITTER = 140;
/* the newest words stay unsure until this many more have arrived */
const UNSURE = 2;
const SETTLE_MS = 450;

function joinSpoken(before: string, after: string) {
  if (!before || !after) return before + after;
  return /\s$/.test(before) ? before + after : `${before} ${after}`;
}

/* speech, roughly: syllables inside phrases, with pauses between */
function speechLevel(t: number) {
  const syllable = Math.abs(Math.sin(t * 6.1) * Math.sin(t * 1.9 + 0.7));
  const phrase = Math.sin(t * 0.9 + 0.4) > -0.55 ? 1 : 0.1;
  return Math.min(1, 0.06 + syllable * phrase * (0.5 + Math.random() * 0.5));
}

/* Stand-in for a speech recognizer: plays a sample sentence a word at a
 * time at the pace of speech. Swap for a Web Speech API–backed version. */
function createSimulatedRecognizer(handlers: { current: RecognizerHandlers }): Recognizer {
  let sample = 0;
  let timer = 0;
  let speaking = false;
  let began = 0;
  let heard = { final: "", interim: "" };

  const show = (final: string, interim: string) => {
    heard = { final, interim };
    handlers.current.onPartial(final, interim);
  };
  const halt = () => {
    window.clearTimeout(timer);
    speaking = false;
  };

  return {
    start() {
      halt();
      const words = SAMPLES[sample++ % SAMPLES.length].split(" ");
      let said = 0;
      show("", "");
      began = performance.now();
      speaking = true;
      const next = (delay: number) => {
        timer = window.setTimeout(() => {
          said++;
          const sure = Math.max(0, said - UNSURE);
          show(words.slice(0, sure).join(" "), words.slice(sure, said).join(" "));
          if (said < words.length) return next(WORD_MS + Math.random() * WORD_JITTER);
          timer = window.setTimeout(() => {
            speaking = false;
            show(words.join(" "), "");
          }, SETTLE_MS);
        }, delay);
      };
      next(600); // a breath before the first word
    },
    stop() {
      halt();
      handlers.current.onFinal(joinSpoken(heard.final, heard.interim));
    },
    cancel() {
      halt();
      heard = { final: "", interim: "" };
    },
    level() {
      return speaking
        ? speechLevel((performance.now() - began) / 1000)
        : 0.02 + Math.random() * 0.03; // room noise: just above rest
    },
  };
}

function useRecognizer(handlers: RecognizerHandlers): Recognizer {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const ref = useRef<Recognizer | null>(null);
  if (!ref.current) ref.current = createSimulatedRecognizer(handlersRef);
  useEffect(() => () => ref.current?.cancel(), []);
  return ref.current;
}

/* ── waveform ────────────────────────────────────────────── */

const BARS = 20;
const BAR = 3;
const PITCH = 6;
const ROW = 20;
const WAVE_W = BARS * PITCH - (PITCH - BAR);
const FOLLOW = 0.3; // each frame a bar closes this much of the gap to its level
const TAPER = 0.26; // how much of each end sinks to dots
const SAMPLE_MS = 70;
const OPEN_MS = 280;
const CLOSE_MS = 120;
const SWEEP = 0.45;
const HOP = 0.6;

function openAt(o: { from: number; to: number; at: number }, now: number) {
  const span = o.to > o.from ? OPEN_MS : CLOSE_MS;
  const t = Math.min(1, Math.max(0, (now - o.at) / span));
  const eased = o.to > o.from ? 1 - (1 - t) ** 3 : 1 - (1 - t) ** 2;
  return o.from + (o.to - o.from) * eased;
}

/* Newest bar on the right (the mic's side), drifting left. Bars ease
 * toward the level, sink to dots toward either end, and arrive out of
 * the mic one after another — then go back into it, quicker. */
function Wave({ level, open }: { level: () => number; open: boolean }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const opening = useRef({ from: 0, to: 1, at: 0 });
  const count = BARS + 1;

  useEffect(() => {
    const o = opening.current;
    const target = open ? 1 : 0;
    if (o.to === target) return;
    const now = performance.now();
    o.from = openAt(o, now);
    o.to = target;
    o.at = now;
  }, [open]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const lines = Array.from(svg.querySelectorAll("line"));
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const place = (i: number, x: number, taper: number, height: number) => {
      const half = (height * taper * (ROW - BAR)) / 2;
      const line = lines[i];
      line.setAttribute("stroke-width", String(BAR * taper));
      line.setAttribute("x1", String(x));
      line.setAttribute("x2", String(x));
      line.setAttribute("y1", String(ROW / 2 - half));
      line.setAttribute("y2", String(ROW / 2 + half));
    };
    const edgeAt = (x: number) => {
      const e = Math.min(1, Math.max(0, (Math.min(x, WAVE_W - x) - BAR / 2) / (WAVE_W * TAPER - BAR / 2)));
      return e * e * (3 - 2 * e);
    };

    /* reduced motion: one static, tapered row — no drift, no pop */
    if (still) {
      for (let i = 0; i < count; i++) {
        const x = BAR / 2 + (i - 1) * PITCH;
        place(i, x, edgeAt(x), 0.25 + 0.2 * Math.abs(Math.sin(i * 1.7)));
      }
      return;
    }

    opening.current.at = performance.now();
    const target = new Array<number>(count).fill(0);
    const shown = new Array<number>(count).fill(0);
    let last = performance.now();
    let frame = 0;

    const draw = (now: number) => {
      if (now - last > 500) last = now - SAMPLE_MS; // hidden tab: don't catch up
      while (now - last >= SAMPLE_MS) {
        target.shift();
        target.push(level());
        shown.shift();
        shown.push(0);
        last += SAMPLE_MS;
      }
      const slide = (now - last) / SAMPLE_MS;
      const openness = openAt(opening.current, now);
      for (let i = 0; i < count; i++) {
        shown[i] += (target[i] - shown[i]) * FOLLOW;
        const x = BAR / 2 + (i - slide) * PITCH - PITCH;
        const from = (WAVE_W - x) / WAVE_W; // 0 at the mic, 1 at the far end
        const arrive = Math.min(1, Math.max(0, (openness * (1 + SWEEP) - from) / SWEEP));
        const arrived = arrive * arrive * (3 - 2 * arrive);
        const hop = HOP * Math.sin(Math.PI * arrived);
        place(i, x, edgeAt(x) * arrived, Math.max(shown[i], hop));
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [level, count]);

  return (
    <svg ref={svgRef} aria-hidden="true" width={WAVE_W} height={ROW} viewBox={`0 0 ${WAVE_W} ${ROW}`} className="shrink-0">
      {Array.from({ length: count }, (_, i) => (
        <line key={i} x1={0} x2={0} y1={ROW / 2} y2={ROW / 2} stroke="currentColor" strokeWidth={0} strokeLinecap="round" />
      ))}
    </svg>
  );
}

function Timer({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const t = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <span className="font-mono text-[11.5px] tabular-nums text-ink-3">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
    </span>
  );
}

/* ── component ───────────────────────────────────────────── */

type Phase = "idle" | "listening" | "closing";

export default function PromptBarDictation(_props: { variant?: string }) {
  const [draft, setDraft] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [heard, setHeard] = useState({ final: "", interim: "" });
  const [startedAt, setStartedAt] = useState(0);
  const [model, setModel] = useState(0);
  const [auto, setAuto] = useState(true);
  const [status, setStatus] = useState("");
  const before = useRef("");
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef(0);

  const recognizer = useRecognizer({
    onPartial: (final, interim) => setHeard({ final, interim }),
    onFinal: (text) => setDraft(joinSpoken(before.current, text)),
  });
  const level = useCallback(() => recognizer.level(), [recognizer]);

  const close = () => {
    setPhase("closing");
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setPhase("idle"), CLOSE_MS + 20);
  };

  const start = () => {
    window.clearTimeout(closeTimer.current);
    before.current = draftRef.current;
    setHeard({ final: "", interim: "" });
    setStartedAt(performance.now());
    setPhase("listening");
    setStatus("Listening");
    recognizer.start();
  };

  const finish = () => {
    recognizer.stop();
    setStatus("Dictation added to the message");
    close();
  };

  const cancel = () => {
    recognizer.cancel();
    setDraft(before.current);
    setStatus("Dictation discarded");
    close();
  };

  const send = () => {
    if (!draft.trim()) return;
    setDraft("");
  };

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  /* a user who starts listening gets focus on Done, so Enter / Esc work */
  useEffect(() => {
    if (phase === "listening" && !auto) doneRef.current?.focus({ preventScroll: true });
  }, [phase, auto]);

  /* self-running loop: dictate, keep it; dictate again, cancel; send */
  const act = useRef({ start, finish, cancel, send });
  act.current = { start, finish, cancel, send };
  useEffect(() => {
    if (!auto) return;
    const script: [number, () => void][] = [
      [900, () => act.current.start()],
      [4200, () => act.current.finish()],
      [1400, () => act.current.start()],
      [1900, () => act.current.cancel()],
      [1600, () => act.current.send()],
      [900, () => {}],
    ];
    let i = 0;
    let t = 0;
    const run = () => {
      const [wait, fn] = script[i % script.length];
      t = window.setTimeout(() => {
        fn();
        i++;
        run();
      }, wait);
    };
    setDraft("");
    run();
    return () => window.clearTimeout(t);
  }, [auto]);

  const takeOver = () => {
    if (auto) setAuto(false);
  };

  const listening = phase === "listening";
  const rowListening = phase !== "idle";
  const canSend = draft.trim().length > 0;
  const words = [
    ...heard.final.split(/\s+/).filter(Boolean).map((w) => ({ w, sure: true })),
    ...heard.interim.split(/\s+/).filter(Boolean).map((w) => ({ w, sure: false })),
  ];

  return (
    <div
      className="flex min-h-[300px] w-full max-w-105 flex-col justify-end pb-8"
      onPointerDownCapture={takeOver}
      onKeyDownCapture={takeOver}
      onKeyDown={(event) => {
        if (!listening) return;
        if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        } else if (event.key === "Enter") {
          event.preventDefault();
          finish();
        }
      }}
    >
      <style>{`
        .p-pbd-word { animation: fade-in 260ms ${EASE} both; transition: color 220ms ease; }
        .p-pbd-row { animation: fade-in 180ms ${EASE} both; }
      `}</style>
      <span role="status" className="sr-only">{status}</span>

      <div className="relative isolate flex flex-col gap-1.5 overflow-hidden rounded-[14px] border border-line bg-surface p-1.5 shadow-card transition-[border-color] duration-150 focus-within:border-line-strong">
        {/* ── input / live transcript ── */}
        {listening ? (
          <div
            aria-hidden="true"
            className="min-h-[46px] w-full px-1.5 py-[5px] text-[13px] leading-[18px] text-ink [overflow-wrap:anywhere]"
          >
            {before.current}
            {before.current && words.length > 0 && !/\s$/.test(before.current) ? " " : ""}
            {words.map(({ w, sure }, i) => (
              <span key={i}>
                {i > 0 && " "}
                <span className={`p-pbd-word ${sure ? "text-ink" : "text-ink-3"}`}>{w}</span>
              </span>
            ))}
            {!before.current && words.length === 0 && <span className="text-ink-3">Listening…</span>}
          </div>
        ) : (
          <textarea
            ref={inputRef}
            rows={2}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send();
              }
            }}
            placeholder="Write a message…"
            aria-label="Prompt"
            className="min-h-[46px] w-full resize-none bg-transparent px-1.5 py-[5px] text-[13px] leading-[18px] text-ink outline-none [overflow-wrap:anywhere] placeholder:text-ink-3"
          />
        )}

        {/* ── control row ↔ listening row ── */}
        {rowListening ? (
          <div className="flex h-7 items-center gap-1" aria-label="Dictation" role="group">
            <button
              type="button"
              aria-label="Cancel dictation"
              onClick={cancel}
              className="p-pbd-row flex size-7 shrink-0 items-center justify-center rounded-[8px] text-ink-3 transition-[background-color,color,transform,translate,scale,opacity] duration-150 hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-accent active:scale-[0.94]"
              style={{ opacity: listening ? 1 : 0 }}
            >
              <Icon size={14} strokeWidth={2.2}><path d="M18 6L6 18M6 6l12 12" /></Icon>
            </button>
            <span className="flex-1" />
            <span className="p-pbd-row mr-1.5 transition-opacity duration-100" style={{ opacity: listening ? 1 : 0 }}>
              <Timer since={startedAt} />
            </span>
            <span className="mr-1.5 flex items-center text-ink-2">
              <Wave level={level} open={listening} />
            </span>
            <button
              ref={doneRef}
              type="button"
              aria-label="Finish dictation"
              onClick={finish}
              className="flex size-7 shrink-0 items-center justify-center rounded-[8px] bg-ink text-surface transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent active:scale-[0.94]"
            >
              <Icon size={14} strokeWidth={2.4}><path d="M20 6L9 17l-5-5" /></Icon>
            </button>
          </div>
        ) : (
          <div className="p-pbd-row flex h-7 items-center gap-1">
            <button
              type="button"
              aria-label={`Model: ${MODELS[model]}. Switch model`}
              onClick={() => setModel((m) => (m + 1) % MODELS.length)}
              className="flex h-7 shrink-0 items-center gap-1 rounded-[8px] px-1.5 text-[12px] font-medium text-ink-2 transition-colors duration-150 hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              {MODELS[model]}
              <span className="text-ink-3">
                <Icon size={11} strokeWidth={2.4}><path d="M6 9l6 6 6-6" /></Icon>
              </span>
            </button>
            <span className="flex-1" />
            <button
              type="button"
              aria-label="Start dictation"
              onClick={start}
              className="flex size-7 shrink-0 items-center justify-center rounded-[8px] text-ink-3 transition-[background-color,color,transform,translate,scale] duration-150 hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-accent active:scale-[0.94]"
            >
              <Icon size={15} strokeWidth={2}><g><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" /></g></Icon>
            </button>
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
        )}
      </div>
      <p className="mt-2 px-1 text-[11.5px] text-ink-3 transition-opacity duration-150" style={{ opacity: listening ? 1 : 0 }}>
        Enter to finish · Esc to cancel
      </p>
    </div>
  );
}
