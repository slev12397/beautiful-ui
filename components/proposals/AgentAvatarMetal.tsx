"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/atoms/Button";
import { SegmentedControl } from "@/components/atoms/SegmentedControl";

/* ─────────────────────────────────────────────────────────
 * AGENT AVATAR — a machined head grown from the agent's name
 *
 * The name seeds everything, so the same name always builds
 * the same agent:
 *   finish   brushed steel, gunmetal, brass, copper,
 *            titanium, anodized violet or rose gold
 *   head     orb, squircle, block, capsule or wide
 *   visor    band, round or slit (a slit can be a cyclops)
 *   LEDs     blue, green, red, cyan or white dot-matrix eyes,
 *            on the same cell grid as the LoadingState loader
 *   extras   antenna, ear bolts, visor bolts, a panel seam,
 *            and a vent or speaker grille
 *
 * Motion:
 *   pointer move   eyes hop a whole LED cell toward it; the
 *                  light on the metal slides toward it (200ms)
 *   still 2s       eyes look around every 1.4–3.2s
 *   blink          every 4–7s, seeded so a roster never
 *                  blinks in unison
 *   hover          one sheen sweeps across the metal (900ms)
 *   working        a light scans the visor (900ms each way),
 *                  the eyes dim, the sheen keeps sweeping, and
 *                  the antenna tip blinks
 *   waiting        LEDs turn orange and breathe; a badge fades
 *                  in (200ms)
 *
 * Demo: the hero cycles Idle → Working → Waiting every 3.2s
 * until you click or press a key.
 * Reduced motion: no tracking, sweeps, scanning or blinking.
 * The face looks straight out; fades remain.
 *
 * Metal and LED colours are a material, like the inline tool
 * marks elsewhere, so they're fixed values. Outlines, badges
 * and the rest use tokens.
 * ───────────────────────────────────────────────────────── */

const EASE = "cubic-bezier(0.23,1,0.32,1)";

export type AvatarState = "Idle" | "Working" | "Waiting";

/* ── seed ─────────────────────────────────────────────── */

function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── materials ────────────────────────────────────────── */

/* Five lightness stops, top → bottom, with a dark "horizon"
 * band just past the middle: the reflection that reads as
 * polished metal rather than a gradient. */
const FINISHES = [
  { name: "Brushed steel", h: 250, c: 0.012, l: [0.97, 0.84, 0.62, 0.78, 0.55] },
  { name: "Gunmetal", h: 262, c: 0.014, l: [0.76, 0.54, 0.33, 0.47, 0.26] },
  { name: "Brass", h: 86, c: 0.085, l: [0.95, 0.82, 0.58, 0.73, 0.49] },
  { name: "Copper", h: 50, c: 0.1, l: [0.9, 0.74, 0.5, 0.64, 0.42] },
  { name: "Titanium", h: 245, c: 0.035, l: [0.93, 0.77, 0.53, 0.68, 0.45] },
  { name: "Anodized violet", h: 295, c: 0.09, l: [0.86, 0.65, 0.43, 0.57, 0.35] },
  { name: "Rose gold", h: 28, c: 0.06, l: [0.94, 0.81, 0.6, 0.72, 0.51] },
] as const;

type Finish = (typeof FINISHES)[number];

const metal = (f: Finish, i: number, dl = 0) =>
  `oklch(${Math.max(0.05, f.l[i] + dl)} ${i === 0 ? f.c * 0.6 : f.c} ${f.h})`;

const LEDS = [
  { name: "blue", c: "var(--accent)" },
  { name: "green", c: "var(--green)" },
  { name: "red", c: "var(--red)" },
  { name: "cyan", c: "oklch(0.86 0.12 205)" },
  { name: "white", c: "oklch(0.96 0.01 250)" },
] as const;

/* ── the generator (viewBox 0 0 100 100) ──────────────── */

