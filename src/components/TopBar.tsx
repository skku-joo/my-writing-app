import type { User } from 'firebase/auth';
import { Home, LogIn, LogOut } from 'lucide-react';
import type { AppView, WritingLevel, WritingStep } from '../types/writewise';

interface TopBarProps {
  activeView: AppView;
  step: WritingStep;
  level: WritingLevel;
  user: User | null;
  isTeacher: boolean;
  onGoHome: () => void;
  onSelectView: (view: AppView) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onJumpStep?: (targetStep: WritingStep) => void;
}

const STEP_LABELS: { step: WritingStep; label: string }[] = [
  { step: 1, label: '계획' },
  { step: 2, label: '초안' },
  { step: 3, label: '힌트' },
  { step: 4, label: '수정' },
  { step: 5, label: '완료' },
];

export function TopBar({
  activeView,
  step,
  level,
  user,
  isTeacher,
  onGoHome,
  onSelectView,
  onSignIn,
  onSignOut,
}: TopBarProps) {
  const isInWritingSteps = activeView === 'write' && step >= 1;

  if (isInWritingSteps) {
    return (
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Home button */}
          <button
            type="button"
            onClick={onGoHome}
            aria-label="홈으로 돌아가기"
            className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl text-slate-700 hover:bg-slate-100 active:bg-slate-200 transition-colors flex items-center gap-1.5 text-sm font-medium whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-700"
          >
            <Home className="w-4 h-4" />
            <span className="hidden sm:inline">홈</span>
          </button>

          {/* Center: Step Bar (1~5) */}
          <nav aria-label="글쓰기 단계" className="flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar">
            {STEP_LABELS.map((item, idx) => {
              const isCurrent = step === item.step;
              const isDone = step > item.step;
              return (
                <div key={item.step} className="flex items-center gap-1 sm:gap-2 shrink-0">
                  <div
                    className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      isCurrent
                        ? 'bg-teal-700 text-white font-semibold'
                        : isDone
                          ? 'bg-teal-50 text-teal-800'
                          : 'text-slate-400'
                    }`}
                  >
                    <span className="tabular-nums">{item.step}</span>
                    <span className={isCurrent ? 'inline' : 'hidden sm:inline'}>
                      {item.label}
                    </span>
                  </div>
                  {idx < STEP_LABELS.length - 1 && (
                    <span aria-hidden="true" className="text-slate-300 text-xs">
                      /
                    </span>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Right: Level indicator */}
          <div
            aria-label={`현재 수준 레벨 ${level}`}
            className="px-2.5 py-1.5 rounded-lg bg-[#EAF0EC] text-slate-800 text-xs font-semibold tabular-nums whitespace-nowrap shrink-0"
          >
            레벨 {level}
          </div>
        </div>
      </header>
    );
  }

  // Standard 3-zone header for Start (S1), My History, and Teacher View
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectView('write')}
          className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-700 rounded"
        >
          Writewise!
        </button>

        {/* Zone 2: Concise single-line nav links */}
        <nav aria-label="주 메뉴" className="flex items-center gap-4 sm:gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => onSelectView('write')}
            className={`min-h-[44px] px-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
              activeView === 'write'
                ? 'border-teal-700 text-teal-800 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            글쓰기
          </button>
          <button
            type="button"
            onClick={() => onSelectView('history')}
            className={`min-h-[44px] px-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
              activeView === 'history'
                ? 'border-teal-700 text-teal-800 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            내 기록
          </button>
          {isTeacher && (
            <button
              type="button"
              onClick={() => onSelectView('teacher')}
              className={`min-h-[44px] px-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                activeView === 'teacher'
                  ? 'border-teal-700 text-teal-800 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              교사 보기
            </button>
          )}
        </nav>

        {/* Zone 3: Single primary auth action */}
        <div className="flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title={user.email ?? undefined}
            >
              <span className="max-w-[84px] sm:max-w-[140px] truncate">
                {user.displayName || '내 계정'}
              </span>
              <LogOut className="w-3.5 h-3.5 text-slate-500" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#162622] text-white text-xs font-semibold hover:bg-[#1e352f] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Google 로그인</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
