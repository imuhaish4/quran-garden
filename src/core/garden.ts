import { ayahCount, branchesOf, juzOfAyah, quran, SURAH_COUNT, type Branch } from "./quran";
import { F_FIRST, F_UNCERTAIN, F_USER, type AppState, type AyahRec, type PlanSeg, type SpeciesId } from "./store";

/* ---------- الأنواع ---------- */

export interface SpeciesInfo {
  id: SpeciesId;
  name: string;
  /** موضع ذكرها: سورة وآية، يُعرض نصها من المصحف */
  ref: [number, number];
  cost: number;
  milestone?: string;
  milestoneLabel?: string;
}

export const SPECIES: SpeciesInfo[] = [
  { id: "palm", name: "النخل", ref: [50, 10], cost: 0 },
  { id: "olive", name: "الزيتون", ref: [95, 1], cost: 0 },
  { id: "sidr", name: "السدر", ref: [56, 28], cost: 0 },
  { id: "pomegranate", name: "الرمان", ref: [55, 68], cost: 20 },
  { id: "fig", name: "التين", ref: [95, 1], cost: 30 },
  { id: "grape", name: "الأعناب", ref: [23, 19], cost: 50, milestone: "first-surah", milestoneLabel: "أو أول سورة متقنة" },
  { id: "talh", name: "الطلح", ref: [56, 29], cost: 70, milestone: "first-juz", milestoneLabel: "أو أول جزء متحقق منه" },
];

export interface DecorInfo {
  id: string;
  name: string;
  cost: number;
}

export const DECOR: DecorInfo[] = [
  { id: "paths", name: "ممرات مزخرفة", cost: 10 },
  { id: "benches", name: "مقاعد", cost: 15 },
  { id: "channels", name: "سواقٍ", cost: 20 },
  { id: "fountain", name: "نافورة", cost: 25 },
];

const FREE: SpeciesId[] = ["palm", "olive", "sidr"];

export function speciesOf(st: AppState, s: number): SpeciesId {
  return st.species[s] ?? FREE[(s * 7) % 3];
}

/* ---------- قراءة حالة الآيات ---------- */

export function rec(st: AppState, s: number, a: number): AyahRec {
  return st.ayat[s]?.[a - 1] ?? [0, 0, -1, 0, 0, 0];
}

export function setRec(st: AppState, s: number, a: number, r: AyahRec) {
  const arr = (st.ayat[s] ??= new Array(ayahCount(s)).fill(null));
  arr[a - 1] = r;
}

export type LeafState = "none" | "untested" | "self" | "fresh" | "yellow";

export interface LeafView {
  a: number;
  state: LeafState;
  gray: boolean;
}

export interface BranchView extends Branch {
  leaves: LeafView[];
  memorized: number;
  total: number;
  complete: boolean;
  untested: boolean;
  /** 0 نضر ... 1 ذابل تمامًا */
  wilt: number;
  due: number | null;
  lastReview: number | null;
  flower: boolean;
  fruits: number;
  yellow: number;
}

export interface TreeView {
  s: number;
  species: SpeciesId;
  branches: BranchView[];
  memorized: number;
  verified: number;
  total: number;
  /** نسبة المحفوظ */
  fraction: number;
  wilt: number;
  bird: boolean;
  untested: boolean;
}

export function branchView(st: AppState, s: number, b: Branch, day: number): BranchView {
  const leaves: LeafView[] = [];
  let memorized = 0;
  let untestedCount = 0;
  let minReview = Infinity;
  let maxReview = -1;
  let allFirst = true;
  let minStreak = Infinity;
  let yellow = 0;
  for (let a = b.from; a <= b.to; a++) {
    const r = rec(st, s, a);
    const [status, weak, last, streak, flags] = r;
    let state: LeafState = "none";
    if (status === 1) state = "untested";
    else if (status === 2) state = "self";
    else if (status === 3) state = "fresh";
    if (status >= 2 && weak >= 2) {
      state = "yellow";
      yellow++;
    }
    if (status > 0) memorized++;
    if (status === 1) untestedCount++;
    if (status >= 2) {
      minReview = Math.min(minReview, last);
      maxReview = Math.max(maxReview, last);
      minStreak = Math.min(minStreak, streak);
    }
    if (!(flags & F_FIRST)) allFirst = false;
    leaves.push({ a, state, gray: status > 0 && !!(flags & (F_UNCERTAIN | F_USER)) });
  }
  const total = b.to - b.from + 1;
  const complete = memorized === total;
  const reviewed = memorized - untestedCount;
  const due = reviewed > 0 && Number.isFinite(minReview) ? minReview + st.cycleDays : null;
  const wilt = due === null ? 0 : Math.max(0, Math.min(1, (day - due) / Math.max(1, st.cycleDays / 2)));
  return {
    ...b,
    leaves,
    memorized,
    total,
    complete,
    untested: untestedCount > 0 && reviewed === 0,
    wilt,
    due,
    lastReview: maxReview >= 0 ? maxReview : null,
    flower: complete && allFirst,
    fruits: complete && reviewed === total ? Math.max(0, Math.min(5, minStreak - 1)) : 0,
    yellow,
  };
}

