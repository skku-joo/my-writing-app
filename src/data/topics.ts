import type { TopicItem } from '../types/writewise';

export const CONJUNCTIONS = [
  { word: 'and', meaningKo: '그리고' },
  { word: 'but', meaningKo: '하지만' },
  { word: 'because', meaningKo: '때문에' },
  { word: 'so', meaningKo: '그래서' },
  { word: 'after', meaningKo: '~후에' },
] as const;

export const WRITING_TOPICS: TopicItem[] = [
  {
    id: 'last_weekend',
    titleEn: 'Last Weekend',
    titleKo: '지난 주말',
    descriptionKo: '지난 주말에 누구와 어디에 갔고 무엇을 했는지 5문장으로 써 보세요.',
    level1Frame:
      'Last weekend, I went to ___. I went there with my ___. We ___, and we ___. It was ___ because ___.',
    level2Keywords: ['장소 (place)', '함께한 사람 (who)', '한 일 (past verb)', '감정 (feeling)', '이유 (because / so)'],
    level3PromptKo:
      '지난 주말에 있었던 일을 약 5문장의 영어로 자유롭게 써 보세요. 접속사(and, but, because, so)를 넣어 연결해 보세요.',
    planPlaceholders: {
      where: '예: at the movie theater / 공원',
      who: '예: with my family / 친구 (실명 쓰지 않기)',
      what: '예: watched a movie, ate pizza',
      feeling: '예: fun, happy because we laughed a lot',
    },
    memoPlaceholderKo: '예: 지난 주말 이야기라서 is를 과거형 was로 고쳤어요.',
    sampleParagraph:
      'Last weekend, I watched a movie with my family. The movie was really fun, and we laughed a lot. After going home, we ate pizza together. I was happy because I had a great time with my family.',
    sampleParagraphKo:
      '지난 주말에 가족과 영화를 봤어요. 영화는 정말 재미있었고, 우리는 많이 웃었어요. 집에 돌아온 후 함께 피자를 먹었어요. 가족과 즐거운 시간을 보내서 행복했어요.',
  },
  {
    id: 'favorite_food',
    titleEn: 'My Favorite Food',
    titleKo: '내가 좋아하는 음식',
    descriptionKo: '가장 좋아하는 음식과 언제, 누구와 먹는지 이유와 함께 써 보세요.',
    level1Frame:
      'My favorite food is ___. I usually eat it with my ___. It tastes ___, so I like it. I eat it when ___.',
    level2Keywords: ['음식 (food)', '누구와 (who)', '맛 (taste)', '이유 (because / so)', '기분 (feeling)'],
    level3PromptKo:
      '내가 가장 좋아하는 음식에 대해 약 5문장의 영어로 자유롭게 소개해 보세요.',
    planPlaceholders: {
      where: '예: at home / 학교 앞 분식집',
      who: '예: with my friends / 가족 (실명 쓰지 않기)',
      what: '예: eat tteokbokki, share snacks',
      feeling: '예: spicy but delicious, makes me happy',
    },
    memoPlaceholderKo: '예: 음식 맛과 좋아하는 이유를 because로 이어서 고쳤어요.',
    sampleParagraph:
      'My favorite food is tteokbokki. I usually eat it with my friends after school. It is spicy, but it tastes very good. I love it because it makes me feel happy.',
    sampleParagraphKo:
      '내가 가장 좋아하는 음식은 떡볶이예요. 보통 방과 후에 친구들과 함께 먹어요. 맵지만 맛이 아주 좋아요. 먹으면 기분이 좋아져서 정말 좋아해요.',
  },
  {
    id: 'fun_day_friends',
    titleEn: 'A Fun Day with Friends',
    titleKo: '친구와 보낸 즐거운 날',
    descriptionKo: '친구와 함께 보낸 하루를 시간 순서와 접속사로 이어 써 보세요.',
    level1Frame:
      'Last Saturday, I met my friend at ___. First, we ___. Then, we ___ and ___. We were ___, but we had a ___ day.',
    level2Keywords: ['시간/장소 (when / where)', '첫 번째 일 (first)', '다음 일 (then)', '대조 (but)', '감정 (feeling)'],
    level3PromptKo:
      '친구와 함께 보낸 하루를 순서가 잘 드러나도록 약 5문장의 영어로 자유롭게 써 보세요.',
    planPlaceholders: {
      where: '예: at the shopping mall / 놀이공원',
      who: '예: with my friend (실명 쓰지 않기)',
      what: '예: looked at clothes, ate lunch',
      feeling: '예: a little tired, but had a great day',
    },
    memoPlaceholderKo: '예: 친구와 한 일을 과거형 동사(met, bought)로 고쳤어요.',
    sampleParagraph:
      'Last Saturday, I met my friend at the shopping mall. First, we looked at clothes and bought some snacks. Then we ate lunch together. We were a little tired, but we had a great day.',
    sampleParagraphKo:
      '지난 토요일에 쇼핑몰에서 친구를 만났어요. 먼저 옷을 구경하고 간식을 샀어요. 그다음 점심을 함께 먹었어요. 조금 피곤했지만 정말 즐거운 하루였어요.',
  },
  {
    id: 'favorite_hobby',
    titleEn: 'My Favorite Hobby',
    titleKo: '내가 좋아하는 취미',
    descriptionKo: '여가 시간에 즐겨 하는 취미와 좋아하는 이유를 영어로 써 보세요.',
    level1Frame:
      'My favorite hobby is ___. I usually do it ___. Sometimes it is ___, but I like it. It makes me ___ because ___.',
    level2Keywords: ['취미 (hobby)', '언제/어디서 (when / where)', '느낌 (but)', '이유 (because)'],
    level3PromptKo:
      '내가 즐겨 하는 취미를 약 5문장의 영어로 자유롭게 소개해 보세요.',
    planPlaceholders: {
      where: '예: in my room / 도서관',
      who: '예: alone / with my sister (실명 쓰지 않기)',
      what: '예: draw pictures, listen to music',
      feeling: '예: sometimes hard, but fun and relaxing',
    },
    memoPlaceholderKo: '예: 취미를 설명하는 문장에 but과 because를 추가했어요.',
    sampleParagraph:
      'My favorite hobby is drawing pictures. I usually draw in my room after finishing my homework. Sometimes it is hard, but I enjoy it a lot. I love drawing because I can show my ideas.',
    sampleParagraphKo:
      '내 가장 좋아하는 취미는 그림 그리기예요. 보통 숙제를 끝낸 후 내 방에서 그려요. 가끔은 어렵지만 정말 즐거워요. 내 생각을 표현할 수 있어서 그림 그리기를 좋아해요.',
  },
];
