"use client";

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/atoms/Button";
import { SegmentedControl } from "@/components/atoms/SegmentedControl";

/* ─────────────────────────────────────────────────────────
 * AGENT AVATAR — a friendly glass character grown from a name
 *
 * Two looks:
 *   Keycap   a soft plastic base, seen from three-quarters
 *            above, with a thick clear glass cap on top and a
 *            frosted cube inside wearing a friendly face
 *   Orb      no face: a ray-traced glass orb (WebGL) with
 *            coloured glass inside. Light splits into six bands,
 *            the crown is cut into facets, and only the middle
 *            depth is in focus
 *
 * The keycap is built from real geometry: each shape is a rounded
 * square rotated and foreshortened into the same view, then
 * extruded for depth. SVG lighting filters give the plastic
 * its soft sheen and the face its glossy, enamel finish.
 *
 * The name seeds the flavour (Blueberry, Pistachio, Sherbet,
 * Bubblegum, Ube, Lemon, Mint, Licorice), eye size and spacing, smile
 * width, cheeks and blob layout. Same name → same agent.
 *
 * Expressions:
 *   idle      big glossy eyes and a smile; the eyes follow
 *             the pointer (180ms), look around when it rests,
 *             and blink with a squash and a little overshoot
 *   hover     happy ^^ eyes and an open grin (150ms)
 *   working   eyes glance up, a small "o"; the cap presses
 *             like a key (700ms). In the orb, two groups take turns
 *             swelling and pass bubbles to each other
 *   waiting   eyes widen with a sparkle; the keycap hops (1.8s), while
 *             the orb stays put and its insides float; an
 *             orange badge fades in (200ms)
 *
 * Reduced motion: no tracking, blinking, pressing, hopping or
 * drifting; expressions still change, with fades.
 *
 * Flavour colours are a material, like the inline tool marks,
 * so they're fixed values. Badges, rings and text use tokens.
 * ───────────────────────────────────────────────────────── */

const EASE = "cubic-bezier(0.23,1,0.32,1)";
const INK = "oklch(0.25 0.06 264)"; // deep navy enamel, like the reference

export type AvatarState = "Idle" | "Working" | "Waiting";
export type AvatarLook = "Keycap" | "Orb";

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

/* ── flavours ─────────────────────────────────────────── */

const FLAVORS = [
  { name: "Blueberry", h: 258, c: 0.2, l: 0.6, orb: [262, 235, 300, 345], ol: 0.72, oc: 0.17, bgL: 0.94 },
  { name: "Pistachio", h: 145, c: 0.15, l: 0.72, orb: [145, 118, 185, 75], ol: 0.82, oc: 0.15, bgL: 0.96 },
  { name: "Sherbet", h: 45, c: 0.17, l: 0.72, orb: [42, 18, 80, 345], ol: 0.78, oc: 0.16, bgL: 0.95 },
  { name: "Bubblegum", h: 355, c: 0.17, l: 0.7, orb: [355, 322, 35, 275], ol: 0.74, oc: 0.17, bgL: 0.95 },
  { name: "Ube", h: 296, c: 0.17, l: 0.58, orb: [295, 265, 340, 225], ol: 0.7, oc: 0.17, bgL: 0.93 },
  { name: "Lemon", h: 98, c: 0.16, l: 0.86, orb: [95, 70, 120, 40], ol: 0.86, oc: 0.16, bgL: 0.95 },
  { name: "Mint", h: 172, c: 0.12, l: 0.78, orb: [172, 205, 145, 250], ol: 0.8, oc: 0.13, bgL: 0.95 },
  { name: "Licorice", h: 262, c: 0.012, l: 0.4, orb: [262, 220, 310, 30], ol: 0.42, oc: 0.05, bgL: 0.92 },
] as const;

type Flavor = (typeof FLAVORS)[number];

const tone = (f: Flavor, dl = 0, dc = 0, a = 1) =>
  `oklch(${Math.min(0.99, Math.max(0.08, f.l + dl))} ${Math.max(0, f.c + dc)} ${f.h} / ${a})`;

function buildAgent(name: string, salt: number) {
  const r = rng(hash(`${name.trim().toLowerCase() || "agent"}·${salt}`));
  const flavor = FLAVORS[Math.floor(r() * FLAVORS.length)];
  const face = {
    gap: 17 + r() * 3.5, // between eye centres
    eye: 5.4 + r() * 0.9, // eye radius
    smile: 17 + r() * 4, // smile width
    blush: r() < 0.4,
  };
  const seed = r() * 100; // lays out the marble's inner balls
  const blinkDelay = Math.round(r() * 4000);
  const blinkPeriod = 4000 + Math.round(r() * 3000);
  return { flavor, face, seed, blinkDelay, blinkPeriod };
}

type Agent = ReturnType<typeof buildAgent>;

/* ── geometry: rounded squares in a 3/4 view ──────────── */

type P = [number, number];

