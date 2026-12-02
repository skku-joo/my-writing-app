import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HistoryScreen } from './components/HistoryScreen';
import { StartScreen } from './components/StartScreen';
import { TeacherViewScreen } from './components/TeacherViewScreen';
import { TopBar } from './components/TopBar';
import { WritingFlowScreens } from './components/WritingFlowScreens';
import { isTeacherUser } from './config/teacher';
import { WRITING_TOPICS } from './data/topics';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './firebase';
import {
  BLUEPRINT_LIMITS,
  type AppView,
  type CoachFeedback,
  type PlanNotes,
  type WritingLevel,
  type WritingStep,
} from './types/writewise';
import { buildFallbackFeedback } from './utils/fallbackCoach';
import { detectPII, type PIIDetectionResult } from './utils/piiGuard';

const STORAGE_KEY = 'writewise_session_v1';

interface PersistedDraft {
  topicId: string;
  step: WritingStep;
  level: WritingLevel;
  plan: PlanNotes;
  initialDraft: string;
  currentText: string;
  memo: string;
}

const EMPTY_PLAN: PlanNotes = {
  where: '',
  who: '',
  what: '',
  feeling: '',
};

function getTodayDateLabel(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadSavedSession(): PersistedDraft | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedDraft>;
    if (!parsed || typeof parsed.topicId !== 'string') return null;
    return {
      topicId: parsed.topicId,
      step: typeof parsed.step === 'number' && parsed.step >= 0 && parsed.step <= 5 ? (parsed.step as WritingStep) : 0,
      level: parsed.level === 1 || parsed.level === 2 || parsed.level === 3 ? parsed.level : 2,
      plan: parsed.plan ? { ...EMPTY_PLAN, ...parsed.plan } : { ...EMPTY_PLAN },
      initialDraft: typeof parsed.initialDraft === 'string' ? parsed.initialDraft : '',
      currentText: typeof parsed.currentText === 'string' ? parsed.currentText : '',
      memo: typeof parsed.memo === 'string' ? parsed.memo : '',
    };
  } catch {
    return null;
  }
}

