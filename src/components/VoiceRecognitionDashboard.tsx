import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FileAudio,
  FlaskConical,
  HardDrive,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Undo2,
  WifiOff,
} from 'lucide-react';
import { AudioProcessingTelemetry } from '../lib/asr/audioProcessor';
import { SupportedAsrLanguage } from '../lib/asr/languageDetector';
import {
  ASR_MODEL_CATALOG,
  AsrModelCatalogItem,
  DownloadableModelId,
  ModelCategory,
  ModelDownloadManager,
  ModelRuntimeState,
  StorageEstimateInfo,
  getStorageEstimate,
} from '../lib/asr/modelDownloadManager';
import {
  AsrEngineChoice,
  AsrRecognitionResult,
  DevicePerformanceDiagnostics,
  RecognitionEngineManager,
  getDevicePerformanceDiagnostics,
} from '../lib/asr/recognitionEngineManager';
import {
  AsrQualityScenario,
  QUALITY_CONTROL_SCENARIOS,
  evaluateWerCer,
} from '../lib/asr/werCerMetrics';
import { IrinaContact } from '../lib/irinaCommandEngine';
import { WaveformCanvas } from './WaveformCanvas';

interface VoiceRecognitionDashboardProps {
  contacts: IrinaContact[];
  ensureAssistantMicStopped: () => Promise<void>;
  onSendTranscriptToAssistant: (text: string) => void;
}

const LANGUAGE_OPTIONS: Array<{ value: SupportedAsrLanguage; label: string }> = [
  { value: 'auto', label: 'স্বয়ংক্রিয় শনাক্তকরণ (Auto)' },
  { value: 'bn-BD', label: 'বাংলা (Bangla)' },
  { value: 'en-US', label: 'English' },
  { value: 'banglish', label: 'Banglish (রোমানাইজড)' },
  { value: 'hi-IN', label: 'हिन्दी (Hindi)' },
  { value: 'hinglish', label: 'Romanized Hindi' },
];

const ENGINE_OPTIONS: Array<{ value: AsrEngineChoice; label: string }> = [
  { value: 'auto', label: 'Auto Priority (সেরা ইঞ্জিন)' },
  { value: 'whisper', label: 'Whisper Offline (ONNX)' },
  { value: 'vosk', label: 'Vosk Offline (Kaldi)' },
  { value: 'web-speech', label: 'Google / Android Speech' },
];

