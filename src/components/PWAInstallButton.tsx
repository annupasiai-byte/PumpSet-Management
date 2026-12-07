import React, { useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { ApkDownloadModal } from './ApkDownloadModal';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
  onNotify?: (message: string) => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  onNotify,
}) => {
  const { isInstalled } = usePWAInstall();
  const [showApkModal, setShowApkModal] = useState(false);

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={() => setShowApkModal(true)}
          className="inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{isInstalled ? 'APK विकल्प' : 'APK / इंस्टॉल'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setShowApkModal(true)}
          className="w-full inline-flex items-center justify-center gap-2.5 min-h-[52px] px-5 py-3 rounded-xl bg-emerald-700 text-white text-base font-semibold hover:bg-emerald-800 active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer"
        >
          <Smartphone className="w-5 h-5 shrink-0" />
          <span>GitHub से APK डाउनलोड / मोबाइल में इंस्टॉल करें</span>
        </button>
      )}

      {showApkModal && (
        <ApkDownloadModal onClose={() => setShowApkModal(false)} onNotify={onNotify} />
      )}
    </>
  );
};

export const OfflineNotice: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 lg:bottom-5 left-4 z-40 flex items-center gap-2 rounded-xl bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white shadow-md"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>ऑफ़लाइन मोड सक्रिय — सभी डेटा फ़ोन में सुरक्षित है</span>
    </div>
  );
};
