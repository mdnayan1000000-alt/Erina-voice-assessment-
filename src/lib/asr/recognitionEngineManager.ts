import { env, pipeline } from '@huggingface/transformers';
import * as Vosk from 'vosk-browser';
import { IrinaContact } from '../irinaCommandEngine';
import { AdvancedAudioProcessor, AudioProcessingTelemetry } from './audioProcessor';
import {
  DetectedLanguageResult,
  SupportedAsrLanguage,
  detectLanguageFromText,
  mapSelectionToSpeechLocale,
  mapSelectionToWhisperLanguage,
} from './languageDetector';
import { DownloadableModelId, ModelDownloadManager } from './modelDownloadManager';
import { CorrectionEdit, applyContextAwareCorrection } from './smartCorrection';

export type AsrEngineChoice = 'auto' | 'whisper' | 'vosk' | 'web-speech';

export interface AsrRecognitionResult {
  rawText: string;
  correctedText: string;
  isFinal: boolean;
  confidence: number;
  engineUsed: string;
  agreementPct: number | null;
  secondaryText?: string;
  detectedLanguage: DetectedLanguageResult;
  edits: CorrectionEdit[];
  lowConfidenceFlag: boolean;
  latencyMs: number;
}

export interface DevicePerformanceDiagnostics {
  ramGb: number | null;
  cpuCores: number;
  isLowRamDevice: boolean;
  recommendedWhisperModel: DownloadableModelId;
  webGpuSupported: boolean;
  batteryLevelPct: number | null;
  batteryCharging: boolean | null;
  heapUsedMb: number | null;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: Event & { error?: string }) => void) | null;
  onend: (() => void) | null;
}

function jaccardWordAgreement(a: string, b: string): number {
  const wa = new Set(a.toLowerCase().split(/\s+/).filter(Boolean));
  const wb = new Set(b.toLowerCase().split(/\s+/).filter(Boolean));
  if (wa.size === 0 || wb.size === 0) return 0;
  let intersect = 0;
  wa.forEach((w) => {
    if (wb.has(w)) intersect += 1;
  });
  const union = new Set([...wa, ...wb]).size;
  return Math.round((intersect / Math.max(1, union)) * 100);
}

export async function getDevicePerformanceDiagnostics(): Promise<DevicePerformanceDiagnostics> {
  const nav = navigator as unknown as {
    deviceMemory?: number;
    hardwareConcurrency?: number;
    gpu?: unknown;
    getBattery?: () => Promise<{ level: number; charging: boolean }>;
  };

  const ramGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const cpuCores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 4;
  const isLowRamDevice = ramGb !== null ? ramGb <= 4 : /android|mobile/i.test(navigator.userAgent);
  const webGpuSupported = Boolean(nav.gpu);

  let batteryLevelPct: number | null = null;
  let batteryCharging: boolean | null = null;
  if (nav.getBattery) {
    try {
      const bat = await nav.getBattery();
      batteryLevelPct = Math.round(bat.level * 100);
      batteryCharging = bat.charging;
    } catch {
      // ignore
    }
  }

  let heapUsedMb: number | null = null;
  const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  if (perfMem?.usedJSHeapSize) {
    heapUsedMb = Number((perfMem.usedJSHeapSize / 1024 / 1024).toFixed(1));
  }

  return {
    ramGb,
    cpuCores,
    isLowRamDevice,
    recommendedWhisperModel: isLowRamDevice ? 'whisper-tiny-q8' : 'whisper-base-q8',
    webGpuSupported,
    batteryLevelPct,
    batteryCharging,
    heapUsedMb,
  };
}

export class RecognitionEngineManager {
  private audioProcessor = new AdvancedAudioProcessor();
  private downloadManager: ModelDownloadManager;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private whisperPipeline: any = null;
  private loadedWhisperId: DownloadableModelId | null = null;

  private voskModel: Vosk.Model | null = null;
  private loadedVoskId: string | null = null;
  private voskRecognizer: Vosk.KaldiRecognizer | null = null;

  private speechRec: SpeechRecognitionLike | null = null;
  private isListening = false;
  private stopRequested = false;

  private activeEngineChoice: AsrEngineChoice = 'auto';
  private activeLanguage: SupportedAsrLanguage = 'auto';
  private offlineOnly = false;
  private noiseReduction = true;
  private smartCorrectionEnabled = true;
  private contacts: IrinaContact[] = [];

