import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { juzOfSurah, SURAH_COUNT, surahName } from "../core/quran";
import { speciesOf, treeView, type TreeView } from "../core/garden";
import type { AppState } from "../core/store";
import { season, skyPhase, type SkyPhase } from "../core/time";
import { MiniTree } from "../ui/trees";
import { Icon } from "../ui/common";

/**
 * الحديقة: جزيرة عائمة في السماء، عليها ممر حجري واحد بترتيب المصحف،
 * وكل جزء حوض مسوّر بجانبه بوابة خشبية عليها رقمه. منظور إيزومتري ثابت.
 */

const K = 7;
const BED = 10;
const GAP = 5;
const COLS = 5;
const CLIFF = 46;

const iso = (x: number, y: number): [number, number] => [(x - y) * K, (x + y) * K * 0.5];
const poly = (pts: [number, number][]) => pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ") + "Z";

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

interface Bed {
  j: number;
  x: number;
  y: number;
  surahs: number[];
}

interface Plant {
  s: number;
  sx: number;
  sy: number;
  scale: number;
}

function buildLayout() {
  const bySurah: number[][] = Array.from({ length: 30 }, () => []);
  for (let s = 1; s <= SURAH_COUNT; s++) bySurah[juzOfSurah(s) - 1].push(s);
  const beds: Bed[] = [];
  const plants: Plant[] = [];
  for (let i = 0; i < 30; i++) {
    const row = Math.floor(i / COLS);
    const c = i % COLS;
    const col = row % 2 === 0 ? c : COLS - 1 - c;
    const x = (COLS - 1 - col) * (BED + GAP);
    const y = row * (BED + GAP);
    const surahs = bySurah[i];
    beds.push({ j: i + 1, x, y, surahs });
    const n = surahs.length;
    const cols = Math.max(1, Math.ceil(Math.sqrt(n)));
    const rows = Math.max(1, Math.ceil(n / cols));
    const step = (BED - 1) / Math.max(cols, rows);
    surahs.forEach((s, k) => {
      const cx = x + BED - 0.5 - step * (0.5 + (k % cols)) - (BED - 1 - step * cols) / 2;
      const cy = y + 0.5 + step * (0.5 + Math.floor(k / cols)) + (BED - 1 - step * rows) / 2;
      const [sx, sy] = iso(cx, cy);
      plants.push({ s, sx, sy, scale: Math.min(1.75, Math.max(0.62, (step * K) / 15)) });
    });
  }
  const maxX = (COLS - 1) * (BED + GAP) + BED;
  const maxY = 5 * (BED + GAP) + BED;
  const M = 3.5;
  const land = { x0: -M, y0: -M - 1.5, x1: maxX + M, y1: maxY + M };
  const pts = beds.map((b) => iso(b.x + BED / 2, b.y + BED / 2));
  const corners = [iso(land.x0, land.y0), iso(land.x1, land.y0), iso(land.x1, land.y1), iso(land.x0, land.y1)];
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const bounds = { x: Math.min(...xs) - 40, y: Math.min(...ys) - 70, w: Math.max(...xs) - Math.min(...xs) + 80, h: Math.max(...ys) - Math.min(...ys) + CLIFF + 110 };

  // زينة العشب: شجيرات وأزهار وصخور في الفجوات بين الأحواض
  const r = rng(7);
  const props: { kind: "bush" | "flowers" | "rock" | "tuft"; sx: number; sy: number; c: number }[] = [];
  for (const b of beds) {
    for (const [dx, dy] of [
      [BED + GAP / 2, 1.2],
      [BED + GAP / 2, BED - 1.2],
      [1.5, BED + GAP / 2],
      [BED - 1.5, BED + GAP / 2],
    ]) {
      const wx = b.x + dx + (r() - 0.5) * 1.6;
      const wy = b.y + dy + (r() - 0.5) * 1.6;
      if (wx > land.x1 - 1 || wy > land.y1 - 1) continue;
      const v = r();
      const [sx, sy] = iso(wx, wy);
      props.push({ kind: v < 0.35 ? "bush" : v < 0.7 ? "flowers" : v < 0.85 ? "rock" : "tuft", sx, sy, c: Math.floor(r() * 4) });
    }
  }
  const tufts: [number, number][] = [];
  for (let i = 0; i < 260; i++) tufts.push(iso(land.x0 + r() * (land.x1 - land.x0), land.y0 + r() * (land.y1 - land.y0)));
  return { beds, plants, pts, bounds, land, props, tufts };
}