function formatBytesMb(bytes: number): string {
  if (bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function VoiceRecognitionDashboard({
  contacts,
  ensureAssistantMicStopped,
  onSendTranscriptToAssistant,
}: VoiceRecognitionDashboardProps) {
  const downloadMgrRef = useRef<ModelDownloadManager | null>(null);
  if (!downloadMgrRef.current) {
    downloadMgrRef.current = new ModelDownloadManager();
  }
  const engineMgrRef = useRef<RecognitionEngineManager | null>(null);
  if (!engineMgrRef.current) {
    engineMgrRef.current = new RecognitionEngineManager(downloadMgrRef.current);
  }

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [subTab, setSubTab] = useState<'studio' | 'models' | 'qa'>('studio');
  const [modelStates, setModelStates] = useState<Record<DownloadableModelId, ModelRuntimeState>>(() =>
    downloadMgrRef.current!.getStates()
  );
  const [storageInfo, setStorageInfo] = useState<StorageEstimateInfo>({
    supported: false,
    usageBytes: 0,
    quotaBytes: 0,
    availableBytes: 0,
  });
  const [diagnostics, setDiagnostics] = useState<DevicePerformanceDiagnostics | null>(null);

  // Studio controls
  const [selectedLang, setSelectedLang] = useState<SupportedAsrLanguage>('auto');
  const [engineChoice, setEngineChoice] = useState<AsrEngineChoice>('auto');
  const [noiseReduction, setNoiseReduction] = useState(true);
  const [offlineOnly, setOfflineOnly] = useState(false);
  const [smartCorrection, setSmartCorrection] = useState(true);

  // Live capture & recognition state
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState<string>('');
  const [audioTelemetry, setAudioTelemetry] = useState<AudioProcessingTelemetry | null>(null);
  const [partialText, setPartialText] = useState('');
  const [finalText, setFinalText] = useState('');
  const [rawBackupText, setRawBackupText] = useState('');
  const [lastResult, setLastResult] = useState<AsrRecognitionResult | null>(null);
  const [isEditingManual, setIsEditingManual] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modelCategoryFilter, setModelCategoryFilter] = useState<'all' | ModelCategory>('all');
  const [wifiOnlyDownload, setWifiOnlyDownload] = useState(false);
  const [pendingDownloadItem, setPendingDownloadItem] = useState<AsrModelCatalogItem | null>(null);

  // WER/CER QA state
  const [selectedScenario, setSelectedScenario] = useState<AsrQualityScenario>(
    QUALITY_CONTROL_SCENARIOS[0]
  );
  const [customRefText, setCustomRefText] = useState(QUALITY_CONTROL_SCENARIOS[0].referenceText);
  const [qaHypothesis, setQaHypothesis] = useState('');

  useEffect(() => {
    const dm = downloadMgrRef.current!;
    const unsub = dm.subscribe((next) => setModelStates(next));
    dm.verifyInstalledModels().catch(() => {});
    getStorageEstimate().then(setStorageInfo);
    getDevicePerformanceDiagnostics().then(setDiagnostics);
    return () => {
      unsub();
      engineMgrRef.current?.stopRecognition().catch(() => {});
    };
  }, []);

  useEffect(() => {
    engineMgrRef.current?.setConfig({
      engineChoice,
      language: selectedLang,
      offlineOnly,
      noiseReduction,
      smartCorrection,
      contacts,
    });
  }, [engineChoice, selectedLang, offlineOnly, noiseReduction, smartCorrection, contacts]);

  useEffect(() => {
    engineMgrRef.current?.setCallbacks({
      onResult: (res) => {
        setLastResult(res);
        if (res.isFinal) {
          setPartialText('');
          setFinalText(res.correctedText);
          setRawBackupText(res.rawText);
          setQaHypothesis(res.correctedText);
        } else {
          setPartialText(res.correctedText);
        }
      },
      onAudioTelemetry: (t) => setAudioTelemetry(t),
      onProcessing: (busy, label) => {
        setIsProcessing(busy);
        setProcessingLabel(label ?? '');
      },
      onError: (msg) => setErrorMsg(msg),
      onStopped: () => {
        setIsRecording(false);
      },
    });
  }, []);

  const resolvedEnginePreview = useMemo(
    () => engineMgrRef.current!.resolveBestEngine(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [engineChoice, offlineOnly, modelStates]
  );

  const handleStartRecording = useCallback(async () => {
    setErrorMsg(null);
    try {
      // Strictly ensure single microphone lock across entire app!
      await ensureAssistantMicStopped();
      await engineMgrRef.current?.startContinuousRecognition();
      setIsRecording(true);
    } catch (err) {
      setIsRecording(false);
      setErrorMsg(err instanceof Error ? err.message : 'মাইক্রোফোন চালু করা যায়নি।');
    }
  }, [ensureAssistantMicStopped]);

  const handleStopRecording = useCallback(async () => {
    setIsRecording(false);
    await engineMgrRef.current?.stopRecognition();
  }, []);

  const handleCopy = async () => {
    const txt = (finalText || partialText).trim();
    if (!txt) return;
    await navigator.clipboard?.writeText(txt).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleClearText = () => {
    setPartialText('');
    setFinalText('');
    setRawBackupText('');
    setLastResult(null);
    setIsEditingManual(false);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      await ensureAssistantMicStopped();
      await engineMgrRef.current?.transcribeAudioFile(file);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'অডিও ফাইল ট্রান্সক্রাইব করা যায়নি।');
    }
  };

  const werEvaluation = useMemo(
    () => evaluateWerCer(customRefText, qaHypothesis || finalText),
    [customRefText, qaHypothesis, finalText]
  );

  return (
    <div className="space-y-6">
      {/* Top Section Header + Sub-View Segmented Control */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            বহুভাষিক ভয়েস রিকগনিশন সিস্টেম
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            বাংলা, English, Banglish ও हिन्दी-এর জন্য Silero VAD, RNNoise WASM, Whisper এবং Vosk সমন্বিত প্রফেশনাল ড্যাশবোর্ড।
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl w-fit shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('studio')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'studio'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            লাইভ স্টুডিও
          </button>
          <button
            type="button"
            onClick={() => setSubTab('models')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'models'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            মডেল ডাউনলোড ম্যানেজার
          </button>
          <button
            type="button"
            onClick={() => setSubTab('qa')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'qa'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            WER / CER ল্যাব
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs sm:text-sm text-red-700 flex items-center justify-between gap-4">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-xs font-semibold underline shrink-0"
          >
            বন্ধ করুন
          </button>
        </div>
      )}

      {/* SUBTAB 1: LIVE VOICE RECOGNITION STUDIO */}
      {subTab === 'studio' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left 7 Columns: Live Capture + Recognized Output */}
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
              {/* Primary Mic Indicator + Continuous Start/Stop CTA + Audio Upload */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors shrink-0 ${
                      isRecording
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {isRecording ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {isRecording
                        ? 'মাইক্রোফোন সক্রিয় — অবিরাম শুনছে'
                        : isProcessing
                          ? processingLabel || 'অডিও প্রসেসিং চলছে...'
                          : 'শোনার জন্য প্রস্তুত'}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5 font-mono-tabular">
                      <span>{resolvedEnginePreview.reason}</span>
                      {audioTelemetry && isRecording && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>রেকর্ডেড {audioTelemetry.recordedSeconds}s</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!isRecording ? (
                    <button
                      type="button"
                      onClick={handleStartRecording}
                      disabled={isProcessing}
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
                    >
                      <Mic className="w-4 h-4" />
                      <span>শোনা শুরু করুন</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStopRecording}
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors whitespace-nowrap shrink-0"
                    >
                      <MicOff className="w-4 h-4" />
                      <span>থামুন ও নিশ্চিত করুন</span>
                    </button>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isRecording || isProcessing}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileAudio className="w-4 h-4" />
                    <span>অডিও ফাইল</span>
                  </button>
                </div>
              </div>

              {/* Active Listening Equalizer + Waveform */}
              <div className="space-y-3">
                {isRecording && (
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <div className="flex items-center gap-1.5 h-3">
                      {['bg-teal-600', 'bg-cyan-500', 'bg-blue-600', 'bg-indigo-500'].map(
                        (cls, idx) => (
                          <span
                            key={cls}
                            className={`w-5 h-1.5 rounded-full ${cls} animate-irina-led-pulse`}
                            style={{ animationDelay: `${idx * 120}ms` }}
                          />
                        )
                      )}
                      <span className="ml-2 font-medium text-teal-800">
                        {audioTelemetry?.isSpeech ? 'কণ্ঠস্বর শনাক্ত হয়েছে' : 'নীরবতা পর্যবেক্ষণ চলছে'}
                      </span>
                    </div>
                    <span className="font-mono-tabular">
                      VAD {((audioTelemetry?.vadProb ?? 0) * 100).toFixed(0)}%
                    </span>
                  </div>
                )}

                <WaveformCanvas
                  waveform={audioTelemetry?.waveform ?? null}
                  isListening={isRecording}
                  vadActive={Boolean(audioTelemetry?.isSpeech)}
                />
              </div>

              {/* Recognized Text Workspace: Partial vs Final + Manual Edit + Copy + Clear */}
              <div className="space-y-3 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-800">শনাক্তকৃত টেক্সট</span>
                    {lastResult && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{lastResult.detectedLanguage.labelBn}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          আত্মবিশ্বাস {Math.round(lastResult.confidence * 100)}%
                        </span>
                        {lastResult.agreementPct !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular text-teal-700 font-medium">
                              ইঞ্জিন ঐক্য {lastResult.agreementPct}%
                            </span>
                          </>
                        )}
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsEditingManual((v) => !v)}
                      disabled={!finalText}
                      className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {isEditingManual ? 'সম্পাদনা শেষ' : 'ম্যানুয়াল সংশোধন'}
                    </button>
                    <button
                      type="button"
                      onClick={handleCopy}
                      disabled={!finalText && !partialText}
                      className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-teal-700" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied ? 'কপি হয়েছে' : 'কপি'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearText}
                      disabled={!finalText && !partialText}
                      className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>মুছুন</span>
                    </button>
                  </div>
                </div>

                {/* Partial Live Transcript */}
                {partialText && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-600">
                    <span className="text-xs font-semibold text-teal-700 mr-2">চলমান (Partial):</span>
                    <span>{partialText}</span>
                  </div>
                )}

                {/* Final Confirmed Transcript or Manual Editor */}
                {isEditingManual ? (
                  <textarea
                    value={finalText}
                    onChange={(e) => setFinalText(e.target.value)}
                    rows={4}
                    className="w-full p-4 text-base leading-relaxed bg-white border border-teal-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                ) : (
                  <div className="min-h-[120px] p-4 bg-slate-50 border border-slate-200 rounded-xl text-base leading-relaxed text-slate-900">
                    {finalText ? (
                      finalText
                    ) : (
                      <span className="text-sm text-slate-400">
                        "শোনা শুরু করুন" বাটনে ট্যাপ করে কথা বলুন—যা বলবেন তা কোনো বাড়তি শব্দ ছাড়া নির্ভুলভাবে এখানে উঠবে।
                      </span>
                    )}
                  </div>
                )}

                {/* Transparent Smart Correction Edits + Undo to Raw + Send to Assistant */}
                {lastResult && (lastResult.edits.length > 0 || finalText) && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      {lastResult.edits.length > 0 && (
                        <>
                          <span>
                            সংশোধন: {lastResult.edits.map((e) => `${e.original} → ${e.corrected}`).join(', ')}
                          </span>
                          {rawBackupText && rawBackupText !== finalText && (
                            <button
                              type="button"
                              onClick={() => setFinalText(rawBackupText)}
                              className="inline-flex items-center gap-1 text-teal-700 font-semibold hover:underline"
                            >
                              <Undo2 className="w-3 h-3" />
                              <span>মূল টেক্সট ফিরিয়ে আনুন</span>
                            </button>
                          )}
                        </>
                      )}
                      {lastResult.lowConfidenceFlag && (
                        <span className="text-amber-700 font-medium">
                          কম আত্মবিশ্বাস — শব্দের বানান যাচাই করুন
                        </span>
                      )}
                    </div>

                    {finalText && (
                      <button
                        type="button"
                        onClick={() => onSendTranscriptToAssistant(finalText)}
                        className="min-h-[40px] px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0"
                      >
                        ইরিনা কমান্ড হিসেবে চালান
                      </button>
                    )}
                  </div>
                )}

                {lastResult?.secondaryText && (
                  <div className="text-xs text-slate-500 pt-1 border-t border-slate-100">
                    দ্বিতীয় ইঞ্জিন তুলনা: {lastResult.secondaryText}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right 5 Columns: Engine Controls, DSP Toggles & Performance Telemetry */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
              <h3 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-200">
                ভাষা, ইঞ্জিন ও অডিও সেটিংস
              </h3>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">নির্বাচিত ভাষা</label>
                <select
                  value={selectedLang}
                  onChange={(e) => setSelectedLang(e.target.value as SupportedAsrLanguage)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
                >
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">নির্বাচিত ইঞ্জিন</label>
                <select
                  value={engineChoice}
                  onChange={(e) => setEngineChoice(e.target.value as AsrEngineChoice)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
                >
                  {ENGINE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-100">
                <label className="flex items-start justify-between gap-4 cursor-pointer">
                  <div>
                    <div className="text-sm font-medium text-slate-900">
                      নয়েজ রিডাকশন (RNNoise + Silero VAD)
                    </div>
                    <div className="text-xs text-slate-500">
                      ব্যাকগ্রাউন্ড শব্দ ও ইকো কমিয়ে স্পষ্ট কণ্ঠস্বর বের করে।
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={noiseReduction}
                    onChange={(e) => setNoiseReduction(e.target.checked)}
                    className="w-5 h-5 mt-0.5 accent-teal-700 rounded shrink-0"
                  />
                </label>

                <label className="flex items-start justify-between gap-4 cursor-pointer">
                  <div>
                    <div className="text-sm font-medium text-slate-900 flex items-center gap-1.5">
                      <WifiOff className="w-3.5 h-3.5 text-slate-600" />
                      <span>অফলাইন-অনলি মোড (গোপনীয়তা)</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      চালু থাকলে কোনো অডিও বা স্পিচ অনলাইন সার্ভারে যাবে না; কেবল Whisper/Vosk চলবে।
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={offlineOnly}
                    onChange={(e) => setOfflineOnly(e.target.checked)}
                    className="w-5 h-5 mt-0.5 accent-teal-700 rounded shrink-0"
                  />
                </label>

                <label className="flex items-start justify-between gap-4 cursor-pointer">
                  <div>
                    <div className="text-sm font-medium text-slate-900">
                      প্রসঙ্গভিত্তিক বানান সংশোধন
                    </div>
                    <div className="text-xs text-slate-500">
                      কন্টাক্ট ও অ্যাপের নাম চেনে; কখনো অর্থ পরিবর্তন বা বাড়তি শব্দ যোগ করে না।
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={smartCorrection}
                    onChange={(e) => setSmartCorrection(e.target.checked)}
                    className="w-5 h-5 mt-0.5 accent-teal-700 rounded shrink-0"
                  />
                </label>
              </div>
            </div>

            {/* Real Device Performance & Privacy Status */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
                <Cpu className="w-4 h-4 text-teal-700" />
                <h3 className="text-sm font-semibold text-slate-900">ডিভাইস পারফরম্যান্স ও নিরাপত্তা</h3>
              </div>

              {diagnostics && (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-xl">
                    <div className="text-slate-500">RAM ও কোর</div>
                    <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                      {diagnostics.ramGb ? `${diagnostics.ramGb} GB` : 'অজানা'} · {diagnostics.cpuCores} কোর
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl">
                    <div className="text-slate-500">হার্ডওয়্যার ত্বরণ</div>
                    <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                      {diagnostics.webGpuSupported ? 'WebGPU + WASM' : 'WASM SIMD'}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl">
                    <div className="text-slate-500">ব্যাটারি ও মেমোরি</div>
                    <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                      {diagnostics.batteryLevelPct !== null ? `${diagnostics.batteryLevelPct}%` : '—'}
                      {diagnostics.heapUsedMb !== null ? ` · ${diagnostics.heapUsedMb} MB` : ''}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl">
                    <div className="text-slate-500">প্রস্তাবিত মডেল</div>
                    <div className="font-semibold text-teal-800 mt-0.5">
                      {diagnostics.isLowRamDevice ? 'Whisper Tiny Q8' : 'Whisper Base Q8'}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2 text-xs text-slate-600 leading-relaxed pt-1">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <span>
                  কোনো API কী হার্ডকোড করা নেই। অনুমতি ছাড়া কোনো মডেল ডাউনলোড বা অডিও আপলোড হয় না এবং কাজ শেষে অডিও বাফার মুছে ফেলা হয়।
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: SMART MODEL DOWNLOAD MANAGER */}
      {subTab === 'models' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-teal-700" />
                  <span>স্মার্ট ওপেন-সোর্স মডেল ডাউনলোড ম্যানেজার (ASR · TTS · Local AI)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  অনুমতি ছাড়া কোনো ফাইল ডাউনলোড হয় না। ডুপ্লিকেট ফাইল এড়িয়ে শুধুমাত্র missing ফাইল Pause/Resume, SHA-256 ও স্টোরেজ কোটা যাচাই করে নামে।
                </p>
              </div>
              {storageInfo.supported && (
                <div className="text-xs font-mono-tabular text-slate-700 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 shrink-0">
                  খালি স্টোরেজ: {formatBytesMb(storageInfo.availableBytes)} / মোট {formatBytesMb(storageInfo.quotaBytes)}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
              <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-xl gap-1">
                {(
                  [
                    { id: 'all', label: `সবগুলো (${ASR_MODEL_CATALOG.length})` },
                    { id: 'asr', label: 'Speech ASR' },
                    { id: 'tts', label: 'Natural TTS' },
                    { id: 'llm', label: 'Qwen3 Local AI' },
                    { id: 'vad', label: 'VAD' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setModelCategoryFilter(cat.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      modelCategoryFilter === cat.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wifiOnlyDownload}
                  onChange={(e) => setWifiOnlyDownload(e.target.checked)}
                  className="w-4 h-4 accent-teal-700 rounded"
                />
                <span>শুধুমাত্র Wi-Fi মোডে ডাউনলোড</span>
              </label>
            </div>

            {pendingDownloadItem && (
              <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl space-y-2.5">
                <div className="text-xs font-bold text-amber-900">
                  ডাউনলোড নিশ্চিতকরণ: {pendingDownloadItem.name}
                </div>
                <div className="text-xs text-slate-700 space-y-1 leading-relaxed">
                  <div>
                    <strong>সাইজ:</strong> {formatBytesMb(pendingDownloadItem.totalBytes)} ·{' '}
                    <strong>RAM:</strong> {pendingDownloadItem.ramRecommendation}
                  </div>
                  <div>
                    <strong>ভাষা সমর্থন:</strong> {pendingDownloadItem.languagesLabel} ·{' '}
                    <strong>লাইসেন্স:</strong> {pendingDownloadItem.license}
                  </div>
                  <div className="text-[11px] text-slate-600 break-all">
                    <strong>অফিশিয়াল উৎস:</strong> {pendingDownloadItem.sourceUrl}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const chosen = pendingDownloadItem;
                      setPendingDownloadItem(null);
                      downloadMgrRef.current?.startOrResumeDownload(chosen.id, {
                        wifiOnlyCheck: wifiOnlyDownload,
                      });
                    }}
                    className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                  >
                    হ্যাঁ, ডাউনলোড শুরু করুন
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDownloadItem(null)}
                    className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    বাতিল
                  </button>
                </div>
              </div>
            )}

            <div className="divide-y divide-slate-200">
              {ASR_MODEL_CATALOG.filter(
                (item) => modelCategoryFilter === 'all' || item.category === modelCategoryFilter
              ).map((item) => {
                const st = modelStates[item.id];
                const isLowRamMatch = diagnostics?.recommendedWhisperModel === item.id;
                const categoryLabel =
                  item.category === 'tts'
                    ? 'TTS'
                    : item.category === 'llm'
                      ? 'LLM'
                      : item.category === 'vad'
                        ? 'VAD'
                        : 'ASR';

                return (
                  <div key={item.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-mono-tabular font-semibold text-teal-800">
                            [{categoryLabel}]
                          </span>
                          <span className="text-sm font-bold text-slate-900">{item.name}</span>
                          <span className="text-[11px] font-mono-tabular text-slate-400">
                            v{item.version}
                          </span>
                          {!item.browserRunnable && (
                            <span className="text-[11px] font-medium text-amber-800">
                              · Android APK Cache
                            </span>
                          )}
                          {isLowRamMatch && (
                            <span className="text-xs font-semibold text-teal-700">
                              · আপনার ডিভাইসের জন্য প্রস্তাবিত
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>{item.languagesLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{formatBytesMb(item.totalBytes)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.license}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.ramRecommendation}</span>
                        </div>
                        <p className="text-xs text-slate-600">{item.noteBn}</p>
                        <a
                          href={item.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block text-[11px] text-teal-700 hover:underline break-all"
                        >
                          অফিশিয়াল সোর্স: {item.sourceUrl}
                        </a>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {st.status === 'ready' && (
                          <>
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 mr-2">
                              <CheckCircle2 className="w-4 h-4" />
                              <span>
                                প্রস্তুত {st.sha256Verified ? '(SHA-256 যাচাইকৃত)' : ''}
                              </span>
                            </span>
                            {!item.bundled && (
                              <button
                                type="button"
                                onClick={() => downloadMgrRef.current?.deleteModel(item.id)}
                                className="inline-flex items-center gap-1 min-h-[40px] px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-xl transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>মুছুন</span>
                              </button>
                            )}
                          </>
                        )}

                        {st.status === 'not-installed' && (
                          <button
                            type="button"
                            onClick={() => setPendingDownloadItem(item)}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>ডাউনলোড করুন</span>
                          </button>
                        )}

                        {st.status === 'downloading' && (
                          <button
                            type="button"
                            onClick={() => downloadMgrRef.current?.pauseDownload(item.id)}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-xl transition-colors whitespace-nowrap"
                          >
                            <Pause className="w-3.5 h-3.5" />
                            <span>বিরতি (Pause)</span>
                          </button>
                        )}

                        {st.status === 'paused' && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                downloadMgrRef.current?.startOrResumeDownload(item.id, {
                                  wifiOnlyCheck: wifiOnlyDownload,
                                })
                              }
                              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors whitespace-nowrap"
                            >
                              <Play className="w-3.5 h-3.5" />
                              <span>চালিয়ে যান (Resume)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadMgrRef.current?.deleteModel(item.id)}
                              className="min-h-[44px] px-3 py-2 text-xs font-medium text-red-700 bg-red-50 rounded-xl"
                            >
                              বাতিল
                            </button>
                          </>
                        )}

                        {st.status === 'verifying' && (
                          <span className="text-xs font-semibold text-teal-700">
                            SHA-256 যাচাই হচ্ছে...
                          </span>
                        )}

                        {st.status === 'error' && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadMgrRef.current?.startOrResumeDownload(item.id, {
                                wifiOnlyCheck: wifiOnlyDownload,
                              })
                            }
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>পুনরায় চেষ্টা (Retry)</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {(st.status === 'downloading' || st.status === 'paused' || st.status === 'verifying') && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-mono-tabular text-slate-600">
                          <span>
                            {formatBytesMb(st.downloadedBytes)} / {formatBytesMb(st.totalBytes)}
                          </span>
                          <span>{st.progressPct}%</span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-teal-600 transition-all duration-150"
                            style={{ width: `${st.progressPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {st.errorMessage && (
                      <div className="text-xs text-red-700">{st.errorMessage}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Transparent Compatibility, Dependencies, Storage & License Matrix */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              যাচাইকৃত ওপেন-সোর্স ডিপেন্ডেন্সি, লাইসেন্স, স্টোরেজ ও RAM তথ্য
            </h3>
            <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
              <li>
                <strong>MMS Neural TTS (`naklitechie/mms-tts-bn-ONNX` 114.3 MB &amp; `Xenova/mms-tts-eng` 58.1 MB):</strong> ব্রাউজারে অফলাইন VITS ভয়েস দেয় (~180–280 MB RAM), তবে <strong>CC-BY-NC-4.0</strong> (শুধু ব্যক্তিগত/অ-বাণিজ্যিক ব্যবহার)। কঠোর ভাষা গার্ড ইংরেজি মডেলকে কখনো বাংলায় ব্যবহার করতে দেয় না।
              </li>
              <li>
                <strong>Piper &amp; Sherpa-ONNX TTS (`rhasspy/piper-voices` MIT):</strong> বাণিজ্যিক-অনুকূল বাংলা (`bn_BD-google-medium.onnx` 76.8 MB, CC-BY-SA-4.0 OpenSLR37), ইংরেজি (`en_US-amy-medium` 63.2 MB, MIT) এবং হিন্দি (`hi_IN-rohan-medium` 63.2 MB, IITM IndicTTS)। Android নেটিভ `SherpaOnnxTtsManager.java`-তে সরাসরি চলে।
              </li>
              <li>
                <strong>Qwen3 0.6B Local AI (`Apache-2.0`):</strong> ব্রাউজারে ONNX Q4F16 (581 MB ডিস্ক, ~1.0 GB RAM) ও Android `llama.cpp`-এ GGUF Q4_K_M (396.7 MB ডিস্ক, ~680 MB RAM)। 4GB ফোনে একসাথে বড় মডেল না চালিয়ে ধাপে ধাপে লোড-আনলোড করা হয়।
              </li>
              <li>
                <strong>Whisper ONNX (`MIT`), Vosk (`Apache-2.0`), Silero VAD (`MIT`), RNNoise (`BSD-3-Clause`):</strong> সম্পূর্ণ ফ্রি ও ওপেন-সোর্স; অফলাইন Wake Word ও ASR ডিক্টেশনের জন্য যাচাইকৃত।
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* SUBTAB 3: 10-SCENARIO WER & CER QUALITY CONTROL LAB */}
      {subTab === 'qa' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
              <FlaskConical className="w-4 h-4 text-teal-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                ১০টি পরীক্ষার পরিস্থিতি নির্বাচন করুন
              </h3>
            </div>

            <div className="space-y-2 max-h-[520px] overflow-y-auto">
              {QUALITY_CONTROL_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    setSelectedScenario(sc);
                    setCustomRefText(sc.referenceText);
                    setSelectedLang(sc.languageHint as SupportedAsrLanguage);
                  }}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                    selectedScenario.id === sc.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-900 border-slate-200'
                  }`}
                >
                  <div className="text-xs font-bold">{sc.titleBn}</div>
                  <div
                    className={`text-[11px] mt-1 ${
                      selectedScenario.id === sc.id ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {sc.categoryBn} · {sc.guidanceBn}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">{selectedScenario.titleBn}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{selectedScenario.guidanceBn}</p>
              </div>
              {!isRecording ? (
                <button
                  type="button"
                  onClick={handleStartRecording}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  <Mic className="w-4 h-4" />
                  <span>টেস্ট রেকর্ড করুন</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStopRecording}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  <MicOff className="w-4 h-4" />
                  <span>থামুন ও স্কোর দেখুন</span>
                </button>
              )}
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  রেফারেন্স বাক্য (যা পড়বেন)
                </label>
                <textarea
                  value={customRefText}
                  onChange={(e) => setCustomRefText(e.target.value)}
                  rows={2}
                  className="w-full p-3 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  ইঞ্জিনের আউটপুট (Hypothesis)
                </label>
                <textarea
                  value={qaHypothesis}
                  onChange={(e) => setQaHypothesis(e.target.value)}
                  rows={2}
                  placeholder="টেস্ট রেকর্ড করলে অথবা স্টুডিওতে কথা বললে ফলাফল এখানে আসবে..."
                  className="w-full p-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
            </div>

            {/* Real Levenshtein WER & CER Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="text-xs text-slate-500">Word Error Rate (WER)</div>
                <div className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
                  {werEvaluation.wer}%
                </div>
              </div>
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="text-xs text-slate-500">Char Error Rate (CER)</div>
                <div className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
                  {werEvaluation.cer}%
                </div>
              </div>
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="text-xs text-slate-500">শব্দের নির্ভুলতা</div>
                <div className="text-2xl font-bold font-mono-tabular text-teal-700 mt-1">
                  {werEvaluation.wordAccuracy}%
                </div>
              </div>
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="text-xs text-slate-500">S / D / I ত্রুটি</div>
                <div className="text-lg font-bold font-mono-tabular text-slate-900 mt-1">
                  {werEvaluation.substitutions}/{werEvaluation.deletions}/{werEvaluation.insertions}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