  private committedFinalSegments: string[] = [];
  private latestInterim = '';
  private sessionConfidenceSum = 0;
  private sessionConfidenceCount = 0;

  private onResultCb: ((res: AsrRecognitionResult) => void) | null = null;
  private onAudioTelemetryCb: ((t: AudioProcessingTelemetry) => void) | null = null;
  private onProcessingCb: ((busy: boolean, label?: string) => void) | null = null;
  private onErrorCb: ((msg: string) => void) | null = null;
  private onStoppedCb: (() => void) | null = null;

  constructor(downloadManager: ModelDownloadManager) {
    this.downloadManager = downloadManager;
  }

  private configureTransformersEnv() {
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    env.cacheKey = 'transformers-cache';
    if (env.backends?.onnx?.wasm) {
      env.backends.onnx.wasm.wasmPaths = {
        wasm: `${window.location.origin}/ort/ort-wasm-simd-threaded.jsep.wasm`,
      };
      env.backends.onnx.wasm.numThreads = 1;
    }
  }

  isSpeechRecognitionAvailable(): boolean {
    const w = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }

  setConfig(cfg: {
    engineChoice?: AsrEngineChoice;
    language?: SupportedAsrLanguage;
    offlineOnly?: boolean;
    noiseReduction?: boolean;
    smartCorrection?: boolean;
    contacts?: IrinaContact[];
  }) {
    if (cfg.engineChoice !== undefined) this.activeEngineChoice = cfg.engineChoice;
    if (cfg.language !== undefined) this.activeLanguage = cfg.language;
    if (cfg.offlineOnly !== undefined) this.offlineOnly = cfg.offlineOnly;
    if (cfg.noiseReduction !== undefined) {
      this.noiseReduction = cfg.noiseReduction;
      this.audioProcessor.setNoiseReductionEnabled(cfg.noiseReduction);
    }
    if (cfg.smartCorrection !== undefined) this.smartCorrectionEnabled = cfg.smartCorrection;
    if (cfg.contacts !== undefined) this.contacts = cfg.contacts;
  }

  setCallbacks(cbs: {
    onResult: (res: AsrRecognitionResult) => void;
    onAudioTelemetry: (t: AudioProcessingTelemetry) => void;
    onProcessing: (busy: boolean, label?: string) => void;
    onError: (msg: string) => void;
    onStopped: () => void;
  }) {
    this.onResultCb = cbs.onResult;
    this.onAudioTelemetryCb = cbs.onAudioTelemetry;
    this.onProcessingCb = cbs.onProcessing;
    this.onErrorCb = cbs.onError;
    this.onStoppedCb = cbs.onStopped;
  }

