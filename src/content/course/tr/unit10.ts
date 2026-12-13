import type { LangModule } from '../../../lang/types';
import { mk } from './make';

export const UNIT10: LangModule = {
  id: 'tr.u10', titleUz: '10-unit: Ish', descUz: 'Kasblar, ish joyi va ish vaqti haqida gapirish.',
  lessons: [
    mk({
      id: 'tr.u10l1', titleUz: 'Kasblar', canDoUz: 'kasbingizni ayta olasiz va boshqalardan kasbini so‘ray olasiz', minutes: 9,
      blocks: [{ title: 'Meslekler — kasblar', body: ['işçi — ishchi, doktor — shifokor, hemşire — hamshira, şoför — haydovchi, aşçı — oshpaz, mühendis — muhandis, satıcı — sotuvchi.', 'Ben işçiyim — Men ishchiman: kasb + (y)ım/im/um/üm. Undoshdan keyin «y» qo‘shilmaydi: şoförüm.', 'Ne iş yapıyorsunuz? — Nima ish qilasiz? Mesleğiniz ne? — Kasbingiz nima? (meslek → mesleğiniz).'] }, { title: 'Bilasizmi?', body: ['Turkiyada ishlayotgan odamga «Kolay gelsin!» (Charchamang!) deyish odat. Bu iborani A2 da o‘rganasiz — ish joyida juda ko‘p eshitasiz.'] }],
      cards: [['işçi', 'ishchi'], ['doktor', 'shifokor'], ['hemşire', 'hamshira'], ['şoför', 'haydovchi'], ['aşçı', 'oshpaz'], ['mühendis', 'muhandis'], ['satıcı', 'sotuvchi'], ['meslek', 'kasb'], ['Mesleğiniz ne?', 'Kasbingiz nima?'], ['Ne iş yapıyorsunuz?', 'Nima ish qilasiz?'], ['Ben işçiyim.', 'Men ishchiman.'], ['O doktor.', 'U shifokor.']],
      sentences: [['Ben işçiyim.', ['Ben', 'işçiyim.'], 'Men ishchiman.'], ['Eşim hemşire.', ['Eşim', 'hemşire.'], 'Turmush o‘rtog‘im hamshira.']],
      dialog: [['A', 'Ne iş yapıyorsunuz?', 'Nima ish qilasiz?'], ['B', 'Ben şoförüm. Siz?', 'Men haydovchiman. Siz-chi?'], ['A', 'Ben aşçıyım.', 'Men oshpazman.'], ['B', 'Nerede çalışıyorsunuz?', 'Qayerda ishlaysiz?'], ['A', 'Bir lokantada çalışıyorum.', 'Bir restoranda ishlayman.']],
      writing: [['Turkcha «Men ishchiman» deb yozing', 'Ben işçiyim'], ['Turkcha «Turmush o‘rtog‘im hamshira» deb yozing', 'Eşim hemşire'], ['Turkcha «haydovchi» deb yozing', 'şoför'], ['Turkcha «hamshira» deb yozing', 'hemşire']],
    }),
    mk({
      id: 'tr.u10l2', titleUz: 'Ish joyi', canDoUz: 'qayerda ishlashingizni va ish sharoitini ayta olasiz', minutes: 9,
      blocks: [{ title: 'İş yeri — ish joyi', body: ['fabrika — zavod, inşaat — qurilish, şirket — kompaniya, ofis — ofis, dükkan — do‘kon, tarla — dala.', 'Fabrikada çalışıyorum — Zavodda ishlayman. Bir inşaatta çalışıyorum — Bir qurilishda ishlayman (t dan keyin -ta).', 'patron — xo‘jayin, müdür — boshliq, iş arkadaşı — hamkasb, maaş — maosh.'] }],
      cards: [['fabrika', 'zavod'], ['inşaat', 'qurilish'], ['şirket', 'kompaniya'], ['ofis', 'ofis'], ['dükkan', 'do‘kon'], ['tarla', 'dala'], ['patron', 'xo‘jayin'], ['müdür', 'boshliq'], ['iş arkadaşı', 'hamkasb'], ['maaş', 'maosh'], ['Fabrikada çalışıyorum.', 'Zavodda ishlayman.'], ['Maaş ne kadar?', 'Maosh qancha?']],
      sentences: [['Fabrikada çalışıyorum.', ['Fabrikada', 'çalışıyorum.'], 'Zavodda ishlayman.'], ['Maaş ne kadar?', ['Maaş', 'ne', 'kadar?'], 'Maosh qancha?']],
      dialog: [['A', 'Nerede çalışıyorsunuz?', 'Qayerda ishlaysiz?'], ['B', 'Bir inşaatta çalışıyorum.', 'Bir qurilishda ishlayman.'], ['A', 'Maaş iyi mi?', 'Maosh yaxshimi?'], ['B', 'Evet, iyi.', 'Ha, yaxshi.']],
      writing: [['Turkcha «Zavodda ishlayman» deb yozing', 'Fabrikada çalışıyorum'], ['Turkcha «Maosh qancha» deb yozing', 'Maaş ne kadar'], ['Turkcha «zavod» deb yozing', 'fabrika'], ['Turkcha «maosh» deb yozing', 'maaş']],
    }),
    mk({
      id: 'tr.u10l3', titleUz: 'Ish vaqti', canDoUz: 'ish soat nechada boshlanib tugashini ayta olasiz; kechikkaningizda uzr so‘ray olasiz', minutes: 9,
      blocks: [{ title: 'Mesai — ish vaqti', body: ['başlamak — boshlamoq: Saat sekizde başlıyorum — Soat sakkizda boshlayman. bitirmek — tugatmoq: Saat beşte bitiriyorum.', 'vardiya — smena, gece — tun, gece vardiyası — tungi smena. izin — ruxsat; dam olish kuni: Bugün izinliyim — Bugun dam olish kunim.', 'Geç kaldım — Kechikdim. Özür dilerim — Kechirasiz (uzr so‘rayman).'] }],
      cards: [['mesai', 'ish vaqti'], ['vardiya', 'smena'], ['gece', 'tun'], ['izin', 'ruxsat; dam olish'], ['Bugün izinliyim.', 'Bugun dam olish kunim.'], ['başlamak', 'boshlamoq'], ['bitirmek', 'tugatmoq'], ['Saat kaçta başlıyorsunuz?', 'Soat nechada boshlaysiz?'], ['Saat beşte bitiriyorum.', 'Soat beshda tugataman.'], ['geç', 'kech'], ['Geç kaldım.', 'Kechikdim.'], ['Özür dilerim.', 'Kechirasiz (uzr so‘rayman).']],
      sentences: [['Saat sekizde başlıyorum.', ['Saat', 'sekizde', 'başlıyorum.'], 'Soat sakkizda boshlayman.'], ['Geç kaldım, özür dilerim.', ['Geç', 'kaldım,', 'özür', 'dilerim.'], 'Kechikdim, kechirasiz.']],
      dialog: [['A', 'Saat kaçta başlıyorsunuz?', 'Soat nechada boshlaysiz?'], ['B', 'Saat yedide başlıyorum.', 'Soat yettida boshlayman.'], ['A', 'Saat kaçta bitiriyorsunuz?', 'Soat nechada tugatasiz?'], ['B', 'Saat beşte bitiriyorum.', 'Soat beshda tugataman.']],
      writing: [['Turkcha «Soat sakkizda boshlayman» deb yozing', 'Saat sekizde başlıyorum'], ['Turkcha «Kechikdim, kechirasiz» deb yozing', 'Geç kaldım, özür dilerim'], ['Turkcha «Kechikdim» deb yozing', 'Geç kaldım']],
    }),
  ],
};
