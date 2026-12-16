import { useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ShieldAlert,
  X,
} from 'lucide-react';
import { downloadAndroidProjectZip } from '../lib/androidNativePack';
import { ASR_MODEL_CATALOG, ModelDownloadManager } from '../lib/asr/modelDownloadManager';
import { getDevicePerformanceDiagnostics } from '../lib/asr/recognitionEngineManager';
import { speakReply, unlockMobileAudio } from '../lib/irinaAudioFeedback';
import { WakeListeningMode } from '../lib/irinaWakeEngine';
import { VoicePreferences } from '../lib/tts/neuralTtsEngine';
import { AssistantPermissionsState } from './IrinaHomeTab';

interface SetupWizardModalProps {
  open: boolean;
  onClose: () => void;
  permissions: AssistantPermissionsState;
  onRequestSinglePermission: (kind: 'mic' | 'notifications' | 'location' | 'camera') => Promise<void> | void;
  language: string;
  onChangeLanguage: (lang: string) => void;
  voicePrefs: VoicePreferences;
  onChangeVoicePrefs: (next: VoicePreferences) => void;
  listeningMode: WakeListeningMode;
  onChangeListeningMode: (mode: WakeListeningMode) => void;
}

interface CompatibilityTestRow {
  label: string;
  status: 'pass' | 'limited' | 'fail';
  detail: string;
}

const TOTAL_STEPS = 10;

