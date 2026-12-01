/**
 * Phase 0 Payload-First Security TDD specification for RaktaSetu Firestore Rules.
 * Verifies that all Dirty Dozen attack payloads are denied by firestore.rules.
 */

export interface SecurityTestCase {
  id: string;
  title: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 'DD-01',
    title: 'Self-assign admin role on user registration',
    collectionPath: 'users/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attacker_uid', role: 'admin', verified: true },
  },
  {
    id: 'DD-02',
    title: 'Shadow ghost field on donor registration',
    collectionPath: 'donors/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attacker_uid', isMedicalDirector: true },
  },
  {
    id: 'DD-03',
    title: 'Underage donor registration (age < 18)',
    collectionPath: 'donors/teen_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'teen_uid', age: 16, isAvailable: true },
  },
  {
    id: 'DD-04',
    title: 'Non-admin hospital self-verification on create',
    collectionPath: 'hospitals/hosp_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'hosp_1', ownerUid: 'user_1', verificationStatus: 'verified' },
  },
  {
    id: 'DD-05',
    title: 'Hospital owner self-approving verificationStatus on update',
    collectionPath: 'hospitals/hosp_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { verificationStatus: 'verified' },
  },
  {
    id: 'DD-06',
    title: 'Cross-user PII profile read',
    collectionPath: 'users/victim_uid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    title: 'Unauthorized patient private contact read',
    collectionPath: 'bloodRequests/req_1/private/contact',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    title: 'Unscoped notification list query',
    collectionPath: 'notifications',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    title: 'Mutating completed blood request by non-admin',
    collectionPath: 'bloodRequests/req_done',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'Pending' },
  },
  {
    id: 'DD-10',
    title: 'Document ID poisoning with invalid characters',
    collectionPath: 'bloodRequests/bad$id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    title: 'Client timestamp forgery on blood request creation',
    collectionPath: 'bloodRequests/req_2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 'DD-12',
    title: 'Unverified email spoof attempt for admin access',
    collectionPath: 'verificationRequests/ver_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'approved' },
  },
];
