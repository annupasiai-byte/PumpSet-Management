import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Cloud,
  CloudOff,
  FileBarChart2,
  LayoutDashboard,
  RefreshCw,
  Timer,
  Users,
  Wrench,
} from 'lucide-react';
import type {
  ActiveSession,
  AppStateData,
  BackupPayload,
  Farmer,
  IrrigationSession,
  PaymentMethod,
  PaymentRecord,
  ServiceRecord,
  TabId,
} from './types';
import {
  createEmptyState,
  DEFAULT_SETTINGS,
  generateId,
  loadActiveSessionSync,
  loadAppState,
  saveAppState,
} from './db/storage';
import { auth, testFirestoreConnection } from './firebase/config';
import {
  cloudAddPayment,
  cloudAddServiceRecord,
  cloudDiscardActiveTimer,
  cloudFinishSessionAtomic,
  cloudMergeLocalData,
  cloudSaveFarmer,
  cloudStartActiveTimer,
  cloudUpdateActiveTimerStatus,
  cloudUpdateSettings,
  ensureUserCloudProfile,
  getSavedLastSyncAt,
  isUserVerifiedForCloud,
  saveLastSyncAt,
  subscribeToUserCloud,
  type CloudSyncStatus,
} from './firebase/cloudSync';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  buildFarmerLedgerSummaries,
  calculatePayment,
  computePausedSeconds,
  computeRunningSeconds,
  formatClockHMS,
  roundTo2,
} from './utils/timerMath';
import { DashboardView } from './components/DashboardView';
import { TimerView } from './components/TimerView';
import { FarmersView } from './components/FarmersView';
import { FarmerFormModal } from './components/FarmerFormModal';
import { ServiceView } from './components/ServiceView';
import { ReportsView } from './components/ReportsView';
import { CloudAuthModal } from './components/CloudAuthModal';
import { OfflineNotice } from './components/PWAInstallButton';

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'डैशबोर्ड', shortLabel: 'मुख्य', icon: LayoutDashboard },
  { id: 'timer', label: 'टाइमर', shortLabel: 'टाइमर', icon: Timer },
  { id: 'farmers', label: 'किसान खाता', shortLabel: 'किसान', icon: Users },
  { id: 'service', label: 'सर्विस', shortLabel: 'सर्विस', icon: Wrench },
  { id: 'reports', label: 'रिपोर्ट', shortLabel: 'रिपोर्ट', icon: FileBarChart2 },
];

