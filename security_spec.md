# RaktaSetu Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity & Role Integrity**: A user document `/users/{userId}` can only be created with `uid == request.auth.uid`, and non-admin callers cannot assign themselves `role == 'admin'` or `verified == true`.
2. **PII Isolation**: User phone numbers and emails (`/users/{userId}`) and patient emergency contacts (`/bloodRequests/{requestId}/private/contact`) are never publicly readable or listable. Public donor matching (`/donors/{donorId}`) stores only anonymized labels, blood group, city, and availability.
3. **Donor Medical Eligibility Gate**: Donor records (`/donors/{donorId}`) require `age >= 18 && age <= 65` and `eligibilityConfirmed == true` to be active.
4. **Hospital Verification Gate**: Hospitals (`/hospitals/{hospitalId}`) and Blood Banks (`/bloodBanks/{bankId}`) created by non-admins must start with `verificationStatus == 'pending'`. Only Admins can transition `verificationStatus` to `'verified'` or `'rejected'`.
5. **Request Lifecycle & Terminal Locking**: Blood requests (`/bloodRequests/{requestId}`) cannot be updated once `status` reaches `'Completed'` or `'Cancelled'` (unless overridden by Admin).
6. **Temporal Integrity**: All `createdAt` and `updatedAt` fields must match `request.time` on creation, and `createdAt` is immutable on updates (`updatedAt == request.time`).
7. **Master Gate on Subcollections**: `/bloodRequests/{requestId}/private/contact` checks the parent `/bloodRequests/{requestId}` document via `get()` to verify requester ownership.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Escalation**: Creating `/users/attacker` with `{ role: "admin", verified: true }`.
2. **Ghost Field Injection**: Creating `/donors/attacker` with an extra undeclared field `{ isVerifiedMedicalDirector: true }`.
3. **Underage Donor Bypass**: Creating `/donors/teen` with `{ age: 16, isAvailable: true }`.
4. **Unverified Hospital Self-Approval**: Creating `/hospitals/fake_hosp` with `{ verificationStatus: "verified" }` as a regular user.
5. **Hospital Approval Hijack**: Updating `/hospitals/h1` as the owner to set `verificationStatus: "verified"`.
6. **PII Blanket Read**: Calling `get(/users/victim)` or `list(/users)` as another signed-in user.
7. **Patient Contact Leak**: Calling `get(/bloodRequests/req1/private/contact)` as an unrelated user.
8. **Notification Cross-User Read**: Calling `list(/notifications)` without `where("recipientUid", "==", auth.uid)`.
9. **Terminal Request Tampering**: Updating `/bloodRequests/req_completed` after `status == "Completed"` as a non-admin.
10. **ID Poisoning**: Creating `/bloodRequests/invalid$id_with_1500_chars...` violating `isValidId()`.
11. **Timestamp Forgery**: Creating `/bloodRequests/req2` with a backdated `createdAt` instead of `request.time`.
12. **Unverified Email Spoof**: Attempting admin action with `email: "ganeshingalagi76@gmail.com"` when `email_verified: false`.
