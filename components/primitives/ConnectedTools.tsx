"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/atoms/Button";
import { ToolLogo, type ToolName } from "@/components/atoms/ToolLogo";

/* ─────────────────────────────────────────────────────────
 * CONNECTED TOOLS
 * What an agent can reach, as a row of real logos that swell
 * under the pointer like the macOS Dock. Each one reads --dock
 * (0–1) from the pointer's distance on a bell curve. The line
 * below always belongs to one tool: what the agent does there,
 * and the one thing you can do about it. A tool that isn't
 * connected sits back, faded.
 *
 *   chase     120ms  while the pointer is in the row
 *   settle    180ms  when it leaves
 *   line      180ms  fades to the next tool's
 *   reduced   no swell; the line still fades
 * ───────────────────────────────────────────────────────── */

const EASE = "cubic-bezier(0.23,1,0.32,1)";
/* How far the swell reaches either side of the pointer: about one logo. */
const REACH = 38;

const STYLE = `
.p-connected-tools-logo {
  transform-origin: 50% 100%;
  scale: calc(1 + var(--dock, 0) * 0.35);
  translate: 0 calc(var(--dock, 0) * -3px);
  transition: scale 180ms ${EASE}, translate 180ms ${EASE}, opacity 180ms ease-out, filter 180ms ease-out;
}
[data-docked] .p-connected-tools-logo { transition-duration: 120ms, 120ms, 180ms, 180ms; }
.p-connected-tools-line { animation: fade-in 180ms ease-out both; }
@media (prefers-reduced-motion: reduce) {
  .p-connected-tools-logo { scale: none; translate: none; }
}
`;

type Tool = { id: ToolName; name: string; does: string };

const TOOLS: Tool[] = [
  { id: "slack", name: "Slack", does: "Reads #shop-ops and posts summaries" },
  { id: "notion", name: "Notion", does: "Keeps the menu doc up to date" },
  { id: "github", name: "GitHub", does: "Opens issues on the ordering site" },
  { id: "linear", name: "Linear", does: "Files freezer repair tickets" },
  { id: "stripe", name: "Stripe", does: "Checks refunds and payouts" },
  { id: "drive", name: "Google Drive", does: "Reads supplier invoices" },
  { id: "gmail", name: "Gmail", does: "Drafts replies to wholesale orders" },
  { id: "figma", name: "Figma", does: "Reads packaging and menu designs" },
];

export default function ConnectedTools(_props: { variant?: string }) {
  const [connected, setConnected] = useState<Set<string>>(
    () => new Set(TOOLS.filter((t) => t.id !== "figma").map((t) => t.id)),
  );
  const [picked, setPicked] = useState<ToolName>("slack");
  const rowRef = useRef<HTMLDivElement>(null);
  const frame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  /* Each logo's --dock from the pointer's distance to its button, once a frame. */
  const swell = (x: number | null) => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const row = rowRef.current;
      if (!row) return;
      row.toggleAttribute("data-docked", x !== null);
      for (const el of Array.from(row.children) as HTMLElement[]) {
        const box = el.getBoundingClientRect();
        const d = x === null ? Infinity : x - (box.left + box.width / 2);
        const near = Math.exp(-(d * d) / (2 * REACH * REACH));
        el.style.setProperty("--dock", near < 0.01 ? "0" : near.toFixed(3));
      }
    });
  };

  const tool = TOOLS.find((t) => t.id === picked)!;
  const on = connected.has(picked);

  return (
    <div className="w-full max-w-[440px] rounded-card bg-surface shadow-card">
      <style>{STYLE}</style>

      <h3 className="px-4 pt-3.5 text-[13px] font-medium text-ink">
        Scoop Ops uses <span className="tabular-nums">{connected.size}</span>{" "}
        {connected.size === 1 ? "tool" : "tools"}
      </h3>

      <div
        ref={rowRef}
        role="radiogroup"
        aria-label="Tools"
        className="flex px-2 pt-3 pb-2"
        onPointerMove={(e) => {
          if (e.pointerType !== "touch") swell(e.clientX);
        }}
        onPointerLeave={() => swell(null)}
        onKeyDown={(e) => {
          const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (!by) return;
          e.preventDefault();
          const at = (TOOLS.findIndex((t) => t.id === picked) + by + TOOLS.length) % TOOLS.length;
          setPicked(TOOLS[at].id);
          (rowRef.current?.children[at] as HTMLElement | undefined)?.focus();
        }}
      >
        {TOOLS.map((t) => {
          const live = connected.has(t.id);
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={t.id === picked}
              aria-label={live ? t.name : `${t.name}, not connected`}
              tabIndex={t.id === picked ? 0 : -1}
              onPointerEnter={(e) => {
                if (e.pointerType !== "touch") setPicked(t.id);
              }}
              onClick={() => setPicked(t.id)}
              className={`flex h-13 min-w-0 flex-1 items-center justify-center rounded-control outline-none transition-[background-color] duration-[120ms]
                focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset ${t.id === picked ? "bg-hover" : ""}`}
            >
              <span
                className="p-connected-tools-logo"
                style={live ? undefined : { opacity: 0.4, filter: "grayscale(1)" }}
              >
                <ToolLogo tool={t.id} size={22} />
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-3 px-4 pt-1 pb-3.5">
        <div key={picked} aria-live="polite" className="p-connected-tools-line min-w-0 flex-1">
          <p className="text-[13px] font-medium text-ink">{tool.name}</p>
          <p className="truncate text-[12px] text-ink-3">{on ? tool.does : "Not connected"}</p>
        </div>
        <Button
          size="sm"
          variant={on ? "quiet" : "primary"}
          aria-label={`${on ? "Disconnect" : "Connect"} ${tool.name}`}
          onClick={() =>
            setConnected((prev) => {
              const next = new Set(prev);
              if (!next.delete(picked)) next.add(picked);
              return next;
            })
          }
          className={`text-[12.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${on ? "-mr-2 text-ink-2" : ""}`}
        >
          {on ? "Disconnect" : "Connect"}
        </Button>
      </div>
    </div>
  );
}