type VB = { x: number; y: number; w: number; h: number };

const SKY: Record<SkyPhase, { top: string; mid: string; bottom: string; tint: string; tintA: number; label: string }> = {
  fajr: { top: "#f7a8a0", mid: "#fbc9a8", bottom: "#ffe9c4", tint: "#ff8f8f", tintA: 0.08, label: "ضوء الفجر" },
  duha: { top: "#5cc2f2", mid: "#93d9f5", bottom: "#d9f3f7", tint: "#fff", tintA: 0, label: "شمس الضحى" },
  asr: { top: "#f59a52", mid: "#f9c27a", bottom: "#fde3b0", tint: "#ff9b3d", tintA: 0.1, label: "الأصيل" },
  night: { top: "#0b1433", mid: "#1b2a5c", bottom: "#33467a", tint: "#0b1638", tintA: 0.42, label: "الليل" },
};

const FLOWER = ["#ff7aa2", "#ffd24a", "#ffffff", "#b388ff"];

interface Props {
  st: AppState;
  day: number;
  focus: number;
  focusTick: number;
  ghaith: boolean;
  onTree: (s: number) => void;
  highlight: Set<number>;
}

export function Garden({ st, day, focus, focusTick, ghaith, onTree, highlight }: Props) {
  const L = useMemo(buildLayout, []);
  const views = useMemo(() => {
    const m = new Map<number, TreeView>();
    for (let s = 1; s <= SURAH_COUNT; s++) if (st.ayat[s]) m.set(s, treeView(st, s, day));
    return m;
  }, [st, day]);
  const [phase, setPhase] = useState<SkyPhase>(skyPhase());
  useEffect(() => {
    const t = setInterval(() => setPhase(skyPhase()), 60000);
    return () => clearInterval(t);
  }, []);
  const seas = season();
  const sky = SKY[phase];
  const night = phase === "night";

  const svgRef = useRef<SVGSVGElement>(null);
  const [vb, setVb] = useState<VB>(L.bounds);
  const vbRef = useRef(vb);
  vbRef.current = vb;
  const anim = useRef(0);

  const animateTo = (to: VB) => {
    cancelAnimationFrame(anim.current);
    if (st.reduceMotion) return setVb(to);
    const from = vbRef.current;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 900);
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      setVb({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e, h: from.h + (to.h - from.h) * e });
      if (k < 1) anim.current = requestAnimationFrame(tick);
    };
    anim.current = requestAnimationFrame(tick);
  };
  const aspect = () => {
    const el = svgRef.current;
    return el ? el.clientWidth / Math.max(1, el.clientHeight) : 1;
  };
  const fit = (cx: number, cy: number, w: number): VB => {
    const h = w / aspect();
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  };
  const focusBed = (j: number) => {
    const b = L.beds[j - 1];
    const [cx, cy] = iso(b.x + BED / 2, b.y + BED / 2);
    // على الجوال (شاشة طولية) نكبّر بحيث يملأ الحوض العرض
    const w = aspect() < 0.8 ? BED * K * 3.4 : BED * K * 6;
    animateTo(fit(cx, cy - 18, w));
  };
  const showMap = () => {
    const b = L.bounds;
    animateTo(fit(b.x + b.w / 2, b.y + b.h / 2, Math.max(b.w, b.h * aspect())));
  };
  useEffect(() => {
    focusBed(juzOfSurah(focus));
  }, [focus, focusTick]);

  // سحب وتكبير باللمس والفأرة
  const pointers = useRef(new Map<number, [number, number]>());
  const pinch = useRef<{ d: number; vb: VB } | null>(null);
  const moved = useRef(false);
  const clampW = (w: number) => Math.max(110, Math.min(L.bounds.w * 1.5, w));
  const onDown = (e: PointerEvent) => {
    pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    moved.current = false;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), vb: vbRef.current };
    }
  };
  const onMove = (e: PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const el = svgRef.current!;
    const scale = vbRef.current.w / el.clientWidth;
    pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const f = pinch.current.d / Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1]));
      const v = pinch.current.vb;
      const w = clampW(v.w * f);
      const h = (w * v.h) / v.w;
      setVb({ x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h });
      moved.current = true;
      return;
    }
    const dx = e.clientX - prev[0];
    const dy = e.clientY - prev[1];
    if (Math.abs(dx) + Math.abs(dy) > 3) moved.current = true;
    if (!moved.current) return;
    cancelAnimationFrame(anim.current);
    setVb((v) => ({ ...v, x: v.x - dx * scale, y: v.y - dy * scale }));
  };
  const onUp = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const zoom = (f: number) => {
    const v = vbRef.current;
    const w = clampW(v.w * f);
    const h = (w * v.h) / v.w;
    animateTo({ x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h });
  };
  useEffect(() => {
    const el = svgRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = vbRef.current;
      const w = clampW(v.w * Math.exp(e.deltaY * 0.0015));
      const h = (w * v.h) / v.w;
      const r = el.getBoundingClientRect();
      const px = v.x + ((e.clientX - r.left) / r.width) * v.w;
      const py = v.y + ((e.clientY - r.top) / r.height) * v.h;
      cancelAnimationFrame(anim.current);
      setVb({ x: px - ((px - v.x) * w) / v.w, y: py - ((py - v.y) * h) / v.h, w, h });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const detail = vb.w < BED * K * 7;
  const decor = new Set(st.decor);
  const lanterns = night || seas === "ramadan" || seas === "ramadan-last10";
  const stars = useMemo(() => {
    const r = rng(3);
    return Array.from({ length: seas === "ramadan-last10" ? 110 : 60 }, () => ({ x: r() * 100, y: r() * 55, s: 1 + r() * 2.2, d: r() * 4 }));
  }, [seas]);

  const { land } = L;
  const top = [iso(land.x0, land.y0), iso(land.x1, land.y0), iso(land.x1, land.y1), iso(land.x0, land.y1)];
  const down = (p: [number, number], d: number): [number, number] => [p[0], p[1] + d];
  const pathD = "M" + L.pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" L ");
  const plants = L.plants.slice().sort((a, b) => a.sy - b.sy);
  const fountainAt = iso(2 * (BED + GAP) + BED / 2, 2 * (BED + GAP) + BED + GAP / 2);

  return (
    <div class={`garden phase-${phase}`} style={{ "--sky-top": sky.top, "--sky-mid": sky.mid, "--sky-bottom": sky.bottom } as Record<string, string>}>
      {night ? (
        <div class="stars" aria-hidden="true">
          {stars.map((s, i) => (
            <i key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, width: `${s.s}px`, height: `${s.s}px`, animationDelay: `${s.d}s` }} />
          ))}
        </div>
      ) : (
        <div class="clouds" aria-hidden="true">
          <span class="cloud c1" />
          <span class="cloud c2" />
          <span class="cloud c3" />
          <span class="cloud c4" />
        </div>
      )}
      <div class={`celestial ${night ? "moon" : "sun"}`} aria-hidden="true" />
      {!night && !st.reduceMotion && (
        <svg class="flock" viewBox="0 0 60 20" aria-hidden="true">
          <path d="M2 10 q 4 -5 8 0 q 4 -5 8 0" />
          <path d="M24 5 q 3 -4 6 0 q 3 -4 6 0" />
          <path d="M40 13 q 3 -4 6 0 q 3 -4 6 0" />
        </svg>
      )}
      <svg
        ref={svgRef}
        class="garden-svg"
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        role="img"
        aria-label={`الحديقة، ${sky.label}`}
      >
        <defs>
          <linearGradient id="grass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color={night ? "#4f7d3b" : "#a5d86e"} />
            <stop offset="1" stop-color={night ? "#3f6a30" : "#7cbf4f"} />
          </linearGradient>
        </defs>
        {/* الجزيرة: الجرف وطبقات التراب ثم العشب */}
        <ellipse cx={(top[1][0] + top[3][0]) / 2} cy={top[2][1] + CLIFF + 60} rx={(top[1][0] - top[3][0]) * 0.36} ry="22" fill="rgba(20,40,60,.12)" />
        <path d={`M${top[3][0]} ${top[3][1] + CLIFF} L ${top[2][0]} ${top[2][1] + CLIFF} L ${top[1][0]} ${top[1][1] + CLIFF} L ${top[2][0]} ${top[2][1] + CLIFF + 70} Z`} fill="#6b3d1c" />
        <path d={poly([top[3], top[2], down(top[2], CLIFF), down(top[3], CLIFF)])} fill="#a7683a" />
        <path d={poly([top[2], top[1], down(top[1], CLIFF), down(top[2], CLIFF)])} fill="#8a522c" />
        <path d={poly([down(top[3], CLIFF * 0.45), down(top[2], CLIFF * 0.45), down(top[2], CLIFF * 0.62), down(top[3], CLIFF * 0.62)])} fill="#94592f" />
        <path d={poly([down(top[2], CLIFF * 0.45), down(top[1], CLIFF * 0.45), down(top[1], CLIFF * 0.62), down(top[2], CLIFF * 0.62)])} fill="#77441f" />
        <path d={poly([top[3], top[2], down(top[2], 7), down(top[3], 7)])} fill="#5f9b3a" />
        <path d={poly([top[2], top[1], down(top[1], 7), down(top[2], 7)])} fill="#4d8530" />
        <path d={poly(top)} fill="url(#grass)" />
        {L.tufts.map(([x, y], i) => (
          <path key={i} d={`M${x} ${y} l -1.6 -3.4 M${x} ${y} l 0 -4.2 M${x} ${y} l 1.6 -3.4`} class="tuft" />
        ))}

        {/* الممر الحجري والسواقي */}
        <path d={pathD} class="walk-edge" stroke-width={K * 3.4} />
        <path d={pathD} class="walk" stroke-width={K * 2.8} />
        <path d={pathD} class={decor.has("paths") ? "walk-stones fancy" : "walk-stones"} stroke-width={K * 2.2} />
        {decor.has("channels") && <path d={pathD} class="channel" stroke-width={K * 0.55} transform={`translate(0 ${K * 2.1})`} />}

        {/* زينة العشب */}
        {L.props.map((p, i) =>
          p.kind === "bush" ? (
            <g key={i} transform={`translate(${p.sx} ${p.sy})`}>
              <ellipse cx="2" cy="1" rx="9" ry="3" fill="rgba(30,60,10,.25)" />
              <circle cx="-4" cy="-3" r="4.5" fill="#4f9a3a" stroke="#2f6420" stroke-width=".8" />
              <circle cx="4" cy="-3" r="4.5" fill="#4f9a3a" stroke="#2f6420" stroke-width=".8" />
              <circle cx="0" cy="-6.5" r="5" fill="#5fae45" stroke="#2f6420" stroke-width=".8" />
              <circle cx="-1.5" cy="-8" r="1.8" fill="rgba(255,255,230,.35)" />
            </g>
          ) : p.kind === "flowers" ? (
            <g key={i} transform={`translate(${p.sx} ${p.sy})`}>
              {[[-4, 0], [0, -2], [4, 0.5], [1, 2.5], [-2, 2.5]].map(([dx, dy], k) => (
                <g key={k}>
                  <path d={`M${dx} ${dy} v 3`} stroke="#3f7f2a" stroke-width=".8" />
                  <circle cx={dx} cy={dy} r="1.6" fill={FLOWER[(p.c + k) % 4]} stroke="rgba(0,0,0,.2)" stroke-width=".4" />
                </g>
              ))}
            </g>
          ) : p.kind === "rock" ? (
            <g key={i} transform={`translate(${p.sx} ${p.sy})`}>
              <path d="M-6 1 Q -6 -5 0 -5.5 Q 6 -5 6 1 Z" fill="#a9a59c" stroke="#77736a" stroke-width=".8" />
              <path d="M-3.5 -2.5 Q -1 -4.5 2 -4" stroke="#d7d3ca" stroke-width="1.2" fill="none" />
            </g>
          ) : (
            <path key={i} d={`M${p.sx} ${p.sy} l -2.5 -5 M${p.sx} ${p.sy} l 0 -6 M${p.sx} ${p.sy} l 2.5 -5`} class="tuft big" />
          ),
        )}

        {/* الأحواض */}
        {L.beds.map((b) => {
          const c = [iso(b.x, b.y), iso(b.x + BED, b.y), iso(b.x + BED, b.y + BED), iso(b.x, b.y + BED)];
          const furrows = Array.from({ length: 4 }, (_, k) => {
            const t = (k + 1) / 5;
            const a = iso(b.x + 0.6, b.y + BED * t);
            const z = iso(b.x + BED - 0.6, b.y + BED * t);
            return `M${a[0]} ${a[1]} L ${z[0]} ${z[1]}`;
          }).join(" ");
          const posts = [0, 0.25, 0.5, 0.75, 1].flatMap((t) => [iso(b.x + BED * t, b.y + BED), iso(b.x + BED, b.y + BED * t)]);
          const [gx, gy] = iso(b.x + BED / 2, b.y - 0.9);
          return (
            <g key={b.j} class="bed" onClick={() => !moved.current && focusBed(b.j)}>
              <path d={poly([c[3], c[2], down(c[2], 5), down(c[3], 5)])} fill="#6e4325" />
              <path d={poly([c[2], c[1], down(c[1], 5), down(c[2], 5)])} fill="#5a361d" />
              <path d={poly(c)} class="soil" />
              <path d={furrows} class="furrow" />
              <path d={`M${c[3][0]} ${c[3][1] - 3} L ${c[2][0]} ${c[2][1] - 3} L ${c[1][0]} ${c[1][1] - 3}`} class="rail" />
              {posts.map(([px, py], k) => (
                <rect key={k} x={px - 1.1} y={py - 6} width="2.2" height="6.5" rx=".8" class="post" />
              ))}
              <g transform={`translate(${gx} ${gy})`} class="gate">
                <path d="M-12 1 V -15 Q 0 -27 12 -15 V 1" class="gate-arch" />
                <path d="M-12 1 V -15 Q 0 -27 12 -15 V 1" class="gate-arch-hi" />
                <rect x="-7.5" y="-22" width="15" height="10" rx="2.5" class="sign" />
                <text y="-14.3" class="gate-n">
                  {b.j}
                </text>
                {lanterns && (
                  <g transform="translate(14 -14)">
                    <path d="M0 -6 V -3" stroke="#6b4a2e" stroke-width=".8" />
                    <rect x="-2" y="-3" width="4" height="5.5" rx="1" fill="#ffcf6b" stroke="#8a5a20" stroke-width=".6" />
                    <circle r="6" cy="0" fill="rgba(255,200,90,.22)" />
                  </g>
                )}
                {seas === "dhulhijja" && <path d="M-12 -15 q 12 7 24 0" class="bunting" />}
              </g>
            </g>
          );
        })}

        {decor.has("fountain") && (
          <g transform={`translate(${fountainAt[0]} ${fountainAt[1]})`}>
            <ellipse rx="22" ry="11" fill="#cdbb95" stroke="#8f7b55" stroke-width="1.2" />
            <ellipse rx="18" ry="8.5" cy="-1" fill="#5ec4e0" />
            <ellipse rx="10" ry="3.5" cy="-3" fill="rgba(255,255,255,.35)" />
            <rect x="-2.5" y="-16" width="5" height="14" rx="2" fill="#d8c8a2" />
            <path class="spray" d="M0 -16 q -7 -12 -13 0 M0 -16 q 7 -12 13 0 M0 -16 v -8" stroke="#bff0fb" stroke-width="1.6" fill="none" stroke-linecap="round" />
          </g>
        )}
        {decor.has("benches") &&
          [3, 11, 19, 27].map((j) => {
            const b = L.beds[j - 1];
            const [x, y] = iso(b.x - 1.8, b.y + BED / 2);
            return (
              <g key={j} transform={`translate(${x} ${y})`}>
                <path d="M-11 -4 L 11 -10 L 11 -6 L -11 0 Z" fill="#b5793f" stroke="#7a4d22" stroke-width=".7" />
                <path d="M-11 -8 L 11 -14" stroke="#9c6430" stroke-width="2" />
                <path d="M-9 0 V 4 M9 -6 V -2" stroke="#6b4a2e" stroke-width="1.8" />
              </g>
            );
          })}

        {/* الأشجار بترتيب العمق */}
        {plants.map((p) => {
          const v = views.get(p.s) ?? null;
          const glow = highlight.has(p.s);
          return (
            <g
              key={p.s}
              class={`plant${glow ? " glow" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                if (!moved.current) onTree(p.s);
              }}
            >
              <circle cx={p.sx} cy={p.sy - 14 * p.scale} r={18 * p.scale} fill="transparent" />
              {glow && <ellipse cx={p.sx} cy={p.sy} rx={20 * p.scale} ry={8 * p.scale} class="glow-ring" />}
              <MiniTree view={v} species={speciesOf(st, p.s)} x={p.sx} y={p.sy} scale={p.scale} sway={!st.reduceMotion && detail} />
              {detail && (v || vb.w < BED * K * 3.2) && (
                <g class="label" transform={`translate(${p.sx} ${p.sy + 7.5 * p.scale})`}>
                  <text font-size={Math.max(3.8, 4.4 * p.scale)}>{surahName(p.s)}</text>
                </g>
              )}
            </g>
          );
        })}
        <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill={sky.tint} opacity={sky.tintA} pointer-events="none" />
      </svg>
      {ghaith && !st.reduceMotion && (
        <div class="ghaith" aria-hidden="true">
          {Array.from({ length: 80 }, (_, i) => (
            <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${((i * 13) % 20) / 10}s` }} />
          ))}
        </div>
      )}
      <div class="zoom-ctl">
        <button class="round sm" onClick={() => zoom(0.7)} aria-label="تكبير">
          <Icon name="plus" />
        </button>
        <button class="round sm" onClick={() => zoom(1.4)} aria-label="تصغير">
          <Icon name="minus" />
        </button>
        <button class="round sm" onClick={showMap} aria-label="خريطة الحديقة كلها">
          <Icon name="map" />
        </button>
        <button class="round sm accent" onClick={() => focusBed(juzOfSurah(focus))} aria-label="موضعي">
          <Icon name="target" />
        </button>
      </div>
      <p class="sky-pill">
        {sky.label}
        {seas === "ramadan" ? "، رمضان" : seas === "ramadan-last10" ? "، العشر الأواخر" : seas === "dhulhijja" ? "، عشر ذي الحجة" : ""}
      </p>
    </div>
  );
}
