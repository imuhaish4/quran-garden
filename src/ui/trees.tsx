import type { BranchView, LeafState, TreeView } from "../core/garden";
import type { SpeciesId } from "../core/store";

/**
 * رسم الأشجار من البيانات: لا صور جاهزة، بل جذع وفروع وأوراق تُحسب من حالة كل آية.
 * كل عنصر بصري مربوط بحالة: الورقة آية، الفرع مدى ثابت، الذبول تأخر، الزهرة إتقان أول...
 */

const LEAF: Record<LeafState, string> = {
  none: "transparent",
  untested: "#e9c7b0",
  self: "#a8c46a",
  fresh: "#4f9a3a",
  yellow: "#e2b136",
};
const KHAKI = [176, 163, 110];

function hex(c: string): number[] {
  if (c.startsWith("rgb")) return c.replace(/[^\d,]/g, "").split(",").map(Number).slice(0, 3);
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mix(c: string, t: number, to = KHAKI): string {
  if (c === "transparent" || t <= 0) return c;
  const a = hex(c);
  const m = a.map((v, i) => Math.round(v + (to[i] - v) * t));
  return `rgb(${m.join(",")})`;
}

interface SpeciesStyle {
  trunk: string;
  fruit: string;
  flower: string;
  leafScale: number;
  leafShape: "almond" | "round" | "narrow" | "lobed" | "frond" | "tiny";
}

export const STYLE: Record<SpeciesId, SpeciesStyle> = {
  palm: { trunk: "#8a6239", fruit: "#c0702b", flower: "#f3e3b5", leafScale: 1, leafShape: "frond" },
  olive: { trunk: "#7d6650", fruit: "#4b4a2b", flower: "#f4f1de", leafScale: 0.9, leafShape: "narrow" },
  sidr: { trunk: "#6f4f33", fruit: "#d99a2b", flower: "#f6eab0", leafScale: 0.85, leafShape: "round" },
  pomegranate: { trunk: "#73503a", fruit: "#c2362f", flower: "#e8573a", leafScale: 0.9, leafShape: "almond" },
  fig: { trunk: "#8b7a66", fruit: "#6b3f6e", flower: "#e9e2c8", leafScale: 1.25, leafShape: "lobed" },
  grape: { trunk: "#6b4a2e", fruit: "#5b3a7a", flower: "#e6efc0", leafScale: 1.1, leafShape: "lobed" },
  talh: { trunk: "#6a4b30", fruit: "#e7c23c", flower: "#f2d95e", leafScale: 0.7, leafShape: "tiny" },
};

function leafPath(shape: SpeciesStyle["leafShape"], s: number): string {
  switch (shape) {
    case "round":
      return `M0 0 C ${-s * 0.6} ${-s * 0.2} ${-s * 0.6} ${-s} 0 ${-s} C ${s * 0.6} ${-s} ${s * 0.6} ${-s * 0.2} 0 0 Z`;
    case "narrow":
      return `M0 0 C ${-s * 0.22} ${-s * 0.4} ${-s * 0.2} ${-s * 1.1} 0 ${-s * 1.3} C ${s * 0.2} ${-s * 1.1} ${s * 0.22} ${-s * 0.4} 0 0 Z`;
    case "lobed":
      return `M0 0 C ${-s * 0.3} ${-s * 0.2} ${-s * 0.9} ${-s * 0.3} ${-s * 0.7} ${-s * 0.7} C ${-s * 0.5} ${-s * 0.8} ${-s * 0.5} ${-s * 1.1} 0 ${-s * 1.2} C ${s * 0.5} ${-s * 1.1} ${s * 0.5} ${-s * 0.8} ${s * 0.7} ${-s * 0.7} C ${s * 0.9} ${-s * 0.3} ${s * 0.3} ${-s * 0.2} 0 0 Z`;
    case "frond":
      return `M0 0 C ${-s * 0.12} ${-s * 0.5} ${-s * 0.1} ${-s * 1.2} 0 ${-s * 1.6} C ${s * 0.1} ${-s * 1.2} ${s * 0.12} ${-s * 0.5} 0 0 Z`;
    case "tiny":
      return `M0 0 C ${-s * 0.5} ${-s * 0.3} ${-s * 0.4} ${-s * 0.8} 0 ${-s * 0.9} C ${s * 0.4} ${-s * 0.8} ${s * 0.5} ${-s * 0.3} 0 0 Z`;
    default:
      return `M0 0 C ${-s * 0.45} ${-s * 0.3} ${-s * 0.4} ${-s * 1} 0 ${-s * 1.25} C ${s * 0.4} ${-s * 1} ${s * 0.45} ${-s * 0.3} 0 0 Z`;
  }
}

type Pt = [number, number];

function quad(p0: Pt, c: Pt, p1: Pt, t: number): Pt {
  const u = 1 - t;
  return [u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]];
}

