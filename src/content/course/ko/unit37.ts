import type { LangModule } from '../../../lang/types';
import { mk } from './make';

export const UNIT37: LangModule = {
  id: 'ko.u37', titleUz: '14-unit: Kasblar va ish joylari', descUz: 'Ko‘proq kasblar: shifokor, oshpaz, haydovchi, fermer; kim qayerda ishlaydi.',
  lessons: [
    mk({
      id: 'ko.u37l1', titleUz: 'Kasblar 2', canDoUz: 'ko‘proq kasblarni nomlay olasiz: 저는 요리사예요', minutes: 8,
      blocks: [{ title: 'Kasb + 이에요/예요', body: ['의사 (shifokor), 간호사 (hamshira), 요리사 (oshpaz), 운전기사 (haydovchi), 기술자 (texnik), 농부 (fermer), 청소부 (tozalovchi), 경비원 (qo‘riqchi), 용접공 (payvandchi), 미용사 (sartarosh), 변호사 (huquqshunos), 회계사 (buxgalter).', 'Unli bilan tugasa 예요 (요리사예요), undosh bilan 이에요 (경비원이에요, 농부 — unli: 농부예요).'] }],
      cards: [['의사', 'shifokor'], ['간호사', 'hamshira'], ['요리사', 'oshpaz'], ['운전기사', 'haydovchi'], ['기술자', 'texnik'], ['농부', 'fermer'], ['청소부', 'tozalovchi'], ['경비원', 'qo‘riqchi'], ['용접공', 'payvandchi'], ['미용사', 'sartarosh'], ['저는 요리사예요', 'Men oshpazman.'], ['형은 의사예요', 'Akam shifokor.'], ['형은요?', 'Akangiz-chi?'], ['직업이 뭐예요?', 'Kasbingiz nima?']],
      sentences: [['저는 요리사예요', ['저는', '요리사예요'], 'Men oshpazman.'], ['형은 의사예요', ['형은', '의사예요'], 'Akam shifokor.']],
      dialog: [['A', '직업이 뭐예요?', 'Kasbingiz nima?'], ['B', '저는 요리사예요. 형은요?', 'Men oshpazman. Akangiz-chi?'], ['A', '형은 의사예요', 'Akam shifokor.']],
      writing: [['Yozing: Men oshpazman.', ['저는 요리사예요']], ['Yozing: Akam shifokor.', ['형은 의사예요']]],
    }),
    mk({
      id: 'ko.u37l2', titleUz: 'Ish joylari', canDoUz: 'ish joyini ayta olasiz: 공장에서 일해요, 식당에서 일해요', minutes: 8,
      blocks: [{ title: 'Joy + 에서 일해요', body: ['공장 (zavod), 식당 (restoran), 병원, 가게 (do‘kon), 농장 (ferma), 건설 현장 (qurilish), 사무실 (ofis), 창고 (ombor), 주방 (oshxona), 학교.', 'Qolip: joy + 에서 + 일해요 — «…da ishlayman»: 사무실에서 일해요, 창고에서 일해요.'] }],
      cards: [['공장', 'zavod'], ['식당', 'restoran'], ['가게', 'do‘kon'], ['농장', 'ferma'], ['사무실', 'ofis'], ['창고', 'ombor'], ['주방', 'oshxona (restoran)'], ['사무실에서 일해요', 'Ofisda ishlayman.'], ['창고에서 일해요', 'Omborda ishlayman.'], ['식당에서 일해요', 'Restoranda ishlayman.'], ['어디에서 일해요?', 'Qayerda ishlaysiz?']],
      sentences: [['창고에서 일해요', ['창고에서', '일해요'], 'Omborda ishlayman.'], ['식당에서 일해요', ['식당에서', '일해요'], 'Restoranda ishlayman.']],
      dialog: [['A', '어디에서 일해요?', 'Qayerda ishlaysiz?'], ['B', '창고에서 일해요', 'Omborda ishlayman.'], ['A', '식당에서 일해요?', 'Restoranda ishlaysizmi?']],
      writing: [['Yozing: Omborda ishlayman.', ['창고에서 일해요']], ['Yozing: Restoranda ishlayman.', ['식당에서 일해요']]],
    }),
    mk({
      id: 'ko.u37l3', titleUz: 'Ish so‘zlari', canDoUz: 'ish haqida oddiy so‘zlarni ishlata olasiz: 사장님, 동료, 월급, 휴가', minutes: 8,
      blocks: [{ title: 'Ish so‘zlari', body: ['사장님 (boshliq), 동료 (hamkasb), 월급 (oylik), 휴가 (ta’til), 근무 (ish vaqti), 야근 (kechki qo‘shimcha ish), 출근 (ishga kelish), 퇴근 (ishdan ketish), 보너스 (mukofot).', '«출근해요» — ishga kelaman; «퇴근해요» — ishdan ketaman; «야근해요» — kech ishlayman.'] }],
      cards: [['동료', 'hamkasb'], ['휴가', 'ta’til'], ['근무', 'ish, navbatchilik'], ['야근', 'qo‘shimcha (kechki) ish'], ['출근해요', 'Ishga kelaman.'], ['퇴근해요', 'Ishdan ketaman.'], ['야근해요', 'Kechgacha ishlayman.'], ['보너스', 'mukofot'], ['휴가예요', 'Ta’tildaman.'], ['오늘 야근해요', 'Bugun kechgacha ishlayman.'], ['동료가 있어요', 'Hamkasbim bor.']],
      sentences: [['오늘 야근해요', ['오늘', '야근해요'], 'Bugun kechgacha ishlayman.'], ['동료가 있어요', ['동료가', '있어요'], 'Hamkasbim bor.']],
      dialog: [['A', '오늘 뭐 해요?', 'Bugun nima qilasiz?'], ['B', '오늘 야근해요', 'Bugun kechgacha ishlayman.'], ['A', '저는 퇴근해요', 'Men esa ishdan ketyapman.']],
      writing: [['Yozing: Bugun kechgacha ishlayman.', ['오늘 야근해요']], ['Yozing: Hamkasbim bor.', ['동료가 있어요']]],
    }),
  ],
};
