import { useEffect, useState } from "preact/hooks";
import { ENGINES } from "../engines/registry";
import type { Availability } from "../engines/types";
import { DECOR, regularity, SPECIES, totals, unlockedSpecies, weakSpots, treeView } from "../core/garden";
import { quran, surahName } from "../core/quran";
import { freshState, store, type AppState } from "../core/store";
import { dateOfDay, formatDay } from "../core/time";
import { setSoundEnabled } from "../core/sound";
import { Confirm, Icon, num, pct, Sheet } from "../ui/common";
import { MiniTree } from "../ui/trees";

/* ---------- سجل الأيام ---------- */

export function DaysLog({ st, day, onClose }: { st: AppState; day: number; onClose: () => void }) {
  const [range, setRange] = useState<7 | 30>(7);
  const days = Array.from({ length: range }, (_, i) => day - (range - 1 - i));
  const byDay = new Map<number, typeof st.sessions>();
  for (const s of st.sessions) byDay.set(s.d, [...(byDay.get(s.d) ?? []), s]);
  return (
    <Sheet title="سجل الأيام" onClose={onClose}>
      <div class="row">
        <button class={`chip${range === 7 ? " on" : ""}`} onClick={() => setRange(7)}>
          الأسبوع
        </button>
        <button class={`chip${range === 30 ? " on" : ""}`} onClick={() => setRange(30)}>
          الشهر
        </button>
      </div>
      <div class={`days d${range}`}>
        {days.map((d) => {
          const list = byDay.get(d) ?? [];
          return (
            <div key={d} class={`day${d === day ? " today" : ""}`} title={list.map((x) => `${surahName(x.s)} ${num(x.from)}–${num(x.to)}`).join("\n")}>
              <span class="dname">{range === 7 ? formatDay(d, { weekday: "short" }) : num(dateOfDay(d).getDate())}</span>
              <span class="saplings">
                {list.slice(0, range === 7 ? 6 : 3).map((x, i) => (
                  <svg key={i} viewBox="0 0 20 24" class="mini-sap">
                    <path d="M10 22 V 10" stroke="#7c6a57" stroke-width="1.6" />
                    <path d="M10 13 C 3 12 2 6 3 4 C 8 5 10 8 10 13Z" fill={x.first === x.total ? "#6e8e62" : "#a7b685"} />
                    <path d="M10 10 C 16 9 18 4 17 2 C 12 3 10 6 10 10Z" fill={x.first === x.total ? "#5e7d54" : "#97a675"} />
                  </svg>
                ))}
                {list.length > (range === 7 ? 6 : 3) && <small>+{num(list.length - (range === 7 ? 6 : 3))}</small>}
              </span>
            </div>
          );
        })}
      </div>
      <p class="muted">كل شتلة جلسة أُنجزت. الانتظام في آخر ٣٠ يومًا: {pct(regularity(st, day))}.</p>
    </Sheet>
  );
}

/* ---------- التحليلات ---------- */

