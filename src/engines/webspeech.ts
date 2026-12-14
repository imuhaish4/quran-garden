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
  onerror: ((e: { error: string; message?: string }) => void) | null;
  onstart: (() => void) | null;
  onaudiostart?: (() => void) | null;
};

const LANG_KEY = "qg.speechLang";

const APPLE = () => /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && /Safari/.test(navigator.userAgent) && !/Chrome|CriOS|Edg/.test(navigator.userAgent);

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
    // هل جاء آخر تشغيل من نقرة المستخدم؟ سفاري يرفض التشغيل التلقائي بعد الصمت
    let fromGesture = false;
    // سفاري يرفض الخدمة إن لم يكن في الجهاز معرّف للهجة المطلوبة؛ نجرب لهجات عربية حتى تنجح إحداها
    const saved = localStorage.getItem(LANG_KEY);
    const langs = ctx.settings.lang ? [ctx.settings.lang] : [...new Set([saved ?? "ar-SA", "ar-SA", "ar", "ar-AE", "ar-EG", "ar-KW", "ar-QA"])];
    let li = 0;
    let started = false;

    const make = () => {
      const r = new C();
      if (langs[li]) r.lang = langs[li];
      r.continuous = true;
      r.interimResults = true;
      started = false;
      r.onstart = () => {
        started = true;
        ctx.emit({ kind: "status", status: "listening" });
      };
      r.onaudiostart = () => {
        if (!ctx.settings.lang) localStorage.setItem(LANG_KEY, langs[li]);
      };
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
        const langIssue = e.error === "service-not-allowed" || e.error === "language-not-supported";
        if (langIssue && fromGesture && !started && li < langs.length - 1) {
          // جرّب اللهجة التالية فورًا، ما دمنا قريبين من نقرة المستخدم
          r.onend = null;
          r.onerror = null;
          li++;
          rec = make();
          try {
            rec.start();
          } catch {
            ctx.emit({ kind: "status", status: "stopped", reason: "ended" });
          }
          return;
        }
        if (!fromGesture && (e.error === "not-allowed" || e.error === "service-not-allowed")) {
          // رُفضت إعادة التشغيل التلقائية: ننتظر نقرة "تابع الاستماع"
          wanted = false;
          ctx.emit({ kind: "status", status: "stopped", reason: "ended" });
          return;
        }
        const detail = e.message ? ` [${e.error}: ${e.message}]` : ` [${e.error}]`;
        const fatal: Record<string, string> = {
          "not-allowed": "لم يُسمح باستخدام الميكروفون أو التعرف على الكلام. اسمح بهما من إعدادات الموقع في المتصفح ثم أعد المحاولة.",
          "service-not-allowed": APPLE()
            ? "رفض سفاري خدمة التعرف على الكلام لكل اللهجات العربية. تأكد من: الإعدادات ← عام ← لوحة المفاتيح ← «لغات الإملاء» وفيها العربية، و«تفعيل الإملاء» مشغّل."
            : "المتصفح لا يسمح بخدمة التعرف على الكلام هنا. جرّب Chrome أو Edge.",
          "audio-capture": "لم يُعثر على ميكروفون، أو يستعمله تطبيق آخر.",
          "language-not-supported": "لا تتوفر في هذا المتصفح لهجة عربية للتعرف على الكلام.",
        };
        if (fatal[e.error]) {
          wanted = false;
          ctx.emit({ kind: "error", fatal: true, message: fatal[e.error] + detail });
        } else if (e.error === "network") {
          ctx.emit({ kind: "error", message: "التعرف على الكلام يحتاج اتصالًا بالإنترنت." });
        }
      };
      r.onend = () => {
        // المتصفح يوقف الاستماع بعد الصمت؛ نعيد التشغيل ما دامت الجلسة قائمة
        if (wanted && started) {
          fromGesture = false;
          try {
            r.start();
          } catch {
            ctx.emit({ kind: "status", status: "stopped", reason: "ended" });
          }
        } else if (wanted) ctx.emit({ kind: "status", status: "stopped", reason: "ended" });
        else ctx.emit({ kind: "status", status: "idle" });
      };
      return r;
    };

    const begin = async () => {
      wanted = true;
      fromGesture = true;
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
