import { useMemo, useState } from "preact/hooks";
import { ayahCount, juzOfSurah, quran, SURAH_COUNT, surahName } from "../core/quran";
import { markPrior } from "../core/garden";
import { store } from "../core/store";
import { num } from "../ui/common";
import { MicGate, MicNote, permissionPersists, useMic } from "../ui/mic";

/**
 * الترحيب الأول: أرض فارغة تحت ضوء الفجر، وسؤالان فقط.
 */
export function Welcome({ onDone }: { onDone: (startVerify: boolean) => void }) {
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [cycle, setCycle] = useState(30);
  const [q, setQ] = useState("");
  const mic = useMic();

  const juzSurahs = useMemo(() => {
    const m: number[][] = Array.from({ length: 30 }, () => []);
    for (let s = 1; s <= SURAH_COUNT; s++) m[juzOfSurah(s) - 1].push(s);
    return m;
  }, []);

  const toggle = (list: number[]) => {
    const n = new Set(picked);
    const allOn = list.every((s) => n.has(s));
    list.forEach((s) => (allOn ? n.delete(s) : n.add(s)));
    setPicked(n);
  };

  const filtered = Array.from({ length: SURAH_COUNT }, (_, i) => i + 1).filter((s) => !q || surahName(s).includes(q.trim()) || String(s) === q.trim());
  const ayatPicked = [...picked].reduce((n, s) => n + ayahCount(s), 0);

  const finish = (verify: boolean) => {
    store.update((d) => {
      for (const s of picked) markPrior(d, s);
      d.cycleDays = cycle;
      d.onboarded = true;
      d.plan = null;
    });
    onDone(verify);
  };

  return (
    <div class="welcome">
      <div class="dawn-sky" aria-hidden="true">
        <div class="dawn-sun" />
        <span class="cloud c1" />
        <span class="cloud c2" />
        <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMax slice" class="dawn-land">
          <path d="M0 92 L 60 60 L 120 84 L 190 46 L 260 86 L 330 58 L 400 80 V150 H0 Z" style={{ fill: "light-dark(#c3cdca, #242d33)" }} />
          <path d="M0 118 L 90 92 L 170 112 L 250 88 L 330 110 L 400 96 V150 H0 Z" style={{ fill: "light-dark(#b3bfb6, #20282c)" }} />
        </svg>
      </div>
      <div class="welcome-card panel">
        <h1 class="ribbon">الحديقة القرآنية</h1>
        {step === 0 && (
          <>
            <p class="lead">كل جلسة تسميع سقيا حية: الفرع ينمو كلمةً كلمة وأنت تتلو، والتلاوة الصحيحة هي الماء.</p>
            <h2>ماذا تحفظ من قبل؟</h2>
            <p class="muted">اختر الأجزاء أو السور. ستنبت أشجارها بلون «لم يُختبر» حتى تسمّعها.</p>
            <div class="juz-grid">
              {juzSurahs.map((list, i) => {
                const on = list.length > 0 && list.every((s) => picked.has(s));
                return (
                  <button key={i} class={`chip${on ? " on" : ""}`} disabled={!list.length} onClick={() => toggle(list)} title={list.length ? list.map(surahName).join("، ") : "لا تبدأ فيه سورة"}>
                    جزء {num(i + 1)}
                  </button>
                );
              })}
            </div>
            <label class="search">
              <span>أو ابحث عن سورة</span>
              <input id="surah-search" type="search" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} placeholder="الملك، يس، ٣٦..." />
            </label>
            <div class="surah-pick">
              {filtered.map((s) => (
                <button key={s} class={`chip${picked.has(s) ? " on" : ""}`} onClick={() => toggle([s])}>
                  {num(s)}. {surahName(s)}
                </button>
              ))}
            </div>
            <div class="row between">
              <span class="muted">{picked.size ? `${num(picked.size)} سورة، ${num(ayatPicked)} آية` : "لا شيء بعد؟ لا بأس، ابدأ بالحفظ الجديد."}</span>
              <button class="btn primary" onClick={() => setStep(1)}>
                التالي
              </button>
            </div>
          </>
        )}
        {step === 1 && (
          <>
            <h2>في كم يومًا تريد أن تمر على محفوظك؟</h2>
            <p class="muted">هذه دورة المراجعة: كل فرع يحين موعده بعدها، ويبدأ في الذبول إن تأخر.</p>
            <div class="row wrap">
              {[7, 14, 30, 60].map((d) => (
                <button key={d} class={`chip big${cycle === d ? " on" : ""}`} onClick={() => setCycle(d)}>
                  {num(d)} يومًا
                </button>
              ))}
              <label class="inline">
                أو
                <input id="cycle" type="number" min={3} max={365} value={cycle} onInput={(e) => setCycle(Math.max(3, Number((e.target as HTMLInputElement).value) || 30))} />
                يومًا
              </label>
            </div>
            <div class="row between">
              <button class="btn quiet" onClick={() => setStep(0)}>
                السابق
              </button>
              <button class="btn primary" onClick={() => setStep(2)}>
                التالي
              </button>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <h2>التسميع بصوتك</h2>
            <p class="muted">تتلو غيبًا، فيستمع التطبيق ويُنبت الغصن كلمةً كلمة، ويتوقف عند الخطأ حتى تصلحه.</p>
            {permissionPersists() ? <MicGate mic={mic} /> : <MicNote />}
            <div class="row between">
              <button class="btn quiet" onClick={() => setStep(1)}>
                السابق
              </button>
              <div class="row">
                {picked.size > 0 ? (
                  <>
                    <button class="btn quiet" onClick={() => finish(false)}>
                      اغرس فقط
                    </button>
                    <button class="btn primary" onClick={() => finish(true)}>
                      اغرس وابدأ أول جلسة تحقق
                    </button>
                  </>
                ) : (
                  <button class="btn primary" onClick={() => finish(false)}>
                    {mic.state === "granted" || !permissionPersists() ? "ادخل الحديقة" : "تخطَّ وادخل الحديقة"}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
      <p class="credit">نص المصحف: الرسم العثماني من موسوعة القرآن الكريم (quranenc.com)، والصفحات والأجزاء من quran-meta.</p>
    </div>
  );
}

export function surahCountInJuz(j: number) {
  return quran().juz[j - 1];
}
