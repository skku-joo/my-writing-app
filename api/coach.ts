import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

interface ApiRequest {
  method?: string;
  body?: unknown;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
}

interface CoachRequestBody {
  mode: 'analyze' | 'verify';
  topicId?: string;
  topicTitle?: string;
  level?: number;
  hintLevel?: number;
  draft?: string;
  previousDraft?: string;
  previousQuestionEn?: string;
  previousFixEn?: string;
}

type IssueCategory = 'meaning' | 'missing' | 'grammar' | 'spelling';

interface ErrorHighlightItem {
  segment: string;
  category: IssueCategory;
  noteEn: string;
  noteKo: string;
  questionEn: string;
  questionKo: string;
}

interface SentenceSpan {
  sentence: string;
  start: number;
  end: number;
}

interface TextRange {
  start: number;
  end: number;
}

const COMMON_ENGLISH_AFTER_IM = new Set([
  'happy', 'sad', 'tired', 'sorry', 'ready', 'fine', 'good', 'great', 'bad',
  'hungry', 'thirsty', 'excited', 'bored', 'nervous', 'scared', 'proud', 'angry',
  'late', 'early', 'busy', 'free', 'sick', 'well', 'okay', 'ok', 'korean',
  'student', 'boy', 'girl', 'thirteen', 'fourteen', 'twelve', 'here', 'there',
  'home', 'going', 'coming', 'watching', 'eating', 'playing', 'studying',
  'writing', 'reading', 'walking', 'shopping', 'listening', 'very', 'really',
  'so', 'too', 'not', 'a', 'an', 'the', 'in', 'at', 'on', 'from', 'with',
  'glad', 'sure', 'tall', 'short', 'funny', 'kind', 'nice', 'friendly',
]);

const COMMON_MISSPELLINGS: Record<string, string> = {
  becuase: 'because',
  becasue: 'because',
  beacuse: 'because',
  favorit: 'favorite',
  favroite: 'favorite',
  freind: 'friend',
  frends: 'friends',
  delicous: 'delicious',
  deliciuos: 'delicious',
  resturant: 'restaurant',
  restuarant: 'restaurant',
  tommorow: 'tomorrow',
  yesterdy: 'yesterday',
  weeknd: 'weekend',
  intresting: 'interesting',
  realy: 'really',
  alot: 'a lot',
  beautifull: 'beautiful',
  woderful: 'wonderful',
  hobbyes: 'hobbies',
  hobbys: 'hobbies',
  chiken: 'chicken',
  spagetti: 'spaghetti',
  hambuger: 'hamburger',
  shoping: 'shopping',
  diffrent: 'different',
  togehter: 'together',
  famly: 'family',
};

const OVERREGULARIZED_PAST: Record<string, string> = {
  buyed: 'buy',
  eated: 'eat',
  goed: 'go',
  maked: 'make',
  taked: 'take',
  seed: 'see',
  runned: 'run',
  writed: 'write',
  readed: 'read',
  comed: 'come',
  haved: 'have',
  drived: 'drive',
  flyed: 'fly',
  thinked: 'think',
  drinked: 'drink',
  sitted: 'sit',
  sleeped: 'sleep',
  catched: 'catch',
  teached: 'teach',
  feeled: 'feel',
  speaked: 'speak',
  swimmed: 'swim',
  waked: 'wake',
  gived: 'give',
  finded: 'find',
  leaved: 'leave',
  keeped: 'keep',
  meeted: 'meet',
  sayed: 'say',
  telled: 'tell',
  bringed: 'bring',
  singed: 'sing',
};

const PAST_VERB_RE =
  /\b(went|was|were|watched|played|ate|bought|met|had|saw|made|laughed|visited|walked|cooked|drank|took|came|gave|enjoyed|felt)\b/i;

function detectPIIServer(text: string): { hasPII: boolean; reasons: string[] } {
  const reasons = new Set<string>();
  if (!text || !text.trim()) return { hasPII: false, reasons: [] };

  const phoneRegex = /(?:\+82[-\s]?)?(?:01[016789]|02|0[3-6][1-5]|070)[-\s.]?\d{3,4}[-\s.]?\d{4}|\b\d{3}[-.\s]\d{3,4}[-.\s]\d{4}\b/g;
  if (phoneRegex.test(text)) reasons.add('전화번호');

  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  if (emailRegex.test(text)) reasons.add('이메일 주소');

  const schoolKoRegex = /[가-힣A-Za-z0-9]{1,12}(?:초등학교|중학교|고등학교|초교|여중|남중|여고|남고)/g;
  const schoolEnRegex = /\b[A-Z][a-zA-Z0-9'-]*(?:\s+[A-Z][a-zA-Z0-9'-]*){0,2}\s+(?:Elementary|Middle|High)\s+School\b/gi;
  if (schoolKoRegex.test(text) || schoolEnRegex.test(text)) reasons.add('학교 이름');

  const addressKoRegex = /(?:[가-힣]{1,6}(?:시|도)\s+[가-힣]{1,6}(?:구|군|시))|(?:[가-힣]{1,8}(?:동|읍|면|로|길)\s*\d{1,4}(?:-\d{1,4})?(?:번지|호)?)|(?:\d{1,4}동\s*\d{1,4}호)/g;
  const addressEnRegex = /\b\d{1,5}\s+[A-Za-z0-9\s]{2,25}(?:Street|St\.|Avenue|Ave\.|Road|Rd\.|Drive|Dr\.|Boulevard|Blvd\.|Apartment|Apt\.?)\b/gi;
  if (addressKoRegex.test(text) || addressEnRegex.test(text)) reasons.add('집 주소');

  const koNameIntroRegex = /(?:내\s*이름은|제\s*이름은|이름은|이름이)\s*([가-힣]{2,4})/g;
  if (koNameIntroRegex.test(text)) reasons.add('실명(이름)');

  const koFriendNameRegex = /(?:친구|선생님|동생|오빠|언니|누나|형)\s+([가-힣]{2,4})(?:와|과|랑|이랑|하고|는|은|가|이|를|을|에게|한테|씨)?/g;
  const nonNameWords = new Set(['함께', '같이', '사이', '집에', '학교', '선생', '이야기', '놀이', '선물', '사진', '전화번호']);
  let m: RegExpExecArray | null;
  while ((m = koFriendNameRegex.exec(text)) !== null) {
    if (!nonNameWords.has(m[1])) reasons.add('실명(이름)');
  }

  const enNameIntroRegex = /\b(?:my name is|call me|friend(?:'s)? name is|my friend)\s+([A-Z][a-z]{1,20})\b/g;
  if (enNameIntroRegex.test(text)) reasons.add('실명(이름)');

  const enImRegex = /\b(?:I am|I'm)\s+([A-Z][a-z]{2,20})\b/g;
  while ((m = enImRegex.exec(text)) !== null) {
    if (!COMMON_ENGLISH_AFTER_IM.has(m[1].toLowerCase())) reasons.add('실명(이름)');
  }

  return { hasPII: reasons.size > 0, reasons: Array.from(reasons) };
}

function splitSentenceSpans(text: string): SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  const regex = /[^.!?\n]+[.!?]?/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const raw = match[0];
    const leadingWs = raw.match(/^\s*/)?.[0].length ?? 0;
    const trailingWs = raw.match(/\s*$/)?.[0].length ?? 0;
    const start = match.index + leadingWs;
    const end = match.index + raw.length - trailingWs;
    if (end > start) {
      spans.push({
        sentence: text.slice(start, end),
        start,
        end,
      });
    }
  }
  return spans;
}

