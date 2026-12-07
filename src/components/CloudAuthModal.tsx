import React, { useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  ExternalLink,
  KeyRound,
  LogOut,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import { auth, FIREBASE_PROJECT_ID } from '../firebase/config';
import { isUserVerifiedForCloud, type CloudSyncStatus } from '../firebase/cloudSync';
import { formatDateTimeHindi } from '../utils/timerMath';

type AuthMode = 'phone' | 'email' | 'forgot';

interface CloudAuthModalProps {
  user: User | null;
  syncStatus: CloudSyncStatus;
  hasLocalUnmergedData: boolean;
  onClose: () => void;
  onUploadLocalData: () => Promise<void>;
  onNotify: (msg: string) => void;
}

function mapFirebaseAuthError(err: unknown): { message: string; needsProviderEnable?: boolean } {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        message:
          'यह लॉगिन विकल्प अभी Firebase Console में चालू नहीं है। आप नीचे दिए Google लॉगिन से तुरंत शुरू कर सकते हैं या Firebase Console में Phone / Email साइन-इन चालू करें।',
        needsProviderEnable: true,
      };
    case 'auth/invalid-phone-number':
      return { message: 'कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।' };
    case 'auth/invalid-verification-code':
      return { message: 'गलत OTP दर्ज किया गया है। कृपया SMS में आया 6 अंकों का कोड जांचें।' };
    case 'auth/code-expired':
      return { message: 'OTP की समय-सीमा समाप्त हो गई है। कृपया नया OTP मंगवाएँ।' };
    case 'auth/too-many-requests':
      return { message: 'बहुत अधिक प्रयास किए गए हैं। कृपया कुछ मिनट बाद पुनः प्रयास करें।' };
    case 'auth/email-already-in-use':
      return { message: 'यह ईमेल पहले से पंजीकृत है। कृपया लॉगिन टैब से लॉगिन करें।' };
    case 'auth/invalid-email':
      return { message: 'कृपया सही ईमेल पता दर्ज करें।' };
    case 'auth/weak-password':
      return { message: 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।' };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return { message: 'ईमेल या पासवर्ड गलत है। यदि पासवर्ड भूल गए हैं तो रिकवरी विकल्प चुनें।' };
    case 'auth/popup-closed-by-user':
      return { message: 'Google लॉगिन विंडो बंद कर दी गई। कृपया पुनः प्रयास करें।' };
    case 'auth/network-request-failed':
      return { message: 'इंटरनेट कनेक्शन नहीं है। कृपया नेटवर्क जांचकर पुनः प्रयास करें।' };
    case 'auth/billing-not-enabled':
      return {
        message:
          'मोबाइल OTP SMS के लिए Firebase प्रोजेक्ट में Phone Auth सेटअप आवश्यक है। आप तुरंत Google या Email से लॉगिन कर सकते हैं।',
        needsProviderEnable: true,
      };
    default:
      return {
        message:
          err instanceof Error ? err.message : 'लॉगिन में त्रुटि हुई। कृपया पुनः प्रयास करें।',
      };
  }
}