export default function App() {
  const [state, setState] = useState<AppStateData>(() => ({
    farmers: [],
    sessions: [],
    payments: [],
    services: [],
    settings: DEFAULT_SETTINGS,
    activeSession: loadActiveSessionSync(),
  }));
  const [isLoaded, setIsLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [recoveredNotice, setRecoveredNotice] = useState(false);

  // Firebase Cloud Auth & Live Sync state
  const isOnline = useOnlineStatus();
  const [authReady, setAuthReady] = useState(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [syncMeta, setSyncMeta] = useState<{ hasPendingWrites: boolean; fromCache: boolean }>({
    hasPendingWrites: false,
    fromCache: false,
  });
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(() => getSavedLastSyncAt());
  const [syncError, setSyncError] = useState<string | undefined>(undefined);

  // Keep snapshot of local pre-login state for safe one-tap/first-time cloud migration
  const localSnapshotRef = useRef<AppStateData | null>(null);
  const stateRef = useRef<AppStateData>(state);
  stateRef.current = state;

  // Contextual navigation & modal state
  const [selectedFarmerId, setSelectedFarmerId] = useState<string | null>(null);
  const [timerPreselectFarmerId, setTimerPreselectFarmerId] = useState<string | null>(null);
  const [farmerModalTarget, setFarmerModalTarget] = useState<Farmer | null | 'new'>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 3500);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  // 1. Validate Firestore connectivity on boot & load local IndexedDB cache
  useEffect(() => {
    void testFirestoreConnection();

    let mounted = true;
    loadAppState().then(({ state: loadedState, recoveredActiveSession }) => {
      if (!mounted) return;
      localSnapshotRef.current = loadedState;
      setState(loadedState);
      setIsLoaded(true);
      if (recoveredActiveSession) {
        setRecoveredNotice(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // 2. Listen to Firebase Authentication state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setCloudUser(firebaseUser);
      setAuthReady(true);
      setSyncError(undefined);
    });
    return unsub;
  }, []);

  const isCloudActive = authReady && isUserVerifiedForCloud(cloudUser);
  const cloudUid = isCloudActive && cloudUser ? cloudUser.uid : null;

  // 3. Subscribe to real-time Cloud Firestore streams when authenticated & verified
  useEffect(() => {
    if (!isLoaded || !cloudUid || !cloudUser) return;

    let unsubCloud: (() => void) | null = null;
    let cancelled = false;

    const initCloud = async () => {
      try {
        const localBeforeLogin = localSnapshotRef.current || stateRef.current;
        const { isNewAccount } = await ensureUserCloudProfile(
          cloudUser,
          localBeforeLogin.settings
        );

        if (cancelled) return;

        // First-time cloud account creation: safely upload existing local records so nothing is lost
        if (isNewAccount && localBeforeLogin.farmers.length > 0) {
          await cloudMergeLocalData(cloudUid, localBeforeLogin, {
            farmerIds: new Set(),
            sessionIds: new Set(),
            paymentIds: new Set(),
            serviceIds: new Set(),
          });
          showToast('आपके लोकल रिकॉर्ड क्लाउड अकाउंट में सुरक्षित अपलोड हो गए।');
        }

        if (cancelled) return;

        unsubCloud = subscribeToUserCloud(cloudUid, {
          onSettings: (cloudSettings) => {
            setState((prev) => {
              const next: AppStateData = {
                ...prev,
                settings: { ...prev.settings, ...cloudSettings },
              };
              void saveAppState(next);
              return next;
            });
          },
          onFarmers: (farmers) => {
            setState((prev) => {
              const next: AppStateData = { ...prev, farmers };
              void saveAppState(next);
              return next;
            });
          },
          onSessions: (sessions) => {
            setState((prev) => {
              const next: AppStateData = { ...prev, sessions };
              void saveAppState(next);
              return next;
            });
          },
          onPayments: (payments) => {
            setState((prev) => {
              const next: AppStateData = { ...prev, payments };
              void saveAppState(next);
              return next;
            });
          },
          onServices: (services) => {
            setState((prev) => {
              const next: AppStateData = { ...prev, services };
              void saveAppState(next);
              return next;
            });
          },
          onActiveTimer: (activeSession, fromRemoteDevice) => {
            setState((prev) => {
              const next: AppStateData = { ...prev, activeSession };
              void saveAppState(next);
              return next;
            });
            if (activeSession && fromRemoteDevice) {
              setRecoveredNotice(true);
              showToast(`अन्य डिवाइस से सक्रिय सिंचाई सत्र (${activeSession.farmerName}) सिंक हुआ।`);
            }
          },
          onSyncMeta: (meta) => {
            setSyncMeta(meta);
            if (!meta.hasPendingWrites && !meta.fromCache) {
              const ts = Date.now();
              setLastSyncedAt(ts);
              saveLastSyncAt(ts);
            }
          },
          onError: (err) => {
            setSyncError(err.message);
            showToast('क्लाउड सिंक में त्रुटि आई — लोकल डेटा सुरक्षित है।');
          },
        });
      } catch (err) {
        if (!cancelled) {
          setSyncError(err instanceof Error ? err.message : 'क्लाउड कनेक्शन त्रुटि');
        }
      }
    };

    void initCloud();

    return () => {
      cancelled = true;
      if (unsubCloud) unsubCloud();
    };
  }, [isLoaded, cloudUid, cloudUser, showToast]);

  // Computed live CloudSyncStatus
  const syncStatus: CloudSyncStatus = useMemo(() => {
    if (syncError) {
      return {
        state: 'error',
        hasPendingWrites: syncMeta.hasPendingWrites,
        lastSyncedAt,
        errorMessage: syncError,
      };
    }
    if (!isOnline) {
      return {
        state: 'offline',
        hasPendingWrites: syncMeta.hasPendingWrites,
        lastSyncedAt,
      };
    }
    if (syncMeta.hasPendingWrites) {
      return {
        state: 'pending',
        hasPendingWrites: true,
        lastSyncedAt,
      };
    }
    return {
      state: 'synced',
      hasPendingWrites: false,
      lastSyncedAt,
    };
  }, [isOnline, syncMeta, lastSyncedAt, syncError]);

  // Timestamp-driven clock refresh (accurate across backgrounding, screen lock, app close, phone restart)
  useEffect(() => {
    const syncNow = () => setNowMs(Date.now());
    const interval = window.setInterval(syncNow, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncNow();
    };
    window.addEventListener('focus', syncNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Local immediate state commit + IndexedDB mirror
  const commitLocalState = useCallback((updater: (prev: AppStateData) => AppStateData) => {
    setState((prev) => {
      const next = updater(prev);
      void saveAppState(next);
      return next;
    });
  }, []);

  // Computed ledger summaries
  const farmerSummaries = useMemo(
    () => buildFarmerLedgerSummaries(state.farmers, state.sessions, state.payments),
    [state.farmers, state.sessions, state.payments]
  );

  // Total actual engine running hours (excludes all paused time)
  const completedEngineSeconds = useMemo(
    () => state.sessions.reduce((acc, s) => acc + s.totalRunningSeconds, 0),
    [state.sessions]
  );
  const activeRunningSeconds = useMemo(
    () => (state.activeSession ? computeRunningSeconds(state.activeSession.segments, nowMs) : 0),
    [state.activeSession, nowMs]
  );

  const totalEngineHours = roundTo2(
    state.settings.initialEngineHoursOffset +
      (completedEngineSeconds + activeRunningSeconds) / 3600
  );
  const hoursSinceLastService = Math.max(
    0,
    roundTo2(totalEngineHours - state.settings.lastServiceEngineHours)
  );
  const remainingServiceHours = roundTo2(
    state.settings.serviceIntervalHours - hoursSinceLastService
  );

  // TIMER HANDLERS (Dual local + Cloud Firestore atomic sync)
  const handleStartSession = useCallback(
    (farmer: Farmer) => {
      if (state.activeSession) {
        showToast('एक इंजन सत्र पहले से सक्रिय है। कृपया पहले उसे समाप्त करें।');
        setActiveTab('timer');
        return;
      }
      const startTs = Date.now();
      const newSession: ActiveSession = {
        id: generateId('sess'),
        farmerId: farmer.id,
        farmerName: farmer.name,
        village: farmer.village,
        fieldId: farmer.fieldId,
        hourlyRate: farmer.hourlyRate,
        createdAt: startTs,
        status: 'running',
        segments: [{ startedAt: startTs, stoppedAt: null }],
        notes: '',
      };

      setNowMs(startTs);

      if (cloudUid) {
        void cloudStartActiveTimer(cloudUid, newSession)
          .then((res) => {
            if (!res.started && res.conflictMessage) {
              showToast(res.conflictMessage);
              return;
            }
            commitLocalState((prev) => ({ ...prev, activeSession: newSession }));
            showToast(`${farmer.name} के लिए सिंचाई शुरू हुई (क्लाउड सुरक्षित)।`);
          })
          .catch(() => {
            commitLocalState((prev) => ({ ...prev, activeSession: newSession }));
            showToast(`${farmer.name} के लिए सिंचाई शुरू हुई (ऑफ़लाइन सहेजा गया)।`);
          });
      } else {
        commitLocalState((prev) => ({ ...prev, activeSession: newSession }));
        showToast(`${farmer.name} के लिए सिंचाई शुरू हुई।`);
      }
    },
    [state.activeSession, cloudUid, commitLocalState, showToast]
  );

  const handlePauseSession = useCallback(() => {
    const current = stateRef.current.activeSession;
    if (!current || current.status !== 'running') return;
    const pauseTs = Date.now();
    setNowMs(pauseTs);

    const updatedSegments = current.segments.map((seg, idx) =>
      idx === current.segments.length - 1 && seg.stoppedAt === null
        ? { ...seg, stoppedAt: pauseTs }
        : seg
    );

    commitLocalState((prev) => {
      if (!prev.activeSession || prev.activeSession.status !== 'running') return prev;
      return {
        ...prev,
        activeSession: {
          ...prev.activeSession,
          status: 'paused',
          segments: updatedSegments,
        },
      };
    });

    if (cloudUid) {
      void cloudUpdateActiveTimerStatus(cloudUid, 'paused', updatedSegments).catch(() => {
        // Queued offline or handled by error boundary
      });
    }

    showToast('इंजन विराम पर रखा गया — पिछला समय सुरक्षित है।');
  }, [cloudUid, commitLocalState, showToast]);

  const handleResumeSession = useCallback(() => {
    const current = stateRef.current.activeSession;
    if (!current || current.status !== 'paused') return;
    const resumeTs = Date.now();
    setNowMs(resumeTs);

    const updatedSegments = [...current.segments, { startedAt: resumeTs, stoppedAt: null }];

    commitLocalState((prev) => {
      if (!prev.activeSession || prev.activeSession.status !== 'paused') return prev;
      return {
        ...prev,
        activeSession: {
          ...prev.activeSession,
          status: 'running',
          segments: updatedSegments,
        },
      };
    });

    if (cloudUid) {
      void cloudUpdateActiveTimerStatus(cloudUid, 'running', updatedSegments).catch(() => {
        // Queued offline
      });
    }

    showToast('सत्र फिर से शुरू किया गया।');
  }, [cloudUid, commitLocalState, showToast]);

  const handleFinishSession = useCallback(
    (payload: {
      notes: string;
      immediatePaymentAmount: number;
      paymentMethod: PaymentMethod;
    }) => {
      const current = stateRef.current.activeSession;
      if (!current) return;

      const finishTs = Date.now();
      setNowMs(finishTs);

      const closedSegments = current.segments.map((seg) =>
        seg.stoppedAt === null ? { ...seg, stoppedAt: finishTs } : seg
      );
      const totalRunningSeconds = computeRunningSeconds(closedSegments, finishTs);
      const totalPausedSeconds = computePausedSeconds(
        closedSegments,
        current.createdAt,
        finishTs
      );
      const totalAmount = calculatePayment(totalRunningSeconds, current.hourlyRate);

      const completedSession: IrrigationSession = {
        id: current.id,
        farmerId: current.farmerId,
        farmerName: current.farmerName,
        village: current.village,
        fieldId: current.fieldId,
        hourlyRate: current.hourlyRate,
        startedAt: current.createdAt,
        finishedAt: finishTs,
        segments: closedSegments,
        totalRunningSeconds,
        totalPausedSeconds,
        totalAmount,
        notes: payload.notes,
      };

      const immediatePay: PaymentRecord | null =
        payload.immediatePaymentAmount > 0
          ? {
              id: generateId('pay'),
              farmerId: current.farmerId,
              farmerName: current.farmerName,
              amount: roundTo2(payload.immediatePaymentAmount),
              date: finishTs,
              method: payload.paymentMethod,
              note: payload.notes
                ? `सिंचाई समाप्ति पर प्राप्त (${payload.notes})`
                : 'सिंचाई समाप्ति पर प्राप्त',
              sessionId: completedSession.id,
            }
          : null;

      commitLocalState((prev) => ({
        ...prev,
        sessions: [completedSession, ...prev.sessions],
        payments: immediatePay ? [immediatePay, ...prev.payments] : prev.payments,
        activeSession: null,
      }));

      if (cloudUid) {
        void cloudFinishSessionAtomic(cloudUid, completedSession, immediatePay).catch(() => {
          // Persisted locally & queued in Firestore offline cache
        });
      }

      setRecoveredNotice(false);
      showToast('सिंचाई सत्र और बिल खाते में सुरक्षित सहेजा गया।');
    },
    [cloudUid, commitLocalState, showToast]
  );

  const handleDiscardAccidentalSession = useCallback(() => {
    commitLocalState((prev) => ({ ...prev, activeSession: null }));
    if (cloudUid) {
      void cloudDiscardActiveTimer(cloudUid).catch(() => {
        // Queued offline
      });
    }
    setRecoveredNotice(false);
    showToast('अधूरा सत्र रद्द किया गया।');
  }, [cloudUid, commitLocalState, showToast]);

  // FARMER & PAYMENT HANDLERS
  const handleSaveFarmer = useCallback(
    (data: {
      id?: string;
      name: string;
      village: string;
      fieldId: string;
      landGunta: number;
      hourlyRate: number;
      openingBalance: number;
      phone: string;
    }) => {
      const ts = Date.now();
      if (data.id) {
        const existing = stateRef.current.farmers.find((f) => f.id === data.id);
        const updatedFarmer: Farmer = {
          id: data.id,
          name: data.name,
          village: data.village,
          fieldId: data.fieldId,
          landGunta: data.landGunta,
          hourlyRate: data.hourlyRate,
          openingBalance: data.openingBalance,
          phone: data.phone,
          createdAt: existing?.createdAt || ts,
          updatedAt: ts,
        };
        commitLocalState((prev) => ({
          ...prev,
          farmers: prev.farmers.map((f) => (f.id === data.id ? updatedFarmer : f)),
        }));
        if (cloudUid) {
          void cloudSaveFarmer(cloudUid, updatedFarmer, false).catch(() => {});
        }
        showToast('किसान का विवरण अपडेट किया गया।');
      } else {
        const newFarmer: Farmer = {
          id: generateId('farmer'),
          name: data.name,
          village: data.village,
          fieldId: data.fieldId,
          landGunta: data.landGunta,
          hourlyRate: data.hourlyRate,
          openingBalance: data.openingBalance,
          phone: data.phone,
          createdAt: ts,
          updatedAt: ts,
        };
        commitLocalState((prev) => ({
          ...prev,
          farmers: [newFarmer, ...prev.farmers],
        }));
        if (cloudUid) {
          void cloudSaveFarmer(cloudUid, newFarmer, true).catch(() => {});
        }
        setTimerPreselectFarmerId(newFarmer.id);
        showToast(`नया किसान "${newFarmer.name}" जोड़ा गया।`);
      }
      setFarmerModalTarget(null);
    },
    [cloudUid, commitLocalState, showToast]
  );

  const handleAddPayment = useCallback(
    (payload: {
      farmerId: string;
      amount: number;
      date: number;
      method: PaymentMethod;
      note: string;
    }) => {
      const farmer = stateRef.current.farmers.find((f) => f.id === payload.farmerId);
      if (!farmer) return;
      const newPay: PaymentRecord = {
        id: generateId('pay'),
        farmerId: farmer.id,
        farmerName: farmer.name,
        amount: payload.amount,
        date: payload.date,
        method: payload.method,
        note: payload.note,
      };
      commitLocalState((prev) => ({
        ...prev,
        payments: [newPay, ...prev.payments],
      }));
      if (cloudUid) {
        void cloudAddPayment(cloudUid, newPay).catch(() => {});
      }
      showToast(`${farmer.name} का भुगतान खाते में दर्ज हुआ।`);
    },
    [cloudUid, commitLocalState, showToast]
  );

  // SERVICE HANDLERS
  const handleUpdateServiceInterval = useCallback(
    (interval: 100 | 150) => {
      commitLocalState((prev) => ({
        ...prev,
        settings: { ...prev.settings, serviceIntervalHours: interval },
      }));
      if (cloudUid) {
        void cloudUpdateSettings(cloudUid, { serviceIntervalHours: interval }).catch(() => {});
      }
      showToast(`सर्विस अंतराल ${interval} घंटे सेट किया गया।`);
    },
    [cloudUid, commitLocalState, showToast]
  );

  const handleUpdateInitialHoursOffset = useCallback(
    (hoursOffset: number) => {
      commitLocalState((prev) => ({
        ...prev,
        settings: { ...prev.settings, initialEngineHoursOffset: hoursOffset },
      }));
      if (cloudUid) {
        void cloudUpdateSettings(cloudUid, { initialEngineHoursOffset: hoursOffset }).catch(
          () => {}
        );
      }
      showToast('प्रारंभिक इंजन घंटे अपडेट किए गए।');
    },
    [cloudUid, commitLocalState, showToast]
  );

  const handleAddServiceRecord = useCallback(
    (payload: {
      date: number;
      engineHoursAtService: number;
      workDone: string;
      cost: number;
      notes: string;
    }) => {
      const record: ServiceRecord = {
        id: generateId('srv'),
        ...payload,
      };
      commitLocalState((prev) => ({
        ...prev,
        services: [record, ...prev.services],
        settings: {
          ...prev.settings,
          lastServiceEngineHours: payload.engineHoursAtService,
        },
      }));
      if (cloudUid) {
        void cloudAddServiceRecord(cloudUid, record).catch(() => {});
      }
      showToast('इंजन सर्विस रिकॉर्ड सहेजा गया।');
    },
    [cloudUid, commitLocalState, showToast]
  );

  // BACKUP, RESTORE & MANUAL CLOUD MERGE HANDLERS
  const handleRestoreBackup = useCallback(
    (payload: BackupPayload) => {
      if (cloudUid) {
        void cloudMergeLocalData(cloudUid, payload.data, {
          farmerIds: new Set(stateRef.current.farmers.map((f) => f.id)),
          sessionIds: new Set(stateRef.current.sessions.map((s) => s.id)),
          paymentIds: new Set(stateRef.current.payments.map((p) => p.id)),
          serviceIds: new Set(stateRef.current.services.map((srv) => srv.id)),
        })
          .then(({ uploadedCount }) => {
            showToast(`बैकअप के ${uploadedCount} नए रिकॉर्ड क्लाउड में सुरक्षित जुड़ गए।`);
          })
          .catch(() => {
            showToast('बैकअप क्लाउड में मर्ज करने में समस्या आई।');
          });
      } else {
        commitLocalState(() => payload.data);
        setSelectedFarmerId(null);
        showToast('बैकअप सफलतापूर्वक रिस्टोर हो गया।');
      }
    },
    [cloudUid, commitLocalState, showToast]
  );

  const handleUploadLocalDataToCloud = useCallback(async () => {
    if (!cloudUid || !localSnapshotRef.current) return;
    const { uploadedCount } = await cloudMergeLocalData(cloudUid, localSnapshotRef.current, {
      farmerIds: new Set(stateRef.current.farmers.map((f) => f.id)),
      sessionIds: new Set(stateRef.current.sessions.map((s) => s.id)),
      paymentIds: new Set(stateRef.current.payments.map((p) => p.id)),
      serviceIds: new Set(stateRef.current.services.map((srv) => srv.id)),
    });
    if (uploadedCount > 0) {
      showToast(`${uploadedCount} लोकल रिकॉर्ड क्लाउड अकाउंट में सफलतापूर्वक जुड़ गए।`);
    } else {
      showToast('सभी लोकल रिकॉर्ड पहले से क्लाउड में सुरक्षित हैं।');
    }
  }, [cloudUid, showToast]);

  const hasLocalUnmergedData = useMemo(() => {
    if (!cloudUid || !localSnapshotRef.current) return false;
    const currentFarmerIds = new Set(state.farmers.map((f) => f.id));
    return localSnapshotRef.current.farmers.some((f) => !currentFarmerIds.has(f.id));
  }, [cloudUid, state.farmers]);

  const handleResetAllData = useCallback(() => {
    if (cloudUser) return;
    commitLocalState(() => createEmptyState());
    setSelectedFarmerId(null);
    showToast('सभी लोकल डेटा साफ़ किया गया — नया खाता तैयार है।');
  }, [cloudUser, commitLocalState, showToast]);

  const handleOpenFarmerLedger = (farmerId: string) => {
    setSelectedFarmerId(farmerId);
    setActiveTab('farmers');
  };

  const handleStartIrrigationForFarmer = (farmerId: string) => {
    setTimerPreselectFarmerId(farmerId);
    setActiveTab('timer');
  };

  const renderHeaderCloudAction = () => {
    if (state.activeSession) {
      return (
        <button
          type="button"
          onClick={() => setActiveTab('timer')}
          className={`inline-flex items-center gap-1.5 min-h-[36px] lg:min-h-[40px] px-3 lg:px-4 rounded-xl text-xs lg:text-sm font-mono font-bold text-white whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
            state.activeSession.status === 'running'
              ? 'bg-emerald-700 hover:bg-emerald-800'
              : 'bg-amber-600 hover:bg-amber-700'
          }`}
        >
          <Timer className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
          <span>{formatClockHMS(activeRunningSeconds)}</span>
        </button>
      );
    }

    if (cloudUser) {
      return (
        <button
          type="button"
          onClick={() => setShowAuthModal(true)}
          className="inline-flex items-center gap-1.5 min-h-[36px] lg:min-h-[40px] px-3 lg:px-4 rounded-xl border border-[#cfd9cf] bg-[#f8faf8] text-[#0f1f14] text-xs lg:text-sm font-semibold hover:bg-[#edf3ed] whitespace-nowrap shrink-0 cursor-pointer"
        >
          {syncStatus.state === 'offline' ? (
            <CloudOff className="w-3.5 h-3.5 lg:w-4 lg:h-4 text-amber-700 shrink-0" />
          ) : syncStatus.state === 'pending' || syncStatus.state === 'syncing' ? (
            <RefreshCw className="w-3.5 h-3.5 lg:w-4 lg:h-4 text-emerald-700 animate-spin shrink-0" />
          ) : (
            <Cloud className="w-3.5 h-3.5 lg:w-4 lg:h-4 text-emerald-700 shrink-0" />
          )}
          <span>{syncStatus.state === 'offline' ? 'ऑफ़लाइन' : 'क्लाउड खाता'}</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => setShowAuthModal(true)}
        className="inline-flex items-center gap-1.5 min-h-[36px] lg:min-h-[40px] px-3 lg:px-4 rounded-xl bg-emerald-700 text-white text-xs lg:text-sm font-bold hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Cloud className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
        <span>क्लाउड लॉगिन</span>
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-[#f6f8f6] text-[#0f1f14] flex flex-col">
      {/* Desktop Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="hidden lg:block sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#dce4dc]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0f1f14] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/pwa-192x192.png"
              alt="PumpSet Manager"
              className="w-8 h-8 rounded-lg object-cover shrink-0"
            />
            <span>पंपसेट मैनेजर</span>
          </button>

          {/* Zone 2: 5 Clean Single-Line Nav Links */}
          <nav className="flex items-center gap-7 text-sm font-semibold">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-emerald-700 text-emerald-800'
                      : 'border-transparent text-slate-600 hover:text-[#0f1f14]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">{renderHeaderCloudAction()}</div>
        </div>
      </header>

      {/* Compact Mobile Top Header (48px height) */}
      <header className="lg:hidden sticky top-0 z-30 h-12 bg-white/95 backdrop-blur-md border-b border-[#dce4dc] px-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="flex items-center gap-2 text-base font-bold text-[#0f1f14] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <img
            src="/pwa-192x192.png"
            alt="PumpSet Manager"
            className="w-7 h-7 rounded-lg object-cover shrink-0"
          />
          <span>पंपसेट मैनेजर</span>
        </button>

        {renderHeaderCloudAction()}
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-24 lg:pb-12">
        {!isLoaded ? (
          <div className="py-24 text-center text-sm text-slate-500">डेटा लोड हो रहा है...</div>
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardView
                nowMs={nowMs}
                activeSession={state.activeSession}
                sessions={state.sessions}
                farmerSummaries={farmerSummaries}
                settings={state.settings}
                totalEngineHours={totalEngineHours}
                hoursSinceLastService={hoursSinceLastService}
                remainingServiceHours={remainingServiceHours}
                cloudUser={cloudUser}
                syncStatus={syncStatus}
                onOpenCloudAuth={() => setShowAuthModal(true)}
                onNavigate={setActiveTab}
                onPauseTimer={handlePauseSession}
                onResumeTimer={handleResumeSession}
                onOpenFarmerLedger={handleOpenFarmerLedger}
              />
            )}

            {activeTab === 'timer' && (
              <TimerView
                nowMs={nowMs}
                farmers={state.farmers}
                farmerSummaries={farmerSummaries}
                activeSession={state.activeSession}
                recoveredNotice={recoveredNotice}
                preselectedFarmerId={timerPreselectFarmerId}
                onDismissRecoveredNotice={() => setRecoveredNotice(false)}
                onStartSession={handleStartSession}
                onPauseSession={handlePauseSession}
                onResumeSession={handleResumeSession}
                onFinishSession={handleFinishSession}
                onDiscardAccidentalSession={handleDiscardAccidentalSession}
                onOpenAddFarmer={() => setFarmerModalTarget('new')}
              />
            )}

            {activeTab === 'farmers' && (
              <FarmersView
                farmerSummaries={farmerSummaries}
                sessions={state.sessions}
                payments={state.payments}
                activeSession={state.activeSession}
                selectedFarmerId={selectedFarmerId}
                onSelectFarmer={setSelectedFarmerId}
                onOpenAddFarmer={() => setFarmerModalTarget('new')}
                onOpenEditFarmer={(farmer) => setFarmerModalTarget(farmer)}
                onAddPayment={handleAddPayment}
                onStartIrrigationForFarmer={handleStartIrrigationForFarmer}
              />
            )}

            {activeTab === 'service' && (
              <ServiceView
                settings={state.settings}
                services={state.services}
                totalEngineHours={totalEngineHours}
                hoursSinceLastService={hoursSinceLastService}
                remainingServiceHours={remainingServiceHours}
                onUpdateServiceInterval={handleUpdateServiceInterval}
                onUpdateInitialHoursOffset={handleUpdateInitialHoursOffset}
                onAddServiceRecord={handleAddServiceRecord}
              />
            )}

            {activeTab === 'reports' && (
              <ReportsView
                state={state}
                farmerSummaries={farmerSummaries}
                cloudUser={cloudUser}
                syncStatus={syncStatus}
                onOpenCloudAuth={() => setShowAuthModal(true)}
                onRestoreBackup={handleRestoreBackup}
                onResetAllData={handleResetAllData}
                onNotify={showToast}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar (60px height) */}
      <nav
        aria-label="मुख्य नेविगेशन"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#dce4dc] pb-safe"
      >
        <div className="grid grid-cols-5 h-[60px] items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? 'text-emerald-700 font-bold' : 'text-slate-500 font-medium'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] leading-tight whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Global Add/Edit Farmer Modal */}
      {farmerModalTarget !== null && (
        <FarmerFormModal
          initialFarmer={farmerModalTarget === 'new' ? null : farmerModalTarget}
          onClose={() => setFarmerModalTarget(null)}
          onSave={handleSaveFarmer}
        />
      )}

      {/* Cloud Authentication & Sync Modal */}
      {showAuthModal && (
        <CloudAuthModal
          user={cloudUser}
          syncStatus={syncStatus}
          hasLocalUnmergedData={hasLocalUnmergedData}
          onClose={() => setShowAuthModal(false)}
          onUploadLocalData={handleUploadLocalDataToCloud}
          onNotify={showToast}
        />
      )}

      {/* Action Confirmation Toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 right-4 z-50 max-w-sm rounded-xl bg-[#0f1f14] text-white px-4 py-3 text-sm font-medium shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      {/* Offline Status Notice */}
      <OfflineNotice />
    </div>
  );
}
