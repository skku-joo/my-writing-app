/**
 * Teacher email configuration.
 * Must stay synchronized with the isTeacher() check in firestore.rules.
 */
export const TEACHER_EMAIL = 'music.jookim@gmail.com';

export function isTeacherUser(
  email?: string | null,
  emailVerified?: boolean | null
): boolean {
  if (!email || !emailVerified) {
    return false;
  }
  return email.trim().toLowerCase() === TEACHER_EMAIL.toLowerCase();
}
