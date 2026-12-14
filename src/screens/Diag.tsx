import { useEffect, useRef, useState } from "preact/hooks";
import { micPermission, type MicState } from "../core/mic";
import { Sheet } from "../ui/common";

/**
 * تشخيص التعرف على الكلام: يجرّب المحرك بإعدادات مختلفة ويعرض ما يرد به المتصفح حرفيًا،
 * لمعرفة سبب الفشل على جهاز بعينه (خاصة iPhone).
 */

type SR = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
};

const VARIANTS = [
  { id: "a", label: "عربي، استماع متصل", lang: "ar-SA", continuous: true, interim: true },
  { id: "b", label: "عربي، جملة واحدة", lang: "ar-SA", continuous: false, interim: false },
  { id: "c", label: "عربي عام (ar)", lang: "ar", continuous: false, interim: false },
  { id: "d", label: "إنجليزي (en-US)", lang: "en-US", continuous: false, interim: false },
  { id: "e", label: "لغة الجهاز", lang: "", continuous: false, interim: false },
];

export function Diag({ onClose }: { onClose: () => void }) {
  const [log, setLog] = useState<string[]>([]);
  const [mic, setMic] = useState<MicState | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const t0 = useRef(0);
  const cur = useRef<SR | null>(null);
  useEffect(() => {
    void micPermission().then(setMic);
    return () => cur.current?.abort();
  }, []);

  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone || matchMedia("(display-mode: standalone)").matches;
  const add = (s: string) => setLog((l) => [...l, `${((performance.now() - t0.current) / 1000).toFixed(1)}ث  ${s}`]);

  const run = (v: (typeof VARIANTS)[number]) => {
    cur.current?.abort();
    if (!C) return;
    t0.current = performance.now();
    setLog((l) => [...l, `— ${v.label} —`]);
    setRunning(v.id);
    let r: SR;
    try {
      r = new C();
    } catch (e) {
      add(`تعذر الإنشاء: ${String(e)}`);
      setRunning(null);
      return;
    }
    cur.current = r;
    if (v.lang) r.lang = v.lang;
    r.continuous = v.continuous;
    r.interimResults = v.interim;
    r.onstart = () => add("بدأ الاستماع ✓");
    r.onaudiostart = () => add("يصل الصوت ✓");
    r.onspeechstart = () => add("سُمع كلام ✓");
    r.onresult = (e) => {
      const res = e.results[e.results.length - 1];
      add(`${res.isFinal ? "نتيجة" : "مؤقت"}: ${res[0].transcript}`);
    };
    r.onerror = (e) => add(`خطأ: ${e.error}${e.message ? ` (${e.message})` : ""}`);
    r.onend = () => {
      add("انتهى");
      setRunning(null);
    };
    // يجب أن يكون start داخل النقرة نفسها
    try {
      r.start();
      add("استُدعي start");
    } catch (e) {
      add(`رفض start: ${String(e)}`);
      setRunning(null);
    }
    setTimeout(() => {
      if (cur.current === r) r.stop();
    }, 8000);
  };

  const report = [
    `المتصفح: ${navigator.userAgent}`,
    `تطبيق على الشاشة الرئيسية: ${standalone ? "نعم" : "لا"}`,
    `اتصال آمن: ${isSecureContext ? "نعم" : "لا"}`,
    `المحرك: ${w.SpeechRecognition ? "SpeechRecognition" : w.webkitSpeechRecognition ? "webkitSpeechRecognition" : "غير موجود"}`,
    `إذن الميكروفون: ${mic ?? "…"}`,
    `لغات الجهاز: ${navigator.languages.join("، ")}`,
  ];

  return (
    <Sheet title="تشخيص التعرف على الكلام" onClose={onClose}>
      <div class="diag">
        <p class="muted">اضغط كل زر بالترتيب، وتكلّم بعده بجملة قصيرة، ثم انتظر حتى يظهر «انتهى». بعد التجارب كلها صوّر الشاشة وأرسلها.</p>
        <ul class="diag-info">
          {report.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <div class="row wrap">
          {VARIANTS.map((v) => (
            <button key={v.id} class={`btn small${running === v.id ? " primary" : ""}`} disabled={!C} onClick={() => run(v)}>
              {v.label}
            </button>
          ))}
        </div>
        <pre class="diag-log" dir="rtl">{log.length ? log.join("\n") : "لا نتائج بعد."}</pre>
        <div class="row end">
          <button class="btn quiet small" onClick={() => setLog([])}>
            امسح
          </button>
          <button class="btn small" onClick={() => void navigator.clipboard?.writeText([...report, "", ...log].join("\n"))}>
            انسخ التقرير
          </button>
        </div>
      </div>
    </Sheet>
  );
}
