import { useState } from "preact/hooks";
import { ayahCount, quran, surahName } from "../core/quran";
import { markPrior, SPECIES, treeView, unlockedSpecies, unmark, nextNewBranch } from "../core/garden";
import { store, type AppState, type PlanSeg } from "../core/store";
import { formatDay } from "../core/time";
import { DetailedTree } from "../ui/trees";
import { Confirm, num, pct, Sheet } from "../ui/common";

interface Props {
  st: AppState;
  day: number;
  s: number;
  onClose: () => void;
  onStart: (segs: PlanSeg[]) => void;
}

export function TreeCard({ st, day, s, onClose, onStart }: Props) {
  const v = treeView(st, s, day);
  const [sel, setSel] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const sd = quran().surahs[s - 1];
  const b = sel !== null ? v.branches[sel] : null;

  const memorizedSegs = (): PlanSeg[] =>
    v.branches
      .filter((x) => x.memorized > 0)
      .map((x) => ({ s, b: x.index, from: x.from, to: x.to, kind: x.untested ? "verify" : "review", done: false }));

  const memorizeNew = () => {
    store.update((d) => {
      d.current = s;
    });
    const nb = nextNewBranch({ ...st, current: s });
    if (nb) onStart([{ s, b: nb.b.index, from: nb.b.from, to: nb.b.to, kind: "new", done: false }]);
  };

  const status = (x: typeof v.branches[number]) => {
    if (!x.memorized) return "لم يُحفظ بعد";
    if (x.untested) return "حفظ سابق لم يُختبر";
    if (x.wilt > 0) return "يحتاج سقيا";
    if (x.yellow) return "فيه موضع خطأ متكرر";
    if (x.fruits) return "إتقان راسخ";
    if (x.flower) return "إتقان أول";
    if (x.leaves.every((l) => l.state === "self")) return "تقييم ذاتي";
    return x.complete ? "نضر" : "يُحفظ";
  };

  return (
    <Sheet title={`سورة ${surahName(s)}`} onClose={onClose} wide>
      <div class="tree-card">
        <div class="tree-stage">
          <DetailedTree view={v} selected={sel} onBranch={(i) => setSel(sel === i ? null : i)} class="tree-svg" />
          <p class="hint-line">اضغط على فرع لترى آياته وموعد مراجعته</p>
        </div>
        <div class="tree-side">
          <p class="meta">
            {sd.t === "م" ? "مكية" : "مدنية"}، {num(ayahCount(s))} {ayahCount(s) <= 10 ? "آيات" : "آية"}، {num(v.branches.length)} {v.branches.length <= 10 ? "فروع" : "فرعًا"}، شجرة {SPECIES.find((x) => x.id === v.species)!.name}
          </p>
          <div class="bars">
            <div class="bar-row">
              <span>المحفوظ</span>
              <div class="bar">
                <i style={{ width: `${v.fraction * 100}%` }} />
              </div>
              <b>{pct(v.fraction)}</b>
            </div>
            <div class="bar-row">
              <span>المتحقق منه</span>
              <div class="bar verified">
                <i style={{ width: `${(v.verified / v.total) * 100}%` }} />
              </div>
              <b>{pct(v.verified / v.total)}</b>
            </div>
          </div>
          {b ? (
            <div class="branch-card">
              <h3>
                الفرع {num(b.index + 1)}: الآيات {num(b.from)}–{num(b.to)}
              </h3>
              <dl>
                <dt>الحالة</dt>
                <dd>{status(b)}</dd>
                <dt>آخر تسميع</dt>
                <dd>{b.lastReview !== null ? formatDay(b.lastReview) : "لم يُسمَّع بعد"}</dd>
                <dt>المراجعة القادمة</dt>
                <dd>{b.due !== null ? (b.due <= day ? "حان موعدها" : formatDay(b.due)) : b.untested ? "تحقق من حفظك السابق" : "—"}</dd>
                {b.yellow > 0 && (
                  <>
                    <dt>مواضع صفراء</dt>
                    <dd>{num(b.yellow)}</dd>
                  </>
                )}
              </dl>
              <button
                class="btn primary"
                onClick={() =>
                  onStart([{ s, b: b.index, from: b.from, to: b.to, kind: !b.memorized ? "new" : b.untested ? "verify" : "review", done: false }])
                }
              >
                {b.memorized ? "اسقِ هذا الفرع" : "احفظ هذا الفرع"}
              </button>
            </div>
          ) : (
            <ul class="branch-list">
              {v.branches.map((x) => (
                <li key={x.index}>
                  <button class="link" onClick={() => setSel(x.index)}>
                    الفرع {num(x.index + 1)} <small>({num(x.from)}–{num(x.to)})</small>
                  </button>
                  <span class={`tag ${x.wilt > 0 || x.yellow ? "wilt" : x.untested ? "dawn" : x.memorized ? "ok" : ""}`}>{status(x)}</span>
                </li>
              ))}
            </ul>
          )}
          <div class="row wrap">
            {v.memorized < v.total && (
              <button class="btn primary" onClick={memorizeNew}>
                احفظ جديدًا
              </button>
            )}
            {v.memorized > 0 && (
              <button class="btn" onClick={() => onStart(memorizedSegs())}>
                سمّع
              </button>
            )}
            <button class="btn quiet" onClick={() => setPicking(!picking)}>
              غيّر النوع
            </button>
          </div>
          {picking && (
            <div class="species-pick">
              {SPECIES.map((sp) => {
                const ok = unlockedSpecies(st, sp.id);
                return (
                  <button
                    key={sp.id}
                    class={`chip${v.species === sp.id ? " on" : ""}`}
                    disabled={!ok}
                    onClick={() => {
                      store.update((d) => {
                        d.species[s] = sp.id;
                      });
                      setPicking(false);
                    }}
                  >
                    {sp.name}
                    {!ok && " (مقفل)"}
                  </button>
                );
              })}
            </div>
          )}
          <div class="row wrap small-actions">
            {v.memorized < v.total && (
              <button
                class="link"
                onClick={() =>
                  store.update((d) => {
                    markPrior(d, s);
                    d.plan = null;
                  })
                }
              >
                سجّلها كلها محفوظًا سابقًا
              </button>
            )}
            {v.memorized > 0 && (
              <button class="link danger" onClick={() => setConfirm(true)}>
                أزل حفظ السورة من الحديقة
              </button>
            )}
          </div>
        </div>
      </div>
      {confirm && (
        <Confirm
          text={`ستُمحى سجلات سورة ${surahName(s)} من الحديقة. هل أنت متأكد؟`}
          yes="أزلها"
          onNo={() => setConfirm(false)}
          onYes={() => {
            store.update((d) => {
              unmark(d, s);
              if (d.current === s) d.current = null;
              d.plan = null;
            });
            setConfirm(false);
          }}
        />
      )}
    </Sheet>
  );
}
