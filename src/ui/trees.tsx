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

/* ---------- الشجرة الصغيرة في الحديقة ---------- */

interface MiniProps {
  view: TreeView | null;
  species: SpeciesId;
  x: number;
  y: number;
  scale: number;
}

export function MiniTree({ view, species, x, y, scale }: MiniProps) {
  if (!view || view.memorized === 0) {
    return (
      <g transform={`translate(${x} ${y}) scale(${scale})`}>
        <ellipse cx="0" cy="0" rx="9" ry="4" fill="#a7834f" />
        <ellipse cx="-2" cy="-1" rx="6" ry="2.4" fill="#b8956a" />
        <path d="M0 -2 q -1 -6 -4 -8 M0 -2 q 1 -5 4 -6" stroke="#8a9c66" stroke-width="1.1" fill="none" stroke-dasharray="2 1.5" />
      </g>
    );
  }
  const st = STYLE[species];
  const s = 0.6 + 0.4 * view.fraction;
  const base = view.untested ? LEAF.untested : view.verified > 0 ? LEAF.fresh : LEAF.self;
  const crown = mix(base, view.wilt * 0.9);
  const hi = mix(crown.startsWith("rgb") ? "#9cc46a" : base, 0.0);
  const anyYellow = view.branches.some((b) => b.yellow > 0);
  const flowers = view.branches.filter((b) => b.flower).length;
  const fruits = view.branches.reduce((n, b) => n + b.fruits, 0);
  const tilt = view.wilt * 10;
  let body: preact.JSX.Element;
  switch (species) {
    case "palm":
      body = (
        <g>
          <path d="M-1.6 0 Q -1 -14 1 -28 L 2.4 -28 Q 1.5 -14 1.6 0 Z" fill={st.trunk} />
          {[-70, -40, -12, 15, 42, 70].map((a, i) => (
            <path key={i} d={`M1.5 -28 q ${Math.sin((a * Math.PI) / 180) * 9} -8 ${Math.sin((a * Math.PI) / 180) * 16} ${2 + Math.abs(a) / 12 + tilt * 0.4}`} stroke={crown} stroke-width="3.2" fill="none" stroke-linecap="round" />
          ))}
        </g>
      );
      break;
    case "olive":
      body = (
        <g>
          <path d="M-2.5 0 Q 1 -6 -1 -12 L 2 -12 Q 3.5 -6 2.5 0 Z" fill={st.trunk} />
          <ellipse cx="0" cy="-17" rx="15" ry="9" fill={mix(crown, 0.15, [150, 165, 140])} />
          <ellipse cx="-4" cy="-20" rx="8" ry="4.5" fill="rgba(255,255,255,.18)" />
        </g>
      );
      break;
    case "grape":
      body = (
        <g>
          <path d="M-10 0 V -16 M10 0 V -16 M-12 -16 H 12" stroke="#9a7a55" stroke-width="1.8" />
          <path d="M-1 0 q -3 -8 1 -16" stroke={st.trunk} stroke-width="2.2" fill="none" />
          <ellipse cx="0" cy="-18" rx="14" ry="5" fill={crown} />
        </g>
      );
      break;
    case "talh":
      body = (
        <g>
          <path d="M-1.2 0 L -0.6 -16 M0 -12 L -8 -20 M0 -12 L 8 -21" stroke={st.trunk} stroke-width="1.8" fill="none" />
          <ellipse cx="0" cy="-22" rx="17" ry="4.5" fill={crown} />
          <ellipse cx="-4" cy="-23.5" rx="9" ry="2" fill="rgba(255,255,255,.15)" />
        </g>
      );
      break;
    case "pomegranate":
      body = (
        <g>
          <path d="M-2 0 L -3 -9 M1 0 L 2 -10" stroke={st.trunk} stroke-width="2" />
          <circle cx="0" cy="-15" r="10" fill={crown} />
          <circle cx="-3" cy="-18" r="5" fill="rgba(255,255,255,.15)" />
        </g>
      );
      break;
    default:
      body = (
        <g>
          <path d="M-2.4 0 L -1.4 -12 L 1.4 -12 L 2.4 0 Z" fill={st.trunk} />
          <ellipse cx="0" cy="-18" rx={species === "fig" ? 14 : 11} ry={species === "fig" ? 10 : 11} fill={crown} />
          <ellipse cx="-3.5" cy="-21" rx="6" ry="4.5" fill="rgba(255,255,255,.15)" />
        </g>
      );
  }
  const dots: preact.JSX.Element[] = [];
  const spots: Pt[] = [[-7, -17], [6, -14], [2, -22], [-3, -12], [9, -20], [-9, -22]];
  let k = 0;
  for (let i = 0; i < Math.min(flowers, 3); i++, k++) dots.push(<circle key={`f${i}`} cx={spots[k][0]} cy={spots[k][1]} r="1.8" fill={st.flower} />);
  for (let i = 0; i < Math.min(fruits, 3); i++, k++) dots.push(<circle key={`r${i}`} cx={spots[k % 6][0]} cy={spots[k % 6][1]} r="2" fill={st.fruit} />);
  if (anyYellow) dots.push(<circle key="y" cx="5" cy="-10" r="2" fill={LEAF.yellow} />);
  void hi;
  return (
    <g transform={`translate(${x} ${y}) scale(${scale * s})`}>
      <ellipse cx="6" cy="1" rx="14" ry="4" fill="rgba(50,35,15,.2)" />
      <g transform={`rotate(${tilt})`}>
        {body}
        {dots}
      </g>
      {view.bird && <Bird x={4} y={-32} s={0.32} />}
    </g>
  );
}