const SHAPES = [
  { name: "orb", x: 8, y: 8, w: 84, h: 84, rx: 42 },
  { name: "squircle", x: 8, y: 10, w: 84, h: 80, rx: 26 },
  { name: "block", x: 10, y: 12, w: 80, h: 76, rx: 14 },
  { name: "capsule", x: 16, y: 6, w: 68, h: 88, rx: 34 },
  { name: "wide", x: 4, y: 20, w: 92, h: 62, rx: 24 },
] as const;

const EYES = [
  { name: "dot", w: 1, h: 1 },
  { name: "tall", w: 1, h: 2 },
  { name: "wide", w: 2, h: 1 },
  { name: "block", w: 2, h: 2 },
] as const;

type Visor = "band" | "round" | "slit";

function buildAgent(name: string, salt: number) {
  const r = rng(hash(`${name.trim().toLowerCase() || "agent"}·${salt}`));
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];

  const finish = pick(FINISHES);
  const led = pick(LEDS);
  const head = pick(SHAPES);
  const visor = pick<Visor>(["band", "band", "round", "slit"]);
  const eye = pick(EYES);
  const cyclops = visor === "slit" && r() < 0.6;
  const antenna = head.name !== "capsule" && r() < 0.4;
  const ears = r() < (antenna ? 0.25 : 0.45);
  const grille = pick(["vent", "speaker", "none", "vent"] as const);
  const bolts = r() < 0.5;
  const seam = r() < 0.5;
  const blinkDelay = Math.round(r() * 4000);
  const blinkPeriod = 4000 + Math.round(r() * 3000);

  /* visor box */
  const { x, y, w, h, rx } = head;
  const vw = w * 0.74;
  const vh = visor === "band" ? h * 0.34 : visor === "round" ? h * 0.42 : h * 0.2;
  const vy = y + (visor === "band" ? h * 0.27 : visor === "round" ? h * 0.22 : h * 0.34);
  const vx = x + (w - vw) / 2;
  const vrx = visor === "band" ? Math.min(rx * 0.55, vh / 2) : vh / 2;

  /* LED grid inside the visor */
  const rows = visor === "slit" ? 3 : 5;
  const pitch = vh / (rows + 0.5);
  const cols = Math.floor(vw / pitch - 0.5);
  const gx = vx + (vw - cols * pitch) / 2;
  const gy = vy + (vh - rows * pitch) / 2;

  /* eyes, as grid cells */
  const eh = Math.min(eye.h, rows - 2);
  const row0 = Math.floor(rows / 2) - (eh > 1 ? 1 : 0);
  const cells: { i: number; j: number }[] = [];
  const addEye = (i0: number, ew: number) => {
    for (let dj = 0; dj < eh; dj++) for (let di = 0; di < ew; di++) cells.push({ i: i0 + di, j: row0 + dj });
  };
  if (cyclops) {
    const ew = eye.w + 1;
    addEye(Math.floor((cols - ew) / 2), ew);
  } else {
    const gaps = [2, 3, 4, 5].filter((g) => (cols - 2 * eye.w - g) % 2 === 0 && 2 * eye.w + g <= cols - 2);
    const g = gaps.length ? pick(gaps) : Math.max(1, cols - 2 * eye.w - 2);
    const left = Math.floor((cols - (2 * eye.w + g)) / 2);
    addEye(left, eye.w);
    addEye(left + eye.w + g, eye.w);
  }
  const iMin = Math.min(...cells.map((c) => c.i));
  const iMax = Math.max(...cells.map((c) => c.i));
  const jMin = Math.min(...cells.map((c) => c.j));
  const jMax = Math.max(...cells.map((c) => c.j));
  const reach = {
    left: Math.min(1, iMin),
    right: Math.min(1, cols - 1 - iMax),
    up: Math.min(1, jMin),
    down: Math.min(1, rows - 1 - jMax),
  };

  /* room for an antenna or ears: shrink the whole head a touch */
  const scale = antenna || ears ? 0.9 : 1;
  const shift = antenna ? 5 : 0;

  return {
    finish, led, head, visor, eye, cyclops, antenna, ears, grille, bolts, seam,
    blinkDelay, blinkPeriod,
    v: { x: vx, y: vy, w: vw, h: vh, rx: vrx },
    grid: { rows, cols, pitch, gx, gy },
    cells, reach, scale, shift,
  };
}

