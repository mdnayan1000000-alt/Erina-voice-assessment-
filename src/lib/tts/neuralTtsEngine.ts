import { env, pipeline } from '@huggingface/transformers';
import { ModelDownloadManager } from '../asr/modelDownloadManager';

export type TtsEngineMode = 'natural-streaming' | 'neural-onnx';
export type TtsLanguageCode = 'bn' | 'en' | 'hi';

export interface VoicePreferences {
  mode: TtsEngineMode;
  rate: number;
  pitch: number;
  preferredVoiceUriBn: string;
  preferredVoiceUriEn: string;
  preferredVoiceUriHi: string;
}

const VOICE_PREFS_STORAGE_KEY = 'irina_voice_prefs_v1';

export const DEFAULT_VOICE_PREFERENCES: VoicePreferences = {
  mode: 'natural-streaming',
  rate: 1.0,
  pitch: 1.03,
  preferredVoiceUriBn: '',
  preferredVoiceUriEn: '',
  preferredVoiceUriHi: '',
};

export function clampVoiceRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1.0;
  return Math.min(1.35, Math.max(0.75, Number(rate.toFixed(2))));
}

export function clampVoicePitch(pitch: number): number {
  if (!Number.isFinite(pitch)) return 1.03;
  return Math.min(1.2, Math.max(0.85, Number(pitch.toFixed(2))));
}

export function loadVoicePreferences(): VoicePreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_VOICE_PREFERENCES };
  try {
    const raw = localStorage.getItem(VOICE_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VOICE_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<VoicePreferences>;
    return {
      mode: parsed.mode === 'neural-onnx' ? 'neural-onnx' : 'natural-streaming',
      rate: clampVoiceRate(parsed.rate ?? 1.0),
      pitch: clampVoicePitch(parsed.pitch ?? 1.03),
      preferredVoiceUriBn:
        typeof parsed.preferredVoiceUriBn === 'string' ? parsed.preferredVoiceUriBn : '',
      preferredVoiceUriEn:
        typeof parsed.preferredVoiceUriEn === 'string' ? parsed.preferredVoiceUriEn : '',
      preferredVoiceUriHi:
        typeof parsed.preferredVoiceUriHi === 'string' ? parsed.preferredVoiceUriHi : '',
    };
  } catch {
    return { ...DEFAULT_VOICE_PREFERENCES };
  }
}

export function saveVoicePreferences(next: VoicePreferences): VoicePreferences {
  const sanitized: VoicePreferences = {
    mode: next.mode === 'neural-onnx' ? 'neural-onnx' : 'natural-streaming',
    rate: clampVoiceRate(next.rate),
    pitch: clampVoicePitch(next.pitch),
    preferredVoiceUriBn: next.preferredVoiceUriBn || '',
    preferredVoiceUriEn: next.preferredVoiceUriEn || '',
    preferredVoiceUriHi: next.preferredVoiceUriHi || '',
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(VOICE_PREFS_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // ignore quota error
    }
  }
  return sanitized;
}

export function detectSentenceLanguage(sentence: string, fallbackLang = 'bn-BD'): TtsLanguageCode {
  if (/[\u0980-\u09FF]/.test(sentence)) return 'bn';
  if (/[\u0900-\u097F]/.test(sentence)) return 'hi';
  if (fallbackLang.toLowerCase().startsWith('hi')) return 'hi';
  return 'en';
}

/**
 * Strict per-model language verification guard:
 * Never allow an English-only model to synthesize Bengali or Hindi text.
 */
export function canUseNeuralTtsModelForLang(
  modelId: 'mms-tts-bn-onnx' | 'mms-tts-eng-q8',
  lang: TtsLanguageCode
): { allowed: boolean; reason: string } {
  if (modelId === 'mms-tts-bn-onnx') {
    if (lang === 'bn') return { allowed: true, reason: 'Bengali Unicode matches naklitechie/mms-tts-bn-ONNX' };
    return { allowed: false, reason: 'mms-tts-bn-onnx only supports Bengali text.' };
  }
  if (modelId === 'mms-tts-eng-q8') {
    if (lang === 'en') return { allowed: true, reason: 'English text matches Xenova/mms-tts-eng' };
    return {
      allowed: false,
      reason: 'English-only model Xenova/mms-tts-eng cannot be used for Bengali or Hindi speech.',
    };
  }
  return { allowed: false, reason: 'Unsupported TTS model' };
}

/**
 * Splits long replies into natural spoken sentences for streaming TTS with gentle pauses.
 * Preserves decimal numbers (e.g. 3.14, ১.৫) and avoids awkward micro-fragments.
 */
