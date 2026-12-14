"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/atoms/Button";
import { SegmentedControl } from "@/components/atoms/SegmentedControl";

/* ─────────────────────────────────────────────────────────
 * AGENT AVATAR — a glass marble grown from a name
 *
 * A ray-traced glass marble (WebGL) with coloured glass balls
 * swirling inside. Strong refraction with colour fringing,
 * colour from absorption (deepest where the glass is thickest),
 * and a bright fresnel rim.
 *
 * The name seeds the flavour (Blueberry, Pistachio, Sherbet,
 * Bubblegum, Ube, Lemon, Mint, Licorice) and where the balls
 * sit. Same name → same agent.
 *
 * States:
 *   idle      the balls drift in a slow swirl
 *   working   they swirl 3× faster
 *   waiting   the marble hops (1.8s) and an orange badge
 *             fades in (200ms)
 *
 * Reduced motion: no swirl or hop; the badge still fades.
 *
 * Flavour colours are a material, like the inline tool marks,
 * so they're fixed values. Badges, rings and text use tokens.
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

/* ── flavours ─────────────────────────────────────────── */

/* h and c tint the glass, orb holds the hues of the balls inside */
const FLAVORS = [
  { name: "Blueberry", h: 258, c: 0.2, orb: [268, 255, 285, 330], ol: 0.72, oc: 0.17, bgL: 0.94 },
  { name: "Pistachio", h: 145, c: 0.15, orb: [145, 130, 35, 170], ol: 0.82, oc: 0.15, bgL: 0.96 },
  { name: "Sherbet", h: 45, c: 0.17, orb: [45, 30, 75, 20], ol: 0.78, oc: 0.16, bgL: 0.95 },
  { name: "Bubblegum", h: 355, c: 0.17, orb: [355, 330, 15, 250], ol: 0.74, oc: 0.17, bgL: 0.95 },
  { name: "Ube", h: 296, c: 0.17, orb: [295, 270, 330, 250], ol: 0.7, oc: 0.17, bgL: 0.93 },
  { name: "Lemon", h: 98, c: 0.16, orb: [98, 90, 75, 105], ol: 0.86, oc: 0.16, bgL: 0.95 },
  { name: "Mint", h: 172, c: 0.12, orb: [172, 160, 200, 145], ol: 0.8, oc: 0.13, bgL: 0.95 },
  { name: "Licorice", h: 262, c: 0.012, orb: [262, 262, 262, 262], ol: 0.22, oc: 0.01, bgL: 0.92 },
] as const;

function buildAgent(name: string, salt: number) {
  const r = rng(hash(`${name.trim().toLowerCase() || "agent"}·${salt}`));
  const flavor = FLAVORS[Math.floor(r() * FLAVORS.length)];
  for (let i = 0; i < 4; i++) r(); // later rolls are better mixed
  const seed = r() * 100; // lays out the balls inside
  return { flavor, seed };
}

type Agent = ReturnType<typeof buildAgent>;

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

/* ── orb: a ray-traced glass marble ───────────────────── */

/* One fragment shader draws a glass sphere with coloured glass balls
 * swirling inside. Per pixel: a perspective ray hits the outer sphere
 * and bends in hard (once per colour channel, so edges fringe); each
 * ball it passes absorbs light by how much glass it crosses; then the
 * ray leaves through the back into a bright studio, and the outer
 * surface adds its reflection and fresnel rim.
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
const int N = 16;
const float CAM = 5.0;
const float FILL = 0.94; // the sphere's share of the canvas

float rnd(float n) { return fract(sin(n * 127.1 + u_seed * 311.7) * 43758.5453); }

vec3 palette(float k) {
  return k < 0.3 ? u_c0 : k < 0.55 ? u_c1 : k < 0.8 ? u_c2 : u_c3;
}

/* a bright studio: white above, the flavour's tint below, one softbox */
vec3 env(vec3 d) {
  vec3 c = mix(u_bg * 0.86, vec3(1.0), smoothstep(-0.7, 0.75, d.y) * 0.75);
  float box = smoothstep(0.5, 0.0, length((d.xy - vec2(-0.45, 0.62)) * vec2(1.0, 1.7)));
  return c + vec3(box) * 0.35;
}

