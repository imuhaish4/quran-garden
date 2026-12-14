import { useEffect, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { store, type AppState } from "../core/store";

export function useAppState(): AppState {
  const [s, set] = useState(store.state);
  useEffect(() => store.subscribe(set), []);
  return s;
}

const nf = new Intl.NumberFormat("ar-EG");
export const num = (n: number) => nf.format(n);
export const pct = (x: number) => `${nf.format(Math.round(x * 100))}٪`;

export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  const p: Record<string, ComponentChildren> = {
    log: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="3" />
        <path d="M3 10h18M8 3v4M16 3v4" />
      </>
    ),
    stats: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
    nursery: (
      <>
        <path d="M12 21v-8" />
        <path d="M12 13c0-4 3-7 8-7 0 5-3 7-8 7zM12 15c0-3-2-6-7-6 0 4 2 6 7 6z" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3.2" />
        <path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" />
      </>
    ),
    target: (
      <>
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="2.5" />
        <path d="M12 1v4M12 19v4M1 12h4M19 12h4" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    minus: <path d="M5 12h14" />,
    close: <path d="M6 6l12 12M18 6L6 18" />,
    mic: (
      <>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0014 0M12 18v3" />
      </>
    ),
    pause: <path d="M8 5v14M16 5v14" />,
    play: <path d="M7 4l13 8-13 8z" />,
    bulb: (
      <>
        <path d="M9 18h6M10 21h4" />
        <path d="M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z" />
      </>
    ),
    seed: <path d="M12 21c-5 0-8-4-8-9 4 0 8 2 8 9zm0 0c0-6 3-11 8-12 0 7-3 12-8 12z" />,
    drop: <path d="M12 3s6 7 6 11a6 6 0 01-12 0c0-4 6-11 6-11z" />,
    copy: (
      <>
        <rect x="8" y="8" width="12" height="12" rx="2" />
        <path d="M4 16V6a2 2 0 012-2h10" />
      </>
    ),
    back: <path d="M9 6l6 6-6 6" />,
    map: (
      <>
        <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" />
        <path d="M9 4v14M15 6v14" />
      </>
    ),
    star: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
    leaf: <path d="M5 19C5 10 10 5 20 4c0 10-5 15-14 15zM5 19l8-8" />,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {p[name]}
    </svg>
  );
}

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div class="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section class={`sheet${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <header class="sheet-h">
          <h2>{title}</h2>
          <button class="icon-btn" onClick={onClose} aria-label="إغلاق">
            <Icon name="close" />
          </button>
        </header>
        <div class="sheet-b">{children}</div>
      </section>
    </div>
  );
}

export function Confirm({ text, yes, onYes, onNo }: { text: string; yes: string; onYes: () => void; onNo: () => void }) {
  return (
    <div class="scrim" onClick={(e) => e.target === e.currentTarget && onNo()}>
      <section class="sheet confirm" role="alertdialog">
        <p>{text}</p>
        <div class="row end">
          <button class="btn quiet" onClick={onNo}>
            تراجع
          </button>
          <button class="btn warn" onClick={onYes}>
            {yes}
          </button>
        </div>
      </section>
    </div>
  );
}

export function Toast({ text }: { text: string | null }) {
  return text ? (
    <div class="toast" role="status">
      {text}
    </div>
  ) : null;
}
