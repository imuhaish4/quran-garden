import type { EngineSession, EngineSessionContext, RecitationEngine } from "./types";

/**
 * محاكاة: "تتلو" المقطع آليًا بإيقاع بشري مع أخطاء ومواضع شك عشوائية،
 * لتجربة التطبيق دون ميكروفون. هذا مثال على محرك يُطلق أحكام الكلمات بنفسه
 * (مثل ReciteQuran)، ونتائجه لا تُحفظ في الحديقة.
 */
export const demoEngine: RecitationEngine = {
  info: {
    id: "demo",
    name: "محاكاة (تجربة)",
    description: "يتلو المقطع آليًا مع أخطاء عشوائية لترى كيف تعمل الجلسة. لا تُحفظ نتائجه.",
    granularity: "word",
    verifies: false,
    records: false,
    needsMic: false,
    settings: [{ key: "errorRate", label: "نسبة الخطأ (٪)", placeholder: "7" }],
  },
  async checkAvailability() {
    return { ok: true };
  },
  createSession(ctx: EngineSessionContext): EngineSession {
    let pos = { ayah: 0, word: 0 };
    let timer: ReturnType<typeof setTimeout> | null = null;
    const errorRate = (Number(ctx.settings.errorRate) || 7) / 100;
    const retried = new Set<number>();

    const step = () => {
      const a = ctx.ayat[pos.ayah];
      if (!a) return;
      const w = a.words[pos.word];
      // بعد الإعادة لا يخطئ في نفس الآية
      const r = Math.random();
      const canErr = !retried.has(pos.ayah);
      if (w.special || (r < 0.04 && canErr)) {
        ctx.emit({ kind: "word", ...pos, verdict: "uncertain", heard: w.norm });
      } else if (r < 0.04 + errorRate && canErr) {
        retried.add(pos.ayah);
        ctx.emit({ kind: "word", ...pos, verdict: "wrong", heard: "؟" });
        timer = setTimeout(step, 1600);
        return; // الجلسة ستعيد الموضع عبر setCursor
      } else ctx.emit({ kind: "word", ...pos, verdict: "correct", heard: w.norm });
      pos = pos.word + 1 < a.words.length ? { ayah: pos.ayah, word: pos.word + 1 } : { ayah: pos.ayah + 1, word: 0 };
      if (ctx.ayat[pos.ayah]) timer = setTimeout(step, 280 + Math.random() * 260 + (pos.word === 0 ? 700 : 0));
    };
    const go = async () => {
      ctx.emit({ kind: "status", status: "listening" });
      if (timer) clearTimeout(timer);
      timer = setTimeout(step, 600);
    };
    return {
      start: go,
      resume: go,
      pause() {
        if (timer) clearTimeout(timer);
      },
      async stop() {
        if (timer) clearTimeout(timer);
      },
      setCursor(c) {
        pos = { ...c };
      },
    };
  },
};