function quadAngle(p0: Pt, c: Pt, p1: Pt, t: number): number {
  const dx = 2 * (1 - t) * (c[0] - p0[0]) + 2 * t * (p1[0] - c[0]);
  const dy = 2 * (1 - t) * (c[1] - p0[1]) + 2 * t * (p1[1] - c[1]);
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

export interface BranchGeom {
  p0: Pt;
  c: Pt;
  p1: Pt;
  width: number;
}

const GROUND = 392;
const CX = 200;

interface Layout {
  trunk: string;
  trunkWidth: number;
  top: Pt;
  branches: BranchGeom[];
  extra?: preact.JSX.Element;
}

/** هندسة الشجرة بحسب النوع وعدد الفروع ونسبة المحفوظ والذبول */
function layout(species: SpeciesId, n: number, fraction: number, wilts: number[]): Layout {
  const grow = 0.55 + 0.45 * Math.max(0.15, fraction);
  const droop = (i: number) => (wilts[i] ?? 0) * 0.6;
  const out: BranchGeom[] = [];
  if (species === "palm") {
    const H = 250 * grow;
    const top: Pt = [CX + 6, GROUND - H];
    for (let i = 0; i < n; i++) {
      const f = n === 1 ? 0.5 : i / (n - 1);
      const ang = -Math.PI / 2 + (f - 0.5) * Math.PI * 1.25;
      const L = 95 + 20 * Math.sin(f * Math.PI);
      const d = droop(i) + 0.25;
      const p1: Pt = [top[0] + Math.cos(ang) * L, top[1] + Math.sin(ang) * L * (1 - d) + L * d * 0.9];
      const c: Pt = [top[0] + Math.cos(ang) * L * 0.55, top[1] + Math.sin(ang) * L * 0.8 - 18];
      out.push({ p0: top, c, p1, width: 3 });
    }
    const trunk = `M${CX - 9} ${GROUND} C ${CX - 4} ${GROUND - H * 0.5} ${CX + 2} ${GROUND - H * 0.8} ${top[0] - 3} ${top[1]} L ${top[0] + 3} ${top[1]} C ${CX + 8} ${GROUND - H * 0.8} ${CX + 4} ${GROUND - H * 0.5} ${CX + 9} ${GROUND} Z`;
    const rings = Array.from({ length: Math.floor(H / 14) }, (_, k) => {
      const y = GROUND - 8 - k * 14;
      return <path key={k} d={`M${CX - 8} ${y} q 8 4 16 0`} stroke="rgba(0,0,0,.22)" fill="none" stroke-width="1.4" />;
    });
    return { trunk, trunkWidth: 9, top, branches: out, extra: <g>{rings}</g> };
  }
  if (species === "grape") {
    const H = 210 * grow;
    const barY = GROUND - H;
    const top: Pt = [CX, barY];
    const half = 150;
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? -1 : 1;
      const k = Math.floor(i / 2);
      const slots = Math.ceil(n / 2);
      const reach = ((k + 1) / slots) * half;
      const p0: Pt = [CX + side * (k / slots) * half, barY];
      const p1: Pt = [CX + side * reach, barY + 10 + droop(i) * 50];
      out.push({ p0, c: [(p0[0] + p1[0]) / 2, barY - 12], p1, width: 3 });
    }
    const trunk = `M${CX - 7} ${GROUND} C ${CX - 20} ${GROUND - H * 0.4} ${CX + 18} ${GROUND - H * 0.7} ${CX - 3} ${barY} L ${CX + 3} ${barY} C ${CX + 24} ${GROUND - H * 0.7} ${CX - 12} ${GROUND - H * 0.4} ${CX + 7} ${GROUND} Z`;
    const extra = (
      <g stroke="#9a7a55" stroke-width="5" stroke-linecap="round">
        <line x1={CX - half} y1={GROUND} x2={CX - half} y2={barY - 4} />
        <line x1={CX + half} y1={GROUND} x2={CX + half} y2={barY - 4} />
        <line x1={CX - half - 10} y1={barY - 4} x2={CX + half + 10} y2={barY - 4} />
      </g>
    );
    return { trunk, trunkWidth: 7, top, branches: out, extra };
  }
  const cfg = {
    olive: { H: 150, spread: 1.15, base: 0.45, L: 120, w: 16 },
    sidr: { H: 175, spread: 0.85, base: 0.4, L: 100, w: 12 },
    pomegranate: { H: 130, spread: 0.95, base: 0.15, L: 105, w: 8 },
    fig: { H: 165, spread: 1.0, base: 0.4, L: 110, w: 15 },
    talh: { H: 200, spread: 0.55, base: 0.45, L: 120, w: 9 },
  }[species as "olive"];
  const H = cfg.H * grow;
  const top: Pt = [CX, GROUND - H];
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0.5 : i / (n - 1);
    const side = i % 2 ? -1 : 1;
    const h = cfg.base + (1 - cfg.base) * f;
    const p0: Pt = [CX + side * 2, GROUND - H * h];
    const tilt = (0.35 + (1 - f) * 0.65) * cfg.spread;
    const L = cfg.L * (0.8 + 0.35 * (1 - Math.abs(f - 0.55))) * grow;
    const ang = -Math.PI / 2 + side * tilt + side * droop(i) * 1.2;
    let p1: Pt = [p0[0] + Math.cos(ang) * L, p0[1] + Math.sin(ang) * L];
    if (species === "talh") p1 = [p0[0] + side * L * 0.9 * (0.4 + 0.6 * (1 - f) + 0.3), GROUND - H - 40 * grow + droop(i) * 60];
    const c: Pt = [(p0[0] + p1[0]) / 2 + side * 6, Math.min(p0[1], p1[1]) - 10];
    out.push({ p0, c, p1, width: Math.max(2.5, cfg.w * 0.35 * (1 - f * 0.5)) });
  }
  const w = cfg.w * (0.7 + 0.3 * grow);
  const twist = species === "olive" ? 14 : 4;
  const trunk = `M${CX - w} ${GROUND} C ${CX - w + twist} ${GROUND - H * 0.4} ${CX - w * 0.4 - twist} ${GROUND - H * 0.75} ${CX - 2} ${top[1]} L ${CX + 2} ${top[1]} C ${CX + w * 0.4 - twist} ${GROUND - H * 0.75} ${CX + w + twist} ${GROUND - H * 0.4} ${CX + w} ${GROUND} Z`;
  return { trunk, trunkWidth: w, top, branches: out };
}

