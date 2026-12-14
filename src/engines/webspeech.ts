import { TranscriptTracker } from "./transcript-tracker";
import type { EngineSession, EngineSessionContext, RecitationEngine } from "./types";

/**
 * التعرف الصوتي المدمج في المتصفح (Web Speech API).
 * يعمل حين يُستضاف الموقع خارج Claude، في Chrome وEdge وSafari.
 */

type SR = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onstart: (() => void) | null;
};

function ctor(): (new () => SR) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const webSpeechEngine: RecitationEngine = {
  info: {
    id: "web-speech",
    name: "التعرف الصوتي في المتصفح",
    description: "محرك المتصفح العام (Chrome/Edge/Safari) باللغة العربية، مع المطابقة كلمة كلمة. يحتاج إنترنت في أغلب المتصفحات.",
    granularity: "word",
    verifies: true,
    records: true,
    needsMic: true,
    settings: [{ key: "lang", label: "لغة التعرف", placeholder: "ar-SA" }],
  },
  async checkAvailability() {
    if (!ctor()) return { ok: false, reason: "هذا المتصفح لا يدعم التعرف الصوتي." };
    const fp = (document as unknown as { featurePolicy?: { allowsFeature(f: string): boolean } }).featurePolicy;
    if (window.top !== window.self && fp && !fp.allowsFeature("microphone"))
      return { ok: false, reason: "الصفحة داخل إطار لا يسمح بالميكروفون." };
    return { ok: true };
  },
  createSession(ctx: EngineSessionContext): EngineSession {
    const tracker = new TranscriptTracker(ctx.ayat, ctx.emit);
    const C = ctor()!;
    let rec: SR | null = null;
    let wanted = false;

    const make = () => {
      const r = new C();
      r.lang = ctx.settings.lang || "ar-SA";
      r.continuous = true;
      r.interimResults = true;
      r.onstart = () => ctx.emit({ kind: "status", status: "listening" });
      r.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) tracker.pushFinal(res[0].transcript);
          else interim += res[0].transcript + " ";
        }
        if (interim.trim()) tracker.pushPartial(interim);
      };
      r.onerror = (e) => {
        const fatal: Record<string, string> = {
          "not-allowed": "لم يُسمح باستخدام الميكروفون. اسمح به من إعدادات الموقع في المتصفح ثم أعد المحاولة.",
          "service-not-allowed": "المتصفح لا يسمح بخدمة التعرف على الكلام هنا.",
          "audio-capture": "لم يُعثر على ميكروفون، أو يستعمله تطبيق آخر.",
          "language-not-supported": "لغة التعرف غير مدعومة في هذا المتصفح.",
        };
        if (fatal[e.error]) {
          wanted = false;
          ctx.emit({ kind: "error", fatal: true, message: fatal[e.error] });
        } else if (e.error === "network") {
          ctx.emit({ kind: "error", message: "التعرف على الكلام يحتاج اتصالًا بالإنترنت." });
        }
      };
      // المتصفح يوقف الاستماع بعد الصمت؛ نعيد التشغيل ما دامت الجلسة قائمة
      r.onend = () => {
        if (wanted) {
          try {
            r.start();
          } catch {
            ctx.emit({ kind: "status", status: "stopped", reason: "ended" });
          }
        } else ctx.emit({ kind: "status", status: "idle" });
      };
      return r;
    };

    const begin = async () => {
      wanted = true;
      rec ??= make();
      try {
        rec.start();
      } catch {
        // يعمل الاستماع أصلًا
      }
    };
    return {
      start: begin,
      resume: begin,
      pause() {
        wanted = false;
        rec?.stop();
      },
      async stop() {
        wanted = false;
        tracker.stop();
        rec?.abort();
      },
      setCursor(c) {
        tracker.setCursor(c);
      },
    };
  },
};
