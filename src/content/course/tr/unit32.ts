import type { LangModule } from '../../../lang/types';
import { mk } from './make';

export const UNIT32: LangModule = {
  id: 'tr.u32', titleUz: '32-unit: Bayramlar va mehmondorchilik', descUz: 'Bayram tabriklari, mehmonga borish va mehmon kutish odobi.',
  lessons: [
    mk({
      id: 'tr.u32l1', titleUz: 'Bayramlar', canDoUz: 'bayramlarni nomlay olasiz va tabriklay olasiz', minutes: 9,
      blocks: [{ title: 'Bayramlar', body: ['Ramazan Bayramı — Ramazon hayiti, Kurban Bayramı — Qurbon hayiti, Yılbaşı — Yangi yil.', 'Tabrik: Bayramınız kutlu olsun! — Bayramingiz muborak bo‘lsin! İyi bayramlar! — Bayramingiz yaxshi o‘tsin! Yeni yılınız kutlu olsun!', 'Bayramda: el öpmek — kattalarning qo‘lini o‘pish (hurmat odati), bayram harçlığı — bayramlik pul.'] }, { title: 'Bilasizmi?', body: ['Ramazon hayitini Turkiyada «Şeker Bayramı» (Shirinlik bayrami) ham deyishadi: bolalar uyma-uy yurib shirinlik va bayramlik pul olishadi.'] }],
      cards: [['bayram', 'bayram, hayit'], ['Ramazan Bayramı', 'Ramazon hayiti'], ['Kurban Bayramı', 'Qurbon hayiti'], ['Yılbaşı', 'Yangi yil'], ['kutlu olsun', 'muborak bo‘lsin'], ['Bayramınız kutlu olsun!', 'Bayramingiz muborak bo‘lsin!'], ['İyi bayramlar!', 'Bayramingiz yaxshi o‘tsin!'], ['Yeni yılınız kutlu olsun!', 'Yangi yilingiz muborak bo‘lsin!'], ['el öpmek', 'qo‘l o‘pish (hurmat)'], ['Size de!', 'Sizga ham!'], ['akraba', 'qarindosh'], ['ziyaret etmek', 'ziyorat qilmoq']],
      sentences: [['Bayramınız kutlu olsun!', ['Bayramınız', 'kutlu', 'olsun!'], 'Bayramingiz muborak bo‘lsin!'], ['Bayramda akrabaları ziyaret ederiz.', ['Bayramda', 'akrabaları', 'ziyaret', 'ederiz.'], 'Bayramda qarindoshlarni ziyorat qilamiz.']],
      dialog: [['A', 'İyi bayramlar!', 'Bayramingiz yaxshi o‘tsin!'], ['B', 'Size de! Bayramınız kutlu olsun.', 'Sizga ham! Bayramingiz muborak bo‘lsin.'], ['A', 'Bayramda ne yapacaksınız?', 'Bayramda nima qilasiz?'], ['B', 'Akrabaları ziyaret edeceğiz.', 'Qarindoshlarni ziyorat qilamiz.']],
      writing: [['Turkcha «Bayramingiz muborak bo‘lsin» deb yozing', 'Bayramınız kutlu olsun'], ['Turkcha «Bayramda qarindoshlarni ziyorat qilamiz» deb yozing', 'Bayramda akrabaları ziyaret ederiz'], ['Turkcha «qarindosh» deb yozing', 'akraba']],
    }),
    mk({
      id: 'tr.u32l2', titleUz: 'Mehmonga borish', canDoUz: 'mehmonga borganda odob iboralarini ishlata olasiz', minutes: 9,
      blocks: [{ title: 'Misafirlik', body: ['misafir — mehmon, ziyaret etmek — ziyorat qilmoq, davet etmek — taklif qilmoq.', 'Mehmonga kirishda: ayakkabıları çıkarmak — poyabzalni yechmoq. Uy egasi: Buyurun, oturun. Rahatınıza bakın — O‘zingizni uydagidek his qiling.', 'Ketishda: Bize de bekleriz — Bizga ham keling (kutamiz). Zahmet verdik — Sizni ovora qildik.'] }],
      cards: [['misafir', 'mehmon'], ['davet etmek', 'taklif qilmoq'], ['çıkarmak', 'yechmoq'], ['Ayakkabılarımı çıkarayım mı?', 'Poyabzalimni yechaymi?'], ['Rahatınıza bakın.', 'O‘zingizni uydagidek his qiling.'], ['Zahmet verdik.', 'Sizni ovora qildik.'], ['Ne zahmeti!', 'Hech qanday ovoragarchilik yo‘q!'], ['Bize de bekleriz.', 'Bizga ham keling.'], ['çiçek', 'gul (dasta)'], ['Size çiçek getirdim.', 'Sizga gul olib keldim.'], ['getirmek', 'olib kelmoq']],
      sentences: [['Size çiçek getirdim.', ['Size', 'çiçek', 'getirdim.'], 'Sizga gul olib keldim.'], ['Ayakkabılarımı çıkarayım mı?', ['Ayakkabılarımı', 'çıkarayım', 'mı?'], 'Poyabzalimni yechaymi?']],
      dialog: [['A', 'Hoş geldiniz! Buyurun.', 'Xush kelibsiz! Marhamat.'], ['B', 'Hoş bulduk. Size çiçek getirdim.', 'Xush ko‘rdik. Sizga gul olib keldim.'], ['A', 'Çok teşekkürler! Oturun, rahatınıza bakın.', 'Katta rahmat! O‘tiring, o‘zingizni uydagidek his qiling.'], ['B', 'Zahmet verdik.', 'Sizni ovora qildik.'], ['A', 'Ne zahmeti!', 'Hech qanday ovoragarchilik yo‘q!']],
      writing: [['Turkcha «Sizga gul olib keldim» deb yozing', 'Size çiçek getirdim'], ['Turkcha «Poyabzalimni yechaymi» deb yozing', 'Ayakkabılarımı çıkarayım mı'], ['Turkcha «mehmon» deb yozing', 'misafir']],
    }),
    mk({
      id: 'tr.u32l3', titleUz: 'Tabriklar va tilaklar', canDoUz: 'to‘y, tug‘ilgan kun va boshqa voqealarda tilak bildira olasiz', minutes: 9,
      blocks: [{ title: 'Tebrikler', body: ['Tebrikler! — Tabriklayman! Tebrik ederim — Tabriklayman (rasmiy).', 'To‘yda: Bir yastıkta kocayın — Bir yostiqqa bosh qo‘yib qaringlar. Mutluluklar! — Baxt tilayman!', 'Yangi uy, yangi ish: Hayırlı olsun! — Muborak bo‘lsin! Kolay gelsin — Charchamang (ishlayotgan odamga). Başınız sağ olsun — Hamdardman (ta’ziya: yaqini vafot etganga aytiladi).'] }],
      cards: [['Tebrikler!', 'Tabriklayman!'], ['Tebrik ederim.', 'Tabriklayman (rasmiy).'], ['düğün', 'to‘y'], ['Mutluluklar!', 'Baxt tilayman!'], ['Hayırlı olsun!', 'Muborak bo‘lsin!'], ['Kolay gelsin.', 'Charchamang.'], ['Başınız sağ olsun.', 'Hamdardman (ta’ziya).'], ['mutlu', 'baxtli'], ['Yeni işin hayırlı olsun!', 'Yangi ishing muborak bo‘lsin!'], ['sağ olun', 'rahmat (hurmat bilan)'], ['Sağ olun.', 'Rahmat.']],
      sentences: [['Yeni işin hayırlı olsun!', ['Yeni', 'işin', 'hayırlı', 'olsun!'], 'Yangi ishing muborak bo‘lsin!'], ['Düğününüz için tebrikler!', ['Düğününüz', 'için', 'tebrikler!'], 'To‘yingiz bilan tabriklayman!']],
      dialog: [['A', 'Kolay gelsin!', 'Charchamang!'], ['B', 'Sağ olun. Yeni işin nasıl?', 'Rahmat. Yangi ishing qanday?'], ['A', 'Çok iyi. Dün ilk maaşımı aldım.', 'Juda yaxshi. Kecha birinchi maoshimni oldim.'], ['B', 'Hayırlı olsun!', 'Muborak bo‘lsin!']],
      writing: [['Turkcha «Yangi ishing muborak bo‘lsin» deb yozing', 'Yeni işin hayırlı olsun'], ['Turkcha «To‘yingiz bilan tabriklayman» deb yozing', 'Düğününüz için tebrikler'], ['Turkcha «to‘y» deb yozing', 'düğün']],
    }),
  ],
};
