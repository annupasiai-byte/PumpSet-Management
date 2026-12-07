import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderArchive,
  GitBranch,
  RefreshCw,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { downloadAndroidProjectZip } from '../utils/androidProjectZip';
import { formatDateHindi } from '../utils/timerMath';

const LS_GITHUB_REPO_KEY = 'pumpset_github_repo_v1';
const DEFAULT_GITHUB_REPO = 'annupasiai-byte/PumpSet-Management';

interface GitHubApkReleaseInfo {
  repoSlug: string;
  tagName: string;
  releaseName: string;
  releaseUrl: string;
  publishedAt: string;
  apkName: string;
  apkDownloadUrl: string;
  apkSizeBytes: number;
}

interface ApkDownloadModalProps {
  onClose: () => void;
  onNotify?: (message: string) => void;
}

function parseGitHubRepoSlug(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Accept full GitHub URL (https://github.com/owner/repo/...) or owner/repo
  const urlMatch = trimmed.match(/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)/i);
  if (urlMatch) {
    const owner = urlMatch[1];
    const repo = urlMatch[2].replace(/\.git$/i, '');
    return `${owner}/${repo}`;
  }

  const slugMatch = trimmed.match(/^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)$/);
  if (slugMatch) {
    return `${slugMatch[1]}/${slugMatch[2].replace(/\.git$/i, '')}`;
  }

  return null;
}

