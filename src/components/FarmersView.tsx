import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Edit3,
  IndianRupee,
  Play,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type {
  ActiveSession,
  Farmer,
  FarmerLedgerSummary,
  IrrigationSession,
  PaymentMethod,
  PaymentRecord,
} from '../types';
import {
  formatCurrencyINR,
  formatDateHindi,
  formatDecimalHours,
  formatHoursMinutesHindi,
  formatTimeHindi,
  getLocalDateKey,
  getPauseCount,
  roundTo2,
} from '../utils/timerMath';

const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'नकद',
  upi: 'UPI',
  bank: 'बैंक',
};

interface FarmersViewProps {
  farmerSummaries: FarmerLedgerSummary[];
  sessions: IrrigationSession[];
  payments: PaymentRecord[];
  activeSession: ActiveSession | null;
  selectedFarmerId: string | null;
  onSelectFarmer: (farmerId: string | null) => void;
  onOpenAddFarmer: () => void;
  onOpenEditFarmer: (farmer: Farmer) => void;
  onAddPayment: (payload: {
    farmerId: string;
    amount: number;
    date: number;
    method: PaymentMethod;
    note: string;
  }) => void;
  onStartIrrigationForFarmer: (farmerId: string) => void;
}

export const FarmersView: React.FC<FarmersViewProps> = ({
  farmerSummaries,
  sessions,
  payments,
  activeSession,
  selectedFarmerId,
  onSelectFarmer,
  onOpenAddFarmer,
  onOpenEditFarmer,
  onAddPayment,
  onStartIrrigationForFarmer,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<'all' | 'due' | 'settled'>('all');
  const [ledgerTab, setLedgerTab] = useState<'sessions' | 'payments'>('sessions');
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  // Payment modal state
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(getLocalDateKey(Date.now()));
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState('');

  const filteredSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return farmerSummaries
      .filter((item) => {
        if (balanceFilter === 'due' && item.currentBalance <= 0) return false;
        if (balanceFilter === 'settled' && item.currentBalance > 0) return false;
        if (!q) return true;
        return (
          item.farmer.name.toLowerCase().includes(q) ||
          item.farmer.village.toLowerCase().includes(q) ||
          item.farmer.fieldId.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.currentBalance - a.currentBalance);
  }, [farmerSummaries, searchQuery, balanceFilter]);

  const totalPendingAll = useMemo(
    () =>
      roundTo2(farmerSummaries.reduce((acc, item) => acc + Math.max(0, item.currentBalance), 0)),
    [farmerSummaries]
  );

  const totalReceivedAll = useMemo(
    () => roundTo2(farmerSummaries.reduce((acc, item) => acc + item.totalPaymentsReceived, 0)),
    [farmerSummaries]
  );

  const activeSummary = useMemo(
    () => farmerSummaries.find((s) => s.farmer.id === selectedFarmerId) || null,
    [farmerSummaries, selectedFarmerId]
  );

  const farmerSessions = useMemo(() => {
    if (!activeSummary) return [];
    return sessions
      .filter((s) => s.farmerId === activeSummary.farmer.id)
      .sort((a, b) => b.startedAt - a.startedAt);
  }, [sessions, activeSummary]);

  const farmerPayments = useMemo(() => {
    if (!activeSummary) return [];
    return payments
      .filter((p) => p.farmerId === activeSummary.farmer.id)
      .sort((a, b) => b.date - a.date);
  }, [payments, activeSummary]);

  const openPaymentSheet = () => {
    if (!activeSummary) return;
    setPayAmount(activeSummary.currentBalance > 0 ? activeSummary.currentBalance.toFixed(2) : '');
    setPayDate(getLocalDateKey(Date.now()));
    setPayMethod('cash');
    setPayNote('');
    setPayError('');
    setShowPaymentModal(true);
  };

  const handleSavePayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSummary) return;
    const amt = Number.parseFloat(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError('कृपया 0 से अधिक सही भुगतान राशि दर्ज करें।');
      return;
    }
    const parsedDate = payDate ? new Date(`${payDate}T12:00:00`).getTime() : Date.now();
    onAddPayment({
      farmerId: activeSummary.farmer.id,
      amount: roundTo2(amt),
      date: Number.isFinite(parsedDate) ? parsedDate : Date.now(),
      method: payMethod,
      note: payNote.trim(),
    });
    setShowPaymentModal(false);
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0f1f14]">किसान प्रबंधन एवं खाता बही</h1>
          <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
            कुल किसान: {farmerSummaries.length} · कुल बकाया:{' '}
            <span className="font-semibold text-red-700">
              {formatCurrencyINR(totalPendingAll)}
            </span>{' '}
            · कुल प्राप्त:{' '}
            <span className="font-semibold text-emerald-700">
              {formatCurrencyINR(totalReceivedAll)}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAddFarmer}
          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-800 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>नया किसान जोड़ें</span>
        </button>
      </div>

      {/* Master-Detail Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List (Hidden on mobile when a farmer ledger is open) */}
        <section
          className={`lg:col-span-5 rounded-2xl bg-white border border-[#dce4dc] p-4 sm:p-5 ${
            activeSummary ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="किसान, गाँव या खेत खोजें..."
              className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-[#d6dfd6] bg-[#fafcfa] text-sm focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1 p-1 bg-[#f0f4f0] rounded-xl">
            {(
              [
                { id: 'all', label: 'सभी' },
                { id: 'due', label: 'बकाया' },
                { id: 'settled', label: 'चुकता' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBalanceFilter(tab.id)}
                className={`min-h-[38px] rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  balanceFilter === tab.id
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {filteredSummaries.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              इस सूची में कोई किसान नहीं मिला।
            </div>
          ) : (
            <div className="mt-3 divide-y divide-[#eef2ee] max-h-[560px] overflow-y-auto">
              {filteredSummaries.map((item) => {
                const isSelected = activeSummary?.farmer.id === item.farmer.id;
                return (
                  <button
                    key={item.farmer.id}
                    type="button"
                    onClick={() => onSelectFarmer(item.farmer.id)}
                    className={`w-full py-3.5 px-3 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#edf7ef]' : 'hover:bg-[#f8faf8]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[#0f1f14] truncate">{item.farmer.name}</p>
                      <p className="text-xs text-slate-600 mt-0.5 truncate">
                        {item.farmer.village || 'गाँव दर्ज नहीं'}
                        {item.farmer.fieldId ? ` · ${item.farmer.fieldId}` : ''} · ₹
                        {item.farmer.hourlyRate}/घं
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <p
                          className={`font-mono text-sm font-bold tabular-nums ${
                            item.currentBalance > 0
                              ? 'text-red-700'
                              : item.currentBalance < 0
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {formatCurrencyINR(item.currentBalance)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {item.currentBalance > 0
                            ? 'बकाया'
                            : item.currentBalance < 0
                              ? 'अग्रिम जमा'
                              : 'चुकता'}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Detail Ledger */}
        <section
          className={`lg:col-span-7 rounded-2xl bg-white border border-[#dce4dc] p-5 sm:p-6 ${
            activeSummary ? 'block' : 'hidden lg:block'
          }`}
        >
          {activeSummary ? (
            <div className="space-y-6">
              {/* Mobile Back Button */}
              <button
                type="button"
                onClick={() => onSelectFarmer(null)}
                className="lg:hidden inline-flex items-center gap-1.5 min-h-[40px] text-sm font-semibold text-emerald-700 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>सभी किसानों पर वापस जाएँ</span>
              </button>

              {/* Farmer Profile Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#ebf0eb]">
                <div>
                  <h2 className="text-2xl font-bold text-[#0f1f14]">
                    {activeSummary.farmer.name}
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    {activeSummary.farmer.village || 'गाँव दर्ज नहीं'}
                    {activeSummary.farmer.fieldId ? ` · ${activeSummary.farmer.fieldId}` : ''}
                    {activeSummary.farmer.landGunta > 0
                      ? ` · ${activeSummary.farmer.landGunta} गुंठा`
                      : ''}
                    {' · '}दर ₹{activeSummary.farmer.hourlyRate}/घंटा
                  </p>
                  {activeSummary.farmer.phone && (
                    <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      मोबाइल: {activeSummary.farmer.phone}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenEditFarmer(activeSummary.farmer)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[#cfd9cf] bg-white text-sm font-semibold text-[#0f1f14] hover:bg-[#f4f8f4] whitespace-nowrap cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>संपादित करें</span>
                  </button>
                  {!activeSession && (
                    <button
                      type="button"
                      onClick={() => onStartIrrigationForFarmer(activeSummary.farmer.id)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>पानी लगाएँ</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Financial Account Breakdown */}
              <div className="grid grid-cols-2 sm:grid-cols-4 border border-[#e3ebe3] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#e3ebe3] overflow-hidden">
                <div className="p-3.5">
                  <p className="text-xs text-slate-500">पिछला बकाया</p>
                  <p className="mt-1 font-mono text-base font-bold text-[#0f1f14] tabular-nums">
                    {formatCurrencyINR(activeSummary.openingBalance)}
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-xs text-slate-500">कुल सिंचाई शुल्क</p>
                  <p className="mt-1 font-mono text-base font-bold text-[#0f1f14] tabular-nums">
                    {formatCurrencyINR(activeSummary.totalIrrigationCharges)}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                    {formatDecimalHours(activeSummary.totalRunningSeconds)}
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-xs text-slate-500">कुल प्राप्त भुगतान</p>
                  <p className="mt-1 font-mono text-base font-bold text-emerald-700 tabular-nums">
                    {formatCurrencyINR(activeSummary.totalPaymentsReceived)}
                  </p>
                </div>
                <div
                  className={`p-3.5 ${
                    activeSummary.currentBalance > 0 ? 'bg-red-50/70' : 'bg-emerald-50/70'
                  }`}
                >
                  <p className="text-xs font-semibold text-slate-700">वर्तमान बकाया</p>
                  <p
                    className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                      activeSummary.currentBalance > 0 ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatCurrencyINR(activeSummary.currentBalance)}
                  </p>
                </div>
              </div>

              {/* Record Payment CTA */}
              <button
                type="button"
                onClick={openPaymentSheet}
                className="w-full min-h-[54px] rounded-xl bg-emerald-700 text-white text-base font-bold flex items-center justify-center gap-2 hover:bg-emerald-800 active:scale-[0.99] transition-all cursor-pointer"
              >
                <IndianRupee className="w-5 h-5" />
                <span>भुगतान प्राप्त दर्ज करें (आंशिक या पूर्ण)</span>
              </button>

              {/* History Tabs */}
              <div>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#f0f4f0] rounded-xl">
                  <button
                    type="button"
                    onClick={() => setLedgerTab('sessions')}
                    className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                      ledgerTab === 'sessions'
                        ? 'bg-white text-emerald-800 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    सिंचाई इतिहास ({farmerSessions.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setLedgerTab('payments')}
                    className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                      ledgerTab === 'payments'
                        ? 'bg-white text-emerald-800 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    भुगतान इतिहास ({farmerPayments.length})
                  </button>
                </div>

                {ledgerTab === 'sessions' ? (
                  farmerSessions.length === 0 ? (
                    <p className="py-10 text-center text-sm text-slate-500">
                      इस किसान के लिए अभी कोई सिंचाई रिकॉर्ड नहीं है।
                    </p>
                  ) : (
                    <div className="mt-3 divide-y divide-[#eef2ee]">
                      {farmerSessions.map((sess) => {
                        const pauses = getPauseCount(sess.segments);
                        return (
                          <div
                            key={sess.id}
                            className="py-3.5 flex items-start justify-between gap-4"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#0f1f14]">
                                {formatDateHindi(sess.startedAt)} ·{' '}
                                {formatHoursMinutesHindi(sess.totalRunningSeconds)}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                {formatTimeHindi(sess.startedAt)} से {formatTimeHindi(sess.finishedAt)}
                                {' · '}दर ₹{sess.hourlyRate}/घं
                                {pauses > 0 ? ` · ${pauses} विराम` : ''}
                              </p>
                              {sess.notes && (
                                <p className="text-xs text-slate-600 mt-1">{sess.notes}</p>
                              )}
                            </div>
                            <p className="font-mono text-base font-bold text-[#0f1f14] tabular-nums shrink-0">
                              {formatCurrencyINR(sess.totalAmount)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : farmerPayments.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-500">
                    अभी तक कोई भुगतान दर्ज नहीं हुआ है।
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-[#eef2ee]">
                    {farmerPayments.map((pay) => (
                      <div key={pay.id} className="py-3.5 flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0f1f14]">
                            {formatDateHindi(pay.date)} · {PAYMENT_METHOD_LABEL[pay.method]}
                          </p>
                          {pay.note && (
                            <p className="text-xs text-slate-600 mt-0.5">{pay.note}</p>
                          )}
                        </div>
                        <p className="font-mono text-base font-bold text-emerald-700 tabular-nums shrink-0">
                          +{formatCurrencyINR(pay.amount)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="py-20 text-center space-y-2">
              <p className="text-base font-semibold text-[#0f1f14]">
                खाता विवरण देखने के लिए किसान चुनें
              </p>
              <p className="text-sm text-slate-500">
                बाईं सूची से किसी भी किसान पर क्लिक करें ताकि उसका पूरा सिंचाई और भुगतान इतिहास दिखे।
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Record Payment Modal */}
      {showPaymentModal && activeSummary && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setShowPaymentModal(false)}
        >
          <form
            onSubmit={handleSavePayment}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-[#dce4dc]"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#ebf0eb]">
              <div>
                <h3 className="text-lg font-bold text-[#0f1f14]">भुगतान दर्ज करें</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeSummary.farmer.name} · बकाया:{' '}
                  {formatCurrencyINR(activeSummary.currentBalance)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                aria-label="बंद करें"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {payError && (
              <div className="mt-3 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-sm text-red-800">
                {payError}
              </div>
            )}

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="p-amount" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
                  प्राप्त राशि (₹) <span className="text-red-600">*</span>
                </label>
                <input
                  id="p-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  inputMode="decimal"
                  value={payAmount}
                  onChange={(e) => {
                    setPayAmount(e.target.value);
                    if (payError) setPayError('');
                  }}
                  placeholder="उदा. 500"
                  className="w-full min-h-[50px] px-4 rounded-xl border border-[#cfd9cf] text-lg font-mono font-bold tabular-nums focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label htmlFor="p-date" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
                  भुगतान दिनांक
                </label>
                <input
                  id="p-date"
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-xl border border-[#cfd9cf] text-sm focus:outline-none focus:border-emerald-600"
                />
              </div>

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
                      onClick={() => setPayMethod(m.id)}
                      className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                        payMethod === m.id
                          ? 'bg-white text-emerald-800 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="p-note" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
                  टिप्पणी (वैकल्पिक)
                </label>
                <input
                  id="p-note"
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="उदा. आंशिक भुगतान नकद प्राप्त"
                  className="w-full min-h-[46px] px-4 rounded-xl border border-[#cfd9cf] text-sm focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="w-1/3 min-h-[50px] rounded-xl border border-[#cfd9cf] text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
              >
                रद्द करें
              </button>
              <button
                type="submit"
                className="w-2/3 min-h-[50px] rounded-xl bg-emerald-700 text-white font-bold text-base hover:bg-emerald-800 cursor-pointer"
              >
                भुगतान सहेजें
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
