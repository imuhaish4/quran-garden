import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildExpected } from "../src/core/quran";
import { TranscriptTracker } from "../src/engines/transcript-tracker";
import type { EngineEvent } from "../src/engines/types";
import { normalizeArabic } from "../src/core/normalize";

const data = JSON.parse(readFileSync("public/data/quran.json", "utf8"));
const expected = (surah: number, from: number, to: number) =>
  buildExpected(surah, data.surahs[surah - 1].a, from, to);

function run(surah: number, from: number, to: number, chunks: string[], partial = false) {
  const ev: EngineEvent[] = [];
  const t = new TranscriptTracker(expected(surah, from, to), (e) => ev.push(e));
  for (const c of chunks) {
    if (partial) {
      const words = c.split(" ");
      for (let k = 1; k <= words.length; k++) t.pushPartial(words.slice(0, k).join(" "));
    }
    t.pushFinal(c);
  }
  return ev.filter((e) => e.kind === "word") as Extract<EngineEvent, { kind: "word" }>[];
}

describe("normalize", () => {
  it("matches uthmani and imlaai", () => {
    expect(normalizeArabic("ٱلۡعَٰلَمِينَ")).toBe(normalizeArabic("العالمين"));
    expect(normalizeArabic("ٱلرَّحۡمَٰنِ")).toBe(normalizeArabic("الرحمن"));
  });
});

describe("tracker", () => {
  it("Fatiha correct with dictation spelling", () => {
    const w = run(1, 1, 7, [
      "بسم الله الرحمن الرحيم الحمد لله رب العالمين",
      "الرحمن الرحيم مالك يوم الدين",
      "اياك نعبد واياك نستعين اهدنا الصراط المستقيم",
      "صراط الذين انعمت عليهم غير المغضوب عليهم ولا الضالين",
    ], true);
    expect(w.filter((x) => x.verdict === "wrong")).toEqual([]);
    expect(w.length).toBe(29);
  });

  it("detects a substitution", () => {
    const w = run(112, 1, 4, ["قل هو الله احد الله الصمد لم يلد ولم يولد ولم يكن له شريك احد"]);
    expect(w.at(-1)?.verdict).toBe("wrong");
    expect(w.at(-1)?.ayah).toBe(3);
  });

  it("detects an omission", () => {
    const w = run(112, 1, 2, ["قل هو احد"]);
    const bad = w.find((x) => x.verdict === "wrong");
    expect(bad).toBeTruthy();
    expect(bad!.word).toBe(2);
  });

  it("tolerates isti'adha and muqattaat", () => {
    const w = run(2, 1, 2, ["اعوذ بالله من الشيطان الرجيم الف لام ميم ذلك الكتاب لا ريب فيه هدى للمتقين"]);
    expect(w.filter((x) => x.verdict === "wrong")).toEqual([]);
    expect(w[0].verdict).toBe("uncertain");
    expect(w.length).toBe(1 + 7);
  });

  it("handles split/merged words like يا أيها", () => {
    const w = run(2, 21, 21, ["يا ايها الناس اعبدوا ربكم الذي خلقكم والذين من قبلكم لعلكم تتقون"]);
    expect(w.filter((x) => x.verdict === "wrong")).toEqual([]);
  });
});
