/**
 * عقد محرك التسميع.
 *
 * كل محرك (إملاء المتصفح، خادم، نموذج على الجهاز، تقييم ذاتي...) يطبق هذه الواجهة فقط،
 * ولا يعرف شيئًا عن الحديقة أو قواعد الجلسة. منطق اللعبة (الورقة الصفراء، إعادة الآية،
 * التلميح، المهلة) كله في SessionController، فاستبدال المحرك لا يمس الواجهة.
 *
 * طريقتان لكتابة محرك:
 *  1) محرك يُخرج نصًا مسموعًا (كلمات): مرّر النص إلى TranscriptTracker ليطابقه بالآيات
 *     ويُطلق أحداث الكلمات. (أمثلة: dictation.ts, webspeech.ts, http.ts)
 *  2) محرك يطابق بنفسه ويعطي حكمًا لكل كلمة (مثل ReciteQuran أو نموذج فونيمات):
 *     يُطلق أحداث "word" مباشرة. (مثال: demo.ts، وقالب _template.ts)
 */

export type Verdict = "correct" | "wrong" | "uncertain";

/** كلمة متوقعة من نص المصحف */
export interface ExpectedWord {
  /** اللفظ العثماني للعرض */
  text: string;
  /** هيكل الكلمة بعد التطبيع، للمطابقة النصية */
  norm: string;
  /** حروف مقطعة في أول السورة: يصعب على التعرف الصوتي كتابتها */
  special?: boolean;
}

export interface ExpectedAyah {
  surah: number;
  ayah: number;
  words: ExpectedWord[];
}

export interface Cursor {
  /** فهرس الآية داخل الجلسة (لا رقمها في السورة) */
  ayah: number;
  word: number;
}

export type EngineEvent =
  /** حكم على كلمة واحدة */
  | { kind: "word"; ayah: number; word: number; verdict: Verdict; heard?: string; confidence?: number }
  /** حكم على آية كاملة، للمحركات التي لا تعمل على مستوى الكلمة (التقييم الذاتي، الخوادم الدفعية) */
  | { kind: "ayah"; ayah: number; verdict: Verdict }
  /** حالة الاستماع لتحريك مؤشر الميكروفون */
  | { kind: "status"; status: "idle" | "listening" | "processing" | "stopped"; reason?: string }
  /** نص مسموع للتشخيص فقط؛ لا يُعرض أثناء التسميع حتى لا يكشف النص */
  | { kind: "transcript"; text: string; final: boolean }
  | { kind: "error"; message: string; fatal?: boolean };

export interface EngineSessionContext {
  ayat: ExpectedAyah[];
  emit(event: EngineEvent): void;
  /** إعدادات المحرك كما حفظها المستخدم */
  settings: Record<string, string>;
}

/** زر يعرضه المحرك في شاشة الجلسة (مثل "تلوتها صحيحة" في التقييم الذاتي) */
export interface EngineAction {
  id: string;
  label: string;
  tone?: "primary" | "quiet" | "warn";
}

export interface EngineSession {
  /**
   * يُستدعى مباشرة من نقرة المستخدم. ابدأ أي طلب ميكروفون قبل أول await،
   * لأن المتصفح يشترط أن يكون الطلب ضمن النقرة نفسها.
   */
  start(): Promise<void>;
  pause(): void;
  /** يُستدعى من نقرة أيضًا */
  resume(): Promise<void>;
  stop(): Promise<void>;
  /** يخبر المحرك بأن الجلسة أعادت الموضع (بعد خطأ أو تلميح) فيتجاهل ما سُمع قبله */
  setCursor(cursor: Cursor): void;
  /** أزرار خاصة بالمحرك تُعرض في الجلسة، وتتغير بحسب حالته */
  actions?(): EngineAction[];
  onAction?(id: string): void;
}

export interface EngineSettingField {
  key: string;
  label: string;
  placeholder?: string;
  help?: string;
}

export interface EngineInfo {
  id: string;
  name: string;
  description: string;
  /** هل يحكم على كل كلمة؟ إن لم يفعل ينمو الغصن آيةً آية */
  granularity: "word" | "ayah";
  /** هل يُعدّ حكمه تحققًا؟ التقييم الذاتي والمحاكاة لا يُعدّان إتقانًا مؤكدًا */
  verifies: boolean;
  /** هل تُحفظ نتائج الجلسة في الحديقة؟ (المحاكاة لا تحفظ) */
  records: boolean;
  needsMic: boolean;
  settings?: EngineSettingField[];
}

export type Availability = { ok: true } | { ok: false; reason: string };

export interface RecitationEngine {
  info: EngineInfo;
  checkAvailability(settings: Record<string, string>): Promise<Availability>;
  createSession(ctx: EngineSessionContext): EngineSession;
}
