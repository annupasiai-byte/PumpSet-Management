import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { Farmer } from '../types';

const RATE_PRESETS = [150, 180, 200, 250];

interface FarmerFormModalProps {
  initialFarmer?: Farmer | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    name: string;
    village: string;
    fieldId: string;
    landGunta: number;
    hourlyRate: number;
    openingBalance: number;
    phone: string;
  }) => void;
}

export const FarmerFormModal: React.FC<FarmerFormModalProps> = ({
  initialFarmer,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(initialFarmer?.name || '');
  const [village, setVillage] = useState(initialFarmer?.village || '');
  const [fieldId, setFieldId] = useState(initialFarmer?.fieldId || '');
  const [landGunta, setLandGunta] = useState(
    initialFarmer?.landGunta ? String(initialFarmer.landGunta) : ''
  );
  const [hourlyRate, setHourlyRate] = useState(
    initialFarmer?.hourlyRate ? String(initialFarmer.hourlyRate) : '150'
  );
  const [openingBalance, setOpeningBalance] = useState(
    initialFarmer?.openingBalance ? String(initialFarmer.openingBalance) : '0'
  );
  const [phone, setPhone] = useState(initialFarmer?.phone || '');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('कृपया किसान का नाम दर्ज करें।');
      return;
    }

    const parsedRate = Number.parseFloat(hourlyRate);
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      setError('कृपया सही प्रति घंटा दर (₹) दर्ज करें।');
      return;
    }

    const parsedGunta = Number.parseFloat(landGunta);
    const parsedOpening = Number.parseFloat(openingBalance);

    onSave({
      id: initialFarmer?.id,
      name: trimmedName,
      village: village.trim(),
      fieldId: fieldId.trim(),
      landGunta: Number.isFinite(parsedGunta) && parsedGunta >= 0 ? parsedGunta : 0,
      hourlyRate: Math.round(parsedRate * 100) / 100,
      openingBalance: Number.isFinite(parsedOpening) ? Math.round(parsedOpening * 100) / 100 : 0,
      phone: phone.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-[#dce4dc]"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#ebf0eb]">
          <h2 className="text-lg font-bold text-[#0f1f14]">
            {initialFarmer ? 'किसान विवरण संपादित करें' : 'नया किसान जोड़ें'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="बंद करें"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm font-medium text-red-800">
            {error}
          </div>
        )}

        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="f-name" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
              किसान का नाम <span className="text-red-600">*</span>
            </label>
            <input
              id="f-name"
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="उदा. रामप्रसाद वर्मा"
              className="w-full min-h-[48px] px-4 rounded-xl border border-[#cfd9cf] bg-white text-base focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="f-village" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
                गाँव का नाम
              </label>
              <input
                id="f-village"
                type="text"
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                placeholder="उदा. रामपुर कलां"
                className="w-full min-h-[48px] px-4 rounded-xl border border-[#cfd9cf] bg-white text-sm focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="f-field" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
                खेत की पहचान
              </label>
              <input
                id="f-field"
                type="text"
                value={fieldId}
                onChange={(e) => setFieldId(e.target.value)}
                placeholder="उदा. नहर वाला खेत / प्लॉट 2"
                className="w-full min-h-[48px] px-4 rounded-xl border border-[#cfd9cf] bg-white text-sm focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="f-gunta" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
                जमीन का आकार (गुंठा में)
              </label>
              <input
                id="f-gunta"
                type="number"
                min="0"
                step="0.5"
                inputMode="decimal"
                value={landGunta}
                onChange={(e) => setLandGunta(e.target.value)}
                placeholder="उदा. 40"
                className="w-full min-h-[48px] px-4 rounded-xl border border-[#cfd9cf] bg-white text-base font-mono tabular-nums focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="f-phone" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
                मोबाइल नंबर (वैकल्पिक)
              </label>
              <input
                id="f-phone"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10 अंकों का नंबर"
                className="w-full min-h-[48px] px-4 rounded-xl border border-[#cfd9cf] bg-white text-base font-mono tabular-nums focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="f-rate" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
              प्रति घंटा दर (₹) <span className="text-red-600">*</span>
            </label>
            <div className="flex flex-wrap gap-2 mb-2">
              {RATE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setHourlyRate(String(preset))}
                  className={`min-h-[40px] px-3.5 rounded-xl text-sm font-mono font-semibold border transition-colors cursor-pointer ${
                    Number(hourlyRate) === preset
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-[#f6f8f6] text-[#0f1f14] border-[#d6dfd6] hover:bg-[#ebf2eb]'
                  }`}
                >
                  ₹{preset}
                </button>
              ))}
            </div>
            <input
              id="f-rate"
              type="number"
              min="1"
              step="1"
              required
              inputMode="decimal"
              value={hourlyRate}
              onChange={(e) => setHourlyRate(e.target.value)}
              placeholder="प्रति घंटा दर दर्ज करें"
              className="w-full min-h-[48px] px-4 rounded-xl border border-[#cfd9cf] bg-white text-base font-mono tabular-nums focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div>
            <label htmlFor="f-opening" className="block text-sm font-semibold text-[#0f1f14] mb-1.5">
              पिछला बकाया / ओपनिंग बैलेंस (₹)
            </label>
            <input
              id="f-opening"
              type="number"
              step="0.01"
              inputMode="decimal"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              placeholder="0.00"
              className="w-full min-h-[48px] px-4 rounded-xl border border-[#cfd9cf] bg-white text-base font-mono tabular-nums focus:outline-none focus:border-emerald-600"
            />
            <p className="mt-1 text-xs text-slate-500">
              यदि इस किसान पर पहले से कोई बकाया राशि है, तो यहाँ दर्ज करें।
            </p>
          </div>
        </div>

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="w-1/3 min-h-[50px] rounded-xl border border-[#cfd9cf] text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
          >
            रद्द करें
          </button>
          <button
            type="submit"
            className="w-2/3 min-h-[50px] rounded-xl bg-emerald-700 text-white font-bold text-base hover:bg-emerald-800 cursor-pointer"
          >
            {initialFarmer ? 'परिवर्तन सहेजें' : 'किसान सहेजें'}
          </button>
        </div>
      </form>
    </div>
  );
};
