import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { engineById } from "../engines/registry";
import { expectedRange, surahName } from "../core/quran";
import { SessionController, type SessionSnapshot } from "../core/session";
import { applySession, branchView, ensurePlan, SPECIES, speciesOf, type ApplyOutcome, type AyahResult, type BranchView } from "../core/garden";
import { F_USER, store, type AppState, type PlanSeg } from "../core/store";
import { sfx, startAmbient, stopAmbient, vibrate } from "../core/sound";
import { BranchDrawing, sessionBranchGeom } from "../ui/trees";
import { Icon, num } from "../ui/common";
import { dayIndex } from "../core/time";
import { rec, setRec } from "../core/garden";

type Stage = "read" | "recite" | "review" | "planting";

interface Props {
  st: AppState;
  segs: PlanSeg[];
  engineId: string;
  onExit: (reviewedSurahs: number[]) => void;
}

export function Session({ st, segs, engineId, onExit }: Props) {
  const [idx, setIdx] = useState(0);
  const seg = segs[idx];
  const engine = engineById(engineId);
  const [stage, setStage] = useState<Stage>(seg.kind === "new" ? "read" : "recite");
  const [outcome, setOutcome] = useState<{ res: AyahResult[]; out: ApplyOutcome | null; closed: boolean } | null>(null);
  const touched = useRef<number[]>([]);

  const ctrl = useMemo(() => new SessionController(engine, expectedRange(seg.s, seg.from, seg.to), st.engineSettings[engineId] ?? {}), [idx]);
  const [snap, setSnap] = useState<SessionSnapshot>(ctrl.snapshot);
  useEffect(() => ctrl.subscribe(setSnap), [ctrl]);
  useEffect(() => () => void ctrl.close(), [ctrl]);

  useEffect(() => {
    ctrl.onWord = (k) => {
      if (k === "wrong") {
        if (st.sound) sfx.error();
        vibrate([40, 60, 40], st.haptics);
      } else if (k === "ayah") {
        if (st.sound && !engine.info.needsMic) sfx.leaf();
        vibrate(15, st.haptics);
      }
    };
  }, [ctrl]);

  // أصوات الحديقة في مرحلة القراءة فقط، وصمت تام أثناء التسميع
  useEffect(() => {
    if (stage === "read" && st.sound) startAmbient();
    else stopAmbient();
    return () => stopAmbient();
  }, [stage]);

  // مغادرة التطبيق: إيقاف مؤقت، والإغلاق بعد المهلة
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) ctrl.pause();
      else if (ctrl.pausedTooLong()) void ctrl.close();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [ctrl]);

  useEffect(() => {
    if (snap.phase === "complete" || snap.phase === "closed") finish(snap.phase === "closed");
  }, [snap.phase]);

  // إعادة رسم دورية لإخفاء الورقة الصفراء المؤقتة والتلميح بعد مدتهما
  const [, setTick] = useState(0);
  useEffect(() => {
    if (stage !== "recite") return;
    const t = setInterval(() => setTick((x) => x + 1), 500);
    return () => clearInterval(t);
  }, [stage]);

  const finish = (closed: boolean) => {
    const res = ctrl.results();
    setOutcome({ res, out: null, closed });
    const hasMarks = snap.ayat.some((a) => a.marks.some((m) => m.kind !== "hint"));
    setStage(hasMarks ? "review" : "planting");
    if (!hasMarks) commit(res, closed, []);
    exitFullscreen();
  };

  const commit = (res: AyahResult[], closed: boolean, cleared: { a: number; word: number }[]) => {
    const day = dayIndex();
    let out: ApplyOutcome | null = null;
    if (engine.info.records && res.some((r) => r.passed || r.errors)) {
      store.update((d) => {
        out = applySession(d, seg.s, res, { verifies: engine.info.verifies, day });
        for (const c of cleared) {
          const r = rec(d, seg.s, c.a);
          r[4] |= F_USER;
          setRec(d, seg.s, c.a, r);
        }
        const passedAll = res.every((r) => r.passed);
        if (!closed) {
          d.sessions.push({
            d: day,
            t: Date.now(),
            s: seg.s,
            from: seg.from,
            to: seg.to,
            kind: seg.kind,
            ok: res.filter((r) => r.passed).length,
            total: res.length,
            first: res.filter((r) => r.firstTry).length,
            engine: engine.info.id,
            seeds: out!.seeds,
          });
        }
        ensurePlan(d, day);
        if (passedAll && d.plan) {
          for (const p of d.plan.segs) if (p.s === seg.s && p.from >= seg.from && p.to <= seg.to) p.done = true;
        }
        if (seg.kind === "new" && d.current === seg.s) {
          const done = [...Array(d.ayat[seg.s]?.length ?? 0)].every((_, i) => (d.ayat[seg.s]?.[i]?.[0] ?? 0) > 0);
          if (done) d.current = null;
        }
      });
      touched.current.push(seg.s);
      if (st.sound && res.every((r) => r.passed)) sfx.drop();
    }
    setOutcome({ res, out, closed });
  };

  const next = () => {
    if (idx + 1 < segs.length) {
      const n = segs[idx + 1];
      setIdx(idx + 1);
      setStage(n.kind === "new" ? "read" : "recite");
      setOutcome(null);
    } else onExit(touched.current);
  };

  const exitFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  };

  const begin = () => {
    // يجب أن يكون بدء المحرك أول ما يحدث في النقرة
    void ctrl.start();
    if (st.khalwa) void document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const header = (
    <header class="sess-h">
      <button class="icon-btn" onClick={() => onExit(touched.current)} aria-label="إنهاء الجلسة">
        <Icon name="close" />
      </button>
      <div>
        <h2>
          سورة {surahName(seg.s)} <small>الآيات {num(seg.from)}–{num(seg.to)}</small>
        </h2>
        {segs.length > 1 && (
          <div class="drops" aria-label={`المقطع ${num(idx + 1)} من ${num(segs.length)}`}>
            {segs.map((_, i) => (
              <span key={i} class={`drop${i < idx ? " full" : i === idx ? " now" : ""}`}>
                <Icon name="drop" size={16} />
              </span>
            ))}
          </div>
        )}
      </div>
      <span class="engine-tag">{engine.info.name}</span>
    </header>
  );

  if (stage === "read") {
    const ex = expectedRange(seg.s, seg.from, seg.to);
    return (
      <div class="session read">
        {header}
        <p class="lead">مرحلة القراءة: اقرأ المقطع وكرره حتى تحفظه، ثم ابدأ التسميع والنص مخفي.</p>
        <div class="mushaf">
          {ex.map((a) => (
            <span key={a.ayah} class="ayah">
              {a.words.map((w) => w.text).join(" ")} <span class="an">﴿{num(a.ayah)}﴾</span>{" "}
            </span>
          ))}
        </div>
        <div class="row end">
          <button class="btn primary big" onClick={() => setStage("recite")}>
            حفظتها، ابدأ التسميع
          </button>
        </div>
      </div>
    );
  }

  if (stage === "review" && outcome) {
    return (
      <ReviewSpots
        seg={seg}
        snap={snap}
        onDone={(cleared) => {
          const res = outcome.res.map((r) => {
            const removed = cleared.filter((c) => c.a === r.a);
            const realErrors = Math.max(0, r.errors - removed.filter((c) => c.kind === "wrong").length);
            const stillUncertain = r.uncertain && !removed.some((c) => c.kind === "uncertain");
            return { ...r, errors: realErrors, firstTry: r.passed && realErrors === 0, uncertain: stillUncertain };
          });
          if (cleared.length)
            store.update((d) => {
              for (const c of cleared)
                d.judgments.push({ t: Date.now(), s: seg.s, a: c.a, word: c.word, heard: c.heard ?? "", verdict: "not-my-mistake" });
            });
          commit(res, outcome.closed, cleared);
          setStage("planting");
        }}
      />
    );
  }

  if (stage === "planting" && outcome) {
    return (
      <Planting
        st={st}
        seg={seg}
        res={outcome.res}
        out={outcome.out}
        closed={outcome.closed}
        records={engine.info.records}
        verifies={engine.info.verifies}
        hasNext={idx + 1 < segs.length}
        nextLabel={idx + 1 < segs.length ? `سورة ${surahName(segs[idx + 1].s)}` : ""}
        onNext={next}
        onGarden={() => onExit(touched.current)}
      />
    );
  }

  // مرحلة التسميع: الغصن الحي في المنتصف والنص مخفي
  const base = branchView(st, seg.s, { index: seg.b, from: seg.from, to: seg.to }, dayIndex());
  const live: BranchView = {
    ...base,
    wilt: 0,
    flower: false,
    fruits: 0,
    untested: false,
    memorized: base.total,
    leaves: base.leaves.map((l, i) => {
      const p = snap.ayat[i];
      if (!p.done) return { ...l, state: "none" as const, gray: false };
      return { ...l, state: p.errors >= 2 ? ("yellow" as const) : p.errors ? ("self" as const) : ("fresh" as const), gray: p.uncertain };
    }),
  };
  const grow = 0.18 + 0.8 * (snap.wordsDoneTotal / Math.max(1, snap.wordsTotal));
  const showError = snap.lastError && Date.now() - snap.lastError.at < 1800 ? snap.lastError.ayah : null;
  const hintVisible = snap.hint && Date.now() - snap.hint.at < 4000;
  const actions = ctrl.actions();
  const sp = SPECIES.find((x) => x.id === speciesOf(st, seg.s))!;
  const ayahNow = Math.min(snap.cursor.ayah, ctrl.expected.length - 1);

  return (
    <div class={`session recite${st.khalwa ? " khalwa" : ""}`}>
      {header}
      <div class="stage">
        <svg viewBox="0 0 400 400" class={`live-branch${showError !== null ? " shake" : ""}`} role="img" aria-label="الغصن الحي">
          <ellipse cx="60" cy="372" rx="70" ry="12" fill="rgba(70,50,25,.15)" />
          <path d="M20 400 Q 30 370 40 360" stroke="#7a5136" stroke-width="12" fill="none" stroke-linecap="round" />
          <BranchDrawing b={live} g={sessionBranchGeom()} species={sp.id} leafSize={Math.max(13, Math.min(30, 170 / Math.sqrt(live.total + 2)))} grow={grow} errorLeaf={showError} />
        </svg>
        <div class={`listen ${snap.phase === "running" ? snap.listening : "idle"}`} aria-live="polite">
          <span class="ring" />
          <span>
            {snap.phase === "ready"
              ? "مستعد"
              : snap.phase === "paused"
                ? "متوقف مؤقتًا"
                : snap.listening === "listening"
                  ? "أستمع…"
                  : snap.listening === "processing"
                    ? "يُحلَّل…"
                    : engine.info.needsMic
                      ? "توقف الاستماع"
                      : "تلُ الآية غيبًا ثم احكم عليها"}
          </span>
          <span class="where">
            الآية {num(ctrl.expected[ayahNow].ayah)}، اجتزت {num(snap.ayat.filter((a) => a.done).length)} من {num(snap.ayat.length)}
          </span>
        </div>
        {hintVisible && <p class="hint-word quran">{snap.hint!.text}</p>}
        {snap.message && <p class="msg">{snap.message}</p>}
        {snap.error && <p class="msg err">{snap.error}</p>}
      </div>
      <footer class="sess-f">
        {snap.phase === "ready" && (
          <button class="btn primary big" onClick={begin}>
            <Icon name={engine.info.needsMic ? "mic" : "play"} /> ابدأ التلاوة
          </button>
        )}
        {snap.phase === "paused" && (
          <button class="btn primary big" onClick={() => ctrl.resume()}>
            <Icon name="play" /> عُد إلى جلستك
          </button>
        )}
        {snap.phase === "running" && (
          <>
            {actions.map((a) => (
              <button key={a.id} class={`btn ${a.tone ?? ""} big`} onClick={() => ctrl.action(a.id)}>
                {a.label}
              </button>
            ))}
            {snap.listening === "stopped" && engine.info.needsMic && (
              <button class="btn primary" onClick={() => ctrl.resume()}>
                <Icon name="mic" /> تابع الاستماع
              </button>
            )}
            <button class="btn quiet" onClick={() => ctrl.hint()} title="يكشف الكلمة التالية ويُحسب خطأ">
              <Icon name="bulb" /> تلميح
            </button>
            <button class="btn quiet" onClick={() => ctrl.pause()}>
              <Icon name="pause" /> إيقاف مؤقت
            </button>
          </>
        )}
        {(snap.phase === "running" || snap.phase === "paused") && snap.ayat.some((a) => a.done) && (
          <button class="btn quiet" onClick={() => void ctrl.close()}>
            أنهِ واحتسب ما اجتزته
          </button>
        )}
      </footer>
    </div>
  );
}

