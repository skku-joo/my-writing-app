import { useState, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  Languages,
  Loader2,
  Save,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { CONJUNCTIONS } from '../data/topics';
import type {
  CoachFeedback,
  PlanNotes,
  TopicItem,
  WritingLevel,
  WritingStep,
} from '../types/writewise';
import type { PIIDetectionResult } from '../utils/piiGuard';

interface WritingFlowScreensProps {
  step: WritingStep;
  topic: TopicItem;
  level: WritingLevel;
  plan: PlanNotes;
  initialDraft: string;
  currentText: string;
  hintLevel: 1 | 2 | 3;
  hintsUsed: number;
  feedback: CoachFeedback | null;
  revisionNotResolvedYet: boolean;
  levelChangeMessage: string | null;
  memo: string;
  piiError: PIIDetectionResult | null;
  isCheckingCoach: boolean;
  isSaving: boolean;
  isSaved: boolean;
  saveError: string | null;
  user: User | null;
  onUpdatePlan: (field: keyof PlanNotes, value: string) => void;
  onUpdateText: (value: string) => void;
  onUpdateMemo: (value: string) => void;
  onApplyFrame: () => void;
  onBack: () => void;
  onNext: () => void;
  onUnlockMoreHint: () => void;
  onSkipToComplete: () => void;
  onSaveRecord: () => void;
  onStartNewSession: () => void;
}

function countWordsAndSentences(text: string): { words: number; sentences: number } {
  const trimmed = text.trim();
  if (!trimmed) return { words: 0, sentences: 0 };
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  const sentences = trimmed
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter(Boolean).length;
  return { words, sentences };
}

const CATEGORY_LABEL_KO: Record<string, string> = {
  meaning: '의미',
  missing: '빠진 부분',
  grammar: '문법',
  spelling: '철자',
};

function HighlightedText({
  text,
  highlight,
  errors,
}: {
  text: string;
  highlight: string;
  errors?: { segment: string }[];
}) {
  const segments =
    errors && errors.length > 0
      ? errors.map((e) => e.segment).filter(Boolean)
      : highlight
        ? [highlight]
        : [];

  if (segments.length === 0) {
    return <p className="text-base leading-relaxed text-slate-800 whitespace-pre-wrap">{text}</p>;
  }

  // Locate non-overlapping matches in appearance order (word-boundary aware for alphanumeric tokens)
  const matches: { start: number; end: number; num: number }[] = [];
  segments.forEach((seg, idx) => {
    const startsWithWord = /^[A-Za-z0-9]/.test(seg);
    const endsWithWord = /[A-Za-z0-9]$/.test(seg);
    const escaped = seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(
      `${startsWithWord ? '\\b' : ''}${escaped}${endsWithWord ? '\\b' : ''}`,
      'g'
    );

    let foundMatch: RegExpExecArray | null;
    let matched = false;
    while ((foundMatch = pattern.exec(text)) !== null) {
      const found = foundMatch.index;
      const end = found + foundMatch[0].length;
      const overlaps = matches.some((m) => !(end <= m.start || found >= m.end));
      if (!overlaps) {
        matches.push({ start: found, end, num: idx + 1 });
        matched = true;
        break;
      }
    }

    if (!matched) {
      let searchFrom = 0;
      while (searchFrom < text.length) {
        const found = text.indexOf(seg, searchFrom);
        if (found === -1) break;
        const end = found + seg.length;
        const overlaps = matches.some((m) => !(end <= m.start || found >= m.end));
        if (!overlaps) {
          matches.push({ start: found, end, num: idx + 1 });
          break;
        }
        searchFrom = found + 1;
      }
    }
  });

  if (matches.length === 0) {
    return <p className="text-base leading-relaxed text-slate-800 whitespace-pre-wrap">{text}</p>;
  }

  matches.sort((a, b) => a.start - b.start);

  const nodes: ReactNode[] = [];
  let cursor = 0;

  matches.forEach((m, i) => {
    if (m.start > cursor) {
      nodes.push(<span key={`plain-${i}`}>{text.slice(cursor, m.start)}</span>);
    }
    nodes.push(
      <mark
        key={`err-${i}`}
        className="bg-amber-200/85 text-amber-950 px-1 py-0.5 rounded font-medium inline"
      >
        <span className="inline-flex items-center justify-center text-[11px] font-bold bg-amber-800 text-white rounded px-1 mr-1 tabular-nums align-baseline">
          {m.num}
        </span>
        {text.slice(m.start, m.end)}
      </mark>
    );
    cursor = m.end;
  });

  if (cursor < text.length) {
    nodes.push(<span key="plain-tail">{text.slice(cursor)}</span>);
  }

  return <p className="text-base leading-relaxed text-slate-800 whitespace-pre-wrap">{nodes}</p>;
}

function PIIWarningBanner({ piiError }: { piiError: PIIDetectionResult }) {
  return (
    <div
      role="alert"
      className="bg-red-50 border border-red-200 rounded-2xl p-4 sm:p-5 space-y-2 text-red-950"
    >
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
        <div className="space-y-1.5 text-sm leading-relaxed">
          <div className="font-bold">개인정보가 포함되어 있어요!</div>
          <p>
            친구의 실명, 학교 이름, 전화번호, 집 주소는 개인정보이므로 AI에게 보내거나 온라인에 올리지 않는 것이 안전해요.
          </p>
          <p className="text-xs text-red-800">
            감지된 항목: <span className="font-semibold">{piiError.reasons.join(', ')}</span> — 실명 대신{' '}
            <span className="font-semibold">my friend</span> 같은 일반적인 표현을 쓰고, 전화번호나 주소는 삭제한 뒤 다시 눌러 주세요.
          </p>
        </div>
      </div>
    </div>
  );
}

export function WritingFlowScreens({
  step,
  topic,
  level,
  plan,
  initialDraft,
  currentText,
  hintLevel,
  hintsUsed,
  feedback,
  revisionNotResolvedYet,
  levelChangeMessage,
  memo,
  piiError,
  isCheckingCoach,
  isSaving,
  isSaved,
  saveError,
  user,
  onUpdatePlan,
  onUpdateText,
  onUpdateMemo,
  onApplyFrame,
  onBack,
  onNext,
  onUnlockMoreHint,
  onSkipToComplete,
  onSaveRecord,
  onStartNewSession,
}: WritingFlowScreensProps) {
  const [showKoreanHelp, setShowKoreanHelp] = useState(false);
  const [showPlanRef, setShowPlanRef] = useState(false);
  const [showSample, setShowSample] = useState(false);

  const counts = countWordsAndSentences(currentText);
  const nextLabel =
    step === 2
      ? '코치에게 확인받기'
      : step === 4
        ? '수정한 글 확인받기'
        : '다음';

  return (
    <div className="min-h-[calc(100vh-3.5rem)] flex flex-col">
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-8 pb-24 space-y-5">
        {/* Step Title Header */}
        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-500">
            {topic.titleEn} · {topic.titleKo}
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            {step === 1 && '1단계 · 생각 모으기 (계획)'}
            {step === 2 && '2단계 · 영어 초안 쓰기'}
            {step === 3 && '3단계 · 코치 스텝의 힌트'}
            {step === 4 && '4단계 · 스스로 다시 쓰기'}
            {step === 5 && '5단계 · 마무리 및 비교'}
          </h1>
        </div>

        {/* S2: Step 1 — Plan */}
        {step === 1 && (
          <div className="space-y-5">
            <p className="text-sm text-slate-600">
              영어로 쓰기 전에 먼저 4가지 질문에 짧게 답해 보세요. (한국어나 쉬운 영어 단어 모두 괜찮아요!)
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <span className="text-sm font-semibold text-slate-900">1. 어디에서? (Where?)</span>
                <input
                  type="text"
                  value={plan.where}
                  onChange={(e) => onUpdatePlan('where', e.target.value)}
                  placeholder="예: at the shopping mall / 영화관"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-[#F7FAF8] text-base text-slate-900 focus:bg-white focus:border-teal-700 focus:outline-none"
                />
              </label>

              <label className="block bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <span className="text-sm font-semibold text-slate-900">2. 누구와 함께? (Who with?)</span>
                <input
                  type="text"
                  value={plan.who}
                  onChange={(e) => onUpdatePlan('who', e.target.value)}
                  placeholder="예: with my friend / 가족 (실명 쓰지 않기)"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-[#F7FAF8] text-base text-slate-900 focus:bg-white focus:border-teal-700 focus:outline-none"
                />
              </label>

              <label className="block bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <span className="text-sm font-semibold text-slate-900">3. 무엇을 했는가? (What did you do?)</span>
                <input
                  type="text"
                  value={plan.what}
                  onChange={(e) => onUpdatePlan('what', e.target.value)}
                  placeholder="예: watched a movie, ate pizza"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-[#F7FAF8] text-base text-slate-900 focus:bg-white focus:border-teal-700 focus:outline-none"
                />
              </label>

              <label className="block bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <span className="text-sm font-semibold text-slate-900">4. 어땠는가? (How / Why?)</span>
                <input
                  type="text"
                  value={plan.feeling}
                  onChange={(e) => onUpdatePlan('feeling', e.target.value)}
                  placeholder="예: fun, happy because..."
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-[#F7FAF8] text-base text-slate-900 focus:bg-white focus:border-teal-700 focus:outline-none"
                />
              </label>
            </div>

            <div className="bg-[#EAF0EC]/80 border border-slate-200 rounded-2xl p-4 space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                도움이 되는 접속사 (글을 연결할 때 써 보세요)
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
                {CONJUNCTIONS.map((c) => (
                  <span key={c.word}>
                    <strong className="text-teal-800">{c.word}</strong> ({c.meaningKo})
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* S3: Step 2 — Draft */}
        {step === 2 && (
          <div className="space-y-4">
            {/* Scaffolding Support Box based on Level */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-teal-800">
                  레벨 {level} 맞춤 도우미
                </span>
                {(plan.where || plan.who || plan.what || plan.feeling) && (
                  <button
                    type="button"
                    onClick={() => setShowPlanRef((v) => !v)}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
                  >
                    {showPlanRef ? '내 계획 숨기기' : '1단계 계획 보기'}
                  </button>
                )}
              </div>

              {level === 1 && (
                <div className="space-y-2.5">
                  <p className="text-xs sm:text-sm text-slate-600">
                    아래 문장 틀의 빈칸(___)을 내 이야기로 채워 보세요.
                  </p>
                  <p className="text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-xl p-3 leading-relaxed">
                    {topic.level1Frame}
                  </p>
                  <button
                    type="button"
                    onClick={onApplyFrame}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#162622] text-white text-xs font-semibold hover:bg-[#1e352f] transition-colors"
                  >
                    쓰기 상자에 문장 틀 채우기
                  </button>
                </div>
              )}

              {level === 2 && (
                <div className="space-y-1.5">
                  <p className="text-xs sm:text-sm text-slate-600">
                    다음 핵심어 힌트를 참고해서 약 5문장의 영어로 써 보세요.
                  </p>
                  <div className="text-sm font-medium text-slate-800">
                    힌트: {topic.level2Keywords.join(' · ')}
                  </div>
                </div>
              )}

              {level === 3 && (
                <p className="text-sm text-slate-700 leading-relaxed">
                  {topic.level3PromptKo}
                </p>
              )}

              {showPlanRef && (
                <div className="pt-2 border-t border-slate-200 text-xs text-slate-600 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <div>어디: {plan.where || '-'}</div>
                  <div>누구: {plan.who || '-'}</div>
                  <div>무엇: {plan.what || '-'}</div>
                  <div>느낌: {plan.feeling || '-'}</div>
                </div>
              )}
            </section>

            {piiError && <PIIWarningBanner piiError={piiError} />}

            {/* Draft Writing Box */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="draft-editor" className="text-sm font-semibold text-slate-900">
                  영어 초안 쓰기
                </label>
                <span className="text-xs text-slate-500 tabular-nums">
                  {counts.words} 단어 · {counts.sentences} 문장 · 권장 5문장
                </span>
              </div>
              <textarea
                id="draft-editor"
                rows={7}
                maxLength={3000}
                value={currentText}
                onChange={(e) => onUpdateText(e.target.value)}
                placeholder="Write about 5 sentences in English here..."
                className="w-full p-3.5 rounded-xl border border-slate-200 bg-[#F7FAF8] text-base leading-relaxed text-slate-900 focus:bg-white focus:border-teal-700 focus:outline-none resize-y"
              />
              <p className="text-xs text-slate-500">
                실명, 학교 이름, 전화번호, 집 주소는 쓰지 마세요.
              </p>
            </section>
          </div>
        )}

        {/* S4: Step 3 — Hint (Coach Step) */}
        {step === 3 && feedback && (
          <div className="space-y-4">
            {/* Highlighted Text Display */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-semibold text-slate-700">
                  내가 쓴 글 (표시된 오류 {feedback.errors?.length || 1}곳을 한눈에 확인해요)
                </span>
                <span className="tabular-nums">힌트 {hintLevel} / 3</span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <HighlightedText
                  text={currentText}
                  highlight={feedback.highlightSegment}
                  errors={feedback.errors}
                />
              </div>
            </section>

            {/* Coach Step Feedback Card */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src="/src/assets/images/coach_step_avatar_1795744417080.jpg"
                    alt="코치 스텝"
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-slate-200 shrink-0"
                  />
                  <div>
                    <div className="text-sm font-bold text-slate-900">코치 스텝 (Coach Step)</div>
                    <div className="text-xs text-slate-500">칭찬 · 문장 오류 한눈에 보기 · 질문</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowKoreanHelp((v) => !v)}
                  aria-pressed={showKoreanHelp}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    showKoreanHelp
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Languages className="w-4 h-4" />
                  <span>한국어 도움말</span>
                </button>
              </div>

              {/* 1. Praise -> 2. All Marked Errors -> 3. Question */}
              <div className="space-y-3 text-sm sm:text-base">
                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                  <div className="text-xs font-bold text-emerald-800">1. 잘한 점 (Praise)</div>
                  <p className="text-slate-900 font-medium">{feedback.praiseEn}</p>
                  {showKoreanHelp && (
                    <p className="text-xs sm:text-sm text-emerald-900 pt-1">{feedback.praiseKo}</p>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
                  <div className="text-xs font-bold text-amber-900">
                    2. 고쳐 볼 오류 한눈에 보기 ({feedback.errors?.length || 1}곳)
                  </div>

                  {feedback.errors && feedback.errors.length > 0 ? (
                    <div className="space-y-2.5">
                      {feedback.errors.map((err, idx) => (
                        <div
                          key={`${err.segment}-${idx}`}
                          className="p-3 rounded-xl bg-white border border-amber-200/80 space-y-1"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-amber-800 text-white font-bold tabular-nums">
                              {idx + 1}
                            </span>
                            <span className="font-semibold text-amber-900">
                              {CATEGORY_LABEL_KO[err.category] || '문법'}
                            </span>
                            <span className="text-slate-500 truncate max-w-full">
                              “{err.segment}”
                            </span>
                          </div>
                          <p className="text-sm text-slate-900 font-medium">{err.noteEn}</p>
                          <p className="text-sm text-teal-900 font-semibold">{err.questionEn}</p>
                          {showKoreanHelp && (
                            <div className="text-xs text-slate-700 pt-1 space-y-0.5 border-t border-slate-100">
                              <p>{err.noteKo}</p>
                              <p className="text-teal-900">{err.questionKo}</p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <>
                      <p className="text-slate-900 font-medium">{feedback.fixEn}</p>
                      {showKoreanHelp && (
                        <p className="text-xs sm:text-sm text-amber-950 pt-1">{feedback.fixKo}</p>
                      )}
                    </>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200 space-y-1">
                  <div className="text-xs font-bold text-teal-900">3. 생각 질문 (Question)</div>
                  <p className="text-slate-900 font-semibold">{feedback.questionEn}</p>
                  {showKoreanHelp && (
                    <p className="text-xs sm:text-sm text-teal-950 pt-1">{feedback.questionKo}</p>
                  )}
                </div>

                {/* Hint 3: Different sentence pattern example */}
                {hintLevel >= 3 && feedback.patternExampleEn && (
                  <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 space-y-1">
                    <div className="text-xs font-bold text-slate-700">
                      힌트 3 · 다른 문장 패턴 예시 (참고용)
                    </div>
                    <p className="text-slate-900 font-medium">{feedback.patternExampleEn}</p>
                    {showKoreanHelp && (
                      <p className="text-xs sm:text-sm text-slate-700 pt-1">{feedback.patternExampleKo}</p>
                    )}
                  </div>
                )}

                {feedback.isUncertain && (
                  <p className="text-xs text-slate-600">
                    코치 스텝 안내: 정확한 단어 철자나 표현은 영한 사전이나 영어 교과서에서도 함께 확인해 보세요.
                  </p>
                )}
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  AI도 틀릴 수 있습니다. · 모범 답안은 마지막 5단계에서 볼 수 있어요.
                </p>
                {hintLevel < 3 && (
                  <button
                    type="button"
                    onClick={onUnlockMoreHint}
                    disabled={isCheckingCoach}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <HelpCircle className="w-4 h-4" />
                    <span>힌트 더 보기 ({hintLevel + 1}/3)</span>
                  </button>
                )}
              </div>
            </section>
          </div>
        )}

        {/* S5: Step 4 — Rewrite */}
        {step === 4 && (
          <div className="space-y-4">
            {/* Persistent Highlight & Question Reminder (No corrected sentence!) */}
            {feedback && (
              <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">
                    고쳐 볼 부분 & 코치의 질문
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowKoreanHelp((v) => !v)}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    <span>한국어 도움말</span>
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm">
                  <HighlightedText
                    text={currentText}
                    highlight={feedback.highlightSegment}
                    errors={feedback.errors}
                  />
                </div>

                {feedback.errors && feedback.errors.length > 0 ? (
                  <div className="space-y-2">
                    {feedback.errors.map((err, idx) => (
                      <div
                        key={`rewrite-err-${idx}`}
                        className="text-xs sm:text-sm bg-teal-50/70 border border-teal-200 rounded-xl px-3.5 py-2.5 space-y-0.5"
                      >
                        <div className="font-bold text-teal-950 flex items-center gap-1.5">
                          <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-amber-800 text-white text-[11px] tabular-nums">
                            {idx + 1}
                          </span>
                          <span>{err.noteEn}</span>
                        </div>
                        <p className="font-semibold text-teal-900">{err.questionEn}</p>
                        {showKoreanHelp && (
                          <p className="text-xs text-teal-800">
                            {err.noteKo} — {err.questionKo}
                          </p>
                        )}
                      </div>
                    ))}
                    {hintLevel >= 3 && feedback.patternExampleEn && (
                      <p className="text-xs font-medium text-slate-700 px-1">
                        다른 문장 예시: {feedback.patternExampleEn}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="text-sm font-semibold text-teal-900 bg-teal-50/70 border border-teal-200 rounded-xl px-3.5 py-2.5 space-y-1">
                    <p>{feedback.questionEn}</p>
                    {showKoreanHelp && <p className="text-xs font-normal text-teal-800">{feedback.questionKo}</p>}
                    {hintLevel >= 3 && feedback.patternExampleEn && (
                      <p className="text-xs font-medium text-slate-700 pt-1">
                        다른 문장 예시: {feedback.patternExampleEn}
                      </p>
                    )}
                  </div>
                )}

                {revisionNotResolvedYet && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950 space-y-1">
                    <p className="font-semibold">
                      아직 해결되지 않은 부분이 있어요. 괜찮아요! 표시된 번호를 보고 다시 고쳐 보세요.
                    </p>
                    <p>{feedback.fixEn}</p>
                    {showKoreanHelp && <p className="text-xs text-amber-900">{feedback.fixKo}</p>}
                  </div>
                )}

                <p className="text-xs text-slate-500">AI도 틀릴 수 있습니다.</p>
              </section>
            )}

            {piiError && <PIIWarningBanner piiError={piiError} />}

            {/* Rewrite Textarea */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="rewrite-editor" className="text-sm font-semibold text-slate-900">
                  직접 고쳐 쓰기 (모범 답안은 마지막 단계에 열려요)
                </label>
                <span className="text-xs text-slate-500 tabular-nums">
                  {counts.words} 단어 · {counts.sentences} 문장
                </span>
              </div>
              <textarea
                id="rewrite-editor"
                rows={7}
                maxLength={3000}
                value={currentText}
                onChange={(e) => onUpdateText(e.target.value)}
                className="w-full p-3.5 rounded-xl border border-slate-200 bg-[#F7FAF8] text-base leading-relaxed text-slate-900 focus:bg-white focus:border-teal-700 focus:outline-none resize-y"
              />
              {revisionNotResolvedYet && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={onSkipToComplete}
                    className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-600 underline hover:text-slate-900"
                  >
                    이대로 5단계(완료)로 넘어가기
                  </button>
                </div>
              )}
            </section>
          </div>
        )}

        {/* S6: Step 5 — Complete */}
        {step === 5 && (
          <div className="space-y-5">
            {/* Completion / Level Update Banner */}
            <section className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 sm:p-5 space-y-2">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-base font-bold text-emerald-950">
                    {feedback?.resolved
                      ? feedback.celebrateKo || '문제 해결됨 → 스스로 글을 멋지게 고쳤어요!'
                      : '글쓰기 5단계를 모두 끝냈어요!'}
                  </div>
                  {feedback?.celebrateEn && (
                    <p className="text-sm text-emerald-900 font-medium">{feedback.celebrateEn}</p>
                  )}
                  {levelChangeMessage && (
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800 pt-1">
                      <Sparkles className="w-4 h-4" />
                      <span>{levelChangeMessage}</span>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Before & After Comparison */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2">
                <div className="text-xs font-bold text-slate-500">변경 전 (2단계 초안)</div>
                <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {initialDraft || currentText}
                </p>
              </div>
              <div className="bg-white border border-teal-200 rounded-2xl p-4 sm:p-5 space-y-2">
                <div className="text-xs font-bold text-teal-800">변경 후 (내가 고친 최종본)</div>
                <p className="text-sm sm:text-base text-slate-900 font-medium leading-relaxed whitespace-pre-wrap">
                  {currentText}
                </p>
              </div>
            </section>

            {/* Student Reflection Memo */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2.5">
              <label htmlFor="reflection-memo" className="block text-sm font-semibold text-slate-900">
                변경 내용 메모 — 어떤 부분을 어떻게 고쳤나요?
              </label>
              <textarea
                id="reflection-memo"
                rows={3}
                maxLength={1000}
                value={memo}
                onChange={(e) => onUpdateMemo(e.target.value)}
                placeholder="예: 지난 주말 이야기라서 is를 과거형 was로 고쳤어요."
                className="w-full p-3 rounded-xl border border-slate-200 bg-[#F7FAF8] text-base text-slate-900 focus:bg-white focus:border-teal-700 focus:outline-none"
              />
            </section>

            {/* Mandatory AI Help Summary & Sample Toggle (ONLY in Step 5!) */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-slate-700">
                <span className="font-semibold">
                  AI가 (힌트 {hintsUsed}회 및 레벨 {level})을 도왔습니다.
                </span>
                <span className="text-xs text-slate-500">AI도 틀릴 수 있습니다.</span>
              </div>

              {saveError && (
                <p role="alert" className="text-xs text-red-600 font-medium">
                  {saveError}
                </p>
              )}

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={onSaveRecord}
                  disabled={isSaving || isSaved}
                  className={`flex-1 min-h-[48px] px-5 py-3 rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2 ${
                    isSaved
                      ? 'bg-emerald-700 text-white'
                      : 'bg-teal-700 text-white hover:bg-teal-800'
                  }`}
                >
                  {isSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>
                    {isSaved
                      ? '내 기록에 저장 완료!'
                      : user
                        ? '저장'
                        : 'Google로 로그인하고 저장'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowSample((v) => !v)}
                  className="min-h-[48px] px-5 py-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors flex items-center justify-center gap-2"
                >
                  {showSample ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  <span>{showSample ? '샘플 닫기' : '샘플 보기'}</span>
                </button>
              </div>

              {showSample && (
                <div className="p-4 rounded-xl bg-[#F7FAF8] border border-slate-200 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <BookOpen className="w-4 h-4" />
                    <span>CEFR A2 샘플 문단 ({topic.titleKo})</span>
                  </div>
                  <p className="text-sm sm:text-base text-slate-900 leading-relaxed font-medium">
                    {topic.sampleParagraph}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {topic.sampleParagraphKo}
                  </p>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 flex justify-end">
                <button
                  type="button"
                  onClick={onStartNewSession}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-teal-800 hover:bg-teal-50 transition-colors"
                >
                  다른 주제로 새 글쓰기
                </button>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Bottom Prev / Next Bar (Large touch targets in thumb zone) */}
      <footer className="sticky bottom-0 z-20 bg-white/95 backdrop-blur-md border-t border-slate-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            disabled={isCheckingCoach}
            className="flex-1 sm:flex-none sm:min-w-[140px] min-h-[48px] px-5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-base font-semibold hover:bg-slate-50 active:bg-slate-100 transition-colors flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>이전</span>
          </button>

          {step < 5 ? (
            <button
              type="button"
              onClick={onNext}
              disabled={isCheckingCoach}
              className="flex-[2] sm:flex-none sm:min-w-[200px] min-h-[48px] px-6 py-2.5 rounded-xl bg-teal-700 text-white text-base font-bold hover:bg-teal-800 active:bg-teal-900 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
            >
              {isCheckingCoach ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>코치 확인 중...</span>
                </>
              ) : (
                <>
                  <span>{nextLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartNewSession}
              className="flex-[2] sm:flex-none sm:min-w-[200px] min-h-[48px] px-6 py-2.5 rounded-xl bg-[#162622] text-white text-base font-bold hover:bg-[#1e352f] transition-colors flex items-center justify-center gap-2"
            >
              <span>처음 화면으로</span>
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
