export type WritingLevel = 1 | 2 | 3;

// 0 = Start (S1), 1 = Plan (S2), 2 = Draft (S3), 3 = Hint (S4), 4 = Rewrite (S5), 5 = Complete (S6)
export type WritingStep = 0 | 1 | 2 | 3 | 4 | 5;

export type AppView = 'write' | 'history' | 'teacher';

export interface PlanNotes {
  where: string;
  who: string;
  what: string;
  feeling: string;
}

export interface TopicItem {
  id: string;
  titleEn: string;
  titleKo: string;
  descriptionKo: string;
  level1Frame: string;
  level2Keywords: string[];
  level3PromptKo: string;
  planPlaceholders: {
    where: string;
    who: string;
    what: string;
    feeling: string;
  };
  memoPlaceholderKo: string;
  sampleParagraph: string;
  sampleParagraphKo: string;
}

export type IssueCategory = 'meaning' | 'missing' | 'grammar' | 'spelling';

export interface ErrorHighlightItem {
  segment: string;
  category: IssueCategory;
  noteEn: string;
  noteKo: string;
  questionEn: string;
  questionKo: string;
}

export interface CoachFeedback {
  highlightSegment: string;
  errors: ErrorHighlightItem[];
  praiseEn: string;
  praiseKo: string;
  fixEn: string;
  fixKo: string;
  questionEn: string;
  questionKo: string;
  patternExampleEn: string;
  patternExampleKo: string;
  issueCategory: IssueCategory;
  isUncertain: boolean;
  resolved?: boolean;
  celebrateEn?: string;
  celebrateKo?: string;
  usedFallback?: boolean;
}

export interface WritingRecord {
  id: string;
  uid: string;
  studentName: string;
  studentEmail: string;
  topicId: string;
  topicTitle: string;
  level: WritingLevel;
  hintsUsed: number;
  draft: string;
  finalText: string;
  memo: string;
  aiHelpSummary: string;
  dateLabel: string;
  createdAt?: unknown;
}

/**
 * Volumetric bounds synchronized verbatim with firebase-blueprint.json
 */
export const BLUEPRINT_LIMITS = {
  UID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  STUDENT_NAME_MAX: 100,
  STUDENT_EMAIL_MAX: 160,
  TOPIC_ID_MAX: 64,
  TOPIC_TITLE_MAX: 120,
  DRAFT_MAX: 3000,
  FINAL_TEXT_MAX: 3000,
  MEMO_MAX: 1000,
  AI_HELP_SUMMARY_MAX: 200,
  DATE_LABEL_MAX: 20,
  HINTS_MAX: 10,
} as const;