export function splitIntoNaturalSentences(rawText: string): string[] {
  const normalized = rawText
    .replace(/\s*\n+\s*/g, '। ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return [];

  const chunks: string[] = [];
  let buf = '';

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    buf += ch;

    const isEndPunct = ch === '।' || ch === '?' || ch === '!' || ch === '.';
    if (!isEndPunct) continue;

    if (ch === '.') {
      const prev = i > 0 ? normalized[i - 1] : '';
      const next = i + 1 < normalized.length ? normalized[i + 1] : '';
      // Preserve decimals like 12.5 or acronyms like U.S.
      if (/\d/.test(prev) && /\d/.test(next)) continue;
      if (next && !/\s/.test(next)) continue;
    }

    const candidate = buf.trim();
    if (candidate.length > 0) {
      chunks.push(candidate);
      buf = '';
    }
  }

  if (buf.trim().length > 0) {
    chunks.push(buf.trim());
  }

  // Soft-split extra-long chunks at commas/colons (>165 chars) for natural breathing room
  const balanced: string[] = [];
  for (const chunk of chunks) {
    if (chunk.length <= 165) {
      balanced.push(chunk);
      continue;
    }
    const subParts = chunk.split(/(?<=[,;—:])\s+/);
    let current = '';
    for (const part of subParts) {
      if (!current) {
        current = part;
      } else if (current.length + 1 + part.length <= 155) {
        current += ' ' + part;
      } else {
        balanced.push(current);
        current = part;
      }
    }
    if (current) balanced.push(current);
  }

  // Merge tiny trailing punctuation artifacts
  const merged: string[] = [];
  for (const c of balanced) {
    if (merged.length > 0 && c.length < 4 && !/[\p{L}\p{N}]/u.test(c)) {
      merged[merged.length - 1] += c;
    } else {
      merged.push(c);
    }
  }
  return merged;
}

/**
 * Ranks SpeechSynthesis voices so Google/Microsoft Neural voices come first per language.
 */
export function listSystemVoicesForLanguage(langPrefix: TtsLanguageCode): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const all = window.speechSynthesis.getVoices();
  const filtered = all.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
  return filtered.sort((a, b) => scoreVoiceNaturalness(b) - scoreVoiceNaturalness(a));
}

function scoreVoiceNaturalness(v: SpeechSynthesisVoice): number {
  const name = v.name.toLowerCase();
  let score = 0;
  if (name.includes('natural') || name.includes('neural')) score += 40;
  if (name.includes('google')) score += 30;
  if (name.includes('microsoft')) score += 24;
  if (name.includes('enhanced') || name.includes('premium')) score += 20;
  if (!v.localService) score += 8;
  if (v.lang.toLowerCase() === 'bn-bd') score += 6;
  return score;
}

export function selectBestSystemVoice(
  langPrefix: TtsLanguageCode,
  prefs: VoicePreferences
): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const all = window.speechSynthesis.getVoices();
  const desiredUri =
    langPrefix === 'bn'
      ? prefs.preferredVoiceUriBn
      : langPrefix === 'hi'
        ? prefs.preferredVoiceUriHi
        : prefs.preferredVoiceUriEn;

  if (desiredUri) {
    const exact = all.find(
      (v) => v.voiceURI === desiredUri && v.lang.toLowerCase().startsWith(langPrefix)
    );
    if (exact) return exact;
  }

  const ranked = listSystemVoicesForLanguage(langPrefix);
  return ranked[0] ?? null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let loadedTtsPipeline: any = null;
let loadedTtsModelKey: 'mms-tts-bn-onnx' | 'mms-tts-eng-q8' | null = null;
let activeNeuralSource: AudioBufferSourceNode | null = null;
let activeNeuralAudioCtx: AudioContext | null = null;

function configureTtsTransformersEnv() {
  env.allowLocalModels = false;
  env.useBrowserCache = true;
  env.cacheKey = 'transformers-cache';
  if (typeof window !== 'undefined' && env.backends?.onnx?.wasm) {
    env.backends.onnx.wasm.wasmPaths = {
      wasm: `${window.location.origin}/ort/ort-wasm-simd-threaded.jsep.wasm`,
    };
    env.backends.onnx.wasm.numThreads = 1;
  }
}

export function getLoadedTtsModelId(): 'mms-tts-bn-onnx' | 'mms-tts-eng-q8' | null {
  return loadedTtsModelKey;
}

