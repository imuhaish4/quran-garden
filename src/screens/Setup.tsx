import { useEffect, useState } from "preact/hooks";
import { ENGINES } from "../engines/registry";
import type { Availability } from "../engines/types";
import { ayahCount, branchesOf, quran, surahName } from "../core/quran";
import { splitWords } from "../core/normalize";
import { store, type AppState, type PlanSeg } from "../core/store";
import { num, Sheet } from "../ui/common";
import { MicGate, MicNote, permissionPersists, speechSupported, useMic } from "../ui/mic";

const KIND_LABEL: Record<PlanSeg["kind"], string> = { new: "حفظ جديد", review: "مراجعة", verify: "تحقق من حفظ سابق" };
const WORDS_PER_MIN = 75;

function wordsOf(seg: PlanSeg) {
  const a = quran().surahs[seg.s - 1].a;
  let n = 0;
  for (let i = seg.from; i <= seg.to; i++) n += splitWords(a[i - 1]).length;
  return n;
}

interface Props {
  st: AppState;
  segs: PlanSeg[];
  onClose: () => void;
  onGo: (segs: PlanSeg[], engineId: string) => void;
}

export function Setup({ st, segs: initial, onClose, onGo }: Props) {
  const [segs, setSegs] = useState(initial);
  const [engineId, setEngineId] = useState(st.engine ?? ENGINES[0].info.id);
  const [avail, setAvail] = useState<Record<string, Availability | undefined>>({});
  const [minutes, setMinutes] = useState("");
  const mic = useMic();

  useEffect(() => {
    let live = true;
    for (const e of ENGINES)
      e.checkAvailability(st.engineSettings[e.info.id] ?? {}).then((a) => live && setAvail((m) => ({ ...m, [e.info.id]: a })));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    // إن لم يكن المحرك المحفوظ متاحًا، اختر أول متاح يتحقق
    const cur = avail[engineId];
    if (cur && !cur.ok) {
      const firstOk = ENGINES.find((e) => e.info.verifies && avail[e.info.id]?.ok) ?? ENGINES.find((e) => avail[e.info.id]?.ok);
      if (firstOk && firstOk.info.id !== engineId && !st.engine) setEngineId(firstOk.info.id);
    }
  }, [avail]);

  const total = segs.reduce((n, s) => n + wordsOf(s), 0);
  const estimate = Math.max(1, Math.round(total / WORDS_PER_MIN));

  const fitMinutes = (m: number) => {
    let acc = 0;
    const out: PlanSeg[] = [];
    for (const s of initial) {
      const w = wordsOf(s);
      if (out.length && acc + w > m * WORDS_PER_MIN) break;
      out.push(s);
      acc += w;
    }
    setSegs(out);
  };

  const single = segs.length === 1 ? segs[0] : null;
  const engine = ENGINES.find((e) => e.info.id === engineId)!;
  const ok = avail[engineId]?.ok;
  // إملاء Claude يطلب الإذن بنفسه؛ بقية محركات الصوت نطلب لها الميكروفون صراحة قبل البدء
  const voice = engine.info.needsMic && engine.info.id !== "claude-dictation";
  const gate = voice && permissionPersists();
  const micReady = !gate || mic.state === "granted";
  const micBlocked = gate && (mic.state === "denied" || mic.state === "unsupported" || mic.state === "insecure");
  const go = async () => {
    if (!micReady && !(await mic.request())) return;
    store.update((d) => void (d.engine = engineId));
    onGo(segs, engineId);
  };

  return (
    <Sheet title="جلسة سقيا" onClose={onClose}>
      <div class="setup">
        <ol class="seg-list">
          {segs.map((s, i) => (
            <li key={i}>
              <span class={`kind k-${s.kind}`}>{KIND_LABEL[s.kind]}</span>
              <b>سورة {surahName(s.s)}</b>
              <span>
                الآيات {num(s.from)}–{num(s.to)}
              </span>
              {segs.length > 1 && (
                <button class="link" onClick={() => setSegs(segs.filter((_, k) => k !== i))} aria-label="احذف المقطع">
                  حذف
                </button>
              )}
            </li>
          ))}
        </ol>
        {single && (
          <div class="row wrap range">
            <label>
              من آية
              <input
                id="from"
                type="number"
                min={1}
                max={single.to}
                value={single.from}
                onInput={(e) => setSegs([{ ...single, from: Math.max(1, Math.min(single.to, Number((e.target as HTMLInputElement).value) || 1)) }])}
              />
            </label>
            <label>
              إلى آية
              <input
                id="to"
                type="number"
                min={single.from}
                max={ayahCount(single.s)}
                value={single.to}
                onInput={(e) =>
                  setSegs([{ ...single, to: Math.min(ayahCount(single.s), Math.max(single.from, Number((e.target as HTMLInputElement).value) || single.from)) }])
                }
              />
            </label>
            <label>
              النوع
              <select id="kind" value={single.kind} onChange={(e) => setSegs([{ ...single, kind: (e.target as HTMLSelectElement).value as PlanSeg["kind"] }])}>
                {Object.entries(KIND_LABEL).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <div class="row wrap time-row">
          <span>
            تقدير الوقت: {estimate === 1 ? "نحو دقيقة" : estimate === 2 ? "نحو دقيقتين" : `نحو ${num(estimate)} ${estimate > 10 ? "دقيقة" : "دقائق"}`} ({num(total)} كلمة)
          </span>
          {initial.length > 1 && (
            <label class="inline">
              عندي
              <input
                id="minutes"
                type="number"
                min={1}
                value={minutes}
                placeholder="١٥"
                onInput={(e) => {
                  const v = (e.target as HTMLInputElement).value;
                  setMinutes(v);
                  if (Number(v) > 0) fitMinutes(Number(v));
                }}
              />
              دقيقة
            </label>
          )}
        </div>

        {gate && <MicGate mic={mic} />}
        {voice && !gate && <MicNote />}
        {!engine.info.needsMic && !speechSupported() && (
          <p class="note">
            متصفحك لا يدعم التعرف على الكلام، لذلك اختير التقييم الذاتي. للتسميع بصوتك افتح الموقع في Chrome أو Edge أو Safari.
          </p>
        )}

        <fieldset class="engines">
          <legend>محرك التسميع</legend>
          {ENGINES.map((e) => {
            const a = avail[e.info.id];
            return (
              <label key={e.info.id} class={`engine-opt${engineId === e.info.id ? " on" : ""}${a && !a.ok ? " off" : ""}`}>
                <input type="radio" name="engine" value={e.info.id} checked={engineId === e.info.id} onChange={() => setEngineId(e.info.id)} />
                <span>
                  <b>{e.info.name}</b>
                  {!e.info.verifies && <em class="tag">{e.info.records ? "تقييم ذاتي" : "لا يُحفظ"}</em>}
                  <small>{e.info.description}</small>
                  {a && !a.ok && <small class="why">{a.reason}</small>}
                  {!a && <small class="why">يُفحص…</small>}
                </span>
              </label>
            );
          })}
        </fieldset>

        <label class="switch">
          <input type="checkbox" checked={st.khalwa} onChange={(e) => store.update((d) => void (d.khalwa = (e.target as HTMLInputElement).checked))} />
          وضع الخلوة: ملء الشاشة وإخفاء كل ما سوى الغصن
        </label>

        <div class="row end">
          <button class="btn quiet" onClick={onClose}>
            ليس الآن
          </button>
          <button class="btn primary" disabled={!ok || !segs.length || micBlocked || mic.busy} onClick={go}>
            {ok === undefined
              ? "يُفحص المحرك…"
              : !ok
                ? "المحرك غير متاح"
                : micBlocked
                  ? "الميكروفون غير متاح"
                  : !micReady
                    ? mic.busy
                      ? "بانتظار إذنك…"
                      : "اسمح بالميكروفون وابدأ"
                    : `ابدأ بـ${engine.info.name}`}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

export function segsForSurahBranch(st: AppState, s: number, b: number, kind: PlanSeg["kind"]): PlanSeg {
  const br = branchesOf(s, st.pagesPerBranch)[b];
  return { s, b, from: br.from, to: br.to, kind, done: false };
}
