import * as ort from 'onnxruntime-web';
import '@tensorflow/tfjs';
import * as speechCommands from '@tensorflow-models/speech-commands';
import { isIrinaSpeaking, onSpeakingChange, playStandbyChime, stopSpeaking } from './irinaAudioFeedback';
import { detectWakeWordInText } from './irinaCommandEngine';

export type IrinaListenPhase = 'idle' | 'initializing' | 'standby' | 'command' | 'executing';
export type IrinaLifecycleState =
  | 'IDLE'
  | 'INITIALIZING'
  | 'STANDBY'
  | 'WAKE_DETECTED'
  | 'LISTENING'
  | 'PROCESSING'
  | 'SPEAKING'
  | 'LISTENING_AGAIN';
export type SpeechLoopStatus = 'off' | 'listening' | 'paused' | 'unsupported' | 'error';
export type WakeListeningMode = 'hands-free' | 'tap-only';

export interface DiagnosticLogEntry {
  id: string;
  timestamp: number;
  fromState: IrinaLifecycleState;
  toState: IrinaLifecycleState;
  reason: string;
  level: 'info' | 'warn' | 'error';
}

export interface IrinaEngineTelemetry {
  phase: IrinaListenPhase;
  lifecycleState: IrinaLifecycleState;
  speechStatus: SpeechLoopStatus;
  vadProb: number;
  irinaScore: number;
  waveform: Float32Array | null;
  liveTranscript: string;
  hasCustomIrinaModel: boolean;
  speechRecognitionSupported: boolean;
  usingOfflineWakeStandby: boolean;
  conversationTurn: number;
  conversationRemainingSec: number;
  continuousConversationEnabled: boolean;
  conversationTimeoutMs: number;
  diagnostics: DiagnosticLogEntry[];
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
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: Event & { error?: string }) => void) | null;
  onend: (() => void) | null;
}

const SAVED_IRINA_MODEL_URL = 'indexeddb://irina-custom-wakeword-v1';
const SAVED_IRINA_LABELS_KEY = 'irina_custom_wakeword_labels_v1';
const NOISE_LABEL = '_background_noise_';
const IRINA_LABEL = 'ইরিনা';

export function formatMicPermissionError(err: unknown): string {
  if (!window.isSecureContext) {
    return 'মাইক্রোফোন ব্যবহারের জন্য নিরাপদ HTTPS সংযোগ প্রয়োজন।';
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return 'এই ব্রাউজারে মাইক্রোফোন API সমর্থিত নয়। অনুগ্রহ করে মোবাইল Chrome বা Safari ব্যবহার করুন।';
  }
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return 'মাইক্রোফোন পারমিশন ব্লক করা আছে। ফোনের ব্রাউজার অ্যাড্রেস বারে তালা (Lock) আইকনে ট্যাপ করে Microphone → Allow দিন, অথবা পেজটি সরাসরি Chrome ব্রাউজারে খুলুন।';
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return 'ডিভাইসে কোনো সক্রিয় মাইক্রোফোন পাওয়া যায়নি।';
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return 'অন্য কোনো অ্যাপ মাইক্রোফোন ব্যবহার করছে। অন্য অ্যাপ বন্ধ করে আবার চেষ্টা করুন।';
    }
  }
  return err instanceof Error ? err.message : 'মাইক্রোফোন পারমিশন চালু করা যায়নি।';
}

function mapLifecycleToPhase(state: IrinaLifecycleState): IrinaListenPhase {
  switch (state) {
    case 'IDLE':
      return 'idle';
    case 'INITIALIZING':
      return 'initializing';
    case 'STANDBY':
      return 'standby';
    case 'WAKE_DETECTED':
    case 'LISTENING':
    case 'LISTENING_AGAIN':
      return 'command';
    case 'PROCESSING':
    case 'SPEAKING':
      return 'executing';
  }
}

export class IrinaWakeEngine {
  private vadSession: ort.InferenceSession | null = null;
  private audioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;

  private vadSampleAccum: number[] = [];
  private vadState = new Float32Array(2 * 1 * 128);
  private vadQueue: Promise<void> = Promise.resolve();
  private lastVadProb = 0;

  // SpeechRecognition lifecycle guards (single-mic mutex + intentional abort tracking)
  private recognition: SpeechRecognitionLike | null = null;
  private speechStatus: SpeechLoopStatus = 'off';
  private restartTimerId: number | null = null;
  private pulseWaveTimerId: number | null = null;
  private recognitionStartLock = false;
  private intentionalStop = false;
  private sessionGeneration = 0;
  private lastSpeechError: string | null = null;
  private speechActiveFlag = false;
  private fatalSpeechError = false;
  private consecutiveHardwareErrors = 0;
  private pausedByVisibility = false;
  private pausedByTts = false;
  private prePauseState: IrinaLifecycleState = 'STANDBY';

  private isArmed = false;
  private listeningMode: WakeListeningMode = 'hands-free';
  private singleShotActive = false;
  private usingOfflineStandby = false;
  private lifecycleState: IrinaLifecycleState = 'IDLE';

  // Continuous Conversation & Inactivity Timers
  private continuousConversationEnabled = true;
  private conversationTimeoutMs = 12000;
  private conversationTurn = 0;
  private conversationDeadlineAt = 0;
  private commandTimeoutId: number | null = null;
  private wakeDebounceTimerId: number | null = null;
  private commandSilenceTimerId: number | null = null;
  private wakeGreetingSafetyTimerId: number | null = null;

  private lastWakeTime = 0;
  private lastProcessedCommand = '';
  private lastProcessedAt = 0;
  private modelsLoadingPromise: Promise<void> | null = null;

  // Custom offline TF.js model for "ইরিনা"
  private baseRecognizer: speechCommands.SpeechCommandRecognizer | null = null;
  private transferRecognizer: speechCommands.TransferSpeechCommandRecognizer | null = null;
  private hasCustomModel = false;
  private customThreshold = 0.72;
  private language = 'bn-BD';