type Agent = ReturnType<typeof buildAgent>;

/* ── pointer: eyes + light ────────────────────────────── */

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

/** Writes straight to transforms: a look is a style change, not a render.
 *  Eyes hop whole LED cells; the light on the metal slides smoothly. */
function useLook(
  eyesRef: React.RefObject<SVGGElement | null>,
  lightRef: React.RefObject<SVGGElement | null>,
  agent: Agent,
  active: boolean,
  size: number,
) {
  useEffect(() => {
    const eyes = eyesRef.current;
    const light = lightRef.current;
    if (!eyes || !light) return;
    const { pitch } = agent.grid;
    const { left, right, up, down } = agent.reach;
    const setEyes = (dx: number, dy: number) => {
      const cx = Math.max(-left, Math.min(right, dx));
      const cy = Math.max(-up, Math.min(down, dy));
      eyes.style.transform = `translate(${cx * pitch}px, ${cy * pitch}px)`;
    };
    const setLight = (nx: number, ny: number) => {
      light.style.transform = `translate(${nx * 14}px, ${ny * 10}px)`;
    };
    if (!active) {
      setEyes(0, 0);
      setLight(0, 0);
      return;
    }
    const snap = (v: number) => Math.max(-1, Math.min(1, Math.round(v)));
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    let frame = 0;
    let lastMove = -Infinity;
    let timer: ReturnType<typeof setTimeout>;

    const onMove = (e: PointerEvent) => {
      lastMove = performance.now();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = eyes.ownerSVGElement?.getBoundingClientRect();
        if (!box) return;
        const reach = Math.max(120, size * 2.5);
        const nx = (e.clientX - (box.left + box.width / 2)) / reach;
        const ny = (e.clientY - (box.top + box.height / 2)) / reach;
        setEyes(snap(nx * 1.6), snap(ny * 1.6));
        setLight(clamp(nx), clamp(ny));
      });
    };
    const onLeave = () => {
      lastMove = -Infinity;
      setEyes(0, 0);
      setLight(0, 0);
    };
    const glance = () => {
      timer = setTimeout(glance, 1400 + Math.random() * 1800);
      if (performance.now() - lastMove < 2000) return;
      if (Math.random() < 0.33) return setEyes(0, 0);
      setEyes(Math.random() < 0.5 ? -1 : 1, Math.random() < 0.6 ? 0 : Math.random() < 0.5 ? -1 : 1);
    };

    window.addEventListener("pointermove", onMove);
    document.documentElement.addEventListener("pointerleave", onLeave);
    timer = setTimeout(glance, 1400 + Math.random() * 1000);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, [eyesRef, lightRef, agent, active, size]);
}

/* ── the head ─────────────────────────────────────────── */