function splitSentences(text: string): string[] {
  return splitSentenceSpans(text).map((s) => s.sentence);
}

function getTopicPatternExample(topicId?: string): { en: string; ko: string } {
  switch (topicId) {
    case 'favorite_food':
      return {
        en: 'I like bibimbap because it is healthy and tasty.',
        ko: '주제 예시 패턴: "I like bibimbap because it is healthy and tasty." (음식 특징과 좋아하는 이유를 현재형과 접속사로 이어 보세요.)',
      };
    case 'fun_day_friends':
      return {
        en: 'First, we played games, and then we drank juice.',
        ko: '주제 예시 패턴: "First, we played games, and then we drank juice." (친구와 보낸 일의 순서와 과거 시제를 맞춰 보세요.)',
      };
    case 'favorite_hobby':
      return {
        en: 'Reading books is fun, so I read every evening.',
        ko: '주제 예시 패턴: "Reading books is fun, so I read every evening." (취미와 습관을 현재형 동사와 접속사로 연결해 보세요.)',
      };
    case 'last_weekend':
    default:
      return {
        en: 'Yesterday, the park was quiet, and I walked there.',
        ko: '주제 예시 패턴: "Yesterday, the park was quiet, and I walked there." (지난 주말처럼 과거 일에는 과거 시제 동사를 씁니다.)',
      };
  }
}

const CATEGORY_PRIORITY: Record<string, number> = {
  grammar: 0,
  missing: 1,
  meaning: 2,
  spelling: 3,
};

function hasOverlap(ranges: TextRange[], start: number, end: number): boolean {
  return ranges.some((r) => !(end <= r.start || start >= r.end));
}

