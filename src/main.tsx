import { render } from "preact";
import { App } from "./App";
import { loadQuran } from "./core/quran";
import { store } from "./core/store";
import { warmDictation } from "./engines/dictation";
import "./styles.css";

declare module "preact" {
  namespace JSX {
    interface IntrinsicElements {
      "claude-share": Record<string, unknown>;
    }
  }
}

const root = document.getElementById("app")!;
const bar = document.getElementById("load-bar");
const label = document.getElementById("load-label");
const TOTAL = 1_377_211;

loadQuran((b) => {
  if (bar) bar.style.width = `${Math.min(100, (b / TOTAL) * 100)}%`;
  if (label) label.textContent = `يُحمَّل نص المصحف… ${Math.round(b / 1024)} ك.ب`;
})
  .then(() => {
    root.textContent = "";
    render(<App />, root);
    void warmDictation();
    void store.connectRemote();
  })
  .catch(() => {
    if (label) label.textContent = "تعذر تحميل نص المصحف. أعد تحميل الصفحة.";
  });
