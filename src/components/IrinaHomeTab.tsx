import { useState } from 'react';
import {
  Activity,
  Bell,
  Clock,
  Download,
  ExternalLink,
  Flashlight,
  Layers,
  MapPin,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  AiBrainMode,
  AnswerVerificationLevel,
} from '../lib/ai/hybridAiBrain';
import { downloadAndroidProjectZip } from '../lib/androidNativePack';
import {
  CommandLogEntry,
  IrinaTimer,
  PendingConfirmationAction,
  RichCardData,
} from '../lib/irinaCommandEngine';
import {
  DiagnosticLogEntry,
  IrinaLifecycleState,
  IrinaListenPhase,
  SpeechLoopStatus,
  WakeListeningMode,
} from '../lib/irinaWakeEngine';
import { AssistantResultCard } from './AssistantResultCard';
import { WaveformCanvas } from './WaveformCanvas';

export interface AssistantPermissionsState {
  mic: 'granted' | 'prompt' | 'denied' | 'unknown';
  notifications: 'granted' | 'default' | 'denied' | 'unsupported';
  location: 'granted' | 'prompt' | 'denied' | 'unknown';
  camera: 'granted' | 'prompt' | 'denied' | 'unknown';
}

interface IrinaHomeTabProps {
  phase: IrinaListenPhase;
  lifecycleState: IrinaLifecycleState;
  speechStatus: SpeechLoopStatus;
  listeningMode: WakeListeningMode;
  onChangeListeningMode: (mode: WakeListeningMode) => void;
  usingOfflineWakeStandby: boolean;
  ledBoostActive: boolean;
  vadProb: number;
  irinaScore: number;
  waveform: Float32Array | null;
  liveTranscript: string;
  lastReply: string;
  lastAnswerMeta?: {
    verification?: AnswerVerificationLevel;
    engineUsed?: string;
  };
  latestCard?: RichCardData;
  pendingConfirmation: PendingConfirmationAction | null;
  onResolvePendingConfirmation: (approved: boolean) => void;
  aiMode: AiBrainMode;
  onChangeAiMode: (mode: AiBrainMode) => void;
  conversationMemoryCount: number;
  onClearConversationMemory: () => void;
  language: string;
  onChangeLanguage: (lang: string) => void;
  hasCustomIrinaModel: boolean;
  speechSupported: boolean;
  torchOn: boolean;
  permissions: AssistantPermissionsState;
  timers: IrinaTimer[];
  nowMs: number;
  logs: CommandLogEntry[];
  conversationTurn: number;
  conversationRemainingSec: number;
  continuousConversationEnabled: boolean;
  onToggleContinuousConversation: (val: boolean) => void;
  conversationTimeoutMs: number;
  onChangeConversationTimeoutMs: (ms: number) => void;
  diagnostics: DiagnosticLogEntry[];
  onClearDiagnostics: () => void;
  onGrantAllAndArm: () => void;
  onRequestSinglePermission: (kind: 'mic' | 'notifications' | 'location' | 'camera') => void;
  onDisarm: () => void;
  onManualWake: () => void;
  onPreviewLed: () => void;
  onRunTextCommand: (text: string) => void;
  onCancelTimer: (id: string) => void;
  onClearLogs: () => void;
  onOpenAssistantOverlay: (invocationLabel: string) => void;
  onOpenSetupWizard: () => void;
}

const QUICK_COMMANDS = [
  'গুড মর্নিং',
  'ক্যাপাসিটর কীভাবে কাজ করে?',
  'আজকের খবর বলো',
  'আজকের আবহাওয়া কেমন?',
  '১০০ ডলার সমান কত টাকা?',
  '৫ মিনিটের টাইমার দাও',
  'ব্যাটারি কত পার্সেন্ট?',
  'টর্চ জ্বালাও',
];

function formatPermLabel(state: string) {
  if (state === 'granted') return 'অনুমোদিত';
  if (state === 'denied') return 'ব্লকড';
  if (state === 'unsupported') return 'সমর্থিত নয়';
  return 'ট্যাপ করে দিন';
}