/* ---------- مراجعة المواضع ---------- */

interface Cleared {
  a: number;
  word: number;
  kind: "wrong" | "uncertain";
  heard?: string;
}

function ReviewSpots({ seg, snap, onDone }: { seg: PlanSeg; snap: SessionSnapshot; onDone: (c: Cleared[]) => void }) {
  const ex = useMemo(() => expectedRange(seg.s, seg.from, seg.to), [seg]);
  const [cleared, setCleared] = useState<Cleared[]>([]);
  const items = snap.ayat
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.marks.some((m) => m.kind !== "hint"));
  const isCleared = (a: number, word: number, kind: string) => cleared.some((c) => c.a === a && c.word === word && c.kind === kind);
  return (
    <div class="session review">
      <header class="sess-h">
        <span />
        <h2>مراجعة المواضع</h2>
        <span />
      </header>
      <p class="lead">
        النص ظاهر الآن. <mark class="m-wrong">المظلل</mark> موضع حكم المحرك فيه بخطأ، و<mark class="m-unc">المؤطر</mark> موضع لم يجزم فيه. إن
        كنت متأكدًا أنك لم تخطئ فاضغط «لم أخطئ هنا»، ويُسجَّل حكمك منفصلًا.
      </p>
      <div class="spots">
        {items.map(({ p, i }) => {
          const a = ex[i];
          const marks = p.marks.filter((m) => m.kind !== "hint");
          return (
            <article key={i} class="spot">
              <p class="quran">
                {a.words.map((w, k) => {
                  const m = marks.find((x) => x.word === k);
                  const cls = m ? (isCleared(a.ayah, k, m.kind) ? "m-ok" : m.kind === "wrong" ? "m-wrong" : "m-unc") : "";
                  return (
                    <span key={k} class={cls}>
                      {w.text}{" "}
                    </span>
                  );
                })}
                <span class="an">﴿{num(a.ayah)}﴾</span>
              </p>
              <div class="row wrap">
                {marks.map((m, k) => {
                  const on = isCleared(a.ayah, m.word, m.kind);
                  return (
                    <button
                      key={k}
                      class={`chip${on ? " on" : ""}`}
                      onClick={() =>
                        setCleared(
                          on
                            ? cleared.filter((c) => !(c.a === a.ayah && c.word === m.word && c.kind === m.kind))
                            : [...cleared, { a: a.ayah, word: m.word, kind: m.kind as "wrong" | "uncertain", heard: m.heard }],
                        )
                      }
                    >
                      «{a.words[m.word]?.text}»: {on ? "سُجّل: لم أخطئ" : "لم أخطئ هنا"}
                    </button>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
      <div class="row end">
        <button class="btn primary big" onClick={() => onDone(cleared)}>
          تم، إلى لحظة الغرس
        </button>
      </div>
    </div>
  );
}

/* ---------- لحظة الغرس ---------- */

interface PlantingProps {
  st: AppState;
  seg: PlanSeg;
  res: AyahResult[];
  out: ApplyOutcome | null;
  closed: boolean;
  records: boolean;
  verifies: boolean;
  hasNext: boolean;
  nextLabel: string;
  onNext: () => void;
  onGarden: () => void;
}

function Planting({ seg, res, out, closed, records, verifies, hasNext, nextLabel, onNext, onGarden }: PlantingProps) {
  const passed = res.filter((r) => r.passed).length;
  const first = res.filter((r) => r.firstTry).length;
  const all = passed === res.length;
  const [copied, setCopied] = useState(false);
  const summary = `سقيت اليوم سورة ${surahName(seg.s)} (الآيات ${num(seg.from)}–${num(seg.to)}): ${num(passed)} من ${num(res.length)} آية، ${num(first)} منها من أول محاولة. — الحديقة القرآنية`;
  return (
    <div class="session planting">
      <div class={`sapling${all ? " fly" : ""}`} aria-hidden="true">
        <svg viewBox="0 0 80 100">
          <ellipse cx="40" cy="92" rx="22" ry="6" fill="#a7834f" />
          <path d="M40 90 Q 38 60 42 34" stroke="#7a5136" stroke-width="4" fill="none" />
          <path d="M41 50 C 20 46 14 30 18 24 C 30 26 40 36 41 50 Z" fill={all ? "#4f9a3a" : "#a8c46a"} />
          <path d="M42 38 C 60 34 66 18 62 12 C 50 14 42 24 42 38 Z" fill={all ? "#5fae45" : "#b7cf7c"} />
        </svg>
      </div>
      <h2>{closed ? "أُغلقت الجلسة" : all ? (first === res.length ? "نضارة كاملة" : "نضارة جزئية") : "سقيا ناقصة"}</h2>
      <p class="lead">
        {closed
          ? `طالت الغيبة فأُغلقت الجلسة. احتُسبت ${num(passed)} آية اجتزتها، ولم تُضف شتلة إلى سجل الأيام.`
          : all
            ? first === res.length
              ? "اجتزت المقطع كله من أول محاولة، فنضر الفرع."
              : "اجتزت المقطع بعد إعادة بعض المواضع، فنضر الفرع نضارة جزئية."
            : `اجتزت ${num(passed)} من ${num(res.length)} آية.`}
      </p>
      <dl class="sum">
        <dt>آيات اجتيزت</dt>
        <dd>
          {num(passed)} / {num(res.length)}
        </dd>
        <dt>من أول محاولة</dt>
        <dd>{num(first)}</dd>
        <dt>بذور</dt>
        <dd>{records ? (verifies ? `+${num(out?.seeds ?? 0)}` : "تُكسب بالتسميع المتحقق منه") : "—"}</dd>
      </dl>
      {!records && <p class="note">هذه جلسة محاكاة، فلم تُحفظ نتائجها في الحديقة.</p>}
      {records && !verifies && <p class="note">سُجّلت النتيجة تقييمًا ذاتيًا، لا إتقانًا مؤكدًا.</p>}
      {out?.newMilestones.includes("first-surah") && <p class="note gold">حطّ طائر على شجرتك: أول سورة متقنة. فُتحت الأعناب في المشتل.</p>}
      {out?.newMilestones.includes("first-juz") && <p class="note gold">أول جزء متحقق منه. فُتح الطلح في المشتل.</p>}
      <div class="row wrap center">
        {hasNext && (
          <button class="btn primary big" onClick={onNext}>
            التالي: {nextLabel}
          </button>
        )}
        <button class={`btn ${hasNext ? "quiet" : "primary big"}`} onClick={onGarden}>
          إلى الحديقة
        </button>
        <button
          class="btn quiet"
          onClick={() =>
            navigator.clipboard
              ?.writeText(summary)
              .then(() => setCopied(true))
              .catch(() => {})
          }
        >
          <Icon name="copy" size={18} /> {copied ? "نُسخ" : "انسخ ملخصًا"}
        </button>
      </div>
    </div>
  );
}