/* ball i: xyz = centre inside the unit sphere, w = radius. They fill
 * the whole volume, right out to the glass, and swirl around a tilted
 * axis — inner balls a little faster. */
vec4 ball(float i, float t) {
  float r = mix(0.08, 0.3, pow(rnd(i * 1.7), 1.5));
  float reach = (0.96 - r) * pow(rnd(i * 2.3), 0.45);
  float el = (rnd(i * 3.1) * 2.0 - 1.0) * 1.3;
  float az = rnd(i * 4.7) * 6.2832 + t * (0.25 + 0.45 * (1.0 - reach));
  vec3 c = reach * vec3(cos(el) * cos(az), sin(el) * 0.9, cos(el) * sin(az));
  float tilt = -0.45;
  c.yz = vec2(c.y * cos(tilt) - c.z * sin(tilt), c.y * sin(tilt) + c.z * cos(tilt));
  return vec4(c, r);
}

/* Colour comes from absorption: light passing through a ball loses
 * the colours it doesn't share, more so the further it travels, so a
 * ball is deepest through its middle and pale at its edge. A thin
 * bright line marks each edge. Absorption multiplies, so the order the
 * balls are met in doesn't matter. */
vec3 trace(vec3 ro, vec3 rd, float t) {
  vec3 T = vec3(1.0);
  vec3 rim = vec3(0.0);
  vec3 glow = vec3(0.0);
  for (int k = 0; k < N; k++) {
    float i = float(k);
    vec4 b = ball(i, t);
    vec3 v = b.xyz - ro;
    float tca = dot(v, rd);
    if (tca < 0.0) continue;
    float d = sqrt(max(dot(v, v) - tca * tca, 0.0));
    float soft = 0.003 + 0.03 * max(0.0, -b.z - 0.35);
    if (d > b.w + soft) continue;
    float cov = smoothstep(b.w + soft, b.w - soft, d);
    vec3 col = palette(rnd(i * 5.3));
    float chord = 2.0 * sqrt(max(b.w * b.w - d * d, 0.0));
    vec3 absorb = pow(max(col, vec3(0.03)), vec3(2.0 * chord / (0.3 + b.w)));
    T *= mix(vec3(1.0), absorb, cov);
    /* glass also scatters a little of its own colour back out, so
     * overlaps stay luminous instead of going dark */
    glow += col * (1.0 - absorb) * 0.32 * cov;
    float edge = exp(-pow((b.w - d) / (0.035 * b.w + soft + 0.0015), 2.0));
    rim += mix(col, vec3(1.0), 0.7) * edge * 0.18 * cov;
    /* each ball is a little glass sphere too: it reflects the studio,
     * mostly toward its edge, with a small highlight up and left */
    vec3 q = ro + rd * (tca - sqrt(max(b.w * b.w - d * d, 0.0)));
    vec3 nb = normalize(q - b.xyz);
    float fb = pow(1.0 - abs(dot(nb, -rd)), 3.0);
    vec3 Lb = normalize(vec3(-0.5, 0.65, 0.6));
    rim += (env(reflect(rd, nb)) * fb * 0.32 + vec3(pow(max(dot(reflect(rd, nb), Lb), 0.0), 70.0)) * 0.45) * cov * T;
  }
  /* leave through the back of the glass */
  float tb = -dot(ro, rd) + sqrt(max(dot(ro, rd) * dot(ro, rd) - dot(ro, ro) + 1.0, 0.0));
  vec3 pb = ro + rd * tb;
  vec3 out_ = refract(rd, -normalize(pb), 1.8);
  if (dot(out_, out_) < 0.5) out_ = reflect(rd, -normalize(pb));
  vec3 behind = mix(u_bg, env(out_), 0.45);
  return behind * T + glow * T + rim;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / (0.5 * u_res.y);
  float screenR = CAM / sqrt(CAM * CAM - 1.0);
  vec2 p = uv * (screenR / FILL);
  float px = 2.0 / u_res.y * (screenR / FILL);
  float alpha = smoothstep(screenR + px, screenR - px, length(p));
  if (alpha <= 0.0) { gl_FragColor = vec4(0.0); return; }

  vec3 ro = vec3(0.0, 0.0, CAM);
  vec2 pc = p * min(1.0, screenR * 0.999 / max(length(p), 1e-5));
  vec3 rd = normalize(vec3(pc, 0.0) - ro);
  float b = dot(ro, rd);
  float th = -b - sqrt(max(b * b - dot(ro, ro) + 1.0, 0.0));
  vec3 p1 = ro + rd * th;
  vec3 n = normalize(p1);
  float facing = max(dot(-rd, n), 0.0);

  /* strong refraction, split per channel for colour fringing */
  vec3 col;
  vec3 rR = refract(rd, n, 1.0 / 1.77);
  vec3 rG = refract(rd, n, 1.0 / 1.8);
  vec3 rB = refract(rd, n, 1.0 / 1.83);
  col.r = trace(p1, rR, u_time).r;
  col.g = trace(p1, rG, u_time).g;
  col.b = trace(p1, rB, u_time).b;

  vec3 refl = env(reflect(rd, n));
  float fres = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
  col = mix(col, refl, fres);
  col += vec3(1.0) * pow(1.0 - facing, 4.0) * 0.55;
  vec3 L = normalize(vec3(-0.5, 0.65, 0.6));
  col += vec3(1.0) * pow(max(dot(reflect(rd, n), L), 0.0), 220.0) * 0.6;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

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
  speed: number; // 0 when motion is reduced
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
    for (const k of ["u_res", "u_time", "u_seed", "u_bg", "u_c0", "u_c1", "u_c2", "u_c3"])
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
      job.time += dt * job.speed;
      if (job.visible && (job.speed > 0 || job.dirty)) draw(job);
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
  const speed = reduced ? 0 : state === "Working" ? 3.2 : 1;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(size * dpr);
    const job: OrbJob = {
      canvas,
      ctx,
      seed: a.seed,
      bg: oklchRgb(f.bgL, f.c * 0.35, f.h),
      colors: f.orb.map((h) => oklchRgb(f.ol, f.oc, h)),
      speed: 0,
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
      jobRef.current.speed = speed;
      jobRef.current.dirty = true;
    }
  }, [speed]);

  return (
    <span className={`absolute inset-0 block ${state === "Waiting" && !reduced ? "p-fa-hop" : ""}`}>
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
}: {
  name: string;
  salt?: number;
  size: number;
  state?: AvatarState;
}) {
  const a = useMemo(() => buildAgent(name, salt), [name, salt]);
  const reduced = useReducedMotion();
  const badge = Math.max(6, Math.min(12, Math.round(size * 0.16)));
  return (
    <span
      role="img"
      aria-label={`${name}'s avatar`}
      data-state={state}
      className="p-fa relative inline-block shrink-0 align-middle"
      style={{ width: size, height: size }}
    >
      <Orb a={a} size={size} state={state} reduced={reduced} />
      <span
        aria-hidden
        className="absolute rounded-full bg-orange transition-opacity duration-200"
        style={{
          top: size * 0.17 - badge / 2,
          left: size * 0.83 - badge / 2,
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
  .p-fa-hop { animation: p-fa-hop 1800ms ${EASE} infinite; }
  @keyframes p-fa-hop {
    0%, 60%, 100% { transform: translateY(0); }
    25% { transform: translateY(-4%); }
  }
  @media (prefers-reduced-motion: reduce) {
    .p-fa-hop { animation: none; }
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

export default function AgentAvatar(_props: { variant?: string }) {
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
      <style>{AVATAR_CSS}</style>

      {/* hero: one agent at three sizes */}
      <div className="flex flex-wrap items-end gap-x-5 gap-y-1">
        {[28, 44, 104].map((s) => (
          <div key={s} className="flex flex-col items-center gap-1.5">
            <AgentFace name={name} salt={salt} size={s} state={state} />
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
            {spec.flavor.name} marble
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
            <AgentFace name={r.name} size={48} state={r.state} />
            <span className="text-[11.5px] leading-tight text-ink-2">{r.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
