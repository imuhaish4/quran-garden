import { useEffect, useRef, useState } from "preact/hooks";
import { levelMeter, micPermission, permissionPersists, requestMic, unblockSteps, watchMicPermission, type MicState } from "../core/mic";
import { Icon } from "./common";

export function speechSupported(): boolean {
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return !!(w.SpeechRecognition ?? w.webkitSpeechRecognition);
}

export function useMic() {
  const [state, setState] = useState<MicState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    micPermission().then((s) => live && setState(s));
    const off = watchMicPermission((s) => live && setState(s));
    return () => {
      live = false;
      off();
    };
  }, []);
  const request = async (): Promise<boolean> => {
    setBusy(true);
    setError(null);
    const r = await requestMic();
    setBusy(false);
    if (r.ok) {
      setState("granted");
      return true;
    }
    setState(r.state);
    setError(r.reason);
    return false;
  };
  return { state, busy, error, request };
}

/** على أجهزة Apple: شرح فقط، فالإذن يُطلب عند ضغط زر الميكروفون في صفحة التسميع */
export function MicNote() {
  return (
    <div class="mic-gate s-prompt">
      <span class="mic-ico" aria-hidden="true">
        <Icon name="mic" size={22} />
      </span>
      <div class="mic-body">
        <b>الميكروفون</b>
        <small>
          في صفحة التسميع اضغط زر الميكروفون، فيسألك المتصفح عن الإذن؛ اختر «سماح». جهازك لا يحفظ الإذن مسبقًا، فقد يسألك عند كل جلسة. ولا يحتفظ
          التطبيق بتسجيل لصوتك.
        </small>
        {!speechSupported() && (
          <small class="why">هذا المتصفح لا يدعم التعرف على الكلام، فلن يتحقق من تلاوتك. استعمل سفاري، أو التقييم الذاتي.</small>
        )}
      </div>
    </div>
  );
}

export { permissionPersists };

/** لوحة الميكروفون: تشرح لماذا نحتاجه، وتطلب الإذن، وتعين على إعادة السماح إن حُظر */
export function MicGate({ mic }: { mic: ReturnType<typeof useMic> }) {
  const { state, busy, error, request } = mic;
  const [level, setLevel] = useState<number | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  const test = async () => {
    if (stopRef.current) return;
    const r = await requestMic(true);
    if (!r.ok || !r.stream) return;
    stopRef.current = levelMeter(r.stream, setLevel);
    setTimeout(() => {
      stopRef.current?.();
      stopRef.current = null;
      setLevel(null);
    }, 6000);
  };

  if (state === null) return <div class="mic-gate">…</div>;

  return (
    <div class={`mic-gate s-${state}`}>
      <span class="mic-ico" aria-hidden="true">
        <Icon name="mic" size={22} />
      </span>
      <div class="mic-body">
        {state === "granted" ? (
          <>
            <b>الميكروفون مسموح</b>
            <small>سيستمع التطبيق إلى تلاوتك أثناء جلسة التسميع فقط.</small>
            {level !== null ? (
              <span class="level" aria-label="مستوى الصوت">
                <i style={{ transform: `scaleX(${Math.max(0.03, level)})` }} />
              </span>
            ) : (
              <button class="link" onClick={test}>
                اختبر الصوت
              </button>
            )}
          </>
        ) : state === "denied" ? (
          <>
            <b>الميكروفون محظور لهذا الموقع</b>
            <small>لن يطلب المتصفح الإذن مرة أخرى حتى تسمح به يدويًا:</small>
            <ol class="steps">
              {unblockSteps().map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
            <button class="btn small" onClick={request} disabled={busy}>
              حاولت، تحقق مرة أخرى
            </button>
          </>
        ) : state === "insecure" || state === "unsupported" ? (
          <>
            <b>لا يمكن استخدام الميكروفون هنا</b>
            <small>{error ?? (state === "insecure" ? "افتح الموقع عبر رابط آمن يبدأ بـ https." : "جرّب Chrome أو Edge أو Safari.")}</small>
          </>
        ) : (
          <>
            <b>اسمح باستخدام الميكروفون</b>
            <small>
              يستمع التطبيق إلى تلاوتك ويطابقها بالآيات كلمةً كلمة. سيسألك المتصفح عن الإذن مرة واحدة، ولا يحتفظ التطبيق بتسجيل لصوتك.
            </small>
            {error && <small class="why">{error}</small>}
            <button class="btn primary small" onClick={request} disabled={busy}>
              <Icon name="mic" size={18} /> {busy ? "بانتظار إذنك…" : "اسمح باستخدام الميكروفون"}
            </button>
          </>
        )}
        {!speechSupported() && state !== "insecure" && (
          <small class="why">
            هذا المتصفح لا يدعم التعرف على الكلام، فلن يتحقق من تلاوتك. افتح الموقع في Chrome أو Edge أو Safari، أو استعمل التقييم الذاتي.
          </small>
        )}
      </div>
    </div>
  );
}
