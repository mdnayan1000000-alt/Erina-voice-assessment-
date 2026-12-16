export type DownloadableModelId =
  | 'silero-vad'
  | 'whisper-tiny-q8'
  | 'whisper-base-q8'
  | 'vosk-small-en-in'
  | 'vosk-small-en-us'
  | 'mms-tts-bn-onnx'
  | 'mms-tts-eng-q8'
  | 'piper-bn-bd-medium'
  | 'piper-hi-in-rohan'
  | 'piper-en-us-amy'
  | 'qwen3-0.6b-onnx-q4f16'
  | 'qwen3-0.6b-gguf-q4km';

export type ModelInstallStatus =
  | 'ready'
  | 'not-installed'
  | 'downloading'
  | 'paused'
  | 'verifying'
  | 'error';

export type ModelCategory = 'vad' | 'asr' | 'tts' | 'llm';

export interface ModelFileSpec {
  url: string;
  cacheKeyUrl?: string;
  approxBytes: number;
  expectedSha256?: string;
}

export interface AsrModelCatalogItem {
  id: DownloadableModelId;
  name: string;
  version: string;
  category: ModelCategory;
  engine: 'silero-vad' | 'whisper' | 'vosk' | 'mms-tts' | 'piper-tts' | 'qwen3-onnx' | 'qwen3-gguf';
  hfRepoId?: string;
  sourceUrl: string;
  license: string;
  supportedLangs: Array<'bn' | 'en' | 'hi' | 'all'>;
  languagesLabel: string;
  totalBytes: number;
  minRamGb: number;
  ramRecommendation: string;
  cacheName: string;
  bundled?: boolean;
  browserRunnable: boolean;
  files: ModelFileSpec[];
  noteBn: string;
}

export interface ModelRuntimeState {
  id: DownloadableModelId;
  version: string;
  status: ModelInstallStatus;
  downloadedBytes: number;
  totalBytes: number;
  progressPct: number;
  sha256Verified: boolean;
  lastSha256Prefix?: string;
  errorMessage?: string;
}

export interface StorageEstimateInfo {
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
  availableBytes: number;
}

const DB_NAME = 'irina-asr-download-db';
const CHUNK_STORE = 'partial-files';
const META_STORAGE_KEY = 'irina_asr_models_meta_v2';

const HF_WHISPER_TINY_BASE = 'https://huggingface.co/onnx-community/whisper-tiny/resolve/main';
const HF_WHISPER_BASE_BASE = 'https://huggingface.co/onnx-community/whisper-base/resolve/main';
const HF_MMS_BN_BASE = 'https://huggingface.co/naklitechie/mms-tts-bn-ONNX/resolve/main';
const HF_MMS_EN_BASE = 'https://huggingface.co/Xenova/mms-tts-eng/resolve/main';
const HF_PIPER_BASE = 'https://huggingface.co/rhasspy/piper-voices/resolve/main';
const HF_QWEN3_ONNX_BASE = 'https://huggingface.co/onnx-community/Qwen3-0.6B-ONNX/resolve/main';
const HF_QWEN3_GGUF_BASE = 'https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/main';