export function treeView(st: AppState, s: number, day: number): TreeView {
  const branches = branchesOf(s, st.pagesPerBranch).map((b) => branchView(st, s, b, day));
  const total = ayahCount(s);
  let memorized = 0;
  let verified = 0;
  for (let a = 1; a <= total; a++) {
    const st0 = rec(st, s, a)[0];
    if (st0 > 0) memorized++;
    if (st0 === 3) verified++;
  }
  const withMem = branches.filter((b) => b.memorized > 0);
  const wilt = withMem.length ? withMem.reduce((x, b) => x + b.wilt, 0) / withMem.length : 0;
  const bird =
    memorized === total &&
    verified === total &&
    branches.every((b) => b.wilt === 0 && b.yellow === 0 && (b.flower || b.fruits > 0));
  return {
    s,
    species: speciesOf(st, s),
    branches,
    memorized,
    verified,
    total,
    fraction: memorized / total,
    wilt,
    bird,
    untested: memorized > 0 && branches.every((b) => b.memorized === 0 || b.untested),
  };
}

/* ---------- خطة اليوم ---------- */

export function memorizedBranchCount(st: AppState): number {
  let n = 0;
  for (const k of Object.keys(st.ayat)) {
    const s = Number(k);
    for (const b of branchesOf(s, st.pagesPerBranch)) {
      for (let a = b.from; a <= b.to; a++)
        if (rec(st, s, a)[0] > 0) {
          n++;
          break;
        }
    }
  }
  return n;
}

export function dailyQuota(st: AppState): number {
  return Math.max(1, Math.ceil(memorizedBranchCount(st) / st.cycleDays));
}

export interface DueInfo {
  s: number;
  b: BranchView;
}

export function dueBranches(st: AppState, day: number): { overdue: DueInfo[]; untested: DueInfo[] } {
  const overdue: DueInfo[] = [];
  const untested: DueInfo[] = [];
  for (let s = 1; s <= SURAH_COUNT; s++) {
    if (!st.ayat[s]) continue;
    for (const b of branchesOf(s, st.pagesPerBranch)) {
      const v = branchView(st, s, b, day);
      if (!v.memorized) continue;
      if (v.leaves.some((l) => l.state === "untested")) untested.push({ s, b: v });
      else if (v.due !== null && v.due <= day) overdue.push({ s, b: v });
    }
  }
  overdue.sort((x, y) => (x.b.due ?? 0) - (y.b.due ?? 0));
  return { overdue, untested };
}

/** الفرع التالي للحفظ الجديد في السورة الحالية */
export function nextNewBranch(st: AppState): DueInfo | null {
  if (!st.current) return null;
  const s = st.current;
  for (const b of branchesOf(s, st.pagesPerBranch)) {
    const v = branchView(st, s, b, 0);
    if (v.memorized < v.total) return { s, b: v };
  }
  return null;
}

export function buildPlan(st: AppState, day: number): PlanSeg[] {
  const q = dailyQuota(st);
  const { overdue, untested } = dueBranches(st, day);
  const segs: PlanSeg[] = [];
  const take = (d: DueInfo, kind: PlanSeg["kind"]) =>
    segs.push({ s: d.s, b: d.b.index, from: d.b.from, to: d.b.to, kind, done: false });
  overdue.slice(0, q).forEach((d) => take(d, "review"));
  const verifyN = Math.max(1, q - segs.length);
  untested.slice(0, verifyN).forEach((d) => take(d, "verify"));
  const nb = nextNewBranch(st);
  if (nb) take(nb, "new");
  return segs;
}

/** الخطة ثابتة طوال اليوم؛ تُبنى عند أول فتح فيه */
export function ensurePlan(st: AppState, day: number) {
  if (!st.plan || st.plan.d !== day) st.plan = { d: day, segs: buildPlan(st, day) };
}

/** موضعك: السورة التي تحفظها، أو أول فرع حان موعده */
export function myPosition(st: AppState, day: number): number {
  if (st.current) return st.current;
  const next = st.plan?.segs.find((x) => !x.done);
  if (next) return next.s;
  const { overdue, untested } = dueBranches(st, day);
  return overdue[0]?.s ?? untested[0]?.s ?? 1;
}

/* ---------- تطبيق نتيجة جلسة ---------- */

export interface AyahResult {
  a: number;
  passed: boolean;
  firstTry: boolean;
  errors: number;
  uncertain: boolean;
}

export interface ApplyOutcome {
  seeds: number;
  newMilestones: string[];
  branchesPassed: number;
}

