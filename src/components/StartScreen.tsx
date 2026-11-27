import type { User } from 'firebase/auth';
import { ArrowRight, Check, Lock, ShieldAlert } from 'lucide-react';
import type { TopicItem, WritingLevel } from '../types/writewise';

interface StartScreenProps {
  topics: TopicItem[];
  selectedTopicId: string;
  level: WritingLevel;
  user: User | null;
  hasSavedDraft: boolean;
  onSelectTopic: (topicId: string) => void;
  onSelectLevel: (level: WritingLevel) => void;
  onSignIn: () => void;
  onStart: () => void;
  onResumeDraft: () => void;
}

const LEVEL_OPTIONS: { level: WritingLevel; title: string; detail: string }[] = [
  { level: 1, title: '레벨 1 · 문장 틀', detail: '빈칸 문장 틀을 보고 채워요' },
  { level: 2, title: '레벨 2 · 핵심어 힌트', detail: '핵심 단어를 보고 스스로 써요' },
  { level: 3, title: '레벨 3 · 자유 작문', detail: '도움 없이 자유롭게 써요' },
];

export function StartScreen({
  topics,
  selectedTopicId,
  level,
  user,
  hasSavedDraft,
  onSelectTopic,
  onSelectLevel,
  onSignIn,
  onStart,
  onResumeDraft,
}: StartScreenProps) {
  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">
      {/* Hero Section */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 flex flex-col md:flex-row items-center gap-6">
        <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
          <img
            src="/src/assets/images/coach_step_avatar_1795744417080.jpg"
            alt="Writewise 영어 쓰기 코치 스텝"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>

        <div className="flex-1 text-center md:text-left space-y-2.5">
          <p className="text-xs font-semibold text-teal-800 tracking-wide">
            중학교 1학년 · CEFR A2 · 5단계 과정 중심 글쓰기
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 text-balance">
            스스로 생각하고 고쳐 쓰는 영어 글쓰기, Writewise!
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
            학생은 글을 쓰고, AI 코치 스텝은 질문 하나를 하고, 학생은 글을 스스로 수정합니다.
          </p>
        </div>

        {!user && (
          <div className="w-full md:w-auto shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              className="w-full md:w-auto min-h-[48px] px-5 py-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 active:bg-slate-100 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <span>Google로 로그인</span>
            </button>
          </div>
        )}
      </section>

      {/* Start Screen Privacy Warning (Required by Spec) */}
      <section
        aria-label="개인정보 보호 안내"
        className="bg-amber-50/80 border border-amber-200 rounded-xl px-4 py-3.5 flex items-start gap-3"
      >
        <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-amber-950 leading-relaxed">
          <span className="font-semibold">개인정보 보호 안내:</span> 실명(이름), 학교 이름, 전화번호, 집 주소가 포함된 글은 AI로 전송되지 않습니다. 친구나 가족을 쓸 때는{' '}
          <span className="font-medium">my friend</span>, <span className="font-medium">my sister</span>처럼 일반적인 표현을 사용해 주세요.
        </div>
      </section>

      {/* Resume Draft Banner if student has an active in-progress text */}
      {hasSavedDraft && (
        <section className="bg-teal-50/80 border border-teal-200 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-teal-950 font-medium">
            이전에 작성하던 글이 안전하게 남아 있습니다. 이어서 쓸까요?
          </p>
          <button
            type="button"
            onClick={onResumeDraft}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            작성하던 글 이어쓰기
          </button>
        </section>
      )}

      {/* Two-Column Main Workspace Selection: Topic Cards + Level & Start */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Topic Cards (2 columns on desktop) */}
        <section className="lg:col-span-2 space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900">1. 오늘의 주제 고르기</h2>
            <span className="text-xs text-slate-500">약 5문장 · 접속사 활용</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {topics.map((topic) => {
              const selected = topic.id === selectedTopicId;
              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => onSelectTopic(topic.id)}
                  aria-pressed={selected}
                  className={`text-left p-4 sm:p-5 rounded-2xl border transition-all min-h-[112px] flex flex-col justify-between gap-2 focus-visible:outline-2 focus-visible:outline-teal-700 ${
                    selected
                      ? 'bg-teal-50/60 border-teal-700 ring-1 ring-teal-700'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-slate-500">{topic.titleEn}</div>
                      <div className="text-base font-bold text-slate-900 mt-0.5">{topic.titleKo}</div>
                    </div>
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                        selected ? 'bg-teal-700 text-white' : 'bg-slate-100 text-transparent'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {topic.descriptionKo}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Level Selector + Start Action */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">2. 나의 글쓰기 레벨</h2>
            <p className="text-xs text-slate-500 mt-1">
              수정 결과에 따라 레벨이 자동으로 올라가거나 내려가요.
            </p>
          </div>

          <div className="space-y-2" role="radiogroup" aria-label="글쓰기 레벨 선택">
            {LEVEL_OPTIONS.map((opt) => {
              const active = level === opt.level;
              return (
                <button
                  key={opt.level}
                  type="button"
                  onClick={() => onSelectLevel(opt.level)}
                  aria-pressed={active}
                  className={`w-full text-left px-3.5 py-3 rounded-xl border transition-colors min-h-[52px] flex items-center justify-between gap-3 ${
                    active
                      ? 'bg-[#162622] border-[#162622] text-white'
                      : 'bg-[#F7FAF8] border-slate-200 text-slate-800 hover:bg-[#EEF4F0]'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">{opt.title}</div>
                    <div className={`text-xs mt-0.5 ${active ? 'text-teal-100/80' : 'text-slate-500'}`}>
                      {opt.detail}
                    </div>
                  </div>
                  {active && <Check className="w-4 h-4 shrink-0" />}
                </button>
              );
            })}
          </div>

          <div className="pt-2 space-y-3">
            <button
              type="button"
              onClick={onStart}
              className="w-full min-h-[52px] px-6 py-3.5 rounded-xl bg-teal-700 text-white text-base font-bold hover:bg-teal-800 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
            >
              <span>글쓰기 시작</span>
              <ArrowRight className="w-5 h-5" />
            </button>

            <div className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
              <Lock className="w-3.5 h-3.5" />
              <span>
                {user
                  ? `${user.displayName || user.email} 계정으로 기록 저장 가능`
                  : '마지막 5단계에서 Google 로그인 후 저장할 수 있어요'}
              </span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