  // Callbacks
  private onTelemetryCb: ((t: IrinaEngineTelemetry) => void) | null = null;
  private onWakeDetectedCb:
    | ((source: 'offline-tfjs' | 'phonetic', inlineCommand?: string) => void)
    | null = null;
  private onCommandCapturedCb: ((commandText: string) => void) | null = null;
  private onErrorCb: ((msg: string) => void) | null = null;

  private liveTranscript = '';
  private lastIrinaScore = 0;
  private diagnostics: DiagnosticLogEntry[] = [];
  private unsubSpeaking: (() => void) | null = null;
  private visibilityListenerBound: (() => void) | null = null;

  constructor() {
    if (typeof document !== 'undefined') {
      this.visibilityListenerBound = () => this.handleVisibilityChange();
      document.addEventListener('visibilitychange', this.visibilityListenerBound);
    }

    // Track TTS globally even if recognition was already stopped during PROCESSING
    this.unsubSpeaking = onSpeakingChange((speaking) => {
      if (!this.isArmed && !this.singleShotActive) return;

      if (speaking) {
        this.pausedByTts = true;
        if (this.recognition) {
          this.speechStatus = 'paused';
          this.stopRecognitionInstance('TTS started — locking mic to prevent self-echo');
        }
        if (this.transferRecognizer?.isListening()) {
          this.transferRecognizer.stopListening().catch(() => {});
        }
        this.emitTelemetry(null);
      } else {
        this.pausedByTts = false;
      }
    });
  }

