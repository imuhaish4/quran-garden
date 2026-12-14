import { dayIndex } from "./time";

/**
 * حالة الآية مخزنة مضغوطة: [status, weakness, lastReviewDay, streak, flags, totalErrors]
 * status: 0 غير محفوظة، 1 حفظ سابق لم يُختبر، 2 تقييم ذاتي، 3 متحقق منها بالتسميع
 * weakness: عدد أخطاء حديثة؛ 2 فأكثر = ورقة صفراء
 * streak: مراجعات متتالية في موعدها من أول محاولة (للثمار)
 * flags: 1 إتقان أول، 2 حكم غير مؤكد، 4 صححه المستخدم
 */
export type AyahRec = [status: number, weakness: number, lastReview: number, streak: number, flags: number, totalErrors: number];

export const F_FIRST = 1;
export const F_UNCERTAIN = 2;
export const F_USER = 4;

export type SpeciesId = "palm" | "olive" | "sidr" | "pomegranate" | "fig" | "grape" | "talh";

export interface SessionLog {
  /** اليوم */
  d: number;
  /** وقت الحفظ */
  t: number;
  s: number;
  from: number;
  to: number;
  kind: "new" | "review" | "verify";
  /** آيات اجتيزت / مجموعها / من أول محاولة */
  ok: number;
  total: number;
  first: number;
  engine: string;
  seeds: number;
}

export interface Judgment {
  t: number;
  s: number;
  a: number;
  word: number;
  heard: string;
  verdict: "not-my-mistake" | "confirmed";
}

export interface AppState {
  v: 1;
  savedAt: number;
  onboarded: boolean;
  cycleDays: number;
  pagesPerBranch: 1 | 2;
  ayat: Record<string, (AyahRec | null)[]>;
  species: Record<string, SpeciesId>;
  unlocked: SpeciesId[];
  decor: string[];
  seeds: number;
  sessions: SessionLog[];
  judgments: Judgment[];
  /** السورة التي يحفظها الآن */
  current: number | null;
  engine: string | null;
  engineSettings: Record<string, Record<string, string>>;
  sound: boolean;
  reduceMotion: boolean;
  haptics: boolean;
  khalwa: boolean;
  ghaithDay: number;
  catchUpUntil: number;
  milestones: string[];
  plan: { d: number; segs: PlanSeg[] } | null;
}

export interface PlanSeg {
  s: number;
  b: number;
  from: number;
  to: number;
  kind: "new" | "review" | "verify";
  done: boolean;
}

export function freshState(): AppState {
  return {
    v: 1,
    savedAt: 0,
    onboarded: false,
    cycleDays: 30,
    pagesPerBranch: 1,
    ayat: {},
    species: {},
    unlocked: ["palm", "olive", "sidr"],
    decor: [],
    seeds: 0,
    sessions: [],
    judgments: [],
    current: null,
    engine: null,
    engineSettings: {},
    sound: true,
    reduceMotion: false,
    haptics: true,
    khalwa: false,
    ghaithDay: -1,
    catchUpUntil: -1,
    milestones: [],
    plan: null,
  };
}

const KEY = "quran-garden:v1";

function readLocal(): AppState | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...freshState(), ...JSON.parse(raw) } : null;
  } catch {
    return null;
  }
}

function writeLocal(s: AppState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* التخزين غير متاح */
  }
}

type Listener = (s: AppState) => void;

interface DbDoc {
  get(): Promise<{ exists: boolean; data(): unknown; metadata?: { fromCache?: boolean } }>;
  set(v: unknown): Promise<void>;
}

/**
 * مخزن الحالة: يحفظ في المتصفح فورًا، ويزامن مع قاعدة بيانات Claude الخاصة بالمستخدم
 * حين تتوفر (فتبقى الحديقة بين الأجهزة). لا يكتب إلى القاعدة قبل أن يقرأ منها.
 */
export class Store {
  state: AppState;
  private listeners = new Set<Listener>();
  private doc: DbDoc | null = null;
  private remoteRead = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  syncStatus: "local" | "synced" | "syncing" = "local";

  constructor() {
    this.state = readLocal() ?? freshState();
  }

  subscribe(l: Listener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  update(fn: (s: AppState) => void) {
    const next = structuredClone(this.state);
    fn(next);
    next.savedAt = Date.now();
    this.state = next;
    writeLocal(next);
    this.listeners.forEach((l) => l(next));
    this.scheduleRemote();
  }

  replace(s: AppState) {
    this.state = { ...freshState(), ...s };
    writeLocal(this.state);
    this.listeners.forEach((l) => l(this.state));
    this.scheduleRemote();
  }

  async connectRemote() {
    const w = window as unknown as { claude?: { use(n: string): Promise<unknown> } };
    if (!w.claude?.use) return;
    try {
      const [db, user] = (await Promise.all([w.claude.use("db"), w.claude.use("user")])) as [
        { doc(p: string): DbDoc } | null,
        { id(): Promise<string> } | null,
      ];
      if (!db || !user) return;
      const id = await user.id();
      if (!id) return;
      this.doc = db.doc(`data/users/${id}/garden`);
      this.syncStatus = "syncing";
      const snap = await this.doc.get();
      if (snap.exists) {
        const remote = snap.data() as { json?: string };
        const parsed = remote?.json ? (JSON.parse(remote.json) as AppState) : null;
        if (parsed && parsed.savedAt > this.state.savedAt) {
          this.state = { ...freshState(), ...parsed };
          writeLocal(this.state);
          this.listeners.forEach((l) => l(this.state));
        }
      }
      this.remoteRead = snap.exists || !snap.metadata?.fromCache;
      this.syncStatus = "synced";
      if (this.remoteRead && this.state.savedAt > 0) this.scheduleRemote();
    } catch {
      this.syncStatus = "local";
    }
  }

  private scheduleRemote() {
    if (!this.doc || !this.remoteRead) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const doc = this.doc!;
      doc.set({ json: JSON.stringify(this.state), savedAt: this.state.savedAt }).catch(() => (this.syncStatus = "local"));
    }, 1500);
  }
}

export const store = new Store();
export const today = () => dayIndex();