export const ASR_MODEL_CATALOG: AsrModelCatalogItem[] = [
  {
    id: 'silero-vad',
    name: 'Silero VAD v5 (ONNX)',
    version: '5.0',
    category: 'vad',
    engine: 'silero-vad',
    sourceUrl: 'https://github.com/snakers4/silero-vad',
    license: 'MIT License',
    supportedLangs: ['all'],
    languagesLabel: 'সব ভাষা (Voice Activity)',
    totalBytes: 2_255_000,
    minRamGb: 2,
    ramRecommendation: 'সব ডিভাইসে চলে (~15 MB RAM)',
    cacheName: 'local-public',
    bundled: true,
    browserRunnable: true,
    files: [{ url: '/models/vad/silero_vad.onnx', approxBytes: 2_255_000 }],
    noteBn: 'ইতিমধ্যেই অ্যাপের ভেতরে সংযুক্ত আছে। কথা ও নীরবতা আলাদা করে।',
  },
  {
    id: 'whisper-tiny-q8',
    name: 'Whisper Tiny Quantized (ONNX)',
    version: '1.0-q8',
    category: 'asr',
    engine: 'whisper',
    hfRepoId: 'onnx-community/whisper-tiny',
    sourceUrl: 'https://huggingface.co/onnx-community/whisper-tiny',
    license: 'MIT License (OpenAI Whisper)',
    supportedLangs: ['bn', 'en', 'hi'],
    languagesLabel: 'বাংলা · English · हिन्दी (99 ভাষা)',
    totalBytes: 42_500_000,
    minRamGb: 3,
    ramRecommendation: '4 GB RAM ফোনের জন্য উপযোগী (~220 MB RAM)',
    cacheName: 'transformers-cache',
    browserRunnable: true,
    files: [
      { url: `${HF_WHISPER_TINY_BASE}/config.json`, approxBytes: 1_500 },
      { url: `${HF_WHISPER_TINY_BASE}/generation_config.json`, approxBytes: 3_500 },
      { url: `${HF_WHISPER_TINY_BASE}/preprocessor_config.json`, approxBytes: 400 },
      { url: `${HF_WHISPER_TINY_BASE}/tokenizer.json`, approxBytes: 2_200_000 },
      { url: `${HF_WHISPER_TINY_BASE}/tokenizer_config.json`, approxBytes: 28_000 },
      { url: `${HF_WHISPER_TINY_BASE}/onnx/encoder_model_quantized.onnx`, approxBytes: 10_124_990 },
      {
        url: `${HF_WHISPER_TINY_BASE}/onnx/decoder_model_merged_quantized.onnx`,
        approxBytes: 30_719_241,
        expectedSha256: '25e807a962b6349356d0ea5d0dfe530b7e5bf0e2a484aeca0359d03143faddd3',
      },
    ],
    noteBn: 'হালকা অফলাইন মাল্টিলিঙ্গুয়াল ASR। একবার নামালে ইন্টারনেট ছাড়াই চলবে।',
  },
  {
    id: 'whisper-base-q8',
    name: 'Whisper Base Quantized (ONNX)',
    version: '1.0-q8',
    category: 'asr',
    engine: 'whisper',
    hfRepoId: 'onnx-community/whisper-base',
    sourceUrl: 'https://huggingface.co/onnx-community/whisper-base',
    license: 'MIT License (OpenAI Whisper)',
    supportedLangs: ['bn', 'en', 'hi'],
    languagesLabel: 'বাংলা · English · हिन्दी (উচ্চ নির্ভুলতা)',
    totalBytes: 79_000_000,
    minRamGb: 6,
    ramRecommendation: '6 GB+ RAM ফোন ও কম্পিউটারের জন্য (~380 MB RAM)',
    cacheName: 'transformers-cache',
    browserRunnable: true,
    files: [
      { url: `${HF_WHISPER_BASE_BASE}/config.json`, approxBytes: 1_500 },
      { url: `${HF_WHISPER_BASE_BASE}/generation_config.json`, approxBytes: 3_500 },
      { url: `${HF_WHISPER_BASE_BASE}/preprocessor_config.json`, approxBytes: 400 },
      { url: `${HF_WHISPER_BASE_BASE}/tokenizer.json`, approxBytes: 2_200_000 },
      { url: `${HF_WHISPER_BASE_BASE}/tokenizer_config.json`, approxBytes: 28_000 },
      { url: `${HF_WHISPER_BASE_BASE}/onnx/encoder_model_quantized.onnx`, approxBytes: 21_000_000 },
      { url: `${HF_WHISPER_BASE_BASE}/onnx/decoder_model_merged_quantized.onnx`, approxBytes: 55_500_000 },
    ],
    noteBn: 'বাংলা ও ইংরেজির নির্ভুলতা Tiny মডেলের চেয়ে বেশি, তবে RAM ও সাইজ বেশি।',
  },
  {
    id: 'vosk-small-en-in',
    name: 'Vosk Small Indian English (v0.4)',
    version: '0.4',
    category: 'asr',
    engine: 'vosk',
    sourceUrl: 'https://alphacephei.com/vosk/models',
    license: 'Apache-2.0 License (AlphaCephei)',
    supportedLangs: ['en'],
    languagesLabel: 'English (IN) · Banglish উচ্চারণ',
    totalBytes: 37_561_269,
    minRamGb: 3,
    ramRecommendation: 'সব ডিভাইসে দ্রুত স্ট্রিমিং (~120 MB RAM)',
    cacheName: 'irina-vosk-models-v1',
    browserRunnable: true,
    files: [
      {
        url: 'https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-en-in-0.4.tar.gz',
        approxBytes: 37_561_269,
      },
    ],
    noteBn: 'অফিশিয়াল Vosk-এ বাংলা মডেল নেই; ভারতীয় ইংরেজি ও রোমানাইজড শব্দের জন্য কার্যকর।',
  },
  {
    id: 'vosk-small-en-us',
    name: 'Vosk Small US English (v0.15)',
    version: '0.15',
    category: 'asr',
    engine: 'vosk',
    sourceUrl: 'https://alphacephei.com/vosk/models',
    license: 'Apache-2.0 License (AlphaCephei)',
    supportedLangs: ['en'],
    languagesLabel: 'English (US)',
    totalBytes: 41_184_862,
    minRamGb: 3,
    ramRecommendation: 'সব ডিভাইসে দ্রুত স্ট্রিমিং (~120 MB RAM)',
    cacheName: 'irina-vosk-models-v1',
    browserRunnable: true,
    files: [
      {
        url: 'https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-en-us-0.15.tar.gz',
        approxBytes: 41_184_862,
      },
    ],
    noteBn: 'অফলাইন ইংরেজি স্ট্রিমিং রিকগনিশনের জন্য স্ট্যান্ডার্ড মডেল।',
  },
  {
    id: 'mms-tts-bn-onnx',
    name: 'MMS Neural Bengali TTS (ONNX)',
    version: '1.0-vits',
    category: 'tts',
    engine: 'mms-tts',
    hfRepoId: 'naklitechie/mms-tts-bn-ONNX',
    sourceUrl: 'https://huggingface.co/naklitechie/mms-tts-bn-ONNX',
    license: 'CC-BY-NC-4.0 (Meta MMS — Non-Commercial Only)',
    supportedLangs: ['bn'],
    languagesLabel: 'শুধুমাত্র বাংলা (Bengali Unicode Native)',
    totalBytes: 114_317_500,
    minRamGb: 4,
    ramRecommendation: 'ব্রাউজার/ONNX অফলাইন (~280 MB RAM)',
    cacheName: 'transformers-cache',
    browserRunnable: true,
    files: [
      { url: `${HF_MMS_BN_BASE}/config.json`, approxBytes: 1_630 },
      { url: `${HF_MMS_BN_BASE}/tokenizer_config.json`, approxBytes: 680 },
      { url: `${HF_MMS_BN_BASE}/added_tokens.json`, approxBytes: 18 },
      { url: `${HF_MMS_BN_BASE}/special_tokens_map.json`, approxBytes: 47 },
      { url: `${HF_MMS_BN_BASE}/vocab.json`, approxBytes: 927 },
      { url: `${HF_MMS_BN_BASE}/model.onnx`, approxBytes: 114_314_259 },
    ],
    noteBn: 'সরাসরি বাংলা ইউনিকোড থেকে নিউরাল ভয়েস তৈরি করে (অ-বাণিজ্যিক CC-BY-NC-4.0 লাইসেন্স)।',
  },
  {
    id: 'mms-tts-eng-q8',
    name: 'MMS Neural English TTS (Quantized ONNX)',
    version: '1.0-q8',
    category: 'tts',
    engine: 'mms-tts',
    hfRepoId: 'Xenova/mms-tts-eng',
    sourceUrl: 'https://huggingface.co/Xenova/mms-tts-eng',
    license: 'CC-BY-NC-4.0 (Meta MMS — Non-Commercial Only)',
    supportedLangs: ['en'],
    languagesLabel: 'English ONLY (বাংলায় ব্যবহার হবে না)',
    totalBytes: 58_131_000,
    minRamGb: 4,
    ramRecommendation: 'ব্রাউজার/ONNX অফলাইন (~180 MB RAM)',
    cacheName: 'transformers-cache',
    browserRunnable: true,
    files: [
      { url: `${HF_MMS_EN_BASE}/config.json`, approxBytes: 1_656 },
      { url: `${HF_MMS_EN_BASE}/tokenizer_config.json`, approxBytes: 287 },
      { url: `${HF_MMS_EN_BASE}/added_tokens.json`, approxBytes: 18 },
      { url: `${HF_MMS_EN_BASE}/special_tokens_map.json`, approxBytes: 47 },
      { url: `${HF_MMS_EN_BASE}/vocab.json`, approxBytes: 500 },
      { url: `${HF_MMS_EN_BASE}/onnx/model_quantized.onnx`, approxBytes: 58_126_933 },
    ],
    noteBn: 'শুধুমাত্র ইংরেজি বাক্যের জন্য নিউরাল ভয়েস; বাংলা উত্তরে কখনোই এটি ব্যবহৃত হয় না।',
  },
  {
    id: 'piper-bn-bd-medium',
    name: 'Piper Bengali Voice (bn_BD-google-medium)',
    version: '1.5-medium',
    category: 'tts',
    engine: 'piper-tts',
    hfRepoId: 'rhasspy/piper-voices',
    sourceUrl: 'https://huggingface.co/rhasspy/piper-voices/tree/main/bn/bn_BD/google/medium',
    license: 'MIT Repo + OpenSLR 37 (CC-BY-SA-4.0) & CMU Indic',
    supportedLangs: ['bn'],
    languagesLabel: 'বাংলা (bn_BD / bn_IN · 16 Speakers · 22kHz)',
    totalBytes: 76_789_071,
    minRamGb: 3,
    ramRecommendation: 'Android Sherpa-ONNX / Piper (~150 MB RAM)',
    cacheName: 'irina-piper-voices-v1',
    browserRunnable: false,
    files: [
      {
        url: `${HF_PIPER_BASE}/bn/bn_BD/google/medium/bn_BD-google-medium.onnx`,
        approxBytes: 76_782_515,
      },
      {
        url: `${HF_PIPER_BASE}/bn/bn_BD/google/medium/bn_BD-google-medium.onnx.json`,
        approxBytes: 6_556,
      },
    ],
    noteBn: 'Android-এ Sherpa-ONNX / Piper VITS ইঞ্জিনে বাণিজ্যিক-অনুকূল বাংলা ভয়েস হিসেবে চলে।',
  },
  {
    id: 'piper-hi-in-rohan',
    name: 'Piper Hindi Voice (hi_IN-rohan-medium)',
    version: '1.5-medium',
    category: 'tts',
    engine: 'piper-tts',
    hfRepoId: 'rhasspy/piper-voices',
    sourceUrl: 'https://huggingface.co/rhasspy/piper-voices/tree/main/hi/hi_IN/rohan/medium',
    license: 'MIT Repo + IITM IndicTTS Dataset License',
    supportedLangs: ['hi'],
    languagesLabel: 'हिन्दी (Hindi · 22kHz)',
    totalBytes: 63_228_341,
    minRamGb: 3,
    ramRecommendation: 'Android Sherpa-ONNX / Piper (~140 MB RAM)',
    cacheName: 'irina-piper-voices-v1',
    browserRunnable: false,
    files: [
      {
        url: `${HF_PIPER_BASE}/hi/hi_IN/rohan/medium/hi_IN-rohan-medium.onnx`,
        approxBytes: 63_221_984,
      },
      {
        url: `${HF_PIPER_BASE}/hi/hi_IN/rohan/medium/hi_IN-rohan-medium.onnx.json`,
        approxBytes: 6_357,
      },
    ],
    noteBn: 'Android Sherpa-ONNX / Piper-এ হিন্দি প্রাকৃতিক কণ্ঠস্বরের জন্য; IITM IndicTTS শর্ত প্রযোজ্য।',
  },
  {
    id: 'piper-en-us-amy',
    name: 'Piper English Voice (en_US-amy-medium)',
    version: '1.5-medium',
    category: 'tts',
    engine: 'piper-tts',
    hfRepoId: 'rhasspy/piper-voices',
    sourceUrl: 'https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/amy/medium',
    license: 'MIT License + Mycroft Mimic3',
    supportedLangs: ['en'],
    languagesLabel: 'English (US · 22kHz)',
    totalBytes: 63_228_273,
    minRamGb: 3,
    ramRecommendation: 'Android Sherpa-ONNX / Piper (~140 MB RAM)',
    cacheName: 'irina-piper-voices-v1',
    browserRunnable: false,
    files: [
      {
        url: `${HF_PIPER_BASE}/en/en_US/amy/medium/en_US-amy-medium.onnx`,
        approxBytes: 63_221_984,
      },
      {
        url: `${HF_PIPER_BASE}/en/en_US/amy/medium/en_US-amy-medium.onnx.json`,
        approxBytes: 6_289,
      },
    ],
    noteBn: 'Android Sherpa-ONNX / Piper-এ স্বাভাবিক ইংরেজি উচ্চারণের জন্য।',
  },
  {
    id: 'qwen3-0.6b-onnx-q4f16',
    name: 'Qwen3 0.6B Instruct (ONNX Q4F16)',
    version: '3.0-0.6b-q4f16',
    category: 'llm',
    engine: 'qwen3-onnx',
    hfRepoId: 'onnx-community/Qwen3-0.6B-ONNX',
    sourceUrl: 'https://huggingface.co/onnx-community/Qwen3-0.6B-ONNX',
    license: 'Apache-2.0 License (Alibaba Qwen)',
    supportedLangs: ['bn', 'en', 'hi'],
    languagesLabel: 'বাংলা · English · हिन्दी (Local LLM)',
    totalBytes: 581_000_000,
    minRamGb: 6,
    ramRecommendation: '6 GB+ RAM / WebGPU ডিভাইসের জন্য (~1.0 GB RAM)',
    cacheName: 'transformers-cache',
    browserRunnable: true,
    files: [
      { url: `${HF_QWEN3_ONNX_BASE}/config.json`, approxBytes: 1_500 },
      { url: `${HF_QWEN3_ONNX_BASE}/generation_config.json`, approxBytes: 500 },
      { url: `${HF_QWEN3_ONNX_BASE}/tokenizer.json`, approxBytes: 11_400_000 },
      { url: `${HF_QWEN3_ONNX_BASE}/tokenizer_config.json`, approxBytes: 10_000 },
      { url: `${HF_QWEN3_ONNX_BASE}/onnx/model_q4f16.onnx`, approxBytes: 569_789_750 },
    ],
    noteBn: 'ব্রাউজারে অফলাইন জেনারেটিভ AI ব্রেইন। 4GB ফোনে ডাউনলোড বা লোড করার আগে ফ্রি মেমোরি নিশ্চিত করুন।',
  },
  {
    id: 'qwen3-0.6b-gguf-q4km',
    name: 'Qwen3 0.6B (GGUF Q4_K_M · Android llama.cpp)',
    version: '3.0-0.6b-Q4_K_M',
    category: 'llm',
    engine: 'qwen3-gguf',
    hfRepoId: 'unsloth/Qwen3-0.6B-GGUF',
    sourceUrl: 'https://huggingface.co/unsloth/Qwen3-0.6B-GGUF',
    license: 'Apache-2.0 License (Alibaba Qwen)',
    supportedLangs: ['bn', 'en', 'hi'],
    languagesLabel: 'বাংলা · English · हिन्दी (Android llama.cpp)',
    totalBytes: 396_705_472,
    minRamGb: 4,
    ramRecommendation: 'Android 4GB+ RAM (~680 MB RAM, Sequential Load)',
    cacheName: 'irina-gguf-models-v1',
    browserRunnable: false,
    files: [
      {
        url: `${HF_QWEN3_GGUF_BASE}/Qwen3-0.6B-Q4_K_M.gguf`,
        approxBytes: 396_705_472,
      },
    ],
    noteBn: 'Android-এ llama.cpp JNI দিয়ে অফলাইন AI চালানোর জন্য অপ্টিমাইজড Q4_K_M GGUF ফাইল।',
  },
];

function openDownloadDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CHUNK_STORE)) {
        db.createObjectStore(CHUNK_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetBuffer(key: string): Promise<Uint8Array | null> {
  try {
    const db = await openDownloadDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CHUNK_STORE, 'readonly');
      const req = tx.objectStore(CHUNK_STORE).get(key);
      req.onsuccess = () => resolve((req.result as Uint8Array) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbPutBuffer(key: string, data: Uint8Array): Promise<void> {
  const db = await openDownloadDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CHUNK_STORE, 'readwrite');
    tx.objectStore(CHUNK_STORE).put(data, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDeleteBuffer(key: string): Promise<void> {
  try {
    const db = await openDownloadDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CHUNK_STORE, 'readwrite');
      tx.objectStore(CHUNK_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function getStorageEstimate(): Promise<StorageEstimateInfo> {
  if (!navigator.storage?.estimate) {
    return { supported: false, usageBytes: 0, quotaBytes: 0, availableBytes: 0 };
  }
  try {
    const est = await navigator.storage.estimate();
    const usage = est.usage ?? 0;
    const quota = est.quota ?? 0;
    return {
      supported: true,
      usageBytes: usage,
      quotaBytes: quota,
      availableBytes: Math.max(0, quota - usage),
    };
  } catch {
    return { supported: false, usageBytes: 0, quotaBytes: 0, availableBytes: 0 };
  }
}

function concatUint8Arrays(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function createInitialStates(
  saved: Partial<Record<DownloadableModelId, ModelRuntimeState>>
): Record<DownloadableModelId, ModelRuntimeState> {
  const record = {} as Record<DownloadableModelId, ModelRuntimeState>;
  for (const item of ASR_MODEL_CATALOG) {
    if (item.bundled) {
      record[item.id] = {
        id: item.id,
        version: item.version,
        status: 'ready',
        downloadedBytes: item.totalBytes,
        totalBytes: item.totalBytes,
        progressPct: 100,
        sha256Verified: true,
      };
    } else {
      const prev = saved[item.id];
      record[item.id] = prev
        ? { ...prev, version: prev.version || item.version }
        : {
            id: item.id,
            version: item.version,
            status: 'not-installed',
            downloadedBytes: 0,
            totalBytes: item.totalBytes,
            progressPct: 0,
            sha256Verified: false,
          };
    }
  }
  return record;
}

export class ModelDownloadManager {
  private states: Record<DownloadableModelId, ModelRuntimeState>;
  private controllers: Partial<Record<DownloadableModelId, AbortController>> = {};
  private listeners: Array<(states: Record<DownloadableModelId, ModelRuntimeState>) => void> = [];

  constructor() {
    const saved = this.loadMeta();
    this.states = createInitialStates(saved);
  }

  private loadMeta(): Partial<Record<DownloadableModelId, ModelRuntimeState>> {
    try {
      const raw = localStorage.getItem(META_STORAGE_KEY) || localStorage.getItem('irina_asr_models_meta_v1');
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Partial<Record<DownloadableModelId, ModelRuntimeState>>;
      (Object.keys(parsed) as DownloadableModelId[]).forEach((k) => {
        const st = parsed[k];
        if (st && (st.status === 'downloading' || st.status === 'verifying')) {
          st.status = st.downloadedBytes > 0 ? 'paused' : 'not-installed';
        }
      });
      return parsed;
    } catch {
      return {};
    }
  }

  private saveMeta() {
    try {
      localStorage.setItem(META_STORAGE_KEY, JSON.stringify(this.states));
    } catch {
      // ignore quota error
    }
  }

  subscribe(cb: (states: Record<DownloadableModelId, ModelRuntimeState>) => void): () => void {
    this.listeners.push(cb);
    cb({ ...this.states });
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb);
    };
  }

  getStates(): Record<DownloadableModelId, ModelRuntimeState> {
    return { ...this.states };
  }

  private updateState(id: DownloadableModelId, patch: Partial<ModelRuntimeState>) {
    this.states[id] = { ...this.states[id], ...patch };
    this.saveMeta();
    const snapshot = { ...this.states };
    this.listeners.forEach((cb) => cb(snapshot));
  }

  /**
   * Inspects browser CacheStorage & local bundle before downloading anything.
   * Never downloads duplicate compatible files!
   */
  async verifyInstalledModels(): Promise<void> {
    for (const item of ASR_MODEL_CATALOG) {
      if (item.bundled) {
        try {
          const res = await fetch(item.files[0].url, { method: 'HEAD' });
          this.updateState(item.id, {
            status: res.ok ? 'ready' : 'error',
            progressPct: res.ok ? 100 : 0,
            sha256Verified: res.ok,
          });
        } catch {
          // offline service worker check
        }
        continue;
      }

      if (typeof caches === 'undefined') continue;
      try {
        const cache = await caches.open(item.cacheName);
        let allCached = true;
        let lastHex = this.states[item.id]?.lastSha256Prefix;
        for (const f of item.files) {
          const hit = await cache.match(f.url);
          if (!hit) {
            allCached = false;
            break;
          }
          const hdrSha = hit.headers.get('X-Verified-SHA256');
          if (hdrSha) lastHex = hdrSha.slice(0, 12);
        }
        if (allCached) {
          this.updateState(item.id, {
            version: item.version,
            status: 'ready',
            downloadedBytes: item.totalBytes,
            totalBytes: item.totalBytes,
            progressPct: 100,
            sha256Verified: true,
            lastSha256Prefix: lastHex,
          });
        } else if (this.states[item.id]?.status === 'ready') {
          this.updateState(item.id, {
            status: 'not-installed',
            downloadedBytes: 0,
            progressPct: 0,
            sha256Verified: false,
          });
        }
      } catch {
        // ignore
      }
    }
  }

  async startOrResumeDownload(
    id: DownloadableModelId,
    options?: { wifiOnlyCheck?: boolean }
  ): Promise<void> {
    const item = ASR_MODEL_CATALOG.find((m) => m.id === id);
    if (!item || item.bundled) return;
    if (this.states[id]?.status === 'downloading') return;

    // 1. Check if already cached completely — never re-download duplicates!
    await this.verifyInstalledModels();
    if (this.states[id]?.status === 'ready') return;

    // 2. Optional Wi-Fi / Metered connection check
    if (options?.wifiOnlyCheck) {
      const conn = (navigator as unknown as { connection?: { type?: string; saveData?: boolean } })
        .connection;
      if (conn?.saveData || conn?.type === 'cellular') {
        this.updateState(id, {
          status: 'error',
          errorMessage: 'শুধুমাত্র Wi-Fi মোড চালু আছে; মোবাইল ডেটায় ডাউনলোড থামানো হয়েছে।',
        });
        return;
      }
    }

    // 3. Verify storage quota before downloading
    const est = await getStorageEstimate();
    if (est.supported && est.availableBytes > 0 && est.availableBytes < item.totalBytes * 1.15) {
      this.updateState(id, {
        status: 'error',
        errorMessage: `পর্যাপ্ত স্টোরেজ নেই! প্রয়োজন ${(item.totalBytes / 1024 / 1024).toFixed(0)} MB, খালি আছে ${(est.availableBytes / 1024 / 1024).toFixed(0)} MB।`,
      });
      return;
    }

    const controller = new AbortController();
    this.controllers[id] = controller;

    this.updateState(id, {
      status: 'downloading',
      errorMessage: undefined,
      totalBytes: item.totalBytes,
    });

    const cache = await caches.open(item.cacheName);

    try {
      let completedFilesBytes = 0;

      // Skip already cached files (download only missing files!)
      for (const f of item.files) {
        const hit = await cache.match(f.url);
        if (hit) {
          completedFilesBytes += f.approxBytes;
        }
      }

      let lastVerifiedHex = '';

      for (const f of item.files) {
        const cached = await cache.match(f.url);
        if (cached) continue;

        const partialKey = `${id}::${f.url}`;
        const partialExisting = await idbGetBuffer(partialKey);
        const downloadedSoFar = partialExisting?.byteLength ?? 0;

        const buffer = await this.fetchWithResumeAndRetry(
          f.url,
          downloadedSoFar,
          partialExisting,
          controller.signal,
          async (currentFileBytes, totalFromServer) => {
            const estimatedTotal = Math.max(
              item.totalBytes,
              completedFilesBytes + (totalFromServer || f.approxBytes)
            );
            const totalTransferred = Math.min(
              estimatedTotal,
              completedFilesBytes + currentFileBytes
            );
            const pct = Math.min(99, Math.round((totalTransferred / estimatedTotal) * 100));
            this.updateState(id, {
              downloadedBytes: totalTransferred,
              totalBytes: estimatedTotal,
              progressPct: pct,
            });
          },
          partialKey
        );

        // 4. SHA-256 checksum verification
        this.updateState(id, { status: 'verifying' });
        const actualSha = await computeSha256Hex(buffer.bytes.buffer as ArrayBuffer);
        lastVerifiedHex = actualSha;

        const expectedSha = f.expectedSha256 || buffer.serverSha256;
        if (expectedSha && expectedSha.toLowerCase() !== actualSha.toLowerCase()) {
          await idbDeleteBuffer(partialKey);
          throw new Error(`SHA-256 চেকসাম মেলেনি (${f.url.split('/').pop()})। ফাইলটি নিরাপদ নয়।`);
        }

        // 5. Store verified response cleanly in CacheStorage
        const mime = f.url.endsWith('.json')
          ? 'application/json'
          : f.url.endsWith('.tar.gz')
            ? 'application/gzip'
            : 'application/octet-stream';
        await cache.put(
          f.url,
          new Response(buffer.bytes.buffer as ArrayBuffer, {
            status: 200,
            headers: {
              'Content-Type': mime,
              'Content-Length': String(buffer.bytes.byteLength),
              'X-Verified-SHA256': actualSha,
            },
          })
        );
        await idbDeleteBuffer(partialKey);

        completedFilesBytes += buffer.bytes.byteLength;
        this.updateState(id, { status: 'downloading' });
      }

      this.updateState(id, {
        version: item.version,
        status: 'ready',
        downloadedBytes: item.totalBytes,
        totalBytes: item.totalBytes,
        progressPct: 100,
        sha256Verified: true,
        lastSha256Prefix: lastVerifiedHex.slice(0, 12),
        errorMessage: undefined,
      });
    } catch (err) {
      if (controller.signal.aborted) {
        this.updateState(id, {
          status: 'paused',
          errorMessage: undefined,
        });
      } else {
        this.updateState(id, {
          status: 'error',
          errorMessage: err instanceof Error ? err.message : 'ডাউনলোড ব্যর্থ হয়েছে। আবার চেষ্টা করুন।',
        });
      }
    } finally {
      delete this.controllers[id];
    }
  }

  private async fetchWithResumeAndRetry(
    url: string,
    resumeOffset: number,
    existingChunk: Uint8Array | null,
    signal: AbortSignal,
    onProgress: (fileBytes: number, serverTotalBytes: number) => void,
    partialKey: string
  ): Promise<{ bytes: Uint8Array; serverSha256?: string }> {
    const maxAttempts = 3;
    let currentBytes = existingChunk ?? new Uint8Array(0);
    let currentOffset = resumeOffset;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const headers: HeadersInit = {};
        if (currentOffset > 0) {
          headers['Range'] = `bytes=${currentOffset}-`;
        }

        const res = await fetch(url, { headers, signal });

        if (!res.ok && res.status !== 206) {
          throw new Error(`HTTP ${res.status} (${url.split('/').pop()})`);
        }

        if (res.status === 200 && currentOffset > 0) {
          currentBytes = new Uint8Array(0);
          currentOffset = 0;
        }

        const etag = res.headers.get('x-linked-etag')?.replace(/"/g, '').trim();
        const serverSha256 =
          etag && /^[a-f0-9]{64}$/i.test(etag) ? etag.toLowerCase() : undefined;

        const contentLenHeader = Number(res.headers.get('content-length') || '0');
        const totalExpected =
          res.status === 206 ? currentOffset + contentLenHeader : contentLenHeader;

        if (!res.body) {
          const full = new Uint8Array(await res.arrayBuffer());
          onProgress(full.byteLength, full.byteLength);
          return { bytes: full, serverSha256 };
        }

        const reader = res.body.getReader();
        let lastSavedCheckpoint = currentBytes.byteLength;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            currentBytes = concatUint8Arrays(currentBytes, value);
            onProgress(currentBytes.byteLength, totalExpected);

            if (currentBytes.byteLength - lastSavedCheckpoint >= 1_500_000) {
              lastSavedCheckpoint = currentBytes.byteLength;
              await idbPutBuffer(partialKey, currentBytes).catch(() => {});
            }
          }
        }

        return { bytes: currentBytes, serverSha256 };
      } catch (err) {
        if (signal.aborted) {
          if (currentBytes.byteLength > 0) {
            await idbPutBuffer(partialKey, currentBytes).catch(() => {});
          }
          throw err;
        }
        if (attempt === maxAttempts) {
          if (currentBytes.byteLength > 0) {
            await idbPutBuffer(partialKey, currentBytes).catch(() => {});
          }
          throw err;
        }
        await new Promise((r) => setTimeout(r, attempt * 800));
      }
    }

    return { bytes: currentBytes };
  }

  pauseDownload(id: DownloadableModelId) {
    this.controllers[id]?.abort();
  }

  async deleteModel(id: DownloadableModelId): Promise<void> {
    const item = ASR_MODEL_CATALOG.find((m) => m.id === id);
    if (!item || item.bundled) return;

    this.controllers[id]?.abort();

    if (typeof caches !== 'undefined') {
      const cache = await caches.open(item.cacheName);
      for (const f of item.files) {
        await cache.delete(f.url).catch(() => {});
        await idbDeleteBuffer(`${id}::${f.url}`);
      }
    }

    this.updateState(id, {
      status: 'not-installed',
      downloadedBytes: 0,
      totalBytes: item.totalBytes,
      progressPct: 0,
      sha256Verified: false,
      lastSha256Prefix: undefined,
      errorMessage: undefined,
    });
  }

  async getCachedVoskBlobUrl(id: 'vosk-small-en-in' | 'vosk-small-en-us'): Promise<string | null> {
    const item = ASR_MODEL_CATALOG.find((m) => m.id === id);
    if (!item || typeof caches === 'undefined') return null;
    const cache = await caches.open(item.cacheName);
    const match = await cache.match(item.files[0].url);
    if (!match) return null;
    const blob = await match.blob();
    return URL.createObjectURL(blob);
  }
}
