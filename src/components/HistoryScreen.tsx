import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { ChevronDown, ChevronUp, FileText, LogIn } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { WritingRecord } from '../types/writewise';

interface HistoryScreenProps {
  user: User | null;
  authReady: boolean;
  onSignIn: () => void;
  onStartWriting: () => void;
}

function sortByCreatedAtDesc(records: WritingRecord[]): WritingRecord[] {
  return [...records].sort((a, b) => {
    const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
    const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
    if (bSec !== aSec) return bSec - aSec;
    return b.dateLabel.localeCompare(a.dateLabel);
  });
}

export function HistoryScreen({
  user,
  authReady,
  onSignIn,
  onStartWriting,
}: HistoryScreenProps) {
  const [records, setRecords] = useState<WritingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setRecords([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const recordsPath = 'writing_records';
    const q = query(collection(db, recordsPath), where('uid', '==', user.uid));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: WritingRecord[] = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<WritingRecord, 'id'>),
        }));
        const sorted = sortByCreatedAtDesc(items);
        setRecords(sorted);
        if (sorted.length > 0 && !expandedId) {
          setExpandedId(sorted[0].id);
        }
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, recordsPath);
      }
    );

    return () => unsubscribe();
  }, [authReady, user]);

  if (!user) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
          <FileText className="w-10 h-10 text-slate-400 mx-auto" />
          <h1 className="font-display text-xl font-bold text-slate-900">내 글쓰기 기록</h1>
          <p className="text-sm text-slate-600">
            Google 계정으로 로그인하면 내가 저장한 영어 글쓰기 기록을 날짜별로 볼 수 있어요.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="min-h-[48px] px-6 py-3 rounded-xl bg-teal-700 text-white text-sm font-bold hover:bg-teal-800 transition-colors inline-flex items-center gap-2"
          >
            <LogIn className="w-4 h-4" />
            <span>Google로 로그인</span>
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">내 기록</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            내가 직접 수정하고 저장한 글만 안전하게 보관됩니다.
          </p>
        </div>
        <span className="text-xs font-medium text-slate-500 tabular-nums">
          총 {records.length}편
        </span>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          기록을 불러오는 중입니다...
        </div>
      ) : records.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
          <p className="text-sm text-slate-600">
            아직 저장된 글이 없어요. 첫 번째 영어 글을 쓰고 5단계에서 저장해 보세요!
          </p>
          <button
            type="button"
            onClick={onStartWriting}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 transition-colors"
          >
            글쓰기 시작하기
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {records.map((rec) => {
            const isOpen = expandedId === rec.id;
            return (
              <article
                key={rec.id}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : rec.id)}
                  className="w-full min-h-[60px] px-4 sm:px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-sm sm:text-base font-bold text-slate-900 truncate">
                      {rec.topicTitle}
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 tabular-nums">
                      <span>{rec.dateLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>레벨 {rec.level}</span>
                      <span aria-hidden="true">·</span>
                      <span>힌트 {rec.hintsUsed}회</span>
                    </div>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-5 h-5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-100 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                        <div className="text-xs font-semibold text-slate-500">초안 (변경 전)</div>
                        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                          {rec.draft}
                        </p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-teal-50/50 border border-teal-200 space-y-1">
                        <div className="text-xs font-semibold text-teal-800">최종본 (변경 후)</div>
                        <p className="text-sm text-slate-900 font-medium leading-relaxed whitespace-pre-wrap">
                          {rec.finalText}
                        </p>
                      </div>
                    </div>

                    {rec.memo && (
                      <div className="text-xs sm:text-sm text-slate-700">
                        <span className="font-semibold text-slate-900">내가 적은 변경 메모:</span>{' '}
                        {rec.memo}
                      </div>
                    )}

                    <div className="text-xs text-slate-500">{rec.aiHelpSummary}</div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