  destroy() {
    this.unsubSpeaking?.();
    this.unsubSpeaking = null;
    if (this.visibilityListenerBound && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListenerBound);
      this.visibilityListenerBound = null;
    }
    this.disarm().catch(() => {});
  }

  setCallbacks(callbacks: {
    onTelemetry: (t: IrinaEngineTelemetry) => void;
    onWakeDetected: (source: 'offline-tfjs' | 'phonetic', inlineCommand?: string) => void;
    onCommandCaptured: (commandText: string) => void;
    onError: (msg: string) => void;
  }) {
    this.onTelemetryCb = callbacks.onTelemetry;
    this.onWakeDetectedCb = callbacks.onWakeDetected;
    this.onCommandCapturedCb = callbacks.onCommandCaptured;
    this.onErrorCb = callbacks.onError;
  }

  setListeningMode(mode: WakeListeningMode) {
    this.listeningMode = mode;
    if (mode === 'tap-only' && this.isArmed && !this.singleShotActive) {
      this.disarm().catch(() => {});
    }
  }

  setContinuousConversationEnabled(enabled: boolean) {
    this.continuousConversationEnabled = enabled;
    this.addDiagnostic(
      this.lifecycleState,
      this.lifecycleState,
      enabled ? 'Continuous multi-turn conversation enabled' : 'Single-turn conversation mode enabled',
      'info'
    );
    this.emitTelemetry(null);
  }

  setConversationTimeoutMs(ms: number) {
    this.conversationTimeoutMs = Math.max(5000, Math.min(45000, ms));
    if (
      (this.lifecycleState === 'LISTENING' || this.lifecycleState === 'LISTENING_AGAIN') &&
      this.commandTimeoutId
    ) {
      this.resetConversationInactivityTimer();
    }
    this.emitTelemetry(null);
  }

  setLanguage(lang: string) {
    const changed = this.language !== lang;
    this.language = lang;
    if (changed && (this.isArmed || this.singleShotActive) && this.recognition) {
      this.addDiagnostic(
        this.lifecycleState,
        this.lifecycleState,
        `Language switched to ${lang} — restarting recognizer`,
        'info'
      );
      this.stopRecognitionInstance('Language change');
      const isCmd = this.lifecycleState === 'LISTENING' || this.lifecycleState === 'LISTENING_AGAIN';
      this.startSpeechRecognition(isCmd);
    }
  }

  setCustomThreshold(val: number) {
    this.customThreshold = val;
  }

  clearDiagnostics() {
    this.diagnostics = [];
    this.emitTelemetry(null);
  }

  private addDiagnostic(
    fromState: IrinaLifecycleState,
    toState: IrinaLifecycleState,
    reason: string,
    level: 'info' | 'warn' | 'error' = 'info'
  ) {
    const entry: DiagnosticLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      fromState,
      toState,
      reason,
      level,
    };
    this.diagnostics = [entry, ...this.diagnostics].slice(0, 80);
  }

  private transitionState(next: IrinaLifecycleState, reason: string, level: 'info' | 'warn' | 'error' = 'info') {
    const prev = this.lifecycleState;
    this.lifecycleState = next;
    this.addDiagnostic(prev, next, reason, level);
  }

  isSpeechRecognitionSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }

  private async isMicPermissionAlreadyGranted(): Promise<boolean> {
    if (!navigator.permissions?.query) return false;
    try {
      const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      return status.state === 'granted';
    } catch {
      return false;
    }
  }

  private handleVisibilityChange() {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      if (this.isArmed || this.singleShotActive) {
        this.pausedByVisibility = true;
        this.prePauseState = this.lifecycleState;
        this.speechStatus = 'paused';
        this.clearCommandTimers();
        this.stopRecognitionInstance('App hidden / screen locked');
        if (this.transferRecognizer?.isListening()) {
          this.transferRecognizer.stopListening().catch(() => {});
        }
        this.addDiagnostic(
          this.lifecycleState,
          this.lifecycleState,
          'Screen locked / backgrounded — microphone paused cleanly',
          'warn'
        );
        this.emitTelemetry(null);
      }
    } else if (this.pausedByVisibility) {
      this.pausedByVisibility = false;
      if (this.isArmed && this.listeningMode === 'hands-free') {
        const canResumeFollowup =
          (this.prePauseState === 'LISTENING' || this.prePauseState === 'LISTENING_AGAIN') &&
          this.continuousConversationEnabled &&
          Date.now() < this.conversationDeadlineAt + 6000;

        this.addDiagnostic(
          this.lifecycleState,
          canResumeFollowup ? 'LISTENING_AGAIN' : 'STANDBY',
          canResumeFollowup
            ? 'Screen unlocked — resuming active conversation'
            : 'Screen unlocked — restoring standby wake listener',
          'info'
        );

        if (canResumeFollowup) {
          this.enterListeningTurn(true, 'Recovered conversation after tab return');
        } else {
          this.enterStandby('Recovered standby after tab return');
        }
      } else if (this.singleShotActive) {
        this.disarm().catch(() => {});
      }
    }
  }

  async initModels(): Promise<void> {
    if (this.modelsLoadingPromise) return this.modelsLoadingPromise;

    this.modelsLoadingPromise = (async () => {
      try {
        if (!this.vadSession) {
          ort.env.wasm.wasmPaths = {
            wasm: `${window.location.origin}/ort/ort-wasm-simd-threaded.jsep.wasm`,
          };
          ort.env.wasm.numThreads = 1;
          this.vadSession = await ort.InferenceSession.create('/models/vad/silero_vad.onnx', {
            executionProviders: ['wasm'],
            graphOptimizationLevel: 'all',
          });
        }
      } catch {
        // Silero VAD fallback
      }

      try {
        if (!this.baseRecognizer) {
          const origin = window.location.origin;
          this.baseRecognizer = speechCommands.create(
            'BROWSER_FFT',
            undefined,
            `${origin}/models/speech-commands/model.json`,
            `${origin}/models/speech-commands/metadata.json`
          );
          await this.baseRecognizer.ensureModelLoaded();
          this.transferRecognizer = this.baseRecognizer.createTransfer('irina-wake');

          if (localStorage.getItem(SAVED_IRINA_LABELS_KEY)) {
            try {
              await this.transferRecognizer.load(SAVED_IRINA_MODEL_URL);
              this.hasCustomModel = true;
            } catch {
              this.hasCustomModel = false;
            }
          }
        }
      } catch {
        // Non-fatal
      }

      this.emitTelemetry(null);
    })();

    return this.modelsLoadingPromise;
  }

  /**
   * Ensures mic permission without causing an open->close->open hardware flash
   * when permission is already granted.
   */
  private async ensureMicPermission(): Promise<void> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(formatMicPermissionError(new Error('No mediaDevices')));
    }

    const alreadyGranted = await this.isMicPermissionAlreadyGranted();
    if (alreadyGranted) {
      return;
    }

    const tempStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    tempStream.getTracks().forEach((t) => t.stop());
  }

  /**
   * Hands-free wake mode: listens continuously for "হেই ইরিনা / Hey Erina".
   */
  async arm(): Promise<void> {
    if (this.isArmed) return;

    this.fatalSpeechError = false;
    this.consecutiveHardwareErrors = 0;
    this.singleShotActive = false;
    this.conversationTurn = 0;
    this.transitionState('INITIALIZING', 'Arming Erina hands-free engine');
    this.emitTelemetry(null);

    try {
      await this.ensureMicPermission();
    } catch (err) {
      this.transitionState('IDLE', 'Mic permission denied or unavailable', 'error');
      this.emitTelemetry(null);
      const friendly = formatMicPermissionError(err);
      this.onErrorCb?.(friendly);
      throw new Error(friendly);
    }

    this.isArmed = true;
    await this.initModels();

    if (!this.isArmed) return;

    this.startSpeechDrivenWaveformPulse();
    await this.enterStandby('Hands-free standby started');
  }

  /**
   * Tap-to-Speak capture: turns mic ON for conversation, then cleanly turns OFF on timeout/stop.
   */
  async startSingleCommandCapture(): Promise<void> {
    this.fatalSpeechError = false;
    this.consecutiveHardwareErrors = 0;

    if (!this.isSpeechRecognitionSupported()) {
      const msg = 'এই ব্রাউজারে ভয়েস কমান্ড সমর্থিত নয়। নিচের টেক্সট বক্সে কমান্ড লিখে পাঠান।';
      this.onErrorCb?.(msg);
      throw new Error(msg);
    }

    try {
      await this.ensureMicPermission();
    } catch (err) {
      const friendly = formatMicPermissionError(err);
      this.onErrorCb?.(friendly);
      throw new Error(friendly);
    }

    stopSpeaking();
    if (this.transferRecognizer?.isListening()) {
      await this.transferRecognizer.stopListening().catch(() => {});
    }
    this.stopRecognitionInstance('Switching to tap-to-speak turn');
    this.releaseMicAudioPipeline();

    this.singleShotActive = true;
    this.isArmed = false;
    this.conversationTurn = 1;
    this.liveTranscript = '';
    this.transitionState('WAKE_DETECTED', 'Manual orb tap triggered voice turn');
    this.startSpeechDrivenWaveformPulse();
    this.onWakeDetectedCb?.('phonetic');
    this.enterListeningTurn(false, 'Tap-to-speak listening');
  }

  async disarm(): Promise<void> {
    this.isArmed = false;
    this.singleShotActive = false;
    this.usingOfflineStandby = false;
    this.pausedByTts = false;
    this.pausedByVisibility = false;
    this.conversationTurn = 0;
    this.conversationDeadlineAt = 0;
    this.speechStatus = 'off';
    this.speechActiveFlag = false;

    this.clearAllTimers();
    this.stopRecognitionInstance('Engine disarmed');

    if (this.transferRecognizer?.isListening()) {
      await this.transferRecognizer.stopListening().catch(() => {});
    }

    this.releaseMicAudioPipeline();

    this.lastVadProb = 0;
    this.lastIrinaScore = 0;
    this.liveTranscript = '';
    if (this.lifecycleState !== 'IDLE') {
      this.transitionState('IDLE', 'Assistant stopped cleanly');
    }
    this.emitTelemetry(null);
  }

  /**
   * Deterministic lifecycle hooks called by App.tsx around command execution & TTS Utterance end!
   */
  notifyWakeGreetingFinished() {
    if (this.wakeGreetingSafetyTimerId) {
      window.clearTimeout(this.wakeGreetingSafetyTimerId);
      this.wakeGreetingSafetyTimerId = null;
    }
    if (!this.isArmed && !this.singleShotActive) return;
    if (this.lifecycleState === 'WAKE_DETECTED') {
      this.enterListeningTurn(false, 'Wake greeting finished -> LISTENING');
    }
  }

  notifyProcessingStarted() {
    if (!this.isArmed && !this.singleShotActive) return;
    if (this.lifecycleState !== 'PROCESSING') {
      this.transitionState('PROCESSING', 'Executing recognized command');
      this.emitTelemetry(null);
    }
  }

  notifySpeakingStarted() {
    if (!this.isArmed && !this.singleShotActive) return;
    this.pausedByTts = true;
    this.speechStatus = 'paused';
    this.stopRecognitionInstance('Assistant speaking reply');
    this.transitionState('SPEAKING', 'TTS playback started');
    this.emitTelemetry(null);
  }

  notifySpeakingFinished(options?: { continueConversation?: boolean; stopAll?: boolean }) {
    this.pausedByTts = false;

    if (options?.stopAll) {
      this.disarm().catch(() => {});
      return;
    }

    if (!this.isArmed && !this.singleShotActive) {
      this.transitionState('IDLE', 'Speech ended while idle');
      this.emitTelemetry(null);
      return;
    }

    if (this.pausedByVisibility) {
      this.prePauseState =
        this.continuousConversationEnabled && options?.continueConversation !== false
          ? 'LISTENING_AGAIN'
          : 'STANDBY';
      return;
    }

    const wantFollowUp =
      this.continuousConversationEnabled && options?.continueConversation !== false;

    if (wantFollowUp) {
      this.conversationTurn += 1;
      // Short 180ms speaker-echo decay before reopening microphone in LISTENING_AGAIN
      window.setTimeout(() => {
        if ((this.isArmed || this.singleShotActive) && !isIrinaSpeaking() && !this.pausedByVisibility) {
          this.enterListeningTurn(true, `TTS finished -> auto-listening turn #${this.conversationTurn}`);
        }
      }, 180);
      return;
    }

    // End of conversation -> back to STANDBY (hands-free) or IDLE (tap-only)
    if (this.singleShotActive || this.listeningMode === 'tap-only') {
      this.disarm().catch(() => {});
    } else {
      this.enterStandby('Conversation turn completed -> STANDBY');
    }
  }

  private clearCommandTimers() {
    if (this.commandTimeoutId) {
      window.clearTimeout(this.commandTimeoutId);
      this.commandTimeoutId = null;
    }
    if (this.wakeDebounceTimerId) {
      window.clearTimeout(this.wakeDebounceTimerId);
      this.wakeDebounceTimerId = null;
    }
    if (this.commandSilenceTimerId) {
      window.clearTimeout(this.commandSilenceTimerId);
      this.commandSilenceTimerId = null;
    }
    if (this.wakeGreetingSafetyTimerId) {
      window.clearTimeout(this.wakeGreetingSafetyTimerId);
      this.wakeGreetingSafetyTimerId = null;
    }
  }

  private clearAllTimers() {
    this.clearCommandTimers();
    if (this.restartTimerId) {
      window.clearTimeout(this.restartTimerId);
      this.restartTimerId = null;
    }
    if (this.pulseWaveTimerId) {
      window.clearInterval(this.pulseWaveTimerId);
      this.pulseWaveTimerId = null;
    }
  }

  private releaseMicAudioPipeline() {
    if (this.processorNode) {
      this.processorNode.disconnect();
      this.processorNode.onaudioprocess = null;
      this.processorNode = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  private async startLocalVadFallbackStream() {
    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      this.startVadAudioLoop();
    } catch {
      this.startSpeechDrivenWaveformPulse();
    }
  }

  private startSpeechDrivenWaveformPulse() {
    if (this.pulseWaveTimerId) window.clearInterval(this.pulseWaveTimerId);
    let phaseAngle = 0;
    this.pulseWaveTimerId = window.setInterval(() => {
      if (!this.isArmed && !this.singleShotActive) return;
      phaseAngle += 0.35;
      const activeAudio =
        this.speechActiveFlag ||
        this.lifecycleState === 'LISTENING' ||
        this.lifecycleState === 'LISTENING_AGAIN';
      const amp = activeAudio ? (this.speechActiveFlag ? 0.36 : 0.14) : 0.03;
      const wave = new Float32Array(128);
      for (let i = 0; i < 128; i++) {
        wave[i] =
          Math.sin(i * 0.25 + phaseAngle) * amp * (0.5 + 0.5 * Math.cos(i * 0.08 - phaseAngle));
      }
      this.lastVadProb = this.speechActiveFlag ? 0.86 : activeAudio ? 0.2 : 0.05;
      this.emitTelemetry(wave);
    }, 120);
  }

  triggerManualCommandMode() {
    stopSpeaking();
    if (this.listeningMode === 'tap-only' || !this.isArmed) {
      this.startSingleCommandCapture().catch(() => {});
      return;
    }
    this.enterWakeDetectedState('phonetic');
  }

  private startVadAudioLoop() {
    if (!this.micStream) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.audioCtx = new AudioCtx();
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    const nativeRate = this.audioCtx.sampleRate;

    this.vadSampleAccum = [];
    this.vadState = new Float32Array(2 * 1 * 128);

    this.sourceNode = this.audioCtx.createMediaStreamSource(this.micStream);
    this.processorNode = this.audioCtx.createScriptProcessor(2048, 1, 1);

    this.processorNode.onaudioprocess = (ev) => {
      if (!this.isArmed) return;
      const input = ev.inputBuffer.getChannelData(0);
      const downsampled = this.downsampleLinear(input, nativeRate, 16000);

      let sumSq = 0;
      for (let i = 0; i < downsampled.length; i++) {
        sumSq += downsampled[i] * downsampled[i];
        this.vadSampleAccum.push(downsampled[i]);
      }
      const rms = Math.sqrt(sumSq / Math.max(1, downsampled.length));

      if (this.vadSession && this.vadSampleAccum.length >= 512) {
        const chunk = new Float32Array(this.vadSampleAccum.splice(0, 512));
        this.vadQueue = this.vadQueue.then(async () => {
          if (!this.isArmed || !this.vadSession) return;
          const res = await this.vadSession.run({
            input: new ort.Tensor('float32', chunk, [1, 512]),
            state: new ort.Tensor('float32', this.vadState, [2, 1, 128]),
            sr: new ort.Tensor('int64', BigInt64Array.from([16000n]), [1]),
          });
          this.lastVadProb = (res.output.data as Float32Array)[0] ?? 0;
          this.vadState = new Float32Array(res.stateN.data as Float32Array);
          this.emitTelemetry(chunk);
        });
      } else {
        if (this.vadSampleAccum.length > 2048) {
          this.vadSampleAccum.splice(0, this.vadSampleAccum.length - 1024);
        }
        this.lastVadProb = Math.min(1, rms * 12);
        this.emitTelemetry(downsampled);
      }
    };

    const silentGain = this.audioCtx.createGain();
    silentGain.gain.value = 0;
    this.sourceNode.connect(this.processorNode);
    this.processorNode.connect(silentGain);
    silentGain.connect(this.audioCtx.destination);
  }

  private async startCustomTfjsListener() {
    if (!this.transferRecognizer || !this.hasCustomModel) return;
    if (this.transferRecognizer.isListening()) return;

    // Ensure SpeechRecognition is stopped before claiming mic for offline TF.js listener
    this.stopRecognitionInstance('Switching to offline TF.js wake listener');

    const labels = this.transferRecognizer.wordLabels();
    const irinaIdx = labels.indexOf(IRINA_LABEL);
    if (irinaIdx === -1) return;

    await this.transferRecognizer.listen(
      async (result) => {
        if (!this.isArmed || isIrinaSpeaking() || this.lifecycleState !== 'STANDBY') return;
        const scores = result.scores as Float32Array;
        const score = scores[irinaIdx] ?? 0;
        this.lastIrinaScore = score;
        this.speechActiveFlag = score > 0.35;
        this.emitTelemetry(null);

        if (score >= this.customThreshold) {
          await this.transferRecognizer?.stopListening().catch(() => {});
          window.setTimeout(() => {
            if (this.isArmed && this.lifecycleState === 'STANDBY') {
              this.enterWakeDetectedState('offline-tfjs');
            }
          }, 120);
        }
      },
      {
        probabilityThreshold: 0.15,
        overlapFactor: 0.5,
        invokeCallbackOnNoiseAndUnknown: true,
      }
    );
  }

  private stopRecognitionInstance(reason?: string) {
    if (this.restartTimerId) {
      window.clearTimeout(this.restartTimerId);
      this.restartTimerId = null;
    }
    this.recognitionStartLock = false;
    if (this.recognition) {
      this.intentionalStop = true;
      this.sessionGeneration += 1;
      const oldRec = this.recognition;
      this.recognition = null;
      try {
        oldRec.onstart = null;
        oldRec.onspeechstart = null;
        oldRec.onspeechend = null;
        oldRec.onresult = null;
        oldRec.onerror = null;
        oldRec.onend = null;
        oldRec.abort();
      } catch {
        // ignore
      }
      if (reason) {
        // Keep internal diagnostics crisp without spamming
        if (this.diagnostics[0]?.reason !== reason) {
          this.addDiagnostic(this.lifecycleState, this.lifecycleState, reason, 'info');
        }
      }
    }
  }

  private async enterStandby(reason: string) {
    if (!this.isArmed || this.listeningMode === 'tap-only') {
      await this.disarm();
      return;
    }

    this.clearCommandTimers();
    this.conversationTurn = 0;
    this.conversationDeadlineAt = 0;
    this.liveTranscript = '';
    this.speechActiveFlag = false;
    this.transitionState('STANDBY', reason);

    const speechSupported = this.isSpeechRecognitionSupported();
    const canUseOfflineStandby = this.hasCustomModel && Boolean(this.transferRecognizer);

    if (canUseOfflineStandby) {
      this.usingOfflineStandby = true;
      this.speechStatus = speechSupported ? 'paused' : 'unsupported';
      this.stopRecognitionInstance();
      this.emitTelemetry(null);
      try {
        await this.startCustomTfjsListener();
        return;
      } catch {
        this.usingOfflineStandby = false;
        this.addDiagnostic(
          'STANDBY',
          'STANDBY',
          'Offline TF.js stream failed — falling back to SpeechRecognition standby',
          'warn'
        );
      }
    }

    this.usingOfflineStandby = false;
    if (speechSupported) {
      this.startSpeechRecognition(false);
    } else {
      this.speechStatus = 'unsupported';
      await this.startLocalVadFallbackStream();
    }
    this.emitTelemetry(null);
  }

  private enterWakeDetectedState(source: 'offline-tfjs' | 'phonetic') {
    const now = Date.now();
    if (now - this.lastWakeTime < 1200) return;
    this.lastWakeTime = now;

    this.clearCommandTimers();
    this.stopRecognitionInstance('Wake detected -> transitioning to WAKE_DETECTED');
    if (this.transferRecognizer?.isListening()) {
      this.transferRecognizer.stopListening().catch(() => {});
    }

    this.conversationTurn = 1;
    this.liveTranscript = '';
    this.transitionState('WAKE_DETECTED', `Wake word recognized (${source})`);
    this.emitTelemetry(null);

    // Notify App.tsx (App plays chime + optional "হ্যাঁ, বলুন। আমি এরিনা।" and calls notifyWakeGreetingFinished)
    this.onWakeDetectedCb?.(source);

    // Safety fallback in case host didn't trigger TTS greeting
    this.wakeGreetingSafetyTimerId = window.setTimeout(() => {
      if (this.lifecycleState === 'WAKE_DETECTED' && !isIrinaSpeaking()) {
        this.notifyWakeGreetingFinished();
      }
    }, 6500);
  }

  private resetConversationInactivityTimer() {
    if (this.commandTimeoutId) {
      window.clearTimeout(this.commandTimeoutId);
      this.commandTimeoutId = null;
    }

    this.conversationDeadlineAt = Date.now() + this.conversationTimeoutMs;
    this.commandTimeoutId = window.setTimeout(() => {
      const activeListening =
        this.lifecycleState === 'LISTENING' || this.lifecycleState === 'LISTENING_AGAIN';
      if (!activeListening) return;

      // Keep alive if the user is actively speaking right now
      if (this.speechActiveFlag) {
        this.addDiagnostic(
          this.lifecycleState,
          this.lifecycleState,
          'VAD detected active speech at timeout — extending listening window',
          'info'
        );
        this.resetConversationInactivityTimer();
        return;
      }

      if (this.singleShotActive || this.listeningMode === 'tap-only' || !this.isArmed) {
        this.addDiagnostic(
          this.lifecycleState,
          'IDLE',
          `Conversation inactivity timeout (${Math.round(this.conversationTimeoutMs / 1000)}s) -> mic off`,
          'info'
        );
        playStandbyChime();
        this.disarm().catch(() => {});
      } else {
        this.addDiagnostic(
          this.lifecycleState,
          'STANDBY',
          `Conversation inactivity timeout (${Math.round(this.conversationTimeoutMs / 1000)}s) -> STANDBY`,
          'info'
        );
        playStandbyChime();
        this.enterStandby('Inactivity timeout reached');
      }
    }, this.conversationTimeoutMs);
  }

  private enterListeningTurn(isFollowUp: boolean, reason: string) {
    if (!this.isArmed && !this.singleShotActive) return;
    if (this.pausedByVisibility || isIrinaSpeaking()) return;

    this.clearCommandTimers();
    this.liveTranscript = '';
    this.speechActiveFlag = false;
    this.transitionState(isFollowUp ? 'LISTENING_AGAIN' : 'LISTENING', reason);
    this.resetConversationInactivityTimer();

    if (this.isSpeechRecognitionSupported()) {
      // Fresh session clears any previous wake phrase from Chrome's buffer
      this.startSpeechRecognition(true);
    } else {
      this.speechStatus = 'unsupported';
    }
    this.emitTelemetry(null);
  }

  private startSpeechRecognition(isCommandMode: boolean) {
    if ((!this.isArmed && !this.singleShotActive) || this.fatalSpeechError) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (isIrinaSpeaking() || this.pausedByTts) return;
    if (this.recognitionStartLock) return;

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      this.speechStatus = 'unsupported';
      this.emitTelemetry(null);
      return;
    }

    this.stopRecognitionInstance();
    this.recognitionStartLock = true;
    const myGen = ++this.sessionGeneration;

    const rec = new SR();
    // Continuous=true prevents Android mic blink loops and supports natural phrasing
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = this.language;
    this.recognition = rec;
    this.intentionalStop = false;
    this.lastSpeechError = null;

    rec.onstart = () => {
      if (myGen !== this.sessionGeneration) return;
      this.recognitionStartLock = false;
      this.speechStatus = 'listening';
      this.emitTelemetry(null);
    };

    rec.onspeechstart = () => {
      if (myGen !== this.sessionGeneration) return;
      this.speechActiveFlag = true;
      if (this.lifecycleState === 'LISTENING' || this.lifecycleState === 'LISTENING_AGAIN') {
        this.resetConversationInactivityTimer();
      }
    };

    rec.onspeechend = () => {
      if (myGen !== this.sessionGeneration) return;
      this.speechActiveFlag = false;
    };

    rec.onresult = (event) => {
      if (myGen !== this.sessionGeneration) return;
      if (!this.isArmed && !this.singleShotActive) return;
      if (isIrinaSpeaking()) return;

      this.consecutiveHardwareErrors = 0;

      let deltaText = '';
      let latestFinalChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const txt = res[0]?.transcript ?? '';
        deltaText += ' ' + txt;
        if (res.isFinal) {
          latestFinalChunk += ' ' + txt;
        }
      }

      const display = deltaText.trim();
      if (!display) return;

      // Guard against replaying old transcripts from earlier in continuous buffer
      const recentWords = display.split(/\s+/).slice(-12).join(' ');
      this.liveTranscript = recentWords;
      this.speechActiveFlag = true;
      this.emitTelemetry(null);

      if (this.lifecycleState === 'STANDBY') {
        const wake = detectWakeWordInText(recentWords);
        if (wake.detected) {
          if (this.wakeDebounceTimerId) {
            window.clearTimeout(this.wakeDebounceTimerId);
            this.wakeDebounceTimerId = null;
          }

          if (latestFinalChunk.trim()) {
            const finalWake = detectWakeWordInText(latestFinalChunk.trim());
            const cmd = finalWake.detected ? finalWake.remainderCommand : wake.remainderCommand;
            if (cmd.length >= 2) {
              this.triggerInlineWakeAndCommand(cmd);
            } else {
              this.enterWakeDetectedState('phonetic');
            }
          } else {
            const capturedCmd = wake.remainderCommand;
            this.wakeDebounceTimerId = window.setTimeout(() => {
              if (!this.isArmed || this.lifecycleState !== 'STANDBY') return;
              if (capturedCmd.length >= 2) {
                this.triggerInlineWakeAndCommand(capturedCmd);
              } else {
                this.enterWakeDetectedState('phonetic');
              }
            }, 520);
          }
        }
      } else if (
        isCommandMode ||
        this.lifecycleState === 'LISTENING' ||
        this.lifecycleState === 'LISTENING_AGAIN'
      ) {
        // User is speaking inside active turn -> push inactivity timeout forward!
        this.resetConversationInactivityTimer();

        if (this.commandSilenceTimerId) {
          window.clearTimeout(this.commandSilenceTimerId);
          this.commandSilenceTimerId = null;
        }

        const wake = detectWakeWordInText(recentWords);
        const commandCandidate = (wake.detected ? wake.remainderCommand : recentWords).trim();

        if (latestFinalChunk.trim() && commandCandidate.length >= 2) {
          this.handleCapturedCommand(commandCandidate);
        } else if (commandCandidate.length >= 2) {
          // VAD pause detection: finalize turn after 1.15s of silence following partial words
          this.commandSilenceTimerId = window.setTimeout(() => {
            if (
              (this.isArmed || this.singleShotActive) &&
              (this.lifecycleState === 'LISTENING' || this.lifecycleState === 'LISTENING_AGAIN')
            ) {
              this.speechActiveFlag = false;
              this.handleCapturedCommand(commandCandidate);
            }
          }, 1150);
        }
      }
    };

    rec.onerror = (ev) => {
      if (myGen !== this.sessionGeneration) return;
      this.recognitionStartLock = false;
      const errCode = ev.error || 'unknown';
      this.lastSpeechError = errCode;

      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        this.fatalSpeechError = true;
        this.speechStatus = 'error';
        this.addDiagnostic(this.lifecycleState, 'IDLE', `Fatal permission error: ${errCode}`, 'error');
        this.onErrorCb?.(
          'ভয়েস রেকগনিশনের জন্য মাইক্রোফোন পারমিশন ব্লক করা আছে। অনুগ্রহ করে ব্রাউজার সেটিংস থেকে Microphone Allow করুন।'
        );
        this.disarm().catch(() => {});
        return;
      }

      if (errCode === 'no-speech' || errCode === 'aborted') {
        // Normal silence / intentional stop — NEVER treat ambient silence as a fatal crash
        return;
      }

      this.consecutiveHardwareErrors += 1;
      this.addDiagnostic(
        this.lifecycleState,
        this.lifecycleState,
        `Speech error (${errCode}) — recovery attempt #${this.consecutiveHardwareErrors}`,
        'warn'
      );

      if (errCode === 'audio-capture') {
        this.releaseMicAudioPipeline();
        this.speechStatus = 'error';
      }
    };

    rec.onend = () => {
      if (myGen !== this.sessionGeneration) return;
      this.recognitionStartLock = false;
      this.speechActiveFlag = false;

      // Ignore intentional aborts caused by state transitions (PROCESSING/SPEAKING/visibility)
      if (this.intentionalStop) {
        this.intentionalStop = false;
        return;
      }

      if (
        (!this.isArmed && !this.singleShotActive) ||
        this.fatalSpeechError ||
        this.pausedByTts ||
        this.pausedByVisibility
      ) {
        return;
      }

      // Never restart recognizer while executing or speaking
      if (
        this.lifecycleState === 'PROCESSING' ||
        this.lifecycleState === 'SPEAKING' ||
        this.lifecycleState === 'WAKE_DETECTED' ||
        this.lifecycleState === 'IDLE'
      ) {
        return;
      }

      // If offline TF.js standby is active, switch back cleanly without starting SpeechRecognition
      if (this.usingOfflineStandby && this.lifecycleState === 'STANDBY') {
        this.speechStatus = 'paused';
        this.emitTelemetry(null);
        this.startCustomTfjsListener().catch(() => {});
        return;
      }

      // Guard against genuine hardware/network failure storm (never triggered by normal 'no-speech')
      if (this.consecutiveHardwareErrors >= 8) {
        this.speechStatus = 'error';
        this.addDiagnostic(
          this.lifecycleState,
          'IDLE',
          'Too many consecutive hardware/network failures — paused safely',
          'error'
        );
        this.onErrorCb?.(
          'মাইক্রোফোন বা স্পিচ সার্ভিস বারবার বিচ্ছিন্ন হচ্ছে। মাইক্রোফোন অ্যাক্সেস চেক করে আবার চালু করুন।'
        );
        this.disarm().catch(() => {});
        return;
      }

      // Active conversation turn (LISTENING / LISTENING_AGAIN): restart if conversation window remains open
      if (this.lifecycleState === 'LISTENING' || this.lifecycleState === 'LISTENING_AGAIN') {
        if (Date.now() >= this.conversationDeadlineAt) {
          // Timeout already due -> drop cleanly to STANDBY or IDLE
          if (this.singleShotActive || this.listeningMode === 'tap-only') {
            this.disarm().catch(() => {});
          } else {
            this.enterStandby('Conversation turn ended on silence');
          }
          return;
        }
        this.restartTimerId = window.setTimeout(() => {
          if (
            (this.isArmed || this.singleShotActive) &&
            (this.lifecycleState === 'LISTENING' || this.lifecycleState === 'LISTENING_AGAIN') &&
            !this.pausedByTts &&
            !this.pausedByVisibility
          ) {
            this.startSpeechRecognition(true);
          }
        }, 320);
        return;
      }

      // STANDBY silent restart (no-speech simply refreshes gently without counting toward fatal errors)
      const isBenignEnd = !this.lastSpeechError || this.lastSpeechError === 'no-speech';
      const delayMs = isBenignEnd
        ? 450
        : Math.min(7500, 800 * Math.pow(1.6, Math.max(0, this.consecutiveHardwareErrors - 1)));

      this.restartTimerId = window.setTimeout(() => {
        if (
          this.isArmed &&
          this.lifecycleState === 'STANDBY' &&
          !this.pausedByTts &&
          !this.pausedByVisibility
        ) {
          this.startSpeechRecognition(false);
        }
      }, delayMs);
    };

    try {
      rec.start();
    } catch {
      this.recognitionStartLock = false;
      this.consecutiveHardwareErrors += 1;
      this.addDiagnostic(
        this.lifecycleState,
        this.lifecycleState,
        'SpeechRecognition.start() threw — scheduling safe retry',
        'warn'
      );
      if ((this.isArmed || this.singleShotActive) && this.consecutiveHardwareErrors < 8) {
        this.restartTimerId = window.setTimeout(() => {
          if ((this.isArmed || this.singleShotActive) && !this.pausedByTts && !this.pausedByVisibility) {
            this.startSpeechRecognition(isCommandMode);
          }
        }, 900);
      }
    }
  }

  private triggerInlineWakeAndCommand(cmd: string) {
    const now = Date.now();
    if (now - this.lastWakeTime < 1200) return;
    this.lastWakeTime = now;
    this.conversationTurn = 1;
    this.transitionState('WAKE_DETECTED', `Inline wake + command: "${cmd}"`);
    this.onWakeDetectedCb?.('phonetic', cmd);
    this.handleCapturedCommand(cmd);
  }

  private handleCapturedCommand(commandText: string) {
    const clean = commandText.trim();
    if (!clean) return;

    const now = Date.now();
    if (clean === this.lastProcessedCommand && now - this.lastProcessedAt < 1800) {
      return;
    }
    this.lastProcessedCommand = clean;
    this.lastProcessedAt = now;

    this.clearCommandTimers();
    this.speechStatus = 'paused';
    this.stopRecognitionInstance('Command captured -> pausing mic for PROCESSING');
    this.transitionState('PROCESSING', `Processing command: "${clean}"`);
    this.emitTelemetry(null);

    this.onCommandCapturedCb?.(clean);
  }

  // Training helpers for offline "ইরিনা" wake word
  async collectTrainerSample(label: typeof IRINA_LABEL | typeof NOISE_LABEL): Promise<number> {
    await this.initModels();
    if (!this.transferRecognizer) throw new Error('Trainer ready নয়');
    if (this.transferRecognizer.isListening()) {
      await this.transferRecognizer.stopListening();
    }
    await this.transferRecognizer.collectExample(label);
    const counts = this.transferRecognizer.countExamples();
    return counts[label] ?? 0;
  }

  getTrainerCounts(): Record<string, number> {
    if (!this.transferRecognizer) return {};
    try {
      return this.transferRecognizer.countExamples();
    } catch {
      return {};
    }
  }

  clearTrainerExamples() {
    this.transferRecognizer?.clearExamples();
  }

  async trainAndSaveIrinaModel(
    onEpoch?: (epoch: number, total: number, acc: number, loss: number) => void
  ): Promise<{ acc: number; loss: number }> {
    await this.initModels();
    if (!this.transferRecognizer) throw new Error('Trainer ready নয়');

    const epochs = 25;
    let finalAcc = 0;
    let finalLoss = 0;
    const counts = this.getTrainerCounts();
    const hasNoise = (counts[NOISE_LABEL] ?? 0) > 0;

    await this.transferRecognizer.train({
      epochs,
      augmentByMixingNoiseRatio: hasNoise ? 0.25 : undefined,
      callback: {
        onEpochEnd: async (epoch, logs) => {
          finalAcc = Number(logs?.acc ?? logs?.accuracy ?? 0);
          finalLoss = Number(logs?.loss ?? 0);
          onEpoch?.(epoch + 1, epochs, finalAcc, finalLoss);
        },
      },
    });

    await this.transferRecognizer.save(SAVED_IRINA_MODEL_URL);
    localStorage.setItem(SAVED_IRINA_LABELS_KEY, JSON.stringify(this.transferRecognizer.wordLabels()));
    this.hasCustomModel = true;
    this.emitTelemetry(null);

    return { acc: finalAcc, loss: finalLoss };
  }

  async clearSavedIrinaModel(): Promise<void> {
    localStorage.removeItem(SAVED_IRINA_LABELS_KEY);
    this.hasCustomModel = false;
    this.usingOfflineStandby = false;
    if (this.transferRecognizer?.isListening()) {
      await this.transferRecognizer.stopListening().catch(() => {});
    }
    this.emitTelemetry(null);
  }

  private emitTelemetry(waveform: Float32Array | null) {
    const remainingSec =
      this.lifecycleState === 'LISTENING' || this.lifecycleState === 'LISTENING_AGAIN'
        ? Math.max(0, Math.ceil((this.conversationDeadlineAt - Date.now()) / 1000))
        : 0;

    this.onTelemetryCb?.({
      phase: mapLifecycleToPhase(this.lifecycleState),
      lifecycleState: this.lifecycleState,
      speechStatus: this.speechStatus,
      vadProb: this.lastVadProb,
      irinaScore: this.lastIrinaScore,
      waveform,
      liveTranscript: this.liveTranscript,
      hasCustomIrinaModel: this.hasCustomModel,
      speechRecognitionSupported: this.isSpeechRecognitionSupported(),
      usingOfflineWakeStandby: this.usingOfflineStandby,
      conversationTurn: this.conversationTurn,
      conversationRemainingSec: remainingSec,
      continuousConversationEnabled: this.continuousConversationEnabled,
      conversationTimeoutMs: this.conversationTimeoutMs,
      diagnostics: this.diagnostics,
    });
  }

  private downsampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
    if (fromRate === toRate) return input;
    const ratio = fromRate / toRate;
    const outLength = Math.floor(input.length / ratio);
    const out = new Float32Array(outLength);
    for (let i = 0; i < outLength; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = input[idx] ?? 0;
      const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
      out[i] = s0 + (s1 - s0) * frac;
    }
    return out;
  }
}
