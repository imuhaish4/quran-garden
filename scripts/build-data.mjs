// يبني ملف بيانات المصحف المضغوط من حزمتي quran-json (النص العثماني) و quran-meta (الصفحات والأجزاء).
// الاستخدام: node scripts/build-data.mjs <مسار quran.json> <مسار quran-meta/dist/hafs.js>
import { readFileSync, writeFileSync } from "node:fs";
const [, , quranPath, metaPath] = process.argv;
const q = JSON.parse(readFileSync(quranPath, "utf8"));
const m = await import(metaPath);
const juz = [];
for (let j = 1; j <= 30; j++) juz.push([...m.ayahsInPart("juz", j)][0]);
const surahs = q.map((s) => ({
  n: s.name,
  t: s.type === "meccan" ? "م" : "د",
  a: s.verses.map((v) => v.text.replace(/ /g, "")),
  p: s.verses.map((v) => m.findPage(s.id, v.id)),
}));
writeFileSync("public/data/quran.json", JSON.stringify({ juz, surahs }));
console.log("ok", surahs.length, juz.length);
