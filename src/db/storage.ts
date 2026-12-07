import type {
  ActiveSession,
  AppSettings,
  AppStateData,
  BackupPayload,
  Farmer,
  IrrigationSession,
  PaymentRecord,
  ServiceRecord,
} from '../types';
import { calculatePayment } from '../utils/timerMath';

const DB_NAME = 'PumpSetManagerDB';
const DB_VERSION = 1;
const STORE_STATE = 'appState';
const STATE_KEY = 'primary';

const LS_ACTIVE_SESSION_KEY = 'pumpset_active_session_v1';
const LS_FALLBACK_STATE_KEY = 'pumpset_full_state_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  serviceIntervalHours: 100,
  initialEngineHoursOffset: 0,
  lastServiceEngineHours: 0,
  seeded: false,
  operatorName: 'पंपसेट संचालक',
};

function createInitialSeedData(): AppStateData {
  const now = Date.now();
  const hour = 3600 * 1000;
  const day = 24 * hour;

  const farmers: Farmer[] = [
    {
      id: 'farmer-ramprasad',
      name: 'रामप्रसाद वर्मा',
      village: 'रामपुर कलां',
      fieldId: 'नहर के पास (प्लॉट 1)',
      landGunta: 40,
      hourlyRate: 150,
      openingBalance: 450,
      phone: '9826142011',
      createdAt: now - 15 * day,
      updatedAt: now - 15 * day,
    },
    {
      id: 'farmer-suresh',
      name: 'सुरेश पटेल',
      village: 'गोपालपुर',
      fieldId: 'तालाब वाला खेत',
      landGunta: 60,
      hourlyRate: 180,
      openingBalance: 0,
      phone: '9425308712',
      createdAt: now - 12 * day,
      updatedAt: now - 12 * day,
    },
    {
      id: 'farmer-mahesh',
      name: 'महेश यादव',
      village: 'रामपुर कलां',
      fieldId: 'पश्चिम मेड़ (खेत 3)',
      landGunta: 32,
      hourlyRate: 200,
      openingBalance: 600,
      phone: '9754210098',
      createdAt: now - 10 * day,
      updatedAt: now - 10 * day,
    },
    {
      id: 'farmer-dinesh',
      name: 'दिनेश ठाकुर',
      village: 'बेलगांव',
      fieldId: 'बोरिंग रोड खेत',
      landGunta: 50,
      hourlyRate: 250,
      openingBalance: 250,
      phone: '9981432090',
      createdAt: now - 8 * day,
      updatedAt: now - 8 * day,
    },
  ];

  // Today's completed morning session + earlier sessions
  const todayStart = new Date();
  todayStart.setHours(6, 30, 0, 0);
  const s1Start = todayStart.getTime();
  const s1Seg1End = s1Start + 90 * 60 * 1000; // 1h 30m
  const s1Seg2Start = s1Seg1End + 15 * 60 * 1000; // 15m pause
  const s1Seg2End = s1Seg2Start + 60 * 60 * 1000; // 1h -> total 2h 30m = 9000s => ₹375.00

  const sessions: IrrigationSession[] = [
    {
      id: 'sess-today-1',
      farmerId: 'farmer-ramprasad',
      farmerName: 'रामप्रसाद वर्मा',
      village: 'रामपुर कलां',
      fieldId: 'नहर के पास (प्लॉट 1)',
      hourlyRate: 150,
      startedAt: s1Start,
      finishedAt: s1Seg2End,
      segments: [
        { startedAt: s1Start, stoppedAt: s1Seg1End },
        { startedAt: s1Seg2Start, stoppedAt: s1Seg2End },
      ],
      totalRunningSeconds: 9000, // 2h 30m
      totalPausedSeconds: 900, // 15m pause excluded
      totalAmount: calculatePayment(9000, 150), // ₹375.00
      notes: 'गेहूं की पहली सिंचाई पूर्ण',
    },
    {
      id: 'sess-yest-1',
      farmerId: 'farmer-suresh',
      farmerName: 'सुरेश पटेल',
      village: 'गोपालपुर',
      fieldId: 'तालाब वाला खेत',
      hourlyRate: 180,
      startedAt: now - day - 5 * hour,
      finishedAt: now - day - 1.5 * hour,
      segments: [{ startedAt: now - day - 5 * hour, stoppedAt: now - day - 1.5 * hour }],
      totalRunningSeconds: 12600, // 3h 30m
      totalPausedSeconds: 0,
      totalAmount: calculatePayment(12600, 180), // ₹630.00
      notes: 'चना खेत पानी',
    },
    {
      id: 'sess-3d-1',
      farmerId: 'farmer-mahesh',
      farmerName: 'महेश यादव',
      village: 'रामपुर कलां',
      fieldId: 'पश्चिम मेड़ (खेत 3)',
      hourlyRate: 200,
      startedAt: now - 3 * day - 4 * hour,
      finishedAt: now - 3 * day - 1 * hour,
      segments: [{ startedAt: now - 3 * day - 4 * hour, stoppedAt: now - 3 * day - 1 * hour }],
      totalRunningSeconds: 10800, // 3h 00m
      totalPausedSeconds: 0,
      totalAmount: calculatePayment(10800, 200), // ₹600.00
      notes: 'सब्जी क्यारी सिंचाई',
    },
    {
      id: 'sess-5d-1',
      farmerId: 'farmer-dinesh',
      farmerName: 'दिनेश ठाकुर',
      village: 'बेलगांव',
      fieldId: 'बोरिंग रोड खेत',
      hourlyRate: 250,
      startedAt: now - 5 * day - 6 * hour,
      finishedAt: now - 5 * day - 2 * hour,
      segments: [{ startedAt: now - 5 * day - 6 * hour, stoppedAt: now - 5 * day - 2 * hour }],
      totalRunningSeconds: 14400, // 4h 00m
      totalPausedSeconds: 0,
      totalAmount: calculatePayment(14400, 250), // ₹1000.00
      notes: 'गन्ना खेत सिंचाई',
    },
  ];

  const payments: PaymentRecord[] = [
    {
      id: 'pay-1',
      farmerId: 'farmer-ramprasad',
      farmerName: 'रामप्रसाद वर्मा',
      amount: 500,
      date: now - 2 * day,
      method: 'cash',
      note: 'नकद जमा',
    },
    {
      id: 'pay-2',
      farmerId: 'farmer-suresh',
      farmerName: 'सुरेश पटेल',
      amount: 400,
      date: now - day,
      method: 'upi',
      note: 'UPI द्वारा प्राप्त',
    },
    {
      id: 'pay-3',
      farmerId: 'farmer-dinesh',
      farmerName: 'दिनेश ठाकुर',
      amount: 750,
      date: now - 4 * day,
      method: 'cash',
      note: 'आंशिक भुगतान',
    },
  ];

  const services: ServiceRecord[] = [
    {
      id: 'srv-1',
      date: now - 28 * day,
      engineHoursAtService: 80,
      workDone: 'इंजन ऑयल बदला, डीज़ल फ़िल्टर व एयर फ़िल्टर सफ़ाई',
      cost: 1250,
      notes: 'अगली सर्विस 100 घंटे बाद',
    },
  ];

  return {
    farmers,
    sessions,
    payments,
    services,
    settings: {
      serviceIntervalHours: 100,
      initialEngineHoursOffset: 158, // 158 + 13 hrs logged = ~171 hrs total; 91 hrs since 80h service (9 hrs remaining!)
      lastServiceEngineHours: 80,
      seeded: true,
      operatorName: 'पंपसेट संचालक',
    },
    activeSession: null,
  };
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_STATE)) {
        db.createObjectStore(STORE_STATE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export function saveActiveSessionSync(session: ActiveSession | null): void {
  try {
    if (session) {
      localStorage.setItem(LS_ACTIVE_SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(LS_ACTIVE_SESSION_KEY);
    }
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function loadActiveSessionSync(): ActiveSession | null {
  try {
    const raw = localStorage.getItem(LS_ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveSession;
    if (parsed && parsed.id && parsed.farmerId && Array.isArray(parsed.segments)) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export async function saveAppState(state: AppStateData): Promise<void> {
  // 1. Always mirror active session synchronously for instant restart/crash recovery
  saveActiveSessionSync(state.activeSession);

  // 2. Mirror full state to localStorage as immediate atomic backup
  try {
    localStorage.setItem(LS_FALLBACK_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore if larger than localStorage quota; IndexedDB handles large datasets
  }

  // 3. Persist to IndexedDB primary offline database
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readwrite');
      const store = tx.objectStore(STORE_STATE);
      store.put(state, STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // localStorage mirror already saved
  }
}

export async function loadAppState(): Promise<{
  state: AppStateData;
  recoveredActiveSession: boolean;
}> {
  let loaded: AppStateData | null = null;

  // 1. Try IndexedDB first
  try {
    const db = await openDB();
    loaded = await new Promise<AppStateData | null>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readonly');
      const store = tx.objectStore(STORE_STATE);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve((req.result as AppStateData) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    loaded = null;
  }

  // 2. Fallback to localStorage if IndexedDB was empty or unavailable
  if (!loaded) {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_STATE_KEY);
      if (raw) {
        loaded = JSON.parse(raw) as AppStateData;
      }
    } catch {
      loaded = null;
    }
  }

  // 3. Seed realistic initial data only on very first launch
  if (!loaded) {
    const seeded = createInitialSeedData();
    await saveAppState(seeded);
    return { state: seeded, recoveredActiveSession: false };
  }

  // 4. Reconcile synchronous activeSession mirror (handles abrupt app kill before IDB commit)
  const syncActive = loadActiveSessionSync();
  const activeSession = syncActive ?? loaded.activeSession ?? null;

  const normalized: AppStateData = {
    farmers: Array.isArray(loaded.farmers) ? loaded.farmers : [],
    sessions: Array.isArray(loaded.sessions) ? loaded.sessions : [],
    payments: Array.isArray(loaded.payments) ? loaded.payments : [],
    services: Array.isArray(loaded.services) ? loaded.services : [],
    settings: { ...DEFAULT_SETTINGS, ...(loaded.settings || {}) },
    activeSession,
  };

  return {
    state: normalized,
    recoveredActiveSession: activeSession !== null,
  };
}

export function createEmptyState(): AppStateData {
  return {
    farmers: [],
    sessions: [],
    payments: [],
    services: [],
    settings: {
      serviceIntervalHours: 100,
      initialEngineHoursOffset: 0,
      lastServiceEngineHours: 0,
      seeded: true,
      operatorName: 'पंपसेट संचालक',
    },
    activeSession: null,
  };
}

export function buildBackupJSON(state: AppStateData): string {
  const payload: BackupPayload = {
    app: 'PumpSet Manager',
    schemaVersion: 1,
    exportedAt: Date.now(),
    data: state,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseAndValidateBackupJSON(rawText: string): {
  ok: true;
  payload: BackupPayload;
} | {
  ok: false;
  error: string;
} {
  try {
    const parsed = JSON.parse(rawText) as Partial<BackupPayload>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'अमान्य बैकअप फ़ाइल प्रारूप।' };
    }
    if (parsed.app !== 'PumpSet Manager' || !parsed.data) {
      return { ok: false, error: 'यह PumpSet Manager की वैध बैकअप फ़ाइल नहीं है।' };
    }
    const d = parsed.data;
    if (
      !Array.isArray(d.farmers) ||
      !Array.isArray(d.sessions) ||
      !Array.isArray(d.payments) ||
      !Array.isArray(d.services)
    ) {
      return { ok: false, error: 'बैकअप फ़ाइल में आवश्यक डेटा तालिकाएँ अधूरी हैं।' };
    }
    return {
      ok: true,
      payload: {
        app: 'PumpSet Manager',
        schemaVersion: 1,
        exportedAt: typeof parsed.exportedAt === 'number' ? parsed.exportedAt : Date.now(),
        data: {
          farmers: d.farmers,
          sessions: d.sessions,
          payments: d.payments,
          services: d.services,
          settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) },
          activeSession: d.activeSession ?? null,
        },
      },
    };
  } catch {
    return { ok: false, error: 'JSON फ़ाइल पढ़ने में त्रुटि। कृपया सही बैकअप फ़ाइल चुनें।' };
  }
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
