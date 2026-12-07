import React from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  Pause,
  Play,
  Timer,
  Wrench,
} from 'lucide-react';
import type {
  ActiveSession,
  AppSettings,
  FarmerLedgerSummary,
  IrrigationSession,
  TabId,
} from '../types';
import type { CloudSyncStatus } from '../firebase/cloudSync';
import { CloudSyncStrip } from './CloudSyncStrip';
import {
  computeActiveMetrics,
  formatClockHMS,
  formatCurrencyINR,
  formatDecimalHours,
  formatHoursMinutesHindi,
  formatTimeHindi,
  getLocalDateKey,
  roundTo2,
} from '../utils/timerMath';

interface DashboardViewProps {
  nowMs: number;
  activeSession: ActiveSession | null;
  sessions: IrrigationSession[];
  farmerSummaries: FarmerLedgerSummary[];
  settings: AppSettings;
  totalEngineHours: number;
  hoursSinceLastService: number;
  remainingServiceHours: number;
  cloudUser: User | null;
  syncStatus: CloudSyncStatus;
  onOpenCloudAuth: () => void;
  onNavigate: (tab: TabId) => void;
  onPauseTimer: () => void;
  onResumeTimer: () => void;
  onOpenFarmerLedger: (farmerId: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  nowMs,
  activeSession,
  sessions,
  farmerSummaries,
  settings,
  totalEngineHours,
  hoursSinceLastService,
  remainingServiceHours,
  cloudUser,
  syncStatus,
  onOpenCloudAuth,
  onNavigate,
  onPauseTimer,
  onResumeTimer,
  onOpenFarmerLedger,
}) => {
  const todayKey = getLocalDateKey(nowMs);
  const todaySessions = sessions.filter((s) => getLocalDateKey(s.startedAt) === todayKey);

  const activeMetrics = computeActiveMetrics(activeSession, nowMs);
  const isActiveToday =
    activeSession !== null && getLocalDateKey(activeSession.createdAt) === todayKey;

  const todayRunningSeconds =
    todaySessions.reduce((acc, s) => acc + s.totalRunningSeconds, 0) +
    (isActiveToday ? activeMetrics.runningSeconds : 0);

  const todayEarnings = roundTo2(
    todaySessions.reduce((acc, s) => acc + s.totalAmount, 0) +
      (isActiveToday ? activeMetrics.amount : 0)
  );

  const totalPendingPayments = roundTo2(
    farmerSummaries.reduce((acc, f) => acc + Math.max(0, f.currentBalance), 0)
  );

  const pendingFarmers = [...farmerSummaries]
    .filter((f) => f.currentBalance > 0)
    .sort((a, b) => b.currentBalance - a.currentBalance)
    .slice(0, 5);

  const isServiceDue = remainingServiceHours <= 0;
  const isServiceSoon = !isServiceDue && remainingServiceHours <= 15;

  return (
    <div className="space-y-6">
      {/* Cloud Account & Live Backup Status */}
      <CloudSyncStrip user={cloudUser} syncStatus={syncStatus} onOpenAuth={onOpenCloudAuth} />

      {/* Service Due / Warning Alert */}
      {(isServiceDue || isServiceSoon) && (
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl p-4 border ${
            isServiceDue
              ? 'bg-red-50 border-red-200 text-red-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className={`w-5 h-5 mt-0.5 shrink-0 ${
                isServiceDue ? 'text-red-700' : 'text-amber-700'
              }`}
            />
            <div>
              <p className="font-bold text-sm sm:text-base">
                {isServiceDue
                  ? 'इंजन सर्विस का समय पूरा हो गया है'
                  : `इंजन सर्विस जल्द आवश्यक है (${remainingServiceHours.toFixed(1)} घंटे शेष)`}
              </p>
              <p className="text-xs sm:text-sm opacity-85 mt-0.5">
                पिछली सर्विस के बाद {hoursSinceLastService.toFixed(1)} घंटे चल चुका है · अंतराल{' '}
                {settings.serviceIntervalHours} घंटे
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('service')}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              isServiceDue
                ? 'bg-red-700 text-white hover:bg-red-800'
                : 'bg-amber-700 text-white hover:bg-amber-800'
            }`}
          >
            <Wrench className="w-4 h-4" />
            <span>सर्विस देखें</span>
          </button>
        </div>
      )}

      {/* Focal Anchor: Currently Active Farmer & Engine Status */}
      <section className="rounded-2xl bg-white border border-[#dce4dc] p-5 sm:p-6">
        {activeSession ? (
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span
                  className={
                    activeSession.status === 'running' ? 'text-emerald-700' : 'text-amber-700'
                  }
                >
                  {activeSession.status === 'running'
                    ? 'इंजन चालू है (सिंचाई जारी)'
                    : 'इंजन विराम पर है (रुका हुआ)'}
                </span>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-500">
                  शुरू: {formatTimeHindi(activeSession.createdAt)}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-[#0f1f14]">
                {activeSession.farmerName}
              </h1>

              <p className="text-sm text-slate-600">
                {activeSession.village || 'गाँव दर्ज नहीं'}
                {activeSession.fieldId ? ` · ${activeSession.fieldId}` : ''} · दर ₹
                {activeSession.hourlyRate}/घंटा
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-5 lg:gap-8 pt-4 lg:pt-0 border-t lg:border-t-0 border-[#ebf0eb]">
              <div className="flex items-baseline gap-6">
                <div>
                  <p className="text-xs font-medium text-slate-500">चलने का समय</p>
                  <p className="font-mono text-3xl sm:text-4xl font-bold tracking-tight text-[#0f1f14] tabular-nums mt-0.5">
                    {formatClockHMS(activeMetrics.runningSeconds)}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">वर्तमान राशि</p>
                  <p className="font-mono text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums mt-0.5">
                    {formatCurrencyINR(activeMetrics.amount)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {activeSession.status === 'running' ? (
                  <button
                    type="button"
                    onClick={onPauseTimer}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 min-h-[52px] px-5 py-3 rounded-xl bg-amber-600 text-white text-base font-bold hover:bg-amber-700 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
                  >
                    <Pause className="w-5 h-5" />
                    <span>रोकें</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onResumeTimer}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 min-h-[52px] px-5 py-3 rounded-xl bg-emerald-700 text-white text-base font-bold hover:bg-emerald-800 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
                  >
                    <Play className="w-5 h-5" />
                    <span>फिर शुरू करें</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onNavigate('timer')}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[52px] px-4 py-3 rounded-xl border border-[#cfd9cf] bg-[#f8faf8] text-[#0f1f14] text-sm font-semibold hover:bg-[#eef3ee] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>टाइमर खोलें</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-slate-500">इंजन स्थिति · अभी बंद है</p>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#0f1f14]">
                कोई सक्रिय सिंचाई सत्र नहीं चल रहा
              </h1>
              <p className="text-sm text-slate-600">
                किसान चुनें और पानी लगाने का ऑटोमैटिक समय व हिसाब तुरंत शुरू करें।
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('timer')}
              className="inline-flex items-center justify-center gap-2.5 min-h-[56px] px-6 py-3.5 rounded-xl bg-emerald-700 text-white text-base font-bold hover:bg-emerald-800 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Timer className="w-5 h-5" />
              <span>सिंचाई शुरू करें (START)</span>
            </button>
          </div>
        )}
      </section>

      {/* 4-Column Financial & Engine KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-white border border-[#dce4dc] p-4 sm:p-5">
          <p className="text-xs sm:text-sm font-medium text-slate-600">आज के कुल घंटे</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold text-[#0f1f14] tabular-nums">
            {formatHoursMinutesHindi(todayRunningSeconds)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatDecimalHours(todayRunningSeconds)} · {todaySessions.length} पूर्ण सत्र
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-[#dce4dc] p-4 sm:p-5">
          <p className="text-xs sm:text-sm font-medium text-slate-600">आज की कुल कमाई</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold text-emerald-700 tabular-nums">
            {formatCurrencyINR(todayEarnings)}
          </p>
          <p className="mt-1 text-xs text-slate-500">स्वचालित मिनट गणना सहित</p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('farmers')}
          className="text-left rounded-2xl bg-white border border-[#dce4dc] p-4 sm:p-5 hover:border-emerald-400 transition-colors cursor-pointer"
        >
          <p className="text-xs sm:text-sm font-medium text-slate-600">कुल बकाया भुगतान</p>
          <p
            className={`mt-2 font-mono text-xl sm:text-2xl font-bold tabular-nums ${
              totalPendingPayments > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {formatCurrencyINR(totalPendingPayments)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {pendingFarmers.length > 0
              ? `${pendingFarmers.length} किसानों पर बकाया`
              : 'सभी खाते चुकता हैं'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('service')}
          className="text-left rounded-2xl bg-white border border-[#dce4dc] p-4 sm:p-5 hover:border-emerald-400 transition-colors cursor-pointer"
        >
          <p className="text-xs sm:text-sm font-medium text-slate-600">इंजन के कुल घंटे</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold text-[#0f1f14] tabular-nums">
            {totalEngineHours.toFixed(1)} घंटे
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {isServiceDue
              ? 'सर्विस आवश्यक है'
              : `सर्विस में ${remainingServiceHours.toFixed(1)} घं शेष`}
          </p>
        </button>
      </section>

      {/* Two-column activity & pending ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Today's completed sessions */}
        <section className="rounded-2xl bg-white border border-[#dce4dc] p-5">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#ebf0eb]">
            <h2 className="text-base sm:text-lg font-bold text-[#0f1f14]">आज के पूर्ण सिंचाई कार्य</h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-sm font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
            >
              सभी रिपोर्ट
            </button>
          </div>

          {todaySessions.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-500">आज अभी तक कोई सत्र पूर्ण नहीं हुआ है।</p>
              <button
                type="button"
                onClick={() => onNavigate('timer')}
                className="mt-3 inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-xl bg-[#eef5ee] text-emerald-800 text-sm font-semibold hover:bg-emerald-100 cursor-pointer"
              >
                नया सत्र शुरू करें
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#eef2ee]">
              {todaySessions.map((sess) => (
                <button
                  key={sess.id}
                  type="button"
                  onClick={() => onOpenFarmerLedger(sess.farmerId)}
                  className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#f9fbf9] transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0f1f14] truncate">{sess.farmerName}</p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {formatHoursMinutesHindi(sess.totalRunningSeconds)} · ₹{sess.hourlyRate}/घंटा
                      · {formatTimeHindi(sess.startedAt)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-bold text-emerald-700 tabular-nums">
                      {formatCurrencyINR(sess.totalAmount)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Pending farmer balances */}
        <section className="rounded-2xl bg-white border border-[#dce4dc] p-5">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#ebf0eb]">
            <h2 className="text-base sm:text-lg font-bold text-[#0f1f14]">प्रमुख बकाया किसान खाते</h2>
            <button
              type="button"
              onClick={() => onNavigate('farmers')}
              className="text-sm font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
            >
              सभी किसान ({farmerSummaries.length})
            </button>
          </div>

          {pendingFarmers.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-600">किसी भी किसान पर कोई बकाया राशि शेष नहीं है।</p>
            </div>
          ) : (
            <div className="divide-y divide-[#eef2ee]">
              {pendingFarmers.map((item) => (
                <button
                  key={item.farmer.id}
                  type="button"
                  onClick={() => onOpenFarmerLedger(item.farmer.id)}
                  className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#f9fbf9] transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0f1f14] truncate">{item.farmer.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {item.farmer.village || 'गाँव दर्ज नहीं'}
                      {item.farmer.fieldId ? ` · ${item.farmer.fieldId}` : ''} · ₹
                      {item.farmer.hourlyRate}/घं
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-bold text-red-700 tabular-nums">
                      {formatCurrencyINR(item.currentBalance)}
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
