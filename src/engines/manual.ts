import type { EngineSession, EngineSessionContext, RecitationEngine } from "./types";

/**
 * التقييم الذاتي: المسار اليدوي المؤقت في المرحلة الثانية.
 * المستخدم يتلو غيبًا ثم يحكم على كل آية بنفسه؛ النتيجة تُسجَّل "تقييمًا ذاتيًا" لا إتقانًا مؤكدًا.
 */
export const manualEngine: RecitationEngine = {
  info: {
    id: "self",
    name: "التقييم الذاتي",
    description: "تتلو الآية غيبًا ثم تحكم عليها بنفسك. لا يحتاج ميكروفونًا، ويُسجَّل تقييمًا ذاتيًا لا إتقانًا مؤكدًا.",
    granularity: "ayah",
    verifies: false,
    records: true,
    needsMic: false,
  },
  async checkAvailability() {
    return { ok: true };
  },
  createSession(ctx: EngineSessionContext): EngineSession {
    let ayah = 0;
    let running = false;
    return {
      async start() {
        running = true;
        ctx.emit({ kind: "status", status: "idle" });
      },
      async resume() {
        running = true;
      },
      pause() {
        running = false;
      },
      async stop() {
        running = false;
      },
      setCursor(c) {
        ayah = c.ayah;
      },
      actions() {
        return [
          { id: "ok", label: "تلوتها صحيحة", tone: "primary" },
          { id: "bad", label: "أخطأت فيها", tone: "warn" },
        ];
      },
      onAction(id) {
        if (!running || ayah >= ctx.ayat.length) return;
        if (id === "ok") {
          const i = ayah++;
          ctx.emit({ kind: "ayah", ayah: i, verdict: "correct" });
        } else ctx.emit({ kind: "ayah", ayah, verdict: "wrong" });
      },
    };
  },
};