export async function unloadTtsModels(): Promise<void> {
  stopNeuralTtsPlayback();
  if (loadedTtsPipeline) {
    try {
      await loadedTtsPipeline.dispose?.();
    } catch {
      // ignore dispose error
    }
    loadedTtsPipeline = null;
  }
  loadedTtsModelKey = null;
}

export function stopNeuralTtsPlayback() {
  if (activeNeuralSource) {
    try {
      activeNeuralSource.onended = null;
      activeNeuralSource.stop();
      activeNeuralSource.disconnect();
    } catch {
      // ignore
    }
    activeNeuralSource = null;
  }
}

export function isNeuralTtsReadyForLanguage(lang: TtsLanguageCode): boolean {
  if (lang === 'hi') return false;
  const dm = new ModelDownloadManager();
  const states = dm.getStates();
  if (lang === 'bn') {
    return states['mms-tts-bn-onnx']?.status === 'ready';
  }
  return states['mms-tts-eng-q8']?.status === 'ready';
}

async function ensureNeuralTtsPipeline(lang: 'bn' | 'en') {
  const targetModelId = lang === 'bn' ? 'mms-tts-bn-onnx' : 'mms-tts-eng-q8';
  const guard = canUseNeuralTtsModelForLang(targetModelId, lang);
  if (!guard.allowed) {
    throw new Error(guard.reason);
  }

  const dm = new ModelDownloadManager();
  await dm.verifyInstalledModels();
  const states = dm.getStates();
  if (states[targetModelId]?.status !== 'ready') {
    throw new Error('Neural TTS model not downloaded locally.');
  }

  if (loadedTtsPipeline && loadedTtsModelKey === targetModelId) {
    return loadedTtsPipeline;
  }

  // Unload opposite-language VITS model before loading new one (4GB RAM safety!)
  await unloadTtsModels();
  configureTtsTransformersEnv();

  if (targetModelId === 'mms-tts-bn-onnx') {
    loadedTtsPipeline = await pipeline('text-to-audio', 'naklitechie/mms-tts-bn-ONNX', {
      local_files_only: true,
      device: 'wasm',
      dtype: 'fp32',
      model_file_name: 'model',
    });
  } else {
    loadedTtsPipeline = await pipeline('text-to-audio', 'Xenova/mms-tts-eng', {
      local_files_only: true,
      device: 'wasm',
      dtype: 'q8',
    });
  }
  loadedTtsModelKey = targetModelId;
  return loadedTtsPipeline;
}

/**
 * Synthesizes a single sentence locally via downloaded VITS ONNX model and plays it cleanly.
 * Returns true if played via ONNX neural engine, false if caller should fall back to Web Speech.
 */
export async function synthesizeAndPlayNeuralSentence(
  sentence: string,
  lang: TtsLanguageCode,
  prefs: VoicePreferences,
  isCancelled: () => boolean
): Promise<boolean> {
  if (lang === 'hi') return false;
  if (!isNeuralTtsReadyForLanguage(lang)) return false;

  try {
    const synthesizer = await ensureNeuralTtsPipeline(lang);
    if (isCancelled()) return false;

    const output = (await synthesizer(sentence)) as {
      audio?: Float32Array;
      sampling_rate?: number;
    };
    if (isCancelled() || !output?.audio || output.audio.length === 0) {
      return false;
    }

    const sampleRate = output.sampling_rate || 16000;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return false;

    if (!activeNeuralAudioCtx || activeNeuralAudioCtx.state === 'closed') {
      activeNeuralAudioCtx = new Ctx();
    }
    if (activeNeuralAudioCtx.state === 'suspended') {
      await activeNeuralAudioCtx.resume();
    }

    const audioBuffer = activeNeuralAudioCtx.createBuffer(1, output.audio.length, sampleRate);
    audioBuffer.copyToChannel(new Float32Array(output.audio), 0);

    await new Promise<void>((resolve) => {
      if (!activeNeuralAudioCtx || isCancelled()) {
        resolve();
        return;
      }
      stopNeuralTtsPlayback();
      const source = activeNeuralAudioCtx.createBufferSource();
      source.buffer = audioBuffer;
      source.playbackRate.value = clampVoiceRate(prefs.rate);
      source.connect(activeNeuralAudioCtx.destination);
      activeNeuralSource = source;

      const safetyMs = Math.min(
        14000,
        Math.max(1500, Math.round((audioBuffer.duration / clampVoiceRate(prefs.rate)) * 1000) + 600)
      );
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (activeNeuralSource === source) {
          activeNeuralSource = null;
        }
        resolve();
      };
      const timer = window.setTimeout(done, safetyMs);
      source.onended = done;
      source.start(0);
    });

    return true;
  } catch {
    return false;
  }
}