export function SetupWizardModal({
  open,
  onClose,
  permissions,
  onRequestSinglePermission,
  language,
  onChangeLanguage,
  voicePrefs,
  onChangeVoicePrefs,
  listeningMode,
  onChangeListeningMode,
}: SetupWizardModalProps) {
  const [step, setStep] = useState(1);
  const [compatResults, setCompatResults] = useState<CompatibilityTestRow[] | null>(null);
  const [runningTests, setRunningTests] = useState(false);

  if (!open) return null;

  const dm = new ModelDownloadManager();
  const modelStates = dm.getStates();
  const installedCount = ASR_MODEL_CATALOG.filter(
    (m) => modelStates[m.id]?.status === 'ready'
  ).length;

  const runRealCompatibilitySuite = async () => {
    setRunningTests(true);
    try {
      const diag = await getDevicePerformanceDiagnostics();
      const w = window as unknown as {
        SpeechRecognition?: unknown;
        webkitSpeechRecognition?: unknown;
      };
      const hasStt = Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
      const voices =
        typeof window !== 'undefined' && 'speechSynthesis' in window
          ? window.speechSynthesis.getVoices()
          : [];
      const bnVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('bn')).length;
      const isAndroidUa = /android/i.test(navigator.userAgent);

      const rows: CompatibilityTestRow[] = [
        {
          label: '1. Microphone Permission',
          status: permissions.mic === 'granted' ? 'pass' : 'fail',
          detail:
            permissions.mic === 'granted'
              ? 'মাইক্রোফোন অনুমতি অনুমোদিত আছে।'
              : 'এখনো অনুমোদিত নয় — ধাপ ২ থেকে অনুমতি দিন।',
        },
        {
          label: '2. Notification Permission',
          status: permissions.notifications === 'granted' ? 'pass' : 'limited',
          detail:
            permissions.notifications === 'granted'
              ? 'টাইমার ও সার্ভিস নোটিফিকেশন সক্রিয়।'
              : `বর্তমান অবস্থা: ${permissions.notifications}`,
        },
        {
          label: '3. Speech Recognition API',
          status: hasStt ? 'pass' : 'limited',
          detail: hasStt
            ? 'SpeechRecognition সক্রিয় (Android/Chrome STT পাওয়া গেছে)।'
            : 'নেটিভ Web Speech নেই — অফলাইন Whisper বা Android APK ব্যবহার করুন।',
        },
        {
          label: '4. Natural TTS Voices',
          status: voices.length > 0 ? (bnVoices > 0 ? 'pass' : 'limited') : 'fail',
          detail: `মোট ${voices.length}টি সিস্টেম ভয়েস পাওয়া গেছে (বাংলা ভয়েস: ${bnVoices}টি)।`,
        },
        {
          label: '5. Device RAM & Storage Cache',
          status: 'caches' in window ? 'pass' : 'limited',
          detail: `RAM: ${diag.ramGb ? `${diag.ramGb} GB` : 'অজানা'} · CPU Cores: ${diag.cpuCores} · Offline Cache: ${'caches' in window ? 'সমর্থিত' : 'নেই'}`,
        },
        {
          label: '6. Android ROLE_ASSISTANT & Hardware Gestures',
          status: 'limited',
          detail: isAndroidUa
            ? 'ওয়েব ব্রাউজারে ROLE_ASSISTANT / Power Button সরাসরি সেট করা যায় না; Java+XML প্রজেক্ট ZIP থেকে Android 8–16 APK বিল্ড করলে নেটিভভাবে কাজ করবে।'
            : 'ডেস্কটপ/নন-Android ব্রাউজার — Android APK বিল্ডে RoleManager সক্রিয় হবে।',
        },
      ];
      setCompatResults(rows);
    } finally {
      setRunningTests(false);
    }
  };

  const stepTitles = [
    '১. প্রয়োজনীয় পারমিশন পরীক্ষা',
    '২. Microphone পারমিশন রিকোয়েস্ট',
    '৩. Notification পারমিশন রিকোয়েস্ট',
    '৪. Default Assistant Role Availability',
    '৫. Default Digital Assistant সেটআপ',
    '৬. ভয়েস ভাষা (Voice Language)',
    '৭. ন্যাচারাল TTS ভয়েস সেটআপ',
    '৮. ঐচ্ছিক অফলাইন AI ও TTS মডেল',
    '৯. Wake Word ও Activation মোড',
    '১০. চূড়ান্ত সিস্টেম কম্প্যাটিবিলিটি টেস্ট',
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Erina 10-Step Automatic Setup Wizard"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-mono-tabular text-teal-700 font-semibold">
              ধাপ {step} / {TOTAL_STEPS}
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              {stepTitles[step - 1]}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="উইজার্ড বন্ধ করুন"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-1.5 bg-slate-100">
          <div
            className="h-full bg-teal-700 transition-all duration-200"
            style={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
          />
        </div>

        {/* Step Body */}
        <div className="p-6 overflow-y-auto space-y-4 text-sm text-slate-700">
          {step === 1 && (
            <div className="space-y-3">
              <p>কোনো পারমিশন জোর করে চালু করা হবে না। নিচে বর্তমান পারমিশনের অবস্থা দেখুন:</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="font-semibold text-slate-900">Microphone (RECORD_AUDIO)</div>
                  <div className="mt-1 font-mono-tabular">অবস্থা: {permissions.mic}</div>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="font-semibold text-slate-900">Notification (POST_NOTIFICATIONS)</div>
                  <div className="mt-1 font-mono-tabular">অবস্থা: {permissions.notifications}</div>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="font-semibold text-slate-900">Location (Weather / Local)</div>
                  <div className="mt-1 font-mono-tabular">অবস্থা: {permissions.location}</div>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="font-semibold text-slate-900">Camera / Torch</div>
                  <div className="mt-1 font-mono-tabular">অবস্থা: {permissions.camera}</div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <p>
                ভয়েস কমান্ড ও "হেই ইরিনা" শোনার জন্য মাইক্রোফোন অনুমতি প্রয়োজন। শুধু আপনার অনুমতির পরই মাইক ব্যবহার হবে।
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onRequestSinglePermission('mic')}
                  className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl"
                >
                  {permissions.mic === 'granted' ? 'মাইক্রোফোন অনুমোদিত আছে' : 'Microphone অনুমতি দিন'}
                </button>
                <span className="text-xs font-mono-tabular text-slate-500">
                  বর্তমান: {permissions.mic}
                </span>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <p>
                টাইমার, অ্যালার্ম এবং Android 14+ Foreground Microphone সার্ভিসের দৃশ্যমান স্ট্যাটাস নোটিফিকেশনের জন্য Notification অনুমতি প্রয়োজন।
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onRequestSinglePermission('notifications')}
                  className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl"
                >
                  {permissions.notifications === 'granted'
                    ? 'নোটিফিকেশন অনুমোদিত'
                    : 'Notification অনুমতি দিন'}
                </button>
                <span className="text-xs font-mono-tabular text-slate-500">
                  বর্তমান: {permissions.notifications}
                </span>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <p className="leading-relaxed">
                Android ফোনে Google Assistant-এর বদলে Erina-কে Default Digital Assistant সেট করতে Android OS-এর{' '}
                <span className="font-mono-tabular font-semibold">RoleManager.ROLE_ASSISTANT</span> (Android 10–16) অথবা{' '}
                <span className="font-mono-tabular font-semibold">ACTION_VOICE_INPUT_SETTINGS</span> (Android 8–9) ব্যবহৃত হয়।
              </p>
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 leading-relaxed">
                <strong>স্বচ্ছ তথ্য:</strong> ব্রাউজার বা PWA ট্যাব থেকে Android OS-এর ডিফল্ট অ্যাসিস্ট্যান্ট রোল পরিবর্তন করা যায় না। নিচের ধাপে দেওয়া Java+XML প্রজেক্ট ZIP (`com.mycompany.myapp`) দিয়ে Android Studio / AIDE-তে APK বিল্ড করলে সিস্টেম রোল ডায়ালগ সরাসরি কাজ করবে।
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <p className="leading-relaxed">
                Erina-এর সম্পূর্ণ <strong>Default Digital Assistant Java + XML প্রজেক্ট</strong> (`VoiceInteractionService`, `VoiceInteractionSessionService`, `AssistantRoleManager`, `PermissionManager`, `SettingsActivity`, XML ম্যানিফেস্ট ও লেআউট)-এর ZIP এখান থেকেই ডাউনলোড করুন:
              </p>
              <button
                type="button"
                onClick={downloadAndroidProjectZip}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl"
              >
                <Download className="w-4 h-4" />
                <span>Erina-Android-Default-Assistant-Java-XML.zip ডাউনলোড করুন</span>
              </button>
              <p className="text-xs text-slate-500">
                APK ইনস্টলের পর Settings → Apps → Default apps → Digital assistant app → Erina নির্বাচন করুন।
              </p>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-3">
              <p>আপনার প্রাথমিক ভয়েস কমান্ডের ভাষা বেছে নিন (বাংলা, Banglish, English ও Hindi সমর্থিত):</p>
              <select
                value={language}
                onChange={(e) => onChangeLanguage(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl"
              >
                <option value="bn-BD">বাংলা (বাংলাদেশ · Banglish মিশ্রিত)</option>
                <option value="bn-IN">বাংলা (ভারত)</option>
                <option value="en-US">English (US / Global)</option>
                <option value="hi-IN">हिन्दी (Hindi / Romanized)</option>
              </select>
            </div>
          )}

          {step === 7 && (
            <div className="space-y-4">
              <p>Erina-এর কথা বলার গতি ও স্বর নিজের মতো সেট করে টেস্ট করুন:</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="flex justify-between mb-1">
                    <span>গতি (Speed)</span>
                    <span className="font-mono-tabular font-semibold">{voicePrefs.rate.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1.35}
                    step={0.05}
                    value={voicePrefs.rate}
                    onChange={(e) =>
                      onChangeVoicePrefs({ ...voicePrefs, rate: Number(e.target.value) })
                    }
                    className="w-full accent-teal-700"
                  />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>পিচ (Pitch)</span>
                    <span className="font-mono-tabular font-semibold">{voicePrefs.pitch.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.85}
                    max={1.2}
                    step={0.03}
                    value={voicePrefs.pitch}
                    onChange={(e) =>
                      onChangeVoicePrefs({ ...voicePrefs, pitch: Number(e.target.value) })
                    }
                    className="w-full accent-teal-700"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  unlockMobileAudio();
                  speakReply('হ্যাঁ, বলুন। আমি এরিনা, আপনার ডিফল্ট ডিজিটাল অ্যাসিস্ট্যান্ট।', true, language);
                }}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl"
              >
                ভয়েস টেস্ট শুনুন
              </button>
            </div>
          )}

          {step === 8 && (
            <div className="space-y-3">
              <p className="leading-relaxed">
                বর্তমানে ক্যাশে প্রস্তুত মডেল: <strong className="font-mono-tabular">{installedCount} / {ASR_MODEL_CATALOG.length}টি</strong>।
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                অনুমতি ছাড়া কোনো মডেল কখনোই অটো-ডাউনলোড হয় না। অফলাইন Whisper, MMS Neural TTS বা Qwen3-0.6B নামাতে চাইলে উইজার্ড শেষে <strong>ভয়েস ল্যাব → মডেল ডাউনলোড ম্যানেজার</strong> থেকে আপনার ফোনের RAM অনুযায়ী নির্বাচন করুন।
              </p>
            </div>
          )}

          {step === 9 && (
            <div className="space-y-3">
              <p>হ্যান্ডস-ফ্রি Wake Word ("হেই ইরিনা" / "Hey Erina") নাকি শুধু বাটনে ট্যাপ করে ব্যবহার করতে চান?</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => onChangeListeningMode('hands-free')}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    listeningMode === 'hands-free'
                      ? 'border-teal-700 bg-teal-50 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <div className="font-bold">হ্যান্ডস-ফ্রি (Wake Word)</div>
                  <div className="mt-1 text-slate-600">"হেই ইরিনা" বা "Hey Erina" বললে নিজে থেকেই অ্যাক্টিভ হবে।</div>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeListeningMode('tap-only')}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    listeningMode === 'tap-only'
                      ? 'border-teal-700 bg-teal-50 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <div className="font-bold">ট্যাপ মোড (Privacy First)</div>
                  <div className="mt-1 text-slate-600">শুধু ট্যাপ করলে বা System Assist সেশনে মাইক চালু হবে।</div>
                </button>
              </div>
            </div>
          )}

          {step === 10 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-slate-600">
                  সব বাস্তব সিস্টেম ও ব্রাউজার ক্ষমতা সরাসরি পরীক্ষা করুন:
                </p>
                <button
                  type="button"
                  disabled={runningTests}
                  onClick={runRealCompatibilitySuite}
                  className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl shrink-0"
                >
                  {runningTests ? 'পরীক্ষা চলছে...' : 'Compatibility Test চালান'}
                </button>
              </div>

              {compatResults && (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                  {compatResults.map((row) => (
                    <div key={row.label} className="p-3 bg-white flex items-start justify-between gap-3 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">{row.label}</div>
                        <div className="text-slate-600 mt-0.5 leading-snug">{row.detail}</div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold shrink-0 ${
                          row.status === 'pass'
                            ? 'text-teal-700'
                            : row.status === 'limited'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }`}
                      >
                        {row.status === 'pass' ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <ShieldAlert className="w-4 h-4" />
                        )}
                        <span>
                          {row.status === 'pass'
                            ? 'সক্রিয়'
                            : row.status === 'limited'
                              ? 'শর্তসাপেক্ষ'
                              : 'প্রয়োজন'}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1 min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 disabled:opacity-40 rounded-xl"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>আগের ধাপ</span>
          </button>

          {step < TOTAL_STEPS ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(TOTAL_STEPS, s + 1))}
              className="inline-flex items-center gap-1 min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl"
            >
              <span>পরবর্তী ধাপ</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl"
            >
              সেটআপ সম্পন্ন
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