function rsquare(w: number, r: number, seg = 10): P[] {
  const h = w / 2 - r;
  const corners: [number, number, number][] = [
    [h, -h, -90],
    [h, h, 0],
    [-h, h, 90],
    [-h, -h, 180],
  ];
  const pts: P[] = [];
  for (const [cx, cy, a0] of corners)
    for (let i = 0; i <= seg; i++) {
      const a = ((a0 + (90 * i) / seg) * Math.PI) / 180;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  return pts;
}

/** rotate in the shape's own plane, then foreshorten (seen from above) */
function view(pts: P[], cx: number, cy: number, rot: number, sy: number): P[] {
  const a = (rot * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return pts.map(([x, y]) => [cx + x * c - y * s, cy + (x * s + y * c) * sy]);
}

const path = (pts: P[], close = true) =>
  `M${pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}${close ? "Z" : ""}`;

/** the outline split at its leftmost and rightmost points */
function arcs(pts: P[]) {
  let iMin = 0;
  let iMax = 0;
  pts.forEach(([x], i) => {
    if (x < pts[iMin][0]) iMin = i;
    if (x > pts[iMax][0]) iMax = i;
  });
  const walk = (from: number, to: number) => {
    const out: P[] = [];
    for (let i = from; ; i = (i + 1) % pts.length) {
      out.push(pts[i]);
      if (i === to) break;
    }
    return out;
  };
  const a = walk(iMin, iMax); // left → right
  const b = walk(iMax, iMin).reverse(); // left → right
  const meanY = (xs: P[]) => xs.reduce((s, p) => s + p[1], 0) / xs.length;
  return meanY(a) < meanY(b) ? { upper: a, lower: b } : { upper: b, lower: a };
}

/** the silhouette of a face extruded straight down by `depth` */
function hull(top: P[], depth: number) {
  const { upper, lower } = arcs(top);
  const bottom = lower.map(([x, y]) => [x, y + depth] as P).reverse();
  return path([...upper, ...bottom]);
}

/* The base is seen from above; the cap tips toward the viewer, so its
 * face reads almost head-on — the way a keycap toy is photographed. */
const ROT = -10;
const BASE_SY = 0.52;
const CAP_SY = 0.9;

function keycapGeometry() {
  const base = view(rsquare(88, 30), 60, 82, ROT, BASE_SY);
  const cap = view(rsquare(66, 22), 61, 44, ROT, CAP_SY);
  const capInset = view(rsquare(59, 18.5), 61, 44, ROT, CAP_SY);
  const capFoot = view(rsquare(66, 22), 61, 84, ROT, BASE_SY);
  const cube = view(rsquare(50, 14), 61, 46, ROT, CAP_SY);
  const capArcs = arcs(cap);
  const n = capArcs.upper.length;
  return {
    base,
    baseHull: hull(base, 15),
    baseLower: arcs(base).lower,
    cap,
    capInset,
    capHull: hull(cap, 11),
    capLower: arcs(cap).lower.map(([x, y]) => [x, y + 11] as P),
    capFoot,
    capLeft: capArcs.upper[0],
    /* the top-left run of the rim, where the light catches */
    glintStart: capArcs.upper.slice(0, Math.round(n * 0.42)),
    cube,
    cubeHull: hull(cube, 7),
    facePlane: `translate(61 47) scale(1 ${CAP_SY}) rotate(${ROT + 4})`,
  };
}

/* ── pointer ──────────────────────────────────────────── */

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

/** Writes the look straight to transforms — no renders. The eyes
 *  travel further than the mouth, which gives the face depth. */
function useLook(
  eyesRef: React.RefObject<SVGGElement | null>,
  mouthRef: React.RefObject<SVGGElement | null>,
  mode: "follow" | "think" | "still",
  size: number,
) {
  useEffect(() => {
    const eyes = eyesRef.current;
    const mouth = mouthRef.current;
    if (!eyes || !mouth) return;
    const set = (nx: number, ny: number) => {
      eyes.style.transform = `translate(${nx * 4}px, ${ny * 2}px)`;
      mouth.style.transform = `translate(${nx * 2}px, ${ny * 1.2}px)`;
    };
    if (mode === "think") return set(0.8, -0.9);
    if (mode === "still") return set(0, 0);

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
        const reach = Math.max(140, size * 3);
        set(
          clamp((e.clientX - (box.left + box.width / 2)) / reach),
          clamp((e.clientY - (box.top + box.height / 2)) / reach),
        );
      });
    };
    const onLeave = () => {
      lastMove = -Infinity;
      set(0, 0);
    };
    const glance = () => {
      timer = setTimeout(glance, 1400 + Math.random() * 1800);
      if (performance.now() - lastMove < 2000) return;
      if (Math.random() < 0.35) return set(0, 0);
      set(Math.random() * 1.6 - 0.8, Math.random() * 1.2 - 0.6);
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
  }, [eyesRef, mouthRef, mode, size]);
}

/* ── shared filters ───────────────────────────────────── */

function Filters({ id }: { id: (k: string) => string }) {
  return (
    <>
      {/* glossy enamel: the face's own alpha becomes a little dome */}
      <filter id={id("enamel")} x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur in="SourceAlpha" stdDeviation="1.1" result="b" />
        <feSpecularLighting in="b" surfaceScale="2.4" specularConstant="0.9" specularExponent="48" lightingColor="white" result="s">
          <feDistantLight azimuth="230" elevation="52" />
        </feSpecularLighting>
        <feComposite in="s" in2="SourceAlpha" operator="in" result="si" />
        <feComposite in="SourceGraphic" in2="si" operator="arithmetic" k1="0" k2="1" k3="0.6" k4="0" />
      </filter>
      {/* soft-touch plastic: a broad, gentle sheen on rounded edges */}
      <filter id={id("plastic")} x="-10%" y="-10%" width="120%" height="120%">
        <feGaussianBlur in="SourceAlpha" stdDeviation="3.2" result="b" />
        <feSpecularLighting in="b" surfaceScale="4" specularConstant="0.75" specularExponent="12" lightingColor="white" result="s">
          <feDistantLight azimuth="235" elevation="44" />
        </feSpecularLighting>
        <feComposite in="s" in2="SourceAlpha" operator="in" result="si" />
        <feComposite in="SourceGraphic" in2="si" operator="arithmetic" k1="0" k2="1" k3="0.55" k4="0" />
      </filter>
      <filter id={id("soft")} x="-10%" y="-10%" width="120%" height="120%">
        <feGaussianBlur stdDeviation="0.35" />
      </filter>
      <filter id={id("blur2")} x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.2" />
      </filter>
      <filter id={id("blur5")} x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="5" />
      </filter>
    </>
  );
}

/* ── the face ─────────────────────────────────────────── */

/** Drawn around (0, 0) in its own plane; `plane` places it on the
 *  surface. Hover swaps to happy eyes and a grin with CSS. */
