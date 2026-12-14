import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { juzOfSurah, quran, SURAH_COUNT, surahName } from "../core/quran";
import { speciesOf, treeView, type TreeView } from "../core/garden";
import type { AppState } from "../core/store";
import { season, skyPhase, type SkyPhase } from "../core/time";
import { MiniTree } from "../ui/trees";
import { Icon } from "../ui/common";

/**
 * الحديقة: ممر واحد بترتيب المصحف، وكل جزء حوض بجانبه بوابة عليها رقمه.
 * منظور إيزومتري ثابت، وثلاثة مستويات تكبير: الخريطة، والحوض، والشجرة (البطاقة).
 */

const K = 7; // بكسل لكل وحدة عالم
const BED = 10;
const GAP = 5;
const COLS = 5;

const iso = (x: number, y: number): [number, number] => [(x - y) * K, (x + y) * K * 0.5];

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
    const step = BED / Math.max(cols, rows);
    surahs.forEach((s, k) => {
      const cx = x + BED - step * (0.5 + (k % cols)) - (BED - step * cols) / 2;
      const cy = y + step * (0.5 + Math.floor(k / cols)) + (BED - step * rows) / 2;
      const [sx, sy] = iso(cx, cy);
      plants.push({ s, sx, sy, scale: Math.min(1.6, (step * K) / 22) });
    });
  }
  const pts = beds.map((b) => iso(b.x + BED / 2, b.y + BED / 2));
  const xs = beds.flatMap((b) => [iso(b.x, b.y + BED)[0], iso(b.x + BED, b.y)[0]]);
  const ys = beds.flatMap((b) => [iso(b.x, b.y)[1], iso(b.x + BED, b.y + BED)[1]]);
  const bounds = { x: Math.min(...xs) - 60, y: Math.min(...ys) - 90, w: Math.max(...xs) - Math.min(...xs) + 120, h: Math.max(...ys) - Math.min(...ys) + 150 };
  return { beds, plants, pts, bounds };
}

type VB = { x: number; y: number; w: number; h: number };

