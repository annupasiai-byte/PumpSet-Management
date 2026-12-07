import React, { useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileText,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppStateData,
  BackupPayload,
  FarmerLedgerSummary,
  IrrigationSession,
  PaymentRecord,
} from '../types';
import type { CloudSyncStatus } from '../firebase/cloudSync';
import { buildBackupJSON, parseAndValidateBackupJSON } from '../db/storage';
import { exportReportToExcel, exportReportToPDF } from '../utils/exportReports';
import {
  formatCurrencyINR,
  formatDateHindi,
  formatDecimalHours,
  formatHoursMinutesHindi,
  getLocalDateKey,
  getLocalMonthKey,
  roundTo2,
} from '../utils/timerMath';
import { CloudSyncStrip } from './CloudSyncStrip';
import { PWAInstallButton } from './PWAInstallButton';

type ReportMode = 'daily' | 'weekly' | 'monthly' | 'farmer';

interface ReportsViewProps {
  state: AppStateData;
  farmerSummaries: FarmerLedgerSummary[];
  cloudUser: User | null;
  syncStatus: CloudSyncStatus;
  onOpenCloudAuth: () => void;
  onRestoreBackup: (payload: BackupPayload) => void;
  onResetAllData: () => void;
  onNotify: (message: string) => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  state,
  farmerSummaries,
  cloudUser,
  syncStatus,
  onOpenCloudAuth,
  onRestoreBackup,
  onResetAllData,
  onNotify,
}) => {
  const [mode, setMode] = useState<ReportMode>('daily');
  const [selectedDate, setSelectedDate] = useState(getLocalDateKey(Date.now()));
  const [selectedMonth, setSelectedMonth] = useState(getLocalMonthKey(Date.now()));

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const reportData = useMemo(() => {
    let filteredSessions: IrrigationSession[] = [];
    let filteredPayments: PaymentRecord[] = [];
    let title = 'दैनिक रिपोर्ट';
    let periodLabel = selectedDate;

    if (mode === 'daily') {
      title = 'दैनिक सिंचाई रिपोर्ट';
      const anchor = new Date(`${selectedDate}T12:00:00`).getTime();
      periodLabel = Number.isFinite(anchor) ? formatDateHindi(anchor) : selectedDate;
      filteredSessions = state.sessions.filter(
        (s) => getLocalDateKey(s.startedAt) === selectedDate
      );
      filteredPayments = state.payments.filter((p) => getLocalDateKey(p.date) === selectedDate);
    } else if (mode === 'weekly') {
      title = 'साप्ताहिक रिपोर्ट (7 दिन)';
      const endDate = new Date(`${selectedDate}T23:59:59.999`).getTime();
      const startDate = endDate - 7 * 24 * 60 * 60 * 1000 + 1;
      periodLabel = `${formatDateHindi(startDate)} से ${formatDateHindi(endDate)}`;
      filteredSessions = state.sessions.filter(
        (s) => s.startedAt >= startDate && s.startedAt <= endDate
      );
      filteredPayments = state.payments.filter(
        (p) => p.date >= startDate && p.date <= endDate
      );
    } else if (mode === 'monthly') {
      title = 'मासिक रिपोर्ट';
      periodLabel = selectedMonth;
      filteredSessions = state.sessions.filter(
        (s) => getLocalMonthKey(s.startedAt) === selectedMonth
      );
      filteredPayments = state.payments.filter(
        (p) => getLocalMonthKey(p.date) === selectedMonth
      );
    } else {
      title = 'किसान-वार संपूर्ण रिपोर्ट';
      periodLabel = 'सभी रिकॉर्ड';
      filteredSessions = [...state.sessions];
      filteredPayments = [...state.payments];
    }

    filteredSessions.sort((a, b) => b.startedAt - a.startedAt);
    filteredPayments.sort((a, b) => b.date - a.date);

    const totalRunningSeconds = filteredSessions.reduce(
      (acc, s) => acc + s.totalRunningSeconds,
      0
    );
    const totalEarnings = roundTo2(
      filteredSessions.reduce((acc, s) => acc + s.totalAmount, 0)
    );
    const totalPayments = roundTo2(filteredPayments.reduce((acc, p) => acc + p.amount, 0));

    const totalPending =
      mode === 'farmer'
        ? roundTo2(
            farmerSummaries.reduce((acc, f) => acc + Math.max(0, f.currentBalance), 0)
          )
        : roundTo2(Math.max(0, totalEarnings - totalPayments));

    return {
      title,
      periodLabel,
      sessions: filteredSessions,
      payments: filteredPayments,
      totalRunningSeconds,
      totalEarnings,
      totalPayments,
      totalPending,
    };
  }, [mode, selectedDate, selectedMonth, state.sessions, state.payments, farmerSummaries]);

  const handleExportPDF = () => {
    exportReportToPDF({
      ...reportData,
      farmerSummaries,
      mode,
    });
    onNotify('PDF रिपोर्ट डाउनलोड शुरू हो गई है।');
  };

  const handleExportExcel = () => {
    exportReportToExcel({
      ...reportData,
      farmerSummaries,
      mode,
    });
    onNotify('Excel (.xlsx) रिपोर्ट डाउनलोड शुरू हो गई है।');
  };

  const handleExportBackupJSON = () => {
    const json = buildBackupJSON(state);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PumpSet-Backup-${getLocalDateKey(Date.now())}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('पूर्ण JSON बैकअप फ़ाइल सहेजी गई।');
  };

  const handleSelectBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRestoreError('');
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = parseAndValidateBackupJSON(String(reader.result || ''));
      if (result.ok) {
        setPendingRestore(result.payload);
      } else {
        setRestoreError(result.error);
      }
    };
    reader.onerror = () => {
      setRestoreError('फ़ाइल पढ़ने में समस्या आई। कृपया पुनः प्रयास करें।');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {/* Header & Report Export Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0f1f14]">रिपोर्ट और डेटा बैकअप</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            दैनिक, साप्ताहिक, मासिक व किसान-वार हिसाब देखें और PDF/Excel में डाउनलोड करें।
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportPDF}
            className="flex-1 md:flex-none inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>PDF डाउनलोड</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="flex-1 md:flex-none inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2 rounded-xl border border-[#cfd9cf] bg-white text-[#0f1f14] text-sm font-bold hover:bg-[#f2f7f2] whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>Excel डाउनलोड</span>
          </button>
        </div>
      </div>

      {/* Report Filter Bar */}
      <section className="rounded-2xl bg-white border border-[#dce4dc] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="grid grid-cols-2 sm:inline-flex gap-1 p-1 bg-[#f0f4f0] rounded-xl">
            {(
              [
                { id: 'daily', label: 'दैनिक' },
                { id: 'weekly', label: 'साप्ताहिक' },
                { id: 'monthly', label: 'मासिक' },
                { id: 'farmer', label: 'किसान-वार' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mode === tab.id
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {(mode === 'daily' || mode === 'weekly') && (
            <div className="flex items-center gap-2">
              <label htmlFor="rep-date" className="text-xs font-semibold text-slate-600 shrink-0">
                {mode === 'daily' ? 'दिनांक:' : 'अंतिम दिनांक:'}
              </label>
              <input
                id="rep-date"
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl border border-[#cfd9cf] text-sm bg-white focus:outline-none focus:border-emerald-600"
              />
            </div>
          )}

          {mode === 'monthly' && (
            <div className="flex items-center gap-2">
              <label htmlFor="rep-month" className="text-xs font-semibold text-slate-600 shrink-0">
                माह चुनें:
              </label>
              <input
                id="rep-month"
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl border border-[#cfd9cf] text-sm bg-white focus:outline-none focus:border-emerald-600"
              />
            </div>
          )}
        </div>

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#e3ebe3] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#e3ebe3]">
          <div className="p-4">
            <p className="text-xs text-slate-500">कुल कमाई</p>
            <p className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">
              {formatCurrencyINR(reportData.totalEarnings)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500">कुल प्राप्त भुगतान</p>
            <p className="mt-1 font-mono text-xl font-bold text-[#0f1f14] tabular-nums">
              {formatCurrencyINR(reportData.totalPayments)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500">
              {mode === 'farmer' ? 'कुल बकाया राशि' : 'अवधि शेष राशि'}
            </p>
            <p
              className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                reportData.totalPending > 0 ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {formatCurrencyINR(reportData.totalPending)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500">कुल इंजन घंटे</p>
            <p className="mt-1 font-mono text-xl font-bold text-[#0f1f14] tabular-nums">
              {formatHoursMinutesHindi(reportData.totalRunningSeconds)}
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {formatDecimalHours(reportData.totalRunningSeconds)}
            </p>
          </div>
        </div>

        {/* Report Table */}
        <div className="overflow-x-auto">
          {mode === 'farmer' ? (
            farmerSummaries.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                कोई किसान रिकॉर्ड उपलब्ध नहीं है।
              </p>
            ) : (
              <table className="w-full text-left text-sm border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b border-[#dce4dc] text-xs font-semibold text-slate-500">
                    <th className="py-3 pr-3">किसान का नाम</th>
                    <th className="py-3 px-3">गाँव / दर</th>
                    <th className="py-3 px-3 text-right">कुल समय</th>
                    <th className="py-3 px-3 text-right">कुल शुल्क</th>
                    <th className="py-3 px-3 text-right">प्राप्त</th>
                    <th className="py-3 pl-3 text-right">बकाया</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef2ee]">
                  {farmerSummaries.map((f) => (
                    <tr key={f.farmer.id}>
                      <td className="py-3 pr-3 font-semibold text-[#0f1f14]">{f.farmer.name}</td>
                      <td className="py-3 px-3 text-slate-600">
                        {f.farmer.village || '-'} · ₹{f.farmer.hourlyRate}/घं
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatDecimalHours(f.totalRunningSeconds)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatCurrencyINR(f.totalIrrigationCharges + f.openingBalance)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-emerald-700 tabular-nums">
                        {formatCurrencyINR(f.totalPaymentsReceived)}
                      </td>
                      <td
                        className={`py-3 pl-3 text-right font-mono font-bold tabular-nums ${
                          f.currentBalance > 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatCurrencyINR(f.currentBalance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : reportData.sessions.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              चुनी हुई अवधि ({reportData.periodLabel}) में कोई सिंचाई सत्र दर्ज नहीं है।
            </p>
          ) : (
            <table className="w-full text-left text-sm border-collapse min-w-[580px]">
              <thead>
                <tr className="border-b border-[#dce4dc] text-xs font-semibold text-slate-500">
                  <th className="py-3 pr-3">दिनांक</th>
                  <th className="py-3 px-3">किसान</th>
                  <th className="py-3 px-3">गाँव</th>
                  <th className="py-3 px-3 text-right">चलने का समय</th>
                  <th className="py-3 px-3 text-right">दर</th>
                  <th className="py-3 pl-3 text-right">राशि</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef2ee]">
                {reportData.sessions.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 pr-3 text-slate-600 whitespace-nowrap">
                      {formatDateHindi(s.startedAt)}
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#0f1f14]">{s.farmerName}</td>
                    <td className="py-3 px-3 text-slate-600">{s.village || '-'}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatHoursMinutesHindi(s.totalRunningSeconds)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      ₹{s.hourlyRate}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono font-bold text-emerald-700 tabular-nums">
                      {formatCurrencyINR(s.totalAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Cloud Account & Automatic Sync Status */}
      <CloudSyncStrip user={cloudUser} syncStatus={syncStatus} onOpenAuth={onOpenCloudAuth} />

      {/* Offline Backup & Data Safety */}
      <section className="rounded-2xl bg-white border border-[#dce4dc] p-5 sm:p-6 space-y-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-lg font-bold text-[#0f1f14]">ऑफ़लाइन बैकअप और डेटा सुरक्षा</h2>
            <p className="text-sm text-slate-600 mt-0.5">
              आपका हर लेन-देन स्वतः फ़ोन और क्लाउड दोनों में सुरक्षित होता है। किसी भी समय पूरा
              JSON बैकअप डाउनलोड या रिस्टोर करें।
            </p>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              सुरक्षित रिकॉर्ड: {state.farmers.length} किसान · {state.sessions.length} सिंचाई सत्र ·{' '}
              {state.payments.length} भुगतान · {state.services.length} सर्विस
            </p>
          </div>
        </div>

        {restoreError && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
            {restoreError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleExportBackupJSON}
            className="min-h-[52px] px-4 rounded-xl bg-emerald-700 text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 hover:bg-emerald-800 cursor-pointer"
          >
            <Download className="w-5 h-5" />
            <span>पूर्ण बैकअप डाउनलोड (JSON)</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[52px] px-4 rounded-xl border border-[#cfd9cf] bg-[#f8faf8] text-[#0f1f14] font-bold text-sm sm:text-base flex items-center justify-center gap-2 hover:bg-[#edf3ed] cursor-pointer"
          >
            <Upload className="w-5 h-5 text-emerald-700" />
            <span>बैकअप रिस्टोर करें (JSON इम्पोर्ट)</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleSelectBackupFile}
            className="hidden"
          />
        </div>

        {/* Android APK Download & PWA Install CTA inside Data/App Settings */}
        <PWAInstallButton variant="card" onNotify={onNotify} />

        {/* Protected Fresh Start Option (local-only mode) */}
        {!cloudUser ? (
          <div className="pt-4 border-t border-[#ebf0eb] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[#0f1f14]">नया खाली खाता शुरू करें</p>
              <p className="text-xs text-slate-500">
                डेमो डेटा हटाकर बिल्कुल नया रिकॉर्ड शुरू करने के लिए। पहले बैकअप जरूर डाउनलोड करें।
              </p>
            </div>
            <button
              type="button"
              disabled={state.activeSession !== null}
              onClick={() => setShowResetConfirm(true)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-red-200 text-red-700 text-xs sm:text-sm font-semibold hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>सभी डेटा रीसेट करें</span>
            </button>
          </div>
        ) : (
          <div className="pt-4 border-t border-[#ebf0eb] text-xs text-slate-600">
            क्लाउड डेटा सुरक्षा चालू है — ऐप अनइंस्टॉल करने या लॉगआउट करने से आपके क्लाउड रिकॉर्ड
            कभी डिलीट नहीं होते।
          </div>
        )}
      </section>

      {/* Restore Confirmation Modal */}
      {pendingRestore && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setPendingRestore(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-[#dce4dc]"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#ebf0eb]">
              <h3 className="text-lg font-bold text-[#0f1f14]">बैकअप रिस्टोर की पुष्टि करें</h3>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                aria-label="बंद करें"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2 text-sm text-slate-700">
              <p>इस बैकअप फ़ाइल में निम्नलिखित सुरक्षित डेटा उपलब्ध है:</p>
              <ul className="space-y-1 font-medium text-[#0f1f14] tabular-nums py-2">
                <li>किसान खाते: {pendingRestore.data.farmers.length}</li>
                <li>सिंचाई सत्र: {pendingRestore.data.sessions.length}</li>
                <li>भुगतान रिकॉर्ड: {pendingRestore.data.payments.length}</li>
                <li>सर्विस इतिहास: {pendingRestore.data.services.length}</li>
              </ul>
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                रिस्टोर करने पर वर्तमान डेटा इस बैकअप फ़ाइल के डेटा से बदल जाएगा।
              </p>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="w-1/2 min-h-[48px] rounded-xl border border-[#cfd9cf] font-semibold text-slate-700 cursor-pointer"
              >
                रद्द करें
              </button>
              <button
                type="button"
                onClick={() => {
                  onRestoreBackup(pendingRestore);
                  setPendingRestore(null);
                }}
                className="w-1/2 min-h-[48px] rounded-xl bg-emerald-700 text-white font-bold hover:bg-emerald-800 cursor-pointer"
              >
                रिस्टोर करें
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Confirmation Modal */}
      {showResetConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setShowResetConfirm(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-[#dce4dc]"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-lg font-bold text-[#0f1f14]">क्या आप पूरा डेटा साफ़ करना चाहते हैं?</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  इससे सभी किसान, सिंचाई सत्र, भुगतान और सर्विस रिकॉर्ड हट जाएंगे। यदि आपका वास्तविक
                  डेटा है, तो पहले JSON बैकअप डाउनलोड करें।
                </p>
              </div>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="w-1/2 min-h-[48px] rounded-xl border border-[#cfd9cf] font-semibold text-slate-700 cursor-pointer"
              >
                नहीं, सुरक्षित रखें
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetAllData();
                  setShowResetConfirm(false);
                }}
                className="w-1/2 min-h-[48px] rounded-xl bg-red-700 text-white font-bold hover:bg-red-800 cursor-pointer"
              >
                हाँ, रीसेट करें
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
