import type { EngineEvent, EngineSession, ExpectedAyah, RecitationEngine } from "../engines/types";
import type { AyahResult } from "./garden";

/**
 * قواعد جلسة السقيا، مستقلة عن المحرك:
 * - كل كلمة صحيحة تمد الغصن، وكل آية مكتملة تُنبت ورقة.
 * - الخطأ يوقف الغصن ويُظهر ورقة صفراء؛ تُعاد الآية من أولها.
 * - التلميح يكشف الكلمة التالية ويُحسب خطأ، ولا تُحتسب الآية حتى تُعاد بلا مساعدة.
 * - الحكم غير المؤكد يُنبت ورقة بإطار رمادي ويستمر النمو، ويُعرض في مراجعة المواضع.
 * - مغادرة التطبيق توقف الجلسة مؤقتًا، وبعد المهلة تُغلق مع احتساب ما اجتيز.
 */

export interface WordMark {
  word: number;
  kind: "wrong" | "uncertain" | "hint";
  heard?: string;
}

export interface AyahProgress {
  wordsDone: number;
  done: boolean;
  attempts: number;
  errors: number;
  assisted: boolean;
  uncertain: boolean;
  marks: WordMark[];
}

export type SessionPhase = "ready" | "running" | "paused" | "complete" | "closed";

export interface SessionSnapshot {
  phase: SessionPhase;
  listening: "idle" | "listening" | "processing" | "stopped";
  stopReason?: string;
  cursor: { ayah: number; word: number };
  ayat: AyahProgress[];
  /** آخر خطأ لتحريك الورقة الصفراء */
  lastError: { ayah: number; at: number } | null;
  hint: { text: string; at: number } | null;
  message: string | null;
  error: string | null;
  wordsTotal: number;
  wordsDoneTotal: number;
}

export const LEAVE_TIMEOUT_MS = 3 * 60 * 1000;

export class SessionController {
  private engineSession: EngineSession;
  private snap: SessionSnapshot;
  private listeners = new Set<(s: SessionSnapshot) => void>();
  private pausedAt = 0;
  onWord?: (kind: "correct" | "wrong" | "uncertain" | "ayah") => void;

  constructor(
    readonly engine: RecitationEngine,
    readonly expected: ExpectedAyah[],
    settings: Record<string, string>,
  ) {
    this.snap = {
      phase: "ready",
      listening: "idle",
      cursor: { ayah: 0, word: 0 },
      ayat: expected.map(() => ({ wordsDone: 0, done: false, attempts: 0, errors: 0, assisted: false, uncertain: false, marks: [] })),
      lastError: null,
      hint: null,
      message: null,
      error: null,
      wordsTotal: expected.reduce((n, a) => n + a.words.length, 0),
      wordsDoneTotal: 0,
    };
    this.engineSession = engine.createSession({ ayat: expected, settings, emit: (e) => this.handle(e) });
  }

  get snapshot() {
    return this.snap;
  }

  subscribe(fn: (s: SessionSnapshot) => void) {
    this.listeners.add(fn);
    fn(this.snap);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<SessionSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((l) => l(this.snap));
  }

  private patchAyah(i: number, patch: Partial<AyahProgress>) {
    const ayat = this.snap.ayat.slice();
    ayat[i] = { ...ayat[i], ...patch };
    const wordsDoneTotal = ayat.reduce((n, a, k) => n + (a.done ? this.expected[k].words.length : a.wordsDone), 0);
    this.set({ ayat, wordsDoneTotal });
  }

  actions() {
    return this.engineSession.actions?.() ?? [];
  }

  action(id: string) {
    this.engineSession.onAction?.(id);
    this.set({});
  }

  /** من نقرة المستخدم مباشرة */
  start(): Promise<void> {
    this.set({ phase: "running", error: null, message: null });
    return this.engineSession.start().catch((e) => this.fail(e));
  }

  pause() {
    if (this.snap.phase !== "running") return;
    this.pausedAt = Date.now();
    this.engineSession.pause();
    this.set({ phase: "paused", listening: "idle" });
  }

  /** يعيد true إن استؤنفت، وfalse إن أُغلقت لتجاوز المهلة */
  resume(): boolean {
    if (this.snap.phase !== "paused") return true;
    if (this.pausedAt && Date.now() - this.pausedAt > LEAVE_TIMEOUT_MS) {
      void this.close();
      return false;
    }
    this.set({ phase: "running" });
    void this.engineSession.resume().catch((e) => this.fail(e));
    return true;
  }

