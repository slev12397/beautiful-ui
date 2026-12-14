"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/atoms/Button";
import { Shimmer } from "@/components/atoms/Shimmer";
import { ToolLogo } from "@/components/atoms/ToolLogo";

/* ─────────────────────────────────────────────────────────
 * CREDENTIAL SETUP
 * Connecting a tool by hand: two fields and one button. A key
 * pasted into the wrong field is recognised by its shape and
 * moved to its own, with a note saying so. Errors say what to
 * copy instead, beside the field. Connected, the form folds
 * away to the two keys, masked.
 *
 * Storyboard (demo):
 *      0ms   empty form
 *   1400ms   bot token pasted into the secret field
 *            → moved to Bot token, with a note
 *   3200ms   signing secret pasted
 *   4400ms   Connect → "Checking with Slack…"      1600ms
 *   6000ms   form folds to the masked keys          260ms
 *  10000ms   starts over
 * Any pointer or key hands control to the user.
 * ───────────────────────────────────────────────────────── */

const EASE = "cubic-bezier(0.23,1,0.32,1)";
const CHECK_MS = 1600;

const DEMO_TOKEN = "xoxb-000000-000000-scoopOpsDemoToken3f9a";
const DEMO_SECRET = "8f3c2a9e71d04b6c5a2e9f17d3b8c21e";

type Field = "token" | "secret";
type Keys = Record<Field, string>;
const NONE: Keys = { token: "", secret: "" };

const LABEL: Record<Field, string> = { token: "Bot token", secret: "Signing secret" };
const WHERE: Record<Field, string> = { token: "OAuth & Permissions", secret: "Basic Information" };

/* What a value looks like: a bot token, a signing secret, or neither. */
function kindOf(raw: string): Field | null {
  const v = raw.trim();
  if (/^xoxb-/.test(v)) return "token";
  if (/^[a-f0-9]{32}$/i.test(v)) return "secret";
  return null;
}

function problem(field: Field, raw: string): string | undefined {
  const v = raw.trim();
  if (field === "token") {
    if (!v) return "Paste the bot token from OAuth & Permissions.";
    if (/^xoxp-/.test(v)) return "That's a user token. Copy the bot token, which starts with xoxb-.";
    if (!/^xoxb-/.test(v)) return "Bot tokens start with xoxb-. Copy it again from OAuth & Permissions.";
    if (/\s/.test(v) || v.length < 24) return "This token looks cut off. Copy the whole value.";
    return undefined;
  }
  if (!v) return "Paste the signing secret from Basic Information.";
  if (!/^[a-f0-9]+$/i.test(v)) return "Signing secrets only use a–f and numbers. Copy it again from Basic Information.";
  if (v.length !== 32) return `Signing secrets are 32 characters; this has ${v.length}. Copy the whole value.`;
  return undefined;
}

/* The demo token passes; a hand-typed one has to look like Slack's. */
const slackAccepts = (token: string) => /^xoxb-\d{6,}-\d{6,}-[A-Za-z0-9]{16,}$/.test(token);

const mask = (field: Field, v: string) => `${field === "token" ? "xoxb-" : ""}••••••••${v.slice(-4)}`;

const ring = "outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset";

/* Folds by height. What's inside keeps its own padding, so nothing near an
 * edge (a focus ring) is ever cut. */
