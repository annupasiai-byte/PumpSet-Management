import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Wrench, X } from 'lucide-react';
import type { AppSettings, ServiceRecord } from '../types';
import {
  formatCurrencyINR,
  formatDateHindi,
  getLocalDateKey,
  roundTo2,
} from '../utils/timerMath';

const WORK_PRESETS = [
  'इंजन ऑयल बदलना',
  'डीज़ल फ़िल्टर बदलना',
  'एयर फ़िल्टर सफ़ाई',
  'नोज़ल व पंप जांच',
  'कूलेंट / पानी जांच',
];

interface ServiceViewProps {
  settings: AppSettings;
  services: ServiceRecord[];
  totalEngineHours: number;
  hoursSinceLastService: number;
  remainingServiceHours: number;
  onUpdateServiceInterval: (interval: 100 | 150) => void;
  onUpdateInitialHoursOffset: (hoursOffset: number) => void;
  onAddServiceRecord: (payload: {
    date: number;
    engineHoursAtService: number;
    workDone: string;
    cost: number;
    notes: string;
  }) => void;
}

export const ServiceView: React.FC<ServiceViewProps> = ({
  settings,
  services,
  totalEngineHours,
  hoursSinceLastService,
  remainingServiceHours,
  onUpdateServiceInterval,
  onUpdateInitialHoursOffset,
  onAddServiceRecord,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [showOffsetEdit, setShowOffsetEdit] = useState(false);
  const [offsetInput, setOffsetInput] = useState(String(settings.initialEngineHoursOffset));

  // New service form state
  const [serviceDate, setServiceDate] = useState(getLocalDateKey(Date.now()));
  const [selectedWorks, setSelectedWorks] = useState<string[]>(['इंजन ऑयल बदलना']);
  const [customWork, setCustomWork] = useState('');
  const [costInput, setCostInput] = useState('');
  const [notesInput, setNotesInput] = useState('');

  const progressRatio = Math.min(
    100,
    Math.max(0, (hoursSinceLastService / settings.serviceIntervalHours) * 100)
  );
  const isDue = remainingServiceHours <= 0;
  const isWarning = !isDue && remainingServiceHours <= 15;

  const sortedServices = [...services].sort((a, b) => b.date - a.date);

  const toggleWorkPreset = (item: string) => {
    setSelectedWorks((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleSaveService = (e: React.FormEvent) => {
    e.preventDefault();
    const parts = [...selectedWorks];
    if (customWork.trim()) parts.push(customWork.trim());
    const workDone = parts.length > 0 ? parts.join(', ') : 'नियमित इंजन सर्विस';
    const cost = Number.parseFloat(costInput);
    const parsedDate = serviceDate ? new Date(`${serviceDate}T12:00:00`).getTime() : Date.now();

    onAddServiceRecord({
      date: Number.isFinite(parsedDate) ? parsedDate : Date.now(),
      engineHoursAtService: roundTo2(totalEngineHours),
      workDone,
      cost: Number.isFinite(cost) && cost >= 0 ? roundTo2(cost) : 0,
      notes: notesInput.trim(),
    });

    setShowAddModal(false);
    setSelectedWorks(['इंजन ऑयल बदलना']);
    setCustomWork('');
    setCostInput('');
    setNotesInput('');
  };

  const handleSaveOffset = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number.parseFloat(offsetInput);
    if (Number.isFinite(val) && val >= 0) {
      onUpdateInitialHoursOffset(roundTo2(val));
      setShowOffsetEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0f1f14]">इंजन सर्विस रिमाइंडर</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            केवल वास्तविक इंजन चलने के घंटे जोड़े जाते हैं (विराम समय शामिल नहीं)।
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setServiceDate(getLocalDateKey(Date.now()));
            setShowAddModal(true);
          }}
          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>नई सर्विस दर्ज करें</span>
        </button>
      </div>

      {/* Status Alert Banner */}
      <section
        className={`rounded-2xl border p-5 sm:p-6 ${
          isDue
            ? 'bg-red-50 border-red-200'
            : isWarning
              ? 'bg-amber-50 border-amber-200'
              : 'bg-white border-[#dce4dc]'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {isDue || isWarning ? (
              <AlertTriangle
                className={`w-6 h-6 mt-0.5 shrink-0 ${
                  isDue ? 'text-red-700' : 'text-amber-700'
                }`}
              />
            ) : (
              <CheckCircle2 className="w-6 h-6 mt-0.5 shrink-0 text-emerald-700" />
            )}
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[#0f1f14]">
                {isDue
                  ? 'सर्विस आवश्यक है! निर्धारित घंटे पूरे हो चुके हैं।'
                  : isWarning
                    ? `सर्विस जल्द करवाएं — केवल ${remainingServiceHours.toFixed(1)} घंटे शेष`
                    : `इंजन स्थिति सामान्य — अगली सर्विस में ${remainingServiceHours.toFixed(1)} घंटे शेष`}
              </h2>
              <p className="text-sm text-slate-600 mt-1 tabular-nums">
                निर्धारित अंतराल: प्रत्येक {settings.serviceIntervalHours} घंटे · पिछली सर्विस:{' '}
                {settings.lastServiceEngineHours.toFixed(1)} घंटे पर
              </p>
            </div>
          </div>

          {/* 100 / 150 Hour Interval Selector */}
          <div className="shrink-0">
            <p className="text-xs font-medium text-slate-600 mb-1.5">सर्विस अंतराल चुनें</p>
            <div className="inline-flex p-1 bg-[#edf2ed] rounded-xl">
              {([100, 150] as const).map((hrs) => (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => onUpdateServiceInterval(hrs)}
                  className={`min-h-[40px] px-4 rounded-lg text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    settings.serviceIntervalHours === hrs
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-700 hover:text-slate-950'
                  }`}
                >
                  {hrs} घंटे
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Progress Meter */}
        <div className="mt-5">
          <div className="flex justify-between text-xs font-semibold text-slate-600 mb-1.5 tabular-nums">
            <span>पिछली सर्विस के बाद: {hoursSinceLastService.toFixed(1)} घंटे</span>
            <span>लक्ष्य: {settings.serviceIntervalHours} घंटे</span>
          </div>
          <div className="w-full h-3.5 rounded-full bg-[#e3ebe3] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                isDue ? 'bg-red-600' : isWarning ? 'bg-amber-500' : 'bg-emerald-700'
              }`}
              style={{ width: `${progressRatio}%` }}
            />
          </div>
        </div>
      </section>

      {/* 3 Core Engine Hour Metrics */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white border border-[#dce4dc] p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-slate-600">कुल इंजन चलने के घंटे</p>
            <button
              type="button"
              onClick={() => {
                setOffsetInput(String(settings.initialEngineHoursOffset));
                setShowOffsetEdit(!showOffsetEdit);
              }}
              className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              पूर्व मीटर बदलें
            </button>
          </div>
          <p className="mt-2 font-mono text-3xl font-bold text-[#0f1f14] tabular-nums">
            {totalEngineHours.toFixed(2)} घंटे
          </p>
          {showOffsetEdit && (
            <form onSubmit={handleSaveOffset} className="mt-3 flex items-center gap-2">
              <input
                type="number"
                min="0"
                step="0.5"
                value={offsetInput}
                onChange={(e) => setOffsetInput(e.target.value)}
                aria-label="प्रारंभिक इंजन घंटे"
                className="w-28 min-h-[40px] px-3 rounded-lg border border-[#cfd9cf] text-sm font-mono tabular-nums"
              />
              <button
                type="submit"
                className="min-h-[40px] px-3 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                सहेजें
              </button>
            </form>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-[#dce4dc] p-5">
          <p className="text-sm font-medium text-slate-600">पिछली सर्विस के बाद घंटे</p>
          <p className="mt-2 font-mono text-3xl font-bold text-[#0f1f14] tabular-nums">
            {hoursSinceLastService.toFixed(2)} घंटे
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-[#dce4dc] p-5">
          <p className="text-sm font-medium text-slate-600">अगली सर्विस के लिए शेष</p>
          <p
            className={`mt-2 font-mono text-3xl font-bold tabular-nums ${
              isDue ? 'text-red-700' : isWarning ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {isDue ? '0.00 घंटे (देय)' : `${remainingServiceHours.toFixed(2)} घंटे`}
          </p>
        </div>
      </section>

      {/* Service History */}
      <section className="rounded-2xl bg-white border border-[#dce4dc] p-5 sm:p-6">
        <div className="flex items-center justify-between pb-3 border-b border-[#ebf0eb]">
          <h2 className="text-lg font-bold text-[#0f1f14]">
            सर्विस इतिहास ({sortedServices.length})
          </h2>
          <Wrench className="w-4 h-4 text-slate-400" />
        </div>

        {sortedServices.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            अभी तक कोई इंजन सर्विस रिकॉर्ड दर्ज नहीं किया गया है।
          </div>
        ) : (
          <div className="divide-y divide-[#eef2ee]">
            {sortedServices.map((srv) => (
              <div
                key={srv.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <p className="font-bold text-[#0f1f14]">{srv.workDone}</p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    {formatDateHindi(srv.date)} · इंजन रीडिंग:{' '}
                    {srv.engineHoursAtService.toFixed(1)} घंटे
                    {srv.notes ? ` · ${srv.notes}` : ''}
                  </p>
                </div>
                <p className="font-mono font-bold text-[#0f1f14] tabular-nums shrink-0">
                  {formatCurrencyINR(srv.cost)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add Service Record Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setShowAddModal(false)}
        >
          <form
            onSubmit={handleSaveService}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-[#dce4dc]"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#ebf0eb]">
              <div>
                <h3 className="text-lg font-bold text-[#0f1f14]">नई इंजन सर्विस दर्ज करें</h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  वर्तमान इंजन मीटर: {totalEngineHours.toFixed(2)} घंटे (काउंटर रीसेट होगा)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="बंद करें"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="s-date" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
                  सर्विस दिनांक
                </label>
                <input
                  id="s-date"
                  type="date"
                  value={serviceDate}
                  onChange={(e) => setServiceDate(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-xl border border-[#cfd9cf] text-sm focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <p className="text-sm font-semibold text-[#0f1f14] mb-2">किया गया कार्य चुनें</p>
                <div className="flex flex-wrap gap-2">
                  {WORK_PRESETS.map((work) => {
                    const active = selectedWorks.includes(work);
                    return (
                      <button
                        key={work}
                        type="button"
                        onClick={() => toggleWorkPreset(work)}
                        className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-[#f6f8f6] text-[#0f1f14] border-[#d6dfd6] hover:bg-[#ebf2eb]'
                        }`}
                      >
                        {work}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="s-work" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
                  अन्य कार्य विवरण (वैकल्पिक)
                </label>
                <input
                  id="s-work"
                  type="text"
                  value={customWork}
                  onChange={(e) => setCustomWork(e.target.value)}
                  placeholder="उदा. बेल्ट व ग्रीसिंग"
                  className="w-full min-h-[46px] px-4 rounded-xl border border-[#cfd9cf] text-sm focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label htmlFor="s-cost" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
                  सर्विस खर्च (₹)
                </label>
                <input
                  id="s-cost"
                  type="number"
                  min="0"
                  step="1"
                  inputMode="decimal"
                  value={costInput}
                  onChange={(e) => setCostInput(e.target.value)}
                  placeholder="उदा. 1200"
                  className="w-full min-h-[46px] px-4 rounded-xl border border-[#cfd9cf] text-base font-mono tabular-nums focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label htmlFor="s-notes" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
                  टिप्पणी (वैकल्पिक)
                </label>
                <input
                  id="s-notes"
                  type="text"
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="मैकेनिक का नाम या ऑयल ब्रांड"
                  className="w-full min-h-[46px] px-4 rounded-xl border border-[#cfd9cf] text-sm focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="w-1/3 min-h-[50px] rounded-xl border border-[#cfd9cf] text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
              >
                रद्द करें
              </button>
              <button
                type="submit"
                className="w-2/3 min-h-[50px] rounded-xl bg-emerald-700 text-white font-bold text-base hover:bg-emerald-800 cursor-pointer"
              >
                सर्विस सहेजें
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
