import React from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { isUserVerifiedForCloud, type CloudSyncStatus } from '../firebase/cloudSync';
import { formatDateTimeHindi } from '../utils/timerMath';

interface CloudSyncStripProps {
  user: User | null;
  syncStatus: CloudSyncStatus;
  onOpenAuth: () => void;
}

export const CloudSyncStrip: React.FC<CloudSyncStripProps> = ({
  user,
  syncStatus,
  onOpenAuth,
}) => {
  const verified = isUserVerifiedForCloud(user);

  if (!user) {
    return (
      <section className="rounded-2xl bg-white border border-[#dce4dc] px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <Cloud className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5 sm:mt-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0f1f14]">
              ऑटोमैटिक क्लाउड बैकअप चालू करें
            </p>
            <p className="text-xs text-slate-600">
              मोबाइल OTP, ईमेल या Google से लॉगिन करें — फ़ोन बदलने या ऐप हटने पर भी पूरा डेटा सुरक्षित रहेगा।
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAuth}
          className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-xl bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>लॉगिन / खाता बनाएं</span>
        </button>
      </section>
    );
  }

  const accountLabel = user.phoneNumber || user.email || user.displayName || 'क्लाउड खाता';

  return (
    <section className="rounded-2xl bg-white border border-[#dce4dc] px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        {!verified ? (
          <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
        ) : syncStatus.state === 'offline' ? (
          <CloudOff className="w-5 h-5 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
        ) : syncStatus.state === 'pending' || syncStatus.state === 'syncing' ? (
          <RefreshCw className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5 sm:mt-0 animate-spin" />
        ) : (
          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5 sm:mt-0" />
        )}

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
            <span
              className={`font-bold ${
                !verified || syncStatus.state === 'offline'
                  ? 'text-amber-800'
                  : syncStatus.state === 'error'
                    ? 'text-red-700'
                    : 'text-emerald-800'
              }`}
            >
              {!verified
                ? 'ईमेल वेरिफिकेशन लंबित'
                : syncStatus.state === 'synced'
                  ? 'सिंक सफल'
                  : syncStatus.state === 'offline'
                    ? 'इंटरनेट की प्रतीक्षा में'
                    : syncStatus.state === 'pending'
                      ? 'बैकअप पेंडिंग'
                      : syncStatus.state === 'syncing'
                        ? 'सिंक हो रहा है...'
                        : 'सिंक त्रुटि'}
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-700 font-medium truncate max-w-[220px]">
              {accountLabel}
            </span>
          </div>

          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            अंतिम सफल बैकअप:{' '}
            {syncStatus.lastSyncedAt
              ? formatDateTimeHindi(syncStatus.lastSyncedAt)
              : 'अभी सिंक हो रहा है'}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenAuth}
        className="inline-flex items-center justify-center min-h-[40px] px-3.5 rounded-xl border border-[#cfd9cf] bg-[#f8faf8] text-[#0f1f14] text-xs sm:text-sm font-semibold hover:bg-[#edf3ed] whitespace-nowrap shrink-0 cursor-pointer"
      >
        खाता व सिंक विवरण
      </button>
    </section>
  );
};