export function Flower({ x, y, color, r = 5 }: { x: number; y: number; color: string; r?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse key={a} cx="0" cy={-r * 0.9} rx={r * 0.55} ry={r * 0.9} fill={color} transform={`rotate(${a})`} />
      ))}
      <circle r={r * 0.45} fill="#d6a531" />
    </g>
  );
}

export function Bird({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="0" cy="0" rx="11" ry="7" fill="#3f6f86" />
      <circle cx="9" cy="-6" r="5" fill="#3f6f86" />
      <path d="M13 -6 l6 1.5 l-6 1.5 z" fill="#e3a63b" />
      <circle cx="10" cy="-7" r="1.2" fill="#fff" />
      <path d="M-2 -3 q -6 -10 -14 -6 q 6 4 10 8 z" fill="#2f5468" />
      <path d="M-10 1 l-9 4 l9 1 z" fill="#2f5468" />
      <line x1="-1" y1="6" x2="-2" y2="11" stroke="#6b4a2e" stroke-width="1.4" />
      <line x1="3" y1="6" x2="3" y2="11" stroke="#6b4a2e" stroke-width="1.4" />
    </g>
  );
}

interface TreeProps {
  view: TreeView;
  selected?: number | null;
  onBranch?: (i: number) => void;
  /** فروع تُعرض فقط (جلسة السقيا) */
  only?: number[];
  class?: string;
}

