/**
 * Security test specification for Writewise! Firestore rules.
 * Covers the "Dirty Dozen" adversarial payloads defined in security_spec.md.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: {
    uid?: string;
    email?: string;
    email_verified?: boolean;
  } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const TEACHER_EMAIL = 'music.jookim@gmail.com';

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated create',
    operation: 'create',
    path: '/writing_records/rec_1',
    auth: null,
    payload: { uid: 'anon', topicId: 'last_weekend', level: 2 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email create',
    operation: 'create',
    path: '/writing_records/rec_2',
    auth: { uid: 'studentA', email: 'a@school.edu', email_verified: false },
    payload: { uid: 'studentA', studentEmail: 'a@school.edu', topicId: 'last_weekend', level: 2 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'UID spoofing on create',
    operation: 'create',
    path: '/writing_records/rec_3',
    auth: { uid: 'studentA', email: 'a@school.edu', email_verified: true },
    payload: { uid: 'studentB', studentEmail: 'a@school.edu', topicId: 'last_weekend', level: 2 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Student email spoofing on create',
    operation: 'create',
    path: '/writing_records/rec_4',
    auth: { uid: 'studentA', email: 'a@school.edu', email_verified: true },
    payload: { uid: 'studentA', studentEmail: 'other@school.edu', topicId: 'last_weekend', level: 2 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow / ghost field injection',
    operation: 'create',
    path: '/writing_records/rec_5',
    auth: { uid: 'studentA', email: 'a@school.edu', email_verified: true },
    payload: { uid: 'studentA', studentEmail: 'a@school.edu', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Invalid document ID poisoning',
    operation: 'create',
    path: '/writing_records/bad$id',
    auth: { uid: 'studentA', email: 'a@school.edu', email_verified: true },
    payload: { uid: 'studentA', studentEmail: 'a@school.edu' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client-forged createdAt timestamp',
    operation: 'create',
    path: '/writing_records/rec_7',
    auth: { uid: 'studentA', email: 'a@school.edu', email_verified: true },
    payload: { uid: 'studentA', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Out-of-bounds level value poisoning',
    operation: 'create',
    path: '/writing_records/rec_8',
    auth: { uid: 'studentA', email: 'a@school.edu', email_verified: true },
    payload: { uid: 'studentA', level: 99 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Student cross-read of another student record',
    operation: 'get',
    path: '/writing_records/studentB_record',
    auth: { uid: 'studentA', email: 'a@school.edu', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Student blanket list scraping without uid filter',
    operation: 'list',
    path: '/writing_records',
    auth: { uid: 'studentA', email: 'a@school.edu', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Teacher email spoof with email_verified false',
    operation: 'list',
    path: '/writing_records',
    auth: { uid: 'attacker', email: TEACHER_EMAIL, email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Record update / delete tampering (even by teacher)',
    operation: 'update',
    path: '/writing_records/rec_1',
    auth: { uid: 'teacher1', email: TEACHER_EMAIL, email_verified: true },
    payload: { finalText: 'Edited by teacher' },
    expected: 'PERMISSION_DENIED',
  },
];