function WritewiseApp() {
  const initialSaved = useMemo(() => loadSavedSession(), []);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [activeView, setActiveView] = useState<AppView>('write');
  const [selectedTopicId, setSelectedTopicId] = useState<string>(
    initialSaved?.topicId || WRITING_TOPICS[0].id
  );
  const [step, setStep] = useState<WritingStep>(0);
  const [level, setLevel] = useState<WritingLevel>(initialSaved?.level || 2);
  const [sessionLevel, setSessionLevel] = useState<WritingLevel>(initialSaved?.level || 2);

  const [plan, setPlan] = useState<PlanNotes>(initialSaved?.plan || { ...EMPTY_PLAN });
  const [initialDraft, setInitialDraft] = useState<string>(initialSaved?.initialDraft || '');
  const [currentText, setCurrentText] = useState<string>(initialSaved?.currentText || '');
  const [memo, setMemo] = useState<string>(initialSaved?.memo || '');

  const [hintLevel, setHintLevel] = useState<1 | 2 | 3>(1);
  const [hintsUsed, setHintsUsed] = useState<number>(0);
  const [feedback, setFeedback] = useState<CoachFeedback | null>(null);
  const [revisionNotResolvedYet, setRevisionNotResolvedYet] = useState(false);
  const [levelChangeMessage, setLevelChangeMessage] = useState<string | null>(null);

  const [piiError, setPiiError] = useState<PIIDetectionResult | null>(null);
  const [isCheckingCoach, setIsCheckingCoach] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  const isTeacher = isTeacherUser(user?.email, user?.emailVerified);

  const selectedTopic = useMemo(
    () => WRITING_TOPICS.find((t) => t.id === selectedTopicId) || WRITING_TOPICS[0],
    [selectedTopicId]
  );

  // Test Firestore connectivity on boot & listen for Firebase Auth state
  useEffect(() => {
    testConnection();

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser && nextUser.emailVerified) {
        const progressPath = `user_progress/${nextUser.uid}`;
        try {
          const snap = await getDoc(doc(db, 'user_progress', nextUser.uid));
          if (snap.exists()) {
            const data = snap.data();
            if (data.currentLevel === 1 || data.currentLevel === 2 || data.currentLevel === 3) {
              setLevel(data.currentLevel);
              setSessionLevel(data.currentLevel);
            }
          }
        } catch (err) {
          console.error('Failed to read user progress:', progressPath, err);
        }
      }
    });

    return () => unsubscribe();
  }, []);

  // Ensure students cannot remain on teacher view
  useEffect(() => {
    if (!isTeacher && activeView === 'teacher') {
      setActiveView('write');
    }
  }, [isTeacher, activeView]);

  // Persist in-progress writing safely to localStorage so student text never disappears
  useEffect(() => {
    try {
      const payload: PersistedDraft = {
        topicId: selectedTopicId,
        step,
        level,
        plan,
        initialDraft,
        currentText,
        memo,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [selectedTopicId, step, level, plan, initialDraft, currentText, memo]);

  const showToast = (msg: string) => {
    setActionToast(msg);
    window.setTimeout(() => {
      setActionToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const handleSignIn = async (): Promise<User | null> => {
    try {
      const cred = await signInWithGoogle();
      return cred.user;
    } catch (err) {
      console.error('Google sign-in error:', err);
      showToast('Google 로그인을 완료하지 못했어요. 팝업 차단을 확인해 주세요.');
      return null;
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      if (activeView === 'teacher') setActiveView('write');
    } catch (err) {
      console.error('Sign-out error:', err);
    }
  };

  const persistUserLevel = async (targetUser: User | null, nextLevel: WritingLevel) => {
    if (!targetUser || !targetUser.emailVerified) return;
    const progressPath = `user_progress/${targetUser.uid}`;
    try {
      const ref = doc(db, 'user_progress', targetUser.uid);
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        await setDoc(
          ref,
          {
            uid: targetUser.uid,
            currentLevel: nextLevel,
            createdAt: existingSnap.data().createdAt,
            updatedAt: serverTimestamp(),
          },
          { merge: false }
        );
      } else {
        await setDoc(ref, {
          uid: targetUser.uid,
          currentLevel: nextLevel,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, progressPath);
    }
  };

  const handleStartNewWriting = () => {
    setSessionLevel(level);
    setPlan({ ...EMPTY_PLAN });
    setInitialDraft('');
    setCurrentText('');
    setMemo('');
    setHintLevel(1);
    setHintsUsed(0);
    setFeedback(null);
    setRevisionNotResolvedYet(false);
    setLevelChangeMessage(null);
    setPiiError(null);
    setIsSaved(false);
    setSaveError(null);
    setActiveView('write');
    setStep(1);
  };

  const handleResumeDraft = () => {
    setSessionLevel(level);
    setPiiError(null);
    setActiveView('write');
    setStep(currentText.trim() ? 2 : 1);
  };

  const handleResetToStartFresh = () => {
    setStep(0);
    setActiveView('write');
    setPlan({ ...EMPTY_PLAN });
    setInitialDraft('');
    setCurrentText('');
    setMemo('');
    setHintLevel(1);
    setHintsUsed(0);
    setFeedback(null);
    setRevisionNotResolvedYet(false);
    setLevelChangeMessage(null);
    setPiiError(null);
    setIsSaved(false);
    setSaveError(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const requestCoachAnalysis = async (targetHintLevel: 1 | 2 | 3) => {
    const trimmed = currentText.trim();
    const pii = detectPII(trimmed, user?.displayName);
    if (pii.hasPII) {
      setPiiError(pii);
      return null;
    }
    setPiiError(null);
    setIsCheckingCoach(true);

    try {
      const response = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'analyze',
          topicId: selectedTopic.id,
          topicTitle: `${selectedTopic.titleEn} (${selectedTopic.titleKo})`,
          level: sessionLevel,
          hintLevel: targetHintLevel,
          draft: trimmed,
        }),
      });

      if (response.status === 422) {
        const errData = await response.json();
        setPiiError({
          hasPII: true,
          reasons: Array.isArray(errData.reasons) ? errData.reasons : ['개인정보'],
          matchedSamples: [],
        });
        return null;
      }

      if (!response.ok) {
        return buildFallbackFeedback(trimmed, targetHintLevel, 'analyze', selectedTopic.id);
      }

      const data = (await response.json()) as CoachFeedback;
      return data;
    } catch {
      return buildFallbackFeedback(trimmed, targetHintLevel, 'analyze', selectedTopic.id);
    } finally {
      setIsCheckingCoach(false);
    }
  };

  const requestCoachVerification = async (nextHintLevel: 1 | 2 | 3) => {
    const trimmed = currentText.trim();
    const pii = detectPII(trimmed, user?.displayName);
    if (pii.hasPII) {
      setPiiError(pii);
      return null;
    }
    setPiiError(null);
    setIsCheckingCoach(true);

    try {
      const response = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'verify',
          topicId: selectedTopic.id,
          topicTitle: `${selectedTopic.titleEn} (${selectedTopic.titleKo})`,
          level: sessionLevel,
          hintLevel: nextHintLevel,
          previousDraft: initialDraft || trimmed,
          previousFixEn: feedback?.fixEn || '',
          previousQuestionEn: feedback?.questionEn || '',
          draft: trimmed,
        }),
      });

      if (response.status === 422) {
        const errData = await response.json();
        setPiiError({
          hasPII: true,
          reasons: Array.isArray(errData.reasons) ? errData.reasons : ['개인정보'],
          matchedSamples: [],
        });
        return null;
      }

      if (!response.ok) {
        return buildFallbackFeedback(trimmed, nextHintLevel, 'verify', selectedTopic.id, initialDraft || trimmed);
      }

      const data = (await response.json()) as CoachFeedback;
      return data;
    } catch {
      return buildFallbackFeedback(trimmed, nextHintLevel, 'verify', selectedTopic.id, initialDraft || trimmed);
    } finally {
      setIsCheckingCoach(false);
    }
  };

  const handleNextStep = async () => {
    if (step === 1) {
      setStep(2);
      return;
    }

    if (step === 2) {
      if (currentText.trim().length < 5) {
        showToast('먼저 영어 문장을 한 문장 이상 써 보세요.');
        return;
      }
      if (!initialDraft.trim()) {
        setInitialDraft(currentText.trim());
      }
      const result = await requestCoachAnalysis(1);
      if (!result) return;
      setFeedback(result);
      setHintLevel(1);
      setHintsUsed((prev) => Math.max(prev, 1));
      setRevisionNotResolvedYet(false);
      setStep(3);
      return;
    }

    if (step === 3) {
      setStep(4);
      return;
    }

    if (step === 4) {
      if (currentText.trim().length < 5) {
        showToast('수정한 영어 문장을 입력해 주세요.');
        return;
      }

      const nextHint = Math.min(3, hintLevel + 1) as 1 | 2 | 3;
      const result = await requestCoachVerification(nextHint);
      if (!result) return;

      if (result.resolved) {
        setFeedback(result);
        setRevisionNotResolvedYet(false);

        // Adaptive Level Up if student solved it on first revision (hintsUsed <= 1)
        if (hintsUsed <= 1 && sessionLevel < 3) {
          const nextLevel = (sessionLevel + 1) as WritingLevel;
          setLevel(nextLevel);
          setLevelChangeMessage(
            `첫 번째 수정에서 요점을 파악했어요! 다음 주제는 레벨 ${nextLevel}에서 시작합니다.`
          );
          void persistUserLevel(user, nextLevel);
        }

        setStep(5);
      } else {
        const updatedHintsCount = Math.min(BLUEPRINT_LIMITS.HINTS_MAX, hintsUsed + 1);
        setHintsUsed(updatedHintsCount);
        setHintLevel(nextHint);
        setFeedback(result);
        setRevisionNotResolvedYet(true);

        // Adaptive Level Down if student still needs support after 2 hints
        if (updatedHintsCount >= 2 && sessionLevel > 1) {
          const nextLevel = (sessionLevel - 1) as WritingLevel;
          setLevel(nextLevel);
          setLevelChangeMessage(
            `도움을 더 받기 위해 다음 주제는 레벨 ${nextLevel}로 낮춰서 준비했어요.`
          );
          void persistUserLevel(user, nextLevel);
        }
      }
    }
  };

  const handleBackStep = () => {
    setPiiError(null);
    if (step === 1) {
      setStep(0);
    } else if (step > 1) {
      setStep((s) => (s - 1) as WritingStep);
    }
  };

  const handleUnlockMoreHint = async () => {
    const nextHint = Math.min(3, hintLevel + 1) as 1 | 2 | 3;
    const result = await requestCoachAnalysis(nextHint);
    if (!result) return;
    setFeedback(result);
    setHintLevel(nextHint);
    const updatedCount = Math.min(BLUEPRINT_LIMITS.HINTS_MAX, hintsUsed + 1);
    setHintsUsed(updatedCount);

    if (updatedCount >= 2 && sessionLevel > 1) {
      const nextLevel = (sessionLevel - 1) as WritingLevel;
      setLevel(nextLevel);
      setLevelChangeMessage(
        `도움을 더 받기 위해 다음 주제는 레벨 ${nextLevel}로 낮춰서 준비했어요.`
      );
      void persistUserLevel(user, nextLevel);
    }
  };

  const handleSaveRecord = async () => {
    setSaveError(null);

    let activeUser = user;
    if (!activeUser) {
      activeUser = await handleSignIn();
      if (!activeUser) return;
    }

    if (!activeUser.emailVerified || !activeUser.email) {
      setSaveError('이메일 인증이 확인된 Google 계정으로 로그인해 주세요.');
      return;
    }

    const safeDraft = (initialDraft.trim() || currentText.trim()).slice(0, BLUEPRINT_LIMITS.DRAFT_MAX);
    const safeFinal = currentText.trim().slice(0, BLUEPRINT_LIMITS.FINAL_TEXT_MAX);

    if (!safeDraft || !safeFinal) {
      setSaveError('저장할 글 내용이 비어 있습니다.');
      return;
    }

    setIsSaving(true);
    const recordId = `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const recordPath = `writing_records/${recordId}`;

    const aiHelpSummary = `AI가 (힌트 ${Math.min(hintsUsed, BLUEPRINT_LIMITS.HINTS_MAX)}회 및 레벨 ${sessionLevel})을 도왔습니다.`.slice(
      0,
      BLUEPRINT_LIMITS.AI_HELP_SUMMARY_MAX
    );

    const payload = {
      uid: activeUser.uid.slice(0, BLUEPRINT_LIMITS.UID_MAX),
      studentName: (activeUser.displayName || activeUser.email.split('@')[0] || '학생').slice(
        0,
        BLUEPRINT_LIMITS.STUDENT_NAME_MAX
      ),
      studentEmail: activeUser.email.slice(0, BLUEPRINT_LIMITS.STUDENT_EMAIL_MAX),
      topicId: selectedTopic.id.slice(0, BLUEPRINT_LIMITS.TOPIC_ID_MAX),
      topicTitle: `${selectedTopic.titleEn} (${selectedTopic.titleKo})`.slice(
        0,
        BLUEPRINT_LIMITS.TOPIC_TITLE_MAX
      ),
      level: sessionLevel,
      hintsUsed: Math.min(Math.max(0, hintsUsed), BLUEPRINT_LIMITS.HINTS_MAX),
      draft: safeDraft,
      finalText: safeFinal,
      memo: memo.trim().slice(0, BLUEPRINT_LIMITS.MEMO_MAX),
      aiHelpSummary,
      dateLabel: getTodayDateLabel(),
      createdAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'writing_records', recordId), payload);
      setIsSaved(true);
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
    } catch (err) {
      setSaveError('기록을 저장하는 중 문제가 생겼어요. 다시 시도해 주세요.');
      handleFirestoreError(err, OperationType.CREATE, recordPath);
    } finally {
      setIsSaving(false);
    }
  };

  const hasSavedDraft =
    step === 0 && Boolean(currentText.trim() || plan.where.trim() || plan.what.trim());

  return (
    <div className="min-h-screen bg-[#F4F7F5] text-slate-900">
      <TopBar
        activeView={activeView}
        step={step}
        level={activeView === 'write' && step >= 1 ? sessionLevel : level}
        user={user}
        isTeacher={isTeacher}
        onGoHome={() => {
          setActiveView('write');
          setStep(0);
        }}
        onSelectView={(view) => {
          setActiveView(view);
          if (view === 'write') {
            setStep(0);
          }
        }}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />

      {actionToast && (
        <div
          role="status"
          className="max-w-md mx-auto mt-3 px-4 py-2.5 rounded-xl bg-[#162622] text-white text-xs sm:text-sm text-center font-medium"
        >
          {actionToast}
        </div>
      )}

      {activeView === 'write' && step === 0 && (
        <StartScreen
          topics={WRITING_TOPICS}
          selectedTopicId={selectedTopicId}
          level={level}
          user={user}
          hasSavedDraft={hasSavedDraft}
          onSelectTopic={(id) => {
            setSelectedTopicId(id);
            setPiiError(null);
          }}
          onSelectLevel={(nextLvl) => {
            setLevel(nextLvl);
            setSessionLevel(nextLvl);
            void persistUserLevel(user, nextLvl);
          }}
          onSignIn={() => void handleSignIn()}
          onStart={handleStartNewWriting}
          onResumeDraft={handleResumeDraft}
        />
      )}

      {activeView === 'write' && step >= 1 && (
        <WritingFlowScreens
          step={step}
          topic={selectedTopic}
          level={sessionLevel}
          plan={plan}
          initialDraft={initialDraft}
          currentText={currentText}
          hintLevel={hintLevel}
          hintsUsed={hintsUsed}
          feedback={feedback}
          revisionNotResolvedYet={revisionNotResolvedYet}
          levelChangeMessage={levelChangeMessage}
          memo={memo}
          piiError={piiError}
          isCheckingCoach={isCheckingCoach}
          isSaving={isSaving}
          isSaved={isSaved}
          saveError={saveError}
          user={user}
          onUpdatePlan={(field, value) => setPlan((prev) => ({ ...prev, [field]: value }))}
          onUpdateText={(value) => {
            setCurrentText(value);
            if (piiError) setPiiError(null);
          }}
          onUpdateMemo={setMemo}
          onApplyFrame={() => {
            if (!currentText.trim()) {
              setCurrentText(selectedTopic.level1Frame);
            } else {
              setCurrentText((prev) => `${prev.trim()}\n${selectedTopic.level1Frame}`);
            }
          }}
          onBack={handleBackStep}
          onNext={() => void handleNextStep()}
          onUnlockMoreHint={() => void handleUnlockMoreHint()}
          onSkipToComplete={() => {
            setRevisionNotResolvedYet(false);
            setStep(5);
          }}
          onSaveRecord={() => void handleSaveRecord()}
          onStartNewSession={handleResetToStartFresh}
        />
      )}

      {activeView === 'history' && (
        <HistoryScreen
          user={user}
          authReady={authReady}
          onSignIn={() => void handleSignIn()}
          onStartWriting={() => {
            setActiveView('write');
            setStep(0);
          }}
        />
      )}

      {activeView === 'teacher' && (
        <TeacherViewScreen user={user} isTeacher={isTeacher} />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WritewiseApp />
    </ErrorBoundary>
  );
}
