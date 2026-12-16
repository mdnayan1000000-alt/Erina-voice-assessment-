import { useEffect, useState } from 'react';
import {
  BrainCircuit,
  Check,
  Copy,
  Download,
  FileCode2,
  Mic,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Volume2,
} from 'lucide-react';
import { AiBrainMode, isQwenModelLoaded, unloadQwen3Model } from '../lib/ai/hybridAiBrain';
import {
  ANDROID_14_SOURCE_FILES,
  downloadAndroidProjectZip,
} from '../lib/androidNativePack';
import { speakReply, unlockMobileAudio } from '../lib/irinaAudioFeedback';
import { IrinaWakeEngine } from '../lib/irinaWakeEngine';
import {
  VoicePreferences,
  getLoadedTtsModelId,
  listSystemVoicesForLanguage,
  unloadTtsModels,
} from '../lib/tts/neuralTtsEngine';
import { DownloadedModelsTab } from './DownloadedModelsTab';

interface IrinaSettingsTrainTabProps {
  engine: IrinaWakeEngine;
  hasCustomModel: boolean;
  autoArm: boolean;
  onToggleAutoArm: (val: boolean) => void;
  voiceReplyEnabled: boolean;
  onToggleVoiceReply: (val: boolean) => void;
  wakeGreetingEnabled: boolean;
  onToggleWakeGreeting: (val: boolean) => void;
  continuousConversationEnabled: boolean;
  onToggleContinuousConversation: (val: boolean) => void;
  conversationTimeoutMs: number;
  onChangeConversationTimeoutMs: (ms: number) => void;
  wakeLockEnabled: boolean;
  onToggleWakeLock: (val: boolean) => void;
  language: string;
  onChangeLanguage: (lang: string) => void;
  customThreshold: number;
  onChangeThreshold: (val: number) => void;
  voicePrefs: VoicePreferences;
  onChangeVoicePrefs: (next: VoicePreferences) => void;
  aiMode: AiBrainMode;
  onChangeAiMode: (mode: AiBrainMode) => void;
  conversationMemoryCount: number;
  onClearConversationMemory: () => void;
  ensureMicFreeForTraining: () => Promise<void>;
}

const NOISE_LABEL = '_background_noise_';
const IRINA_LABEL = 'ইরিনা';

