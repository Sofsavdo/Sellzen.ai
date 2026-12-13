import type { LangModule } from '../../../lang/types';
import { mk } from './make';

export const UNIT10: LangModule = {
  id: 'de.u10', titleUz: '10-unit: Salomatlik', descUz: 'Tana a‘zolari, kasallik, shifokor va dorixonada gaplashish.', level: 'A1',
  lessons: [
    mk({
      id: 'de.u10l1', titleUz: 'Tana a‘zolari', canDoUz: 'tana a‘zolarini atay olasiz',
      blocks: [
        { title: 'Tana a‘zolari artikli bilan', body: ['der Kopf, der Hals, der Bauch, der Rücken, der Arm, der Fuß, der Zahn — erkak jins. die Hand, die Nase — ayol jins. das Bein, das Auge, das Ohr — o‘rta jins.', 'Ko‘plik: die Augen (ko‘zlar), die Ohren (quloqlar), die Hände (qo‘llar — ä umlaut!). Hozircha birlik shaklini yodlang.'] },
      ],
      cards: [['der Kopf', 'bosh'], ['der Hals', 'bo‘yin; tomoq'], ['der Bauch', 'qorin'], ['der Rücken', 'orqa; bel'], ['die Hand', 'qo‘l (kaft)'], ['der Arm', 'qo‘l (tirsakli qism)'], ['das Bein', 'oyoq'], ['der Fuß', 'oyoq kafti'], ['das Auge', 'ko‘z'], ['der Zahn', 'tish'], ['das Ohr', 'quloq'], ['die Nase', 'burun']],
      sentences: [['Das ist mein Kopf.', ['Das', 'ist', 'mein', 'Kopf.'], 'Bu mening boshim.'], ['Das ist meine Hand.', ['Das', 'ist', 'meine', 'Hand.'], 'Bu mening qo‘lim.'], ['Das ist mein Fuß.', ['Das', 'ist', 'mein', 'Fuß.'], 'Bu mening oyog‘im.']],
      dialog: [['A', 'Was ist das?', 'Bu nima?'], ['B', 'Das ist meine Hand.', 'Bu mening qo‘lim.'], ['A', 'Und das?', 'Va bu-chi?'], ['B', 'Das ist mein Arm.', 'Bu mening qo‘lim (tirsakgacha).']],
      writing: [['Nemischa «Bu mening boshim» deb yozing', 'Das ist mein Kopf'], ['Nemischa «Bu mening burnim» deb yozing', 'Das ist meine Nase']],
    }),
    mk({
      id: 'de.u10l2', titleUz: 'Kasallik va og‘riq', canDoUz: 'o‘zingizni yomon his qilayotganingizni va nima og‘riyotganini ayta olasiz',
      blocks: [
        { title: 'Og‘riq: tut weh yoki -schmerzen', body: ['«Mein Kopf tut weh» = boshim og‘riyapti. Yoki «Ich habe Kopfschmerzen» (Kopf + Schmerzen = bosh og‘rig‘i). Bauchschmerzen = qorin og‘rig‘i.', 'Savol: Wo tut es weh? (Qayeringiz og‘riyapti?). Holat: Ich bin krank (men kasalman); Mir geht es nicht gut (o‘zimni yaxshi his qilmayapman).'],
          table: [{ a: 'Ich habe Kopfschmerzen.', b: 'Boshim og‘riyapti.' }, { a: 'Mein Rücken tut weh.', b: 'Belim og‘riyapti.' }, { a: 'Ich habe Fieber.', b: 'Isitmam bor.' }, { a: 'Ich habe Husten.', b: 'Yo‘talim bor.' }] },
      ],
      cards: [['krank', 'kasal'], ['gesund', 'sog‘'], ['das Fieber', 'isitma'], ['der Husten', 'yo‘tal'], ['Ich bin krank.', 'Men kasalman.'], ['Mir geht es nicht gut.', 'O‘zimni yaxshi his qilmayapman.'], ['Ich habe Kopfschmerzen.', 'Boshim og‘riyapti.'], ['Ich habe Bauchschmerzen.', 'Qornim og‘riyapti.'], ['Ich habe Fieber.', 'Isitmam bor.'], ['Ich habe Husten.', 'Yo‘talim bor.'], ['Mein Rücken tut weh.', 'Belim og‘riyapti.'], ['Wo tut es weh?', 'Qayeringiz og‘riyapti?']],
      sentences: [['Ich bin krank.', ['Ich', 'bin', 'krank.'], 'Men kasalman.'], ['Ich habe Kopfschmerzen.', ['Ich', 'habe', 'Kopfschmerzen.'], 'Boshim og‘riyapti.'], ['Mein Rücken tut weh.', ['Mein', 'Rücken', 'tut', 'weh.'], 'Belim og‘riyapti.']],
      dialog: [['A', 'Mir geht es nicht gut.', 'O‘zimni yaxshi his qilmayapman.'], ['B', 'Sind Sie krank? Wo tut es weh?', 'Kasalmisiz? Qayeringiz og‘riyapti?'], ['A', 'Ich habe Kopfschmerzen und Fieber.', 'Boshim og‘riyapti va isitmam bor.'], ['B', 'Ich habe Husten.', 'Menda yo‘tal bor.']],
      writing: [['Nemischa «Men kasalman» deb yozing', 'Ich bin krank'], ['Nemischa «Boshim og‘riyapti» deb yozing', 'Ich habe Kopfschmerzen']],
    }),
    mk({
      id: 'de.u10l3', titleUz: 'Shifokor va dorixona', canDoUz: 'shifokorga murojaat qila, uchrashuv kelisha va dorixonada yordam so‘ray olasiz',
      blocks: [
        { title: 'Shifokorga qanday borish kerak', body: ['Germaniyada odatda avval qabulga yozilasiz: «Ich habe einen Termin beim Arzt» (shifokorga qabulga yozilganman). Telefonda: «Ich brauche einen Arzt» (menga shifokor kerak).', 'Shifokor so‘raydi: Haben Sie Schmerzen? Seit wann? Siz: seit gestern (kechadan beri). Dorixonada: das Medikament, die Tablette; «zweimal am Tag» = kuniga ikki marta. Kasalga: Gute Besserung! (tezroq tuzalib keting).'] },
        { title: 'Favqulodda holat', body: ['Favqulodda yordam raqami — 112 (Notruf). «Hilfe!» = Yordam bering! «Rufen Sie einen Arzt!» = Shifokorni chaqiring! Bu iboralarni yoddan biling.'] },
      ],
      cards: [['das Medikament', 'dori'], ['die Tablette', 'tabletka'], ['der Notruf', 'favqulodda chaqiruv (112)'], ['Hilfe!', 'Yordam bering!'], ['Ich brauche einen Arzt.', 'Menga shifokor kerak.'], ['Ich habe einen Termin beim Arzt.', 'Shifokorga qabulga yozilganman.'], ['Haben Sie Schmerzen?', 'Og‘riq bormi?'], ['Seit wann?', 'Qachondan beri?'], ['Seit gestern.', 'Kechadan beri.'], ['Zweimal am Tag.', 'Kuniga ikki marta.'], ['Gute Besserung!', 'Tezroq tuzalib keting!'], ['Rufen Sie einen Arzt!', 'Shifokorni chaqiring!']],
      sentences: [['Ich brauche einen Arzt.', ['Ich', 'brauche', 'einen', 'Arzt.'], 'Menga shifokor kerak.'], ['Haben Sie Schmerzen?', ['Haben', 'Sie', 'Schmerzen?'], 'Og‘riq bormi?'], ['Gute Besserung!', ['Gute', 'Besserung!'], 'Tezroq tuzalib keting!']],
      dialog: [['A', 'Guten Tag! Ich habe einen Termin beim Arzt.', 'Xayrli kun! Men shifokorga qabulga yozilganman.'], ['B', 'Haben Sie Schmerzen?', 'Og‘riq bormi?'], ['A', 'Ja, ich habe Kopfschmerzen. Seit gestern.', 'Ha, boshim og‘riyapti. Kechadan beri.'], ['B', 'Das Medikament, zweimal am Tag. Gute Besserung!', 'Dori, kuniga ikki marta. Tezroq tuzalib keting!'], ['A', 'Danke!', 'Rahmat!']],
      writing: [['Nemischa «Menga shifokor kerak» deb yozing', 'Ich brauche einen Arzt'], ['Nemischa «Tezroq tuzalib keting!» deb yozing', 'Gute Besserung']],
    }),
  ],
};