function makeUniqueSegment(
  text: string,
  sentence: string,
  sentenceStart: number,
  localStart: number,
  localEnd: number
): { segment: string; start: number; end: number } {
  const candidate = sentence.slice(localStart, localEnd);
  const absStart = sentenceStart + localStart;
  const absEnd = sentenceStart + localEnd;

  const startsWithWord = /^[A-Za-z0-9]/.test(candidate);
  const endsWithWord = /[A-Za-z0-9]$/.test(candidate);
  const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `${startsWithWord ? '\\b' : ''}${escaped}${endsWithWord ? '\\b' : ''}`
  );
  const firstMatch = pattern.exec(text);
  if (firstMatch && firstMatch.index === absStart) {
    return { segment: candidate, start: absStart, end: absEnd };
  }

  const before = sentence.slice(0, localStart);
  const prevWordMatch = before.match(/([A-Za-z0-9']+[, ]+)$/);
  if (prevWordMatch) {
    const expStart = localStart - prevWordMatch[1].length;
    return {
      segment: sentence.slice(expStart, localEnd),
      start: sentenceStart + expStart,
      end: absEnd,
    };
  }

  const after = sentence.slice(localEnd);
  const nextWordMatch = after.match(/^(\s+[A-Za-z0-9']+)/);
  if (nextWordMatch) {
    const expEnd = localEnd + nextWordMatch[1].length;
    return {
      segment: sentence.slice(localStart, expEnd),
      start: absStart,
      end: sentenceStart + expEnd,
    };
  }

  return { segment: candidate, start: absStart, end: absEnd };
}

function detectDeterministicErrors(
  text: string,
  hintLevel: number,
  topicId?: string
): ErrorHighlightItem[] {
  const candidates: { start: number; end: number; item: ErrorHighlightItem }[] = [];
  const usedRanges: TextRange[] = [];
  const spans = splitSentenceSpans(text);
  const lowerAll = text.toLowerCase();
  const isPastTopic = topicId === 'last_weekend' || topicId === 'fun_day_friends';
  const hasExplicitPastMarker =
    isPastTopic ||
    /\b(last weekend|yesterday|last night|last week|last saturday|last sunday|ago)\b/i.test(lowerAll) ||
    text.includes('지난 주말');

  const tryPush = (
    sentence: string,
    sentenceStart: number,
    localStart: number,
    localEnd: number,
    itemBuilder: (resolvedSegment: string) => ErrorHighlightItem
  ) => {
    const resolved = makeUniqueSegment(text, sentence, sentenceStart, localStart, localEnd);
    if (!resolved.segment.trim()) return;
    if (hasOverlap(usedRanges, resolved.start, resolved.end)) return;
    usedRanges.push({ start: resolved.start, end: resolved.end });
    candidates.push({
      start: resolved.start,
      end: resolved.end,
      item: itemBuilder(resolved.segment),
    });
  };

  for (const { sentence, start: sStart } of spans) {
    const sentenceHasPastContext = hasExplicitPastMarker || PAST_VERB_RE.test(sentence);
    let m: RegExpExecArray | null;

    const bePlusVerbRegex =
      /\b(am|is|are|was|were)\s+(go|goes|eat|eats|play|plays|draw|draws|watch|watches|read|reads|cook|cooks|make|makes|buy|buys|meet|meets|visit|visits|sleep|sleeps|study|studies|listen|listens|walk|walks|run|runs|likes|love|loves|want|wants|have|has|see|sees|drink|drinks|write|writes)\b/gi;
    while ((m = bePlusVerbRegex.exec(sentence)) !== null) {
      const beWord = m[1];
      const actionWord = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Cannot put "${beWord}" directly before base verb "${actionWord}".`,
        noteKo: `be동사("${beWord}") 뒤에 동사 원형("${actionWord}")을 바로 쓸 수 없어요.`,
        questionEn: `Drop "${beWord}", or change "${actionWord}" to "-ing" / "to"?`,
        questionKo: `"${beWord}"를 빼고 쓰거나, "${actionWord}"를 "-ing"나 "to + 동사"로 바꿔 볼까요?`,
      }));
    }

    const verbNeedsGerundOrToRegex =
      /\b(like|likes|liked|love|loves|loved|enjoy|enjoys|enjoyed|hate|hates|hated|finish|finishes|finished|stop|stops|stopped)\s+(go|eat|play|draw|watch|read|cook|make|buy|meet|visit|sleep|study|listen|walk|run|swim|sing|dance|write|drink)\b/gi;
    while ((m = verbNeedsGerundOrToRegex.exec(sentence)) !== null) {
      const before = sentence.slice(0, m.index).toLowerCase();
      if (/\b(?:is|are|was|were|look|looks|looked|sound|sounds|taste|tastes|feel|feels)\s+$/.test(before)) {
        continue;
      }
      const v1 = m[1];
      const v2 = m[2];
      const isGerundOnly = /^(?:enjoy|finish|stop)/i.test(v1);
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: isGerundOnly
          ? `Use "-ing" after "${v1}", not base verb "${v2}".`
          : `Use "-ing" or "to" before "${v2}" after "${v1}".`,
        noteKo: isGerundOnly
          ? `"${v1}" 뒤의 동사 "${v2}"는 "-ing" 형태로 바꿔야 해요.`
          : `"${v1}" 뒤에는 동사 원형("${v2}") 대신 "-ing"나 "to ${v2}"를 써야 해요.`,
        questionEn: isGerundOnly
          ? `How do you add "-ing" to "${v2}"?`
          : `Should you write "${v2}ing" or "to ${v2}" here?`,
        questionKo: isGerundOnly
          ? `"${v2}" 뒤에 "-ing"를 붙이면 어떤 모양이 될까요?`
          : `"${v1}" 뒤에 "-ing"나 "to" 중 알맞은 형태를 넣어 볼까요?`,
      }));
    }

    const iWrongBeRegex = /\b(I|i)\s+(is|are)\b/g;
    while ((m = iWrongBeRegex.exec(sentence)) !== null) {
      const verbOffset = m.index + m[0].length - m[2].length;
      const beVerb = m[2];
      tryPush(sentence, sStart, verbOffset, verbOffset + beVerb.length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Subject "I" cannot take "${beVerb}".`,
        noteKo: `주어 "I"와 함께 "${beVerb}"는 쓸 수 없어요.`,
        questionEn: `Use "am" (present) or "was" (past) with "I". Which fits?`,
        questionKo: `"I" 뒤에는 현재일 때 "am", 과거일 때 "was"를 써요. 무엇이 맞을까요?`,
      }));
    }

    const pluralSubjWrongVerbRegex =
      /\b(I|i|we|We|you|You|they|They)\s+(goes|likes|loves|eats|plays|draws|watches|reads|cooks|makes|buys|meets|visits|sleeps|studies|listens|walks|runs|wants|has|does|is)\b/g;
    while ((m = pluralSubjWrongVerbRegex.exec(sentence)) !== null) {
      const subj = m[1];
      const wrongVerb = m[2];
      const verbOffset = m.index + m[0].length - wrongVerb.length;
      tryPush(sentence, sStart, verbOffset, verbOffset + wrongVerb.length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Subject "${subj}" does not take singular "${wrongVerb}".`,
        noteKo: `주어 "${subj}" 뒤에는 3인칭 단수형("${wrongVerb}")을 쓰지 않아요.`,
        questionEn: `Drop "-s" (or use "have/do/are/were"). How do you fix "${wrongVerb}"?`,
        questionKo: `"-s"를 빼거나 원형(have/do/are 등)으로 바꾸면 어떻게 될까요?`,
      }));
    }

    const singularSubjAreRegex =
      /\b(food|hobby|pizza|movie|book|game|music|sport|weekend|day|park|school|it|It|he|He|she|She|this|This|that|That)\s+(are|were)\b/g;
    while ((m = singularSubjAreRegex.exec(sentence)) !== null) {
      const before = sentence.slice(0, m.index).toLowerCase();
      if (/\band\s+$/.test(before)) continue;
      const subj = m[1];
      const wrongBe = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Singular "${subj}" needs a singular be-verb, not "${wrongBe}".`,
        noteKo: `단수 주어 "${subj}"에는 복수형 "${wrongBe}"를 쓸 수 없어요.`,
        questionEn: `Change "${wrongBe}" to "is" (present) or "was" (past). Which fits?`,
        questionKo: `단수에 맞는 "is"(현재) 또는 "was"(과거) 중 알맞은 것으로 고쳐 볼까요?`,
      }));
    }

    const thirdSingularBaseRegex =
      /\b(he|He|she|She|it|It)\s+(go|like|love|eat|play|draw|watch|read|cook|make|buy|meet|visit|sleep|study|listen|walk|run|want|have|do|taste|look|seem|help)\b/g;
    while ((m = thirdSingularBaseRegex.exec(sentence)) !== null) {
      if (sentenceHasPastContext) continue;
      const before = sentence.slice(0, m.index).toLowerCase();
      if (/\b(?:did|didn't|does|doesn't|can|can't|will|won't|let|lets|make|makes|made|help|helps|helped)\s+$/.test(before)) {
        continue;
      }
      const subj = m[1];
      const baseVerb = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Present verb after "${subj}" needs "-s" or "-es" (or past tense).`,
        noteKo: `현재 시제에서 "${subj}" 뒤의 동사 "${baseVerb}" 끝에는 "-s/-es"가 필요해요.`,
        questionEn: `Add "-s/-es" to "${baseVerb}" (or "has" for "have"). How is it spelled?`,
        questionKo: `"${baseVerb}" 끝에 "-s/-es"를 붙이거나 과거형으로 고쳐 볼까요?`,
      }));
    }

    const wordPastCheckRegex = /\b([A-Za-z]{4,})\b/g;
    while ((m = wordPastCheckRegex.exec(sentence)) !== null) {
      const rawWord = m[1];
      const base = OVERREGULARIZED_PAST[rawWord.toLowerCase()];
      if (base) {
        tryPush(sentence, sStart, m.index, m.index + rawWord.length, (seg) => ({
          segment: seg,
          category: 'grammar',
          noteEn: `"${rawWord}" is not correct; "${base}" has an irregular past form.`,
          noteKo: `"${base}"는 "-ed"를 붙이지 않는 불규칙 동사라서 "${rawWord}"라고 쓰지 않아요.`,
          questionEn: `What is the irregular past form of "${base}"?`,
          questionKo: `"${base}"의 올바른 불규칙 과거형 단어는 무엇일까요?`,
        }));
      }
    }

    const missingBeAdjRegex =
      /\b(I|i|it|It|he|He|she|She|we|We|they|They|pizza|food|hobby|movie|park|game)\s+(?:(very|really|so|too)\s+)?(happy|sad|good|great|delicious|tasty|yummy|fun|interesting|boring|tired|hungry|thirsty|excited|nice|bad|healthy|spicy|sweet|wonderful|awesome)\b(?![ \t]+(?:food|pizza|day|game|movie|time|book|place|thing|things|snack|snacks|friend|friends)\b)/g;
    while ((m = missingBeAdjRegex.exec(sentence)) !== null) {
      const before = sentence.slice(0, m.index).toLowerCase();
      if (
        /\b(?:am|is|are|was|were|feel|felt|look|looks|looked|taste|tastes|tasted|seem|seems|seemed|become|became|make|makes|made|keep|keeps|kept|find|found|call)\s+$/.test(
          before
        )
      ) {
        continue;
      }
      const adj = m[3];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Missing a "be" verb (am/is/are/was/were) before "${adj}".`,
        noteKo: `"${seg}" 사이에 상태 동사(am/is/are/was/were)가 빠졌어요.`,
        questionEn: `Insert the right "be" verb before "${adj}". Which one fits?`,
        questionKo: `"${adj}" 앞에 주어와 시제에 맞는 be동사를 넣어 문장을 완성해 볼까요?`,
      }));
    }

    if (sentenceHasPastContext) {
      const presentBeRegex = /\b(am|is|are)\b/gi;
      while ((m = presentBeRegex.exec(sentence)) !== null) {
        const beWord = m[0];
        tryPush(sentence, sStart, m.index, m.index + beWord.length, (seg) => ({
          segment: seg,
          category: 'grammar',
          noteEn: `"${beWord}" is present tense, but this story is about the past.`,
          noteKo: `과거 이야기인데 현재형 be동사("${beWord}")가 쓰였어요.`,
          questionEn:
            hintLevel >= 2
              ? `Change "${beWord}" to past tense "was" or "were". Which fits?`
              : `Which past form ("was" or "were") replaces "${beWord}"?`,
          questionKo:
            hintLevel >= 2
              ? `주어에 맞춰 "${beWord}"를 "was" 또는 "were"로 고쳐 볼까요?`
              : `지난 일 이야기이므로 "${beWord}"의 과거형(was/were)으로 바꾸면 무엇일까요?`,
        }));
      }

      const basePastVerbRegex =
        /\b(go|buy|eat|see|watch|meet|have|make|play|take|come|get|give|drink|visit|walk|laugh|enjoy|cook)\b/gi;
      while ((m = basePastVerbRegex.exec(sentence)) !== null) {
        const before = sentence.slice(0, m.index).toLowerCase();
        if (
          /\b(?:to|did|didn't|did not|can|can't|will|won't|would|could|should|don't|doesn't|want|need|like|love|enjoy)\s+$/.test(
            before
          )
        ) {
          continue;
        }
        const verbWord = m[0];
        tryPush(sentence, sStart, m.index, m.index + verbWord.length, (seg) => ({
          segment: seg,
          category: 'grammar',
          noteEn: `Verb "${verbWord}" should be past tense in a past story.`,
          noteKo: `과거에 한 일이므로 동사 "${verbWord}"를 과거 시제로 써야 해요.`,
          questionEn: `Change "${verbWord}" to its past form (add "-ed" or irregular form). What is it?`,
          questionKo: `"${verbWord}"의 과거형(규칙 "-ed" 또는 불규칙 변화)은 어떻게 쓸까요?`,
        }));
      }
    }

    const missingToRegex =
      /\b(want|wants|wanted|need|needs|needed|hope|hopes|hoped)\s+(go|eat|play|draw|watch|read|cook|make|buy|meet|visit|see|try|learn)\b/gi;
    while ((m = missingToRegex.exec(sentence)) !== null) {
      const v1 = m[1];
      const v2 = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Missing "to" between "${v1}" and "${v2}".`,
        noteKo: `"${v1}"와 "${v2}" 사이에 "to"가 빠져 있어요 ("${v1} to + 동사").`,
        questionEn: `Add "to" before "${v2}". How should it read?`,
        questionKo: `"${v2}" 앞에 "to"를 넣어 "${v1} to ${v2}"처럼 연결해 볼까요?`,
      }));
    }

    const enjoyToRegex = /\b(enjoy|enjoys|enjoyed)\s+to\s+([a-z]+)\b/gi;
    while ((m = enjoyToRegex.exec(sentence)) !== null) {
      const enjoyWord = m[1];
      const targetVerb = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `"${enjoyWord}" takes "-ing", not "to ${targetVerb}".`,
        noteKo: `"${enjoyWord}" 뒤에는 "to + 동사" 대신 "-ing" 형태만 쓸 수 있어요.`,
        questionEn: `Drop "to" and add "-ing" to "${targetVerb}". What do you get?`,
        questionKo: `"to"를 빼고 "${targetVerb}"에 "-ing"를 붙여서 고쳐 볼까요?`,
      }));
    }

    const auxNonBaseRegex =
      /\b(did|didn't|did not|can|can't|will|won't|don't|doesn't)\s+(went|ate|bought|saw|watched|met|had|made|played|came|got|gave|drank|likes|goes|plays|eats|draws|was|were)\b/gi;
    while ((m = auxNonBaseRegex.exec(sentence)) !== null) {
      const aux = m[1];
      const wrongForm = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Always use a base verb after "${aux}", not "${wrongForm}".`,
        noteKo: `조동사("${aux}") 뒤에는 과거형이나 "-s"가 아니라 동사 원형을 써야 해요.`,
        questionEn: `What is the base form of "${wrongForm}"?`,
        questionKo: `"${wrongForm}"를 동사 원형으로 되돌려 써 볼까요?`,
      }));
    }

    const extraToPlaceRegex =
      /\b(go|goes|went|come|comes|came|get|gets|got|walk|walks|walked)\s+to\s+(home|here|there|shopping|swimming|hiking|camping|fishing|skating)\b/gi;
    while ((m = extraToPlaceRegex.exec(sentence)) !== null) {
      const verb = m[1];
      const target = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Do not use "to" before "${target}".`,
        noteKo: `"${target}" 앞에는 전치사 "to"를 붙이지 않아요.`,
        questionEn: `Remove "to" between "${verb}" and "${target}". How does it look?`,
        questionKo: `중간의 "to"를 빼고 "${verb} ${target}"처럼 고쳐 볼까요?`,
      }));
    }

    const extraPrepTimeRegex =
      /\b(in|on|at)\s+(last\s+(?:weekend|week|saturday|sunday|night|month|year)|yesterday|today|tomorrow|every\s+(?:day|weekend|week|night))\b/gi;
    while ((m = extraPrepTimeRegex.exec(sentence)) !== null) {
      const prep = m[1];
      const timeExpr = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Do not put "${prep}" before "${timeExpr}".`,
        noteKo: `"${timeExpr}" 같은 시간 표현 앞에는 "${prep}"을 쓰지 않아요.`,
        questionEn: `Remove "${prep}" before "${timeExpr}". How does it read?`,
        questionKo: `앞의 "${prep}"을 지우고 "${timeExpr}"만 남기면 어떨까요?`,
      }));
    }

    const listenNoToRegex =
      /\b(listen|listens|listened|listening)\s+(music|songs|the\s+radio|podcasts?|him|her|me|them)\b/gi;
    while ((m = listenNoToRegex.exec(sentence)) !== null) {
      const listenWord = m[1];
      const obj = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Add "to" after "${listenWord}" before "${obj}".`,
        noteKo: `"${listenWord}" 뒤에 대상을 쓸 때는 반드시 "to"를 함께 써야 해요.`,
        questionEn: `How does "${listenWord} to ${obj}" look?`,
        questionKo: `"${listenWord}"와 "${obj}" 사이에 "to"를 넣어 고쳐 볼까요?`,
      }));
    }

    const veryBeforeVerbRegex =
      /\b(very|so)\s+(like|likes|liked|love|loves|loved|enjoy|enjoys|enjoyed|want|wants|wanted)\b/gi;
    while ((m = veryBeforeVerbRegex.exec(sentence)) !== null) {
      const adv = m[1];
      const verb = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Cannot put "${adv}" right before verb "${verb}".`,
        noteKo: `일반동사("${verb}") 바로 앞에는 "${adv}"를 쓸 수 없어요.`,
        questionEn: `Use "really" before "${verb}", or "very much" at the end. Which fits?`,
        questionKo: `앞에 "really"를 쓰거나 문장 끝에 "very much"를 넣어 고쳐 볼까요?`,
      }));
    }

    const extraTheSportMealRegex =
      /\b(?:(play|plays|played|playing)\s+the\s+(soccer|football|baseball|basketball|tennis|badminton|volleyball)|(eat|eats|ate|have|has|had)\s+the\s+(breakfast|lunch|dinner))\b/gi;
    while ((m = extraTheSportMealRegex.exec(sentence)) !== null) {
      const targetNoun = m[2] || m[4];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Do not use "the" before "${targetNoun}".`,
        noteKo: `운동 경기나 식사 이름("${targetNoun}") 앞에는 "the"를 쓰지 않아요.`,
        questionEn: `Drop "the" before "${targetNoun}". How does it look?`,
        questionKo: `중간의 "the"를 빼고 고쳐 볼까요?`,
      }));
    }

    const missingPlaceArticleRegex =
      /\b(to|at|in)\s+(park|mall|library|theater|museum|zoo|beach|restaurant|bakery|bookstore|store|market|movie theater|shopping mall)\b/gi;
    while ((m = missingPlaceArticleRegex.exec(sentence)) !== null) {
      const prep = m[1];
      const place = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Singular "${place}" needs "the" or "a" after "${prep}".`,
        noteKo: `장소 명사 "${place}"가 단수일 때는 앞에 "the"나 "a"가 필요해요.`,
        questionEn: `Should you put "the" or "a" before "${place}"?`,
        questionKo: `"${place}" 앞에 "the"나 "a"를 넣어 "${prep} the ${place}"처럼 써 볼까요?`,
      }));
    }

    const missingObjectArticleRegex =
      /\b(watch|watches|watched|see|sees|saw|read|reads|draw|draws|drew|have|has|had|eat|eats|ate|buy|buys|bought|make|makes|made)\s+(movie|book|picture|dog|cat|apple|orange|banana|sandwich|hamburger|bike|letter|diary|present|gift|umbrella)\b/gi;
    while ((m = missingObjectArticleRegex.exec(sentence)) !== null) {
      const verb = m[1];
      const noun = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Singular "${noun}" needs "a/an/the" or plural "-s".`,
        noteKo: `셀 수 있는 단수 명사 "${noun}" 앞에는 "a/an/the"를 붙이거나 복수형("-s")을 써야 해요.`,
        questionEn: `Add "a/an/the" before "${noun}", or make "${noun}" plural?`,
        questionKo: `"${verb}" 뒤에 "a/an"을 붙이거나 "${noun}"을 복수형("-s")로 고쳐 볼까요?`,
      }));
    }

    const singularAfterPluralRegex =
      /\b(two|three|four|five|six|seven|eight|nine|ten|many|several)\s+(friend|apple|book|picture|movie|snack|game|day|hour|minute|year|cookie|cat|dog|student|classmate|hobby|thing|place)\b/gi;
    while ((m = singularAfterPluralRegex.exec(sentence)) !== null) {
      const qty = m[1];
      const noun = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `"${noun}" should be plural after "${qty}".`,
        noteKo: `"${qty}" 뒤의 명사 "${noun}"는 여러 개를 뜻하므로 복수형("-s/-es")으로 써야 해요.`,
        questionEn: `How do you make "${noun}" plural?`,
        questionKo: `"${noun}"를 복수형(예: -s, -ies)으로 바꾸면 어떻게 쓸까요?`,
      }));
    }

    const articleARegex = /\b(a)\s+([aeiou][a-z]{2,})\b/gi;
    while ((m = articleARegex.exec(sentence)) !== null) {
      const noun = m[2].toLowerCase();
      if (/^(?:use|uni|one|once)/.test(noun)) continue;
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Use "an" instead of "a" before vowel sound "${m![2]}".`,
        noteKo: `모음으로 시작하는 단어("${m![2]}") 앞에는 "a" 대신 "an"을 써야 해요.`,
        questionEn: `Change "a" to "an" before "${m![2]}". How does it look?`,
        questionKo: `"a"를 "an"으로 고쳐서 읽어 볼까요?`,
      }));
    }

    const articleAnRegex = /\b(an)\s+([bcdfgjklmnpqrstvwxyz][a-z]{2,})\b/gi;
    while ((m = articleAnRegex.exec(sentence)) !== null) {
      const noun = m[2].toLowerCase();
      if (/^(?:hour|honest|honor|heir)/.test(noun)) continue;
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Use "a" instead of "an" before consonant sound "${m![2]}".`,
        noteKo: `자음으로 시작하는 단어("${m![2]}") 앞에는 "an" 대신 "a"를 써야 해요.`,
        questionEn: `Change "an" to "a" before "${m![2]}". How does it look?`,
        questionKo: `"an"을 "a"로 고쳐서 확인해 볼까요?`,
      }));
    }

    const prepSubjPronounRegex =
      /\b(with|from|by|about|near)\s+(I|he|she|we|they)\b|\b(to|for)\s+(he|she|they)\b/gi;
    while ((m = prepSubjPronounRegex.exec(sentence)) !== null) {
      const prep = m[1] || m[3];
      const pron = m[2] || m[4];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `Use an object pronoun (me/him/her/us/them) after "${prep}".`,
        noteKo: `전치사 "${prep}" 뒤에는 "${pron}" 대신 목적격(me, him, her, us, them)을 써야 해요.`,
        questionEn: `What object pronoun replaces "${pron}" after "${prep}"?`,
        questionKo: `"${pron}"을 알맞은 목적격 대명사로 바꾸면 무엇일까요?`,
      }));
    }

    const humanIngFeelingRegex =
      /\b(I|i|We|we|He|he|She|she|They|they)\s+(?:am|is|are|was|were|feel|felt)\s+(?:(?:very|really|so)\s+)?(boring|interesting|exciting|tiring|surprising|amazing)\b/g;
    while ((m = humanIngFeelingRegex.exec(sentence)) !== null) {
      const adj = m[2];
      tryPush(sentence, sStart, m.index, m.index + m[0].length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `For a person's feeling, use "-ed" (bored/excited), not "${adj}".`,
        noteKo: `사람이 느끼는 감정을 쓸 때는 "-ing"("${adj}") 대신 "-ed"(bored, excited 등)를 써요.`,
        questionEn: `How do you change "${adj}" to the "-ed" form?`,
        questionKo: `"${adj}"를 감정을 나타내는 "-ed" 형태로 바꿔 볼까요?`,
      }));
    }

    if (!sentence.endsWith('?')) {
      const missingSubjectMatch = sentence.match(
        /^(Went|Ate|Saw|Met|Had|Bought|Watched|Played|Was|Were|Is|Are|Am|Like|Love|Enjoy)\b/
      );
      if (missingSubjectMatch) {
        const firstVerb = missingSubjectMatch[1];
        tryPush(sentence, sStart, 0, firstVerb.length, (seg) => ({
          segment: seg,
          category: 'grammar',
          noteEn: `Missing a subject (like "I" or "It") before "${firstVerb}".`,
          noteKo: `문장 맨 앞에 주어("I", "We", "It" 등)가 빠져 있어요.`,
          questionEn: `Who did this? Add a subject at the beginning.`,
          questionKo: `누가 했는지 주어(예: I, We, It)를 맨 앞에 넣어 볼까요?`,
        }));
      }
    }

    const becauseFragMatch = sentence.match(/^(Because|because)\b/);
    if (becauseFragMatch && !sentence.includes(',')) {
      const word = becauseFragMatch[1];
      tryPush(sentence, sStart, 0, word.length, (seg) => ({
        segment: seg,
        category: 'grammar',
        noteEn: `"Because..." needs a main clause; it cannot stand alone.`,
        noteKo: `"Because..." 절만 따로 한 문장으로 쓸 수 없어요. 앞 문장이나 주절과 연결해야 해요.`,
        questionEn: `Join this with the sentence before, or add a main clause after a comma.`,
        questionKo: `앞 문장과 한 문장으로 이어 쓰거나 쉼표 뒤에 주절을 붙여 볼까요?`,
      }));
    }

    const lowercaseIRegex = /\bi\b/g;
    while ((m = lowercaseIRegex.exec(sentence)) !== null) {
      tryPush(sentence, sStart, m.index, m.index + 1, () => ({
        segment: 'i',
        category: 'spelling',
        noteEn: 'Pronoun "I" must always be capitalized.',
        noteKo: '영어에서 "나(I)"는 문장 위치와 상관없이 항상 대문자 "I"로 써야 해요.',
        questionEn: 'Change lowercase "i" to capital "I".',
        questionKo: `소문자 "i"를 대문자 "I"로 고쳐 볼까요?`,
      }));
    }

    const firstLowerMatch = sentence.match(/^([a-z][a-z']*)/);
    if (firstLowerMatch && firstLowerMatch[1] !== 'i') {
      const firstWord = firstLowerMatch[1];
      tryPush(sentence, sStart, 0, firstWord.length, (seg) => ({
        segment: seg,
        category: 'spelling',
        noteEn: `Start the sentence with a capital letter on "${firstWord}".`,
        noteKo: `문장의 첫 단어 "${firstWord}"는 대문자로 시작해야 해요.`,
        questionEn: `Capitalize the first letter of "${firstWord}".`,
        questionKo: `"${firstWord}"의 첫 글자를 대문자로 고쳐 볼까요?`,
      }));
    }

    const wordRegex = /\b([A-Za-z]{3,})\b/g;
    while ((m = wordRegex.exec(sentence)) !== null) {
      const rawWord = m[1];
      if (COMMON_MISSPELLINGS[rawWord.toLowerCase()]) {
        tryPush(sentence, sStart, m.index, m.index + rawWord.length, () => ({
          segment: rawWord,
          category: 'spelling',
          noteEn: `Check the spelling of "${rawWord}".`,
          noteKo: `"${rawWord}"의 철자가 틀렸어요. 알파벳 순서를 확인해 보세요.`,
          questionEn: `Can you check the right spelling for "${rawWord}"?`,
          questionKo: `"${rawWord}"의 정확한 영어 철자를 고쳐 볼까요?`,
        }));
      }
    }

    if (!/[.!?]$/.test(sentence) && sentence.trim().split(/\s+/).length >= 2) {
      const lastWordMatch = sentence.match(/([A-Za-z0-9']+)$/);
      if (lastWordMatch) {
        const lastWord = lastWordMatch[1];
        const lwStart = sentence.length - lastWord.length;
        tryPush(sentence, sStart, lwStart, sentence.length, (seg) => ({
          segment: seg,
          category: 'spelling',
          noteEn: `Add a period (.) after "${lastWord}".`,
          noteKo: `문장 끝("${lastWord}" 뒤)에 마침표(.)가 빠져 있어요.`,
          questionEn: `What punctuation mark (. ! ?) ends this sentence?`,
          questionKo: `"${lastWord}" 뒤에 마침표(.)를 붙여 볼까요?`,
        }));
      }
    }
  }

  const hasConnector = /\b(and|but|because|so|after|when|then)\b/i.test(text);
  if (!hasConnector && spans.length >= 2) {
    const lastSpan = spans[spans.length - 1];
    const firstWordMatch = lastSpan.sentence.match(/^([A-Za-z0-9']+)/);
    if (firstWordMatch) {
      tryPush(lastSpan.sentence, lastSpan.start, 0, firstWordMatch[1].length, (seg) => ({
        segment: seg,
        category: 'meaning',
        noteEn: 'Try linking ideas with a conjunction.',
        noteKo: '문장과 생각을 접속사로 이어 주면 더 자연스러워요.',
        questionEn: 'Can you add "and", "but", or "because"?',
        questionKo: '"and", "but", "because" 같은 접속사를 넣어 볼까요?',
      }));
    }
  }

  candidates.sort((a, b) => {
    const priDiff =
      (CATEGORY_PRIORITY[a.item.category] ?? 9) - (CATEGORY_PRIORITY[b.item.category] ?? 9);
    if (priDiff !== 0) return priDiff;
    return a.start - b.start;
  });

  return candidates.slice(0, 6).map((c) => c.item);
}

function buildFallbackResponse(
  text: string,
  hintLevel: number,
  mode: 'analyze' | 'verify',
  topicId?: string,
  previousDraft?: string
) {
  const errors = detectDeterministicErrors(text, hintLevel, topicId);
  const pattern = getTopicPatternExample(topicId);
  const sentences = splitSentences(text);
  const fallbackSeg = sentences[1] || sentences[0] || text.trim().slice(0, 80);

  if (mode === 'verify') {
    const trimmed = text.trim();
    const prevTrimmed = previousDraft?.trim() || '';
    const changedFromPrev = !prevTrimmed || trimmed !== prevTrimmed;
    const wordCount = trimmed.split(/\s+/).filter(Boolean).length;

    if (errors.length === 0 && changedFromPrev && wordCount >= 4) {
      return {
        highlightSegment: '',
        errors: [],
        praiseEn: 'Awesome! You fixed your sentences well! 🎉',
        praiseKo: '정말 잘했어요! 표시된 오류를 스스로 모두 고쳤어요! 🎉',
        fixEn: 'No main errors left.',
        fixKo: '주요 문법과 철자 오류가 모두 해결되었어요.',
        questionEn: 'Ready to see your before and after?',
        questionKo: '고치기 전과 후를 비교해 볼까요?',
        patternExampleEn: pattern.en,
        patternExampleKo: pattern.ko,
        issueCategory: 'grammar' as IssueCategory,
        isUncertain: false,
        resolved: true,
        celebrateEn: 'Great work! You fixed your errors! 🎉',
        celebrateKo: '문제 해결됨 → 문법과 철자를 스스로 정확하게 고쳤어요!',
        usedFallback: true,
      };
    }

    if (errors.length === 0 && fallbackSeg) {
      errors.push({
        segment: fallbackSeg,
        category: 'meaning',
        noteEn: 'Try changing the highlighted part or adding a detail.',
        noteKo: '초안에서 아직 고친 부분이 보이지 않아요. 한 부분을 조금 더 다듬어 볼까요?',
        questionEn: 'What word or verb can you improve here?',
        questionKo: '이 문장에서 동사나 이유를 조금 더 자세히 써 볼까요?',
      });
    }

    const primary = errors[0];
    return {
      highlightSegment: primary?.segment || fallbackSeg,
      errors,
      praiseEn: 'Good effort! You worked on your draft.',
      praiseKo: '열심히 수정했어요! 스스로 고쳐 본 점이 좋아요.',
      fixEn:
        errors.length > 1
          ? `Check all ${errors.length} highlighted parts below (grammar first).`
          : primary?.noteEn || 'Check the highlighted part.',
      fixKo:
        errors.length > 1
          ? `문법 오류를 포함해 ${errors.length}곳을 한꺼번에 확인해 보세요.`
          : primary?.noteKo || '강조된 부분을 자세히 살펴보세요.',
      questionEn: primary?.questionEn || 'What should you fix in these parts?',
      questionKo: primary?.questionKo || '표시된 부분에서 어떤 점을 고치면 좋을까요?',
      patternExampleEn: pattern.en,
      patternExampleKo: pattern.ko,
      issueCategory: primary?.category || 'grammar',
      isUncertain: false,
      resolved: false,
      usedFallback: true,
    };
  }

  if (errors.length === 0 && fallbackSeg) {
    errors.push({
      segment: fallbackSeg,
      category: 'meaning',
      noteEn: 'Your grammar looks good! Can you add one more detail?',
      noteKo: '문법이 전반적으로 좋아요! 이유나 느낌을 한 문장 더 보태면 더 멋져질 거예요.',
      questionEn: 'Why did you feel that way?',
      questionKo: '왜 그렇게 느꼈는지 "because"를 써서 이어 볼까요?',
    });
  }

  const primary = errors[0];
  return {
    highlightSegment: primary?.segment || fallbackSeg,
    errors,
    praiseEn: 'Nice story! Your ideas are clear. 😊',
    praiseKo: '멋진 글이에요! 주제에 맞게 생각이 잘 드러났어요. 😊',
    fixEn:
      errors.length > 1
        ? `Check all ${errors.length} highlighted parts below (grammar first).`
        : primary?.noteEn || 'Check the highlighted part.',
    fixKo:
      errors.length > 1
        ? `문법 오류를 포함해 표시된 ${errors.length}곳을 한꺼번에 살펴보고 고쳐 보세요.`
        : primary?.noteKo || '강조된 부분을 자세히 살펴보세요.',
    questionEn: primary?.questionEn || 'What should you fix in these parts?',
    questionKo: primary?.questionKo || '표시된 부분에서 어떤 점을 고치면 좋을까요?',
    patternExampleEn: pattern.en,
    patternExampleKo: pattern.ko,
    issueCategory: primary?.category || 'grammar',
    isUncertain: false,
    resolved: false,
    usedFallback: true,
  };
}

const COACH_SYSTEM_INSTRUCTION = `You are "Coach Step" (코치 스텝), a friendly English writing coach for 7th-grade Korean middle school students (CEFR A2 level). You are a supportive coach, NOT a strict teacher or judge.

STRICT RULES:
1. NEVER rewrite the student's writing. NEVER show the corrected sentence or corrected word answer directly.
2. Detect ALL errors across ALL sentences in the student's draft at once (up to 6 items — NEVER stop after 1 error if grammar, verb tense, subject-verb agreement, missing words, spelling, capitalization, or punctuation errors also exist). ALWAYS prioritize grammar errors FIRST (grammar -> meaning -> missing part -> spelling). List all grammar errors at the beginning of the "errors" array so the UI presents grammar errors first.
3. Each item in "errors" MUST have:
   - segment: a SHORT, EXACT verbatim substring from the student's text targeting ONLY the specific erroneous word or 2-3 word phrase (NEVER the full sentence, so multiple non-overlapping errors in the same sentence can all be highlighted simultaneously). Never alter characters.
   - category: one of "meaning", "missing", "grammar", "spelling".
   - noteEn: clear, specific A2 English grammar/spelling hint (<14 words) explaining WHY it is wrong and WHICH rule fixes it (e.g., "Singular 'food' needs 'is/was', not 'are'.", "Past story needs past tense of 'go'.", "Missing 'the/a' before singular 'park'."), WITHOUT writing the student's corrected sentence.
   - noteKo: natural, clear Korean translation of noteEn explaining the exact grammar rule.
   - questionEn: 1 short, actionable guiding question (<14 words) ending with "?" that helps the student fix the grammar rule themselves.
   - questionKo: natural Korean translation of questionEn.
4. Also provide the 3-part summary:
   - praiseEn / praiseKo: 1 specific praise sentence about what the student did well (<12 words, max 1 emoji total).
   - fixEn / fixKo: concise summary of the marked grammar/spelling error(s) (<14 words).
   - questionEn / questionKo: main actionable grammar guiding question ending with "?".
5. Easy A2 English ONLY: Keep EVERY English sentence concise (<14 words) and clear for a 7th-grade Korean student. Use at most 1 emoji total across the entire message.
6. Hint progression:
   - Hint 1: Mark ALL error locations and explain the exact grammar rule needed to fix each error (e.g., past tense, singular/plural be-verb, missing article, -ing/to, missing be-verb) through guiding questions.
   - Hint 2: Give an even clearer step-by-step rule hint (e.g., "Change to 'was/were'" or "Add '-ing' or 'to'") while still never writing out their finished sentence.
   - Hint 3: In patternExampleEn and patternExampleKo, ALWAYS provide a DIFFERENT example sentence on the SAME selected Topic showing the same grammar/writing pattern (e.g., food example for food topic, hobby example for hobby topic, weekend/friends past-tense example for weekend/friends topics). NEVER leave patternExampleEn/patternExampleKo empty, and NEVER copy or rewrite the student's own sentence.
7. Uncertainty: If you are not 100% sure about a nuance or expression, set isUncertain=true and start fixEn with "I think..." and fixKo with "제 생각에는…" and remind them to check a dictionary or textbook.`;

const ERROR_ITEM_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    segment: { type: Type.STRING },
    category: {
      type: Type.STRING,
      enum: ['meaning', 'missing', 'grammar', 'spelling'],
    },
    noteEn: { type: Type.STRING },
    noteKo: { type: Type.STRING },
    questionEn: { type: Type.STRING },
    questionKo: { type: Type.STRING },
  },
  required: ['segment', 'category', 'noteEn', 'noteKo', 'questionEn', 'questionKo'],
};

function ensureExactHighlight(text: string, candidate: string | undefined): string {
  const cleanText = text.trim();
  if (!cleanText) return '';
  if (candidate && candidate.trim() && cleanText.includes(candidate.trim())) {
    return candidate.trim();
  }
  const sentences = splitSentences(cleanText);
  return sentences[0] || cleanText.slice(0, 80);
}

function sanitizeErrors(text: string, rawErrors: unknown): ErrorHighlightItem[] {
  if (!Array.isArray(rawErrors)) return [];
  const cleanText = text.trim();
  const validCategories = new Set(['meaning', 'missing', 'grammar', 'spelling']);
  const results: ErrorHighlightItem[] = [];
  const seenSegments = new Set<string>();

  for (const item of rawErrors) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Partial<ErrorHighlightItem>;
    const seg = typeof raw.segment === 'string' ? raw.segment.trim() : '';
    if (!seg || !cleanText.includes(seg) || seenSegments.has(seg)) continue;
    seenSegments.add(seg);
    results.push({
      segment: seg,
      category: raw.category && validCategories.has(raw.category) ? raw.category : 'grammar',
      noteEn: typeof raw.noteEn === 'string' ? raw.noteEn : 'Check this part carefully.',
      noteKo: typeof raw.noteKo === 'string' ? raw.noteKo : '이 부분을 자세히 확인해 보세요.',
      questionEn: typeof raw.questionEn === 'string' ? raw.questionEn : 'What should you change here?',
      questionKo: typeof raw.questionKo === 'string' ? raw.questionKo : '여기에서 무엇을 고쳐야 할까요?',
    });
  }

  results.sort(
    (a, b) => (CATEGORY_PRIORITY[a.category] ?? 9) - (CATEGORY_PRIORITY[b.category] ?? 9)
  );

  return results.slice(0, 6);
}

function mergeDeterministicErrorsIfNeeded(
  draft: string,
  geminiErrors: ErrorHighlightItem[],
  hintLevel: number,
  topicId?: string
): ErrorHighlightItem[] {
  const fallbackErrors = detectDeterministicErrors(draft, hintLevel, topicId);
  const merged = [...geminiErrors];
  const existingSegs = merged.map((e) => e.segment.toLowerCase());

  for (const fbErr of fallbackErrors) {
    if (merged.length >= 6) break;
    if (fbErr.category !== 'grammar' && geminiErrors.length > 0) continue;
    const fbLower = fbErr.segment.toLowerCase();
    const overlaps = existingSegs.some(
      (s) => s && (s === fbLower || s.includes(fbLower) || fbLower.includes(s))
    );
    if (!overlaps) {
      merged.push(fbErr);
      existingSegs.push(fbLower);
    }
  }

  merged.sort(
    (a, b) => (CATEGORY_PRIORITY[a.category] ?? 9) - (CATEGORY_PRIORITY[b.category] ?? 9)
  );
  return merged.slice(0, 6);
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  let body: CoachRequestBody | null = null;
  try {
    body =
      typeof req.body === 'string'
        ? (JSON.parse(req.body) as CoachRequestBody)
        : (req.body as CoachRequestBody);
  } catch {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }

  if (!body || (body.mode !== 'analyze' && body.mode !== 'verify')) {
    res.status(400).json({ error: 'Invalid mode. Expected analyze or verify.' });
    return;
  }

  const draft = typeof body.draft === 'string' ? body.draft.trim() : '';
  if (!draft || draft.length > 3000) {
    res.status(400).json({ error: 'Draft text must be between 1 and 3000 characters.' });
    return;
  }

  const piiCheck = detectPIIServer(draft);
  if (piiCheck.hasPII) {
    res.status(422).json({
      error: 'PII_DETECTED',
      reasons: piiCheck.reasons,
      message:
        '개인정보가 포함되어 있어 AI로 전송되지 않았습니다. 실명, 학교, 전화번호, 주소를 삭제한 뒤 다시 시도해 주세요.',
    });
    return;
  }

  const level = typeof body.level === 'number' && body.level >= 1 && body.level <= 3 ? body.level : 2;
  const hintLevel =
    typeof body.hintLevel === 'number' && body.hintLevel >= 1 && body.hintLevel <= 3
      ? body.hintLevel
      : 1;
  const topicId = typeof body.topicId === 'string' ? body.topicId.slice(0, 64) : undefined;
  const topicTitle = typeof body.topicTitle === 'string' ? body.topicTitle.slice(0, 120) : 'Free Topic';
  const previousDraft =
    typeof body.previousDraft === 'string' ? body.previousDraft.trim().slice(0, 3000) : '';

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn('GEMINI_API_KEY is not configured; returning fallback coach hint.');
    res.status(200).json(buildFallbackResponse(draft, hintLevel, body.mode, topicId, previousDraft));
    return;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  try {
    if (body.mode === 'analyze') {
      const prompt = `Topic: ${topicTitle}
Student Scaffolding Level: ${level}
Current Hint Tier: ${hintLevel} (1=locate & explain grammar rule with guiding question, 2=give clearer step-by-step rule hint, 3=also give a DIFFERENT example sentence on the same topic "${topicTitle}" showing the same grammar/writing pattern)
Student's Draft:
"""
${draft}
"""

Find ALL sentence/grammar/spelling/meaning/missing-part errors in the student's draft at once (grammar errors FIRST) and list each one in "errors" with an exact short verbatim "segment" from the draft.
Always populate non-empty "patternExampleEn" and "patternExampleKo" with a DIFFERENT example sentence that strictly matches the topic "${topicTitle}" and shows the same pattern without copying or spoiling the student's sentence.
Remember: never show the corrected sentence, under 14 words per English sentence, max 1 emoji.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: COACH_SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              highlightSegment: { type: Type.STRING },
              errors: {
                type: Type.ARRAY,
                items: ERROR_ITEM_SCHEMA,
              },
              praiseEn: { type: Type.STRING },
              praiseKo: { type: Type.STRING },
              fixEn: { type: Type.STRING },
              fixKo: { type: Type.STRING },
              questionEn: { type: Type.STRING },
              questionKo: { type: Type.STRING },
              patternExampleEn: { type: Type.STRING },
              patternExampleKo: { type: Type.STRING },
              issueCategory: {
                type: Type.STRING,
                enum: ['meaning', 'missing', 'grammar', 'spelling'],
              },
              isUncertain: { type: Type.BOOLEAN },
            },
            required: [
              'highlightSegment',
              'errors',
              'praiseEn',
              'praiseKo',
              'fixEn',
              'fixKo',
              'questionEn',
              'questionKo',
              'patternExampleEn',
              'patternExampleKo',
              'issueCategory',
              'isUncertain',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const rawSanitized = sanitizeErrors(draft, parsed.errors);
      const errors = mergeDeterministicErrorsIfNeeded(draft, rawSanitized, hintLevel, topicId);
      const primaryHighlight = errors[0]?.segment || ensureExactHighlight(draft, parsed.highlightSegment);
      const topicFallback = getTopicPatternExample(topicId);
      const patternExampleEn =
        typeof parsed.patternExampleEn === 'string' && parsed.patternExampleEn.trim()
          ? parsed.patternExampleEn.trim()
          : topicFallback.en;
      const patternExampleKo =
        typeof parsed.patternExampleKo === 'string' && parsed.patternExampleKo.trim()
          ? parsed.patternExampleKo.trim()
          : topicFallback.ko;
      res.status(200).json({
        ...parsed,
        errors,
        highlightSegment: primaryHighlight,
        patternExampleEn,
        patternExampleKo,
        usedFallback: false,
      });
      return;
    }

    const previousFixEn =
      typeof body.previousFixEn === 'string' ? body.previousFixEn.trim().slice(0, 300) : '';
    const previousQuestionEn =
      typeof body.previousQuestionEn === 'string' ? body.previousQuestionEn.trim().slice(0, 300) : '';

    const verifyPrompt = `Topic: ${topicTitle}
Student Scaffolding Level: ${level}
Next Hint Tier if not resolved: ${hintLevel}
Previous Draft:
"""
${previousDraft}
"""
Previous Coach Fix Focus: ${previousFixEn}
Previous Coach Question: ${previousQuestionEn}

Student's Revised Draft:
"""
${draft}
"""

Check ALL errors in the student's revised draft:
- If the student fixed the main errors cleanly: set resolved=true, errors=[], and provide warm celebrateEn (<12 words, max 1 emoji, never rewriting their text) and celebrateKo (starting with "문제 해결됨 → ").
- If errors still remain in the revised draft: set resolved=false, list ALL remaining errors in "errors" (grammar errors FIRST) with exact short verbatim "segment" strings, and provide the next Hint Tier (${hintLevel}) guidance: Praise + summary Fix + Question + a DIFFERENT non-empty patternExampleEn/patternExampleKo that strictly matches the topic "${topicTitle}", still NEVER showing the corrected sentence.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: verifyPrompt,
      config: {
        systemInstruction: COACH_SYSTEM_INSTRUCTION,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            resolved: { type: Type.BOOLEAN },
            celebrateEn: { type: Type.STRING },
            celebrateKo: { type: Type.STRING },
            highlightSegment: { type: Type.STRING },
            errors: {
              type: Type.ARRAY,
              items: ERROR_ITEM_SCHEMA,
            },
            praiseEn: { type: Type.STRING },
            praiseKo: { type: Type.STRING },
            fixEn: { type: Type.STRING },
            fixKo: { type: Type.STRING },
            questionEn: { type: Type.STRING },
            questionKo: { type: Type.STRING },
            patternExampleEn: { type: Type.STRING },
            patternExampleKo: { type: Type.STRING },
            issueCategory: {
              type: Type.STRING,
              enum: ['meaning', 'missing', 'grammar', 'spelling'],
            },
            isUncertain: { type: Type.BOOLEAN },
          },
          required: [
            'resolved',
            'celebrateEn',
            'celebrateKo',
            'highlightSegment',
            'errors',
            'praiseEn',
            'praiseKo',
            'fixEn',
            'fixKo',
            'questionEn',
            'questionKo',
            'patternExampleEn',
            'patternExampleKo',
            'issueCategory',
            'isUncertain',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const rawSanitized = parsed.resolved ? [] : sanitizeErrors(draft, parsed.errors);
    const errors = parsed.resolved
      ? []
      : mergeDeterministicErrorsIfNeeded(draft, rawSanitized, hintLevel, topicId);
    const primaryHighlight = errors[0]?.segment || ensureExactHighlight(draft, parsed.highlightSegment);
    const topicFallback = getTopicPatternExample(topicId);
    const patternExampleEn =
      typeof parsed.patternExampleEn === 'string' && parsed.patternExampleEn.trim()
        ? parsed.patternExampleEn.trim()
        : topicFallback.en;
    const patternExampleKo =
      typeof parsed.patternExampleKo === 'string' && parsed.patternExampleKo.trim()
        ? parsed.patternExampleKo.trim()
        : topicFallback.ko;
    res.status(200).json({
      ...parsed,
      errors,
      highlightSegment: primaryHighlight,
      patternExampleEn,
      patternExampleKo,
      usedFallback: false,
    });
  } catch (error) {
    console.error('Vercel Gemini Coach Step error:', error);
    res.status(200).json(buildFallbackResponse(draft, hintLevel, body.mode, topicId, previousDraft));
  }
}