export function IrinaSettingsTrainTab({
  engine,
  hasCustomModel,
  autoArm,
  onToggleAutoArm,
  voiceReplyEnabled,
  onToggleVoiceReply,
  wakeGreetingEnabled,
  onToggleWakeGreeting,
  continuousConversationEnabled,
  onToggleContinuousConversation,
  conversationTimeoutMs,
  onChangeConversationTimeoutMs,
  wakeLockEnabled,
  onToggleWakeLock,
  language,
  onChangeLanguage,
  customThreshold,
  onChangeThreshold,
  voicePrefs,
  onChangeVoicePrefs,
  aiMode,
  onChangeAiMode,
  conversationMemoryCount,
  onClearConversationMemory,
  ensureMicFreeForTraining,
}: IrinaSettingsTrainTabProps) {
  const [counts, setCounts] = useState<Record<string, number>>(() => engine.getTrainerCounts());
  const [recordingFor, setRecordingFor] = useState<string | null>(null);
  const [isTraining, setIsTraining] = useState(false);
  const [trainStatus, setTrainStatus] = useState<string | null>(null);
  const [selectedJavaFile, setSelectedJavaFile] = useState(ANDROID_14_SOURCE_FILES[0].name);
  const [javaCategory, setJavaCategory] = useState<
    'all' | 'manifest-gradle' | 'xml' | 'core-service' | 'assistant-ui' | 'engines'
  >('all');
  const [copiedJava, setCopiedJava] = useState(false);
  const [epochInfo, setEpochInfo] = useState<{ epoch: number; total: number; acc: number } | null>(
    null
  );
  const [voiceTick, setVoiceTick] = useState(0);
  const [ramNotice, setRamNotice] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const onVoices = () => setVoiceTick((v) => v + 1);
    window.speechSynthesis.addEventListener?.('voiceschanged', onVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', onVoices);
    };
  }, []);

  void voiceTick;
  const activeLangCode: 'bn' | 'hi' | 'en' = language.startsWith('hi')
    ? 'hi'
    : language.startsWith('en')
      ? 'en'
      : 'bn';
  const systemVoicesForLang = listSystemVoicesForLanguage(activeLangCode);
  const selectedVoiceUri =
    activeLangCode === 'bn'
      ? voicePrefs.preferredVoiceUriBn
      : activeLangCode === 'hi'
        ? voicePrefs.preferredVoiceUriHi
        : voicePrefs.preferredVoiceUriEn;

  const handleRecord = async (label: typeof IRINA_LABEL | typeof NOISE_LABEL) => {
    if (recordingFor || isTraining) return;
    setTrainStatus(null);
    try {
      await ensureMicFreeForTraining();
      setRecordingFor(label);
      await engine.collectTrainerSample(label);
      setCounts({ ...engine.getTrainerCounts() });
    } catch (err) {
      setTrainStatus(err instanceof Error ? err.message : 'রেকর্ডিং করা যায়নি।');
    } finally {
      setRecordingFor(null);
    }
  };

  const handleTrainIrina = async () => {
    setTrainStatus(null);
    setIsTraining(true);
    try {
      const res = await engine.trainAndSaveIrinaModel((epoch, total, acc) => {
        setEpochInfo({ epoch, total, acc });
      });
      setTrainStatus(
        `আপনার নিজের কণ্ঠে "ইরিনা" মডেল ব্রাউজারে সেভ হয়েছে! (Accuracy: ${(res.acc * 100).toFixed(1)}%)`
      );
    } catch (err) {
      setTrainStatus(err instanceof Error ? err.message : 'ট্রেনিং ব্যর্থ হয়েছে।');
    } finally {
      setIsTraining(false);
    }
  };

  const handleResetTrainedModel = async () => {
    engine.clearTrainerExamples();
    await engine.clearSavedIrinaModel();
    setCounts({});
    setEpochInfo(null);
    setTrainStatus('কাস্টম সেভ করা "ইরিনা" মডেল মুছে ফেলা হয়েছে।');
  };

  const noiseCount = counts[NOISE_LABEL] ?? 0;
  const irinaCount = counts[IRINA_LABEL] ?? 0;
  const canTrain = !isTraining && noiseCount >= 4 && irinaCount >= 5;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Offline "ইরিনা" Voice Training */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                নিজের কণ্ঠে অফলাইন "ইরিনা" ট্রেইন করুন
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                একবার ট্রেইন করে সেভ করলে ইন্টারনেট ছাড়াই আপনার কণ্ঠের "ইরিনা" ডাকে সাড়া দেবে।
              </p>
            </div>
            <span className="text-xs font-mono-tabular font-medium text-teal-700 shrink-0">
              {hasCustomModel ? 'মডেল সেভ আছে' : 'ঐচ্ছিক (সুপারিশকৃত)'}
            </span>
          </div>

          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  ১. ঘরের নীরবতা (Background Noise)
                </div>
                <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                  সংগৃহীত: {noiseCount} / কমপক্ষে ৪টি
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(recordingFor) || isTraining}
                onClick={() => handleRecord(NOISE_LABEL)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{recordingFor === NOISE_LABEL ? 'রেকর্ড হচ্ছে...' : 'নয়েজ রেকর্ড (১ সে.)'}</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-white border border-slate-200 rounded-xl">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  ২. আপনার কণ্ঠে "ইরিনা" বলুন
                </div>
                <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                  সংগৃহীত: {irinaCount} / কমপক্ষে ৫টি (৮–১০টি দিলে সেরা ফল)
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(recordingFor) || isTraining}
                onClick={() => handleRecord(IRINA_LABEL)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{recordingFor === IRINA_LABEL ? '"ইরিনা" বলুন...' : '"ইরিনা" রেকর্ড (১ সে.)'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            {hasCustomModel ? (
              <button
                type="button"
                onClick={handleResetTrainedModel}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-xl transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>সেভ করা মডেল মুছুন</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  engine.clearTrainerExamples();
                  setCounts({});
                }}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>স্যাম্পল রিসেট</span>
              </button>
            )}

            <button
              type="button"
              disabled={!canTrain}
              onClick={handleTrainIrina}
              className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-40 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              {isTraining ? 'ট্রেইন হচ্ছে...' : 'ট্রেইন ও সেভ করুন'}
            </button>
          </div>

          {epochInfo && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-mono-tabular text-slate-600">
                <span>Epoch {epochInfo.epoch} / {epochInfo.total}</span>
                <span>Accuracy {(epochInfo.acc * 100).toFixed(1)}%</span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-600 transition-all duration-150"
                  style={{ width: `${(epochInfo.epoch / epochInfo.total) * 100}%` }}
                />
              </div>
            </div>
          )}

          {trainStatus && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700">
              {trainStatus}
            </div>
          )}
        </div>

        {/* Device & Mobile Permission Settings */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
            <ShieldCheck className="w-4 h-4 text-teal-700" />
            <h2 className="text-base font-semibold text-slate-900">মোবাইল ও পারমিশন সেটিংস</h2>
          </div>

          <div className="space-y-4">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">একবার পারমিশনে অটো-চালু</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  পারমিশন দেওয়া থাকলে অ্যাপ খুললেই ইরিনা নিজে থেকে শোনা শুরু করবে।
                </div>
              </div>
              <input
                type="checkbox"
                checked={autoArm}
                onChange={(e) => onToggleAutoArm(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-teal-700 rounded shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">ভয়েস উত্তর (Speak Reply)</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  কমান্ডের পর ইরিনা মুখে উত্তর বলে শোনাবে।
                </div>
              </div>
              <input
                type="checkbox"
                checked={voiceReplyEnabled}
                onChange={(e) => onToggleVoiceReply(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-teal-700 rounded shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Wake Greeting ("হ্যাঁ, বলুন। আমি এরিনা।")
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  "হেই ইরিনা" বলার পর সম্ভাষণ বলে শেষ হওয়া মাত্র কমান্ড শোনা শুরু করবে।
                </div>
              </div>
              <input
                type="checkbox"
                checked={wakeGreetingEnabled}
                onChange={(e) => onToggleWakeGreeting(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-teal-700 rounded shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">অবিরাম কথোপকথন (Multi-Turn)</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  TTS উত্তর শেষ হওয়ার সাথে সাথে আবার হেই ইরিনা না বলেই পরের কমান্ড শুনবে।
                </div>
              </div>
              <input
                type="checkbox"
                checked={continuousConversationEnabled}
                onChange={(e) => onToggleContinuousConversation(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-teal-700 rounded shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">স্ক্রিন চালু রাখুন (Wake Lock)</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  ইরিনা চালু থাকা অবস্থায় মোবাইলের স্ক্রিন হঠাৎ অফ হয়ে যাওয়া রোধ করে।
                </div>
              </div>
              <input
                type="checkbox"
                checked={wakeLockEnabled}
                onChange={(e) => onToggleWakeLock(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-teal-700 rounded shrink-0"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  ভয়েস কমান্ডের ভাষা
                </label>
                <select
                  value={language}
                  onChange={(e) => onChangeLanguage(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
                >
                  <option value="bn-BD">বাংলা (বাংলাদেশ)</option>
                  <option value="bn-IN">বাংলা (ভারত)</option>
                  <option value="hi-IN">हिन्दी (Hindi)</option>
                  <option value="en-US">English (US)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  নীরবতা টাইমআউট (Standby)
                </label>
                <select
                  value={conversationTimeoutMs}
                  onChange={(e) => onChangeConversationTimeoutMs(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
                >
                  <option value={8000}>8 সেকেন্ড</option>
                  <option value={12000}>12 সেকেন্ড (সুপারিশকৃত)</option>
                  <option value={18000}>18 সেকেন্ড</option>
                  <option value={25000}>25 সেকেন্ড</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-700">অফলাইন "ইরিনা" সেন্সিটিভিটি</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {(customThreshold * 100).toFixed(0)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={0.95}
                step={0.05}
                value={customThreshold}
                onChange={(e) => onChangeThreshold(Number(e.target.value))}
                className="w-full accent-teal-700"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Natural Human-Like Voice Engine & Hybrid AI Memory Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-teal-700" />
              <h2 className="text-base font-semibold text-slate-900">
                ন্যাচারাল হিউম্যান ভয়েস ইঞ্জিন (TTS)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                unlockMobileAudio();
                const sample =
                  activeLangCode === 'en'
                    ? 'Hello, I am Erina. Sentences now stream smoothly with natural pauses.'
                    : activeLangCode === 'hi'
                      ? 'नमस्ते, मैं इरिना हूँ। अब मैं प्राकृतिक विराम के साथ बोलती हूँ।'
                      : 'হ্যাঁ, বলুন। আমি এরিনা। এখন প্রতিটি বাক্য স্বাভাবিক বিরতি ও স্বরভঙ্গিসহ শোনানো হচ্ছে।';
                speakReply(sample, true, language);
              }}
              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors"
            >
              ভয়েস টেস্ট
            </button>
          </div>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">TTS ইঞ্জিন মোড</label>
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => onChangeVoicePrefs({ ...voicePrefs, mode: 'natural-streaming' })}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    voicePrefs.mode === 'natural-streaming'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Natural Streaming (System Neural)
                </button>
                <button
                  type="button"
                  onClick={() => onChangeVoicePrefs({ ...voicePrefs, mode: 'neural-onnx' })}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    voicePrefs.mode === 'neural-onnx'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Offline Neural ONNX (MMS)
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Offline Neural ONNX ব্যবহার করতে ভয়েস ল্যাব থেকে ভাষার নিজস্ব MMS মডেল নামাতে হবে; ইংরেজি মডেল কখনো বাংলায় ব্যবহৃত হয় না।
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700">কথার গতি (Speed)</span>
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

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700">স্বরের পিচ (Pitch)</span>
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

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                সিস্টেম ভয়েস নির্বাচন ({activeLangCode.toUpperCase()})
              </label>
              <select
                value={selectedVoiceUri}
                onChange={(e) => {
                  const uri = e.target.value;
                  if (activeLangCode === 'bn') {
                    onChangeVoicePrefs({ ...voicePrefs, preferredVoiceUriBn: uri });
                  } else if (activeLangCode === 'hi') {
                    onChangeVoicePrefs({ ...voicePrefs, preferredVoiceUriHi: uri });
                  } else {
                    onChangeVoicePrefs({ ...voicePrefs, preferredVoiceUriEn: uri });
                  }
                }}
                className="w-full min-h-[42px] px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
              >
                <option value="">স্বয়ংক্রিয় সেরা ন্যাচারাল ভয়েস (Auto)</option>
                {systemVoicesForLang.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
            <BrainCircuit className="w-4 h-4 text-teal-700" />
            <h2 className="text-base font-semibold text-slate-900">
              হাইব্রিড AI ব্রেইন, মেমোরি ও 4GB RAM সুরক্ষা
            </h2>
          </div>

          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <label className="block font-medium text-slate-700">বুদ্ধিমত্তা মোড</label>
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl">
                {(
                  [
                    { id: 'hybrid', label: 'Hybrid (Local + Free Online)' },
                    { id: 'local-only', label: 'Local Only (Offline)' },
                    { id: 'online-only', label: 'Online Search Only' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeAiMode(m.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      aiMode === m.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <div className="font-semibold text-slate-900">
                  কথোপকথন স্মৃতি (Conversation Memory)
                </div>
                <div className="text-slate-500 mt-0.5">
                  সংরক্ষিত: {conversationMemoryCount} টার্ন (পাসওয়ার্ড/OTP/PIN স্বয়ংক্রিয়ভাবে বাদ দেওয়া হয়)
                </div>
              </div>
              <button
                type="button"
                disabled={conversationMemoryCount === 0}
                onClick={onClearConversationMemory}
                className="min-h-[38px] px-3 py-1.5 font-semibold text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-40 rounded-lg transition-colors"
              >
                মেমোরি মুছুন
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <div className="font-semibold text-slate-900">RAM অপ্টিমাইজেশন (4GB Safe)</div>
                <div className="text-slate-500 mt-0.5">
                  একসাথে বড় AI ও TTS মডেল লোড না করে অব্যবহৃত মডেল আনলোড করুন।
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const hadLlm = isQwenModelLoaded();
                  const hadTts = getLoadedTtsModelId();
                  await unloadQwen3Model();
                  await unloadTtsModels();
                  setRamNotice(
                    hadLlm || hadTts
                      ? 'লোড থাকা AI/TTS মডেল RAM থেকে আনলোড করা হয়েছে।'
                      : 'কোনো ভারী AI/TTS মডেল বর্তমানে RAM-এ লোড নেই।'
                  );
                }}
                className="min-h-[38px] px-3 py-1.5 font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
              >
                মডেল আনলোড (Free RAM)
              </button>
            </div>

            {ramNotice && <div className="text-xs text-teal-700 font-medium">{ramNotice}</div>}
          </div>
        </div>
      </div>

      <DownloadedModelsTab />

      {/* Complete Android 8–16 Default Digital Assistant Project Pack (Java + XML) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-teal-700" />
              <h2 className="text-base font-semibold text-slate-900">
                Android 8–16 Default Digital Assistant Project (Java + XML · com.mycompany.myapp)
              </h2>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              ব্রাউজার থেকে Android OS-এর <span className="font-mono-tabular text-slate-800">RoleManager.ROLE_ASSISTANT</span> বা সিস্টেম <span className="font-mono-tabular text-slate-800">VoiceInteractionService</span> চালানো যায় না। সম্পূর্ণ ১৮ ফাইল (Manifest, Gradle, XML Layouts, 12টি Java ক্লাস) এক ক্লিকে ZIP ডাউনলোড করে Android Studio বা AIDE IDE-তে APK বিল্ড করুন।
            </p>
          </div>
          <button
            type="button"
            onClick={downloadAndroidProjectZip}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>সম্পূর্ণ প্রজেক্ট (.zip) ডাউনলোড</span>
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: `সব (${ANDROID_14_SOURCE_FILES.length})` },
              { id: 'manifest-gradle', label: 'Manifest & Gradle' },
              { id: 'xml', label: 'XML Layouts/Meta' },
              { id: 'core-service', label: 'Role & Voice Service' },
              { id: 'assistant-ui', label: 'Floating Overlay & UI' },
              { id: 'engines', label: 'Speech / AI / TTS / Commands' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setJavaCategory(cat.id);
                const firstMatch =
                  cat.id === 'all'
                    ? ANDROID_14_SOURCE_FILES[0]
                    : ANDROID_14_SOURCE_FILES.find((f) => f.category === cat.id);
                if (firstMatch) setSelectedJavaFile(firstMatch.name);
              }}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-xl transition-colors ${
                javaCategory === cat.id
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {ANDROID_14_SOURCE_FILES.filter(
            (file) => javaCategory === 'all' || file.category === javaCategory
          ).map((file) => (
            <button
              key={file.name}
              type="button"
              onClick={() => {
                setSelectedJavaFile(file.name);
                setCopiedJava(false);
              }}
              className={`px-3 py-1.5 text-xs font-mono-tabular rounded-xl border transition-colors ${
                selectedJavaFile === file.name
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {file.name}
            </button>
          ))}
        </div>

        {(() => {
          const currentFile =
            ANDROID_14_SOURCE_FILES.find((f) => f.name === selectedJavaFile) ||
            ANDROID_14_SOURCE_FILES[0];

          const handleCopyJava = async () => {
            try {
              await navigator.clipboard.writeText(currentFile.content);
              setCopiedJava(true);
              window.setTimeout(() => setCopiedJava(false), 1800);
            } catch {
              // ignore
            }
          };

          const handleDownloadJava = () => {
            const blob = new Blob([currentFile.content], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = currentFile.name;
            a.click();
            URL.revokeObjectURL(url);
          };

          return (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <div>
                  <span className="font-mono-tabular font-semibold text-slate-800">
                    {currentFile.path}
                  </span>{' '}
                  · {currentFile.roleBn}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyJava}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                  >
                    {copiedJava ? <Check className="w-3.5 h-3.5 text-teal-700" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedJava ? 'কপি হয়েছে' : 'কপি'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJava}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ডাউনলোড</span>
                  </button>
                </div>
              </div>
              <pre className="p-4 bg-slate-950 text-slate-100 rounded-xl text-[11px] leading-relaxed font-mono-tabular overflow-x-auto max-h-[360px]">
                {currentFile.content}
              </pre>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
