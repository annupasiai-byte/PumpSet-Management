# PumpSet Manager — Firestore Security Specification (Phase 0)

## 1. Data Invariants & Master Source of Truth

1. **Private Account Isolation**: All business data resides under `/users/{userId}` where `userId == request.auth.uid`. Cross-user reads, writes, or list queries are unconditionally denied.
2. **Verified Identity Mandate**: All write operations require an authenticated user verified by email (`request.auth.token.email_verified == true`) or verified mobile OTP (`request.auth.token.phone_number`).
3. **Master Gate**: Every subcollection write (`farmers`, `sessions`, `payments`, `services`, `runtime/activeTimer`) verifies that the parent `/users/{userId}` account exists.
4. **Relational Integrity**: Creating an `IrrigationSession` or `PaymentRecord` verifies that the referenced `farmerId` exists under `/users/{userId}/farmers/{farmerId}`.
5. **Immutable Audit History**: Completed `sessions`, `payments`, and `services` cannot be modified or deleted (`allow update, delete: if false`). Accounts and farmers cannot be deleted from the client to prevent accidental data loss.
6. **Single Active Timer**: Only the fixed document `/users/{userId}/runtime/activeTimer` tracks an ongoing engine session, preventing duplicate concurrent sessions across multiple phones.
7. **Strict Schema & Server Timestamps**: Every document enforces exact key allowlists (`hasAll`/`hasOnly`), bounded string/list sizes, regex-guarded IDs, and `request.time` for `createdAt`/`updatedAt`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)

1. **Cross-User Read (PII Leak)**: User B attempts `get(/users/userA)` or `get(/users/userA/farmers/f1)`.
2. **Blanket User List Scraping**: User A attempts `list(/users)` to scrape phone numbers and emails.
3. **Identity Spoofing on Create**: User A attempts to create `/users/userA/farmers/f1` with `{ ownerId: "userB", ... }`.
4. **Shadow / Ghost Field Injection**: User A attempts to create or update a farmer with extra field `{ isAdmin: true }`.
5. **Unverified Email Write**: User with `email_verified: false` and no `phone_number` attempts to create a farmer or session.
6. **ID Poisoning Attack**: User A attempts to write to `/users/userA/farmers/../../../evil` or a 200-character ID.
7. **Denial of Wallet Oversized String**: User A attempts to create a session with a 50KB `notes` string or 200-element `segments` array.
8. **Orphaned Session Creation**: User A attempts to create `/users/userA/sessions/s1` referencing a non-existent `farmerId`.
9. **Financial History Tampering (Terminal Lock)**: User A attempts `update` or `delete` on a completed `/users/userA/sessions/s1` or `/users/userA/payments/p1`.
10. **Client Timestamp Forgery**: User A attempts to create a farmer with a backdated client timestamp instead of `request.time`.
11. **Value Poisoning on Allowed Update Key**: User A updates farmer's `hourlyRate` to a negative number (`-500`) or string (`"free"`).
12. **Arbitrary Runtime Document Injection**: User A attempts to create `/users/userA/runtime/secondTimer` to bypass the single-engine session lock.