export function AgentFace({
  name,
  salt = 0,
  size,
  state = "Idle",
}: {
  name: string;
  salt?: number;
  size: number;
  state?: AvatarState;
}) {
  const a = useMemo(() => buildAgent(name, salt), [name, salt]);
  const reduced = useReducedMotion();
  const eyesRef = useRef<SVGGElement>(null);
  const lightRef = useRef<SVGGElement>(null);
  const working = state === "Working";
  const waiting = state === "Waiting";
  useLook(eyesRef, lightRef, a, !reduced && !working, size);

  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (k: string) => `aa-${uid}-${k}`;
  const url = (k: string) => `url(#${id(k)})`;

  const detail = size >= 28; // rivets, grille, glow, unlit LEDs
  const fine = size >= 56; // brushed texture
  const f = a.finish;
  const ledColor = waiting ? "var(--orange)" : a.led.c;
  const { x, y, w, h, rx } = a.head;
  const v = a.v;
  const { rows, cols, pitch, gx, gy } = a.grid;
  const vcy = v.y + v.h / 2;
  const badge = Math.max(6, Math.min(12, Math.round(size * 0.2)));
  /* pin the badge to the head's top-right corner (on the arc for round heads) */
  const corner = rx * 0.29;
  const headTop = 50 - 50 * a.scale + a.shift + (y + corner) * a.scale;
  const headRight = 50 - 50 * a.scale + (x + w - corner) * a.scale;
  const hairline = "color-mix(in oklab, var(--ink) 32%, transparent)";

  const headRect = (props: React.SVGProps<SVGRectElement>) => (
    <rect x={x} y={y} width={w} height={h} rx={rx} {...props} />
  );

  return (
    <span
      role="img"
      aria-label={`${name}'s avatar`}
      className="p-aa-face relative inline-block shrink-0 align-middle"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden className="block overflow-visible">
        <defs>
          <linearGradient id={id("metal")} x1="0" y1="0" x2="0.18" y2="1">
            <stop offset="0" stopColor={metal(f, 0)} />
            <stop offset="0.42" stopColor={metal(f, 1)} />
            <stop offset="0.53" stopColor={metal(f, 2)} />
            <stop offset="0.64" stopColor={metal(f, 3)} />
            <stop offset="1" stopColor={metal(f, 4)} />
          </linearGradient>
          <linearGradient id={id("part")} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor={metal(f, 4, -0.06)} />
            <stop offset="0.45" stopColor={metal(f, 1)} />
            <stop offset="1" stopColor={metal(f, 4, -0.1)} />
          </linearGradient>
          <linearGradient id={id("bevel")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="white" stopOpacity="0.75" />
            <stop offset="0.45" stopColor="white" stopOpacity="0" />
            <stop offset="0.8" stopColor="black" stopOpacity="0" />
            <stop offset="1" stopColor="black" stopOpacity="0.28" />
          </linearGradient>
          <radialGradient id={id("light")}>
            <stop offset="0" stopColor="white" stopOpacity="0.7" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={id("sheen")} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="white" stopOpacity="0" />
            <stop offset="0.5" stopColor="white" stopOpacity="0.6" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={id("glass")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="oklch(0.15 0.01 262)" />
            <stop offset="1" stopColor="oklch(0.24 0.015 262)" />
          </linearGradient>
          <radialGradient id={id("shadow")}>
            <stop offset="0" stopColor="black" stopOpacity="0.28" />
            <stop offset="1" stopColor="black" stopOpacity="0" />
          </radialGradient>
          <clipPath id={id("head")}>{headRect({})}</clipPath>
          <clipPath id={id("visor")}>
            <rect x={v.x} y={v.y} width={v.w} height={v.h} rx={v.rx} />
          </clipPath>
          {fine && (
            <pattern id={id("brush")} width="4" height="1.3" patternUnits="userSpaceOnUse">
              <rect width="4" height="0.45" fill="white" opacity="0.09" />
              <rect y="0.65" width="4" height="0.35" fill="black" opacity="0.05" />
            </pattern>
          )}
          {detail && (
            <filter id={id("glow")} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation={pitch * 0.35} result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          )}
        </defs>

        {detail && <ellipse cx="50" cy="97" rx="32" ry="3.5" fill={url("shadow")} />}

        <g transform={`translate(${50 - 50 * a.scale} ${50 - 50 * a.scale + a.shift}) scale(${a.scale})`}>
          {/* behind the head: antenna and ears */}
          {a.antenna && (
            <g>
              <rect x="48.3" y={y - 13} width="3.4" height="16" rx="1.2" fill={url("part")} />
              <circle
                cx="50"
                cy={y - 15}
                r="5"
                fill={ledColor}
                filter={detail ? url("glow") : undefined}
                className={working ? "p-aa-tip" : undefined}
                style={{ transition: `fill 200ms ${EASE}` }}
              />
              <circle cx="48.4" cy={y - 16.6} r="1.4" fill="white" opacity="0.7" />
            </g>
          )}
          {a.ears &&
            [x - 7, x + w - 3].map((ex) => (
              <g key={ex}>
                <rect x={ex} y={vcy - 12} width="10" height="24" rx="3.5" fill={url("part")} stroke={hairline} strokeWidth="1" vectorEffect="non-scaling-stroke" />
                {detail && <rect x={ex + 3.5} y={vcy - 7} width="3" height="14" rx="1.5" fill="black" opacity="0.22" />}
              </g>
            ))}

          {/* the metal */}
          {headRect({ fill: url("metal") })}
          <g clipPath={url("head")}>
            {fine && <rect x={x} y={y} width={w} height={h} fill={url("brush")} />}
            <g ref={lightRef} style={{ transition: `transform 200ms ${EASE}` }}>
              <ellipse cx={x + w * 0.34} cy={y + h * 0.2} rx={w * 0.36} ry={h * 0.17} fill={url("light")} />
            </g>
            {!reduced && (
              <rect
                className={`p-aa-sheen${working ? " p-aa-sheen-loop" : ""}`}
                x="-40"
                y="-10"
                width="26"
                height="120"
                fill={url("sheen")}
                transform="skewX(-18)"
              />
            )}
            {a.seam && (
              <path d={`M${x} ${v.y - 7}H${x + w}`} stroke="black" strokeOpacity="0.18" strokeWidth="0.8" />
            )}
            {a.seam && (
              <path d={`M${x} ${v.y - 6.2}H${x + w}`} stroke="white" strokeOpacity="0.35" strokeWidth="0.6" />
            )}
          </g>
          <rect x={x + 1.2} y={y + 1.2} width={w - 2.4} height={h - 2.4} rx={Math.max(0, rx - 1.2)} fill="none" stroke={url("bevel")} strokeWidth="1.8" />
          {headRect({ fill: "none", stroke: hairline, strokeWidth: 1, vectorEffect: "non-scaling-stroke" })}

          {/* visor bolts */}
          {detail && a.bolts &&
            [v.x - 5.5, v.x + v.w + 5.5].map((bx) => (
              <g key={bx}>
                <circle cx={bx} cy={vcy} r="2.6" fill={url("part")} stroke="black" strokeOpacity="0.3" strokeWidth="0.5" />
                <path d={`M${bx - 1.5} ${vcy + 1}L${bx + 1.5} ${vcy - 1}`} stroke="black" strokeOpacity="0.45" strokeWidth="0.6" />
              </g>
            ))}

          {/* the visor: a recessed bezel, then glass */}
          <rect
            x={v.x - 2}
            y={v.y - 2}
            width={v.w + 4}
            height={v.h + 4}
            rx={v.rx + 2}
            fill={metal(f, 4, -0.22)}
          />
          <path
            d={`M${v.x - 2 + v.rx} ${v.y + v.h + 2.2}H${v.x + v.w + 2 - v.rx}`}
            stroke="white"
            strokeOpacity="0.35"
            strokeWidth="0.8"
            strokeLinecap="round"
          />
          <rect x={v.x} y={v.y} width={v.w} height={v.h} rx={v.rx} fill={url("glass")} />
          <g clipPath={url("visor")}>
            <rect x={v.x} y={v.y} width={v.w} height={v.h} fill={ledColor} opacity="0.07" style={{ transition: `fill 200ms ${EASE}` }} />
            {/* unlit LEDs */}
            {detail &&
              Array.from({ length: rows * cols }, (_, k) => (
                <circle
                  key={k}
                  cx={gx + ((k % cols) + 0.5) * pitch}
                  cy={gy + (Math.floor(k / cols) + 0.5) * pitch}
                  r={pitch * 0.15}
                  fill={ledColor}
                  opacity="0.16"
                />
              ))}
            {/* working: a light scans the visor */}
            {working && (
              <rect
                className="p-aa-scan"
                x={gx}
                y={gy}
                width={pitch * 1.3}
                height={rows * pitch}
                rx={pitch * 0.4}
                fill={ledColor}
                opacity="0.85"
                filter={detail ? url("glow") : undefined}
                style={{ ["--p-aa-scan" as string]: `${(cols - 1.3) * pitch}px` }}
              />
            )}
            {/* eyes */}
            <g ref={eyesRef} style={{ transition: `transform 120ms ${EASE}` }}>
              <g
                className={reduced ? undefined : "p-aa-blink"}
                style={{ animationDuration: `${a.blinkPeriod}ms`, animationDelay: `${a.blinkDelay}ms` }}
              >
                <g
                  filter={detail ? url("glow") : undefined}
                  className={waiting ? "p-aa-breathe" : undefined}
                  style={{ opacity: working ? 0.28 : 1, transition: `opacity 200ms ${EASE}` }}
                >
                  {a.cells.map((c) => (
                    <rect
                      key={`${c.i}-${c.j}`}
                      x={gx + c.i * pitch + pitch * 0.11}
                      y={gy + c.j * pitch + pitch * 0.11}
                      width={pitch * 0.78}
                      height={pitch * 0.78}
                      rx={pitch * 0.2}
                      fill={ledColor}
                      style={{ transition: `fill 200ms ${EASE}` }}
                    />
                  ))}
                </g>
              </g>
            </g>
            {/* glass reflection */}
            <path
              d={`M${v.x} ${v.y}H${v.x + v.w * 0.55}L${v.x + v.w * 0.35} ${v.y + v.h * 0.42}H${v.x}Z`}
              fill="white"
              opacity="0.09"
            />
          </g>

          {/* grille */}
          {detail && a.grille !== "none" && (() => {
            const top = v.y + v.h + 2;
            const bottom = y + h;
            const cy = top + (bottom - top) * 0.45;
            if (a.grille === "vent") {
              const sw = w * 0.26;
              return [-4, 0, 4].map((dy) => (
                <g key={dy}>
                  <rect x={50 - sw / 2} y={cy + dy - 1.2} width={sw} height="2.4" rx="1.2" fill={metal(f, 4, -0.3)} />
                  <path d={`M${50 - sw / 2 + 1.2} ${cy + dy + 1.6}H${50 + sw / 2 - 1.2}`} stroke="white" strokeOpacity="0.3" strokeWidth="0.5" />
                </g>
              ));
            }
            return [0, 1].flatMap((rj) =>
              [0, 1, 2, 3].map((ri) => (
                <circle key={`${ri}-${rj}`} cx={50 + (ri - 1.5) * 5} cy={cy + (rj - 0.5) * 5} r="1.4" fill={metal(f, 4, -0.32)} />
              )),
            );
          })()}
        </g>
      </svg>
      <span
        aria-hidden
        className="absolute rounded-full bg-orange transition-opacity duration-200"
        style={{
          width: badge,
          height: badge,
          top: (headTop / 100) * size - badge * 0.5,
          right: (1 - headRight / 100) * size - badge * 0.5,
          boxShadow: `0 0 0 ${size < 28 ? 1.5 : 2}px var(--surface)`,
          opacity: waiting ? 1 : 0,
          transitionTimingFunction: EASE,
        }}
      />
    </span>
  );
}

/* ── demo ─────────────────────────────────────────────── */

const STATES = ["Idle", "Working", "Waiting"] as const;

const STATUS: Record<AvatarState, string> = {
  Idle: "Idle · watching the shop",
  Working: "Working · restocking pistachio",
  Waiting: "Waiting for you · approve the order",
};

const ROSTER: { name: string; state: AvatarState }[] = [
  { name: "Scoop Ops", state: "Idle" },
  { name: "Flavor Lab", state: "Idle" },
  { name: "Books", state: "Waiting" },
  { name: "Freezer Watch", state: "Working" },
  { name: "Weekend Planner", state: "Idle" },
];

function ShuffleIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M16 3h5v5" />
      <path d="M4 20 21 3" />
      <path d="M21 16v5h-5" />
      <path d="M15 15l6 6" />
      <path d="M4 4l5 5" />
    </svg>
  );
}

