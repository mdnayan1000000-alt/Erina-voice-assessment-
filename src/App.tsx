import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AudioWaveform, Clock, Command, Home, Mic, Settings, WifiOff } from 'lucide-react';
import { useOnlineStatus } from './hooks/usePWA';
import {
  AiBrainMode,
  AnswerVerificationLevel,
  ConversationTurn,
  appendConversationTurns,
  clearConversationMemory,
  loadAiBrainMode,
  loadConversationMemory,
  saveAiBrainMode,
} from './lib/ai/hybridAiBrain';
import {
  acquireWakeLock,
  getActiveVoicePreferences,
  playAlarmRing,
  playSuccessChime,
  playWakeChime,
  setActiveVoicePreferences,
  speakReply,
  unlockMobileAudio,
} from './lib/irinaAudioFeedback';
import { applyContextAwareCorrection } from './lib/asr/smartCorrection';
import {
  CommandExecutionContext,
  CommandExecutionResult,
  CommandLogEntry,
  CustomCommandRule,
  IrinaContact,
  IrinaNote,
  IrinaTimer,
  PendingConfirmationAction,
  RichCardData,
  executeConfirmedAction,
  executeIrinaCommand,
  isConfirmationResponse,
} from './lib/irinaCommandEngine';
import { IrinaEngineTelemetry, IrinaWakeEngine, WakeListeningMode } from './lib/irinaWakeEngine';
import { VoicePreferences } from './lib/tts/neuralTtsEngine';
import { AssistantSessionOverlay } from './components/AssistantSessionOverlay';
import { IrinaCommandsTab } from './components/IrinaCommandsTab';
import { AssistantPermissionsState, IrinaHomeTab } from './components/IrinaHomeTab';
import { IrinaLedOverlay } from './components/IrinaLedOverlay';
import { IrinaNotesTimersTab } from './components/IrinaNotesTimersTab';
import { IrinaSettingsTrainTab } from './components/IrinaSettingsTrainTab';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SetupWizardModal } from './components/SetupWizardModal';

const VoiceRecognitionDashboard = lazy(() =>
  import('./components/VoiceRecognitionDashboard').then((m) => ({
    default: m.VoiceRecognitionDashboard,
  }))
);

type AppTab = 'home' | 'asr' | 'commands' | 'notes' | 'settings';

