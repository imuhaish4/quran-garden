/**
 * تطبيع النص العربي للمطابقة بين رسم المصحف العثماني ونص التعرف الصوتي (الإملائي).
 * نحذف التشكيل وعلامات الضبط والوقف، ونوحّد صور الهمزة والألف والتاء المربوطة،
 * ثم نحذف الألفات كلها، لأن الرسم العثماني يحذف ألفات كثيرة يثبتها الإملاء (العٰلمين / العالمين).
 */

const MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;

export function normalizeArabic(input: string): string {
  return input
    .replace(/ٱ/g, "ا")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه")
    .replace(MARKS, "")
    .replace(/[ءا]/g, "")
    .replace(/[^ء-ي]/g, "");
}

/** يقسم نص آية عثمانية إلى كلمات، مع إسقاط علامات الوقف المنفصلة */
export function splitWords(text: string): string[] {
  return text.split(/\s+/).filter((w) => /[ء-ي]/.test(w));
}

export function splitHeard(text: string): string[] {
  return text
    .split(/[\s،,.؟?!؛]+/)
    .map((w) => normalizeArabic(w))
    .filter(Boolean);
}

/** نسبة التشابه بين كلمتين مطبّعتين، من 0 إلى 1 (مسافة ليفنشتاين) */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const prev = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}

/** الحروف المقطعة في أوائل السور، بعد التطبيع */
const MUQATTAAT = new Set(["لم", "لمص", "لر", "لمر", "كهيعص", "طه", "طسم", "طس", "يس", "ص", "حم", "عسق", "ق", "ن"]);

export function isMuqattaat(surah: number, ayah: number, wordIndex: number, original: string): boolean {
  if (ayah > 2 || wordIndex > 0) return false;
  if (!MUQATTAAT.has(normalizeArabic(original))) return false;
  // الحروف المقطعة مرسومة بعلامة المد (ٓ)، عدا "طه"؛ وبهذا لا تلتبس "لَمۡ" في أول البينة
  return original.includes("\u0653") || surah === 20;
}