function Face({
  a,
  plane,
  state,
  reduced,
  size,
  enamel,
  ink = INK,
}: {
  a: Agent;
  plane: string;
  state: AvatarState;
  reduced: boolean;
  size: number;
  enamel: string;
  ink?: string;
}) {
  const eyesRef = useRef<SVGGElement>(null);
  const mouthRef = useRef<SVGGElement>(null);
  useLook(
    eyesRef,
    mouthRef,
    reduced ? "still" : state === "Working" ? "think" : state === "Waiting" ? "still" : "follow",
    size,
  );

  const { gap, eye, smile, blush } = a.face;
  const r = state === "Waiting" ? eye * 1.15 : eye;
  const ex = [-gap / 2, gap / 2];
  const ey = -5.5;
  const my = 5.5;
  const sw = 4.8;
  const detail = size >= 32;
  const gloss = detail ? `url(#${enamel})` : undefined;

  const mouth =
    state === "Working" ? (
      <ellipse cx="0" cy={my + 2.5} rx="2.8" ry="3.2" fill={ink} />
    ) : state === "Waiting" ? (
      <path d={`M${-smile * 0.32} ${my}Q0 ${my + smile * 0.62} ${smile * 0.32} ${my}Z`} fill={ink} stroke={ink} strokeWidth="2.4" strokeLinejoin="round" />
    ) : (
      <path d={`M${-smile / 2} ${my}Q0 ${my + smile * 0.55} ${smile / 2} ${my}`} fill="none" stroke={ink} strokeWidth={sw} strokeLinecap="round" />
    );

  return (
    <g transform={plane}>
      {blush &&
        ex.map((x) => (
          <ellipse key={x} cx={x * 1.7} cy={ey + 9} rx="4.4" ry="2.6" fill="oklch(0.74 0.15 12)" opacity="0.4" filter={detail ? `url(#${enamel.replace("enamel", "blur2")})` : undefined} />
        ))}
      <g ref={eyesRef} style={{ transition: `transform 180ms ${EASE}` }}>
        <g className="p-fa-open">
          <g
            className={reduced ? undefined : "p-fa-blink"}
            style={{ animationDuration: `${a.blinkPeriod}ms`, animationDelay: `${a.blinkDelay}ms` }}
          >
            <g filter={gloss}>
              {ex.map((x) => (
                <circle key={x} cx={x} cy={ey} r={r} fill={ink} style={{ transition: `r 220ms ${EASE}` }} />
              ))}
            </g>
            {/* a sparkle when it's waiting on you; outside the gloss so it stays crisp */}
            {detail &&
              ex.map((x) => (
                <circle
                  key={`s${x}`}
                  cx={x + r * 0.34}
                  cy={ey - r * 0.38}
                  r={r * 0.3}
                  fill="white"
                  style={{ opacity: state === "Waiting" ? 0.95 : 0, transition: `opacity 200ms ${EASE}` }}
                />
              ))}
          </g>
        </g>
        <g className="p-fa-happy" filter={gloss}>
          {ex.map((x) => (
            <path
              key={x}
              d={`M${x - eye * 1.1} ${ey + 2}Q${x} ${ey - eye * 1.7} ${x + eye * 1.1} ${ey + 2}`}
              fill="none"
              stroke={ink}
              strokeWidth={sw * 0.95}
              strokeLinecap="round"
            />
          ))}
        </g>
      </g>
      <g ref={mouthRef} style={{ transition: `transform 180ms ${EASE}` }} filter={gloss}>
        <g className="p-fa-rest">
          <g key={state} className="p-fa-in">
            {mouth}
          </g>
        </g>
        <g className="p-fa-grin">
          <path d={`M${-smile / 2 - 1} ${my - 1}Q0 ${my + smile * 0.85} ${smile / 2 + 1} ${my - 1}Z`} fill={ink} stroke={ink} strokeWidth="2.4" strokeLinejoin="round" />
        </g>
      </g>
    </g>
  );
}

/* ── keycap ───────────────────────────────────────────── */

