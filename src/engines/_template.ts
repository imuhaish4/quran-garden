/**
 * قالب محرك جديد. انسخ هذا الملف، وأكمل الدوال، ثم أضف المحرك إلى القائمة في registry.ts.
 *
 * مثال: ربط نموذج Zipformer من QuranLab عبر sherpa-onnx (WebAssembly)،
 * أو مكتبة تُخرج حكمًا لكل كلمة مثل ReciteQuran.
 *
 * لديك خياران:
 *  أ) نموذجك يكتب نصًا: أنشئ TranscriptTracker ومرر له النص بـ pushPartial/pushFinal،
 *     وهو يتولى المطابقة وإطلاق أحكام الكلمات.
 *  ب) نموذجك يطابق بنفسه: أطلق ctx.emit({ kind: "word", ayah, word, verdict }) مباشرة،
 *     حيث ayah فهرس الآية داخل الجلسة وword فهرس الكلمة داخل الآية (كما في ctx.ayat).
 *     verdict: "correct" | "wrong" | "uncertain" (غير المؤكد يُنبت ورقة بإطار رمادي).
 *
 * قواعد مهمة:
 *  - عند "wrong" ستستدعي الجلسة setCursor لتعيد الموضع إلى أول الآية؛ تجاهل ما سُمع قبلها.
 *  - start() و resume() تُستدعيان من نقرة المستخدم: اطلب الميكروفون قبل أول await.
 *  - لا تعرض النص المسموع للمستخدم أثناء التسميع (event "transcript" للتشخيص فقط).
 */
import { TranscriptTracker } from "./transcript-tracker";
import type { EngineSession, EngineSessionContext, RecitationEngine } from "./types";

export const myEngine: RecitationEngine = {
  info: {
    id: "my-engine",
    name: "محركي",
    description: "وصف قصير يظهر في شاشة اختيار المحرك.",
    granularity: "word",
    verifies: true,
    records: true,
    needsMic: true,
    settings: [{ key: "modelUrl", label: "رابط النموذج" }],
  },
  async checkAvailability(settings) {
    return settings.modelUrl ? { ok: true } : { ok: false, reason: "حدد رابط النموذج." };
  },
  createSession(ctx: EngineSessionContext): EngineSession {
    const tracker = new TranscriptTracker(ctx.ayat, ctx.emit);
    void tracker;
    return {
      async start() {
        // 1) اطلب الميكروفون  2) حمّل النموذج  3) غذِّ النموذج بالصوت
        // 4) مرر النص: tracker.pushPartial(text) / tracker.pushFinal(text)
        ctx.emit({ kind: "status", status: "listening" });
      },
      async resume() {},
      pause() {},
      async stop() {
        tracker.stop();
      },
      setCursor(c) {
        tracker.setCursor(c);
      },
    };
  },
};