  /**
   * Resolves active engine using requested priority:
   * 1. Whisper (if downloaded & offline ready)
   * 2. Web Speech / Google (optional if online and offlineOnly === false)
   * 3. Vosk (if downloaded for English/Banglish)
   */
  resolveBestEngine(): { engine: 'whisper' | 'vosk' | 'web-speech'; reason: string } {
    const states = this.downloadManager.getStates();
    const hasWhisperBase = states['whisper-base-q8'].status === 'ready';
    const hasWhisperTiny = states['whisper-tiny-q8'].status === 'ready';
    const hasWhisper = hasWhisperBase || hasWhisperTiny;
    const hasVosk =
      states['vosk-small-en-in'].status === 'ready' ||
      states['vosk-small-en-us'].status === 'ready';
    const hasWebSpeech = this.isSpeechRecognitionAvailable() && navigator.onLine && !this.offlineOnly;

    if (this.activeEngineChoice === 'whisper') {
      if (!hasWhisper) {
        return {
          engine: hasWebSpeech ? 'web-speech' : hasVosk ? 'vosk' : 'whisper',
          reason: 'Whisper মডেল এখনো ডাউনলোড করা হয়নি। নিচের ডাউনলোড ম্যানেজার থেকে নামান।',
        };
      }
      return {
        engine: 'whisper',
        reason: hasWhisperBase ? 'Whisper Base (Offline)' : 'Whisper Tiny Quantized (Offline)',
      };
    }

    if (this.activeEngineChoice === 'vosk') {
      if (!hasVosk) {
        return {
          engine: hasWhisper ? 'whisper' : hasWebSpeech ? 'web-speech' : 'vosk',
          reason: 'Vosk মডেল এখনো ডাউনলোড করা হয়নি।',
        };
      }
      return { engine: 'vosk', reason: 'Vosk Kaldi WASM (Offline)' };
    }

    if (this.activeEngineChoice === 'web-speech') {
      if (this.offlineOnly) {
        if (hasWhisper) return { engine: 'whisper', reason: 'অফলাইন মোড সক্রিয় — Whisper নির্বাচিত' };
        if (hasVosk) return { engine: 'vosk', reason: 'অফলাইন মোড সক্রিয় — Vosk নির্বাচিত' };
      }
      return { engine: 'web-speech', reason: 'Web Speech / Android SpeechRecognizer' };
    }

    // Auto Priority Mode:
    // Offline Mode ON -> strictly Whisper > Vosk
    if (this.offlineOnly) {
      if (hasWhisper) {
        return {
          engine: 'whisper',
          reason: hasWhisperBase ? 'Whisper Base (অফলাইন অগ্রাধিকার)' : 'Whisper Tiny (অফলাইন অগ্রাধিকার)',
        };
      }
      if (hasVosk) {
        return { engine: 'vosk', reason: 'Vosk Offline (ইংরেজি/বাংলিশ)' };
      }
      return {
        engine: 'whisper',
        reason: 'অফলাইন মোডে চালাতে নিচের ডাউনলোড ম্যানেজার থেকে Whisper অথবা Vosk নামান।',
      };
    }

    // Online + Hybrid Auto:
    // If Whisper is ready AND language is Bengali/Auto, run live streaming Web Speech during capture
    // or Whisper directly when preferred; here Whisper offline takes priority when downloaded,
    // with Web Speech streaming optional!
    if (hasWhisper) {
      return {
        engine: 'whisper',
        reason: hasWebSpeech
          ? 'Whisper + Google Speech ডুয়াল ভেরিফিকেশন মোড'
          : 'Whisper Local Offline',
      };
    }

    if (hasWebSpeech) {
      return {
        engine: 'web-speech',
        reason: 'Google / Android SpeechRecognizer (লাইভ স্ট্রিমিং — অফলাইনের জন্য Whisper ডাউনলোড করুন)',
      };
    }

    if (hasVosk) {
      return { engine: 'vosk', reason: 'Vosk Offline Engine' };
    }

    return { engine: 'web-speech', reason: 'ডিভাইস স্পিচ রিকগনিশন (Fallback)' };
  }

  private async ensureWhisperLoaded(): Promise<DownloadableModelId> {
    const states = this.downloadManager.getStates();
    const targetId: DownloadableModelId =
      states['whisper-base-q8'].status === 'ready' ? 'whisper-base-q8' : 'whisper-tiny-q8';

    if (states[targetId].status !== 'ready') {
      throw new Error('অফলাইন Whisper মডেল এখনো ডাউনলোড করা হয়নি। Model Download Manager থেকে ডাউনলোড করুন।');
    }

    if (this.whisperPipeline && this.loadedWhisperId === targetId) {
      return targetId;
    }

    this.configureTransformersEnv();
    const hfRepo =
      targetId === 'whisper-base-q8'
        ? 'onnx-community/whisper-base'
        : 'onnx-community/whisper-tiny';

    this.onProcessingCb?.(true, `${hfRepo} মেমোরিতে লোড হচ্ছে...`);

    const diag = await getDevicePerformanceDiagnostics();
    const device = diag.webGpuSupported ? 'webgpu' : 'wasm';

    try {
      this.whisperPipeline = await pipeline('automatic-speech-recognition', hfRepo, {
        device,
        dtype: 'q8',
        local_files_only: true,
      });
    } catch {
      // Safe CPU WASM fallback if WebGPU shader compilation fails on mobile driver
      this.whisperPipeline = await pipeline('automatic-speech-recognition', hfRepo, {
        device: 'wasm',
        dtype: 'q8',
        local_files_only: true,
      });
    }

    this.loadedWhisperId = targetId;
    this.onProcessingCb?.(false);
    return targetId;
  }

