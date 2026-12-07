import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  ActiveSession,
  AppSettings,
  AppStateData,
  Farmer,
  IrrigationSession,
  PaymentRecord,
  ServiceRecord,
  TimerSegment,
} from '../types';
import { db, handleFirestoreError, OperationType } from './config';

export type CloudSyncState = 'offline' | 'syncing' | 'pending' | 'synced' | 'error';

export interface CloudSyncStatus {
  state: CloudSyncState;
  hasPendingWrites: boolean;
  lastSyncedAt: number | null;
  errorMessage?: string;
}

const LS_DEVICE_ID_KEY = 'pumpset_device_id_v1';
const LS_LAST_SYNC_KEY = 'pumpset_last_sync_at_v1';

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(LS_DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,128}$/.test(existing)) {
      return existing;
    }
    const generated = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(LS_DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export function getSavedLastSyncAt(): number | null {
  try {
    const raw = localStorage.getItem(LS_LAST_SYNC_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function saveLastSyncAt(ts: number): void {
  try {
    localStorage.setItem(LS_LAST_SYNC_KEY, String(ts));
  } catch {
    // Ignore storage error
  }
}

export function isUserVerifiedForCloud(user: User | null): boolean {
  if (!user) return false;
  return Boolean(user.emailVerified || (user.phoneNumber && user.phoneNumber.length >= 8));
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function sanitizeSegments(segments: TimerSegment[]): TimerSegment[] {
  return segments.slice(0, 100).map((seg) => ({
    startedAt: Math.max(1, Math.floor(seg.startedAt)),
    stoppedAt:
      seg.stoppedAt === null
        ? null
        : Math.max(Math.floor(seg.startedAt), Math.floor(seg.stoppedAt)),
  }));
}

function makeIdleTimerPayload(uid: string, deviceId: string) {
  return {
    ownerId: uid,
    active: false,
    status: 'idle' as const,
    sessionId: '',
    farmerId: '',
    farmerName: '',
    village: '',
    fieldId: '',
    hourlyRate: 0,
    createdAtMs: 0,
    segments: [] as TimerSegment[],
    notes: '',
    deviceId,
    updatedAt: serverTimestamp(),
  };
}

export async function ensureUserCloudProfile(
  user: User,
  fallbackSettings: AppSettings
): Promise<{ isNewAccount: boolean }> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return { isNewAccount: false };
    }

    const batch = writeBatch(db);
    batch.set(userRef, {
      ownerId: uid,
      displayName: clampStr(user.displayName || '', 100),
      operatorName: clampStr(
        user.displayName || fallbackSettings.operatorName || 'पंपसेट संचालक',
        100
      ),
      phone: clampStr(user.phoneNumber || '', 24),
      email: clampStr(user.email || '', 160),
      serviceIntervalHours: fallbackSettings.serviceIntervalHours === 150 ? 150 : 100,
      initialEngineHoursOffset: Math.max(0, Number(fallbackSettings.initialEngineHoursOffset) || 0),
      lastServiceEngineHours: Math.max(0, Number(fallbackSettings.lastServiceEngineHours) || 0),
      lastSyncedAt: Date.now(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const timerRef = doc(db, 'users', uid, 'runtime', 'activeTimer');
    batch.set(timerRef, makeIdleTimerPayload(uid, getOrCreateDeviceId()));

    await batch.commit();
    return { isNewAccount: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export interface CloudSubscriptionCallbacks {
  onSettings: (settings: Partial<AppSettings>) => void;
  onFarmers: (farmers: Farmer[]) => void;
  onSessions: (sessions: IrrigationSession[]) => void;
  onPayments: (payments: PaymentRecord[]) => void;
  onServices: (services: ServiceRecord[]) => void;
  onActiveTimer: (activeSession: ActiveSession | null, fromRemoteDevice: boolean) => void;
  onSyncMeta: (meta: { hasPendingWrites: boolean; fromCache: boolean }) => void;
  onError: (error: Error) => void;
}

export function subscribeToUserCloud(
  uid: string,
  callbacks: CloudSubscriptionCallbacks
): () => void {
  const deviceId = getOrCreateDeviceId();
  const pendingMap: Record<string, boolean> = {};
  const cacheMap: Record<string, boolean> = {};

  const emitMeta = (key: string, hasPendingWrites: boolean, fromCache: boolean) => {
    pendingMap[key] = hasPendingWrites;
    cacheMap[key] = fromCache;
    const anyPending = Object.values(pendingMap).some(Boolean);
    const allFromCache = Object.values(cacheMap).length > 0 && Object.values(cacheMap).every(Boolean);
    callbacks.onSyncMeta({ hasPendingWrites: anyPending, fromCache: allFromCache });
  };

  const reportErr = (err: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  // 1. User settings doc
  const unsubUser = onSnapshot(
    doc(db, 'users', uid),
    { includeMetadataChanges: true },
    (snap) => {
      emitMeta('user', snap.metadata.hasPendingWrites, snap.metadata.fromCache);
      if (snap.exists()) {
        const d = snap.data();
        callbacks.onSettings({
          serviceIntervalHours: d.serviceIntervalHours === 150 ? 150 : 100,
          initialEngineHoursOffset: Number(d.initialEngineHoursOffset) || 0,
          lastServiceEngineHours: Number(d.lastServiceEngineHours) || 0,
          operatorName: String(d.operatorName || 'पंपसेट संचालक'),
          seeded: true,
        });
      }
    },
    (err) => reportErr(err, OperationType.GET, `users/${uid}`)
  );

  // 2. Farmers collection (scoped + bounded)
  const farmersPath = `users/${uid}/farmers`;
  const unsubFarmers = onSnapshot(
    query(collection(db, farmersPath), where('ownerId', '==', uid), limit(500)),
    { includeMetadataChanges: true },
    (snap) => {
      emitMeta('farmers', snap.metadata.hasPendingWrites, snap.metadata.fromCache);
      const list: Farmer[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            name: String(d.name || ''),
            village: String(d.village || ''),
            fieldId: String(d.fieldId || ''),
            landGunta: Number(d.landGunta) || 0,
            hourlyRate: Number(d.hourlyRate) || 150,
            openingBalance: Number(d.openingBalance) || 0,
            phone: String(d.phone || ''),
            createdAt: Number(d.createdAtMs) || Date.now(),
            updatedAt: Number(d.updatedAtMs) || Date.now(),
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);
      callbacks.onFarmers(list);
    },
    (err) => reportErr(err, OperationType.LIST, farmersPath)
  );

  // 3. Completed irrigation sessions collection (scoped + bounded)
  const sessionsPath = `users/${uid}/sessions`;
  const unsubSessions = onSnapshot(
    query(collection(db, sessionsPath), where('ownerId', '==', uid), limit(500)),
    { includeMetadataChanges: true },
    (snap) => {
      emitMeta('sessions', snap.metadata.hasPendingWrites, snap.metadata.fromCache);
      const list: IrrigationSession[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            farmerId: String(d.farmerId || ''),
            farmerName: String(d.farmerName || ''),
            village: String(d.village || ''),
            fieldId: String(d.fieldId || ''),
            hourlyRate: Number(d.hourlyRate) || 0,
            startedAt: Number(d.startedAt) || 0,
            finishedAt: Number(d.finishedAt) || 0,
            segments: Array.isArray(d.segments) ? (d.segments as TimerSegment[]) : [],
            totalRunningSeconds: Number(d.totalRunningSeconds) || 0,
            totalPausedSeconds: Number(d.totalPausedSeconds) || 0,
            totalAmount: Number(d.totalAmount) || 0,
            notes: String(d.notes || ''),
          };
        })
        .sort((a, b) => b.startedAt - a.startedAt);
      callbacks.onSessions(list);
    },
    (err) => reportErr(err, OperationType.LIST, sessionsPath)
  );

  // 4. Payments collection (scoped + bounded)
  const paymentsPath = `users/${uid}/payments`;
  const unsubPayments = onSnapshot(
    query(collection(db, paymentsPath), where('ownerId', '==', uid), limit(500)),
    { includeMetadataChanges: true },
    (snap) => {
      emitMeta('payments', snap.metadata.hasPendingWrites, snap.metadata.fromCache);
      const list: PaymentRecord[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            farmerId: String(d.farmerId || ''),
            farmerName: String(d.farmerName || ''),
            amount: Number(d.amount) || 0,
            date: Number(d.date) || 0,
            method: (d.method === 'upi' || d.method === 'bank' ? d.method : 'cash') as
              | 'cash'
              | 'upi'
              | 'bank',
            note: String(d.note || ''),
            sessionId: d.sessionId ? String(d.sessionId) : undefined,
          };
        })
        .sort((a, b) => b.date - a.date);
      callbacks.onPayments(list);
    },
    (err) => reportErr(err, OperationType.LIST, paymentsPath)
  );

  // 5. Engine service records collection (scoped + bounded)
  const servicesPath = `users/${uid}/services`;
  const unsubServices = onSnapshot(
    query(collection(db, servicesPath), where('ownerId', '==', uid), limit(200)),
    { includeMetadataChanges: true },
    (snap) => {
      emitMeta('services', snap.metadata.hasPendingWrites, snap.metadata.fromCache);
      const list: ServiceRecord[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            date: Number(d.date) || 0,
            engineHoursAtService: Number(d.engineHoursAtService) || 0,
            workDone: String(d.workDone || ''),
            cost: Number(d.cost) || 0,
            notes: String(d.notes || ''),
          };
        })
        .sort((a, b) => b.date - a.date);
      callbacks.onServices(list);
    },
    (err) => reportErr(err, OperationType.LIST, servicesPath)
  );

  // 6. Single Active Timer lock document (cross-device live sync & recovery)
  const timerPath = `users/${uid}/runtime/activeTimer`;
  const unsubTimer = onSnapshot(
    doc(db, 'users', uid, 'runtime', 'activeTimer'),
    { includeMetadataChanges: true },
    (snap) => {
      emitMeta('timer', snap.metadata.hasPendingWrites, snap.metadata.fromCache);
      if (!snap.exists()) {
        callbacks.onActiveTimer(null, false);
        return;
      }
      const d = snap.data();
      if (d.active === true && (d.status === 'running' || d.status === 'paused')) {
        const active: ActiveSession = {
          id: String(d.sessionId || ''),
          farmerId: String(d.farmerId || ''),
          farmerName: String(d.farmerName || ''),
          village: String(d.village || ''),
          fieldId: String(d.fieldId || ''),
          hourlyRate: Number(d.hourlyRate) || 0,
          createdAt: Number(d.createdAtMs) || Date.now(),
          status: d.status,
          segments: Array.isArray(d.segments) ? (d.segments as TimerSegment[]) : [],
          notes: String(d.notes || ''),
        };
        const fromRemote = Boolean(d.deviceId && d.deviceId !== deviceId);
        callbacks.onActiveTimer(active, fromRemote);
      } else {
        callbacks.onActiveTimer(null, false);
      }
    },
    (err) => reportErr(err, OperationType.GET, timerPath)
  );

  return () => {
    unsubUser();
    unsubFarmers();
    unsubSessions();
    unsubPayments();
    unsubServices();
    unsubTimer();
  };
}

export async function cloudSaveFarmer(uid: string, farmer: Farmer, isNew: boolean): Promise<void> {
  const safeId = sanitizeId(farmer.id, 'farmer');
  const path = `users/${uid}/farmers/${safeId}`;
  const ref = doc(db, 'users', uid, 'farmers', safeId);

  try {
    if (isNew) {
      await setDoc(ref, {
        id: safeId,
        ownerId: uid,
        name: clampStr(farmer.name, 120),
        village: clampStr(farmer.village, 120),
        fieldId: clampStr(farmer.fieldId, 120),
        landGunta: Math.max(0, Number(farmer.landGunta) || 0),
        hourlyRate: Math.max(1, Number(farmer.hourlyRate) || 150),
        openingBalance: Number(farmer.openingBalance) || 0,
        phone: clampStr(farmer.phone || '', 24),
        createdAtMs: Math.max(1, Math.floor(farmer.createdAt || Date.now())),
        updatedAtMs: Math.max(1, Math.floor(farmer.updatedAt || Date.now())),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: clampStr(farmer.name, 120),
        village: clampStr(farmer.village, 120),
        fieldId: clampStr(farmer.fieldId, 120),
        landGunta: Math.max(0, Number(farmer.landGunta) || 0),
        hourlyRate: Math.max(1, Number(farmer.hourlyRate) || 150),
        openingBalance: Number(farmer.openingBalance) || 0,
        phone: clampStr(farmer.phone || '', 24),
        updatedAtMs: Math.max(1, Math.floor(farmer.updatedAt || Date.now())),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function cloudStartActiveTimer(
  uid: string,
  session: ActiveSession
): Promise<{ started: boolean; conflictMessage?: string }> {
  const path = `users/${uid}/runtime/activeTimer`;
  const timerRef = doc(db, 'users', uid, 'runtime', 'activeTimer');
  const deviceId = getOrCreateDeviceId();

  const payload = {
    ownerId: uid,
    active: true,
    status: 'running' as const,
    sessionId: sanitizeId(session.id, 'sess'),
    farmerId: sanitizeId(session.farmerId, 'farmer'),
    farmerName: clampStr(session.farmerName, 120),
    village: clampStr(session.village, 120),
    fieldId: clampStr(session.fieldId, 120),
    hourlyRate: Math.max(1, Number(session.hourlyRate) || 150),
    createdAtMs: Math.max(1, Math.floor(session.createdAt)),
    segments: sanitizeSegments(session.segments),
    notes: clampStr(session.notes, 300),
    deviceId,
    updatedAt: serverTimestamp(),
  };

  try {
    // Offline fast-path: Firestore offline cache queues setDoc/updateDoc seamlessly
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await setDoc(timerRef, payload);
      return { started: true };
    }

    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(timerRef);
      if (snap.exists() && snap.data().active === true) {
        return {
          started: false,
          conflictMessage: `किसी अन्य डिवाइस पर ${snap.data().farmerName || 'एक किसान'} का सत्र पहले से चल रहा है।`,
        };
      }
      if (!snap.exists()) {
        tx.set(timerRef, payload);
      } else {
        tx.update(timerRef, {
          active: payload.active,
          status: payload.status,
          sessionId: payload.sessionId,
          farmerId: payload.farmerId,
          farmerName: payload.farmerName,
          village: payload.village,
          fieldId: payload.fieldId,
          hourlyRate: payload.hourlyRate,
          createdAtMs: payload.createdAtMs,
          segments: payload.segments,
          notes: payload.notes,
          deviceId: payload.deviceId,
          updatedAt: serverTimestamp(),
        });
      }
      return { started: true };
    });

    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudUpdateActiveTimerStatus(
  uid: string,
  status: 'running' | 'paused',
  segments: TimerSegment[]
): Promise<void> {
  const path = `users/${uid}/runtime/activeTimer`;
  const timerRef = doc(db, 'users', uid, 'runtime', 'activeTimer');
  try {
    await updateDoc(timerRef, {
      status,
      segments: sanitizeSegments(segments),
      deviceId: getOrCreateDeviceId(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cloudFinishSessionAtomic(
  uid: string,
  completedSession: IrrigationSession,
  immediatePayment: PaymentRecord | null
): Promise<void> {
  const sessionId = sanitizeId(completedSession.id, 'sess');
  const path = `users/${uid}/sessions/${sessionId}`;

  try {
    const batch = writeBatch(db);

    const sessionRef = doc(db, 'users', uid, 'sessions', sessionId);
    batch.set(sessionRef, {
      id: sessionId,
      ownerId: uid,
      farmerId: sanitizeId(completedSession.farmerId, 'farmer'),
      farmerName: clampStr(completedSession.farmerName, 120),
      village: clampStr(completedSession.village, 120),
      fieldId: clampStr(completedSession.fieldId, 120),
      hourlyRate: Math.max(1, Number(completedSession.hourlyRate) || 150),
      startedAt: Math.max(1, Math.floor(completedSession.startedAt)),
      finishedAt: Math.max(
        Math.floor(completedSession.startedAt),
        Math.floor(completedSession.finishedAt)
      ),
      segments: sanitizeSegments(completedSession.segments),
      totalRunningSeconds: Math.max(0, Math.floor(completedSession.totalRunningSeconds)),
      totalPausedSeconds: Math.max(0, Math.floor(completedSession.totalPausedSeconds)),
      totalAmount: Math.max(0, Number(completedSession.totalAmount) || 0),
      notes: clampStr(completedSession.notes, 300),
      status: 'completed',
      createdAt: serverTimestamp(),
    });

    if (immediatePayment && immediatePayment.amount > 0) {
      const payId = sanitizeId(immediatePayment.id, 'pay');
      const payRef = doc(db, 'users', uid, 'payments', payId);
      batch.set(payRef, {
        id: payId,
        ownerId: uid,
        farmerId: sanitizeId(immediatePayment.farmerId, 'farmer'),
        farmerName: clampStr(immediatePayment.farmerName, 120),
        amount: Math.max(0.01, Number(immediatePayment.amount)),
        date: Math.max(1, Math.floor(immediatePayment.date)),
        method: immediatePayment.method,
        note: clampStr(immediatePayment.note, 300),
        sessionId,
        createdAt: serverTimestamp(),
      });
    }

    const timerRef = doc(db, 'users', uid, 'runtime', 'activeTimer');
    const idle = makeIdleTimerPayload(uid, getOrCreateDeviceId());
    batch.update(timerRef, {
      active: idle.active,
      status: idle.status,
      sessionId: idle.sessionId,
      farmerId: idle.farmerId,
      farmerName: idle.farmerName,
      village: idle.village,
      fieldId: idle.fieldId,
      hourlyRate: idle.hourlyRate,
      createdAtMs: idle.createdAtMs,
      segments: idle.segments,
      notes: idle.notes,
      deviceId: idle.deviceId,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudDiscardActiveTimer(uid: string): Promise<void> {
  const path = `users/${uid}/runtime/activeTimer`;
  const timerRef = doc(db, 'users', uid, 'runtime', 'activeTimer');
  const idle = makeIdleTimerPayload(uid, getOrCreateDeviceId());
  try {
    await updateDoc(timerRef, {
      active: idle.active,
      status: idle.status,
      sessionId: idle.sessionId,
      farmerId: idle.farmerId,
      farmerName: idle.farmerName,
      village: idle.village,
      fieldId: idle.fieldId,
      hourlyRate: idle.hourlyRate,
      createdAtMs: idle.createdAtMs,
      segments: idle.segments,
      notes: idle.notes,
      deviceId: idle.deviceId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cloudAddPayment(uid: string, payment: PaymentRecord): Promise<void> {
  const payId = sanitizeId(payment.id, 'pay');
  const path = `users/${uid}/payments/${payId}`;
  const ref = doc(db, 'users', uid, 'payments', payId);
  try {
    const data: Record<string, unknown> = {
      id: payId,
      ownerId: uid,
      farmerId: sanitizeId(payment.farmerId, 'farmer'),
      farmerName: clampStr(payment.farmerName, 120),
      amount: Math.max(0.01, Number(payment.amount)),
      date: Math.max(1, Math.floor(payment.date)),
      method: payment.method,
      note: clampStr(payment.note, 300),
      createdAt: serverTimestamp(),
    };
    if (payment.sessionId) {
      data.sessionId = clampStr(payment.sessionId, 128);
    }
    await setDoc(ref, data);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function cloudAddServiceRecord(
  uid: string,
  record: ServiceRecord
): Promise<void> {
  const srvId = sanitizeId(record.id, 'srv');
  const path = `users/${uid}/services/${srvId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'services', srvId), {
      id: srvId,
      ownerId: uid,
      date: Math.max(1, Math.floor(record.date)),
      engineHoursAtService: Math.max(0, Number(record.engineHoursAtService) || 0),
      workDone: clampStr(record.workDone || 'नियमित सर्विस', 300),
      cost: Math.max(0, Number(record.cost) || 0),
      notes: clampStr(record.notes, 300),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', uid), {
      lastServiceEngineHours: Math.max(0, Number(record.engineHoursAtService) || 0),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudUpdateSettings(
  uid: string,
  fields: Partial<Pick<AppSettings, 'serviceIntervalHours' | 'initialEngineHoursOffset'>>
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (fields.serviceIntervalHours !== undefined) {
    payload.serviceIntervalHours = fields.serviceIntervalHours === 150 ? 150 : 100;
  }
  if (fields.initialEngineHoursOffset !== undefined) {
    payload.initialEngineHoursOffset = Math.max(0, Number(fields.initialEngineHoursOffset) || 0);
  }
  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Uploads local offline records (or restored JSON backup) into the user's cloud account.
 * Skips any document ID that already exists in cloud to strictly prevent duplicates.
 */
export async function cloudMergeLocalData(
  uid: string,
  localState: AppStateData,
  existingIds: {
    farmerIds: Set<string>;
    sessionIds: Set<string>;
    paymentIds: Set<string>;
    serviceIds: Set<string>;
  }
): Promise<{ uploadedCount: number }> {
  let uploadedCount = 0;

  try {
    // 1. Upload missing farmers first so relational farmerExists() checks pass
    const newFarmers = localState.farmers.filter(
      (f) => !existingIds.farmerIds.has(sanitizeId(f.id, 'farmer'))
    );
    for (let i = 0; i < newFarmers.length; i += 400) {
      const batch = writeBatch(db);
      for (const f of newFarmers.slice(i, i + 400)) {
        const safeId = sanitizeId(f.id, 'farmer');
        batch.set(doc(db, 'users', uid, 'farmers', safeId), {
          id: safeId,
          ownerId: uid,
          name: clampStr(f.name, 120),
          village: clampStr(f.village, 120),
          fieldId: clampStr(f.fieldId, 120),
          landGunta: Math.max(0, Number(f.landGunta) || 0),
          hourlyRate: Math.max(1, Number(f.hourlyRate) || 150),
          openingBalance: Number(f.openingBalance) || 0,
          phone: clampStr(f.phone || '', 24),
          createdAtMs: Math.max(1, Math.floor(f.createdAt || Date.now())),
          updatedAtMs: Math.max(1, Math.floor(f.updatedAt || Date.now())),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        existingIds.farmerIds.add(safeId);
        uploadedCount += 1;
      }
      await batch.commit();
    }

    // 2. Upload missing sessions, payments, services in batches
    const ops: Array<() => void> = [];
    const batchItems: Array<{
      ref: ReturnType<typeof doc>;
      data: Record<string, unknown>;
    }> = [];

    for (const s of localState.sessions) {
      const safeId = sanitizeId(s.id, 'sess');
      const safeFarmerId = sanitizeId(s.farmerId, 'farmer');
      if (existingIds.sessionIds.has(safeId) || !existingIds.farmerIds.has(safeFarmerId)) continue;
      batchItems.push({
        ref: doc(db, 'users', uid, 'sessions', safeId),
        data: {
          id: safeId,
          ownerId: uid,
          farmerId: safeFarmerId,
          farmerName: clampStr(s.farmerName, 120),
          village: clampStr(s.village, 120),
          fieldId: clampStr(s.fieldId, 120),
          hourlyRate: Math.max(1, Number(s.hourlyRate) || 150),
          startedAt: Math.max(1, Math.floor(s.startedAt)),
          finishedAt: Math.max(Math.floor(s.startedAt), Math.floor(s.finishedAt)),
          segments: sanitizeSegments(s.segments),
          totalRunningSeconds: Math.max(0, Math.floor(s.totalRunningSeconds)),
          totalPausedSeconds: Math.max(0, Math.floor(s.totalPausedSeconds)),
          totalAmount: Math.max(0, Number(s.totalAmount) || 0),
          notes: clampStr(s.notes, 300),
          status: 'completed',
          createdAt: serverTimestamp(),
        },
      });
    }

    for (const p of localState.payments) {
      const safeId = sanitizeId(p.id, 'pay');
      const safeFarmerId = sanitizeId(p.farmerId, 'farmer');
      if (existingIds.paymentIds.has(safeId) || !existingIds.farmerIds.has(safeFarmerId)) continue;
      const data: Record<string, unknown> = {
        id: safeId,
        ownerId: uid,
        farmerId: safeFarmerId,
        farmerName: clampStr(p.farmerName, 120),
        amount: Math.max(0.01, Number(p.amount)),
        date: Math.max(1, Math.floor(p.date)),
        method: p.method,
        note: clampStr(p.note, 300),
        createdAt: serverTimestamp(),
      };
      if (p.sessionId) data.sessionId = clampStr(p.sessionId, 128);
      batchItems.push({ ref: doc(db, 'users', uid, 'payments', safeId), data });
    }

    for (const srv of localState.services) {
      const safeId = sanitizeId(srv.id, 'srv');
      if (existingIds.serviceIds.has(safeId)) continue;
      batchItems.push({
        ref: doc(db, 'users', uid, 'services', safeId),
        data: {
          id: safeId,
          ownerId: uid,
          date: Math.max(1, Math.floor(srv.date)),
          engineHoursAtService: Math.max(0, Number(srv.engineHoursAtService) || 0),
          workDone: clampStr(srv.workDone || 'नियमित सर्विस', 300),
          cost: Math.max(0, Number(srv.cost) || 0),
          notes: clampStr(srv.notes, 300),
          createdAt: serverTimestamp(),
        },
      });
    }

    void ops;
    for (let i = 0; i < batchItems.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of batchItems.slice(i, i + 400)) {
        batch.set(item.ref, item.data);
        uploadedCount += 1;
      }
      await batch.commit();
    }

    // 3. Sync settings if new account
    await updateDoc(doc(db, 'users', uid), {
      serviceIntervalHours: localState.settings.serviceIntervalHours === 150 ? 150 : 100,
      initialEngineHoursOffset: Math.max(
        0,
        Number(localState.settings.initialEngineHoursOffset) || 0
      ),
      lastServiceEngineHours: Math.max(0, Number(localState.settings.lastServiceEngineHours) || 0),
      updatedAt: serverTimestamp(),
    });

    return { uploadedCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}
