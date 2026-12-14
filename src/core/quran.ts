import { isMuqattaat, normalizeArabic, splitWords } from "./normalize";
import type { ExpectedAyah } from "../engines/types";

export interface SurahData {
  /** الاسم */
  n: string;
  /** م مكية / د مدنية */
  t: string;
  /** نص الآيات بالرسم العثماني */
  a: string[];
  /** رقم صفحة مصحف المدينة لكل آية */
  p: number[];
}

export interface QuranData {
  juz: [number, number][];
  surahs: SurahData[];
}

let data: QuranData | null = null;

/** يحمّل نص المصحف مع إظهار التقدم بالبايتات */
export async function loadQuran(onProgress?: (bytes: number) => void): Promise<QuranData> {
  if (data) return data;
  const res = await fetch("./data/quran.json");
  if (!res.ok || !res.body) throw new Error("تعذر تحميل نص المصحف");
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onProgress?.(got);
  }
  const all = new Uint8Array(got);
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  data = JSON.parse(new TextDecoder().decode(all)) as QuranData;
  return data;
}

export function quran(): QuranData {
  if (!data) throw new Error("المصحف لم يُحمَّل بعد");
  return data;
}

export function setQuranForTests(d: QuranData) {
  data = d;
}

export function surahName(s: number): string {
  return quran().surahs[s - 1].n;
}

export function ayahCount(s: number): number {
  return quran().surahs[s - 1].a.length;
}

export function buildExpected(surah: number, texts: string[], from: number, to: number): ExpectedAyah[] {
  const out: ExpectedAyah[] = [];
  for (let a = from; a <= to; a++) {
    const words = splitWords(texts[a - 1]).map((w, i) => {
      const norm = normalizeArabic(w) || "ا";
      return { text: w, norm, special: isMuqattaat(surah, a, i, w) || undefined };
    });
    out.push({ surah, ayah: a, words });
  }
  return out;
}

export function expectedRange(surah: number, from: number, to: number): ExpectedAyah[] {
  return buildExpected(surah, quran().surahs[surah - 1].a, from, to);
}

/** الجزء الذي تبدأ فيه السورة */
export function juzOfSurah(s: number): number {
  const j = quran().juz;
  let r = 1;
  for (let i = 0; i < j.length; i++) if (j[i][0] < s || (j[i][0] === s && j[i][1] === 1)) r = i + 1;
  return r;
}

export function juzOfAyah(s: number, a: number): number {
  const j = quran().juz;
  let r = 1;
  for (let i = 0; i < j.length; i++) if (j[i][0] < s || (j[i][0] === s && j[i][1] <= a)) r = i + 1;
  return r;
}

/** فرع = مدى من آيات السورة */
export interface Branch {
  index: number;
  from: number;
  to: number;
}

const branchCache = new Map<string, Branch[]>();

/**
 * تقسيم السورة إلى فروع ثابتة: كل فرع صفحة أو صفحتان من مصحف المدينة
 * (بحسب الإعداد)، وثلاثة فروع على الأقل حتى للسور القصيرة.
 */
export function branchesOf(s: number, pagesPerBranch = 1): Branch[] {
  const key = `${s}:${pagesPerBranch}`;
  const hit = branchCache.get(key);
  if (hit) return hit;
  const sd = quran().surahs[s - 1];
  const n = sd.a.length;
  let groups: [number, number][] = [];
  let start = 1;
  const firstPage = sd.p[0];
  const bucket = (a: number) => Math.floor((sd.p[a - 1] - firstPage) / pagesPerBranch);
  for (let a = 2; a <= n + 1; a++) {
    if (a === n + 1 || bucket(a) !== bucket(start)) {
      groups.push([start, a - 1]);
      start = a;
    }
  }
  // حد أدنى ثلاثة فروع: نقسم بالتساوي على عدد الكلمات
  if (groups.length < 3) {
    const words = sd.a.map((t) => splitWords(t).length);
    const total = words.reduce((x, y) => x + y, 0);
    groups = [];
    let acc = 0;
    let from = 1;
    for (let a = 1; a <= n; a++) {
      acc += words[a - 1];
      const remainingAyat = n - a;
      const remainingGroups = 3 - groups.length - 1;
      const target = (total * (groups.length + 1)) / 3;
      if ((acc >= target && remainingAyat >= remainingGroups) || remainingAyat === remainingGroups) {
        if (groups.length < 2) {
          groups.push([from, a]);
          from = a + 1;
        }
      }
    }
    groups.push([from, n]);
  }
  const res = groups.map(([from, to], index) => ({ index, from, to }));
  branchCache.set(key, res);
  return res;
}

export function branchOfAyah(s: number, a: number, ppb = 1): number {
  return branchesOf(s, ppb).findIndex((b) => a >= b.from && a <= b.to);
}

export const SURAH_COUNT = 114;
