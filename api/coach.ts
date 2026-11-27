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

function splitSentences(text: string): string[] {
  return text
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildFallbackResponse(text: string, hintLevel: number, mode: 'analyze' | 'verify') {
  const sentences = splitSentences(text);
  const lowerAll = text.toLowerCase();
  const hasPastMarker =
    lowerAll.includes('last weekend') ||
    lowerAll.includes('yesterday') ||
    lowerAll.includes('last saturday') ||
    lowerAll.includes('last sunday') ||
    text.includes('지난 주말');

  const errors: ErrorHighlightItem[] = [];
  for (const sentence of sentences) {
    const presentBe = sentence.match(/\b(is|am|are)\b/i);
    if (hasPastMarker && presentBe) {
      errors.push({
        segment: sentence,
        category: 'grammar',
        noteEn: `Check "${presentBe[0]}" for past time.`,
        noteKo: `과거 이야기이므로 "${presentBe[0]}"의 시제를 확인해 보세요.`,
        questionEn:
          hintLevel >= 2
            ? `Which past form replaces "${presentBe[0]}"?`
            : `Does "${presentBe[0]}" match last weekend?`,
        questionKo:
          hintLevel >= 2
            ? `"${presentBe[0]}"를 과거형으로 바꾸면 무엇일까요?`
            : `지난 주말 이야기인데 "${presentBe[0]}"가 맞을까요?`,
      });
      continue;
    }

    const basePastVerb = sentence.match(/\b(go|buy|eat|see|watch|meet|have|make|play)\b/i);
    if (hasPastMarker && basePastVerb && !/\bto\s+(go|buy|eat|see|watch|meet|have|make|play)\b/i.test(sentence)) {
      errors.push({
        segment: sentence,
        category: 'grammar',
        noteEn: `Check the verb "${basePastVerb[0]}" in this sentence.`,
        noteKo: `이 문장의 동사 "${basePastVerb[0]}" 형태를 확인해 보세요.`,
        questionEn: `What is the past form of "${basePastVerb[0]}"?`,
        questionKo: `"${basePastVerb[0]}"의 과거형은 어떻게 쓸까요?`,
      });
      continue;
    }

    if (/^[a-z]/.test(sentence)) {
      errors.push({
        segment: sentence,
        category: 'spelling',
        noteEn: 'Check the first letter of this sentence.',
        noteKo: '문장의 첫 글자가 소문자로 시작했어요.',
        questionEn: 'Should a sentence start with a capital letter?',
        questionKo: '영어 문장의 첫 글자는 대문자로 써야 하지 않을까요?',
      });
    }
  }

  const fallbackSegment = errors[0]?.segment || sentences[1] || sentences[0] || text.trim().slice(0, 80);
  if (errors.length === 0 && fallbackSegment) {
    errors.push({
      segment: fallbackSegment,
      category: 'grammar',
      noteEn: 'I think this part needs a careful check.',
      noteKo: '제 생각에는 이 부분의 동사와 철자를 한 번 더 확인하면 좋겠어요.',
      questionEn: 'Can you check the verb and spelling here?',
      questionKo: '이 문장의 동사와 철자를 사전이나 교과서로 확인해 볼까요?',
    });
  }

  const primary = errors[0];
  return {
    highlightSegment: fallbackSegment,
    errors: errors.slice(0, 5),
    praiseEn: mode === 'verify' ? 'Good effort! You worked on your draft.' : 'Nice story! Your ideas are clear. 😊',
    praiseKo: mode === 'verify' ? '열심히 수정했어요! 스스로 고쳐 본 점이 좋아요.' : '멋진 글이에요! 전달하려는 생각이 잘 드러났어요. 😊',
    fixEn: errors.length > 1 ? `Check the ${errors.length} highlighted parts below.` : primary?.noteEn || 'Check the highlighted part.',
    fixKo: errors.length > 1 ? `표시된 ${errors.length}곳의 오류를 한꺼번에 살펴보고 고쳐 보세요.` : primary?.noteKo || '강조된 부분을 자세히 살펴보세요.',
    questionEn: primary?.questionEn || 'What should you fix in these parts?',
    questionKo: primary?.questionKo || '표시된 부분에서 어떤 점을 고치면 좋을까요?',
    patternExampleEn: 'Yesterday, the movie was fun.',
    patternExampleKo: '예시 패턴: "Yesterday, the movie was fun." (과거 일에는 was/were나 과거 동사를 사용합니다.)',
    issueCategory: primary?.category || 'grammar',
    isUncertain: true,
    resolved: false,
    usedFallback: true,
  };
}

const COACH_SYSTEM_INSTRUCTION = `You are "Coach Step" (코치 스텝), a friendly English writing coach for 7th-grade Korean middle school students (CEFR A2 level). You are a supportive coach, NOT a strict teacher or judge.

STRICT RULES:
1. NEVER rewrite the student's writing. NEVER show the corrected sentence or corrected word answer directly.
2. Detect ALL sentence errors in the student's draft (up to 5 items) in one pass, prioritized by meaning -> missing part -> grammar -> spelling. Return every error in the "errors" array so the UI can highlight all of them at once and explain them together.
3. Each item in "errors" MUST have:
   - segment: an EXACT verbatim substring from the student's text (the erroneous word, phrase, or sentence; never alter characters).
   - category: one of "meaning", "missing", "grammar", "spelling".
   - noteEn: concise A2 English explanation (<12 words) of what to check, WITHOUT giving the corrected answer.
   - noteKo: natural Korean translation of noteEn.
   - questionEn: 1 short guiding question (<12 words) ending with "?".
   - questionKo: natural Korean translation of questionEn.
4. Also provide the 3-part summary:
   - praiseEn / praiseKo: 1 specific praise sentence about what the student did well (<12 words, max 1 emoji total).
   - fixEn / fixKo: concise summary of the marked error(s) (<12 words).
   - questionEn / questionKo: main guiding question ending with "?".
5. Easy A2 English ONLY: Keep EVERY English sentence strictly UNDER 12 words. Use at most 1 emoji total across the entire message.
6. Hint progression:
   - Hint 1: Mark all error locations and ask guiding questions.
   - Hint 2: Explain the underlying rules gently through simpler guiding questions (still never giving the rewritten sentence).
   - Hint 3: In patternExampleEn, provide a DIFFERENT example sentence showing the same grammar/writing pattern (NEVER use the student's sentence or topic words directly to spoil the answer).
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
    if (results.length >= 5) break;
  }

  return results;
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
  const topicTitle = typeof body.topicTitle === 'string' ? body.topicTitle.slice(0, 120) : 'Free Topic';

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn('GEMINI_API_KEY is not configured; returning fallback coach hint.');
    res.status(200).json(buildFallbackResponse(draft, hintLevel, body.mode));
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
Current Hint Tier: ${hintLevel} (1=locate & ask, 2=explain concept via simpler question, 3=also give a DIFFERENT example sentence with the same pattern)
Student's Draft:
"""
${draft}
"""

Find ALL sentence/grammar/spelling/meaning/missing-part errors in the student's draft at once and list each one in "errors" with an exact verbatim "segment" from the draft.
Remember: never show the corrected sentence, under 12 words per English sentence, max 1 emoji.`;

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
      const errors = sanitizeErrors(draft, parsed.errors);
      const primaryHighlight = errors[0]?.segment || ensureExactHighlight(draft, parsed.highlightSegment);
      res.status(200).json({
        ...parsed,
        errors,
        highlightSegment: primaryHighlight,
        usedFallback: false,
      });
      return;
    }

    const previousDraft =
      typeof body.previousDraft === 'string' ? body.previousDraft.trim().slice(0, 3000) : '';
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
- If errors still remain in the revised draft: set resolved=false, list ALL remaining errors in "errors" with exact verbatim "segment" strings, and provide the next Hint Tier (${hintLevel}) guidance: Praise + summary Fix + Question + a DIFFERENT patternExampleEn, still NEVER showing the corrected sentence.`;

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
    const errors = parsed.resolved ? [] : sanitizeErrors(draft, parsed.errors);
    const primaryHighlight = errors[0]?.segment || ensureExactHighlight(draft, parsed.highlightSegment);
    res.status(200).json({
      ...parsed,
      errors,
      highlightSegment: primaryHighlight,
      usedFallback: false,
    });
  } catch (error) {
    console.error('Vercel Gemini Coach Step error:', error);
    res.status(200).json(buildFallbackResponse(draft, hintLevel, body.mode));
  }
}
