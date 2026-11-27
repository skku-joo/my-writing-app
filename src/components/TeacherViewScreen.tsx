import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, onSnapshot } from 'firebase/firestore';
import { Lock, Search } from 'lucide-react';
import { TEACHER_EMAIL } from '../config/teacher';
import { WRITING_TOPICS } from '../data/topics';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { WritingRecord } from '../types/writewise';

interface TeacherViewScreenProps {
  user: User | null;
  isTeacher: boolean;
}

function sortByCreatedAtDesc(records: WritingRecord[]): WritingRecord[] {
  return [...records].sort((a, b) => {
    const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
    const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
    if (bSec !== aSec) return bSec - aSec;
    return b.dateLabel.localeCompare(a.dateLabel);
  });
}

export function TeacherViewScreen({ user, isTeacher }: TeacherViewScreenProps) {
  const [records, setRecords] = useState<WritingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [topicFilter, setTopicFilter] = useState('all');

  useEffect(() => {
    if (!user || !isTeacher) {
      setRecords([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const recordsPath = 'writing_records';
    const unsubscribe = onSnapshot(
      collection(db, recordsPath),
      (snapshot) => {
        const items: WritingRecord[] = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<WritingRecord, 'id'>),
        }));
        setRecords(sortByCreatedAtDesc(items));
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, recordsPath);
      }
    );

    return () => unsubscribe();
  }, [user, isTeacher]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return records.filter((rec) => {
      if (topicFilter !== 'all' && rec.topicId !== topicFilter) return false;
      if (!q) return true;
      return (
        rec.studentName.toLowerCase().includes(q) ||
        rec.topicTitle.toLowerCase().includes(q) ||
        rec.finalText.toLowerCase().includes(q)
      );
    });
  }, [records, searchTerm, topicFilter]);

  if (!isTeacher) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2">
          <Lock className="w-8 h-8 text-slate-400 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">교사 전용 읽기 화면</h1>
          <p className="text-sm text-slate-600">
            지정된 교사 이메일({TEACHER_EMAIL})로 로그인한 경우에만 볼 수 있습니다.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            교사 기록 보기 (읽기 전용)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            모든 학생의 학습 기록을 수정 없이 확인할 수 있습니다. · 교사 계정: {TEACHER_EMAIL}
          </p>
        </div>
        <div className="text-xs font-medium text-slate-600 tabular-nums">
          전체 기록 {filteredRecords.length}건
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="학생 이름 또는 내용 검색..."
            aria-label="학생 이름 또는 내용 검색"
            className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-[#F7FAF8] text-sm text-slate-900 focus:bg-white focus:border-teal-700 focus:outline-none"
          />
        </div>

        <select
          value={topicFilter}
          onChange={(e) => setTopicFilter(e.target.value)}
          aria-label="주제 필터"
          className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-[#F7FAF8] text-sm text-slate-900 focus:bg-white focus:border-teal-700 focus:outline-none"
        >
          <option value="all">전체 주제</option>
          {WRITING_TOPICS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.titleKo} ({t.titleEn})
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          전체 학생 기록을 불러오는 중입니다...
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          조건에 맞는 학생 기록이 없습니다.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRecords.map((rec) => (
            <article
              key={rec.id}
              className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="space-y-0.5">
                  <div className="text-base font-bold text-slate-900">{rec.studentName}</div>
                  <div className="text-xs text-slate-500">{rec.topicTitle}</div>
                </div>
                <div className="text-xs text-slate-600 tabular-nums flex flex-wrap items-center gap-x-2">
                  <span>{rec.dateLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>레벨 {rec.level}</span>
                  <span aria-hidden="true">·</span>
                  <span>사용한 힌트 {rec.hintsUsed}회</span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="text-xs font-semibold text-slate-500">초안</div>
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {rec.draft}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-teal-50/50 border border-teal-200 space-y-1">
                  <div className="text-xs font-semibold text-teal-800">최종본</div>
                  <p className="text-sm text-slate-900 font-medium leading-relaxed whitespace-pre-wrap">
                    {rec.finalText}
                  </p>
                </div>
              </div>

              {rec.memo && (
                <div className="text-xs text-slate-700">
                  <span className="font-semibold">학생 메모:</span> {rec.memo}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