function formatFileSizeMB(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ApkDownloadModal: React.FC<ApkDownloadModalProps> = ({ onClose, onNotify }) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [copied, setCopied] = useState(false);

  // GitHub Release APK lookup state (pre-configured to annupasiai-byte/PumpSet-Management)
  const [repoInput, setRepoInput] = useState<string>(() => {
    try {
      return localStorage.getItem(LS_GITHUB_REPO_KEY) || DEFAULT_GITHUB_REPO;
    } catch {
      return DEFAULT_GITHUB_REPO;
    }
  });
  const [loadingRelease, setLoadingRelease] = useState(false);
  const [releaseError, setReleaseError] = useState('');
  const [releaseInfo, setReleaseInfo] = useState<GitHubApkReleaseInfo | null>(null);

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const pwaBuilderUrl = `https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(appUrl)}`;

  const fetchLatestGitHubApk = async (rawInput: string) => {
    setReleaseError('');
    setReleaseInfo(null);

    const slug = parseGitHubRepoSlug(rawInput);
    if (!slug) {
      setReleaseError(
        'कृपया सही GitHub रिपॉजिटरी लिखें (उदा. username/pumpset-manager या पूरा GitHub URL)।'
      );
      return;
    }

    try {
      localStorage.setItem(LS_GITHUB_REPO_KEY, slug);
    } catch {
      // ignore storage errors
    }

    setLoadingRelease(true);
    try {
      const resp = await fetch(`https://api.github.com/repos/${slug}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
      });

      if (resp.status === 404) {
        setReleaseError(
          `रिपॉजिटरी "${slug}" में अभी कोई GitHub Release नहीं मिली। पहले नीचे से Android प्रोजेक्ट ZIP डाउनलोड कर GitHub पर push करें ताकि APK Release बन सके।`
        );
        return;
      }

      if (!resp.ok) {
        setReleaseError(
          `GitHub से Release जानकारी नहीं मिल सकी (HTTP ${resp.status})। सुनिश्चित करें कि रिपॉजिटरी public है।`
        );
        return;
      }

      const data = (await resp.json()) as {
        tag_name?: string;
        name?: string;
        html_url?: string;
        published_at?: string;
        assets?: Array<{
          name?: string;
          browser_download_url?: string;
          size?: number;
        }>;
      };

      const apkAsset = (data.assets || []).find(
        (asset) =>
          typeof asset.name === 'string' &&
          asset.name.toLowerCase().endsWith('.apk') &&
          typeof asset.browser_download_url === 'string'
      );

      if (!apkAsset || !apkAsset.browser_download_url || !apkAsset.name) {
        setReleaseError(
          `लेटेस्ट GitHub Release (${data.tag_name || 'latest'}) में कोई .apk फ़ाइल अटैच नहीं मिली।`
        );
        return;
      }

      setReleaseInfo({
        repoSlug: slug,
        tagName: data.tag_name || 'latest',
        releaseName: data.name || data.tag_name || 'Latest Release',
        releaseUrl: data.html_url || `https://github.com/${slug}/releases/latest`,
        publishedAt: data.published_at || '',
        apkName: apkAsset.name,
        apkDownloadUrl: apkAsset.browser_download_url,
        apkSizeBytes: apkAsset.size || 0,
      });
      onNotify?.('GitHub से लेटेस्ट APK मिल गया — अब सीधे डाउनलोड करें।');
    } catch {
      setReleaseError('इंटरनेट कनेक्शन जांचें और पुनः प्रयास करें।');
    } finally {
      setLoadingRelease(false);
    }
  };

  // Auto-load saved GitHub repository release when modal opens
  useEffect(() => {
    if (repoInput.trim()) {
      void fetchLatestGitHubApk(repoInput);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    onNotify?.('GitHub Auto-APK Android प्रोजेक्ट ZIP डाउनलोड शुरू हो गया है।');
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

  const parsedSlug = parseGitHubRepoSlug(repoInput);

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
            <h2 className="text-lg font-bold text-[#0f1f14]">GitHub और Android APK डाउनलोड</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              GitHub Releases से सीधे .APK डाउनलोड करें या मोबाइल में इंस्टॉल करें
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

        {/* Option 1: Direct GitHub Releases APK Download */}
        <section className="space-y-3 pb-4 border-b border-[#ebf0eb]">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-emerald-700 shrink-0" />
            <p className="text-sm font-bold text-[#0f1f14]">
              1. GitHub से सीधे .APK डाउनलोड करें
            </p>
          </div>

          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            अपना GitHub रिपॉजिटरी नाम (उदा. <span className="font-mono">username/pumpset-manager</span>)
            या GitHub लिंक डालें — ऐप अपने आप लेटेस्ट GitHub Release से असली <strong>.apk</strong>{' '}
            डाउनलोड लिंक ले आएगा।
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void fetchLatestGitHubApk(repoInput);
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="username/pumpset-manager या GitHub URL"
              aria-label="GitHub रिपॉजिटरी"
              className="flex-1 min-h-[46px] px-3.5 rounded-xl border border-[#cfd9cf] bg-[#fafcfa] text-sm font-mono focus:outline-none focus:border-emerald-600"
            />
            <button
              type="submit"
              disabled={loadingRelease}
              className="min-h-[46px] px-4 rounded-xl bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loadingRelease ? 'animate-spin' : ''}`} />
              <span>{loadingRelease ? 'खोज जारी...' : 'APK खोजें'}</span>
            </button>
          </form>

          {releaseError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-900 space-y-1.5">
              <p>{releaseError}</p>
              {parsedSlug && (
                <a
                  href={`https://github.com/${parsedSlug}/releases`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-red-800 underline"
                >
                  <span>GitHub Releases पेज खोलें</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {releaseInfo && (
            <div className="rounded-xl bg-[#f3faf4] border border-emerald-200 p-4 space-y-3">
              <div>
                <p className="text-sm font-bold text-emerald-950">{releaseInfo.releaseName}</p>
                <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                  {releaseInfo.apkName}
                  {releaseInfo.apkSizeBytes > 0
                    ? ` · ${formatFileSizeMB(releaseInfo.apkSizeBytes)}`
                    : ''}
                  {releaseInfo.publishedAt
                    ? ` · ${formatDateHindi(new Date(releaseInfo.publishedAt).getTime())}`
                    : ''}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <a
                  href={releaseInfo.apkDownloadUrl}
                  download={releaseInfo.apkName}
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[48px] px-4 rounded-xl bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-emerald-800"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>असली .APK डाउनलोड करें</span>
                </a>
                <a
                  href={releaseInfo.releaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-3.5 rounded-xl border border-emerald-300 bg-white text-emerald-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-emerald-50 whitespace-nowrap"
                >
                  <span>GitHub पेज</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleDownloadAndroidZip}
            className="w-full min-h-[46px] px-4 rounded-xl border border-[#cfd9cf] bg-[#f8faf8] text-[#0f1f14] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#edf3ed] cursor-pointer"
          >
            <FolderArchive className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>GitHub Auto-APK प्रोजेक्ट (.ZIP) डाउनलोड करें</span>
          </button>
        </section>

        {/* Option 2: Instant Direct Android Chrome WebAPK Install */}
        <section className="space-y-2.5 pb-4 border-b border-[#ebf0eb]">
          <p className="text-sm font-bold text-[#0f1f14]">
            2. तुरंत Android में इंस्टॉल करें (बिना GitHub · ऑफ़लाइन)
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

        {/* Option 3: Generate Signed .APK via PWABuilder */}
        <section className="space-y-2.5">
          <p className="text-sm font-bold text-[#0f1f14]">
            3. PWABuilder से .APK बनाएं (बिना कोडिंग)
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
            className="w-full min-h-[46px] px-4 rounded-xl bg-[#0f1f14] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#1c3523] transition-colors"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>PWABuilder खोलें</span>
            <ExternalLink className="w-4 h-4 shrink-0 opacity-80" />
          </a>
        </section>
      </div>
    </div>
  );
};