function Keycap({ a, size, state, reduced }: { a: Agent; size: number; state: AvatarState; reduced: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (k: string) => `fa-${uid}-${k}`;
  const url = (k: string) => `url(#${id(k)})`;
  const f = a.flavor;
  const g = useMemo(keycapGeometry, []);
  const detail = size >= 32;
  const glassEdge = tone(f, 0.02, 0.02, 0.62);
  const glassLight = `oklch(0.94 ${f.c * 0.35} ${f.h} / 0.28)`;

  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden className="block overflow-visible">
      <defs>
        <Filters id={id} />
        <linearGradient id={id("baseSide")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={tone(f, 0.04, 0.01)} />
          <stop offset="0.55" stopColor={tone(f, -0.06, 0.02)} />
          <stop offset="1" stopColor={tone(f, -0.17, 0.01)} />
        </linearGradient>
        <linearGradient id={id("baseShade")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.45" stopColor="black" stopOpacity="0" />
          <stop offset="1" stopColor="black" stopOpacity="0.22" />
        </linearGradient>
        <radialGradient id={id("baseTop")} cx="0.3" cy="0.2" r="0.95">
          <stop offset="0" stopColor={tone(f, 0.12, -0.02)} />
          <stop offset="1" stopColor={tone(f, 0.01, 0.01)} />
        </radialGradient>
        <linearGradient id={id("cubeSide")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="oklch(0.985 0.004 250)" />
          <stop offset="0.7" stopColor={`oklch(0.9 ${f.c * 0.18} ${f.h})`} />
          <stop offset="1" stopColor={`oklch(0.8 ${f.c * 0.45} ${f.h})`} />
        </linearGradient>
        <linearGradient id={id("cubeTop")} x1="0.15" y1="0" x2="0.7" y2="1">
          <stop offset="0" stopColor="white" />
          <stop offset="1" stopColor={`oklch(0.95 ${f.c * 0.12} ${f.h})`} />
        </linearGradient>
        {/* glass thickness: clear in the middle, tinted where it's thickest */}
        <linearGradient id={id("glassBody")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={glassEdge} />
          <stop offset="0.09" stopColor={glassLight} />
          <stop offset="0.3" stopColor="oklch(1 0 0 / 0.06)" />
          <stop offset="0.72" stopColor="oklch(1 0 0 / 0.03)" />
          <stop offset="0.91" stopColor={glassLight} />
          <stop offset="1" stopColor={glassEdge} />
        </linearGradient>
        {/* the base's colour bending up through the bottom of the glass */}
        <linearGradient id={id("glassFoot")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.72" stopColor={tone(f, 0.1, 0, 0)} />
          <stop offset="1" stopColor={tone(f, 0.04, 0.03, 0.7)} />
        </linearGradient>
        <linearGradient id={id("glassTop")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="oklch(1 0 0 / 0.3)" />
          <stop offset="0.5" stopColor="oklch(1 0 0 / 0.04)" />
          <stop offset="1" stopColor={tone(f, 0.15, -0.05, 0.12)} />
        </linearGradient>
        <linearGradient id={id("rim")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="white" />
          <stop offset="0.45" stopColor={`oklch(0.93 ${f.c * 0.4} ${f.h})`} />
          <stop offset="1" stopColor={tone(f, 0, 0.02)} />
        </linearGradient>
        <linearGradient id={id("edge")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="white" stopOpacity="0.95" />
          <stop offset="0.5" stopColor="white" stopOpacity="0.2" />
          <stop offset="1" stopColor={tone(f, 0, 0.02)} stopOpacity="0.9" />
        </linearGradient>
        <clipPath id={id("baseTopClip")}>
          <path d={path(g.base)} />
        </clipPath>
        <clipPath id={id("capClip")}>
          <path d={path(g.cap)} />
        </clipPath>
      </defs>

      <g transform="translate(60 60) scale(0.9) translate(-60 -57)">
      {/* ground shadow */}
      <ellipse cx="60" cy="116" rx="44" ry="6" fill="black" opacity="0.22" filter={url("blur5")} />

      <g className={state === "Waiting" && !reduced ? "p-fa-hop" : undefined}>
        {/* the soft plastic base */}
        <path d={g.baseHull} fill={url("baseSide")} />
        <path d={g.baseHull} fill={url("baseShade")} />
        <path d={path(g.base)} fill={url("baseTop")} filter={detail ? url("plastic") : undefined} />
        <path d={path(g.baseLower, false)} fill="none" stroke="white" strokeOpacity="0.5" strokeWidth="1" strokeLinecap="round" />
        {/* the cap's shadow on the base */}
        <g clipPath={url("baseTopClip")}>
          <path d={path(g.capFoot)} transform="translate(2 2)" fill={tone(f, -0.32, 0.02)} opacity="0.5" filter={url("blur2")} />
        </g>

        <g className={state === "Working" && !reduced ? "p-fa-press" : undefined}>
          {/* the glass body catches light, so it glows even on dark pages */}
          <path d={g.capHull} fill={`oklch(0.97 ${f.c * 0.25} ${f.h} / 0.75)`} />
          {/* the frosted cube, seen through the glass */}
          <g filter={detail ? url("soft") : undefined}>
            <path d={g.cubeHull} fill={url("cubeSide")} />
            <path d={path(g.cube)} fill={url("cubeTop")} />
          </g>
          <Face a={a} plane={g.facePlane} state={state} reduced={reduced} size={size} enamel={id("enamel")} />

          {/* the glass */}
          <path d={g.capHull} fill={url("glassBody")} />
          <path d={g.capHull} fill={url("glassFoot")} />
          <path d={g.capHull} fill="none" stroke={url("edge")} strokeWidth="1.3" />
          <path d={path(g.capLower, false)} fill="none" stroke={`oklch(0.92 ${f.c * 0.55} ${f.h})`} strokeWidth="1.6" strokeLinecap="round" opacity="0.9" />
          <path d={path(g.cap)} fill={url("glassTop")} />
          {/* a soft reflection across the top */}
          <g clipPath={url("capClip")}>
            <path d="M18 30L70 6L80 10L24 48Z" fill="white" opacity="0.14" />
          </g>
          {/* thick rim: outer edge, then the inner bevel */}
          <path d={path(g.cap)} fill="none" stroke={url("rim")} strokeWidth="3.4" strokeLinejoin="round" />
          <path d={path(g.capInset)} fill="none" stroke="white" strokeOpacity="0.6" strokeWidth="1.1" />
          {/* where the light catches */}
          <path d={path(g.glintStart, false)} fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" opacity="0.95" />
          <path
            d={`M${g.capLeft[0] + 1.2} ${g.capLeft[1] + 3}L${g.capLeft[0] + 1.2} ${g.capLeft[1] + 17}`}
            stroke="white"
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity="0.8"
          />
        </g>
      </g>
      </g>
    </svg>
  );
}

/* ── orb: a ray-traced glass orb ──────────────────────── */

/* One fragment shader draws a glass sphere with coloured glass inside.
 * Per pixel, a ray meets the outer surface and splits into six
 * wavelengths, each bent a little differently, so every edge inside
 * fringes into colour. Near the top the surface is cut into facets, and
 * each facet looks in from its own angle, so the inside breaks up there
 * like cut glass. Balls near the focal plane are sharp; the rest melt
 * into blur. A tinted shadow hugs the inner wall on the dark side, and
 * the light that came through gathers opposite.
 *
 * ballsAt moves the balls between three behaviours:
 *   idle   a slow swirl
 *   think  two groups that take turns swelling and pass bubbles across
 *   wait   weightless: each ball rises and sinks on its own time
 *
 * Written for Beautiful UI; the look is inspired by pen.dev's marbles. */
const ORB_FRAG = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_seed;
uniform vec3 u_bg;
uniform vec3 u_c0;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
const int N = 15;
uniform vec4 u_ball[N]; // xyz = centre inside the unit sphere, w = radius
uniform vec3 u_from[N]; // each ball shades from one colour to another
uniform vec3 u_to[N];
const int BANDS = 6;
const int FACETS = 24;
const float CAM = 5.0;
const float FILL = 0.94; // the sphere's share of the canvas
const vec3 LIGHT = vec3(-0.505, 0.656, 0.561);

float rnd(float n) { return fract(sin(n * 127.1 + u_seed * 311.7) * 43758.5453); }

/* a studio: white above, the flavour's deep tint below, one softbox
 * and a thin strip light to the right */
vec3 env(vec3 d) {
  vec3 c = mix(u_c0 * 0.55, vec3(1.0), smoothstep(-0.8, 0.8, d.y) * 0.85);
  float box = smoothstep(0.5, 0.0, length((d.xy - vec2(-0.45, 0.62)) * vec2(1.0, 1.7)));
  float strip = smoothstep(0.1, 0.0, abs(d.x - 0.72)) * smoothstep(0.7, 0.1, abs(d.y - 0.1));
  return c + vec3(box) * 0.45 + vec3(strip) * 0.35;
}

/* Colour comes from absorption: light loses the colours a ball doesn't
 * share, more the further it travels through it. Absorption multiplies,
 * so the order the balls are met in doesn't matter. */
vec3 trace(vec3 ro, vec3 rd, float t) {
  /* the glass isn't perfect: slow currents bend the way through */
  rd = normalize(rd + 0.055 * sin(ro.yzx * 5.0 + t * 0.35 + u_seed));
  vec3 T = vec3(1.0);
  vec3 rim = vec3(0.0);
  vec3 glow = vec3(0.0);
  for (int k = 0; k < N; k++) {
    vec4 b = u_ball[k];
    vec3 v = b.xyz - ro;
    float tca = dot(v, rd);
    if (tca < 0.0) continue;
    float d = sqrt(max(dot(v, v) - tca * tca, 0.0));
    /* depth of field: sharp just in front of the middle */
    float away = clamp(abs(b.z - 0.3) / 1.15, 0.0, 1.0);
    float soft = 0.004 + 0.3 * pow(away, 1.5);
    float R = b.w + soft;
    if (d > R || b.w < 0.004) continue;
    float cov = smoothstep(R, max(b.w - soft, 0.0), d);
    float crisp = 1.0 - smoothstep(0.01, 0.12, soft);

    vec3 q = ro + rd * (tca - sqrt(max(b.w * b.w - d * d, 0.0)));
    vec3 nb = normalize(q - b.xyz);
    vec3 col = mix(u_from[k], u_to[k], smoothstep(-0.7, 0.9, dot(nb, vec3(0.5, -0.75, 0.43))));

    float chord = sqrt(max(1.0 - d * d / (R * R), 0.0));
    vec3 absorb = pow(max(col, vec3(0.04)), vec3(2.7 * chord));
    T *= mix(vec3(1.0), absorb, cov);
    glow += col * (1.0 - absorb) * 0.3 * cov;

    /* lit from the upper left, shaded underneath */
    glow += col * max(dot(nb, LIGHT), 0.0) * 0.16 * cov;
    T *= 1.0 - 0.28 * cov * smoothstep(0.1, 1.0, dot(nb, -LIGHT));
    float edge = exp(-pow((b.w - d) / (0.04 * b.w + 0.003), 2.0));
    float fb = pow(1.0 - abs(dot(nb, -rd)), 3.0);
    rim += (mix(col, vec3(1.0), 0.7) * edge * 0.3
          + env(reflect(rd, nb)) * fb * 0.3
          + vec3(pow(max(dot(reflect(rd, nb), LIGHT), 0.0), 60.0)) * 0.6) * crisp * cov * T;
  }
  /* leave through the back of the glass */
  float h = dot(ro, rd);
  float tb = -h + sqrt(max(h * h - dot(ro, ro) + 1.0, 0.0));
  vec3 pb = ro + rd * tb;
  vec3 out_ = refract(rd, -normalize(pb), 1.6);
  if (dot(out_, out_) < 0.5) out_ = reflect(rd, -normalize(pb));
  /* the glass itself is tinted, deeper where there's more of it */
  vec3 body = mix(mix(u_c0, u_c3, smoothstep(-0.8, 0.6, pb.x)), u_c1, smoothstep(0.7, -0.7, pb.y));
  vec3 behind = mix(u_bg, env(out_), 0.5) * pow(body, vec3(0.75 * tb));
  return behind * T + glow * (0.35 + 0.65 * T) + rim;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / (0.5 * u_res.y);
  float screenR = CAM / sqrt(CAM * CAM - 1.0);
  vec2 p = uv * (screenR / FILL);
  float px = 2.0 / u_res.y * (screenR / FILL);
  float alpha = smoothstep(screenR + px, screenR - px, length(p));
  if (alpha <= 0.0) { gl_FragColor = vec4(0.0); return; }
  /* small orbs keep the colour and lose the fine cuts */
  float detail = smoothstep(50.0, 170.0, u_res.y);

  vec3 ro = vec3(0.0, 0.0, CAM);
  vec2 pc = p * min(1.0, screenR * 0.999 / max(length(p), 1e-5));
  vec3 rd = normalize(vec3(pc, 0.0) - ro);
  float b = dot(ro, rd);
  vec3 p1 = ro + rd * (-b - sqrt(max(b * b - dot(ro, ro) + 1.0, 0.0)));
  vec3 n = normalize(p1);
  float facing = max(dot(-rd, n), 0.0);

  /* facets: the nearest of a spiral of directions around the crown */
  vec3 axis = normalize(vec3(0.1, 0.8, 0.59));
  vec3 ux = normalize(cross(axis, vec3(0.0, 0.0, 1.0)));
  vec3 uy = cross(axis, ux);
  float best = -1.0, next = -1.0;
  vec3 cut = n;
  for (int k = 0; k < FACETS; k++) {
    float i = float(k);
    float h = 1.0 - (i + 0.4) / float(FACETS) * 0.62;
    float ang = i * 2.39996 + u_seed + rnd(i * 7.9) * 0.7;
    vec3 c = normalize(axis * h + sqrt(1.0 - h * h) * (ux * cos(ang) + uy * sin(ang)));
    float m = dot(n, c);
    if (m > best) { next = best; best = m; cut = c; }
    else if (m > next) next = m;
  }
  float crown = smoothstep(0.42, 0.8, dot(n, axis)) * detail;
  float seam = (1.0 - smoothstep(0.0, 0.003 + 0.6 * px, best - next)) * crown;
  vec3 ns = normalize(mix(n, cut, 0.85 * crown));

  /* bend each wavelength by its own amount; more apart at the crown */
  float spread = mix(0.2, 0.44, detail) + 0.2 * crown;
  vec3 col = vec3(0.0);
  for (int k = 0; k < BANDS; k++) {
    float x = float(k) / float(BANDS - 1);
    vec3 w = max(1.0 - 2.0 * abs(vec3(x) - vec3(0.0, 0.5, 1.0)), 0.0) / vec3(1.8, 2.4, 1.8);
    col += trace(p1, refract(rd, ns, 1.0 / (1.56 + spread * (x - 0.5))), u_time) * w;
  }

  /* inner shadow: hugs the wall, heaviest away from the light */
  float wall = pow(1.0 - facing, 1.5);
  float dark = smoothstep(-0.5, 0.9, dot(n, -LIGHT));
  col *= mix(vec3(1.0), u_c0 * 0.28, clamp(wall * (0.4 + 1.5 * dark), 0.0, 0.92));
  /* and the light that made it through pools on the far side */
  float pool = pow(max(dot(n, normalize(vec3(0.5, -0.62, 0.6))), 0.0), 9.0);
  col += mix(u_c2, vec3(1.0), 0.35) * pool * 0.5;

  /* facets catch the light one by one, with a bright seam between */
  float glint = pow(max(dot(reflect(rd, normalize(mix(n, cut, 0.6))), LIGHT), 0.0), 14.0);
  col += vec3(1.0) * crown * (glint * 0.2 + seam * 0.22 * glint);

  col = mix(col, env(reflect(rd, n)), 0.04 + 0.9 * pow(1.0 - facing, 4.5));
  col += vec3(pow(max(dot(reflect(rd, n), LIGHT), 0.0), 240.0)) * 0.9;
  col += vec3(pow(max(dot(reflect(rd, n), LIGHT), 0.0), 14.0)) * 0.12;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

const BALLS = 15;

/* A ball's fixed random traits, from the agent's seed */
const trait = (seed: number, n: number) => {
  const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const ramp = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const TAU = Math.PI * 2;

/* Where every ball is at time t. Worked out once per orb per frame, so
 * the shader only has to look them up. */
function ballsAt(out: Float32Array, seed: number, t: number, thinking: number, waiting: number) {
  for (let i = 0; i < BALLS; i++) {
    const a = trait(seed, i * 1.7);
    const e = trait(seed, i * 2.3);
    const f = trait(seed, i * 3.1);
    const g = trait(seed, i * 4.7);
    let r = 0.09 + 0.31 * a ** 1.7;

    /* idle: swirl around a tilted axis, inner balls a little faster */
    const reach = (0.94 - r) * e ** 0.45;
    const el = (f * 2 - 1) * 1.3;
    const az = g * TAU + t * (0.18 + 0.36 * (1 - reach));
    const sy = Math.sin(el) * 0.9;
    const sz = Math.cos(el) * Math.sin(az);
    const idle = [reach * Math.cos(el) * Math.cos(az), reach * (sy * 0.9 + sz * 0.43), reach * (sz * 0.9 - sy * 0.43)];

    /* waiting: no swirl. Each rises and sinks on its own time */
    const still = g * TAU + t * 0.07;
    const wait = [
      reach * 0.82 * Math.cos(el) * Math.cos(still) + 0.07 * Math.sin(t * 0.55 + f * TAU),
      reach * 0.57 * Math.sin(el) + 0.17 * Math.sin(t * (0.75 + 0.35 * e) + g * TAU),
      reach * 0.82 * Math.cos(el) * Math.sin(still) + 0.09 * Math.cos(t * 0.5 + a * TAU),
    ];

    /* thinking: the first six are two sides of a conversation, and
     * whichever is speaking swells. The rest bubble from side to side. */
    let think: number[];
    let rt: number;
    const side = (i % 2) * 2 - 1;
    if (i < 6) {
      const n = Math.floor(i / 2);
      const speaking = ramp(-0.2, 0.9, Math.sin(t * 2.1) * side);
      const flutter = Math.sin(t * (6 + n * 1.7) + g * TAU) * speaking;
      rt = (0.2 + 0.1 * f) * (0.78 + 0.45 * speaking + 0.07 * flutter);
      think = [side * (0.46 - 0.1 * speaking), (n - 1) * 0.3 + 0.07 * Math.sin(t * 1.9 + n * 2), 0.18 * Math.cos(t * 1.4 + n * 2.1 + side)];
    } else {
      const life = (t * (0.3 + 0.25 * e) + g) % 1;
      const bow = Math.sin(life * Math.PI);
      rt = (0.05 + 0.08 * a) * ramp(0, 0.2, life) * (1 - ramp(0.8, 1, life));
      think = [side * (life - 0.5), -0.45 + 0.75 * life + bow * (0.2 + 0.25 * f), (f - 0.4) * 0.9 * bow];
    }

    const at = [0, 1, 2].map((k) => {
      const rest = idle[k] + (wait[k] - idle[k]) * waiting;
      return rest + (think[k] - rest) * thinking;
    });
    r += (rt - r) * thinking;
    /* nothing pokes out through the glass */
    const hold = Math.min(1, (0.97 - r) / Math.max(Math.hypot(at[0], at[1], at[2]), 1e-4));
    out.set([at[0] * hold, at[1] * hold, at[2] * hold, r], i * 4);
  }
}

const ORB_VERT = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

/** oklch → sRGB 0..1, for handing flavour colours to the shader */
function oklchRgb(l: number, c: number, h: number): [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  const gamma = (v: number) => {
    const x = Math.min(1, Math.max(0, v));
    return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
  };
  return [gamma(lin[0]), gamma(lin[1]), gamma(lin[2])];
}

type OrbJob = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  seed: number;
  bg: [number, number, number];
  colors: [number, number, number][];
  from: number[]; // each ball's two colours, flat rgb
  to: number[];
  moving: boolean; // false when motion is reduced
  think: number; // 0–1, eased toward the state each frame
  wait: number;
  state: AvatarState;
  time: number;
  visible: boolean;
  dirty: boolean;
};

/* One hidden WebGL canvas renders every marble on the page, one after
 * another, and copies each into its own 2D canvas. Browsers cap live
 * WebGL contexts at about 16, so a roster of agents can't each own one. */
const orbRenderer = (() => {
  let gl: WebGLRenderingContext | null = null;
  let glCanvas: HTMLCanvasElement | null = null;
  let loc: Record<string, WebGLUniformLocation | null> = {};
  let failed = false;
  const balls = new Float32Array(BALLS * 4);
  const jobs = new Set<OrbJob>();
  let frame = 0;
  let last = 0;

  function init() {
    if (gl || failed) return !!gl;
    glCanvas = document.createElement("canvas");
    gl = glCanvas.getContext("webgl", { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
    if (!gl) {
      failed = true;
      return false;
    }
    const compile = (type: number, src: string) => {
      const sh = gl!.createShader(type)!;
      gl!.shaderSource(sh, src);
      gl!.compileShader(sh);
      return sh;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, ORB_VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, ORB_FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      failed = true;
      gl = null;
      return false;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    for (const k of ["u_res", "u_time", "u_seed", "u_ball", "u_from", "u_to", "u_bg", "u_c0", "u_c1", "u_c2", "u_c3"])
      loc[k] = gl.getUniformLocation(prog, k);
    return true;
  }

  function draw(job: OrbJob) {
    if (!gl || !glCanvas) return;
    const w = job.canvas.width;
    if (!w) return;
    if (glCanvas.width < w || glCanvas.height < w) {
      glCanvas.width = Math.max(glCanvas.width, w);
      glCanvas.height = Math.max(glCanvas.height, w);
    }
    gl.viewport(0, 0, w, w);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(loc.u_res, w, w);
    gl.uniform1f(loc.u_time, job.time);
    gl.uniform1f(loc.u_seed, job.seed);
    ballsAt(balls, job.seed, job.time, job.think, job.wait);
    gl.uniform4fv(loc.u_ball, balls);
    gl.uniform3fv(loc.u_from, job.from);
    gl.uniform3fv(loc.u_to, job.to);
    gl.uniform3fv(loc.u_bg, job.bg);
    job.colors.forEach((c, i) => gl!.uniform3fv(loc[`u_c${i}`], c));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    job.ctx.clearRect(0, 0, w, w);
    job.ctx.drawImage(glCanvas, 0, glCanvas.height - w, w, w, 0, 0, w, w);
    job.dirty = false;
  }

  function tick(now: number) {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    for (const job of jobs) {
      const think = job.state === "Working" ? 1 : 0;
      const wait = job.state === "Waiting" ? 1 : 0;
      if (job.moving) {
        /* the balls flow from one behaviour into the next */
        const k = 1 - Math.exp(-dt * 5);
        job.time += dt;
        job.think += (think - job.think) * k;
        job.wait += (wait - job.wait) * k;
      } else {
        job.think = think;
        job.wait = wait;
      }
      if (job.visible && (job.moving || job.dirty)) draw(job);
    }
    frame = jobs.size ? requestAnimationFrame(tick) : 0;
  }

  return {
    add(job: OrbJob) {
      if (!init()) return false;
      jobs.add(job);
      if (!frame) {
        last = 0;
        frame = requestAnimationFrame(tick);
      }
      return true;
    },
    remove(job: OrbJob) {
      jobs.delete(job);
    },
  };
})();

function Orb({ a, size, state, reduced }: { a: Agent; size: number; state: AvatarState; reduced: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const jobRef = useRef<OrbJob | null>(null);
  const f = a.flavor;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(size * dpr);
    const colors = f.orb.map((h) => oklchRgb(f.ol, f.oc, h));
    const pick = (k: number) => colors[k < 0.34 ? 0 : k < 0.6 ? 1 : k < 0.83 ? 2 : 3];
    const hues = Array.from({ length: BALLS }, (_, i) => trait(a.seed, i * 5.3));
    const job: OrbJob = {
      canvas,
      ctx,
      seed: a.seed,
      bg: oklchRgb(f.bgL, f.c * 0.35, f.h),
      colors,
      from: hues.flatMap((h) => pick(h)),
      to: hues.flatMap((h) => pick((h + 0.41) % 1)),
      moving: false,
      think: 0,
      wait: 0,
      state: "Idle",
      time: a.seed * 40,
      visible: true,
      dirty: true,
    };
    jobRef.current = job;
    if (!orbRenderer.add(job)) return;
    const io = new IntersectionObserver(([e]) => {
      job.visible = e.isIntersecting;
      job.dirty = true;
    });
    io.observe(canvas);
    return () => {
      io.disconnect();
      orbRenderer.remove(job);
      jobRef.current = null;
    };
  }, [a, f, size]);

  useEffect(() => {
    if (jobRef.current) {
      jobRef.current.moving = !reduced;
      jobRef.current.state = state;
      jobRef.current.dirty = true;
    }
  }, [state, reduced, a, size]);

  return (
    <span className="absolute inset-0 block">
      {/* glass casts a soft, tinted shadow */}
      <span
        className="absolute rounded-full"
        style={{
          left: "20%",
          right: "20%",
          bottom: "0%",
          height: "10%",
          background: `radial-gradient(closest-side, oklch(${Math.min(0.7, f.ol)} ${f.oc} ${f.orb[0]} / 0.4), transparent)`,
          filter: `blur(${size * 0.02}px)`,
        }}
      />
      {/* shown until the marble draws, and if WebGL is unavailable */}
      <span
        className="absolute inset-[3%] rounded-full"
        style={{ background: `radial-gradient(circle at 40% 35%, oklch(${Math.min(0.99, f.bgL + 0.04)} ${f.c * 0.3} ${f.h}), oklch(${f.ol} ${f.oc} ${f.orb[0]}))` }}
      />
      <canvas ref={canvasRef} aria-hidden className="absolute inset-0 block h-full w-full" />
    </span>
  );
}

/* ── the avatar ───────────────────────────────────────── */

export function AgentFace({
  name,
  salt = 0,
  size,
  state = "Idle",
  look = "Orb",
}: {
  name: string;
  salt?: number;
  size: number;
  state?: AvatarState;
  look?: AvatarLook;
}) {
  const a = useMemo(() => buildAgent(name, salt), [name, salt]);
  const reduced = useReducedMotion();
  const badge = Math.max(6, Math.min(12, Math.round(size * 0.16)));
  /* the badge sits on the glass cap's corner, or on the orb's rim */
  const at: CSSProperties =
    look === "Keycap"
      ? { top: size * 0.13 - badge / 2, left: size * 0.8 - badge / 2 }
      : { top: size * 0.17 - badge / 2, left: size * 0.83 - badge / 2 };

  return (
    <span
      role="img"
      aria-label={`${name}'s avatar`}
      data-state={state}
      className="p-fa relative inline-block shrink-0 align-middle"
      style={{ width: size, height: size }}
    >
      {look === "Keycap" ? (
        <Keycap a={a} size={size} state={state} reduced={reduced} />
      ) : (
        <Orb a={a} size={size} state={state} reduced={reduced} />
      )}
      <span
        aria-hidden
        className="absolute rounded-full bg-orange transition-opacity duration-200"
        style={{
          ...at,
          width: badge,
          height: badge,
          boxShadow: `0 0 0 ${size < 28 ? 1.5 : 2}px var(--surface)`,
          opacity: state === "Waiting" ? 1 : 0,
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

export const AVATAR_CSS = `
  .p-fa-blink {
    transform-box: fill-box;
    transform-origin: center;
    animation-name: p-fa-blink;
    animation-iteration-count: infinite;
    animation-timing-function: ease-in-out;
  }
  @keyframes p-fa-blink {
    0%, 94%, 100% { transform: scaleY(1); }
    96% { transform: scaleY(0.08); }
    98% { transform: scaleY(1.12); }
  }
  .p-fa-happy, .p-fa-grin { opacity: 0; }
  .p-fa-open, .p-fa-rest, .p-fa-happy, .p-fa-grin { transition: opacity 150ms ${EASE}; }
  .p-fa-in { animation: fade-in 200ms ${EASE} both; }
  .p-fa:not([data-state="Working"]):hover .p-fa-open,
  .p-fa:not([data-state="Working"]):hover .p-fa-rest { opacity: 0; }
  .p-fa:not([data-state="Working"]):hover .p-fa-happy,
  .p-fa:not([data-state="Working"]):hover .p-fa-grin { opacity: 1; }
  .p-fa-press { animation: p-fa-press 700ms ${EASE} infinite; }
  @keyframes p-fa-press {
    0%, 55%, 100% { transform: translateY(0); }
    25% { transform: translateY(4px); }
  }
  .p-fa-hop { animation: p-fa-hop 1800ms ${EASE} infinite; }
  @keyframes p-fa-hop {
    0%, 60%, 100% { transform: translateY(0); }
    25% { transform: translateY(-4px); }
  }
  @media (prefers-reduced-motion: reduce) {
    .p-fa-blink, .p-fa-press, .p-fa-hop { animation: none !important; }
  }
`;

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

export default function AgentAvatar({ variant }: { variant?: string }) {
  const look: AvatarLook = variant === "Keycap" ? "Keycap" : "Orb";
  const [state, setState] = useState<AvatarState>("Idle");
  const [salt, setSalt] = useState(0);
  const [auto, setAuto] = useState(true);
  const name = "Scoop Ops";
  const spec = useMemo(() => buildAgent(name, salt), [salt]);

  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(
      () => setState((s) => STATES[(STATES.indexOf(s) + 1) % STATES.length]),
      4200,
    );
    return () => clearTimeout(t);
  }, [auto, state]);

  const takeOver = () => setAuto(false);

  return (
    <div
      className="mb-9 w-full max-w-[480px] rounded-window bg-surface p-4 shadow-card"
      onPointerDown={takeOver}
      onKeyDown={takeOver}
    >
      <style>{AVATAR_CSS}</style>

      {/* hero: one agent at three sizes */}
      <div className="flex flex-wrap items-end gap-x-5 gap-y-1">
        {[28, 44, 104].map((s) => (
          <div key={s} className="flex flex-col items-center gap-1.5">
            <AgentFace name={name} salt={salt} size={s} state={state} look={look} />
            <span className="font-mono text-[10.5px] text-ink-3 tabular-nums">{s}</span>
          </div>
        ))}
        <div className="mb-5 min-w-0 flex-[1_1_170px]">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-medium text-ink">{name}</span>
            {salt > 0 && <span className="font-mono text-[11px] text-ink-3 tabular-nums">#{salt}</span>}
          </div>
          <p aria-live="polite" className="mt-0.5 truncate text-[12px] text-ink-3">
            {STATUS[state]}
          </p>
          <p className="mt-1.5 truncate text-[11.5px] text-ink-3">
            {spec.flavor.name} {look.toLowerCase()}
            {look === "Keycap" && spec.face.blush ? " · blushing" : ""}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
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
      <div className="mt-4 flex flex-wrap justify-center gap-x-1 gap-y-3 border-t border-line pt-4">
        {ROSTER.map((r) => (
          <div key={r.name} className="flex min-w-16 flex-1 flex-col items-center gap-2 text-center">
            <AgentFace name={r.name} size={48} state={r.state} look={look} />
            <span className="text-[11.5px] leading-tight text-ink-2">{r.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