export default function AgentAvatarMetal(_props: { variant?: string }) {
  const [state, setState] = useState<AvatarState>("Idle");
  const [salt, setSalt] = useState(0);
  const [auto, setAuto] = useState(true);
  const name = "Scoop Ops";
  const spec = useMemo(() => buildAgent(name, salt), [salt]);

  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(
      () => setState((s) => STATES[(STATES.indexOf(s) + 1) % STATES.length]),
      3200,
    );
    return () => clearTimeout(t);
  }, [auto, state]);

  const takeOver = () => setAuto(false);

  return (
    <div
      className="w-full max-w-[480px] rounded-window bg-surface p-4 shadow-card"
      onPointerDown={takeOver}
      onKeyDown={takeOver}
    >
      <style>{`
        .p-aa-blink {
          transform-box: fill-box;
          transform-origin: center;
          animation-name: p-aa-blink;
          animation-iteration-count: infinite;
          animation-timing-function: linear;
        }
        @keyframes p-aa-blink {
          0%, 96.5%, 100% { transform: scaleY(1); }
          98% { transform: scaleY(0.1); }
        }
        .p-aa-scan { animation: p-aa-scan 900ms cubic-bezier(0.45,0,0.55,1) infinite alternate; }
        @keyframes p-aa-scan {
          from { transform: translateX(0); }
          to { transform: translateX(var(--p-aa-scan)); }
        }
        .p-aa-sheen { opacity: 0; }
        .p-aa-face:hover .p-aa-sheen { animation: p-aa-sheen 900ms ${EASE} 1; }
        .p-aa-sheen-loop, .p-aa-face:hover .p-aa-sheen-loop { animation: p-aa-sheen 2400ms ${EASE} infinite; }
        @keyframes p-aa-sheen {
          0% { opacity: 1; transform: skewX(-18deg) translateX(0); }
          60%, 100% { opacity: 1; transform: skewX(-18deg) translateX(170px); }
        }
        .p-aa-breathe { animation: p-aa-breathe 1800ms ease-in-out infinite; }
        @keyframes p-aa-breathe {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.45; }
        }
        .p-aa-tip { animation: p-aa-tip 1100ms steps(1, end) infinite; }
        @keyframes p-aa-tip {
          0%, 60% { opacity: 1; }
          61%, 100% { opacity: 0.35; }
        }
        @media (prefers-reduced-motion: reduce) {
          .p-aa-blink, .p-aa-scan, .p-aa-sheen, .p-aa-tip { animation: none !important; }
          .p-aa-scan { transform: translateX(calc(var(--p-aa-scan) / 2)); }
        }
      `}</style>

      {/* hero: one agent at three sizes */}
      <div className="flex items-end gap-5">
        {[20, 36, 88].map((s) => (
          <div key={s} className="flex flex-col items-center gap-1.5">
            <AgentFace name={name} salt={salt} size={s} state={state} />
            <span className="font-mono text-[10.5px] text-ink-3 tabular-nums">{s}</span>
          </div>
        ))}
        <div className="mb-5 min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-medium text-ink">{name}</span>
            {salt > 0 && <span className="font-mono text-[11px] text-ink-3 tabular-nums">#{salt}</span>}
          </div>
          <p aria-live="polite" className="mt-0.5 truncate text-[12px] text-ink-3">
            {STATUS[state]}
          </p>
          <p className="mt-1.5 truncate text-[11.5px] text-ink-3">
            {spec.finish.name} · {spec.led.name} LEDs
            {spec.antenna ? " · antenna" : ""}
            {spec.cyclops ? " · cyclops" : ""}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <SegmentedControl
          options={STATES}
          value={state}
          onChange={(v) => {
            takeOver();
            setState(v);
          }}
          className="[&_button]:text-[12px] [&_button]:focus-visible:outline-none [&_button]:focus-visible:ring-2 [&_button]:focus-visible:ring-accent"
        />
        <Button
          size="sm"
          onClick={() => {
            takeOver();
            setSalt((s) => s + 1);
          }}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ShuffleIcon />
          Shuffle
        </Button>
      </div>

      {/* roster: the generator's range */}
      <div className="mt-4 grid grid-cols-5 gap-1 border-t border-line pt-4">
        {ROSTER.map((r) => (
          <div key={r.name} className="flex flex-col items-center gap-2 text-center">
            <AgentFace name={r.name} size={40} state={r.state} />
            <span className="text-[11.5px] leading-tight text-ink-2">{r.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
