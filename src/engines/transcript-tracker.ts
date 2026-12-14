import { similarity, splitHeard } from "../core/normalize";
import type { Cursor, EngineEvent, ExpectedAyah } from "./types";

/**
 * يحوّل نصًا مسموعًا متدفقًا (من أي محرك تعرف صوتي يكتب كلمات) إلى أحكام على كلمات المصحف.
 * يستعمله كل محرك يُخرج نصًا، فلا يحتاج المحرك الجديد إلا أن يمرر النص هنا.
 *
 * - النص المؤقت (partial) يُعتمد منه كل ما عدا آخر كلمة، لأنها قد تتغير.
 * - يتسامح مع الكلمات الزائدة (الاستعاذة، البسملة، التكرار) ضمن حد.
 * - يدمج كلمتين مسموعتين في كلمة عثمانية واحدة والعكس (يا أيها / يٰٓأيها).
 * - الحروف المقطعة لا تُخطّأ: تُعلَّم "غير مؤكدة".
 */

export interface TrackerOptions {
  /** حد التشابه لقبول الكلمة صحيحة */
  accept: number;
  /** ما بين هذا الحد وحد القبول يُعد غير مؤكد */
  doubt: number;
  /** كم كلمة زائدة متتالية نتحمل قبل أن نعدها خطأ */
  maxInsertions: number;
  /** كم كلمة نتقدم للبحث عن سقط */
  lookahead: number;
}

export const DEFAULT_TRACKER: TrackerOptions = { accept: 0.72, doubt: 0.5, maxInsertions: 3, lookahead: 3 };

const OPENING = ["عوذ", "بلله", "من", "لشيطن", "لرجيم", "بسم", "لله", "لرحمن", "لرحيم"];

export class TranscriptTracker {
  private cursor: Cursor = { ayah: 0, word: 0 };
  private finals: string[] = [];
  private partial: string[] = [];
  /** عدد الكلمات المسموعة التي عولجت */
  private consumed = 0;
  private insertions = 0;
  private stopped = false;

  constructor(
    private ayat: ExpectedAyah[],
    private emit: (e: EngineEvent) => void,
    private opts: TrackerOptions = DEFAULT_TRACKER,
  ) {}

  /** نص نهائي: يُلحق بما سُمع */
  pushFinal(text: string) {
    this.finals.push(...splitHeard(text));
    this.partial = [];
    this.emit({ kind: "transcript", text, final: true });
    this.process(true);
  }

  /** تخمين مؤقت يحل محل التخمين السابق */
  pushPartial(text: string) {
    this.partial = splitHeard(text);
    this.emit({ kind: "transcript", text, final: false });
    this.process(false);
  }

  /** نص كامل لدفعة (محركات الخوادم): يعامل كنهائي */
  pushBatch(text: string) {
    this.pushFinal(text);
  }

  /** بعد خطأ: تجاهل كل ما سُمع حتى الآن وابدأ من الموضع الجديد */
  setCursor(c: Cursor) {
    this.cursor = { ...c };
    this.finals = [...this.finals, ...this.partial];
    this.partial = [];
    this.consumed = this.finals.length;
    this.insertions = 0;
  }

  stop() {
    this.stopped = true;
  }

  get position(): Cursor {
    return { ...this.cursor };
  }

  private heardStable(isFinal: boolean): string[] {
    const stablePartial = isFinal ? [] : this.partial.slice(0, -1);
    return [...this.finals, ...stablePartial];
  }

  private expectedAt(c: Cursor) {
    return this.ayat[c.ayah]?.words[c.word];
  }

  private advance(c: Cursor, n = 1): Cursor {
    let { ayah, word } = c;
    for (let i = 0; i < n; i++) {
      word++;
      if (word >= (this.ayat[ayah]?.words.length ?? 0)) {
        ayah++;
        word = 0;
      }
    }
    return { ayah, word };
  }

  private process(isFinal: boolean) {
    if (this.stopped) return;
    const heard = this.heardStable(isFinal);
    // إذا أُعيدت صياغة جزء من المؤقت بعد اعتماده، لا نعيد معالجته
    let i = Math.min(this.consumed, heard.length);
    while (i < heard.length) {
      const exp = this.expectedAt(this.cursor);
      if (!exp) break; // انتهت الآيات
      const h = heard[i];
      const h2 = heard[i + 1];

      // زيادة مسموحة: الاستعاذة والبسملة في أول الآية (إلا إن كانت البسملة هي المتوقعة)
      if (this.cursor.word === 0 && similarity(h, exp.norm) < this.opts.accept && OPENING.some((o) => similarity(h, o) >= 0.8)) {
        i += 1;
        continue;
      }

      // الحروف المقطعة: أي نطق يُقبل كغير مؤكد، وقد يُكتب حروفًا متعددة
      if (exp.special) {
        const next = this.expectedAt(this.advance(this.cursor));
        let j = i;
        while (j < heard.length && j - i < 4 && !(next && similarity(heard[j], next.norm) >= this.opts.accept)) j++;
        if (j === i) j = i + 1;
        this.judge("uncertain", heard.slice(i, j).join(" "));
        i = j;
        continue;
      }

      const s1 = similarity(h, exp.norm);
      // دمج كلمتين مسموعتين لكلمة عثمانية واحدة
      const sMerge = h2 !== undefined ? similarity(h + h2, exp.norm) : 0;
      // كلمة مسموعة واحدة تقابل كلمتين عثمانيتين
      const nextC = this.advance(this.cursor);
      const nextExp = this.expectedAt(nextC);
      const sSplit = nextExp ? similarity(h, exp.norm + nextExp.norm) : 0;

      const best = Math.max(s1, sMerge, sSplit);
      if (best >= this.opts.accept) {
        if (sSplit === best && sSplit > s1) {
          this.judge("correct", h);
          this.judge("correct", h);
          i += 1;
        } else if (sMerge === best && sMerge > s1) {
          this.judge("correct", `${h} ${h2}`);
          i += 2;
        } else {
          this.judge("correct", h);
          i += 1;
        }
        this.insertions = 0;
        continue;
      }

      // سقط: الكلمة المسموعة تطابق كلمة لاحقة بوضوح
      let skipped = 0;
      let c = this.cursor;
      for (let k = 1; k <= this.opts.lookahead; k++) {
        c = this.advance(c);
        const e = this.expectedAt(c);
        if (!e) break;
        if (similarity(h, e.norm) >= Math.max(this.opts.accept, 0.85) && e.norm.length >= 2) {
          skipped = k;
          break;
        }
      }
      if (skipped) {
        this.judge("wrong", `(سقط) ${h}`);
        i = heard.length; // الجلسة ستعيد الموضع
        break;
      }

      if (best >= this.opts.doubt) {
        this.judge("uncertain", h);
        i += 1;
        this.insertions = 0;
        continue;
      }

      // لا تطابق: ننتظر قليلًا فقد تكون كلمة زائدة
      this.insertions++;
      if (this.insertions > this.opts.maxInsertions) {
        this.judge("wrong", h);
        i = heard.length;
        break;
      }
      i += 1;
    }
    this.consumed = i;
  }

  private judge(verdict: "correct" | "wrong" | "uncertain", heard: string) {
    const c = this.cursor;
    this.emit({ kind: "word", ayah: c.ayah, word: c.word, verdict, heard });
    if (verdict !== "wrong") this.cursor = this.advance(c);
  }
}
