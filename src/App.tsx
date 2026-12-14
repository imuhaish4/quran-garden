import { useEffect, useMemo, useState } from "preact/hooks";
import { dueBranches, ensurePlan, myPosition, dailyQuota } from "./core/garden";
import { store, type PlanSeg } from "./core/store";
import { dayIndex, hijri } from "./core/time";
import { setSoundEnabled, startAmbient, stopAmbient } from "./core/sound";
import { Garden } from "./screens/Garden";
import { TreeCard } from "./screens/TreeCard";
import { Setup } from "./screens/Setup";
import { Session } from "./screens/Session";
import { Welcome } from "./screens/Welcome";
import { DaysLog, Nursery, Settings, Stats } from "./screens/Pages";
import { Diag } from "./screens/Diag";
import { Icon, num, Toast, useAppState } from "./ui/common";

type Overlay =
  | { kind: "tree"; s: number }
  | { kind: "setup"; segs: PlanSeg[] }
  | { kind: "session"; segs: PlanSeg[]; engine: string }
  | null;

const PAGES = ["log", "stats", "nursery", "settings", "diag"] as const;
type Page = (typeof PAGES)[number] | null;

function readHash(): Page {
  const h = location.hash.slice(1);
  return (PAGES as readonly string[]).includes(h) ? (h as Page) : null;
}

