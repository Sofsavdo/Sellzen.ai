// Telefonda yozish klaviaturasi (egasi, 2026-12-08: "mashqlar oxirida yozish uchun klaviatura chiqmay qoladi").
// Sabab: iOS Safari, Telegram/Instagram ichki brauzerlari va ba'zi Android'larda klaviatura faqat FOYDALANUVCHI BOSISHI ichida
// (click/tap ishlovchisida, sinxron) chaqirilgan focus() dan ochiladi. Keyingi savol/ekran useEffect yoki taymerdan keyin chiqsa — focus() ishlaydi,
// lekin klaviatura ochilmaydi, o'quvchi maydonni qayta bosishga majbur bo'ladi.
// Yechim ikki qatlam:
//  1) primeKeyboard() — "Davom etish" / "Keyingi" kabi tugma bosilganda (sinxron) ko'rinmas maydonga fokus beriladi: klaviatura ochiladi
//     va yangi ekrandagi haqiqiy maydonga fokus ko'chganda ochiq qoladi (iOS: inputdan inputga fokus klaviaturani yopmaydi);
//  2) focusField() — haqiqiy maydon paydo bo'lganda fokus beradi va kerak bo'lsa bir necha marta qayta uriniladi (element hali ko'rinmagan bo'lishi mumkin).
// Yozish talab qilinmaydigan ekranda releaseKeyboard() klaviaturani yopadi.
let proxy: HTMLInputElement | null = null;
let releaseTimer: ReturnType<typeof setTimeout> | undefined;

const touchDevice = (): boolean => typeof window !== 'undefined' && (('ontouchstart' in window) || (navigator.maxTouchPoints ?? 0) > 0);

function getProxy(): HTMLInputElement {
  if (proxy && document.body.contains(proxy)) return proxy;
  const el = document.createElement('input');
  el.type = 'text'; el.setAttribute('inputmode', 'text'); el.setAttribute('aria-hidden', 'true'); el.tabIndex = -1;
  el.autocomplete = 'off'; el.setAttribute('autocapitalize', 'none'); el.setAttribute('autocorrect', 'off'); el.spellcheck = false;
  // 16px — iOS maydonga fokus berganda ekranni kattalashtirmasin; ko'rinmas va bosilmaydi
  Object.assign(el.style, { position: 'fixed', top: '0', left: '0', width: '1px', height: '1px', opacity: '0', border: '0', padding: '0', margin: '0', fontSize: '16px', pointerEvents: 'none', caretColor: 'transparent' });
  document.body.appendChild(el);
  proxy = el;
  return el;
}

/** Tugma bosilishi (click/pointerup ishlovchisi) ichida SINXRON chaqiring — keyingi ekranda yozish maydoni bo'lsa. */
export function primeKeyboard(): void {
  if (!touchDevice()) return;
  try {
    const p = getProxy();
    p.focus({ preventScroll: true });
    clearTimeout(releaseTimer);
    // haqiqiy maydon paydo bo'lmasa, klaviatura osilib qolmasin
    releaseTimer = setTimeout(releaseKeyboard, 2500);
  } catch { /* fokus bo'lmasa — o'quvchi maydonni bosadi */ }
}

/** Keyingi ekranda yozish yo'q: ko'rinmas maydon fokusini bo'shatadi (klaviatura yopiladi). */
export function releaseKeyboard(): void {
  clearTimeout(releaseTimer);
  try { if (proxy && document.activeElement === proxy) proxy.blur(); } catch { /* e'tiborsiz */ }
}

/** Haqiqiy maydonga fokus: darhol, so'ng kadr va qisqa kechikishlardan keyin (element hali chizilmagan bo'lishi mumkin). */
export function focusField(el: HTMLInputElement | HTMLTextAreaElement | null | undefined): void {
  if (!el) return;
  const go = (): void => { try { if (!el.isConnected || el.disabled || el.readOnly) return; if (document.activeElement !== el) el.focus({ preventScroll: true }); } catch { /* e'tiborsiz */ } };
  go();
  if (document.activeElement !== el) { requestAnimationFrame(go); setTimeout(go, 120); setTimeout(go, 450); }
  clearTimeout(releaseTimer);
}

// Klaviatura ochiq paytda pastdagi qotirilgan panellar (menyu, reja, yordamchi tugmasi) yozish maydonini to'smasin (egasi, 2026-12-14:
// "klaviatura chiqqanda ekranni to'sib qo'yyapti"). Android'da klaviatura ko'rinadigan oynani qisqartiradi va pastga qotirilgan panellar
// klaviatura ustiga chiqib, maydonni yopadi. Telefonda yozish maydoni fokusda bo'lsa <html data-kb> qo'yiladi; CSS bu panellarni yashiradi.
const TYPING = /^(text|search|email|url|tel|password|number)$/;
const isTyping = (el: Element | null): boolean => {
  if (!el || el === proxy) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly;
  if (el instanceof HTMLInputElement) return !el.readOnly && TYPING.test(el.type || 'text');
  return (el as HTMLElement).isContentEditable === true;
};
let watching = false;
/** Bir marta chaqiriladi (ilova ochilganda). */
export function watchKeyboard(): void {
  if (watching || typeof document === 'undefined' || !touchDevice()) return;
  watching = true;
  const root = document.documentElement;
  let t: ReturnType<typeof setTimeout> | undefined;
  const sync = (): void => {
    clearTimeout(t);
    // fokus maydondan maydonga o'tganda panellar lip-lip qilmasin: yopilishni biroz kutamiz
    t = setTimeout(() => { if (isTyping(document.activeElement)) root.dataset.kb = '1'; else delete root.dataset.kb; }, isTyping(document.activeElement) ? 0 : 150);
  };
  document.addEventListener('focusin', sync);
  document.addEventListener('focusout', sync);
}