export function Stats({ st, day, onClose }: { st: AppState; day: number; onClose: () => void }) {
  const t = totals(st);
  const all = 6236;
  const q = quran();
  const juzBars = q.juz.map((_, i) => {
    const [s0, a0] = q.juz[i];
    const [s1, a1] = i < 29 ? q.juz[i + 1] : [115, 1];
    let n = 0;
    let m = 0;
    let v = 0;
    for (let s = s0; s <= Math.min(s1, 114); s++) {
      const len = q.surahs[s - 1].a.length;
      const from = s === s0 ? a0 : 1;
      const to = s === s1 ? a1 - 1 : len;
      for (let a = from; a <= to; a++) {
        n++;
        const r = st.ayat[s]?.[a - 1];
        if (r && r[0]) m++;
        if (r && r[0] === 3) v++;
      }
    }
    return { j: i + 1, m: m / Math.max(1, n), v: v / Math.max(1, n) };
  });
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const end = day - (7 - i) * 7;
    const list = st.sessions.filter((s) => s.d > end - 7 && s.d <= end);
    return { label: formatDay(end - 6, { day: "numeric", month: "short" }), ayat: list.reduce((n, s) => n + s.ok, 0), first: list.reduce((n, s) => n + s.first, 0) };
  });
  const maxW = Math.max(1, ...weeks.map((w) => w.ayat));
  const spots = weakSpots(st);
  return (
    <Sheet title="التحليلات" onClose={onClose} wide>
      <div class="kpis">
        <div>
          <b>{num(t.memorized)}</b>
          <span>آية محفوظة ({pct(t.memorized / all)} من المصحف)</span>
        </div>
        <div>
          <b>{num(t.verified)}</b>
          <span>آية متحقق منها بالتسميع</span>
        </div>
        <div>
          <b>{pct(regularity(st, day))}</b>
          <span>الانتظام: أيام السقيا من آخر ٣٠ يومًا</span>
        </div>
        <div>
          <b>{num(st.sessions.length)}</b>
          <span>جلسة سقيا</span>
        </div>
      </div>
      <h3>تطور الإتقان: آيات اجتيزت أسبوعيًا</h3>
      <div class="vbars">
        {weeks.map((w, i) => (
          <div key={i} class="vbar">
            <div class="col">
              <i style={{ height: `${(w.ayat / maxW) * 100}%` }} />
              <i class="first" style={{ height: `${(w.first / maxW) * 100}%` }} />
            </div>
            <small>{w.label}</small>
          </div>
        ))}
      </div>
      <p class="muted">الجزء الداكن: من أول محاولة.</p>
      <h3>المحفوظ في كل جزء</h3>
      <div class="juz-bars">
        {juzBars.map((b) => (
          <div key={b.j} class="bar-row">
            <span>{num(b.j)}</span>
            <div class="bar stacked">
              <i style={{ width: `${b.m * 100}%` }} />
              <i class="v" style={{ width: `${b.v * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
      <p class="muted">الفاتح: محفوظ. الداكن: متحقق منه.</p>
      <h3>المواضع الأكثر خطأً</h3>
      {spots.length ? (
        <ol class="spots-list">
          {spots.map((x) => (
            <li key={`${x.s}:${x.a}`}>
              <b>
                {surahName(x.s)} {num(x.a)}
              </b>
              <span class="quran small">{q.surahs[x.s - 1].a[x.a - 1].split(" ").slice(0, 6).join(" ")}…</span>
              <span class="tag wilt">{num(x.errors)} أخطاء</span>
            </li>
          ))}
        </ol>
      ) : (
        <p class="muted">لا مواضع خطأ مسجلة بعد.</p>
      )}
    </Sheet>
  );
}

/* ---------- المشتل ---------- */

export function Nursery({ st, day, onClose }: { st: AppState; day: number; onClose: () => void }) {
  const q = quran();
  const sample = treeView({ ...st, ayat: { 1: Array(7).fill([3, 0, day, 3, 1, 0]) } } as AppState, 1, day);
  return (
    <Sheet title="المشتل" onClose={onClose} wide>
      <p class="lead">
        رصيدك: <b>{num(st.seeds)}</b> بذرة. تُكسب البذور بالإتقان المتحقق منه فقط: اجتياز فرع لأول مرة، والتحقق من حفظ سابق، والمراجعة في موعدها.
      </p>
      <h3>أشجار القرآن</h3>
      <div class="species-grid">
        {SPECIES.map((sp) => {
          const ok = unlockedSpecies(st, sp.id);
          const [s, a] = sp.ref;
          return (
            <article key={sp.id} class={`sp-card${ok ? "" : " locked"}`}>
              <svg viewBox="-30 -45 60 52" class="sp-pic">
                <MiniTree view={{ ...sample, species: sp.id }} species={sp.id} x={0} y={0} scale={1.25} />
              </svg>
              <h4>{sp.name}</h4>
              <p class="quran small">{q.surahs[s - 1].a[a - 1]}</p>
              <small class="muted">
                {surahName(s)}: {num(a)}
              </small>
              {ok ? (
                <span class="tag ok">مفتوحة</span>
              ) : (
                <>
                  <button
                    class="btn small"
                    disabled={st.seeds < sp.cost}
                    onClick={() =>
                      store.update((d) => {
                        d.seeds -= sp.cost;
                        d.unlocked.push(sp.id);
                      })
                    }
                  >
                    افتحها بـ{num(sp.cost)} بذرة
                  </button>
                  {sp.milestoneLabel && <small class="muted">{sp.milestoneLabel}</small>}
                </>
              )}
            </article>
          );
        })}
      </div>
      <h3>زينة الحديقة</h3>
      <div class="decor-grid">
        {DECOR.map((d) => {
          const owned = st.decor.includes(d.id);
          return (
            <article key={d.id} class="decor-card">
              <b>{d.name}</b>
              {owned ? (
                <span class="tag ok">في حديقتك</span>
              ) : (
                <button
                  class="btn small"
                  disabled={st.seeds < d.cost}
                  onClick={() =>
                    store.update((x) => {
                      x.seeds -= d.cost;
                      x.decor.push(d.id);
                    })
                  }
                >
                  {num(d.cost)} بذرة
                </button>
              )}
            </article>
          );
        })}
      </div>
      <p class="muted">كل شيء مجاني: لا إعلانات ولا مشتريات، والمكافآت لا تؤثر أبدًا على حكم الإتقان أو جدولة المراجعة.</p>
    </Sheet>
  );
}

/* ---------- الإعدادات ---------- */

export function Settings({ st, onClose }: { st: AppState; onClose: () => void }) {
  const [avail, setAvail] = useState<Record<string, Availability | undefined>>({});
  const [importText, setImportText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [reset, setReset] = useState(false);
  const check = () => {
    for (const e of ENGINES)
      e.checkAvailability(store.state.engineSettings[e.info.id] ?? {}).then((a) => setAvail((m) => ({ ...m, [e.info.id]: a })));
  };
  useEffect(check, []);
  const set = (fn: (d: AppState) => void) => store.update(fn);
  return (
    <Sheet title="الإعدادات" onClose={onClose} wide>
      <div class="settings">
        <section>
          <h3>المراجعة</h3>
          <label>
            دورة المراجعة (أيام)
            <input id="set-cycle" type="number" min={3} max={365} value={st.cycleDays} onChange={(e) => set((d) => void ((d.cycleDays = Math.max(3, Number((e.target as HTMLInputElement).value) || 30)), (d.plan = null)))} />
          </label>
          <label>
            حجم الفرع
            <select id="set-branch" value={st.pagesPerBranch} onChange={(e) => set((d) => void ((d.pagesPerBranch = Number((e.target as HTMLSelectElement).value) as 1 | 2), (d.plan = null)))}>
              <option value={1}>صفحة من المصحف</option>
              <option value={2}>صفحتان</option>
            </select>
          </label>
          <p class="muted">تغيير حجم الفرع يعيد تجميع الآيات في الفروع؛ سجل كل آية محفوظ كما هو.</p>
        </section>
        <section>
          <h3>محرك التسميع</h3>
          <a class="link" href="#diag">
            تشخيص التعرف على الكلام
          </a>
          <p class="muted">يُستبدل المحرك دون أن يتغير شيء في الحديقة. لإضافة محرك جديد انظر ملف ENGINES.md في المشروع.</p>
          {ENGINES.map((e) => (
            <div key={e.info.id} class={`engine-set${st.engine === e.info.id ? " on" : ""}`}>
              <label class="engine-opt">
                <input type="radio" name="def-engine" checked={st.engine === e.info.id} onChange={() => set((d) => void (d.engine = e.info.id))} />
                <span>
                  <b>{e.info.name}</b>
                  <small>{e.info.description}</small>
                  <small class={`why${avail[e.info.id]?.ok ? " ok" : ""}`}>{avail[e.info.id] ? (avail[e.info.id]!.ok ? "متاح" : (avail[e.info.id] as { reason: string }).reason) : "يُفحص…"}</small>
                </span>
              </label>
              {e.info.settings?.map((f) => (
                <label key={f.key} class="field">
                  {f.label}
                  <input
                    id={`eng-${e.info.id}-${f.key}`}
                    value={st.engineSettings[e.info.id]?.[f.key] ?? ""}
                    placeholder={f.placeholder}
                    dir="ltr"
                    onChange={(ev) => {
                      set((d) => {
                        (d.engineSettings[e.info.id] ??= {})[f.key] = (ev.target as HTMLInputElement).value.trim();
                      });
                      setTimeout(check, 50);
                    }}
                  />
                  {f.help && <small class="muted">{f.help}</small>}
                </label>
              ))}
            </div>
          ))}
        </section>
        <section>
          <h3>الصوت والحركة</h3>
          <label class="switch">
            <input type="checkbox" checked={st.sound} onChange={(e) => { const v = (e.target as HTMLInputElement).checked; setSoundEnabled(v); set((d) => void (d.sound = v)); }} />
            أصوات الحديقة وقطرة الاجتياز
          </label>
          <label class="switch">
            <input type="checkbox" checked={st.reduceMotion} onChange={(e) => set((d) => void (d.reduceMotion = (e.target as HTMLInputElement).checked))} />
            تخفيف الحركة
          </label>
          <label class="switch">
            <input type="checkbox" checked={st.haptics} onChange={(e) => set((d) => void (d.haptics = (e.target as HTMLInputElement).checked))} />
            الاهتزاز عند الاجتياز والخطأ
          </label>
        </section>
        <section>
          <h3>البيانات</h3>
          <p class="muted">{store.syncStatus === "synced" ? "حديقتك محفوظة في حسابك وتتزامن بين أجهزتك." : "حديقتك محفوظة في هذا المتصفح."}</p>
          <div class="row wrap">
            <button class="btn quiet" onClick={() => navigator.clipboard?.writeText(JSON.stringify(st)).then(() => setMsg("نُسخت نسخة احتياطية.")).catch(() => setMsg("تعذر النسخ."))}>
              <Icon name="copy" size={18} /> انسخ نسخة احتياطية
            </button>
            <button class="btn quiet danger" onClick={() => setReset(true)}>
              ابدأ من جديد
            </button>
          </div>
          <label class="field">
            استعادة من نسخة احتياطية
            <textarea id="import" rows={3} value={importText} onInput={(e) => setImportText((e.target as HTMLTextAreaElement).value)} placeholder="الصق النسخة هنا" dir="ltr" />
          </label>
          <button
            class="btn small"
            disabled={!importText.trim()}
            onClick={() => {
              try {
                const parsed = JSON.parse(importText);
                if (parsed?.v !== 1 || typeof parsed.ayat !== "object") throw new Error();
                store.replace({ ...parsed, savedAt: Date.now() });
                setMsg("استُعيدت الحديقة.");
                setImportText("");
              } catch {
                setMsg("النص ليس نسخة صالحة.");
              }
            }}
          >
            استعد
          </button>
          {msg && <p class="note">{msg}</p>}
        </section>
        <section class="about">
          <h3>عن التطبيق</h3>
          <p class="muted">
            نص المصحف بالرسم العثماني من موسوعة القرآن الكريم (quranenc.com) عبر حزمة quran-json، وأرقام الصفحات والأجزاء من quran-meta. خط المصحف Amiri Quran (رخصة OFL).
            التصحيح الآلي لا يغني عن معلم متقن.
          </p>
        </section>
      </div>
      {reset && (
        <Confirm
          text="ستُمحى الحديقة كلها وسجلاتها. هل أنت متأكد؟"
          yes="امحُ وابدأ"
          onNo={() => setReset(false)}
          onYes={() => {
            store.replace({ ...freshState(), savedAt: Date.now() });
            setReset(false);
            onClose();
          }}
        />
      )}
    </Sheet>
  );
}