export function App() {
  const st = useAppState();
  const [day, setDay] = useState(dayIndex());
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [page, setPage] = useState<Page>(readHash());
  const [focusTick, setFocusTick] = useState(0);
  const [ghaith, setGhaith] = useState(false);
  const [highlight, setHighlight] = useState<Set<number>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setDay(dayIndex()), 60000);
    const h = () => setPage(readHash());
    addEventListener("hashchange", h);
    return () => {
      clearInterval(t);
      removeEventListener("hashchange", h);
    };
  }, []);

  // خطة اليوم ثابتة؛ تُبنى عند أول فتح في اليوم
  useEffect(() => {
    if (st.onboarded && (!st.plan || st.plan.d !== day)) store.update((d) => ensurePlan(d, day));
  }, [day, st.onboarded, st.plan?.d]);

  useEffect(() => setSoundEnabled(st.sound), [st.sound]);

  // أصوات الحديقة تبدأ بأول نقرة (شرط المتصفح) وتتوقف في الجلسة
  useEffect(() => {
    if (overlay?.kind === "session" || !st.sound) {
      stopAmbient();
      return;
    }
    const go = () => startAmbient();
    addEventListener("pointerdown", go, { once: true });
    return () => removeEventListener("pointerdown", go);
  }, [overlay?.kind, st.sound]);

  const go = (p: Page) => {
    location.hash = p ?? "";
    setPage(p);
  };

  const plan = st.plan?.d === day ? st.plan.segs : [];
  const done = plan.filter((x) => x.done).length;
  const allDone = plan.length > 0 && done === plan.length;
  const focus = myPosition(st, day);

  // الغيث: مرة واحدة عند اكتمال ورد اليوم
  useEffect(() => {
    if (allDone && st.ghaithDay !== day && overlay === null) {
      setHighlight(new Set(plan.map((p) => p.s)));
      setGhaith(true);
      setToast("اكتمل ورد اليوم");
      store.update((d) => void (d.ghaithDay = day));
      const t = setTimeout(() => {
        setGhaith(false);
        setToast(null);
        setHighlight(new Set());
      }, 3200);
      return () => clearTimeout(t);
    }
  }, [allDone, overlay]);

  // موسم العودة: غياب طويل
  const lastSession = st.sessions.length ? st.sessions[st.sessions.length - 1].d : null;
  const away = st.onboarded && lastSession !== null && day - lastSession >= 14;
  const overdue = useMemo(() => (away ? dueBranches(st, day).overdue.length : 0), [away, st, day]);
  const showReturn = away && overdue > 0 && st.catchUpUntil < day;

  const startToday = () => {
    const rest = plan.filter((x) => !x.done);
    if (!rest.length) return;
    setFocusTick((t) => t + 1);
    setTimeout(() => setOverlay({ kind: "setup", segs: rest }), st.reduceMotion ? 0 : 650);
  };

  if (page === "diag" && !st.onboarded) return <Diag onClose={() => go(null)} />;

  if (!st.onboarded && !welcomeDismissed)
    return (
      <Welcome
        onDone={(verify) => {
          setWelcomeDismissed(true);
          if (verify) {
            const s = store.state;
            ensurePlan(s, day);
            const { untested } = dueBranches(s, day);
            if (untested[0]) {
              const u = untested[0];
              setOverlay({ kind: "setup", segs: [{ s: u.s, b: u.b.index, from: u.b.from, to: u.b.to, kind: "verify", done: false }] });
            }
          }
        }}
      />
    );

  const h = hijri();
  const sessionOn = overlay?.kind === "session";

  return (
    <div class={`app${sessionOn ? " in-session" : ""}${st.reduceMotion ? " calm" : ""}`}>
      {!sessionOn && (
        <header class="hud-top">
          <div class="plaque">
            <span class="plaque-leaf" aria-hidden="true">
              <Icon name="leaf" size={20} />
            </span>
            <div>
              <h1>الحديقة القرآنية</h1>
              <small>{h ? `${h.label} ${num(h.year)}هـ` : ""}</small>
            </div>
          </div>
          <div class="pills">
            <button class="pill seeds-pill" onClick={() => go("nursery")} aria-label={`البذور: ${num(st.seeds)}، افتح المشتل`}>
              <span class="pill-ico seed-ico">
                <Icon name="seed" size={18} />
              </span>
              <b>{num(st.seeds)}</b>
            </button>
            <div class="pill drops-pill" aria-label={`ورد اليوم: ${num(done)} من ${num(plan.length)}`}>
              <span class="pill-ico drop-ico">
                <Icon name="drop" size={18} />
              </span>
              <span class="meter">
                <i style={{ width: `${plan.length ? (done / plan.length) * 100 : 0}%` }} />
              </span>
              <b>
                {num(done)}/{num(plan.length)}
              </b>
            </div>
          </div>
        </header>
      )}
      {!sessionOn && (
        <nav class="hud-side" aria-label="القوائم">
          <button class="round" onClick={() => go("log")} aria-label="سجل الأيام">
            <Icon name="log" />
            <span>السجل</span>
          </button>
          <button class="round" onClick={() => go("stats")} aria-label="التحليلات">
            <Icon name="stats" />
            <span>تحليلات</span>
          </button>
          <button class="round gold" onClick={() => go("nursery")} aria-label="المشتل">
            <Icon name="nursery" />
            <span>المشتل</span>
          </button>
          <button class="round" onClick={() => go("settings")} aria-label="الإعدادات">
            <Icon name="settings" />
            <span>إعدادات</span>
          </button>
          <claude-share />
        </nav>
      )}

      {!sessionOn && (
        <main class="main">
          <Garden st={st} day={day} focus={focus} focusTick={focusTick} ghaith={ghaith} highlight={highlight} onTree={(s) => setOverlay({ kind: "tree", s })} />
          {showReturn && (
            <aside class="return-card panel">
              <h2>حديقتك تنتظرك</h2>
              <p>
                الأشجار قائمة، وبعضها يحتاج سقيا. إن شئت قسّمنا المتأخر على نحو {num(Math.ceil(overdue / dailyQuota(st)))} أيام بوردك المعتاد.
              </p>
              <div class="row">
                <button class="btn primary" onClick={() => store.update((d) => void (d.catchUpUntil = day + Math.ceil(overdue / dailyQuota(d))))}>
                  نعم، خطة الاستدراك
                </button>
                <button class="btn quiet" onClick={() => store.update((d) => void (d.catchUpUntil = day))}>
                  لاحقًا
                </button>
              </div>
            </aside>
          )}
          {!st.ayat || Object.keys(st.ayat).length === 0 ? (
            <aside class="empty-card panel">
              <h2>أرضك جاهزة للغرس</h2>
              <p>اضغط على أي موضع في الحديقة لتختار سورة وتبدأ حفظها، أو سجّل محفوظك السابق.</p>
              <div class="row">
                <button class="btn primary" onClick={() => setOverlay({ kind: "tree", s: 1 })}>
                  ابدأ بالفاتحة
                </button>
                <button class="btn quiet" onClick={() => setOverlay({ kind: "tree", s: 78 })}>
                  جزء عمّ
                </button>
              </div>
            </aside>
          ) : null}
        </main>
      )}

      {!sessionOn && (
        <footer class="hud-bottom">
          <button class={`cta${allDone ? " done" : ""}`} disabled={!plan.length || allDone} onClick={startToday}>
            <span class="cta-ico">
              <Icon name="drop" size={26} />
            </span>
            <span class="cta-t">
              {allDone ? "سُقيت الحديقة اليوم" : plan.length ? "ابدأ سقيا اليوم" : "اختر سورة لتبدأ"}
              {plan.length > 0 && !allDone && <small>{`${num(plan.length - done)} ${plan.length - done === 1 ? "مقطع" : "مقاطع"} بانتظارك`}</small>}
            </span>
          </button>
        </footer>
      )}

      {overlay?.kind === "tree" && (
        <TreeCard st={st} day={day} s={overlay.s} onClose={() => setOverlay(null)} onStart={(segs) => setOverlay({ kind: "setup", segs })} />
      )}
      {overlay?.kind === "setup" && (
        <Setup st={st} segs={overlay.segs} onClose={() => setOverlay(null)} onGo={(segs, engine) => setOverlay({ kind: "session", segs, engine })} />
      )}
      {overlay?.kind === "session" && (
        <Session
          key={overlay.engine}
          st={st}
          onSwitchEngine={(rest, engine) => {
            setOverlay({ kind: "session", segs: rest, engine });
          }}
          segs={overlay.segs}
          engineId={overlay.engine}
          onExit={(touched) => {
            setOverlay(null);
            setFocusTick((t) => t + 1);
            if (touched.length) {
              setHighlight(new Set(touched));
              setTimeout(() => setHighlight(new Set()), 2500);
            }
          }}
        />
      )}

      {page === "log" && <DaysLog st={st} day={day} onClose={() => go(null)} />}
      {page === "stats" && <Stats st={st} day={day} onClose={() => go(null)} />}
      {page === "nursery" && <Nursery st={st} day={day} onClose={() => go(null)} />}
      {page === "settings" && <Settings st={st} onClose={() => go(null)} />}
      {page === "diag" && <Diag onClose={() => go(null)} />}
      <Toast text={toast} />
    </div>
  );
}
