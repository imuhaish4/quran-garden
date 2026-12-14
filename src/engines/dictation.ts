import { TranscriptTracker } from "./transcript-tracker";
import type { EngineSession, EngineSessionContext, RecitationEngine } from "./types";

/**
 * إملاء Claude: خدمة تحويل الكلام إلى نص التي توفرها صفحات Claude (artifacts).
 * تعمل في متصفحات Chromium وتطبيق Claude لسطح المكتب، وتطلب الإذن مرة واحدة.
 */

interface Dictation {
  start(): Promise<void>;
  stop(): Promise<void>;
  onPartial(cb: (e: { text: string }) => void): void;
  onFinal(cb: (e: { text: string }) => void): void;
  onState(cb: (e: { state: string; reason?: string }) => void): void;
}

let dictation: Dictation | null = null;
let probe: Promise<Dictation | null> | null = null;

/** يُستدعى عند بدء التطبيق حتى يكون المحرك جاهزًا قبل نقرة البدء */
export function warmDictation(): Promise<Dictation | null> {
  const w = window as unknown as { claude?: { use(n: string): Promise<unknown> } };
  if (!w.claude?.use) return Promise.resolve(null);
  probe ??= w.claude.use("dictation").then((d) => (dictation = d as Dictation | null)).catch(() => null);
  return probe;
}

type Listener = { partial?: (t: string) => void; final?: (t: string) => void; state?: (s: string, r?: string) => void };
let current: Listener = {};
let wired = false;

function wire(d: Dictation) {
  if (wired) return;
  wired = true;
  d.onPartial(({ text }) => current.partial?.(text));
  d.onFinal(({ text }) => current.final?.(text));
  d.onState(({ state, reason }) => current.state?.(state, reason));
}

export const dictationEngine: RecitationEngine = {
  info: {
    id: "claude-dictation",
    name: "إملاء Claude",
    description: "تعرّف صوتي عام يحوّل تلاوتك إلى نص ثم يطابقه بالآيات كلمة كلمة. متاح داخل Claude في متصفحات Chromium.",
    granularity: "word",
    verifies: true,
    records: true,
    needsMic: true,
  },
  async checkAvailability() {
    const d = await Promise.race([warmDictation(), new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
    return d ? { ok: true } : { ok: false, reason: "غير متاح هنا: يعمل داخل صفحة Claude في متصفح Chromium أو تطبيق سطح المكتب." };
  },
  createSession(ctx: EngineSessionContext): EngineSession {
    const tracker = new TranscriptTracker(ctx.ayat, ctx.emit);
    let active = false;
    const listener: Listener = {
      partial: (t) => active && tracker.pushPartial(t),
      final: (t) => active && tracker.pushFinal(t),
      state: (s, reason) => {
        if (!active) return;
        if (s === "listening") ctx.emit({ kind: "status", status: "listening" });
        else ctx.emit({ kind: "status", status: "stopped", reason });
      },
    };
    const begin = () => {
      const d = dictation;
      if (!d) return Promise.reject(new Error("الإملاء غير متاح"));
      wire(d);
      current = listener;
      active = true;
      // يجب أن يُستدعى start مباشرة من النقرة دون await قبله
      return d.start().catch((e: unknown) => {
        const code = String((e as { message?: string })?.message ?? e);
        ctx.emit({
          kind: "error",
          fatal: code.includes("not_granted"),
          message: code.includes("not_granted") ? "لم يُسمح باستخدام الميكروفون." : "تعذر بدء الاستماع، جرّب مرة أخرى.",
        });
      });
    };
    return {
      start: begin,
      resume: begin,
      pause() {
        active = false;
        void dictation?.stop();
      },
      async stop() {
        active = false;
        tracker.stop();
        await dictation?.stop().catch(() => {});
      },
      setCursor(c) {
        tracker.setCursor(c);
      },
    };
  },
};
