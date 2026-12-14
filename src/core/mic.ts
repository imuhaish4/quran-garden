/**
 * إذن الميكروفون: طلبه صراحة بنقرة من المستخدم، ومعرفة حالته، وشرح طريقة إعادة السماح.
 * المتصفح لا يعرض نافذة الإذن إلا عند طلب الميكروفون فعلًا، لذلك نطلبه بـ getUserMedia
 * ثم نغلق المسار فورًا؛ ومحرك التعرف يستعمل الإذن نفسه بعد ذلك دون سؤال جديد.
 */

export type MicState = "granted" | "prompt" | "denied" | "unsupported" | "insecure";

export type MicResult = { ok: true } | { ok: false; state: MicState; reason: string };

/**
 * متصفحات Apple (كل متصفحات iPhone وiPad، وسفاري على الماك) لا تحفظ إذن الميكروفون:
 * تمنحه للطلب الحاضر ثم تسحبه. فلا فائدة من طلبه مسبقًا، ويُطلب عند بدء الاستماع نفسه.
 */
export function permissionPersists(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const macSafari = /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox|OPR/.test(ua);
  return !(ios || macSafari);
}

export function micSupported(): MicState | null {
  if (!window.isSecureContext) return "insecure";
  if (!navigator.mediaDevices?.getUserMedia) return "unsupported";
  return null;
}

/** حالة الإذن دون أن تظهر للمستخدم أي نافذة */
export async function micPermission(): Promise<MicState> {
  const bad = micSupported();
  if (bad) return bad;
  try {
    const p = await navigator.permissions.query({ name: "microphone" as PermissionName });
    return p.state === "granted" ? "granted" : p.state === "denied" ? "denied" : "prompt";
  } catch {
    // فايرفوكس وبعض نسخ سفاري لا تدعم الاستعلام: نعدّه "لم يُسأل بعد"
    return "prompt";
  }
}

/** يتابع تغيّر الإذن (حين يغيّره المستخدم من إعدادات المتصفح) */
export function watchMicPermission(cb: (s: MicState) => void): () => void {
  let status: PermissionStatus | null = null;
  let live = true;
  const on = () => status && cb(status.state === "granted" ? "granted" : status.state === "denied" ? "denied" : "prompt");
  navigator.permissions
    ?.query({ name: "microphone" as PermissionName })
    .then((s) => {
      if (!live) return;
      status = s;
      s.addEventListener("change", on);
    })
    .catch(() => {});
  return () => {
    live = false;
    status?.removeEventListener("change", on);
  };
}

/** يطلب الميكروفون؛ يجب أن يُستدعى من نقرة المستخدم */
export async function requestMic(keep = false): Promise<MicResult & { stream?: MediaStream }> {
  const bad = micSupported();
  if (bad) return { ok: false, state: bad, reason: reasonFor(bad) };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    if (!keep) stream.getTracks().forEach((t) => t.stop());
    return keep ? { ok: true, stream } : { ok: true };
  } catch (e) {
    const name = (e as DOMException)?.name ?? "";
    if (name === "NotAllowedError" || name === "PermissionDeniedError") return { ok: false, state: "denied", reason: reasonFor("denied") };
    if (name === "NotFoundError" || name === "DevicesNotFoundError") return { ok: false, state: "unsupported", reason: "لم يُعثر على ميكروفون في هذا الجهاز." };
    if (name === "NotReadableError") return { ok: false, state: "prompt", reason: "الميكروفون مشغول بتطبيق آخر. أغلقه ثم حاول مرة أخرى." };
    if (name === "SecurityError") return { ok: false, state: "insecure", reason: reasonFor("insecure") };
    return { ok: false, state: "prompt", reason: "تعذر فتح الميكروفون. حاول مرة أخرى." };
  }
}

export function reasonFor(s: MicState): string {
  switch (s) {
    case "denied":
      return "الميكروفون محظور لهذا الموقع.";
    case "insecure":
      return "يحتاج الميكروفون اتصالًا آمنًا (https).";
    case "unsupported":
      return "هذا المتصفح لا يتيح الوصول إلى الميكروفون.";
    default:
      return "";
  }
}

/** خطوات إعادة السماح بحسب الجهاز */
export function unblockSteps(): string[] {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const safari = /Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg/.test(ua);
  if (ios)
    return [
      "اضغط «aA» في شريط العنوان، ثم «إعدادات موقع الويب».",
      "اجعل «الميكروفون» على «سماح».",
      "أعد تحميل الصفحة.",
    ];
  if (android)
    return ["اضغط أيقونة الإعدادات بجوار عنوان الموقع.", "افتح «الأذونات» واجعل «الميكروفون» مسموحًا.", "أعد تحميل الصفحة."];
  if (safari) return ["من قائمة Safari اختر «إعدادات هذا الموقع».", "اجعل «الميكروفون» على «سماح».", "أعد تحميل الصفحة."];
  return ["اضغط أيقونة القفل أو الإعدادات بجوار عنوان الموقع.", "اجعل «الميكروفون» على «سماح».", "أعد تحميل الصفحة."];
}

/** مقياس مستوى الصوت لاختبار الميكروفون؛ يعيد دالة إيقاف */
export function levelMeter(stream: MediaStream, cb: (level: number) => void): () => void {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  const src = ctx.createMediaStreamSource(stream);
  const an = ctx.createAnalyser();
  an.fftSize = 512;
  src.connect(an);
  const buf = new Uint8Array(an.fftSize);
  let raf = 0;
  const tick = () => {
    an.getByteTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += ((v - 128) / 128) ** 2;
    cb(Math.min(1, Math.sqrt(sum / buf.length) * 4));
    raf = requestAnimationFrame(tick);
  };
  tick();
  return () => {
    cancelAnimationFrame(raf);
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  };
}
