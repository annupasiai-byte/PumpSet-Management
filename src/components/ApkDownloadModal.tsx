import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderArchive,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { downloadAndroidProjectZip } from '../utils/androidProjectZip';

interface ApkDownloadModalProps {
  onClose: () => void;
  onNotify?: (message: string) => void;
}

export const ApkDownloadModal: React.FC<ApkDownloadModalProps> = ({ onClose, onNotify }) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [copied, setCopied] = useState(false);

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const pwaBuilderUrl = `https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(appUrl)}`;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      onNotify?.('ऐप का URL कॉपी हो गया है।');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      onNotify?.('कृपया ऊपर दिया गया URL मैन्युअल रूप से कॉपी करें।');
    }
  };

  const handleDownloadAndroidZip = () => {
    downloadAndroidProjectZip(appUrl);
    onNotify?.('Android Studio प्रोजेक्ट ZIP डाउनलोड शुरू हो गया है।');
  };

  const handleDirectInstall = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        onNotify?.('PumpSet Manager आपके फ़ोन में इंस्टॉल हो गया है।');
        onClose();
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-[#dce4dc] space-y-5"
      >
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#ebf0eb]">
          <div>
            <h2 className="text-lg font-bold text-[#0f1f14]">Android APK डाउनलोड विकल्प</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              अपने Android फ़ोन में इंस्टॉल करने के 3 सुरक्षित तरीके
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="बंद करें"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Option 1: Direct Android Chrome WebAPK Install */}
        <section className="space-y-2.5 pb-4 border-b border-[#ebf0eb]">
          <p className="text-sm font-bold text-[#0f1f14]">
            1. तुरंत Android में इंस्टॉल करें (सबसे आसान · ऑफ़लाइन)
          </p>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Android Chrome सीधे इस ऐप को असली Android ऐप (WebAPK) के रूप में होम स्क्रीन पर इंस्टॉल
            करता है और यह बिना इंटरनेट के चलता है।
          </p>
          {isInstalled ? (
            <p className="text-sm font-semibold text-emerald-700">
              यह ऐप आपके डिवाइस में पहले से इंस्टॉल है।
            </p>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={handleDirectInstall}
              className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-emerald-800 cursor-pointer"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>अभी Android में इंस्टॉल करें</span>
            </button>
          ) : (
            <p className="text-xs text-slate-600 bg-[#f6f8f6] rounded-xl p-3">
              Android Chrome में ऊपर दाईं ओर <strong>तीन बिंदु (⋮)</strong> दबाएं →{' '}
              <strong>Install app</strong> या <strong>Add to Home screen</strong> चुनें।
            </p>
          )}
        </section>

        {/* Option 2: Generate Signed .APK via PWABuilder (Zero coding) */}
        <section className="space-y-2.5 pb-4 border-b border-[#ebf0eb]">
          <p className="text-sm font-bold text-[#0f1f14]">
            2. असली .APK फ़ाइल बनाएं (PWABuilder · बिना कोडिंग)
          </p>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            सीधे ब्राउज़र से साइन की हुई इंस्टॉल करने योग्य <strong>.apk</strong> फ़ाइल डाउनलोड करने के
            लिए Microsoft PWABuilder खोलें, <strong>Package For Stores → Android</strong> चुनें और
            APK डाउनलोड करें।
          </p>

          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={appUrl}
              aria-label="ऐप URL"
              className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#cfd9cf] bg-[#fafcfa] text-xs font-mono text-slate-700 truncate"
            />
            <button
              type="button"
              onClick={handleCopyUrl}
              className="min-h-[42px] px-3.5 rounded-xl border border-[#cfd9cf] bg-white text-xs font-semibold text-[#0f1f14] inline-flex items-center gap-1.5 hover:bg-[#f2f7f2] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'कॉपी हुआ' : 'URL कॉपी'}</span>
            </button>
          </div>

          <a
            href={pwaBuilderUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#0f1f14] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#1c3523] transition-colors"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>PWABuilder से .APK बनाएं</span>
            <ExternalLink className="w-4 h-4 shrink-0 opacity-80" />
          </a>
        </section>

        {/* Option 3: Download Complete Android Studio Source Project (.zip) */}
        <section className="space-y-2.5">
          <p className="text-sm font-bold text-[#0f1f14]">
            3. Android Studio प्रोजेक्ट डाउनलोड करें (.ZIP)
          </p>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            इसमें पूरा Kotlin + Gradle Android प्रोजेक्ट और GitHub Actions ऑटो-बिल्ड फ़ाइल शामिल है।
            Android Studio में खोलकर <strong>Build → Build APK(s)</strong> से तुरंत APK बना सकते हैं।
          </p>

          <button
            type="button"
            onClick={handleDownloadAndroidZip}
            className="w-full min-h-[48px] px-4 rounded-xl border border-[#cfd9cf] bg-[#f8faf8] text-[#0f1f14] text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#edf3ed] cursor-pointer"
          >
            <FolderArchive className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Android प्रोजेक्ट (.ZIP) डाउनलोड करें</span>
          </button>
        </section>
      </div>
    </div>
  );
};