  private async ensureVoskLoaded(): Promise<void> {
    const states = this.downloadManager.getStates();
    const preferEnIn =
      this.activeLanguage === 'banglish' ||
      this.activeLanguage === 'hinglish' ||
      this.activeLanguage === 'auto';
    const targetId: 'vosk-small-en-in' | 'vosk-small-en-us' =
      preferEnIn && states['vosk-small-en-in'].status === 'ready'
        ? 'vosk-small-en-in'
        : states['vosk-small-en-us'].status === 'ready'
          ? 'vosk-small-en-us'
          : 'vosk-small-en-in';

    if (states[targetId].status !== 'ready') {
      throw new Error('অফলাইন Vosk মডেল ডাউনলোড করা নেই।');
    }

    if (this.voskModel && this.loadedVoskId === targetId) return;

    this.onProcessingCb?.(true, 'Vosk অফলাইন মডেল লোড হচ্ছে...');
    const blobUrl = await this.downloadManager.getCachedVoskBlobUrl(targetId);
    if (!blobUrl) {
      throw new Error('Vosk ক্যাশ ফাইল পাওয়া যায়নি।');
    }

    this.voskModel?.terminate();
    this.voskModel = await Vosk.createModel(blobUrl);
    this.loadedVoskId = targetId;
    URL.revokeObjectURL(blobUrl);
    this.onProcessingCb?.(false);
  }

  async startContinuousRecognition(): Promise<void> {
    if (this.isListening) return;

    this.stopRequested = false;
    this.committedFinalSegments = [];
    this.latestInterim = '';
    this.sessionConfidenceSum = 0;
    this.sessionConfidenceCount = 0;

    const resolved = this.resolveBestEngine();
    const isMobile = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);

    // Offline Vosk streaming
    if (resolved.engine === 'vosk') {
      await this.ensureVoskLoaded();
      if (!this.voskModel) throw new Error('Vosk লোড হয়নি');

      this.voskRecognizer = new this.voskModel.KaldiRecognizer(16000);
      this.voskRecognizer.setWords(true);

      this.voskRecognizer.on('partialresult', (msg) => {
        if (!('result' in msg) || !msg.result || !('partial' in msg.result)) return;
        const partial = msg.result.partial ?? '';
        if (partial) {
          this.latestInterim = partial;
          this.emitCombined(false, 'Vosk Offline', 0.78, 0);
        }
      });

      this.voskRecognizer.on('result', (msg) => {
        if (!('result' in msg) || !msg.result || !('text' in msg.result)) return;
        const text = msg.result.text ?? '';
        if (text.trim()) {
          this.committedFinalSegments.push(text.trim());
          this.latestInterim = '';
          this.sessionConfidenceSum += 0.85;
          this.sessionConfidenceCount += 1;
          this.emitCombined(true, 'Vosk Offline', 0.85, 0);
        }
      });

      this.isListening = true;
      await this.audioProcessor.startCapture({
        noiseReduction: this.noiseReduction,
        onTelemetry: (t) => this.onAudioTelemetryCb?.(t),
        onPcm16kChunk: (chunk) => {
          this.voskRecognizer?.acceptWaveformFloat(chunk, 16000);
        },
      });
      return;
    }

    // Whisper Offline (captures clean RNNoise + Silero VAD PCM buffer, transcribes on stop or chunk)
    if (resolved.engine === 'whisper' && (this.offlineOnly || this.activeEngineChoice === 'whisper' || !this.isSpeechRecognitionAvailable())) {
      await this.ensureWhisperLoaded();
      this.isListening = true;
      await this.audioProcessor.startCapture({
        noiseReduction: this.noiseReduction,
        onTelemetry: (t) => this.onAudioTelemetryCb?.(t),
      });
      return;
    }

    // Hybrid or Web Speech / Android SpeechRecognizer (respects mobile single-mic-client rule)
    if (!this.isSpeechRecognitionAvailable()) {
      throw new Error('এই ব্রাউজারে অনলাইন SpeechRecognition নেই; অনুগ্রহ করে Whisper বা Vosk ডাউনলোড করে অফলাইন মোড ব্যবহার করুন।');
    }

    if (this.offlineOnly) {
      throw new Error('অফলাইন মোড চালু আছে, কিন্তু কোনো অফলাইন Whisper বা Vosk মডেল ডাউনলোড করা নেই।');
    }

    this.isListening = true;

    // On Desktop, run AdvancedAudioProcessor alongside SpeechRecognition for waveform & RNNoise VAD telemetry;
    // On Mobile Android, keep exclusive hardware mic access for SpeechRecognition (Zero audio-capture conflict!)
    if (!isMobile) {
      this.audioProcessor
        .startCapture({
          noiseReduction: this.noiseReduction,
          onTelemetry: (t) => this.onAudioTelemetryCb?.(t),
        })
        .catch(() => {});
    }

