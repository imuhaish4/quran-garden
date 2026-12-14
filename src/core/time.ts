/** رقم اليوم المحلي (لا UTC) منذ 1970 */
export function dayIndex(d = new Date()): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
}

export function dateOfDay(day: number): Date {
  const u = new Date(day * 864e5);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
}

export function formatDay(day: number, opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }) {
  return new Intl.DateTimeFormat("ar", opts).format(dateOfDay(day));
}

export type SkyPhase = "fajr" | "duha" | "asr" | "night";

export function skyPhase(d = new Date()): SkyPhase {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 4.5 && h < 7) return "fajr";
  if (h >= 7 && h < 15) return "duha";
  if (h >= 15 && h < 18.5) return "asr";
  return "night";
}

export interface Hijri {
  day: number;
  month: number;
  year: number;
  label: string;
}

export function hijri(d = new Date()): Hijri | null {
  try {
    const parts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { day: "numeric", month: "numeric", year: "numeric" }).formatToParts(d);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const label = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long" }).format(d);
    return { day: get("day"), month: get("month"), year: parseInt(String(get("year"))), label };
  } catch {
    return null;
  }
}

export type Season = "ramadan" | "ramadan-last10" | "dhulhijja" | null;

export function season(d = new Date()): Season {
  const h = hijri(d);
  if (!h) return null;
  if (h.month === 9) return h.day >= 21 ? "ramadan-last10" : "ramadan";
  if (h.month === 12 && h.day <= 13) return "dhulhijja";
  return null;
}
