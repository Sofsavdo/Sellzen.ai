// Statistikada "haqiqiy o'quvchi" va "obuna to'lovi" ta'riflari — barcha admin hisobotlarida bir xil bo'lishi uchun.

/** ADMIN_NICKNAMES (env) orqali admin bo'lganlar — players.role ga yozilmagan bo'lishi mumkin */
const envAdmins = (env: NodeJS.ProcessEnv = process.env): string[] => (env.ADMIN_NICKNAMES ?? '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => /^[\p{L}\p{N}_.'\- ]{1,40}$/u.test(x));

/** Xodim emas (rol yo'q, env admin emas) va hisobi o'chirilmagan (erase: nickname 'deleted-<id>') */
export const realPlayer = (alias = 'p', env: NodeJS.ProcessEnv = process.env): string => {
  const nicks = envAdmins(env);
  const notEnvAdmin = nicks.length ? ` AND lower(${alias}.nickname) NOT IN (${nicks.map((n) => `'${n.replace(/'/g, "''")}'`).join(', ')})` : '';
  return `(${alias}.role IS NULL AND ${alias}.nickname NOT LIKE 'deleted-%'${notEnvAdmin})`;
};

/** Obuna (tarif) to'lovi: paketlar (pack_*) va til ochish (lang_*) emas */
export const subPayment = (alias = 'y'): string => `(${alias}.track NOT LIKE 'pack\\_%' ESCAPE '\\' AND ${alias}.track NOT LIKE 'lang\\_%' ESCAPE '\\')`;