const STORAGE_KEYS = {
  autoArm: 'irina_auto_arm_v1',
  listeningMode: 'irina_listening_mode_v1',
  voiceReply: 'irina_voice_reply_v1',
  wakeGreeting: 'irina_wake_greeting_v1',
  continuousConversation: 'irina_continuous_conv_v1',
  conversationTimeoutMs: 'irina_conv_timeout_ms_v1',
  wakeLock: 'irina_wake_lock_v1',
  language: 'irina_lang_v1',
  threshold: 'irina_threshold_v1',
  contacts: 'irina_contacts_v1',
  notes: 'irina_notes_v1',
  rules: 'irina_custom_rules_v1',
  logs: 'irina_command_logs_v1',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const isOnline = useOnlineStatus();
  const engineRef = useRef<IrinaWakeEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new IrinaWakeEngine();
  }
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const torchTrackRef = useRef<MediaStreamTrack | null>(null);
  const ledTimerRef = useRef<number | null>(null);
  const firedTimersRef = useRef<Set<string>>(new Set());

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [telemetry, setTelemetry] = useState<IrinaEngineTelemetry>({
    phase: 'idle',
    lifecycleState: 'IDLE',
    speechStatus: 'off',
    vadProb: 0,
    irinaScore: 0,
    waveform: null,
    liveTranscript: '',
    hasCustomIrinaModel: false,
    speechRecognitionSupported: true,
    usingOfflineWakeStandby: false,
    conversationTurn: 0,
    conversationRemainingSec: 0,
    continuousConversationEnabled: true,
    conversationTimeoutMs: 12000,
    diagnostics: [],
  });

  const [listeningMode, setListeningMode] = useState<WakeListeningMode>(() =>
    localStorage.getItem(STORAGE_KEYS.listeningMode) === 'tap-only' ? 'tap-only' : 'hands-free'
  );
  const [ledBoostActive, setLedBoostActive] = useState(false);
  const [userCoords, setUserCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [permissions, setPermissions] = useState<AssistantPermissionsState>({
    mic: 'unknown',
    notifications:
      typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
    location: 'unknown',
    camera: 'unknown',
  });

  // Persistent settings & user data
  const [autoArm, setAutoArm] = useState<boolean>(() =>
    localStorage.getItem(STORAGE_KEYS.autoArm) === 'true'
  );
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState<boolean>(() =>
    localStorage.getItem(STORAGE_KEYS.voiceReply) !== 'false'
  );
  const [wakeGreetingEnabled, setWakeGreetingEnabled] = useState<boolean>(() =>
    localStorage.getItem(STORAGE_KEYS.wakeGreeting) !== 'false'
  );
  const [continuousConversationEnabled, setContinuousConversationEnabled] = useState<boolean>(() =>
    localStorage.getItem(STORAGE_KEYS.continuousConversation) !== 'false'
  );
  const [conversationTimeoutMs, setConversationTimeoutMs] = useState<number>(() =>
    Number(localStorage.getItem(STORAGE_KEYS.conversationTimeoutMs) || '12000')
  );
  const [wakeLockEnabled, setWakeLockEnabled] = useState<boolean>(() =>
    localStorage.getItem(STORAGE_KEYS.wakeLock) !== 'false'
  );
  const [language, setLanguage] = useState<string>(
    () => localStorage.getItem(STORAGE_KEYS.language) || 'bn-BD'
  );
  const [customThreshold, setCustomThreshold] = useState<number>(() =>
    Number(localStorage.getItem(STORAGE_KEYS.threshold) || '0.72')
  );

  const [contacts, setContacts] = useState<IrinaContact[]>(() =>
    loadJson<IrinaContact[]>(STORAGE_KEYS.contacts, [])
  );
  const [notes, setNotes] = useState<IrinaNote[]>(() =>
    loadJson<IrinaNote[]>(STORAGE_KEYS.notes, [])
  );
  const [customRules, setCustomRules] = useState<CustomCommandRule[]>(() =>
    loadJson<CustomCommandRule[]>(STORAGE_KEYS.rules, [])
  );
  const [logs, setLogs] = useState<CommandLogEntry[]>(() =>
    loadJson<CommandLogEntry[]>(STORAGE_KEYS.logs, [])
  );
  const [timers, setTimers] = useState<IrinaTimer[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [lastReply, setLastReply] = useState<string>('');
  const [lastAnswerMeta, setLastAnswerMeta] = useState<{
    verification?: AnswerVerificationLevel;
    engineUsed?: string;
  }>({});
  const [latestCard, setLatestCard] = useState<RichCardData | undefined>(undefined);
  const [torchOn, setTorchOn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [aiMode, setAiMode] = useState<AiBrainMode>(() => loadAiBrainMode());
  const [conversationMemory, setConversationMemory] = useState<ConversationTurn[]>(() =>
    loadConversationMemory()
  );
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmationAction | null>(null);
  const [voicePrefs, setVoicePrefs] = useState<VoicePreferences>(() =>
    getActiveVoicePreferences()
  );
  const [assistantOverlayOpen, setAssistantOverlayOpen] = useState(false);
  const [assistantInvocationLabel, setAssistantInvocationLabel] = useState(
    'System Assist Preview · Floating Session'
  );
  const [setupWizardOpen, setSetupWizardOpen] = useState(false);

  const triggerLedBoost = useCallback((durationMs = 5500) => {
    setLedBoostActive(true);
    if (ledTimerRef.current) {
      window.clearTimeout(ledTimerRef.current);
    }
    ledTimerRef.current = window.setTimeout(() => {
      setLedBoostActive(false);
    }, durationMs);
  }, []);

  const refreshPermissionStates = useCallback(async () => {
    const next: AssistantPermissionsState = {
      mic: 'unknown',
      notifications:
        typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
      location: 'unknown',
      camera: 'unknown',
    };

    if (navigator.permissions?.query) {
      const checks: Array<[keyof AssistantPermissionsState, PermissionName]> = [
        ['mic', 'microphone' as PermissionName],
        ['location', 'geolocation' as PermissionName],
        ['camera', 'camera' as PermissionName],
      ];
      await Promise.all(
        checks.map(async ([field, name]) => {
          try {
            const status = await navigator.permissions.query({ name });
            (next[field] as PermissionState) = status.state;
          } catch {
            // unsupported permission query
          }
        })
      );
    }

    setPermissions(next);
    return next;
  }, []);

  useEffect(() => {
    refreshPermissionStates();
  }, [refreshPermissionStates]);

  // Sync persistent state
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.voiceReply, String(voiceReplyEnabled));
  }, [voiceReplyEnabled]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.wakeGreeting, String(wakeGreetingEnabled));
  }, [wakeGreetingEnabled]);

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEYS.continuousConversation,
      String(continuousConversationEnabled)
    );
    engineRef.current?.setContinuousConversationEnabled(continuousConversationEnabled);
  }, [continuousConversationEnabled]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.conversationTimeoutMs, String(conversationTimeoutMs));
    engineRef.current?.setConversationTimeoutMs(conversationTimeoutMs);
  }, [conversationTimeoutMs]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.wakeLock, String(wakeLockEnabled));
  }, [wakeLockEnabled]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.language, language);
    engineRef.current?.setLanguage(language);
  }, [language]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.listeningMode, listeningMode);
    engineRef.current?.setListeningMode(listeningMode);
  }, [listeningMode]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.threshold, String(customThreshold));
    engineRef.current?.setCustomThreshold(customThreshold);
  }, [customThreshold]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.contacts, JSON.stringify(contacts));
  }, [contacts]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(notes));
  }, [notes]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.rules, JSON.stringify(customRules));
  }, [customRules]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.logs, JSON.stringify(logs));
  }, [logs]);

  // Pure timer tick without side effects inside React state updater (StrictMode-safe!)
  useEffect(() => {
    if (timers.length === 0) return;
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);

      const newlyExpired = timers.filter(
        (t) => t.endsAt <= current && !firedTimersRef.current.has(t.id)
      );
      if (newlyExpired.length > 0) {
        newlyExpired.forEach((t) => firedTimersRef.current.add(t.id));
        playAlarmRing();
        triggerLedBoost(5500);
        const msg = `${newlyExpired[0].label} শেষ হয়েছে!`;
        setLastReply(msg);
        speakReply(msg, voiceReplyEnabled, language);
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification('ইরিনা টাইমার', { body: msg, icon: '/pwa-192x192.png' });
          } catch {
            // ignore on restricted webview
          }
        }
        setTimers((prev) => prev.filter((t) => t.endsAt > current));
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [timers, voiceReplyEnabled, language, triggerLedBoost]);

  const toggleTorch = useCallback(async (on: boolean): Promise<boolean> => {
    try {
      if (!on) {
        if (torchTrackRef.current) {
          await torchTrackRef.current.applyConstraints({
            advanced: [{ torch: false } as MediaTrackConstraintSet],
          });
          torchTrackRef.current.stop();
          torchTrackRef.current = null;
        }
        setTorchOn(false);
        return true;
      }

      if (!navigator.mediaDevices?.getUserMedia) return false;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      const track = stream.getVideoTracks()[0];
      if (!track) return false;
      const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
      if (!caps.torch) {
        track.stop();
        return false;
      }
      await track.applyConstraints({
        advanced: [{ torch: true } as MediaTrackConstraintSet],
      });
      torchTrackRef.current = track;
      setTorchOn(true);
      setPermissions((prev) => ({ ...prev, camera: 'granted' }));
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleDisarm = useCallback(async () => {
    await engineRef.current?.disarm();
    setLedBoostActive(false);
    if (wakeLockRef.current) {
      await wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  }, []);

  const handleChangeAiMode = useCallback((mode: AiBrainMode) => {
    setAiMode(mode);
    saveAiBrainMode(mode);
  }, []);

  const handleUpdateVoicePrefs = useCallback((next: VoicePreferences) => {
    const saved = setActiveVoicePreferences(next);
    setVoicePrefs(saved);
  }, []);

  const handleClearMemoryNow = useCallback(() => {
    const cleared = clearConversationMemory();
    setConversationMemory(cleared);
  }, []);

  const buildCommandContext = useCallback(
    (): CommandExecutionContext => ({
      contacts,
      notes,
      customRules,
      userCoords,
      lastReply,
      aiMode,
      conversationMemory,
      isOnline,
      languageHint: language,
      addNote: (text) =>
        setNotes((prev) => [{ id: String(Date.now()), text, createdAt: Date.now() }, ...prev]),
      clearNotes: () => setNotes([]),
      addTimer: (label, seconds, kind) => {
        const now = Date.now();
        setNowMs(now);
        setTimers((prev) => [
          ...prev,
          { id: `${now}-${Math.random()}`, label, totalSec: seconds, endsAt: now + seconds * 1000, kind },
        ]);
      },
      clearTimers: () => setTimers([]),
      toggleTorch,
      stopListening: () => {
        handleDisarm().catch(() => {});
      },
      clearLogs: () => setLogs([]),
      clearConversationMemory: handleClearMemoryNow,
    }),
    [
      contacts,
      notes,
      customRules,
      userCoords,
      lastReply,
      aiMode,
      conversationMemory,
      isOnline,
      language,
      toggleTorch,
      handleDisarm,
      handleClearMemoryNow,
    ]
  );

  const finalizeCommandResult = useCallback(
    async (heardLabel: string, res: CommandExecutionResult) => {
      if (res.status === 'ok') {
        playSuccessChime();
      }
      setLastReply(res.reply);
      setLastAnswerMeta({ verification: res.verification, engineUsed: res.engineUsed });
      setLatestCard(res.card);
      setPendingConfirmation(res.pendingConfirmation ?? null);

      setLogs((prev) =>
        [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            heard: heardLabel,
            reply: res.reply,
            category: res.category,
            timestamp: Date.now(),
            status: res.status,
            verification: res.verification,
            engineUsed: res.engineUsed,
            card: res.card,
          },
          ...prev,
        ].slice(0, 60)
      );

      if (!res.pendingConfirmation) {
        setConversationMemory((prev) =>
          appendConversationTurns(prev, [
            { role: 'user', text: heardLabel, topic: res.resolvedTopic },
            {
              role: 'assistant',
              text: res.reply,
              topic: res.resolvedTopic,
              engineUsed: res.engineUsed,
              verification: res.verification,
            },
          ])
        );
      }

      // Deterministic SPEAKING -> LISTENING_AGAIN handoff via TTS utterance completion
      engineRef.current?.notifySpeakingStarted();
      try {
        await speakReply(res.reply, voiceReplyEnabled, language);
      } finally {
        engineRef.current?.notifySpeakingFinished({
          continueConversation: !res.endConversation && !res.stopAll,
          stopAll: res.stopAll,
        });
      }
    },
    [voiceReplyEnabled, language]
  );

  const handleConfirmPending = useCallback(
    async (approved: boolean) => {
      const action = pendingConfirmation;
      if (!action) return;
      unlockMobileAudio();
      setPendingConfirmation(null);
      engineRef.current?.notifyProcessingStarted();

      const res: CommandExecutionResult = approved
        ? executeConfirmedAction(action, buildCommandContext())
        : {
            reply: 'ঠিক আছে, অ্যাকশনটি বাতিল করা হয়েছে।',
            category: `${action.category} (বাতিল)`,
            status: 'info',
          };

      await finalizeCommandResult(approved ? 'হ্যাঁ (নিশ্চিতকরণ)' : 'না (বাতিল)', res);
    },
    [pendingConfirmation, buildCommandContext, finalizeCommandResult]
  );

  const handleRunCommand = useCallback(
    async (commandText: string) => {
      triggerLedBoost(5500);
      engineRef.current?.notifyProcessingStarted();

      const corrected = applyContextAwareCorrection({
        rawText: commandText,
        confidence: 0.85,
        contacts,
        enabled: true,
      }).correctedText;

      const ctx = buildCommandContext();

      // Check active sensitive action confirmation gate first
      if (pendingConfirmation) {
        const decision = isConfirmationResponse(corrected);
        if (decision === 'yes') {
          const res = executeConfirmedAction(pendingConfirmation, ctx);
          await finalizeCommandResult(commandText, res);
          return;
        }
        if (decision === 'no') {
          await finalizeCommandResult(commandText, {
            reply: 'ঠিক আছে, অনুরোধটি বাতিল করা হয়েছে।',
            category: `${pendingConfirmation.category} (বাতিল)`,
            status: 'info',
          });
          return;
        }
        // User spoke a fresh unrelated command — cancel pending confirmation automatically and proceed
        setPendingConfirmation(null);
      }

      const res = await executeIrinaCommand(corrected, ctx);
      await finalizeCommandResult(commandText, res);
    },
    [
      contacts,
      pendingConfirmation,
      buildCommandContext,
      finalizeCommandResult,
      triggerLedBoost,
    ]
  );

  // Wire IrinaWakeEngine callbacks
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    engine.setLanguage(language);
    engine.setCustomThreshold(customThreshold);
    engine.setListeningMode(listeningMode);
    engine.setContinuousConversationEnabled(continuousConversationEnabled);
    engine.setConversationTimeoutMs(conversationTimeoutMs);
    engine.setCallbacks({
      onTelemetry: (t) => setTelemetry(t),
      onWakeDetected: async (_source, inlineCommand) => {
        playWakeChime();
        triggerLedBoost(8000);
        if (!inlineCommand) {
          const greeting = language.startsWith('en')
            ? 'Yes, how can I help?'
            : language.startsWith('hi')
              ? 'हाँ, बोलिए। मैं इरिना हूँ।'
              : 'হ্যাঁ, বলুন। আমি এরিনা।';
          setLastReply(greeting);
          setLatestCard(undefined);
          if (wakeGreetingEnabled && voiceReplyEnabled) {
            await speakReply(greeting, true, language);
          } else {
            await new Promise((r) => window.setTimeout(r, 220));
          }
          engineRef.current?.notifyWakeGreetingFinished();
        }
      },
      onCommandCaptured: (cmd) => {
        handleRunCommand(cmd);
      },
      onError: (msg) => setErrorMsg(msg),
    });
  }, [
    handleRunCommand,
    language,
    customThreshold,
    listeningMode,
    continuousConversationEnabled,
    conversationTimeoutMs,
    wakeGreetingEnabled,
    voiceReplyEnabled,
    triggerLedBoost,
  ]);

  const handleGrantAllAndArm = useCallback(async () => {
    setErrorMsg(null);
    unlockMobileAudio();

    try {
      if (listeningMode === 'tap-only') {
        await engineRef.current?.startSingleCommandCapture();
      } else {
        await engineRef.current?.arm();
      }
      localStorage.setItem(STORAGE_KEYS.autoArm, 'true');
      setAutoArm(true);
      setPermissions((prev) => ({ ...prev, mic: 'granted' }));

      if (wakeLockEnabled && listeningMode === 'hands-free') {
        wakeLockRef.current = await acquireWakeLock();
      }

      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission()
          .then((res) => setPermissions((prev) => ({ ...prev, notifications: res })))
          .catch(() => {});
      }

      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setUserCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
            setPermissions((prev) => ({ ...prev, location: 'granted' }));
          },
          () => refreshPermissionStates(),
          { timeout: 6000 }
        );
      }

      refreshPermissionStates();
    } catch (err) {
      refreshPermissionStates();
      setErrorMsg(
        err instanceof Error ? err.message : 'মাইক্রোফোন পারমিশন চালু করা যায়নি।'
      );
    }
  }, [listeningMode, wakeLockEnabled, refreshPermissionStates]);

  const handleChangeListeningMode = useCallback(
    async (mode: WakeListeningMode) => {
      setErrorMsg(null);
      setListeningMode(mode);
      localStorage.setItem(STORAGE_KEYS.listeningMode, mode);
      engineRef.current?.setListeningMode(mode);

      if (mode === 'tap-only') {
        await handleDisarm();
      } else if (permissions.mic === 'granted') {
        await engineRef.current?.arm().catch(() => {});
      }
    },
    [handleDisarm, permissions.mic]
  );

  const handleRequestSinglePermission = useCallback(
    async (kind: 'mic' | 'notifications' | 'location' | 'camera') => {
      setErrorMsg(null);
      unlockMobileAudio();

      if (kind === 'mic') {
        await handleGrantAllAndArm();
        return;
      }

      if (kind === 'notifications' && typeof Notification !== 'undefined') {
        try {
          const res = await Notification.requestPermission();
          setPermissions((prev) => ({ ...prev, notifications: res }));
        } catch {
          // ignore
        }
        return;
      }

      if (kind === 'location' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setUserCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
            setPermissions((prev) => ({ ...prev, location: 'granted' }));
          },
          () => refreshPermissionStates(),
          { timeout: 6000 }
        );
        return;
      }

      if (kind === 'camera' && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment' },
          });
          stream.getTracks().forEach((t) => t.stop());
          setPermissions((prev) => ({ ...prev, camera: 'granted' }));
        } catch {
          refreshPermissionStates();
        }
      }
    },
    [handleGrantAllAndArm, refreshPermissionStates]
  );

  // One-time permission auto-arm check on startup (only when hands-free mode is active)
  useEffect(() => {
    let cancelled = false;
    async function tryAutoArm() {
      const savedAutoArm = localStorage.getItem(STORAGE_KEYS.autoArm) === 'true';
      const savedMode = localStorage.getItem(STORAGE_KEYS.listeningMode);
      if (!savedAutoArm || savedMode === 'tap-only') return;

      try {
        if (navigator.permissions?.query) {
          const perm = await navigator.permissions.query({
            name: 'microphone' as PermissionName,
          });
          if (!cancelled && perm.state === 'granted') {
            await engineRef.current?.arm();
            if (wakeLockEnabled) {
              wakeLockRef.current = await acquireWakeLock();
            }
            refreshPermissionStates();
          }
        }
      } catch {
        // Requires 1 tap if permissions.query unsupported
      }
    }
    tryAutoArm();
    return () => {
      cancelled = true;
    };
  }, [wakeLockEnabled, refreshPermissionStates]);

  useEffect(() => {
    return () => {
      engineRef.current?.destroy();
      wakeLockRef.current?.release().catch(() => {});
      torchTrackRef.current?.stop();
      if (ledTimerRef.current) window.clearTimeout(ledTimerRef.current);
    };
  }, []);

  const handleToggleAutoArm = (val: boolean) => {
    setAutoArm(val);
    localStorage.setItem(STORAGE_KEYS.autoArm, String(val));
  };

  const handleToggleWakeLock = async (val: boolean) => {
    setWakeLockEnabled(val);
    if (!val && wakeLockRef.current) {
      await wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    } else if (val && telemetry.phase !== 'idle') {
      wakeLockRef.current = await acquireWakeLock();
    }
  };

  const handlePreviewLed = () => {
    unlockMobileAudio();
    playWakeChime();
    triggerLedBoost(5000);
    const msg = 'হেই ইরিনা অ্যাক্টিভ — LED অ্যানিমেশন চালু হয়েছে!';
    setLastReply(msg);
    setLatestCard(undefined);
    speakReply(msg, voiceReplyEnabled, language);
  };

  const handleOpenAssistantOverlay = useCallback(
    (invocationLabel: string) => {
      unlockMobileAudio();
      playWakeChime();
      triggerLedBoost(7000);
      setAssistantInvocationLabel(invocationLabel);
      setAssistantOverlayOpen(true);
      if (permissions.mic === 'granted') {
        engineRef.current?.triggerManualCommandMode();
      }
    },
    [permissions.mic, triggerLedBoost]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.altKey && e.key.toLowerCase() === 'e') || ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'a')) {
        e.preventDefault();
        handleOpenAssistantOverlay('Keyboard Assist Shortcut (Alt+E)');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleOpenAssistantOverlay]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col pb-16 md:pb-0">
      <IrinaLedOverlay
        phase={telemetry.phase}
        ledBoostActive={ledBoostActive}
        vadProb={telemetry.vadProb}
      />

      {/* Compact Sticky Top Bar (48px mobile / 64px desktop) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-12 md:h-16 flex items-center justify-between gap-8">
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('home');
            }}
            className="text-base md:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            ইরিনা অ্যাসিস্ট্যান্ট
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'home'
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              ভয়েস হোম
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('asr')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'asr'
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              ভয়েস ল্যাব
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('commands')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'commands'
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              কমান্ড ও কন্টাক্টস
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('notes')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'notes'
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              নোট ও টাইমার
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'settings'
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              ট্রেইন ও সেটিংস
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            {telemetry.phase === 'idle' ? (
              <button
                type="button"
                onClick={handleGrantAllAndArm}
                className="inline-flex items-center gap-1.5 min-h-[36px] md:min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>চালু করুন</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleDisarm}
                className="inline-flex items-center gap-1.5 min-h-[36px] md:min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <span>বন্ধ করুন</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-5">
        {!isOnline && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              অফলাইন মোড সক্রিয় — লোকাল ইরিনা Wake Word মডেল, নোটস, টাইমার ও ক্যালকুলেটর কাজ করছে।
            </span>
          </div>
        )}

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

        {activeTab === 'home' && (
          <IrinaHomeTab
            phase={telemetry.phase}
            lifecycleState={telemetry.lifecycleState}
            speechStatus={telemetry.speechStatus}
            listeningMode={listeningMode}
            onChangeListeningMode={handleChangeListeningMode}
            usingOfflineWakeStandby={telemetry.usingOfflineWakeStandby}
            ledBoostActive={ledBoostActive}
            vadProb={telemetry.vadProb}
            irinaScore={telemetry.irinaScore}
            waveform={telemetry.waveform}
            liveTranscript={telemetry.liveTranscript}
            lastReply={lastReply}
            lastAnswerMeta={lastAnswerMeta}
            latestCard={latestCard}
            pendingConfirmation={pendingConfirmation}
            onResolvePendingConfirmation={handleConfirmPending}
            aiMode={aiMode}
            onChangeAiMode={handleChangeAiMode}
            conversationMemoryCount={conversationMemory.length}
            onClearConversationMemory={handleClearMemoryNow}
            language={language}
            onChangeLanguage={setLanguage}
            hasCustomIrinaModel={telemetry.hasCustomIrinaModel}
            speechSupported={telemetry.speechRecognitionSupported}
            torchOn={torchOn}
            permissions={permissions}
            timers={timers}
            nowMs={nowMs}
            logs={logs}
            conversationTurn={telemetry.conversationTurn}
            conversationRemainingSec={telemetry.conversationRemainingSec}
            continuousConversationEnabled={continuousConversationEnabled}
            onToggleContinuousConversation={setContinuousConversationEnabled}
            conversationTimeoutMs={conversationTimeoutMs}
            onChangeConversationTimeoutMs={setConversationTimeoutMs}
            diagnostics={telemetry.diagnostics}
            onClearDiagnostics={() => engineRef.current?.clearDiagnostics()}
            onGrantAllAndArm={handleGrantAllAndArm}
            onRequestSinglePermission={handleRequestSinglePermission}
            onDisarm={handleDisarm}
            onManualWake={() => {
              unlockMobileAudio();
              triggerLedBoost(6000);
              engineRef.current?.triggerManualCommandMode();
            }}
            onPreviewLed={handlePreviewLed}
            onRunTextCommand={(cmd) => {
              unlockMobileAudio();
              handleRunCommand(cmd);
            }}
            onCancelTimer={(id) => setTimers((prev) => prev.filter((t) => t.id !== id))}
            onClearLogs={() => setLogs([])}
            onOpenAssistantOverlay={handleOpenAssistantOverlay}
            onOpenSetupWizard={() => setSetupWizardOpen(true)}
          />
        )}

        {activeTab === 'asr' && (
          <Suspense
            fallback={
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
                ভয়েস রিকগনিশন সিস্টেম ও WASM মডিউল লোড হচ্ছে...
              </div>
            }
          >
            <VoiceRecognitionDashboard
              contacts={contacts}
              ensureAssistantMicStopped={handleDisarm}
              onSendTranscriptToAssistant={(txt) => {
                unlockMobileAudio();
                setActiveTab('home');
                handleRunCommand(txt);
              }}
            />
          </Suspense>
        )}

        {activeTab === 'commands' && (
          <IrinaCommandsTab
            contacts={contacts}
            onAddContact={(name, phone) =>
              setContacts((prev) => [{ id: String(Date.now()), name, phone }, ...prev])
            }
            onRemoveContact={(id) => setContacts((prev) => prev.filter((c) => c.id !== id))}
            customRules={customRules}
            onAddRule={(phrase, actionType, payload) =>
              setCustomRules((prev) => [
                { id: String(Date.now()), phrase, actionType, payload },
                ...prev,
              ])
            }
            onRemoveRule={(id) => setCustomRules((prev) => prev.filter((r) => r.id !== id))}
            onTestCommand={(cmd) => {
              unlockMobileAudio();
              setActiveTab('home');
              handleRunCommand(cmd);
            }}
          />
        )}

        {activeTab === 'notes' && (
          <IrinaNotesTimersTab
            notes={notes}
            timers={timers}
            nowMs={nowMs}
            onAddNote={(text) =>
              setNotes((prev) => [{ id: String(Date.now()), text, createdAt: Date.now() }, ...prev])
            }
            onRemoveNote={(id) => setNotes((prev) => prev.filter((n) => n.id !== id))}
            onClearNotes={() => setNotes([])}
            onSpeakNotes={() => {
              unlockMobileAudio();
              const summary = notes
                .slice(0, 5)
                .map((n, i) => `${i + 1}. ${n.text}`)
                .join(' ');
              speakReply(summary, voiceReplyEnabled, language);
            }}
            onAddTimer={(label, seconds) => {
              const now = Date.now();
              setNowMs(now);
              setTimers((prev) => [
                ...prev,
                { id: String(now), label, totalSec: seconds, endsAt: now + seconds * 1000 },
              ]);
            }}
            onCancelTimer={(id) => setTimers((prev) => prev.filter((t) => t.id !== id))}
          />
        )}

        {activeTab === 'settings' && engineRef.current && (
          <IrinaSettingsTrainTab
            engine={engineRef.current}
            hasCustomModel={telemetry.hasCustomIrinaModel}
            autoArm={autoArm}
            onToggleAutoArm={handleToggleAutoArm}
            voiceReplyEnabled={voiceReplyEnabled}
            onToggleVoiceReply={setVoiceReplyEnabled}
            wakeGreetingEnabled={wakeGreetingEnabled}
            onToggleWakeGreeting={setWakeGreetingEnabled}
            continuousConversationEnabled={continuousConversationEnabled}
            onToggleContinuousConversation={setContinuousConversationEnabled}
            conversationTimeoutMs={conversationTimeoutMs}
            onChangeConversationTimeoutMs={setConversationTimeoutMs}
            wakeLockEnabled={wakeLockEnabled}
            onToggleWakeLock={handleToggleWakeLock}
            language={language}
            onChangeLanguage={setLanguage}
            customThreshold={customThreshold}
            onChangeThreshold={setCustomThreshold}
            voicePrefs={voicePrefs}
            onChangeVoicePrefs={handleUpdateVoicePrefs}
            aiMode={aiMode}
            onChangeAiMode={handleChangeAiMode}
            conversationMemoryCount={conversationMemory.length}
            onClearConversationMemory={handleClearMemoryNow}
            ensureMicFreeForTraining={handleDisarm}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Thumb Navigation (52px height to stay <= 15% total sticky height) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 h-[52px]"
      >
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'home' ? 'text-teal-700 font-semibold' : 'text-slate-500'
          }`}
        >
          <Home className="w-5 h-5" />
          <span className="text-[10px] leading-tight mt-0.5 whitespace-nowrap">হোম</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('asr')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'asr' ? 'text-teal-700 font-semibold' : 'text-slate-500'
          }`}
        >
          <AudioWaveform className="w-5 h-5" />
          <span className="text-[10px] leading-tight mt-0.5 whitespace-nowrap">ভয়েস ল্যাব</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('commands')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'commands' ? 'text-teal-700 font-semibold' : 'text-slate-500'
          }`}
        >
          <Command className="w-5 h-5" />
          <span className="text-[10px] leading-tight mt-0.5 whitespace-nowrap">কমান্ড</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('notes')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'notes' ? 'text-teal-700 font-semibold' : 'text-slate-500'
          }`}
        >
          <Clock className="w-5 h-5" />
          <span className="text-[10px] leading-tight mt-0.5 whitespace-nowrap">নোট</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'settings' ? 'text-teal-700 font-semibold' : 'text-slate-500'
          }`}
        >
          <Settings className="w-5 h-5" />
          <span className="text-[10px] leading-tight mt-0.5 whitespace-nowrap">সেটিংস</span>
        </button>
      </nav>

      <AssistantSessionOverlay
        open={assistantOverlayOpen}
        invocationLabel={assistantInvocationLabel}
        lifecycleState={telemetry.lifecycleState}
        vadProb={telemetry.vadProb}
        waveform={telemetry.waveform}
        liveTranscript={telemetry.liveTranscript}
        lastReply={lastReply}
        lastAnswerMeta={lastAnswerMeta}
        latestCard={latestCard}
        pendingConfirmation={pendingConfirmation}
        onResolvePendingConfirmation={handleConfirmPending}
        onTriggerVoiceCapture={() => {
          unlockMobileAudio();
          triggerLedBoost(6000);
          engineRef.current?.triggerManualCommandMode();
        }}
        onStopListeningAndClose={() => {
          handleDisarm().catch(() => {});
          setAssistantOverlayOpen(false);
        }}
        onRunTextCommand={(cmd) => {
          unlockMobileAudio();
          handleRunCommand(cmd);
        }}
      />

      <SetupWizardModal
        open={setupWizardOpen}
        onClose={() => setSetupWizardOpen(false)}
        permissions={permissions}
        onRequestSinglePermission={handleRequestSinglePermission}
        language={language}
        onChangeLanguage={setLanguage}
        voicePrefs={voicePrefs}
        onChangeVoicePrefs={handleUpdateVoicePrefs}
        listeningMode={listeningMode}
        onChangeListeningMode={handleChangeListeningMode}
      />
    </div>
  );
}
