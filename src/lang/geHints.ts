// Ingliz kursi savollaridagi o'zbekcha ishoralar «(matn)»: ro'yxat src/i18n/ge-hints.json (inglizcha ishoralar, masalan «(tricolon)», unga kirmaydi va tarjima qilinmaydi).
import HINTS from '../i18n/ge-hints.json';

const HINT_SET = new Set(HINTS as string[]);
/** Savol matnidagi o'zbekcha ishoralar (qavs ichidagi, ro'yxatdagilar). */
export function promptHints(prompt: string): string[] {
  return [...prompt.matchAll(/\(([^()]+)\)/g)].map((m) => m[1]!).filter((h) => HINT_SET.has(h));
}