function formatSpeechStatusLabel(status: SpeechLoopStatus, usingOfflineWakeStandby: boolean) {
  if (status === 'listening') return 'মাইক্রোফোন শুনছে';
  if (status === 'paused') {
    return usingOfflineWakeStandby ? 'অফলাইন ওয়েক-স্ট্যান্ডবাই' : 'মাইক বিরতিতে';
  }
  if (status === 'unsupported') return 'STT অসমর্থিত';
  if (status === 'error') return 'মাইক ত্রুটি';
  return 'মাইক সম্পূর্ণ বন্ধ';
}

const LIFECYCLE_STEPS: Array<{ state: IrinaLifecycleState; label: string }> = [
  { state: 'STANDBY', label: 'STANDBY' },
  { state: 'WAKE_DETECTED', label: 'WAKE' },
  { state: 'LISTENING', label: 'LISTENING' },
  { state: 'PROCESSING', label: 'PROCESSING' },
  { state: 'SPEAKING', label: 'SPEAKING' },
  { state: 'LISTENING_AGAIN', label: 'FOLLOW-UP' },
];

export function IrinaHomeTab({
  phase,
  lifecycleState,
  speechStatus,
  listeningMode,
  onChangeListeningMode,
  usingOfflineWakeStandby,
  ledBoostActive,
  vadProb,
  irinaScore,
  waveform,
  liveTranscript,
  lastReply,
  lastAnswerMeta,
  latestCard,
  pendingConfirmation,
  onResolvePendingConfirmation,
  aiMode,
  onChangeAiMode,
  conversationMemoryCount,
  onClearConversationMemory,
  language,
  onChangeLanguage,
  hasCustomIrinaModel,
  speechSupported,
  torchOn,
  permissions,
  timers,
  nowMs,
  logs,
  conversationTurn,
  conversationRemainingSec,
  continuousConversationEnabled,
  onToggleContinuousConversation,
  conversationTimeoutMs,
  onChangeConversationTimeoutMs,
  diagnostics,
  onClearDiagnostics,
  onGrantAllAndArm,
  onRequestSinglePermission,
  onDisarm,
  onManualWake,
  onPreviewLed,
  onRunTextCommand,
  onCancelTimer,
  onClearLogs,
  onOpenAssistantOverlay,
  onOpenSetupWizard,
}: IrinaHomeTabProps) {
  const [typedCommand, setTypedCommand] = useState('');
  const [rightFeedTab, setRightFeedTab] = useState<'commands' | 'diagnostics'>('commands');

  const isArmed = phase !== 'idle';
  const isWakeGlow = ledBoostActive || phase === 'command' || phase === 'executing';
  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = typedCommand.trim();
    if (!trimmed) return;
    onRunTextCommand(trimmed);
    setTypedCommand('');
  };

  const formatCountdown = (endsAt: number) => {
    const diffSec = Math.max(0, Math.ceil((endsAt - nowMs) / 1000));
    const mins = Math.floor(diffSec / 60);
    const secs = diffSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const phaseTitle =
    lifecycleState === 'IDLE'
      ? listeningMode === 'tap-only'
        ? 'ট্যাপ মোড — মাইক্রোফোন এখন সম্পূর্ণ বন্ধ'
        : 'ইরিনা এখন বন্ধ আছে'
      : lifecycleState === 'INITIALIZING'
        ? 'ইরিনা চালু হচ্ছে...'
        : lifecycleState === 'WAKE_DETECTED'
          ? 'হেই ইরিনা শনাক্ত হয়েছে — প্রস্তুত...'
          : lifecycleState === 'LISTENING_AGAIN'
            ? `অবিরাম কথোপকথন (টার্ন #${conversationTurn}) — সরাসরি পরের কমান্ড বলুন`
            : lifecycleState === 'LISTENING'
              ? 'শুনছি — আপনার কমান্ড বলুন...'
              : lifecycleState === 'PROCESSING'
                ? 'কমান্ড প্রসেস করা হচ্ছে...'
                : lifecycleState === 'SPEAKING'
                  ? 'ইরিনা উত্তর বলছে (মাইক লকড)...'
                  : 'ইরিনা স্ট্যান্ডবাই — বলুন "হেই ইরিনা" বা "Hey Erina"';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Primary Voice Hub */}
      <div className="lg:col-span-7 space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          {/* Listening Mode Switch: Hands-Free vs Tap-Only (Mic Off When Idle) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl w-fit">
              <button
                type="button"
                onClick={() => onChangeListeningMode('hands-free')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  listeningMode === 'hands-free'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                হ্যান্ডস-ফ্রি ("হেই ইরিনা")
              </button>
              <button
                type="button"
                onClick={() => onChangeListeningMode('tap-only')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  listeningMode === 'tap-only'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ট্যাপ মোড (বাকি সময় মাইক বন্ধ)
              </button>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              {listeningMode === 'tap-only'
                ? 'ট্যাপ করলে শুধু কমান্ডের সময় ফোনের মাইক চালু হবে, বাকি সময় বন্ধ থাকবে।'
                : usingOfflineWakeStandby
                  ? 'অফলাইন মডেল চালু — "ইরিনা" না বলা পর্যন্ত Google STT বন্ধ থাকবে।'
                  : 'হ্যান্ডস-ফ্রি চালু থাকলে ব্রাউজারের নিয়মে ফোনে স্থির মাইক চিহ্ন দেখাবে।'}
            </p>
          </div>

          {/* Hybrid AI Brain Mode & Short-Term Memory Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-600">AI মোড:</span>
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl">
                {(
                  [
                    { id: 'hybrid', label: 'Hybrid (স্মার্ট)' },
                    { id: 'local-only', label: 'অফলাইন (Local)' },
                    { id: 'online-only', label: 'Online Search' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeAiMode(item.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      aiMode === item.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="inline-flex items-center gap-2 text-[11px] text-slate-600">
              <span className="font-mono-tabular">স্মৃতি: {conversationMemoryCount} টার্ন</span>
              {conversationMemoryCount > 0 && (
                <button
                  type="button"
                  onClick={onClearConversationMemory}
                  className="text-red-600 hover:underline font-medium"
                >
                  মেমোরি মুছুন
                </button>
              )}
            </div>
          </div>

          {/* Status + Language Switch + Primary Permission / Arm CTA */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{phaseTitle}</h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                <span>{formatSpeechStatusLabel(speechStatus, usingOfflineWakeStandby)}</span>
                <span aria-hidden="true">·</span>
                <span>{hasCustomIrinaModel ? 'অফলাইন মডেল যুক্ত' : 'হাইব্রিড ভয়েস চালু'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">VAD {(vadProb * 100).toFixed(0)}%</span>
                {hasCustomIrinaModel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      Irina {(irinaScore * 100).toFixed(0)}%
                    </span>
                  </>
                )}
                {torchOn && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                      <Flashlight className="w-3.5 h-3.5" />
                      টর্চ চালু
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {/* Multilingual quick toggle */}
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => onChangeLanguage('bn-BD')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    language.startsWith('bn')
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  বাংলা
                </button>
                <button
                  type="button"
                  onClick={() => onChangeLanguage('en-US')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    language === 'en-US'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => onChangeLanguage('hi-IN')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    language === 'hi-IN'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  HI
                </button>
              </div>

              {!isArmed ? (
                <button
                  type="button"
                  onClick={
                    listeningMode === 'tap-only' && permissions.mic === 'granted'
                      ? onManualWake
                      : onGrantAllAndArm
                  }
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 active:scale-[0.98] rounded-xl transition-all whitespace-nowrap shrink-0"
                >
                  <Mic className="w-4 h-4" />
                  <span>
                    {listeningMode === 'tap-only' && permissions.mic === 'granted'
                      ? 'ট্যাপ করে বলুন'
                      : 'সব পারমিশন দিয়ে চালু করুন'}
                  </span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onManualWake}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>কমান্ড</span>
                  </button>
                  <button
                    type="button"
                    onClick={onPreviewLed}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>LED</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDisarm}
                    aria-label="ইরিনা বন্ধ করুন"
                    className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-xl transition-colors shrink-0"
                  >
                    <MicOff className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Central Glowing LED Voice Orb + Live Waveform + Google-Assistant Style Answer Card */}
          <div
            className={`relative rounded-2xl p-4 sm:p-5 border transition-all duration-300 overflow-hidden space-y-4 ${
              isWakeGlow
                ? 'bg-slate-950 border-cyan-400/60 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center gap-4">
              {/* Glowing LED Orb Button */}
              <div className="relative shrink-0">
                {(isArmed || ledBoostActive) && (
                  <div
                    aria-hidden="true"
                    className={`absolute -inset-1.5 rounded-full ${
                      isWakeGlow ? 'animate-irina-led-spin-fast' : 'animate-irina-led-spin'
                    }`}
                    style={{
                      background: isWakeGlow
                        ? 'conic-gradient(from 0deg, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #f59e0b, #10b981, #06b6d4)'
                        : 'conic-gradient(from 0deg, #0d9488, #0284c7, #6366f1, #0d9488)',
                      filter: isWakeGlow ? 'blur(6px)' : 'blur(3px)',
                      opacity: isWakeGlow ? 1 : 0.65,
                    }}
                  />
                )}
                <button
                  type="button"
                  onClick={
                    isArmed || (listeningMode === 'tap-only' && permissions.mic === 'granted')
                      ? onManualWake
                      : onGrantAllAndArm
                  }
                  aria-label={isArmed ? 'কমান্ড শুনুন' : 'ইরিনা চালু করুন'}
                  className={`relative w-16 h-16 rounded-full flex items-center justify-center transition-transform active:scale-95 ${
                    isWakeGlow
                      ? 'bg-slate-900 text-cyan-300 border border-cyan-300/60'
                      : isArmed
                        ? 'bg-slate-900 text-white border border-teal-400/40'
                        : 'bg-white border border-slate-300 text-slate-700'
                  }`}
                >
                  <Mic className="w-6 h-6" />
                </button>
              </div>

              <div className="min-w-0 flex-1">
                <div
                  className={`text-xs font-medium ${
                    isWakeGlow ? 'text-cyan-300' : 'text-slate-500'
                  }`}
                >
                  {isWakeGlow ? 'হেই ইরিনা সক্রিয় — LED গ্লো অন' : 'লাইভ শোনা কথা'}
                </div>
                <div
                  className={`text-sm font-semibold truncate mt-0.5 ${
                    isWakeGlow ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {liveTranscript ||
                    (isArmed
                      ? usingOfflineWakeStandby
                        ? 'অফলাইন স্ট্যান্ডবাই: বলুন "ইরিনা"'
                        : 'বলুন: "হেই ইরিনা" বা "হেই এরিনা"'
                      : listeningMode === 'tap-only'
                        ? 'কথা বলতে মাইক বাটনে ট্যাপ করুন'
                        : 'চালু করতে ট্যাপ করুন')}
                </div>

                {/* 4-color Assistant Equalizer Bars during active wake/command */}
                {isWakeGlow && (
                  <div className="flex items-center gap-1.5 mt-2 h-3">
                    {['bg-cyan-400', 'bg-blue-500', 'bg-violet-500', 'bg-pink-500', 'bg-emerald-400'].map(
                      (colorClass, idx) => (
                        <span
                          key={colorClass}
                          className={`w-6 h-1.5 rounded-full ${colorClass} animate-irina-led-pulse`}
                          style={{ animationDelay: `${idx * 120}ms` }}
                        />
                      )
                    )}
                  </div>
                )}
              </div>
            </div>

            <WaveformCanvas
              waveform={waveform}
              isListening={isArmed}
              vadActive={vadProb >= 0.25 || isWakeGlow}
            />

            {lastReply && (
              <div
                className={`pt-3 border-t text-sm leading-relaxed space-y-1.5 ${
                  isWakeGlow
                    ? 'border-slate-800 text-slate-100'
                    : 'border-slate-200/80 text-slate-800'
                }`}
              >
                <div>
                  <span className={`font-semibold ${isWakeGlow ? 'text-cyan-300' : 'text-teal-800'}`}>
                    ইরিনা:{' '}
                  </span>
                  <span>{lastReply}</span>
                </div>
                {lastAnswerMeta?.verification && (
                  <div
                    className={`text-[11px] font-mono-tabular ${
                      isWakeGlow ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {lastAnswerMeta.verification === 'verified'
                      ? 'যাচাইকৃত উৎস (Verified)'
                      : lastAnswerMeta.verification === 'local-llm'
                        ? 'অফলাইন লোকাল AI (Qwen3)'
                        : lastAnswerMeta.verification === 'offline-kb'
                          ? 'অফলাইন জ্ঞানকোষ'
                          : 'সীমিত / অনিশ্চিত তথ্য'}
                    {lastAnswerMeta.engineUsed ? ` · ${lastAnswerMeta.engineUsed}` : ''}
                  </div>
                )}
              </div>
            )}

            {pendingConfirmation && (
              <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-slate-900 space-y-2.5">
                <div className="text-xs font-semibold text-amber-900">
                  নিরাপত্তা নিশ্চিতকরণ ({pendingConfirmation.category})
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {pendingConfirmation.promptText}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onResolvePendingConfirmation(true)}
                    className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
                  >
                    হ্যাঁ, করুন
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolvePendingConfirmation(false)}
                    className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    না, বাতিল
                  </button>
                </div>
              </div>
            )}

            {latestCard && <AssistantResultCard card={latestCard} darkSurface={isWakeGlow} />}

            {!speechSupported && (
              <div className="text-xs text-amber-700">
                এই ব্রাউজারে স্পিচ-টু-টেক্সট সমর্থিত নয়; ফোনে Google Chrome ব্যবহার করুন অথবা নিচের কমান্ড বক্স ব্যবহার করুন।
              </div>
            )}
          </div>

          {/* Live Continuous Voice State Machine Strip + Conversation Window Control */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1 font-mono-tabular">
                {LIFECYCLE_STEPS.map((step, idx) => {
                  const active = lifecycleState === step.state;
                  return (
                    <span key={step.state} className="inline-flex items-center gap-1">
                      <span
                        className={`px-2 py-0.5 rounded-md border transition-colors ${
                          active
                            ? 'bg-slate-900 text-cyan-300 border-slate-900 font-semibold'
                            : 'bg-white text-slate-500 border-slate-200'
                        }`}
                      >
                        {step.label}
                      </span>
                      {idx < LIFECYCLE_STEPS.length - 1 && (
                        <span className="text-slate-400" aria-hidden="true">
                          →
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>

              {(lifecycleState === 'LISTENING' || lifecycleState === 'LISTENING_AGAIN') &&
                conversationRemainingSec > 0 && (
                  <span className="font-mono-tabular font-semibold text-teal-700">
                    টাইমআউট: {conversationRemainingSec}s
                  </span>
                )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/80 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700">
                <input
                  type="checkbox"
                  checked={continuousConversationEnabled}
                  onChange={(e) => onToggleContinuousConversation(e.target.checked)}
                  className="w-4 h-4 accent-teal-700 rounded"
                />
                <span className="font-medium">
                  অবিরাম কথোপকথন (উত্তরের পর "হেই ইরিনা" ছাড়াই পরের কমান্ড শুনবে)
                </span>
              </label>

              <div className="inline-flex items-center gap-1.5 text-slate-600">
                <span>নীরবতা সীমা:</span>
                <select
                  value={conversationTimeoutMs}
                  onChange={(e) => onChangeConversationTimeoutMs(Number(e.target.value))}
                  aria-label="Conversation inactivity timeout"
                  className="px-2 py-1 text-xs font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                >
                  <option value={8000}>8s</option>
                  <option value={12000}>12s</option>
                  <option value={18000}>18s</option>
                  <option value={25000}>25s</option>
                </select>
              </div>
            </div>
          </div>

          {/* Direct Text / Quick Tap Command Input */}
          <form onSubmit={handleSubmitText} className="flex gap-2">
            <input
              type="text"
              value={typedCommand}
              onChange={(e) => setTypedCommand(e.target.value)}
              placeholder="যেকোনো কমান্ড লিখেও টেস্ট করুন (যেমন: রবীন্দ্রনাথ ঠাকুর কে?)"
              className="flex-1 min-h-[44px] px-4 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
            <button
              type="submit"
              aria-label="কমান্ড পাঠান"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          {/* Quick Action Command Buttons */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">এক-ট্যাপ দ্রুত কমান্ড</span>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenAssistantOverlay('System Assist Preview · In-App Trigger')}
                  className="text-xs font-semibold text-teal-700 hover:underline"
                >
                  Floating Overlay দেখুন
                </button>
                <button
                  type="button"
                  onClick={onOpenSetupWizard}
                  className="text-xs font-semibold text-slate-700 hover:underline"
                >
                  10-Step Setup Wizard
                </button>
                {!isArmed && (
                  <button
                    type="button"
                    onClick={onPreviewLed}
                    className="text-xs font-medium text-teal-700 hover:underline"
                  >
                    LED অ্যানিমেশন দেখুন
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {QUICK_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => onRunTextCommand(cmd)}
                  className="min-h-[44px] px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 active:scale-[0.98] rounded-xl transition-all whitespace-nowrap"
                >
                  {cmd}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Interactive Assistant Permissions Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-700" />
              <h3 className="text-sm font-semibold text-slate-900">মোবাইল অ্যাসিস্ট্যান্ট পারমিশন</h3>
            </div>
            {isInIframe && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
              >
                <span>ফোন ব্রাউজারে সরাসরি খুলুন</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <button
              type="button"
              onClick={() => onRequestSinglePermission('mic')}
              className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl space-y-1 text-left transition-colors min-h-[64px]"
            >
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <Mic className="w-3.5 h-3.5" />
                <span>মাইক্রোফোন</span>
              </div>
              <div
                className={`font-medium ${
                  permissions.mic === 'granted'
                    ? 'text-teal-700'
                    : permissions.mic === 'denied'
                      ? 'text-red-600'
                      : 'text-slate-600'
                }`}
              >
                {formatPermLabel(permissions.mic)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onRequestSinglePermission('notifications')}
              className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl space-y-1 text-left transition-colors min-h-[64px]"
            >
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <Bell className="w-3.5 h-3.5" />
                <span>নোটিফিকেশন</span>
              </div>
              <div
                className={`font-medium ${
                  permissions.notifications === 'granted'
                    ? 'text-teal-700'
                    : permissions.notifications === 'denied'
                      ? 'text-red-600'
                      : 'text-slate-600'
                }`}
              >
                {formatPermLabel(permissions.notifications)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onRequestSinglePermission('location')}
              className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl space-y-1 text-left transition-colors min-h-[64px]"
            >
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <MapPin className="w-3.5 h-3.5" />
                <span>লোকেশন</span>
              </div>
              <div
                className={`font-medium ${
                  permissions.location === 'granted'
                    ? 'text-teal-700'
                    : permissions.location === 'denied'
                      ? 'text-red-600'
                      : 'text-slate-600'
                }`}
              >
                {formatPermLabel(permissions.location)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onRequestSinglePermission('camera')}
              className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl space-y-1 text-left transition-colors min-h-[64px]"
            >
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <Flashlight className="w-3.5 h-3.5" />
                <span>ক্যামেরা/টর্চ</span>
              </div>
              <div
                className={`font-medium ${
                  permissions.camera === 'granted'
                    ? 'text-teal-700'
                    : permissions.camera === 'denied'
                      ? 'text-red-600'
                      : 'text-slate-600'
                }`}
              >
                {formatPermLabel(permissions.camera)}
              </div>
            </button>
          </div>

          {permissions.mic === 'denied' && (
            <p className="text-xs text-red-700 leading-relaxed">
              মাইক্রোফোন পারমিশন ফোনের ব্রাউজার থেকে ব্লক আছে। ঠিক করতে: উপরের URL বারে তালা আইকনে ট্যাপ করে <strong>Permissions → Microphone → Allow</strong> দিন, অথবা <strong>ফোন ব্রাউজারে সরাসরি খুলুন</strong> লিংকে ট্যাপ করে Chrome-এ ওপেন করুন।
            </p>
          )}
        </div>

        {/* Android Default Digital Assistant & System Integration Status Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-teal-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Android Default Digital Assistant ও সিস্টেম অ্যাক্টিভেশন
              </h3>
            </div>
            <span className="text-[11px] font-mono-tabular text-slate-500">
              Web Preview · Native APK Pack (Android 8–16)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
              <div className="font-semibold text-slate-900">System Role Integration</div>
              <p className="text-slate-600 leading-relaxed">
                Android 10–16-এ <span className="font-mono-tabular">RoleManager.ROLE_ASSISTANT</span> ও Android 8–9-এ Voice Input Settings দিয়ে Google Assistant-এর পরিবর্তে Erina সেট হয় (Native APK-তে)।
              </p>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
              <div className="font-semibold text-slate-900">Activation Triggers</div>
              <p className="text-slate-600 leading-relaxed">
                ওয়েবে: ইন-অ্যাপ মাইক, Wake Word ও <span className="font-mono-tabular">Alt+E</span> ফ্লোটিং সেশন সক্রিয়। পাওয়ার বাটন / কর্নার সোয়াইপ / হোম লং-প্রেস Android Default Assistant APK এবং OEM সমর্থনের উপর নির্ভরশীল।
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onOpenAssistantOverlay('System Assist Preview (Floating Glass UI)')}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors"
            >
              <Layers className="w-4 h-4 text-cyan-300" />
              <span>Floating Assistant সেশন খুলুন</span>
            </button>

            <button
              type="button"
              onClick={onOpenSetupWizard}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-xl transition-colors"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>10-Step Setup Wizard</span>
            </button>

            <button
              type="button"
              onClick={downloadAndroidProjectZip}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Android Java+XML (.zip)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Right Column: Live Timers + Command Execution Feed */}
      <div className="lg:col-span-5 space-y-5">
        {timers.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-teal-700" />
                <span>চলমান টাইমার ও অ্যালার্ম ({timers.length})</span>
              </h3>
            </div>
            <div className="divide-y divide-slate-100">
              {timers.map((t) => (
                <div key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-slate-900">{t.label}</div>
                    <div className="text-lg font-bold font-mono-tabular text-teal-700">
                      {formatCountdown(t.endsAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCancelTimer(t.id)}
                    className="min-h-[44px] px-3 text-xs font-medium text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                  >
                    বাতিল
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setRightFeedTab('commands')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  rightFeedTab === 'commands'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                কমান্ড ইতিহাস ({logs.length})
              </button>
              <button
                type="button"
                onClick={() => setRightFeedTab('diagnostics')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  rightFeedTab === 'diagnostics'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>ডায়াগনস্টিক লগ ({diagnostics.length})</span>
              </button>
            </div>

            {rightFeedTab === 'commands' && logs.length > 0 && (
              <button
                type="button"
                onClick={onClearLogs}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-600 hover:bg-slate-100 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>মুছুন</span>
              </button>
            )}
            {rightFeedTab === 'diagnostics' && diagnostics.length > 0 && (
              <button
                type="button"
                onClick={onClearDiagnostics}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-600 hover:bg-slate-100 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>ক্লিয়ার</span>
              </button>
            )}
          </div>

          {rightFeedTab === 'commands' ? (
            logs.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 leading-relaxed">
                এখনো কোনো কমান্ড দেওয়া হয়নি।<br />
                "Hey Erina" বলার পর "Open YouTube" এবং তারপর সরাসরি "Now open Facebook" বলে পরীক্ষা করুন।
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
                {logs.map((item) => (
                  <div key={item.id} className="py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{item.category}</span>
                      <span className="font-mono-tabular">
                        {new Date(item.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600">আপনি: {item.heard}</div>
                    <div
                      className={`text-sm font-medium ${
                        item.status === 'error' ? 'text-red-700' : 'text-slate-900'
                      }`}
                    >
                      ইরিনা: {item.reply}
                    </div>
                    {item.card?.actionUrl && (
                      <a
                        href={item.card.actionUrl}
                        target={item.card.actionUrl.startsWith('http') ? '_blank' : undefined}
                        rel={item.card.actionUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
                      >
                        <span>{item.card.actionLabel || 'অ্যাকশন খুলুন'}</span>
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : diagnostics.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 leading-relaxed">
              ভয়েস সিস্টেম চালু করলে প্রতিটি স্টেট ট্রানজিশন, TTS লক ও রিকভারি লগ এখানে লাইভ দেখা যাবে।
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto font-mono-tabular text-xs">
              {diagnostics.map((d) => (
                <div key={d.id} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-semibold ${
                        d.level === 'error'
                          ? 'text-red-700'
                          : d.level === 'warn'
                            ? 'text-amber-700'
                            : 'text-teal-700'
                      }`}
                    >
                      {d.fromState} → {d.toState}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(d.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="text-slate-600 font-sans leading-snug">{d.reason}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