/** الشجرة المفصلة في بطاقة السورة */
export function DetailedTree({ view, selected, onBranch, class: cls }: TreeProps) {
  const st = STYLE[view.species];
  const n = view.branches.length;
  const geo = layout(view.species, n, view.fraction, view.branches.map((b) => b.wilt));
  const leafSize = Math.max(7, Math.min(15, 150 / Math.sqrt(view.total + 4))) * st.leafScale;
  return (
    <svg class={cls} viewBox="0 0 400 420" role="img" aria-label="شجرة السورة">
      <ellipse cx={CX + 30} cy={GROUND + 6} rx="150" ry="16" fill="rgba(60,40,20,.16)" />
      <ellipse cx={CX} cy={GROUND + 2} rx="70" ry="9" fill="#9b7a52" opacity=".5" />
      {geo.extra}
      <path d={geo.trunk} fill={st.trunk} />
      <path d={geo.trunk} fill="rgba(255,255,255,.12)" clip-path="none" transform={`translate(-${geo.trunkWidth * 0.35} 0) scale(1 1)`} opacity=".6" />
      {view.branches.map((b, i) => (
        <BranchDrawing
          key={i}
          b={b}
          g={geo.branches[i]}
          species={view.species}
          leafSize={leafSize}
          selected={selected === i}
          dim={selected !== null && selected !== undefined && selected !== i}
          onClick={onBranch ? () => onBranch(i) : undefined}
        />
      ))}
      {view.bird && <Bird x={geo.top[0] + 4} y={geo.top[1] - 22} s={1.3} />}
    </svg>
  );
}

interface BranchProps {
  b: BranchView;
  g: BranchGeom;
  species: SpeciesId;
  leafSize: number;
  selected?: boolean;
  dim?: boolean;
  onClick?: () => void;
  /** تقدم النمو المباشر 0..1 (للجلسة) */
  grow?: number;
  /** ورقة صفراء مؤقتة عند الخطأ */
  errorLeaf?: number | null;
}

