import { demoEngine } from "./demo";
import { dictationEngine } from "./dictation";
import { httpEngine } from "./http";
import { manualEngine } from "./manual";
import type { RecitationEngine } from "./types";
import { webSpeechEngine } from "./webspeech";

/**
 * قائمة المحركات. لإضافة محرك: أنشئ ملفًا يطبق RecitationEngine (انظر _template.ts)
 * وأضفه هنا. الترتيب هو ترتيب الأفضلية عند الاختيار التلقائي.
 */
export const ENGINES: RecitationEngine[] = [dictationEngine, webSpeechEngine, httpEngine, manualEngine, demoEngine];

export function engineById(id: string): RecitationEngine {
  return ENGINES.find((e) => e.info.id === id) ?? manualEngine;
}

/** أول محرك متاح يتحقق من التلاوة، وإلا التقييم الذاتي */
export async function pickDefaultEngine(settings: Record<string, Record<string, string>>): Promise<string> {
  for (const e of ENGINES) {
    if (!e.info.verifies) continue;
    const a = await e.checkAvailability(settings[e.info.id] ?? {});
    if (a.ok) return e.info.id;
  }
  return manualEngine.info.id;
}
