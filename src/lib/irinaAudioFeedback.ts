import {
  VoicePreferences,
  detectSentenceLanguage,
  loadVoicePreferences,
  saveVoicePreferences,
  selectBestSystemVoice,
  splitIntoNaturalSentences,
  stopNeuralTtsPlayback,
  synthesizeAndPlayNeuralSentence,
} from './tts/neuralTtsEngine';

let feedbackCtx: AudioContext | null = null;
let currentlySpeaking = false;
let activeUtteranceToken = 0;
let speakingSafetyTimer: number | null = null;
let speakingListeners: Array<(speaking: boolean) => void> = [];
let activeVoicePrefs: VoicePreferences | null = null;

export function getActiveVoicePreferences(): VoicePreferences {
  if (!activeVoicePrefs) {
    activeVoicePrefs = loadVoicePreferences();
  }
  return activeVoicePrefs;
}

export function setActiveVoicePreferences(next: VoicePreferences): VoicePreferences {
  activeVoicePrefs = saveVoicePreferences(next);
  return activeVoicePrefs;
}

export function onSpeakingChange(cb: (speaking: boolean) => void): () => void {
  speakingListeners.push(cb);
  return () => {
    speakingListeners = speakingListeners.filter((item) => item !== cb);
  };
}

export function isIrinaSpeaking(): boolean {
  return currentlySpeaking;
}

function setSpeaking(val: boolean) {
  if (currentlySpeaking === val) return;
  currentlySpeaking = val;
  speakingListeners.forEach((cb) => cb(val));
}

export function stopSpeaking() {
  activeUtteranceToken += 1;
  if (speakingSafetyTimer !== null) {
    window.clearTimeout(speakingSafetyTimer);
    speakingSafetyTimer = null;
  }
  stopNeuralTtsPlayback();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  setSpeaking(false);
}

function getFeedbackAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!feedbackCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    feedbackCtx = new Ctx();
  }
  if (feedbackCtx.state === 'suspended') {
    feedbackCtx.resume().catch(() => {});
  }
  return feedbackCtx;
}

/**
 * Unlocks AudioContext and SpeechSynthesis on mobile browsers inside a direct user tap.
 */
export function unlockMobileAudio() {
  const ctx = getFeedbackAudioCtx();
  if (ctx) {
    try {
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.getVoices();
    } catch {
      // ignore
    }
  }
}

export function playToneSequence(notes: Array<{ freq: number; duration: number; delay: number }>) {
  const ctx = getFeedbackAudioCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  for (const n of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(n.freq, now + n.delay);

    gain.gain.setValueAtTime(0.001, now + n.delay);
    gain.gain.exponentialRampToValueAtTime(0.16, now + n.delay + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + n.delay + n.duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + n.delay);
    osc.stop(now + n.delay + n.duration + 0.02);
  }
}

export function playWakeChime() {
  playToneSequence([
    { freq: 587.33, duration: 0.11, delay: 0 },
    { freq: 880, duration: 0.16, delay: 0.09 },
    { freq: 1174.66, duration: 0.2, delay: 0.19 },
  ]);
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate([40, 30, 50]);
  }
}

export function playSuccessChime() {
  playToneSequence([
    { freq: 523.25, duration: 0.09, delay: 0 },
    { freq: 659.25, duration: 0.09, delay: 0.07 },
    { freq: 783.99, duration: 0.15, delay: 0.14 },
  ]);
}

export function playStandbyChime() {
  playToneSequence([
    { freq: 659.25, duration: 0.08, delay: 0 },
    { freq: 440, duration: 0.12, delay: 0.07 },
  ]);
}

export function playAlarmRing() {
  playToneSequence([
    { freq: 880, duration: 0.18, delay: 0 },
    { freq: 880, duration: 0.18, delay: 0.25 },
    { freq: 1046.5, duration: 0.28, delay: 0.5 },
  ]);
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate([200, 100, 200, 100, 250]);
  }
}

function speakSentenceViaWebSpeech(
  sentence: string,
  targetPrefix: 'bn' | 'en' | 'hi',
  prefs: VoicePreferences,
  fallbackLang: string
): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }

    try {
      const utter = new SpeechSynthesisUtterance(sentence);
      const bestVoice = selectBestSystemVoice(targetPrefix, prefs);
      const allVoices = window.speechSynthesis.getVoices();
      const matchedVoice =
        bestVoice ||
        allVoices.find((v) => v.lang.toLowerCase().startsWith(fallbackLang.slice(0, 2).toLowerCase())) ||
        allVoices.find((v) => v.lang.toLowerCase().startsWith('en'));

      if (matchedVoice) {
        utter.voice = matchedVoice;
        utter.lang = matchedVoice.lang;
      } else {
        utter.lang =
          targetPrefix === 'bn' ? 'bn-BD' : targetPrefix === 'hi' ? 'hi-IN' : 'en-US';
      }
      utter.rate = prefs.rate;
      utter.pitch = prefs.pitch;

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (speakingSafetyTimer !== null) {
          window.clearTimeout(speakingSafetyTimer);
          speakingSafetyTimer = null;
        }
        resolve();
      };

      utter.onend = finish;
      utter.onerror = finish;
      speakingSafetyTimer = window.setTimeout(
        finish,
        Math.min(12000, Math.max(2400, sentence.length * 125))
      );

      window.speechSynthesis.speak(utter);
    } catch {
      resolve();
    }
  });
}

export async function speakReply(text: string, enabled = true, lang = 'bn-BD'): Promise<void> {
  if (!enabled || !text || typeof window === 'undefined') {
    return;
  }

  const token = ++activeUtteranceToken;
  if (speakingSafetyTimer !== null) {
    window.clearTimeout(speakingSafetyTimer);
    speakingSafetyTimer = null;
  }
  stopNeuralTtsPlayback();
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }

  const prefs = getActiveVoicePreferences();
  const sentences = splitIntoNaturalSentences(text);
  if (sentences.length === 0) return;

  setSpeaking(true);

  try {
    for (let i = 0; i < sentences.length; i++) {
      if (token !== activeUtteranceToken) break;

      const sentence = sentences[i];
      const targetPrefix = detectSentenceLanguage(sentence, lang);
      let spokenViaNeural = false;

      if (prefs.mode === 'neural-onnx') {
        spokenViaNeural = await synthesizeAndPlayNeuralSentence(
          sentence,
          targetPrefix,
          prefs,
          () => token !== activeUtteranceToken
        );
      }

      if (!spokenViaNeural && token === activeUtteranceToken) {
        await speakSentenceViaWebSpeech(sentence, targetPrefix, prefs, lang);
      }

      // Natural pause between sentences unless interrupted or last sentence
      if (i < sentences.length - 1 && token === activeUtteranceToken) {
        await new Promise((r) => window.setTimeout(r, 135));
      }
    }

    if (token === activeUtteranceToken) {
      await new Promise((r) => window.setTimeout(r, 260));
    }
  } finally {
    if (token === activeUtteranceToken) {
      setSpeaking(false);
    }
  }
}

export async function acquireWakeLock(): Promise<WakeLockSentinel | null> {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
    return null;
  }
  try {
    return await navigator.wakeLock.request('screen');
  } catch {
    return null;
  }
}
