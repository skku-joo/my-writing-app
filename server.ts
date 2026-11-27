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

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

interface CoachRequestBody {
  mode: 'analyze' | 'verify';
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
    if (results.length >= 5) break;
  }

  return results;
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
  const topicTitle = typeof body.topicTitle === 'string' ? body.topicTitle.slice(0, 120) : 'Free Topic';

  if (!ai) {
    console.warn('GEMINI_API_KEY is not configured; returning fallback coach hint.');
    res.json(buildFallbackFeedback(draft, hintLevel, body.mode));
    return;
  }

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
      res.json({
        ...parsed,
        errors,
        highlightSegment: primaryHighlight,
        usedFallback: false,
      });
      return;
    }

    // mode === 'verify'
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
    res.json({
      ...parsed,
      errors,
      highlightSegment: primaryHighlight,
      usedFallback: false,
    });
  } catch (error) {
    console.error('Gemini Coach Step error:', error);
    res.json(buildFallbackFeedback(draft, hintLevel, body.mode));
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
