// Kim qaysi ovozda gapirishi: ismga qarab (ayol/erkak), bir sahnada ikki so'zlovchi har doim turli ovozda.
export const FEMALE = new Set(['Madina', 'Anna', 'Maria', 'Aziza', 'Leila', 'Emma', 'Sarah', 'Hope', 'Helen / Lecturer', 'Rachel / Lecturer', 'Kate', 'Jane / Lecturer', 'Nadia', 'Mia', 'Olivia', 'Lucy / Lecturer', 'Sophie', 'Clare / Lecturer', 'Grace', 'Customer', 'Agent', 'Receptionist', 'Librarian', 'Coordinator', 'Adviser', 'Professor']);
export type Slot = 'femaleA' | 'femaleB' | 'maleA' | 'maleB';
export function castSlots(names: Record<string, string>, order: string[]): Record<string, Slot> {
  const out: Record<string, Slot> = {}; let f = 0, m = 0;
  for (const sp of order) {
    if (out[sp]) continue;
    out[sp] = FEMALE.has(names[sp] ?? '') ? (f++ % 2 ? 'femaleB' : 'femaleA') : (m++ % 2 ? 'maleB' : 'maleA');
  }
  return out;
}
