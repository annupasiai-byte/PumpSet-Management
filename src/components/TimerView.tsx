import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Square,
  X,
} from 'lucide-react';
import type {
  ActiveSession,
  Farmer,
  FarmerLedgerSummary,
  PaymentMethod,
} from '../types';
import {
  computeActiveMetrics,
  formatClockHMS,
  formatCurrencyINR,
  formatDateTimeHindi,
  formatHoursMinutesHindi,
  formatTimeHindi,
  getPauseCount,
} from '../utils/timerMath';

interface TimerViewProps {
  nowMs: number;
  farmers: Farmer[];
  farmerSummaries: FarmerLedgerSummary[];
  activeSession: ActiveSession | null;
  recoveredNotice: boolean;
  preselectedFarmerId: string | null;
  onDismissRecoveredNotice: () => void;
  onStartSession: (farmer: Farmer) => void;
  onPauseSession: () => void;
  onResumeSession: () => void;
  onFinishSession: (payload: {
    notes: string;
    immediatePaymentAmount: number;
    paymentMethod: PaymentMethod;
  }) => void;
  onDiscardAccidentalSession: () => void;
  onOpenAddFarmer: () => void;
}

export const TimerView: React.FC<TimerViewProps> = ({
  nowMs,
  farmers,
  farmerSummaries,
  activeSession,
  recoveredNotice,
  preselectedFarmerId,
  onDismissRecoveredNotice,
  onStartSession,
  onPauseSession,
  onResumeSession,
  onFinishSession,
  onDiscardAccidentalSession,
  onOpenAddFarmer,
}) => {
  const [selectedFarmerId, setSelectedFarmerId] = useState<string>(
    preselectedFarmerId || farmers[0]?.id || ''
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [finishNotes, setFinishNotes] = useState('');
  const [receivedNowInput, setReceivedNowInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const effectiveSelectedId = useMemo(() => {
    if (preselectedFarmerId && farmers.some((f) => f.id === preselectedFarmerId)) {
      return selectedFarmerId || preselectedFarmerId;
    }
    if (farmers.some((f) => f.id === selectedFarmerId)) return selectedFarmerId;
    return farmers[0]?.id || '';
  }, [farmers, preselectedFarmerId, selectedFarmerId]);

  const selectedFarmer = useMemo(
    () => farmers.find((f) => f.id === effectiveSelectedId) || null,
    [farmers, effectiveSelectedId]
  );

  const filteredSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return farmerSummaries;
    return farmerSummaries.filter(
      ({ farmer }) =>
        farmer.name.toLowerCase().includes(q) ||
        farmer.village.toLowerCase().includes(q) ||
        farmer.fieldId.toLowerCase().includes(q)
    );
  }, [farmerSummaries, searchQuery]);

  const metrics = computeActiveMetrics(activeSession, nowMs);

  const openFinishSheet = () => {
    setFinishNotes(activeSession?.notes || '');
    setReceivedNowInput('');
    setPaymentMethod('cash');
    setShowFinishModal(true);
  };

  const handleConfirmFinish = (e: React.FormEvent) => {
    e.preventDefault();
    const paid = Number.parseFloat(receivedNowInput);
    onFinishSession({
      notes: finishNotes.trim(),
      immediatePaymentAmount: Number.isFinite(paid) && paid > 0 ? paid : 0,
      paymentMethod,
    });
    setShowFinishModal(false);
  };

  // ACTIVE SESSION VIEW
  if (activeSession) {
    const isRunning = activeSession.status === 'running';
    const pauseCount = getPauseCount(activeSession.segments);

    return (
      <div className="space-y-5">
        {recoveredNotice && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-950">
            <div className="flex items-center gap-2.5">
              <RotateCcw className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                अधूरा सिंचाई सत्र स्वतः पुनर्प्राप्त हो गया है — समय बिल्कुल सटीक चल रहा है।
              </span>
            </div>
            <button
              type="button"
              onClick={onDismissRecoveredNotice}
              aria-label="बंद करें"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Live Timer & Controls Card */}
          <section className="lg:col-span-7 rounded-2xl bg-white border border-[#dce4dc] p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#ebf0eb]">
              <div>
                <p
                  className={`text-sm font-bold ${
                    isRunning ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {isRunning ? 'इंजन चालू है — समय जुड़ रहा है' : 'इंजन विराम पर है — समय रुका हुआ है'}
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold text-[#0f1f14] mt-1">
                  {activeSession.farmerName}
                </h1>
                <p className="text-sm text-slate-600 mt-0.5">
                  {activeSession.village || 'गाँव दर्ज नहीं'}
                  {activeSession.fieldId ? ` · ${activeSession.fieldId}` : ''} · शुरू:{' '}
                  {formatDateTimeHindi(activeSession.createdAt)}
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs text-slate-500">प्रति घंटा दर</p>
                <p className="font-mono text-xl font-bold text-[#0f1f14] tabular-nums">
                  ₹{activeSession.hourlyRate}/घंटा
                </p>
              </div>
            </div>

            {/* Giant High-Contrast Clock */}
            <div className="py-7 sm:py-9 text-center">
              <p className="text-xs sm:text-sm font-medium text-slate-500">
                कुल वास्तविक चलने का समय (विराम समय छोड़कर)
              </p>
              <p className="mt-2 font-mono text-5xl sm:text-6xl font-bold tracking-tight text-[#0f1f14] tabular-nums">
                {formatClockHMS(metrics.runningSeconds)}
              </p>
              <p className="mt-2 text-sm text-slate-600 tabular-nums">
                विराम समय (छोड़ा गया): {formatClockHMS(metrics.pausedSeconds)} · कुल विराम:{' '}
                {pauseCount} बार
              </p>
            </div>

            {/* Automatic Payment Breakdown Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 border-y border-[#e6ede6] divide-y sm:divide-y-0 sm:divide-x divide-[#e6ede6]">
              <div className="py-3.5 px-3 text-center">
                <p className="text-xs text-slate-500">कुल घंटे</p>
                <p className="mt-1 font-mono text-xl font-bold text-[#0f1f14] tabular-nums">
                  {metrics.hours}
                </p>
              </div>
              <div className="py-3.5 px-3 text-center">
                <p className="text-xs text-slate-500">शेष मिनट</p>
                <p className="mt-1 font-mono text-xl font-bold text-[#0f1f14] tabular-nums">
                  {metrics.minutes} मि. {metrics.seconds} से.
                </p>
              </div>
              <div className="py-3.5 px-3 text-center">
                <p className="text-xs text-slate-500">प्रति घंटा दर</p>
                <p className="mt-1 font-mono text-xl font-bold text-[#0f1f14] tabular-nums">
                  ₹{activeSession.hourlyRate.toFixed(2)}
                </p>
              </div>
              <div className="py-3.5 px-3 text-center bg-[#f4faf5]">
                <p className="text-xs font-semibold text-emerald-800">कुल राशि</p>
                <p className="mt-1 font-mono text-xl sm:text-2xl font-bold text-emerald-700 tabular-nums">
                  {formatCurrencyINR(metrics.amount)}
                </p>
              </div>
            </div>

            {/* Large One-Handed START/STOP/RESUME/FINISH Controls */}
            <div className="mt-6 space-y-3">
              {isRunning ? (
                <button
                  type="button"
                  onClick={onPauseSession}
                  className="w-full min-h-[64px] rounded-2xl bg-amber-600 text-white text-lg font-bold flex items-center justify-center gap-3 hover:bg-amber-700 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <Pause className="w-6 h-6" />
                  <span>रोकें / विराम (STOP)</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onResumeSession}
                  className="w-full min-h-[64px] rounded-2xl bg-emerald-700 text-white text-lg font-bold flex items-center justify-center gap-3 hover:bg-emerald-800 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <Play className="w-6 h-6" />
                  <span>फिर शुरू करें (RESUME)</span>
                </button>
              )}

              <button
                type="button"
                onClick={openFinishSheet}
                className="w-full min-h-[58px] rounded-2xl bg-[#0f1f14] text-white text-base sm:text-lg font-bold flex items-center justify-center gap-2.5 hover:bg-[#1b3322] active:scale-[0.99] transition-all cursor-pointer"
              >
                <Square className="w-5 h-5 fill-current" />
                <span>सिंचाई समाप्त करें और सहेजें (FINISH)</span>
              </button>

              {metrics.runningSeconds < 60 && (
                <div className="pt-2 text-center">
                  {!showDiscardConfirm ? (
                    <button
                      type="button"
                      onClick={() => setShowDiscardConfirm(true)}
                      className="text-xs font-medium text-slate-500 hover:text-red-700 min-h-[40px] px-3 cursor-pointer"
                    >
                      गलती से शुरू हुआ? सत्र रद्द करें
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-2 text-xs text-red-900">
                      <span>क्या वाकई यह सत्र रद्द करना है?</span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowDiscardConfirm(false);
                          onDiscardAccidentalSession();
                        }}
                        className="font-bold text-red-700 underline cursor-pointer"
                      >
                        हाँ, रद्द करें
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDiscardConfirm(false)}
                        className="font-semibold text-slate-600 cursor-pointer"
                      >
                        नहीं
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Right Column: Session Segment Log & Formula Proof */}
          <aside className="lg:col-span-5 space-y-4">
            <section className="rounded-2xl bg-white border border-[#dce4dc] p-5">
              <div className="flex items-center justify-between pb-3 border-b border-[#ebf0eb]">
                <h2 className="text-base font-bold text-[#0f1f14]">सत्र समय-विवरण (लॉग)</h2>
                <span className="text-xs text-slate-500">
                  {activeSession.segments.length} चरण
                </span>
              </div>

              <div className="mt-3 divide-y divide-[#eef2ee]">
                {activeSession.segments.map((seg, idx) => {
                  const segEnd = seg.stoppedAt ?? nowMs;
                  const segSec = Math.max(0, Math.floor((segEnd - seg.startedAt) / 1000));
                  return (
                    <div key={seg.startedAt} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#0f1f14]">
                          चरण {idx + 1} · {seg.stoppedAt ? 'पूर्ण' : 'चालू'}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {formatTimeHindi(seg.startedAt)} —{' '}
                          {seg.stoppedAt ? formatTimeHindi(seg.stoppedAt) : 'अभी चल रहा है'}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-semibold text-[#0f1f14] tabular-nums">
                        {formatClockHMS(segSec)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-2xl bg-white border border-[#dce4dc] p-5 text-sm text-slate-600 space-y-2">
              <p className="font-semibold text-[#0f1f14]">स्वचालित सुरक्षा और गणना</p>
              <p>
                सूत्र: कुल चलने के सेकंड ÷ 3600 × प्रति घंटा दर (2 दशमलव स्थान तक सटीक)।
              </p>
              <p className="text-xs text-slate-500">
                ऐप बंद होने या फ़ोन रीस्टार्ट होने पर भी यह टाइमर और समय-रिकॉर्ड सुरक्षित रहता है। एक
                समय में केवल एक ही इंजन सत्र चल सकता है।
              </p>
            </section>
          </aside>
        </div>

        {/* Finish Confirmation Modal */}
        {showFinishModal && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
            onClick={() => setShowFinishModal(false)}
          >
            <form
              onSubmit={handleConfirmFinish}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-[#dce4dc]"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#ebf0eb]">
                <h2 className="text-lg font-bold text-[#0f1f14]">सिंचाई समाप्त करें — अंतिम बिल</h2>
                <button
                  type="button"
                  onClick={() => setShowFinishModal(false)}
                  aria-label="बंद करें"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between py-2 border-b border-[#f0f4f0]">
                  <span className="text-slate-600">किसान का नाम</span>
                  <span className="font-bold text-[#0f1f14]">{activeSession.farmerName}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-[#f0f4f0]">
                  <span className="text-slate-600">कुल वास्तविक चलने का समय</span>
                  <span className="font-mono font-bold text-[#0f1f14] tabular-nums">
                    {formatHoursMinutesHindi(metrics.runningSeconds)} (
                    {formatClockHMS(metrics.runningSeconds)})
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-[#f0f4f0]">
                  <span className="text-slate-600">छोड़ा गया विराम समय</span>
                  <span className="font-mono text-slate-700 tabular-nums">
                    {formatClockHMS(metrics.pausedSeconds)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-[#f0f4f0]">
                  <span className="text-slate-600">प्रति घंटा दर</span>
                  <span className="font-mono font-semibold text-[#0f1f14] tabular-nums">
                    ₹{activeSession.hourlyRate.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between items-center py-3 bg-[#f3faf4] px-4 rounded-xl">
                  <span className="font-bold text-emerald-950 text-base">कुल देय राशि</span>
                  <span className="font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                    {formatCurrencyINR(metrics.amount)}
                  </span>
                </div>
              </div>

              {/* Optional immediate payment */}
              <div className="mt-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="finish-paid"
                      className="text-sm font-semibold text-[#0f1f14]"
                    >
                      अभी प्राप्त भुगतान (वैकल्पिक)
                    </label>
                    {metrics.amount > 0 && (
                      <button
                        type="button"
                        onClick={() => setReceivedNowInput(metrics.amount.toFixed(2))}
                        className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                      >
                        पूरी राशि भरें ({formatCurrencyINR(metrics.amount)})
                      </button>
                    )}
                  </div>
                  <input
                    id="finish-paid"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={receivedNowInput}
                    onChange={(e) => setReceivedNowInput(e.target.value)}
                    placeholder="0.00 (बाद में भुगतान के लिए खाली छोड़ें)"
                    className="w-full min-h-[48px] px-4 rounded-xl border border-[#cfd9cf] bg-white text-base font-mono tabular-nums focus:outline-none focus:border-emerald-600"
                  />
                </div>

                {Number.parseFloat(receivedNowInput) > 0 && (
                  <div>
                    <p className="text-sm font-semibold text-[#0f1f14] mb-1.5">भुगतान माध्यम</p>
                    <div className="grid grid-cols-3 gap-2 p-1 bg-[#f0f4f0] rounded-xl">
                      {(
                        [
                          { id: 'cash', label: 'नकद' },
                          { id: 'upi', label: 'UPI' },
                          { id: 'bank', label: 'बैंक' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setPaymentMethod(m.id)}
                          className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                            paymentMethod === m.id
                              ? 'bg-white text-emerald-800 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="finish-notes" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
                    टिप्पणी (वैकल्पिक)
                  </label>
                  <input
                    id="finish-notes"
                    type="text"
                    value={finishNotes}
                    onChange={(e) => setFinishNotes(e.target.value)}
                    placeholder="उदा. गेहूं की पहली सिंचाई"
                    className="w-full min-h-[48px] px-4 rounded-xl border border-[#cfd9cf] bg-white text-sm focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div className="mt-6 flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => setShowFinishModal(false)}
                  className="sm:w-1/3 min-h-[52px] rounded-xl border border-[#cfd9cf] text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  वापस जाएँ
                </button>
                <button
                  type="submit"
                  className="sm:w-2/3 min-h-[52px] rounded-xl bg-emerald-700 text-white font-bold text-base flex items-center justify-center gap-2 hover:bg-emerald-800 cursor-pointer"
                >
                  <CheckCircle2 className="w-5 h-5" />
                  <span>सहेजें और समाप्त करें</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // IDLE VIEW: SELECT FARMER & START ENGINE
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0f1f14]">स्मार्ट सिंचाई टाइमर</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            किसान चुनें और पानी लगाने के लिए START दबाएं।
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAddFarmer}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-[#cfd9cf] bg-white text-sm font-semibold text-[#0f1f14] hover:bg-[#f2f7f2] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>नया किसान जोड़ें</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Farmer Picker List */}
        <section className="lg:col-span-7 rounded-2xl bg-white border border-[#dce4dc] p-4 sm:p-5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="किसान का नाम, गाँव या खेत खोजें..."
              className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-[#d6dfd6] bg-[#fafcfa] text-sm focus:outline-none focus:border-emerald-600"
            />
          </div>

          {filteredSummaries.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-slate-500">
                {farmers.length === 0
                  ? 'अभी कोई किसान दर्ज नहीं है। पहले नया किसान जोड़ें।'
                  : 'खोज के अनुसार कोई किसान नहीं मिला।'}
              </p>
              <button
                type="button"
                onClick={onOpenAddFarmer}
                className="inline-flex items-center gap-2 min-h-[46px] px-5 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>नया किसान जोड़ें</span>
              </button>
            </div>
          ) : (
            <div className="mt-3 divide-y divide-[#eef2ee] max-h-[440px] overflow-y-auto">
              {filteredSummaries.map(({ farmer, currentBalance }) => {
                const isSelected = selectedFarmer?.id === farmer.id;
                return (
                  <button
                    key={farmer.id}
                    type="button"
                    onClick={() => setSelectedFarmerId(farmer.id)}
                    className={`w-full py-3.5 px-3 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#edf7ef]' : 'hover:bg-[#f8faf8]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p
                        className={`font-bold truncate ${
                          isSelected ? 'text-emerald-900' : 'text-[#0f1f14]'
                        }`}
                      >
                        {farmer.name}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5 truncate">
                        {farmer.village || 'गाँव दर्ज नहीं'}
                        {farmer.fieldId ? ` · ${farmer.fieldId}` : ''}
                        {farmer.landGunta > 0 ? ` · ${farmer.landGunta} गुंठा` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                        ₹{farmer.hourlyRate}/घंटा
                      </p>
                      {currentBalance > 0 && (
                        <p className="font-mono text-xs text-red-700 tabular-nums mt-0.5">
                          बकाया {formatCurrencyINR(currentBalance)}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Ready-to-Start Action Panel */}
        <section className="lg:col-span-5 rounded-2xl bg-white border border-[#dce4dc] p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-600">
            <Clock className="w-4 h-4 text-emerald-700" />
            <span>चयनित किसान विवरण</span>
          </div>

          {selectedFarmer ? (
            <>
              <div className="space-y-1 pb-4 border-b border-[#ebf0eb]">
                <h2 className="text-2xl font-bold text-[#0f1f14]">{selectedFarmer.name}</h2>
                <p className="text-sm text-slate-600">
                  {selectedFarmer.village || 'गाँव दर्ज नहीं'}
                  {selectedFarmer.fieldId ? ` · ${selectedFarmer.fieldId}` : ''}
                  {selectedFarmer.landGunta > 0 ? ` · ${selectedFarmer.landGunta} गुंठा` : ''}
                </p>
              </div>

              <div className="flex items-baseline justify-between">
                <span className="text-sm text-slate-600">निर्धारित प्रति घंटा दर</span>
                <span className="font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                  ₹{selectedFarmer.hourlyRate.toFixed(2)}/घंटा
                </span>
              </div>

              <button
                type="button"
                onClick={() => onStartSession(selectedFarmer)}
                className="w-full min-h-[64px] rounded-2xl bg-emerald-700 text-white text-xl font-bold flex items-center justify-center gap-3 hover:bg-emerald-800 active:scale-[0.98] transition-all cursor-pointer"
              >
                <Play className="w-6 h-6 fill-current" />
                <span>शुरू करें (START)</span>
              </button>

              <p className="text-xs text-slate-500 leading-relaxed">
                START दबाते ही वर्तमान दिनांक और समय स्वतः दर्ज हो जाएगा। जरूरत पड़ने पर आप कितनी भी
                बार विराम (STOP) और फिर शुरू (RESUME) कर सकते हैं।
              </p>
            </>
          ) : (
            <div className="py-6 text-center text-sm text-slate-500">
              टाइमर शुरू करने के लिए पहले एक किसान जोड़ें और चुनें।
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