  pausedTooLong(): boolean {
    return this.snap.phase === "paused" && !!this.pausedAt && Date.now() - this.pausedAt > LEAVE_TIMEOUT_MS;
  }

  async close() {
    await this.engineSession.stop();
    if (this.snap.phase !== "complete") this.set({ phase: "closed", listening: "idle" });
  }

  hint() {
    const { ayah, word } = this.snap.cursor;
    const a = this.expected[ayah];
    if (!a || this.snap.phase !== "running") return;
    const w = this.engine.info.granularity === "ayah" ? 0 : word;
    const p = this.snap.ayat[ayah];
    this.patchAyah(ayah, { errors: p.errors + 1, assisted: true, marks: [...p.marks, { word: w, kind: "hint" }] });
    this.set({ hint: { text: a.words[w].text, at: Date.now() } });
  }

  private fail(e: unknown) {
    this.set({ error: e instanceof Error ? e.message : "تعذر بدء المحرك", phase: "paused" });
  }

  private rewind(ayah: number, message: string) {
    this.patchAyah(ayah, { wordsDone: 0 });
    const cursor = { ayah, word: 0 };
    this.set({ cursor, message });
    this.engineSession.setCursor(cursor);
  }

  private completeAyah(i: number) {
    const p = this.snap.ayat[i];
    if (p.assisted) {
      // استُعمل تلميح: تُعاد الآية دون مساعدة
      this.patchAyah(i, { assisted: false, attempts: p.attempts + 1 });
      this.rewind(i, "أحسنت. أعد الآية الآن دون تلميح ليمتد الغصن.");
      return;
    }
    this.patchAyah(i, { done: true, wordsDone: this.expected[i].words.length });
    this.onWord?.("ayah");
    const next = i + 1;
    if (next >= this.expected.length) {
      this.set({ phase: "complete", cursor: { ayah: next, word: 0 }, message: null });
      void this.engineSession.stop();
      return;
    }
    this.set({ cursor: { ayah: next, word: 0 }, message: null });
  }

  private handle(e: EngineEvent) {
    if (this.snap.phase === "complete" || this.snap.phase === "closed") return;
    switch (e.kind) {
      case "status":
        this.set({ listening: e.status === "stopped" ? "stopped" : e.status, stopReason: e.reason });
        return;
      case "error":
        this.set({ error: e.message });
        if (e.fatal) this.pause();
        return;
      case "transcript":
        return;
      case "ayah": {
        const i = this.snap.cursor.ayah;
        if (e.ayah !== i) return;
        if (e.verdict === "wrong") {
          const p = this.snap.ayat[i];
          this.patchAyah(i, { errors: p.errors + 1, attempts: p.attempts + 1, marks: [...p.marks, { word: 0, kind: "wrong" }] });
          this.set({ lastError: { ayah: i, at: Date.now() }, message: "راجع الآية ثم أعدها من أولها." });
          this.onWord?.("wrong");
          return;
        }
        if (e.verdict === "uncertain") this.patchAyah(i, { uncertain: true });
        this.completeAyah(i);
        return;
      }
      case "word": {
        const { ayah, word } = this.snap.cursor;
        if (e.ayah !== ayah || e.word !== word) return; // حدث قديم بعد إعادة الموضع
        const p = this.snap.ayat[ayah];
        if (e.verdict === "wrong") {
          this.patchAyah(ayah, {
            errors: p.errors + 1,
            attempts: p.attempts + 1,
            marks: [...p.marks, { word, kind: "wrong", heard: e.heard }],
          });
          this.set({ lastError: { ayah, at: Date.now() } });
          this.onWord?.("wrong");
          this.rewind(ayah, "توقف الغصن هنا. أعد الآية من أولها.");
          return;
        }
        const marks = e.verdict === "uncertain" ? [...p.marks, { word, kind: "uncertain" as const, heard: e.heard }] : p.marks;
        this.patchAyah(ayah, { wordsDone: word + 1, uncertain: p.uncertain || e.verdict === "uncertain", marks });
        this.onWord?.(e.verdict);
        if (word + 1 >= this.expected[ayah].words.length) this.completeAyah(ayah);
        else this.set({ cursor: { ayah, word: word + 1 }, message: null });
        return;
      }
    }
  }

  results(): AyahResult[] {
    return this.snap.ayat.map((p, i) => ({
      a: this.expected[i].ayah,
      passed: p.done,
      firstTry: p.done && p.errors === 0,
      errors: p.errors,
      uncertain: p.uncertain,
    }));
  }
}
