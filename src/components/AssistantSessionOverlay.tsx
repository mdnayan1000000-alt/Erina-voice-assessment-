import { useEffect, useState } from 'react';
import { Mic, MicOff, Send, Sparkles, Volume2, X } from 'lucide-react';
import { AnswerVerificationLevel } from '../lib/ai/hybridAiBrain';
import { PendingConfirmationAction, RichCardData } from '../lib/irinaCommandEngine';
import { IrinaLifecycleState } from '../lib/irinaWakeEngine';
import { AssistantResultCard } from './AssistantResultCard';
import { WaveformCanvas } from './WaveformCanvas';

interface AssistantSessionOverlayProps {
  open: boolean;
  invocationLabel: string;
  lifecycleState: IrinaLifecycleState;
  vadProb: number;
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
  onTriggerVoiceCapture: () => void;
  onStopListeningAndClose: () => void;
  onRunTextCommand: (cmd: string) => void;
}

export function AssistantSessionOverlay({
  open,
  invocationLabel,
  lifecycleState,
  vadProb,
  waveform,
  liveTranscript,
  lastReply,
  lastAnswerMeta,
  latestCard,
  pendingConfirmation,
  onResolvePendingConfirmation,
  onTriggerVoiceCapture,
  onStopListeningAndClose,
  onRunTextCommand,
}: AssistantSessionOverlayProps) {
  const [textInput, setTextInput] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onStopListeningAndClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onStopListeningAndClose]);

  if (!open) return null;

  const isListening =
    lifecycleState === 'LISTENING' ||
    lifecycleState === 'LISTENING_AGAIN' ||
    lifecycleState === 'WAKE_DETECTED';
  const isProcessing = lifecycleState === 'PROCESSING';
  const isSpeaking = lifecycleState === 'SPEAKING';

  const statusText = isProcessing
    ? 'প্রসেস করা হচ্ছে (Processing)...'
    : isSpeaking
      ? 'এরিনা উত্তর বলছে (Speaking)...'
      : isListening
        ? lifecycleState === 'LISTENING_AGAIN'
          ? 'অবিরাম কথা শুনছি (Follow-up)...'
          : 'শুনছি (Listening)...'
        : 'ফ্লোটিং অ্যাসিস্ট্যান্ট সেশন প্রস্তুত';

  const orbRingStyle = isSpeaking
    ? 'conic-gradient(from 0deg, #10b981, #06b6d4, #3b82f6, #10b981)'
    : isProcessing
      ? 'conic-gradient(from 0deg, #f59e0b, #ec4899, #8b5cf6, #f59e0b)'
      : 'conic-gradient(from 0deg, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #06b6d4)';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) return;
    onRunTextCommand(trimmed);
    setTextInput('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Erina Floating Assistant Session"
      className="fixed inset-0 z-50 flex items-end justify-center p-3 sm:p-6 bg-slate-950/65 backdrop-blur-sm"
    >
      <div
        className="w-full max-w-xl rounded-3xl border border-cyan-400/25 bg-[#090F1E]/95 backdrop-blur-2xl text-slate-100 p-5 sm:p-6 space-y-4 shadow-2xl"
        style={{
          boxShadow: '0 24px 64px rgba(2, 6, 23, 0.75), 0 0 36px rgba(6, 182, 212, 0.16)',
        }}
      >
        {/* Top Row: Session Context + Close */}
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-medium text-cyan-300 truncate">{invocationLabel}</div>
            <div className="text-sm font-semibold text-white mt-0.5">{statusText}</div>
          </div>
          <button
            type="button"
            onClick={onStopListeningAndClose}
            aria-label="বন্ধ করুন"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Liquid Obsidian Voice Orb + Live Transcript */}
        <div className="flex items-center gap-4">
          <div className="relative shrink-0">
            <div
              aria-hidden="true"
              className={`absolute -inset-1.5 rounded-full ${
                isListening || isProcessing || isSpeaking
                  ? 'animate-irina-led-spin-fast'
                  : 'animate-irina-led-spin'
              }`}
              style={{
                background: orbRingStyle,
                filter: 'blur(5px)',
                opacity: isListening || isProcessing || isSpeaking ? 1 : 0.6,
              }}
            />
            <button
              type="button"
              onClick={onTriggerVoiceCapture}
              aria-label="মাইক্রোফোন সেশন শুনুন"
              className="relative w-14 h-14 rounded-full bg-slate-950 border border-cyan-300/40 flex items-center justify-center text-cyan-300 active:scale-95 transition-transform"
            >
              {isSpeaking ? (
                <Volume2 className="w-6 h-6" />
              ) : isProcessing ? (
                <Sparkles className="w-6 h-6" />
              ) : (
                <Mic className="w-6 h-6" />
              )}
            </button>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-xs text-slate-400">আপনার কথা</div>
            <div className="text-base font-semibold text-white leading-snug break-words">
              {liveTranscript || 'বলুন — যেমন: "Open YouTube", "ক্যাপাসিটর কীভাবে কাজ করে?"'}
            </div>
          </div>
        </div>

        {/* Real-Time Audio Waveform */}
        <WaveformCanvas
          waveform={waveform}
          isListening={isListening || isSpeaking || isProcessing}
          vadActive={vadProb >= 0.2 || isListening || isSpeaking}
        />

        {/* AI Response Text + Verification Source */}
        {lastReply && (
          <div className="pt-3 border-t border-white/10 space-y-1.5">
            <div className="text-sm text-slate-100 leading-relaxed">
              <span className="font-semibold text-cyan-300">ইরিনা: </span>
              <span>{lastReply}</span>
            </div>
            {lastAnswerMeta?.verification && (
              <div className="text-[11px] font-mono-tabular text-slate-400">
                {lastAnswerMeta.verification === 'verified'
                  ? 'যাচাইকৃত উৎস (Verified)'
                  : lastAnswerMeta.verification === 'local-llm'
                    ? 'অফলাইন Qwen3 AI'
                    : lastAnswerMeta.verification === 'offline-kb'
                      ? 'অফলাইন জ্ঞানকোষ'
                      : 'সীমিত তথ্য'}
                {lastAnswerMeta.engineUsed ? ` · ${lastAnswerMeta.engineUsed}` : ''}
              </div>
            )}
          </div>
        )}

        {/* Sensitive Action Confirmation Gate */}
        {pendingConfirmation && (
          <div className="p-3.5 rounded-2xl border border-amber-400/40 bg-amber-500/10 space-y-2.5">
            <div className="text-xs font-semibold text-amber-200">
              নিরাপত্তা নিশ্চিতকরণ · {pendingConfirmation.category}
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">{pendingConfirmation.promptText}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onResolvePendingConfirmation(true)}
                className="min-h-[44px] px-4 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-300 hover:bg-cyan-200 rounded-xl transition-colors"
              >
                হ্যাঁ, করুন
              </button>
              <button
                type="button"
                onClick={() => onResolvePendingConfirmation(false)}
                className="min-h-[44px] px-4 py-1.5 text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/15 rounded-xl transition-colors"
              >
                না, বাতিল
              </button>
            </div>
          </div>
        )}

        {latestCard && <AssistantResultCard card={latestCard} darkSurface />}

        {/* Quick Text Input + Stop Listening Action */}
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <form onSubmit={handleSubmit} className="flex-1 flex gap-2">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="সেশন থেকে টাইপ করেও জিজ্ঞাসা করুন..."
              className="flex-1 min-h-[44px] px-3.5 py-2 text-sm bg-white/10 border border-white/15 rounded-xl text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400"
            />
            <button
              type="submit"
              aria-label="পাঠান"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3.5 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold rounded-xl transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          <button
            type="button"
            onClick={onStopListeningAndClose}
            className="min-h-[44px] px-4 py-2 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-red-200 bg-red-500/20 hover:bg-red-500/30 border border-red-400/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <MicOff className="w-4 h-4" />
            <span>Stop Listening</span>
          </button>
        </div>
      </div>
    </div>
  );
}
