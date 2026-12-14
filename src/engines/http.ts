import { TranscriptTracker } from "./transcript-tracker";
import type { EngineSession, EngineSessionContext, RecitationEngine } from "./types";

/**
 * خادم تعرف صوتي خاص بك (مثل نموذج Whisper قرآني، أو خادم المعلّم القرآني، أو أي API).
 * يسجّل التلاوة من الميكروفون، وعند الضغط على "أرسل" يرسلها WAV أحادية 16kHz
 * إلى العنوان المحدد في الإعدادات، وينتظر ردًا نصيًا: { "text": "..." } أو نصًا خامًا.
 * ثم يطابق النص بالآيات. يعمل حين يُستضاف الموقع بنفسك؛ صفحات Claude تمنع الاتصال بخوادم أخرى.
 */

function encodeWav(samples: Float32Array, rate: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const s = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  s(8, "WAVE");
  s(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  s(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
  return new Blob([buf], { type: "audio/wav" });
}

function downsample(input: Float32Array, from: number, to = 16000): Float32Array {
  if (from === to) return input;
  const ratio = from / to;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

export const httpEngine: RecitationEngine = {
  info: {
    id: "http",
    name: "خادم خاص",
    description: "يرسل تسجيل التلاوة إلى خادم تعرف صوتي تحدده (Whisper قرآني، المعلّم القرآني...). يعمل عند استضافة الموقع بنفسك.",
    granularity: "word",
    verifies: true,
    records: true,
    needsMic: true,
    settings: [
      { key: "url", label: "عنوان الخادم", placeholder: "https://example.org/transcribe", help: "يستقبل POST بملف WAV في الحقل audio، ويرد بـ {\"text\": \"...\"}" },
      { key: "token", label: "مفتاح (اختياري)", placeholder: "Bearer ..." },
    ],
  },
  async checkAvailability(settings) {
    if (!settings.url) return { ok: false, reason: "حدد عنوان الخادم في الإعدادات." };
    if (!navigator.mediaDevices?.getUserMedia) return { ok: false, reason: "المتصفح لا يتيح الميكروفون." };
    return { ok: true };
  },
  createSession(ctx: EngineSessionContext): EngineSession {
    const tracker = new TranscriptTracker(ctx.ayat, ctx.emit);
    let stream: MediaStream | null = null;
    let audio: AudioContext | null = null;
    let node: ScriptProcessorNode | null = null;
    let chunks: Float32Array[] = [];
    let recording = false;
    let busy = false;

    const open = async () => {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
      audio = new AudioContext();
      const src = audio.createMediaStreamSource(stream);
      node = audio.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (e) => recording && chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      src.connect(node);
      node.connect(audio.destination);
    };

    const send = async () => {
      if (busy || !audio) return;
      busy = true;
      recording = false;
      ctx.emit({ kind: "status", status: "processing" });
      const len = chunks.reduce((n, c) => n + c.length, 0);
      const all = new Float32Array(len);
      let o = 0;
      for (const c of chunks) {
        all.set(c, o);
        o += c.length;
      }
      chunks = [];
      try {
        const form = new FormData();
        form.append("audio", encodeWav(downsample(all, audio.sampleRate), 16000), "recitation.wav");
        const headers: Record<string, string> = {};
        if (ctx.settings.token) headers.Authorization = ctx.settings.token;
        const res = await fetch(ctx.settings.url, { method: "POST", body: form, headers });
        const raw = await res.text();
        let text = raw;
        try {
          const j = JSON.parse(raw);
          text = j.text ?? j.transcript ?? j.result ?? raw;
        } catch {
          /* نص خام */
        }
        tracker.pushBatch(String(text));
      } catch {
        ctx.emit({ kind: "error", message: "تعذر الاتصال بالخادم." });
      } finally {
        busy = false;
        recording = true;
        ctx.emit({ kind: "status", status: "listening" });
      }
    };

    return {
      async start() {
        await open();
        recording = true;
        ctx.emit({ kind: "status", status: "listening" });
      },
      async resume() {
        recording = true;
        await audio?.resume();
        ctx.emit({ kind: "status", status: "listening" });
      },
      pause() {
        recording = false;
        void audio?.suspend();
      },
      async stop() {
        recording = false;
        tracker.stop();
        stream?.getTracks().forEach((t) => t.stop());
        node?.disconnect();
        await audio?.close().catch(() => {});
      },
      setCursor(c) {
        tracker.setCursor(c);
        chunks = [];
      },
      actions() {
        return [{ id: "send", label: busy ? "يُحلَّل..." : "أرسل ما تلوته", tone: "primary" }];
      },
      onAction(id) {
        if (id === "send") void send();
      },
    };
  },
};
