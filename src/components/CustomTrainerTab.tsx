import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Mic,
  Play,
  Plus,
  Save,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { CustomTrainProgress, CustomWakeWordTrainer } from '../lib/customTrainerEngine';
import { DetectionEvent } from '../lib/onnxWakeWordEngine';

interface CustomTrainerTabProps {
  onDetection: (event: DetectionEvent) => void;
  ensureMicFree: () => Promise<void>;
}

const NOISE_LABEL = '_background_noise_';

export function CustomTrainerTab({ onDetection, ensureMicFree }: CustomTrainerTabProps) {
  const trainerRef = useRef<CustomWakeWordTrainer | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastTriggerRef = useRef<number>(0);

  const [isReady, setIsReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [words, setWords] = useState<string[]>(['হ্যালো বন্ধু']);
  const [newWordInput, setNewWordInput] = useState('');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [recordingLabel, setRecordingLabel] = useState<string | null>(null);

  const [isTraining, setIsTraining] = useState(false);
  const [trainProgress, setTrainProgress] = useState<CustomTrainProgress | null>(null);
  const [isTrained, setIsTrained] = useState(false);

  const [isListening, setIsListening] = useState(false);
  const [threshold, setThreshold] = useState(0.75);
  const [liveScores, setLiveScores] = useState<Record<string, number>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    const trainer = new CustomWakeWordTrainer();
    trainerRef.current = trainer;

    trainer
      .init()
      .then(() => {
        setIsReady(true);
        setCounts(trainer.getExampleCounts());
      })
      .catch((err) => {
        setInitError(err instanceof Error ? err.message : 'মডেল লোড করতে সমস্যা হয়েছে।');
      });

    return () => {
      trainer.stopListening().catch(() => {});
    };
  }, []);

  const refreshCounts = () => {
    if (!trainerRef.current) return;
    setCounts({ ...trainerRef.current.getExampleCounts() });
  };

  const handleAddWord = () => {
    const trimmed = newWordInput.trim();
    if (!trimmed) return;
    if (trimmed === NOISE_LABEL || words.includes(trimmed)) {
      setNewWordInput('');
      return;
    }
    setWords((prev) => [...prev, trimmed]);
    setNewWordInput('');
  };

  const handleCollect = async (label: string) => {
    if (!trainerRef.current || recordingLabel) return;
    setStatusMessage(null);
    try {
      await ensureMicFree();
      if (isListening) {
        await trainerRef.current.stopListening();
        setIsListening(false);
      }
      setRecordingLabel(label);
      await trainerRef.current.collectSample(label);
      refreshCounts();
      setIsTrained(false);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'রেকর্ডিং ব্যর্থ হয়েছে।');
    } finally {
      setRecordingLabel(null);
    }
  };

  const handleClearLabel = (label: string) => {
    if (!trainerRef.current) return;
    trainerRef.current.clearLabelExamples(label);
    refreshCounts();
    setIsTrained(false);
  };

  const handleRemoveWord = (word: string) => {
    handleClearLabel(word);
    setWords((prev) => prev.filter((w) => w !== word));
  };

  const totalSamples = Object.values(counts).reduce((a, b) => a + b, 0);
  const activeLabelsWithData = Object.entries(counts).filter(([, c]) => c > 0).length;
  const canTrain = isReady && !isTraining && activeLabelsWithData >= 2 && totalSamples >= 6;

  const handleTrain = async () => {
    if (!trainerRef.current || !canTrain) return;
    setStatusMessage(null);
    setIsTraining(true);
    setTrainProgress(null);
    try {
      if (isListening) {
        await trainerRef.current.stopListening();
        setIsListening(false);
      }
      const res = await trainerRef.current.train(25, (p) => setTrainProgress(p));
      setIsTrained(true);
      setStatusMessage(
        `ট্রেনিং সম্পন্ন হয়েছে (Accuracy: ${(res.finalAcc * 100).toFixed(1)}% · Loss: ${res.finalLoss.toFixed(3)})`
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'ট্রেনিংয়ে সমস্যা হয়েছে।');
    } finally {
      setIsTraining(false);
    }
  };

  const handleToggleListening = async () => {
    if (!trainerRef.current) return;
    setStatusMessage(null);

    if (isListening) {
      await trainerRef.current.stopListening();
      setIsListening(false);
      return;
    }

    try {
      await ensureMicFree();
      setIsListening(true);
      await trainerRef.current.startListening(threshold, (pred) => {
        setLiveScores(pred.scores);
        const now = Date.now();
        if (
          pred.topLabel &&
          pred.topLabel !== NOISE_LABEL &&
          pred.topScore >= threshold &&
          now - lastTriggerRef.current >= 1500
        ) {
          lastTriggerRef.current = now;
          onDetection({
            id: `${now}-${pred.topLabel}`,
            modelId: pred.topLabel,
            label: pred.topLabel,
            score: pred.topScore,
            timestamp: now,
            source: 'custom-tfjs',
          });
        }
      });
    } catch (err) {
      setIsListening(false);
      setStatusMessage(err instanceof Error ? err.message : 'লাইভ শোনা চালু করা যায়নি।');
    }
  };

  const handleExportDataset = () => {
    if (!trainerRef.current) return;
    try {
      const buffer = trainerRef.current.serializeDataset();
      const blob = new Blob([buffer], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'custom-wakeword-dataset.bin';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'ডেটাসেট এক্সপোর্ট করা যায়নি।');
    }
  };

  const handleImportDataset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !trainerRef.current) return;
    try {
      const buf = await file.arrayBuffer();
      const loadedCounts = await trainerRef.current.loadDataset(buf);
      setCounts(loadedCounts);
      const customWords = Object.keys(loadedCounts).filter((k) => k !== NOISE_LABEL);
      if (customWords.length > 0) {
        setWords(customWords);
      }
      setIsTrained(false);
      setStatusMessage('ডেটাসেট লোড হয়েছে। এখন মডেলটি ট্রেইন করুন।');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'ডেটাসেট পড়া যায়নি।');
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadModel = async () => {
    if (!trainerRef.current || !isTrained) return;
    try {
      await trainerRef.current.exportModelDownloads();
      setStatusMessage('ট্রেইন করা TensorFlow.js মডেল ডাউনলোড শুরু হয়েছে।');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'মডেল ডাউনলোড ব্যর্থ হয়েছে।');
    }
  };

  const handleSaveBrowser = async () => {
    if (!trainerRef.current || !isTrained) return;
    try {
      await trainerRef.current.saveToBrowser();
      setStatusMessage('মডেলটি ব্রাউজারের লোকাল IndexedDB-তে সংরক্ষিত হয়েছে।');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'ব্রাউজারে সেভ করা যায়নি।');
    }
  };

  if (initError) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-700">
        {initError}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                কাস্টম Wake Word ট্রেনিং (বাংলা ও ইংরেজি)
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                লোকাল TensorFlow.js মডেল ব্যবহার করে আপনার নিজের কণ্ঠে যেকোনো শব্দ ১ মিনিটে ট্রেইন করুন।
              </p>
            </div>
            <div className="text-xs text-slate-500 font-mono-tabular whitespace-nowrap shrink-0">
              {isReady ? 'বেস মডেল প্রস্তুত' : 'লোড হচ্ছে...'}
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newWordInput}
              onChange={(e) => setNewWordInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddWord()}
              placeholder="নতুন Wake Word লিখুন (যেমন: ওহে মিত্র)"
              className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <button
              type="button"
              onClick={handleAddWord}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>শব্দ যোগ</span>
            </button>
          </div>

          <div className="space-y-3">
            {/* Background noise row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Background Noise (নীরবতা / ঘরের শব্দ)
                </div>
                <div className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
                  সংগৃহীত স্যাম্পল: {counts[NOISE_LABEL] ?? 0} · কমপক্ষে ৫টি নিন
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!isReady || Boolean(recordingLabel)}
                  onClick={() => handleCollect(NOISE_LABEL)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>{recordingLabel === NOISE_LABEL ? 'রেকর্ড হচ্ছে...' : 'নয়েজ রেকর্ড (১ সে.)'}</span>
                </button>
                {(counts[NOISE_LABEL] ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => handleClearLabel(NOISE_LABEL)}
                    aria-label="Clear noise samples"
                    className="p-2 text-slate-500 hover:text-red-600 rounded-lg hover:bg-slate-200 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Custom wake words */}
            {words.map((word) => {
              const count = counts[word] ?? 0;
              return (
                <div
                  key={word}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-white border border-slate-200 rounded-lg"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{word}</div>
                    <div className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
                      সংগৃহীত স্যাম্পল: {count} · ভালো ফলের জন্য ৮–১৫টি দিন
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!isReady || Boolean(recordingLabel)}
                      onClick={() => handleCollect(word)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      <span>{recordingLabel === word ? 'বলুন...' : 'ভয়েস রেকর্ড (১ সে.)'}</span>
                    </button>
                    {words.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveWord(word)}
                        aria-label={`Remove ${word}`}
                        className="p-2 text-slate-500 hover:text-red-600 rounded-lg hover:bg-slate-100 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={totalSamples === 0}
                onClick={handleExportDataset}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>ডেটাসেট সেভ (.bin)</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>ডেটাসেট লোড</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".bin"
                onChange={handleImportDataset}
                className="hidden"
              />
            </div>

            <button
              type="button"
              disabled={!canTrain}
              onClick={handleTrain}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span>{isTraining ? 'ট্রেনিং চলছে...' : 'মডেল ট্রেইন করুন'}</span>
            </button>
          </div>

          {trainProgress && (
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between text-xs text-slate-600 font-mono-tabular">
                <span>
                  Epoch {trainProgress.epoch} / {trainProgress.totalEpochs}
                </span>
                <span>
                  Accuracy: {(trainProgress.accuracy * 100).toFixed(1)}% · Loss: {trainProgress.loss.toFixed(3)}
                </span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-600 transition-all duration-150"
                  style={{ width: `${(trainProgress.epoch / trainProgress.totalEpochs) * 100}%` }}
                />
              </div>
            </div>
          )}

          {statusMessage && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
              {statusMessage}
            </div>
          )}
        </div>
      </div>

      <div className="lg:col-span-5 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-semibold text-slate-900">কাস্টম মডেল লাইভ টেস্ট</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ট্রেনিং শেষ হলে সরাসরি মাইক্রোফোনে পরীক্ষা করুন
              </p>
            </div>
            <button
              type="button"
              disabled={!isTrained}
              onClick={handleToggleListening}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                isListening
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-40'
              }`}
            >
              {isListening ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isListening ? 'বন্ধ করুন' : 'শোনা শুরু করুন'}</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-600">
              <span>Detection Threshold</span>
              <span className="font-mono-tabular font-medium">{(threshold * 100).toFixed(0)}%</span>
            </div>
            <input
              type="range"
              min={0.35}
              max={0.95}
              step={0.05}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full accent-teal-700"
            />
          </div>

          <div className="space-y-3">
            {(isTrained ? trainerRef.current?.getWordLabels() ?? [] : [NOISE_LABEL, ...words]).map(
              (label) => {
                const score = liveScores[label] ?? 0;
                const pct = Math.round(score * 100);
                const triggered = label !== NOISE_LABEL && score >= threshold;
                return (
                  <div key={label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">
                        {label === NOISE_LABEL ? 'Background Noise' : label}
                      </span>
                      <span
                        className={`font-mono-tabular font-medium ${
                          triggered ? 'text-teal-700' : 'text-slate-600'
                        }`}
                      >
                        {pct}%
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-100 rounded-md overflow-hidden">
                      <div
                        className={`h-full transition-all duration-100 ${
                          triggered ? 'bg-teal-600' : 'bg-slate-400'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              }
            )}
          </div>

          <div className="flex items-center gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              disabled={!isTrained}
              onClick={handleSaveBrowser}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>ব্রাউজারে সেভ</span>
            </button>
            <button
              type="button"
              disabled={!isTrained}
              onClick={handleDownloadModel}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>মডেল ডাউনলোড</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