export function BranchDrawing({ b, g, species, leafSize, selected, dim, onClick, grow = 1, errorLeaf }: BranchProps) {
  const st = STYLE[species];
  const ghost = b.memorized === 0;
  const dashed = b.untested;
  const stroke = ghost ? "rgba(120,95,70,.35)" : mix(st.trunk, b.wilt * 0.5);
  const len = 1000;
  const n = b.leaves.length;
  const leaves = b.leaves.map((l, k) => {
    const t = 0.18 + (0.8 * (k + 0.5)) / n;
    if (t > grow + 0.001 && grow < 1) return null;
    if (l.state === "none") return null;
    const [x, y] = quad(g.p0, g.c, g.p1, t);
    const ang = quadAngle(g.p0, g.c, g.p1, t) + 90 + (k % 2 ? 50 : -50);
    const color = mix(LEAF[l.state], l.state === "yellow" ? 0 : b.wilt * 0.85);
    return (
      <path
        key={k}
        class="leaf"
        d={leafPath(st.leafShape, leafSize)}
        transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(0)})`}
        fill={color}
        stroke={l.gray ? "#8b8f94" : "rgba(0,0,0,.18)"}
        stroke-width={l.gray ? 1.8 : 0.6}
        stroke-dasharray={l.gray ? "3 2" : undefined}
      />
    );
  });
  const tip = g.p1;
  return (
    <g class={`branch${selected ? " sel" : ""}${dim ? " dim" : ""}`} onClick={onClick} style={onClick ? { cursor: "pointer" } : undefined}>
      {grow < 1 && <path d={`M${g.p0[0]} ${g.p0[1]} Q ${g.c[0]} ${g.c[1]} ${g.p1[0]} ${g.p1[1]}`} stroke="rgba(122,81,54,.13)" stroke-width={g.width} fill="none" stroke-linecap="round" stroke-dasharray="2 10" />}
      {onClick && <path d={`M${g.p0[0]} ${g.p0[1]} Q ${g.c[0]} ${g.c[1]} ${g.p1[0]} ${g.p1[1]}`} stroke="transparent" stroke-width="26" fill="none" />}
      <path
        d={`M${g.p0[0]} ${g.p0[1]} Q ${g.c[0]} ${g.c[1]} ${g.p1[0]} ${g.p1[1]}`}
        stroke={stroke}
        stroke-width={g.width}
        fill="none"
        stroke-linecap="round"
        pathLength={len}
        stroke-dasharray={dashed || ghost ? "14 10" : grow < 1 ? `${grow * len} ${len}` : undefined}
        class="stem"
      />
      {leaves}
      {errorLeaf !== null && errorLeaf !== undefined && (() => {
        const t = 0.18 + (0.8 * (errorLeaf + 0.5)) / n;
        const [x, y] = quad(g.p0, g.c, g.p1, Math.min(t, grow + 0.02));
        return <path class="leaf err" d={leafPath(st.leafShape, leafSize * 1.15)} transform={`translate(${x} ${y}) rotate(${quadAngle(g.p0, g.c, g.p1, t) + 90})`} fill={LEAF.yellow} stroke="#9c7412" stroke-width="1" />;
      })()}
      {b.flower && grow >= 1 && <Flower x={tip[0]} y={tip[1]} color={st.flower} r={leafSize * 0.55} />}
      {grow >= 1 &&
        Array.from({ length: b.fruits }, (_, k) => {
          const [x, y] = quad(g.p0, g.c, g.p1, 0.62 + k * 0.07);
          return <circle key={k} cx={x} cy={y + 7} r={leafSize * 0.42} fill={st.fruit} stroke="rgba(0,0,0,.2)" />;
        })}
      {selected && <circle cx={tip[0]} cy={tip[1]} r="16" fill="none" stroke="var(--turq)" stroke-width="2.5" stroke-dasharray="4 3" />}
    </g>
  );
}

/** هندسة فرع واحد للجلسة */
export function sessionBranchGeom(): BranchGeom {
  return { p0: [40, 360], c: [170, 120], p1: [370, 70], width: 7 };
}

/* ---------- الشجرة الصغيرة في الحديقة (رسم كرتوني بظلال) ---------- */

interface MiniProps {
  view: TreeView | null;
  species: SpeciesId;
  x: number;
  y: number;
  scale: number;
  sway?: boolean;
}

type Blob = [number, number, number];

/** تيجان الأنواع: دوائر متراكبة تُظلل من أعلى اليسار */
const CROWNS: Partial<Record<SpeciesId, Blob[]>> = {
  sidr: [[-9, -26, 9], [9, -26, 9], [0, -34, 10], [-4, -20, 8], [6, -19, 8]],
  olive: [[-13, -22, 8], [13, -22, 8], [-6, -28, 9], [7, -29, 9], [0, -21, 9]],
  fig: [[-10, -25, 11], [10, -25, 11], [0, -35, 11], [0, -20, 10]],
  pomegranate: [[-10, -16, 8], [10, -16, 8], [-5, -24, 8], [6, -25, 8], [0, -15, 8], [0, -30, 7]],
};

function Crown({ blobs, color }: { blobs: Blob[]; color: string }) {
  return (
    <g>
      {blobs.map(([x, y, r], i) => (
        <circle key={`o${i}`} cx={x} cy={y} r={r + 1.4} fill="rgba(35,45,20,.45)" />
      ))}
      {blobs.map(([x, y, r], i) => (
        <circle key={`b${i}`} cx={x} cy={y} r={r} fill={color} />
      ))}
      {blobs.map(([x, y, r], i) => (
        <path key={`s${i}`} d={`M${x + r * 0.95} ${y + r * 0.1} A ${r} ${r} 0 0 1 ${x - r * 0.4} ${y + r * 0.92} A ${r * 1.15} ${r * 1.15} 0 0 0 ${x + r * 0.95} ${y + r * 0.1} Z`} fill="rgba(20,40,10,.22)" />
      ))}
      {blobs.map(([x, y, r], i) => (
        <ellipse key={`h${i}`} cx={x - r * 0.35} cy={y - r * 0.4} rx={r * 0.42} ry={r * 0.3} fill="rgba(255,255,240,.35)" />
      ))}
    </g>
  );
}

function Trunk({ h, w, color }: { h: number; w: number; color: string }) {
  return (
    <g>
      <path d={`M${-w} 0 Q ${-w * 0.6} ${-h * 0.5} ${-w * 0.5} ${-h} L ${w * 0.5} ${-h} Q ${w * 0.6} ${-h * 0.5} ${w} 0 Z`} fill={color} stroke="rgba(40,20,5,.45)" stroke-width="1" />
      <path d={`M${-w * 0.55} -2 Q ${-w * 0.35} ${-h * 0.5} ${-w * 0.25} ${-h}`} stroke="rgba(255,230,190,.35)" stroke-width={w * 0.45} fill="none" />
    </g>
  );
}

export function MiniTree({ view, species, x, y, scale, sway }: MiniProps) {
  if (!view || view.memorized === 0) {
    return (
      <g transform={`translate(${x} ${y}) scale(${scale * 0.62})`}>
        <ellipse cx="2" cy="1" rx="12" ry="4.5" fill="rgba(60,40,15,.18)" />
        <path d="M-11 0 Q 0 -9 11 0 Q 0 4 -11 0 Z" fill="#9b6b3e" stroke="rgba(50,25,5,.4)" stroke-width="0.8" />
        <path d="M-7 -1.5 Q 0 -6.5 7 -1.5" stroke="#b9875a" stroke-width="1.4" fill="none" />
        <path d="M0 -4 q -1 -5 -4.5 -6.5 q 3 0 4.5 3 q 1 -4 4.5 -4.5 q -3 2.5 -4.5 8" fill="#8fbf5a" stroke="#5d8a33" stroke-width="0.6" />
      </g>
    );
  }
  const st = STYLE[species];
  const s = 0.62 + 0.38 * view.fraction;
  const base = view.untested ? "#efc6ae" : view.verified > 0 ? "#5fb244" : "#a6cf62";
  const crown = mix(base, view.wilt * 0.85);
  const anyYellow = view.branches.some((b) => b.yellow > 0);
  const flowers = view.branches.filter((b) => b.flower).length;
  const fruits = view.branches.reduce((n, b) => n + b.fruits, 0);
  const tilt = view.wilt * 9;
  let body: preact.JSX.Element;
  let top = -40;
  if (species === "palm") {
    top = -52;
    const fr = [-80, -52, -24, 4, 30, 58, 84];
    body = (
      <g>
        <path d="M-3 0 Q -1 -24 1 -44 L 5 -44 Q 4 -24 3 0 Z" fill={st.trunk} stroke="rgba(40,20,5,.45)" stroke-width="1" />
        {[6, 13, 20, 27, 34, 40].map((yy) => (
          <path key={yy} d={`M-2.6 ${-yy} q 3 2 5.6 0`} stroke="rgba(40,20,5,.4)" stroke-width="1" fill="none" />
        ))}
        {fr.map((a) => {
          const r = (a * Math.PI) / 180;
          const ex = Math.sin(r) * 19;
          const ey = -44 - Math.cos(r) * 8 + Math.abs(Math.sin(r)) * 9 + tilt * 0.4;
          return (
            <path
              key={a}
              d={`M3 -45 Q ${3 + ex * 0.5} ${-54 + Math.abs(ex) * 0.15} ${3 + ex} ${ey} Q ${3 + ex * 0.45} ${-47} 3 -45 Z`}
              fill={crown}
              stroke="rgba(30,50,15,.5)"
              stroke-width="0.9"
            />
          );
        })}
        <ellipse cx="0" cy="-49" rx="5" ry="2" fill="rgba(255,255,240,.3)" />
      </g>
    );
  } else if (species === "grape") {
    top = -34;
    body = (
      <g>
        <path d="M-14 0 V -24 M14 0 V -24" stroke="#8a5a32" stroke-width="2.6" stroke-linecap="round" />
        <path d="M-17 -24 H 17" stroke="#9c6a3c" stroke-width="3.2" stroke-linecap="round" />
        <path d="M0 0 C -6 -8 5 -14 -1 -24" stroke={st.trunk} stroke-width="3.2" fill="none" stroke-linecap="round" />
        <Crown blobs={[[-11, -27, 6.5], [0, -29, 7], [11, -27, 6.5], [-5, -24, 5], [6, -24, 5]]} color={crown} />
      </g>
    );
  } else if (species === "talh") {
    top = -42;
    body = (
      <g>
        <path d="M-1.5 0 L -0.5 -20 L -11 -31 M -0.5 -20 L 10 -32 M -0.5 -20 L 1 -33" stroke={st.trunk} stroke-width="2.6" fill="none" stroke-linecap="round" />
        <ellipse cx="0" cy="-34" rx="22" ry="6.5" fill="rgba(35,45,20,.45)" />
        <ellipse cx="0" cy="-34.5" rx="21" ry="5.6" fill={crown} />
        <ellipse cx="-3" cy="-38" rx="15" ry="4" fill={crown} />
        <ellipse cx="-7" cy="-39.5" rx="7" ry="1.6" fill="rgba(255,255,240,.35)" />
        <path d="M-18 -32 Q 0 -28 18 -32" stroke="rgba(20,40,10,.25)" stroke-width="2" fill="none" />
      </g>
    );
  } else {
    const blobs = CROWNS[species]!;
    const tH = species === "pomegranate" ? 10 : species === "olive" ? 14 : 16;
    body = (
      <g>
        {species === "pomegranate" ? (
          <path d="M-2 0 L -5 -12 M 2 0 L 4 -13 M0 0 V -14" stroke={st.trunk} stroke-width="2.6" stroke-linecap="round" />
        ) : (
          <Trunk h={tH} w={species === "olive" ? 4 : 3.2} color={st.trunk} />
        )}
        <Crown blobs={blobs} color={species === "olive" ? mix(crown, 0.22, [168, 182, 150]) : crown} />
      </g>
    );
  }
  const spots: Pt[] = [[-8, -26], [7, -22], [1, -33], [-4, -18], [10, -30], [-11, -31]];
  const dots: preact.JSX.Element[] = [];
  let k = 0;
  for (let i = 0; i < Math.min(flowers, 3); i++, k++) dots.push(<Flower key={`f${i}`} x={spots[k][0]} y={spots[k][1] + (species === "palm" ? -14 : 0)} color={st.flower} r={2.2} />);
  for (let i = 0; i < Math.min(fruits, 3); i++, k++) {
    const [fx, fy] = spots[k % 6];
    dots.push(
      <g key={`r${i}`}>
        <circle cx={fx} cy={fy + (species === "palm" ? -10 : 0)} r="2.6" fill={st.fruit} stroke="rgba(0,0,0,.35)" stroke-width=".6" />
        <circle cx={fx - 0.8} cy={fy - 0.9 + (species === "palm" ? -10 : 0)} r=".8" fill="rgba(255,255,255,.6)" />
      </g>,
    );
  }
  if (anyYellow) dots.push(<circle key="y" cx="6" cy="-16" r="2.4" fill="#f2c13d" stroke="#a37a12" stroke-width=".7" />);
  return (
    <g transform={`translate(${x} ${y}) scale(${scale * s})`}>
      <ellipse cx="5" cy="1.5" rx="17" ry="5" fill="rgba(40,50,15,.28)" />
      <g class={sway && !view.wilt ? "sway" : undefined} style={{ animationDelay: `${(x * 13) % 3}s` }}>
        <g transform={`rotate(${tilt})`}>
          {body}
          {dots}
        </g>
      </g>
      {view.bird && <Bird x={6} y={top - 5} s={0.36} />}
    </g>
  );
}
