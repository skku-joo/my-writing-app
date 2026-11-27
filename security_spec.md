# Writewise! Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Owner-Only Creation**: A `WritingRecord` document in `/writing_records/{recordId}` can only be created by an authenticated, email-verified user whose `request.auth.uid` matches `uid` and whose `request.auth.token.email` matches `studentEmail`.
2. **Immutable Archive**: Saved `WritingRecord` documents are immutable (`update` and `delete` are denied for everyone, including students and the teacher, enforcing read-only teacher view).
3. **Strict PII & Student Isolation**: Students can only `get` or `list` records where `resource.data.uid == request.auth.uid`. Blanket `list` queries without a `where('uid', '==', auth.uid)` filter fail for students.
4. **Teacher Read-Only Access**: Only an authenticated user with `request.auth.token.email_verified == true` and `request.auth.token.email == 'music.jookim@gmail.com'` can read (`get` and `list`) all records in `/writing_records/{recordId}`.
5. **User Progress Isolation**: A `UserProgress` document in `/user_progress/{userId}` can only be read, created, or updated by the matching verified user (`request.auth.uid == userId`). `list` is denied.
6. **Temporal Integrity & Volumetric Bounds**: All `createdAt` / `updatedAt` timestamps must equal `request.time`. All strings, IDs, and numeric ranges (`level` 1..3, `hintsUsed` 0..10) are strictly bounded.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Create**: Unauthenticated user attempts to create `/writing_records/rec_1`.
2. **Unverified Email Create**: User with `email_verified: false` attempts to create `/writing_records/rec_2`.
3. **UID Spoofing**: Student A (`uid: "studentA"`) attempts to create a record with `uid: "studentB"`.
4. **Email Spoofing on Record**: Student A (`email: "a@school.edu"`) attempts to create a record with `studentEmail: "b@school.edu"`.
5. **Shadow / Ghost Field Injection**: Student A includes an extra field `isAdmin: true` or `teacherGrade: "A+"` on create.
6. **Invalid ID Poisoning**: Student A attempts to create `/writing_records/bad$id/..` or an ID > 128 chars.
7. **Forged Timestamp**: Student A sets `createdAt` to a past client timestamp instead of `request.time`.
8. **Out-of-Bounds Level / Volumetric Overflow**: Student A sets `level: 99` or `draft` length > 3000 chars.
9. **Student Cross-Read (`get`)**: Student A attempts `get(/writing_records/studentB_record)`.
10. **Student Blanket `list` Scraping**: Student A runs `list(/writing_records)` without `where("uid", "==", "studentA")`.
11. **Teacher Spoof without Verified Email**: Attacker sets email to `music.jookim@gmail.com` with `email_verified: false` and attempts `list(/writing_records)`.
12. **Teacher or Student Record Tampering (`update`/`delete`)**: Teacher or Student A attempts `update` or `delete` on `/writing_records/rec_1`.
