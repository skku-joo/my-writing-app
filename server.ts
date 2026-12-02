import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { detectPII } from './src/utils/piiGuard.ts';
import { buildFallbackFeedback } from './src/utils/fallbackCoach.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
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
  previousHighlight?: string;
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

interface RawErrorItem {
  segment?: string;
  category?: 'meaning' | 'missing' | 'grammar' | 'spelling';
  noteEn?: string;
  noteKo?: string;
  questionEn?: string;
  questionKo?: string;
}

function ensureExactHighlight(text: string, candidate: string | undefined): string {
  const cleanText = text.trim();
  if (!cleanText) return '';
  if (candidate && candidate.trim() && cleanText.includes(candidate.trim())) {
    return candidate.trim();
  }
  const sentences = cleanText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return sentences[0] || cleanText.slice(0, 80);
}

const CATEGORY_PRIORITY: Record<string, number> = {
  grammar: 0,
  meaning: 1,
  missing: 2,
  spelling: 3,
};

function sanitizeErrors(text: string, rawErrors: unknown): RawErrorItem[] {
  if (!Array.isArray(rawErrors)) return [];
  const cleanText = text.trim();
  const validCategories = new Set(['meaning', 'missing', 'grammar', 'spelling']);
  const results: RawErrorItem[] = [];
  const seenSegments = new Set<string>();

  for (const item of rawErrors) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as RawErrorItem;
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
    (a, b) =>
      (CATEGORY_PRIORITY[a.category ?? 'grammar'] ?? 9) -
      (CATEGORY_PRIORITY[b.category ?? 'grammar'] ?? 9)
  );

  return results.slice(0, 6);
}

function mergeDeterministicErrorsIfNeeded(
  draft: string,
  geminiErrors: RawErrorItem[],
  hintLevel: number,
  topicId?: string
): RawErrorItem[] {
  const fallback = buildFallbackFeedback(draft, hintLevel, 'analyze', topicId);
  const merged = [...geminiErrors];
  const existingSegs = merged.map((e) => (e.segment || '').toLowerCase());

  for (const fbErr of fallback.errors) {
    if (merged.length >= 6) break;
    // Always merge missed grammar errors; also fill spelling if Gemini returned zero errors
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
    (a, b) =>
      (CATEGORY_PRIORITY[a.category ?? 'grammar'] ?? 9) -
      (CATEGORY_PRIORITY[b.category ?? 'grammar'] ?? 9)
  );
  return merged.slice(0, 6);
}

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

async function handleCoachRequest(req: Request, res: Response): Promise<void> {
  const body = req.body as CoachRequestBody;

  if (!body || (body.mode !== 'analyze' && body.mode !== 'verify')) {
    res.status(400).json({ error: 'Invalid mode. Expected analyze or verify.' });
    return;
  }

  const draft = typeof body.draft === 'string' ? body.draft.trim() : '';
  if (!draft || draft.length > 3000) {
    res.status(400).json({ error: 'Draft text must be between 1 and 3000 characters.' });
    return;
  }

  // Defense-in-depth PII check: never send personal info to Gemini
  const piiCheck = detectPII(draft);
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
  const ai = getGenAIClient();

  if (!ai) {
    console.warn('GEMINI_API_KEY is not configured; returning fallback coach hint.');
    res.json(buildFallbackFeedback(draft, hintLevel, body.mode, topicId, previousDraft));
    return;
  }

  try {
    if (body.mode === 'analyze') {
      const prompt = `Topic: ${topicTitle}
Student Scaffolding Level: ${level}
Current Hint Tier: ${hintLevel} (1=locate & ask, 2=explain concept via simpler question, 3=also give a DIFFERENT example sentence on the same topic "${topicTitle}" showing the same grammar/writing pattern)
Student's Draft:
"""
${draft}
"""

Find ALL sentence/grammar/spelling/meaning/missing-part errors in the student's draft at once (grammar errors FIRST) and list each one in "errors" with an exact verbatim "segment" from the draft.
Always populate non-empty "patternExampleEn" and "patternExampleKo" with a DIFFERENT example sentence that strictly matches the topic "${topicTitle}" and shows the same pattern without copying or spoiling the student's sentence.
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
      const rawSanitized = sanitizeErrors(draft, parsed.errors);
      const errors = mergeDeterministicErrorsIfNeeded(draft, rawSanitized, hintLevel, topicId);
      const primaryHighlight = errors[0]?.segment || ensureExactHighlight(draft, parsed.highlightSegment);
      const topicFallback = buildFallbackFeedback(draft, hintLevel, 'analyze', topicId);
      const patternExampleEn =
        typeof parsed.patternExampleEn === 'string' && parsed.patternExampleEn.trim()
          ? parsed.patternExampleEn.trim()
          : topicFallback.patternExampleEn;
      const patternExampleKo =
        typeof parsed.patternExampleKo === 'string' && parsed.patternExampleKo.trim()
          ? parsed.patternExampleKo.trim()
          : topicFallback.patternExampleKo;
      res.json({
        ...parsed,
        errors,
        highlightSegment: primaryHighlight,
        patternExampleEn,
        patternExampleKo,
        usedFallback: false,
      });
      return;
    }

    // mode === 'verify'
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
- If errors still remain in the revised draft: set resolved=false, list ALL remaining errors in "errors" (grammar errors FIRST) with exact verbatim "segment" strings, and provide the next Hint Tier (${hintLevel}) guidance: Praise + summary Fix + Question + a DIFFERENT non-empty patternExampleEn/patternExampleKo that strictly matches the topic "${topicTitle}", still NEVER showing the corrected sentence.`;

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
    const topicFallback = buildFallbackFeedback(draft, hintLevel, 'verify', topicId, previousDraft);
    const patternExampleEn =
      typeof parsed.patternExampleEn === 'string' && parsed.patternExampleEn.trim()
        ? parsed.patternExampleEn.trim()
        : topicFallback.patternExampleEn;
    const patternExampleKo =
      typeof parsed.patternExampleKo === 'string' && parsed.patternExampleKo.trim()
        ? parsed.patternExampleKo.trim()
        : topicFallback.patternExampleKo;
    res.json({
      ...parsed,
      errors,
      highlightSegment: primaryHighlight,
      patternExampleEn,
      patternExampleKo,
      usedFallback: false,
    });
  } catch (error) {
    console.error('Gemini Coach Step error:', error);
    res.json(buildFallbackFeedback(draft, hintLevel, body.mode, topicId, previousDraft));
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/coach', handleCoachRequest);

  const distPath = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' || fs.existsSync(distPath);

  if (isProd && process.env.NODE_ENV === 'production') {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Writewise! server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