function Fold({ open, ms = 260, children }: { open: boolean; ms?: number; children: React.ReactNode }) {
  return (
    <div
      inert={!open}
      className="grid"
      style={{
        gridTemplateRows: open ? "1fr" : "0fr",
        opacity: open ? 1 : 0,
        transition: `grid-template-rows ${ms}ms ${EASE}, opacity ${open ? ms : 120}ms ease-out`,
      }}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

export default function CredentialSetup(_props: { variant?: string }) {
  const [values, setValues] = useState<Keys>(NONE);
  const [errors, setErrors] = useState<Partial<Keys>>({});
  const [moved, setMoved] = useState<Field | null>(null);
  const [saved, setSaved] = useState<Keys | null>(null);
  const [editing, setEditing] = useState(true);
  const [checking, setChecking] = useState(false);
  const [auto, setAuto] = useState(true);
  const [run, setRun] = useState(0);

  const inputs = useRef<Record<Field, HTMLInputElement | null>>({ token: null, secret: null });
  const valuesRef = useRef(values);
  const checkTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const write = useCallback((next: Keys) => {
    valuesRef.current = next;
    setValues(next);
  }, []);

  /* A value arriving in a field goes where its shape says it belongs. */
  const receive = useCallback(
    (into: Field, raw: string) => {
      const target = kindOf(raw) ?? into;
      write({ ...valuesRef.current, [target]: raw.trim() });
      setErrors((e) => ({ ...e, [target]: undefined }));
      setMoved(target === into ? null : target);
      return target;
    },
    [write],
  );

  const connect = useCallback(() => {
    const keys = { token: valuesRef.current.token.trim(), secret: valuesRef.current.secret.trim() };
    const found = { token: problem("token", keys.token), secret: problem("secret", keys.secret) };
    setErrors(found);
    setMoved(null);
    if (found.token || found.secret) {
      inputs.current[found.token ? "token" : "secret"]?.focus({ preventScroll: true });
      return;
    }
    setChecking(true);
    clearTimeout(checkTimer.current);
    checkTimer.current = setTimeout(() => {
      setChecking(false);
      if (!slackAccepts(keys.token)) {
        setErrors({ token: "Slack didn't recognise this token. Copy it again from OAuth & Permissions." });
        return;
      }
      setSaved(keys);
      setEditing(false);
    }, CHECK_MS);
  }, []);

  const reset = useCallback(() => {
    clearTimeout(checkTimer.current);
    write(NONE);
    setErrors({});
    setMoved(null);
    setChecking(false);
    setEditing(true); // the saved keys stay put while their panel folds away
  }, [write]);

  useEffect(() => () => clearTimeout(checkTimer.current), []);

  /* ── demo script ── */
  useEffect(() => {
    if (!auto) return;
    const plan: [number, () => void][] = [
      [1400, () => receive("secret", DEMO_TOKEN)],
      [3200, () => receive("secret", DEMO_SECRET)],
      [4400, () => connect()],
      [10000, () => reset()],
      [10400, () => setRun((r) => r + 1)],
    ];
    const timers = plan.map(([at, fn]) => setTimeout(fn, at));
    return () => timers.forEach(clearTimeout);
  }, [auto, run, receive, connect, reset]);

  const takeOver = () => {
    if (auto) setAuto(false);
  };

  const field = (f: Field) => {
    const err = errors[f];
    const note = err ?? (moved === f ? `That was your ${LABEL[f].toLowerCase()}, so it's been moved here.` : null);
    const id = `p-cred-${f}`;
    return (
      <div>
        <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between gap-2 text-[12px]">
          <span className="font-medium text-ink">{LABEL[f]}</span>
          <span className="text-ink-3">{WHERE[f]}</span>
        </label>
        <input
          id={id}
          ref={(el) => {
            inputs.current[f] = el;
          }}
          value={values[f]}
          readOnly={checking}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            const kind = kindOf(text);
            if (!kind || kind === f || checking) return;
            e.preventDefault();
            inputs.current[receive(f, text)]?.focus({ preventScroll: true });
          }}
          onChange={(e) => {
            write({ ...valuesRef.current, [f]: e.target.value });
            setErrors((cur) => ({ ...cur, [f]: undefined }));
            if (moved === f) setMoved(null);
          }}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(err) || undefined}
          aria-describedby={`${id}-note`}
          placeholder={f === "token" ? "xoxb-…" : "32 characters"}
          className={`h-8 w-full rounded-control bg-field px-2.5 font-mono text-[12px] text-ink outline-none ring-inset transition-shadow duration-[120ms] placeholder:text-ink-3
            ${err ? "ring-[1.5px] ring-red" : "ring-1 ring-line focus:ring-[1.5px] focus:ring-accent"}`}
        />
        <div aria-live="polite" id={`${id}-note`}>
          <Fold open={Boolean(note)} ms={180}>
            <p className={`pt-1.5 text-[12px] leading-4 ${err ? "text-red" : "text-ink-2"}`}>{note}</p>
          </Fold>
        </div>
      </div>
    );
  };

  const connected = Boolean(saved) && !editing;

  return (
    <div
      className="w-full max-w-95 rounded-card bg-surface shadow-card"
      onPointerDownCapture={takeOver}
      onKeyDownCapture={takeOver}
    >
      <div className="flex items-center gap-2.5 px-4 pt-4">
        <ToolLogo tool="slack" size={18} />
        <h3 className="min-w-0 flex-1 text-[14px] leading-5 font-medium text-ink" aria-live="polite">
          {connected ? "Slack connected" : "Connect Slack"}
        </h3>
        {connected ? (
          <button
            type="button"
            onClick={() => {
              write(NONE);
              setEditing(true);
              requestAnimationFrame(() => inputs.current.token?.focus({ preventScroll: true }));
            }}
            className={`${buttonVariants({ variant: "quiet", size: "sm" })} -my-1 -mr-2 px-2.5 text-[12.5px] text-ink-2 ${ring}`}
          >
            Replace keys
          </button>
        ) : (
          <a
            href="https://api.slack.com/apps"
            target="_blank"
            rel="noreferrer"
            className={`${buttonVariants({ variant: "quiet", size: "sm" })} -my-1 -mr-2 px-2.5 text-[12.5px] text-ink-2 ${ring}`}
          >
            Open Slack
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M7 17L17 7M8 7h9v9" />
            </svg>
          </a>
        )}
      </div>

      <Fold open={!connected}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!checking) connect();
          }}
          className="flex flex-col gap-3.5 px-4 pt-4 pb-4"
        >
          {field("token")}
          {field("secret")}
          <div className="mt-0.5 flex h-[27px] items-center justify-end gap-1.5">
            {checking ? (
              <span className="mr-auto text-[12.5px] font-medium" role="status">
                <Shimmer>Checking with Slack…</Shimmer>
              </span>
            ) : null}
            {saved && !checking && !auto && (
              <Button type="button" variant="quiet" size="sm" onClick={() => { setErrors({}); setEditing(false); }} className={`text-[12.5px] ${ring}`}>
                Cancel
              </Button>
            )}
            <Button type="submit" variant="primary" size="sm" aria-disabled={checking || undefined} className={`text-[12.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${checking ? "opacity-50" : ""}`}>
              Connect
            </Button>
          </div>
        </form>
      </Fold>

      <Fold open={connected}>
        <dl className="flex flex-col gap-2 px-4 pt-3 pb-4 text-[12.5px]">
          {(["token", "secret"] as const).map((f) => (
            <div key={f} className="flex items-baseline justify-between gap-3">
              <dt className="text-ink-2">{LABEL[f]}</dt>
              <dd className="font-mono text-[12px] text-ink">{saved ? mask(f, saved[f]) : null}</dd>
            </div>
          ))}
        </dl>
      </Fold>
    </div>
  );
}