export const CloudAuthModal: React.FC<CloudAuthModalProps> = ({
  user,
  syncStatus,
  hasLocalUnmergedData,
  onClose,
  onUploadLocalData,
  onNotify,
}) => {
  const [authMode, setAuthMode] = useState<AuthMode>('phone');
  const [isRegisterEmail, setIsRegisterEmail] = useState(false);

  // Phone OTP state
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  // Email / Password state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Status state
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [needsProviderLink, setNeedsProviderLink] = useState(false);
  const [infoMsg, setInfoMsg] = useState('');
  const [uploadingLocal, setUploadingLocal] = useState(false);

  useEffect(() => {
    return () => {
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // ignore cleanup error
        }
        recaptchaRef.current = null;
      }
    };
  }, []);

  const resetMessages = () => {
    setErrorMsg('');
    setInfoMsg('');
    setNeedsProviderLink(false);
  };

  const handleGoogleLogin = async () => {
    resetMessages();
    setLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
      onNotify('क्लाउड अकाउंट से सफलतापूर्वक लॉगिन हो गया।');
      onClose();
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message);
      setNeedsProviderLink(Boolean(mapped.needsProviderEnable));
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const digits = phoneNumber.replace(/\D/g, '');
    const formatted = digits.startsWith('91') && digits.length === 12
      ? `+${digits}`
      : digits.length === 10
        ? `+91${digits}`
        : phoneNumber.startsWith('+')
          ? phoneNumber.trim()
          : '';

    if (!formatted || formatted.length < 11) {
      setErrorMsg('कृपया सही 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें (उदा. 9876543210)।');
      return;
    }

    setLoading(true);
    try {
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // ignore
        }
      }
      const verifier = new RecaptchaVerifier(auth, 'pumpset-recaptcha-container', {
        size: 'invisible',
      });
      recaptchaRef.current = verifier;
      const result = await signInWithPhoneNumber(auth, formatted, verifier);
      setConfirmationResult(result);
      setInfoMsg(`${formatted} पर 6 अंकों का OTP भेजा गया है।`);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message);
      setNeedsProviderLink(Boolean(mapped.needsProviderEnable));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmationResult) return;
    resetMessages();
    if (otpCode.trim().length < 6) {
      setErrorMsg('कृपया 6 अंकों का OTP दर्ज करें।');
      return;
    }

    setLoading(true);
    try {
      await confirmationResult.confirm(otpCode.trim());
      onNotify('मोबाइल OTP से क्लाउड लॉगिन सफल हुआ।');
      onClose();
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!email.trim() || !password) {
      setErrorMsg('कृपया ईमेल और पासवर्ड दोनों दर्ज करें।');
      return;
    }

    setLoading(true);
    try {
      if (isRegisterEmail) {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await sendEmailVerification(cred.user);
        setInfoMsg(
          'आपका खाता बन गया है! कृपया अपने ईमेल इनबॉक्स में आए लिंक पर क्लिक करके ईमेल वेरिफाई करें, फिर "वेरिफिकेशन जांचें" दबाएं।'
        );
      } else {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (!cred.user.emailVerified) {
          setInfoMsg(
            'कृपया क्लाउड सिंक शुरू करने के लिए अपने ईमेल पर आया वेरिफिकेशन लिंक कन्फर्म करें।'
          );
        } else {
          onNotify('ईमेल से क्लाउड लॉगिन सफल हुआ।');
          onClose();
        }
      }
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message);
      setNeedsProviderLink(Boolean(mapped.needsProviderEnable));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!email.trim()) {
      setErrorMsg('कृपया अपना पंजीकृत ईमेल दर्ज करें।');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setInfoMsg(
        'पासवर्ड रीसेट लिंक आपके ईमेल पर भेज दिया गया है। नया पासवर्ड सेट करके लॉगिन करें।'
      );
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message);
      setNeedsProviderLink(Boolean(mapped.needsProviderEnable));
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!user) return;
    setLoading(true);
    resetMessages();
    try {
      await user.reload();
      if (auth.currentUser?.emailVerified) {
        onNotify('ईमेल वेरिफाई हो गया है! आपका क्लाउड बैकअप शुरू हो गया है।');
        onClose();
      } else {
        setErrorMsg('अभी ईमेल वेरिफाई नहीं हुआ है। कृपया इनबॉक्स/स्पैम फ़ोल्डर जांचें।');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    setLoading(true);
    resetMessages();
    try {
      await sendEmailVerification(user);
      setInfoMsg('वेरिफिकेशन ईमेल दोबारा भेज दिया गया है।');
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setLoading(true);
    try {
      await signOut(auth);
      onNotify('सुरक्षित लॉगआउट हो गया। आपका क्लाउड डेटा सुरक्षित है।');
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const handleManualLocalUpload = async () => {
    setUploadingLocal(true);
    try {
      await onUploadLocalData();
    } finally {
      setUploadingLocal(false);
    }
  };

  const verified = isUserVerifiedForCloud(user);
  const consoleProvidersUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-[#dce4dc] space-y-5"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#ebf0eb]">
          <div>
            <h2 className="text-lg font-bold text-[#0f1f14]">
              {user ? 'क्लाउड अकाउंट एवं ऑटो-बैकअप' : 'क्लाउड अकाउंट लॉगिन / पंजीकरण'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {user
                ? 'आपका व्यवसाय डेटा निजी क्लाउड में सुरक्षित है'
                : 'किसी भी नए फ़ोन पर पूरा डेटा व चालू टाइमर वापस पाएं'}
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

        {/* LOGGED IN ACCOUNT VIEW */}
        {user ? (
          <div className="space-y-5">
            {!verified && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-3">
                <p className="text-sm font-bold text-amber-950">ईमेल वेरिफिकेशन लंबित है</p>
                <p className="text-xs text-amber-900 leading-relaxed">
                  क्लाउड डेटा सुरक्षा के लिए कृपया <strong>{user.email}</strong> पर भेजे गए लिंक पर
                  क्लिक करें, फिर नीचे "वेरिफिकेशन जांचें" दबाएं।
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleRefreshVerification}
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer"
                  >
                    वेरिफिकेशन जांचें
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleResendVerification}
                    className="min-h-[42px] px-4 rounded-xl border border-amber-300 bg-white text-amber-950 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
                  >
                    लिंक फिर भेजें
                  </button>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-800">
                {errorMsg}
              </div>
            )}
            {infoMsg && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs sm:text-sm text-emerald-900">
                {infoMsg}
              </div>
            )}

            {/* Account Identity & Live Sync Status */}
            <div className="rounded-xl border border-[#dce4dc] bg-[#f8faf8] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">लॉगिन किया गया खाता</p>
                  <p className="text-base font-bold text-[#0f1f14] truncate mt-0.5">
                    {user.phoneNumber || user.email || user.displayName || 'पंजीकृत उपयोगकर्ता'}
                  </p>
                  {user.displayName && user.email && (
                    <p className="text-xs text-slate-600 truncate">{user.displayName}</p>
                  )}
                </div>
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
              </div>

              <div className="pt-3 border-t border-[#e4ece4] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-slate-500">क्लाउड सिंक स्थिति</p>
                  <p className="font-bold text-[#0f1f14] mt-0.5 flex items-center gap-1.5">
                    {syncStatus.state === 'synced' && (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        <span className="text-emerald-800">सिंक सफल</span>
                      </>
                    )}
                    {syncStatus.state === 'offline' && (
                      <>
                        <CloudOff className="w-4 h-4 text-amber-700" />
                        <span className="text-amber-800">इंटरनेट की प्रतीक्षा में</span>
                      </>
                    )}
                    {(syncStatus.state === 'pending' || syncStatus.state === 'syncing') && (
                      <>
                        <RefreshCw className="w-4 h-4 text-emerald-700 animate-spin" />
                        <span className="text-emerald-800">बैकअप पेंडिंग / सिंक जारी</span>
                      </>
                    )}
                    {syncStatus.state === 'error' && (
                      <span className="text-red-700">सिंक त्रुटि</span>
                    )}
                  </p>
                </div>

                <div>
                  <p className="text-slate-500">अंतिम सफल बैकअप</p>
                  <p className="font-mono font-semibold text-[#0f1f14] mt-0.5 tabular-nums">
                    {syncStatus.lastSyncedAt
                      ? formatDateTimeHindi(syncStatus.lastSyncedAt)
                      : 'प्रतीक्षा में...'}
                  </p>
                </div>
              </div>
            </div>

            {verified && hasLocalUnmergedData && (
              <button
                type="button"
                disabled={uploadingLocal}
                onClick={handleManualLocalUpload}
                className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
              >
                <UploadCloud className="w-4 h-4" />
                <span>
                  {uploadingLocal
                    ? 'क्लाउड में अपलोड हो रहा है...'
                    : 'इस फ़ोन का पुराना लोकल डेटा क्लाउड में जोड़ें'}
                </span>
              </button>
            )}

            <div className="text-xs text-slate-600 space-y-1.5 leading-relaxed">
              <p>
                <strong>मल्टी-डिवाइस व फ़ोन रिकवरी:</strong> नया फ़ोन खरीदने, फ़ोन खो जाने या ऐप
                अनइंस्टॉल होने पर भी आपका क्लाउड डेटा कभी डिलीट नहीं होता। दूसरे फ़ोन में इसी खाते से
                लॉगिन करते ही सभी किसान, बकाया, रिपोर्ट और चालू टाइमर स्वतः वापस आ जाते हैं।
              </p>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleLogout}
              className="w-full min-h-[48px] px-4 rounded-xl border border-red-200 text-red-700 text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-red-50 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>सुरक्षित लॉगआउट करें</span>
            </button>
          </div>
        ) : (
          /* SIGNED OUT: LOGIN & REGISTRATION VIEW */
          <div className="space-y-5">
            {/* Instant Google Sign-In (Pre-configured and ready immediately) */}
            <div className="space-y-2">
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full min-h-[52px] px-4 rounded-xl bg-emerald-700 text-white text-base font-bold inline-flex items-center justify-center gap-2.5 hover:bg-emerald-800 active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
              >
                <Cloud className="w-5 h-5 shrink-0" />
                <span>Google अकाउंट से तुरंत लॉगिन करें</span>
              </button>
              <p className="text-xs text-center text-slate-500">
                या मोबाइल नंबर OTP / ईमेल पासवर्ड का उपयोग करें
              </p>
            </div>

            {/* Auth Method Switcher */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#f0f4f0] rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('phone');
                  resetMessages();
                }}
                className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  authMode === 'phone'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Phone className="w-3.5 h-3.5" />
                <span>मोबाइल OTP</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('email');
                  resetMessages();
                }}
                className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  authMode === 'email'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>ईमेल</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('forgot');
                  resetMessages();
                }}
                className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  authMode === 'forgot'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>रिकवरी</span>
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-900 space-y-2">
                <p>{errorMsg}</p>
                {needsProviderLink && (
                  <a
                    href={consoleProvidersUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-bold text-red-800 underline"
                  >
                    <span>Firebase Console में Sign-in Providers चालू करें</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}

            {infoMsg && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs sm:text-sm text-emerald-950">
                {infoMsg}
              </div>
            )}

            {/* PHONE OTP FORM */}
            {authMode === 'phone' && (
              <div className="space-y-4">
                {!confirmationResult ? (
                  <form onSubmit={handleSendOtp} className="space-y-3">
                    <div>
                      <label
                        htmlFor="auth-phone"
                        className="block text-sm font-semibold text-[#0f1f14] mb-1.5"
                      >
                        मोबाइल नंबर (+91)
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="min-h-[48px] px-3.5 rounded-xl border border-[#cfd9cf] bg-[#f6f8f6] flex items-center text-sm font-mono font-semibold text-slate-700">
                          +91
                        </span>
                        <input
                          id="auth-phone"
                          type="tel"
                          inputMode="numeric"
                          maxLength={14}
                          required
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          placeholder="9876543210"
                          className="flex-1 min-h-[48px] px-4 rounded-xl border border-[#cfd9cf] text-base font-mono tabular-nums focus:outline-none focus:border-emerald-600"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[50px] rounded-xl bg-[#0f1f14] text-white text-sm font-bold hover:bg-[#1c3523] disabled:opacity-60 cursor-pointer"
                    >
                      {loading ? 'OTP भेजा जा रहा है...' : 'OTP भेजें (लॉगिन / नया खाता)'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="space-y-3">
                    <div>
                      <label
                        htmlFor="auth-otp"
                        className="block text-sm font-semibold text-[#0f1f14] mb-1.5"
                      >
                        6 अंकों का OTP दर्ज करें
                      </label>
                      <input
                        id="auth-otp"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        placeholder="123456"
                        className="w-full min-h-[50px] px-4 rounded-xl border border-[#cfd9cf] text-xl font-mono tracking-widest text-center tabular-nums focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmationResult(null);
                          setOtpCode('');
                        }}
                        className="w-1/3 min-h-[48px] rounded-xl border border-[#cfd9cf] text-sm font-semibold text-slate-700 cursor-pointer"
                      >
                        नंबर बदलें
                      </button>
                      <button
                        type="submit"
                        disabled={loading}
                        className="w-2/3 min-h-[48px] rounded-xl bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                      >
                        {loading ? 'जांच जारी...' : 'OTP सत्यापित करें'}
                      </button>
                    </div>
                  </form>
                )}
                <div id="pumpset-recaptcha-container" />
              </div>
            )}

            {/* EMAIL & PASSWORD FORM */}
            {authMode === 'email' && (
              <form onSubmit={handleEmailAuth} className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">
                    {isRegisterEmail ? 'नया ईमेल खाता बनाएं' : 'पंजीकृत ईमेल से लॉगिन करें'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsRegisterEmail(!isRegisterEmail);
                      resetMessages();
                    }}
                    className="font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    {isRegisterEmail ? 'पहले से खाता है? लॉगिन करें' : 'नया खाता बनाएं'}
                  </button>
                </div>

                <div>
                  <label htmlFor="auth-email" className="block text-sm font-semibold text-[#0f1f14] mb-1">
                    ईमेल पता
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-[#cfd9cf] text-sm focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label htmlFor="auth-pass" className="block text-sm font-semibold text-[#0f1f14] mb-1">
                    पासवर्ड
                  </label>
                  <input
                    id="auth-pass"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="कम से कम 6 अक्षर"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-[#cfd9cf] text-sm focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[50px] rounded-xl bg-[#0f1f14] text-white text-sm font-bold hover:bg-[#1c3523] disabled:opacity-60 cursor-pointer"
                >
                  {loading
                    ? 'प्रक्रिया जारी...'
                    : isRegisterEmail
                      ? 'नया खाता बनाएं'
                      : 'लॉगिन करें'}
                </button>
              </form>
            )}

            {/* FORGOT PASSWORD / RECOVERY FORM */}
            {authMode === 'forgot' && (
              <form onSubmit={handleForgotPassword} className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  अपना पंजीकृत ईमेल दर्ज करें। हम आपको सुरक्षित पासवर्ड रीसेट लिंक भेजेंगे। (मोबाइल
                  OTP खातों के लिए पासवर्ड की आवश्यकता नहीं है — सीधे OTP से लॉगिन करें।)
                </p>
                <div>
                  <label htmlFor="forgot-email" className="block text-sm font-semibold text-[#0f1f14] mb-1">
                    पंजीकृत ईमेल पता
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-[#cfd9cf] text-sm focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[50px] rounded-xl bg-[#0f1f14] text-white text-sm font-bold hover:bg-[#1c3523] disabled:opacity-60 cursor-pointer"
                >
                  {loading ? 'लिंक भेजा जा रहा है...' : 'पासवर्ड रीसेट लिंक भेजें'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