    this.startWebSpeechSession();
  }

  private startWebSpeechSession() {
    if (!this.isListening || this.stopRequested) return;

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) return;

    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = mapSelectionToSpeechLocale(this.activeLanguage);
    this.speechRec = rec;

    const startedAt = Date.now();

    rec.onresult = (ev) => {
      if (!this.isListening || this.stopRequested) return;

      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const txt = res[0]?.transcript?.trim() ?? '';
        const conf = res[0]?.confidence ?? 0.82;
        if (!txt) continue;

        if (res.isFinal) {
          // Avoid duplicate segment across Android restarts
          const last = this.committedFinalSegments[this.committedFinalSegments.length - 1];
          if (last !== txt) {
            this.committedFinalSegments.push(txt);
            this.sessionConfidenceSum += conf > 0 ? conf : 0.82;
            this.sessionConfidenceCount += 1;
          }
          this.latestInterim = '';
          this.emitCombined(true, 'Web Speech / Android STT', conf || 0.82, Date.now() - startedAt);
        } else {
          interim = (interim + ' ' + txt).trim();
        }
      }

      if (interim) {
        this.latestInterim = interim;
        this.emitCombined(false, 'Web Speech / Android STT', 0.72, Date.now() - startedAt);
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        this.onErrorCb?.('মাইক্রোফোন পারমিশন ব্লক করা আছে।');
        this.stopRecognition().catch(() => {});
      }
    };

    rec.onend = () => {
      // Preserve partial utterance if session ended mid-sentence before user clicked Stop
      if (this.latestInterim.trim()) {
        this.committedFinalSegments.push(this.latestInterim.trim());
        this.latestInterim = '';
      }
      if (this.isListening && !this.stopRequested) {
        window.setTimeout(() => {
          if (this.isListening && !this.stopRequested) {
            this.startWebSpeechSession();
          }
        }, 250);
      }
    };

    try {
      rec.start();
    } catch {
      this.onErrorCb?.('স্পিচ রিকগনিশন শুরু করা যায়নি।');
    }
  }

  async stopRecognition(): Promise<AsrRecognitionResult | null> {
    if (!this.isListening) return null;
    this.stopRequested = true;
    this.isListening = false;

    if (this.speechRec) {
      try {
        this.speechRec.onend = null;
        this.speechRec.stop();
      } catch {
        // ignore
      }
      this.speechRec = null;
    }

    if (this.latestInterim.trim()) {
      this.committedFinalSegments.push(this.latestInterim.trim());
      this.latestInterim = '';
    }

    const pcm16k = await this.audioProcessor.stopCapture();

    if (this.voskRecognizer) {
      try {
        this.voskRecognizer.retrieveFinalResult();
        this.voskRecognizer.remove();
      } catch {
        // ignore
      }
      this.voskRecognizer = null;
    }

    const states = this.downloadManager.getStates();
    const hasWhisper =
      states['whisper-base-q8'].status === 'ready' ||
      states['whisper-tiny-q8'].status === 'ready';

    const resolved = this.resolveBestEngine();

    // Run Whisper on clean 16kHz PCM when Whisper is primary OR for dual agreement check on recorded PCM
    if (pcm16k.length >= 4800 && hasWhisper && (resolved.engine === 'whisper' || this.activeEngineChoice === 'auto')) {
      const whisperStart = performance.now();
      try {
        const modelId = await this.ensureWhisperLoaded();
        this.onProcessingCb?.(true, 'Whisper অফলাইন ট্রান্সক্রিপশন চলছে...');
        const detectedHint = detectLanguageFromText(this.committedFinalSegments.join(' '));
        const whisperLang = mapSelectionToWhisperLanguage(this.activeLanguage, detectedHint);

        const out = await this.whisperPipeline(pcm16k, {
          language: whisperLang,
          task: 'transcribe',
          chunk_length_s: 30,
          stride_length_s: 5,
        });

        const whisperText = String(out?.text ?? '').trim();
        this.onProcessingCb?.(false);

        const streamText = this.committedFinalSegments.join(' ').trim();
        const latencyMs = Math.round(performance.now() - whisperStart);

        if (resolved.engine === 'whisper' && !streamText) {
          const result = this.buildFinalResult(
            whisperText,
            true,
            `${modelId === 'whisper-base-q8' ? 'Whisper Base' : 'Whisper Tiny'} (Offline)`,
            0.86,
            latencyMs
          );
          this.onResultCb?.(result);
          this.onStoppedCb?.();
          return result;
        }

        if (streamText && whisperText) {
          const agreement = jaccardWordAgreement(streamText, whisperText);
          const streamAvgConf =
            this.sessionConfidenceCount > 0
              ? this.sessionConfidenceSum / this.sessionConfidenceCount
              : 0.82;
          const winner = streamAvgConf >= 0.78 ? streamText : whisperText;
          const result = this.buildFinalResult(
            winner,
            true,
            streamAvgConf >= 0.78 ? 'Web Speech + Whisper Verified' : 'Whisper Verified',
            Math.max(streamAvgConf, 0.84),
            latencyMs,
            agreement,
            winner === streamText ? whisperText : streamText
          );
          this.onResultCb?.(result);
          this.onStoppedCb?.();
          return result;
        }
      } catch (err) {
        this.onProcessingCb?.(false);
        if (resolved.engine === 'whisper' && this.committedFinalSegments.length === 0) {
          this.onErrorCb?.(err instanceof Error ? err.message : 'Whisper প্রসেসিং ব্যর্থ হয়েছে।');
        }
      }
    }

    const finalText = this.committedFinalSegments.join(' ').trim();
    const avgConf =
      this.sessionConfidenceCount > 0
        ? this.sessionConfidenceSum / this.sessionConfidenceCount
        : 0.82;

    if (finalText) {
      const result = this.buildFinalResult(
        finalText,
        true,
        resolved.reason,
        avgConf,
        0
      );
      this.onResultCb?.(result);
      this.onStoppedCb?.();
      return result;
    }

    this.onStoppedCb?.();
    return null;
  }

  /**
   * Transcribes an uploaded audio file locally via Web Audio API + Whisper Offline.
   */
  async transcribeAudioFile(file: File): Promise<AsrRecognitionResult> {
    await this.ensureWhisperLoaded();
    this.onProcessingCb?.(true, 'অডিও ফাইল ডিকোড ও ১৬kHz PCM কনভার্ট হচ্ছে...');

    const arrayBuf = await file.arrayBuffer();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(arrayBuf);
    await ctx.close().catch(() => {});

    // Downsample to 16kHz Mono
    const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const resampled = await offline.startRendering();
    const pcm16k = resampled.getChannelData(0);

    const start = performance.now();
    this.onProcessingCb?.(true, 'Whisper অফলাইন ট্রান্সক্রিপশন চলছে...');
    const whisperLang = mapSelectionToWhisperLanguage(this.activeLanguage);
    const out = await this.whisperPipeline(pcm16k, {
      language: whisperLang,
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    this.onProcessingCb?.(false);

    const text = String(out?.text ?? '').trim();
    const result = this.buildFinalResult(
      text,
      true,
      this.loadedWhisperId === 'whisper-base-q8' ? 'Whisper Base (Offline File)' : 'Whisper Tiny (Offline File)',
      0.86,
      Math.round(performance.now() - start)
    );
    this.onResultCb?.(result);
    return result;
  }

  private emitCombined(
    isFinal: boolean,
    engineUsed: string,
    confidence: number,
    latencyMs: number
  ) {
    const raw = [...this.committedFinalSegments, this.latestInterim].filter(Boolean).join(' ').trim();
    if (!raw) return;
    const res = this.buildFinalResult(raw, isFinal, engineUsed, confidence, latencyMs);
    this.onResultCb?.(res);
  }

  private buildFinalResult(
    rawText: string,
    isFinal: boolean,
    engineUsed: string,
    confidence: number,
    latencyMs: number,
    agreementPct: number | null = null,
    secondaryText?: string
  ): AsrRecognitionResult {
    const detectedLanguage = detectLanguageFromText(rawText);
    const correction = applyContextAwareCorrection({
      rawText,
      confidence,
      contacts: this.contacts,
      enabled: this.smartCorrectionEnabled,
    });

    return {
      rawText,
      correctedText: correction.correctedText,
      isFinal,
      confidence: Number(confidence.toFixed(2)),
      engineUsed,
      agreementPct,
      secondaryText,
      detectedLanguage,
      edits: correction.edits,
      lowConfidenceFlag: correction.lowConfidenceFlag,
      latencyMs,
    };
  }
}