export function applySession(
  st: AppState,
  s: number,
  results: AyahResult[],
  opts: { verifies: boolean; day: number },
): ApplyOutcome {
  const { day } = opts;
  const before = new Map<number, AyahRec>();
  for (const r of results) before.set(r.a, [...rec(st, s, r.a)] as AyahRec);

  for (const r of results) {
    const [status, weak, last, streak, flags, te] = rec(st, s, r.a);
    let n: AyahRec = [status, weak, last, streak, flags, te];
    n[1] += r.errors;
    n[5] += r.errors;
    if (r.passed) {
      const newStatus = opts.verifies ? 3 : Math.max(status, 2);
      const onTime = status >= 2 && last >= 0 && day <= last + st.cycleDays;
      n[3] = r.firstTry ? (onTime ? streak + 1 : 1) : 0;
      if (status < 2 && r.firstTry) n[4] |= F_FIRST;
      if (r.firstTry) n[1] = Math.max(0, n[1] - 1);
      n[0] = newStatus;
      n[2] = day;
      if (r.uncertain) n[4] |= F_UNCERTAIN;
      else n[4] &= ~F_UNCERTAIN;
    }
    setRec(st, s, r.a, n);
  }

  // البذور: لكل فرع اجتيز كله في هذه الجلسة، وبالتسميع المتحقق منه فقط
  let seeds = 0;
  let branchesPassed = 0;
  const passed = new Set(results.filter((r) => r.passed).map((r) => r.a));
  for (const b of branchesOf(s, st.pagesPerBranch)) {
    let all = true;
    let touched = false;
    for (let a = b.from; a <= b.to; a++) {
      if (!passed.has(a)) all = false;
      else touched = true;
    }
    if (!touched || !all) continue;
    branchesPassed++;
    if (!opts.verifies) continue;
    const prev = [...Array(b.to - b.from + 1)].map((_, i) => before.get(b.from + i)!);
    if (prev.some((p) => p[0] === 0)) seeds += 3;
    else if (prev.some((p) => p[0] === 1)) seeds += 2;
    else if (prev.every((p) => p[2] >= 0 && day <= p[2] + st.cycleDays)) seeds += 1;
  }
  st.seeds += seeds;

  const newMilestones: string[] = [];
  const add = (m: string) => {
    if (!st.milestones.includes(m)) {
      st.milestones.push(m);
      newMilestones.push(m);
    }
  };
  if (treeView(st, s, day).bird) add("first-surah");
  if (opts.verifies) {
    const j = juzOfAyah(s, results[0]?.a ?? 1);
    if (juzVerified(st, j)) add("first-juz");
  }
  return { seeds, newMilestones, branchesPassed };
}

export function juzVerified(st: AppState, j: number): boolean {
  const q = quran();
  const [s0, a0] = q.juz[j - 1];
  const [s1, a1] = j < 30 ? q.juz[j] : [115, 1];
  for (let s = s0; s <= Math.min(s1, 114); s++) {
    const n = ayahCount(s);
    const from = s === s0 ? a0 : 1;
    const to = s === s1 ? a1 - 1 : n;
    for (let a = from; a <= to; a++) if (rec(st, s, a)[0] !== 3) return false;
  }
  return true;
}

/** تسجيل محفوظ سابق: يصبح "لم يُختبر" */
export function markPrior(st: AppState, s: number, from = 1, to = ayahCount(s)) {
  for (let a = from; a <= to; a++) {
    const r = rec(st, s, a);
    if (r[0] === 0) setRec(st, s, a, [1, 0, -1, 0, 0, 0]);
  }
}

export function unmark(st: AppState, s: number) {
  delete st.ayat[s];
}

/* ---------- إحصاءات ---------- */

export function totals(st: AppState) {
  let memorized = 0;
  let verified = 0;
  let self = 0;
  for (const k of Object.keys(st.ayat))
    for (const r of st.ayat[k]) {
      if (!r || !r[0]) continue;
      memorized++;
      if (r[0] === 3) verified++;
      if (r[0] === 2) self++;
    }
  return { memorized, verified, self };
}

export function regularity(st: AppState, day: number): number {
  const days = new Set(st.sessions.filter((x) => x.d > day - 30 && x.d <= day).map((x) => x.d));
  return days.size / 30;
}

export function weakSpots(st: AppState, limit = 8) {
  const out: { s: number; a: number; errors: number }[] = [];
  for (const k of Object.keys(st.ayat))
    st.ayat[k].forEach((r, i) => {
      if (r && r[5] > 0) out.push({ s: Number(k), a: i + 1, errors: r[5] });
    });
  return out.sort((x, y) => y.errors - x.errors).slice(0, limit);
}

export function unlockedSpecies(st: AppState, id: SpeciesId): boolean {
  if (st.unlocked.includes(id)) return true;
  const sp = SPECIES.find((x) => x.id === id)!;
  return !!sp.milestone && st.milestones.includes(sp.milestone);
}