const SKY: Record<SkyPhase, { top: string; bottom: string; tint: string; tintA: number; label: string }> = {
  fajr: { top: "#f4bfae", bottom: "#f3e2c7", tint: "#ff8f8f", tintA: 0.07, label: "ضوء الفجر" },
  duha: { top: "#a9d8e6", bottom: "#f1e6cc", tint: "#fff", tintA: 0, label: "شمس الضحى" },
  asr: { top: "#f2b866", bottom: "#f1dcb4", tint: "#ff9b3d", tintA: 0.09, label: "الأصيل" },
  night: { top: "#0d1830", bottom: "#1a2a2a", tint: "#0b1638", tintA: 0.4, label: "الليل" },
};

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
    const dur = 900;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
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
    const a = aspect();
    const h = w / a;
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  };

  const focusBed = (j: number) => {
    const b = L.beds[j - 1];
    const [cx, cy] = iso(b.x + BED / 2, b.y + BED / 2);
    animateTo(fit(cx, cy - 10, BED * K * 5.2));
  };
  const showMap = () => {
    const b = L.bounds;
    const a = aspect();
    const w = Math.max(b.w, b.h * a);
    animateTo(fit(b.x + b.w / 2, b.y + b.h / 2, w));
  };

  useEffect(() => {
    focusBed(juzOfSurah(focus));
  }, [focus, focusTick]);

  // سحب وتكبير
  const pointers = useRef(new Map<number, [number, number]>());
  const pinch = useRef<{ d: number; vb: VB } | null>(null);
  const moved = useRef(false);
  const onDown = (e: PointerEvent) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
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
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const f = pinch.current.d / Math.max(10, d);
      const v = pinch.current.vb;
      const w = Math.max(120, Math.min(L.bounds.w * 1.6, v.w * f));
      const h = (w * v.h) / v.w;
      setVb({ x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h });
      moved.current = true;
      return;
    }
    const dx = e.clientX - prev[0];
    const dy = e.clientY - prev[1];
    if (Math.abs(dx) + Math.abs(dy) > 2) moved.current = true;
    cancelAnimationFrame(anim.current);
    setVb((v) => ({ ...v, x: v.x - dx * scale, y: v.y - dy * scale }));
  };
  const onUp = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const zoom = (f: number) => {
    const v = vbRef.current;
    const w = Math.max(120, Math.min(L.bounds.w * 1.6, v.w * f));
    const h = (w * v.h) / v.w;
    animateTo({ x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h });
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const v = vbRef.current;
    const f = Math.exp(e.deltaY * 0.0015);
    const w = Math.max(120, Math.min(L.bounds.w * 1.6, v.w * f));
    const h = (w * v.h) / v.w;
    const el = svgRef.current!;
    const r = el.getBoundingClientRect();
    const px = v.x + ((e.clientX - r.left) / r.width) * v.w;
    const py = v.y + ((e.clientY - r.top) / r.height) * v.h;
    cancelAnimationFrame(anim.current);
    setVb({ x: px - ((px - v.x) * w) / v.w, y: py - ((py - v.y) * h) / v.h, w, h });
  };
  useEffect(() => {
    const el = svgRef.current!;
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const detail = vb.w < BED * K * 6;
  const decor = new Set(st.decor);
  const night = phase === "night";
  const lanterns = night || seas === "ramadan" || seas === "ramadan-last10";

  const stars = useMemo(
    () => Array.from({ length: seas === "ramadan-last10" ? 90 : 45 }, (_, i) => ({ x: (i * 97) % 100, y: (i * 53) % 38, r: 0.6 + ((i * 7) % 10) / 10 })),
    [seas],
  );

  const drawables = L.plants.slice().sort((a, b) => a.sy - b.sy);
  const pathD = "M" + L.pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" L ");

  return (
    <div class={`garden phase-${phase}`} style={{ "--sky-top": sky.top, "--sky-bottom": sky.bottom } as Record<string, string>}>
      {night && (
        <svg class="stars" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
          {stars.map((s, i) => (
            <circle key={i} cx={s.x} cy={s.y} r={s.r * 0.18} fill="#fff" opacity={0.5 + (i % 3) * 0.2} />
          ))}
        </svg>
      )}
      <div class={`celestial ${night ? "moon" : "sun"}`} aria-hidden="true" />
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
        <path d={pathD} class="walk" stroke-width={K * 3.2} />
        {decor.has("paths") && <path d={pathD} class="walk-tiles" stroke-width={K * 1.2} />}
        {decor.has("channels") && <path d={pathD} class="channel" stroke-width={K * 0.45} transform={`translate(0 ${K * 1.8})`} />}
        {L.beds.map((b) => {
          const c = [iso(b.x, b.y), iso(b.x + BED, b.y), iso(b.x + BED, b.y + BED), iso(b.x, b.y + BED)];
          const d = c.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join(" ") + "Z";
          const lip = `M${c[3][0]} ${c[3][1]} L${c[2][0]} ${c[2][1]} L${c[1][0]} ${c[1][1]} L${c[1][0]} ${c[1][1] + 6} L${c[2][0]} ${c[2][1] + 6} L${c[3][0]} ${c[3][1] + 6} Z`;
          const [gx, gy] = iso(b.x + BED / 2, b.y - 1.2);
          return (
            <g key={b.j} class="bed" onClick={() => !moved.current && focusBed(b.j)}>
              <path d={lip} class="bed-lip" />
              <path d={d} class="bed-top" />
              <path d={d} class="bed-edge" />
              <g transform={`translate(${gx} ${gy})`} class="gate">
                <path d="M-11 0 V -16 Q 0 -27 11 -16 V 0" class="gate-arch" />
                <text y="-9" class="gate-n">
                  {b.j}
                </text>
                {lanterns && <circle cx="14" cy="-18" r="3" class="lantern" />}
                {seas === "dhulhijja" && <path d="M-11 -16 q 11 6 22 0" class="bunting" />}
              </g>
            </g>
          );
        })}
        {decor.has("fountain") && (
          <g transform={`translate(${iso(2 * (BED + GAP) + BED / 2, 2.5 * (BED + GAP) + BED / 2)[0]} ${iso(2 * (BED + GAP) + BED / 2, 2.5 * (BED + GAP) + BED / 2)[1]})`}>
            <ellipse rx="26" ry="12" fill="#8fb9b5" stroke="#d9c7a0" stroke-width="4" />
            <ellipse rx="10" ry="4.5" cy="-8" fill="#bfe0dc" stroke="#d9c7a0" stroke-width="2.5" />
            <path d="M0 -10 q -6 -14 -12 -2 M0 -10 q 6 -14 12 -2" stroke="#d8f0ee" stroke-width="1.6" fill="none" />
          </g>
        )}
        {decor.has("benches") &&
          [3, 11, 19, 27].map((j) => {
            const b = L.beds[j - 1];
            const [x, y] = iso(b.x - 1.6, b.y + BED / 2);
            return (
              <g key={j} transform={`translate(${x} ${y})`}>
                <path d="M-12 0 L 12 -6 L 12 -3 L -12 3 Z" fill="#9a6e45" />
                <path d="M-10 3 V 8 M10 -2 V 3" stroke="#6b4a2e" stroke-width="2" />
              </g>
            );
          })}
        {drawables.map((p) => {
          const v = views.get(p.s) ?? null;
          return (
            <g
              key={p.s}
              class={`plant${highlight.has(p.s) ? " glow" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                if (!moved.current) onTree(p.s);
              }}
            >
              <circle cx={p.sx} cy={p.sy - 10 * p.scale} r={16 * p.scale} fill="transparent" />
              <MiniTree view={v} species={speciesOf(st, p.s)} x={p.sx} y={p.sy} scale={p.scale} />
              {detail && (
                <text x={p.sx} y={p.sy + 7 * p.scale} class="plant-label" font-size={Math.max(3.6, 4.4 * p.scale)}>
                  {surahName(p.s)}
                </text>
              )}
            </g>
          );
        })}
        <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill={sky.tint} opacity={sky.tintA} pointer-events="none" />
      </svg>
      {ghaith && !st.reduceMotion && (
        <div class="ghaith" aria-hidden="true">
          {Array.from({ length: 70 }, (_, i) => (
            <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${((i * 13) % 20) / 10}s` }} />
          ))}
        </div>
      )}
      <div class="zoom-ctl">
        <button class="icon-btn" onClick={() => zoom(0.7)} aria-label="تكبير">
          <Icon name="plus" />
        </button>
        <button class="icon-btn" onClick={() => zoom(1.4)} aria-label="تصغير">
          <Icon name="minus" />
        </button>
        <button class="chip-btn" onClick={showMap}>
          الخريطة
        </button>
        <button class="chip-btn" onClick={() => focusBed(juzOfSurah(focus))}>
          <Icon name="target" size={18} /> موضعي
        </button>
      </div>
      <p class="sky-label">{sky.label}{seas === "ramadan" ? "، رمضان" : seas === "ramadan-last10" ? "، العشر الأواخر" : seas === "dhulhijja" ? "، عشر ذي الحجة" : ""}</p>
    </div>
  );
}

export function juzCount() {
  return quran().juz.length;
}
