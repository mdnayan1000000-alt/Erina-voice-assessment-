import { env, pipeline } from '@huggingface/transformers';
import { ModelDownloadManager } from '../asr/modelDownloadManager';
import { RichCardData } from '../irinaCommandEngine';
import { unloadTtsModels } from '../tts/neuralTtsEngine';

export type AiBrainMode = 'hybrid' | 'local-only' | 'online-only';

export type AnswerVerificationLevel =
  | 'verified'
  | 'local-llm'
  | 'offline-kb'
  | 'limited';

export interface ConversationTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  topic?: string;
  timestamp: number;
  engineUsed?: string;
  verification?: AnswerVerificationLevel;
}

export interface HybridBrainResponse {
  reply: string;
  category: string;
  status: 'ok' | 'info' | 'error';
  verification: AnswerVerificationLevel;
  engineUsed: string;
  resolvedTopic?: string;
  card?: RichCardData;
}

const AI_MODE_STORAGE_KEY = 'irina_ai_mode_v1';
const CONV_MEMORY_STORAGE_KEY = 'irina_conv_memory_v1';
const MAX_MEMORY_TURNS = 20;

export function loadAiBrainMode(): AiBrainMode {
  if (typeof window === 'undefined') return 'hybrid';
  const raw = localStorage.getItem(AI_MODE_STORAGE_KEY);
  if (raw === 'local-only' || raw === 'online-only' || raw === 'hybrid') return raw;
  return 'hybrid';
}

export function saveAiBrainMode(mode: AiBrainMode) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(AI_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

/**
 * Redacts OTPs, PINs, card numbers, and passwords before saving to local conversation memory.
 */
export function sanitizeSensitiveMemoryText(text: string): string {
  return text
    .replace(/\b(?:\d[ -]?){12,19}\b/g, '[REDACTED_NUMBER]')
    .replace(/(?:otp|pin|পিন|পাসওয়ার্ড|পাসওয়ার্ড|password|cvv)\s*[:=\-]?\s*\S+/gi, '[REDACTED_SECRET]')
    .trim();
}

export function loadConversationMemory(): ConversationTurn[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CONV_MEMORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ConversationTurn[];
    return Array.isArray(parsed) ? parsed.slice(-MAX_MEMORY_TURNS) : [];
  } catch {
    return [];
  }
}

export function saveConversationMemory(turns: ConversationTurn[]): ConversationTurn[] {
  const trimmed = turns.slice(-MAX_MEMORY_TURNS);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CONV_MEMORY_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore
    }
  }
  return trimmed;
}

export function appendConversationTurns(
  existing: ConversationTurn[],
  newTurns: Array<Omit<ConversationTurn, 'id' | 'timestamp'>>
): ConversationTurn[] {
  const now = Date.now();
  const additions: ConversationTurn[] = newTurns.map((t, idx) => ({
    ...t,
    id: `${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    text: sanitizeSensitiveMemoryText(t.text),
    timestamp: now + idx,
  }));
  return saveConversationMemory([...existing, ...additions]);
}

export function clearConversationMemory(): ConversationTurn[] {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(CONV_MEMORY_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return [];
}

function detectQueryLanguage(text: string, fallbackLang = 'bn-BD'): 'bn' | 'hi' | 'en' {
  if (/[\u0980-\u09FF]/.test(text)) return 'bn';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (fallbackLang.toLowerCase().startsWith('hi')) return 'hi';
  return 'en';
}

export function wantsDetailedExplanation(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('explain') ||
    lower.includes('how does') ||
    lower.includes('how do') ||
    lower.includes('কীভাবে') ||
    lower.includes('কিভাবে') ||
    lower.includes('kivabe') ||
    lower.includes('বিস্তারিত') ||
    lower.includes('ব্যাখ্যা') ||
    lower.includes('সমঝাও') ||
    lower.includes('समझाओ') ||
    lower.includes('कैसे') ||
    lower.includes('more detail') ||
    lower.includes('আরও বল') ||
    lower.includes('আরো বল')
  );
}

export function resolveFollowUpTopic(
  rawQuery: string,
  history: ConversationTurn[]
): { resolvedQuery: string; inferredTopic: string | null; isFollowUp: boolean } {
  const lower = rawQuery.trim().toLowerCase();
  const lastTopicTurn = [...history].reverse().find((t) => Boolean(t.topic));
  const lastTopic = lastTopicTurn?.topic ?? null;

  const isFollowUpCue =
    /^(?:আরও বলো|আরো বলো|আরও বিস্তারিত|বিস্তারিত বলো|সেটি কী|ওটা কী|তার সম্পর্কে|তারপর|কেন|কীভাবে কাজ করে|more details|tell me more|explain more|how does it work|why|about that|continue|what else)(?:\s|$|[,.!?\u0964])/i.test(
      lower
    ) ||
    ((lower.includes('আরও') || lower.includes('বিস্তারিত') || lower.includes('more about it')) &&
      lower.split(/\s+/).length <= 5);

  if (isFollowUpCue && lastTopic) {
    return {
      resolvedQuery: `${lastTopic} (${rawQuery})`,
      inferredTopic: lastTopic,
      isFollowUp: true,
    };
  }
  return { resolvedQuery: rawQuery, inferredTopic: null, isFollowUp: false };
}

function extractCleanTopic(raw: string): string {
  return raw
    .replace(
      /(?:explain|tell me about|what is|who is|how does|how do|work|works|কীভাবে কাজ করে|কিভাবে কাজ করে|কীভাবে|কিভাবে|ব্যাখ্যা করো|ব্যাখ্যা কর|বিস্তারিত বলো|বিস্তারিত|সম্পর্কে বলো|সম্পর্কে|কাকে বলে|মানে কী|মানে কি|কে ছিলেন|কে|কী|কি|kivabe kaj kore|kivabe|ki|ke|bolo|\?|\u0964)/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
}

interface OfflineKnowledgeItem {
  id: string;
  keywords: string[];
  topicLabel: string;
  bnShort: string;
  bnDetailed: string;
  enShort: string;
  enDetailed: string;
  hiShort: string;
}

const OFFLINE_KNOWLEDGE_BASE: OfflineKnowledgeItem[] = [
  {
    id: 'capacitor',
    keywords: ['capacitor', 'ক্যাপাসিটর', 'ধারক', 'condenser'],
    topicLabel: 'Capacitor (ক্যাপাসিটর)',
    bnShort:
      'ক্যাপাসিটর বা ধারক হলো একটি ইলেকট্রনিক উপাদান, যা বৈদ্যুতিক ক্ষেত্রে (Electric Field) সাময়িকভাবে চার্জ বা শক্তি সঞ্চয় করে রাখে।',
    bnDetailed:
      'ক্যাপাসিটরের ভেতরে দুটি পরিবাহী ধাতব পাত থাকে, যাদের মাঝে একটি অপরিবাহী পদার্থ বা ডাই-ইলেকট্রিক (Dielectric) বসানো থাকে। ব্যাটারি বা উৎস থেকে ভোল্টেজ দিলে এক পাতে ধনাত্মক ও অন্য পাতে ঋণাত্মক চার্জ জমা হয় এবং এই দুই পাতের মাঝে বৈদ্যুতিক ক্ষেত্র তৈরি হয়। পরবর্তীতে সার্কিটে ভোল্টেজ কমে গেলে ক্যাপাসিটর দ্রুত সেই সঞ্চিত চার্জ ছেড়ে দিয়ে ভোল্টেজ স্থির রাখে, এসি সিগন্যাল পাস করে কিন্তু ডিসি ব্লক করে, আর পাওয়ার সাপ্লাইয়ের নয়েজ ফিল্টার করতে সাহায্য করে।',
    enShort:
      'A capacitor is an electronic component that stores electrical energy temporarily inside an electric field between two conductive plates.',
    enDetailed:
      'A capacitor consists of two conductive metal plates separated by an insulating layer called a dielectric. When voltage is applied, positive charge builds on one plate and negative charge on the other, creating an electric field without current flowing straight across the insulator. When circuit voltage drops, the capacitor discharges that stored energy rapidly—making it essential for smoothing power supplies, filtering noise, blocking DC while passing AC, and camera flash pulses.',
    hiShort:
      'कैपेसिटर एक इलेक्ट्रॉनिक उपकरण है जो दो चालक प्लेटों के बीच विद्युत क्षेत्र में अस्थायी रूप से विद्युत ऊर्जा जमा करता है।',
  },
  {
    id: 'resistor',
    keywords: ['resistor', 'রেজিস্টর', 'রোধ', 'resistance', 'ohm'],
    topicLabel: 'Resistor (রেজিস্টর ও ওহমের সূত্র)',
    bnShort:
      'রেজিস্টর সার্কিটে বিদ্যুৎ প্রবাহের পরিমাণ নিয়ন্ত্রণ করে এবং অতিরিক্ত কারেন্ট থেকে সংবেদনশীল যন্ত্রাংশ রক্ষা করে।',
    bnDetailed:
      'ওহমের সূত্র অনুযায়ী V = I × R, অর্থাৎ নির্দিষ্ট ভোল্টেজে রোধ (Resistance) বাড়লে কারেন্ট কমে যায়। রেজিস্টর বৈদ্যুতিক শক্তির একটি অংশকে তাপে রূপান্তর করে অতিরিক্ত কারেন্ট কমিয়ে দেয়, যেমন এলইডি বাল্বের সামনে রেজিস্টর দিয়ে সেটিকে পুড়ে যাওয়া থেকে বাঁচানো হয়।',
    enShort:
      'A resistor limits and regulates the flow of electric current in a circuit following Ohms law (V = I × R).',
    enDetailed:
      'By introducing a controlled amount of electrical resistance, a resistor converts excess electrical energy into heat and creates precise voltage drops across components like LEDs, sensors, and transistors so they are not damaged by excess current.',
    hiShort:
      'रेसिस्टर सर्किट में विद्युत धारा (करंट) के प्रवाह को नियंत्रित और सीमित करता है।',
  },
  {
    id: 'transistor',
    keywords: ['transistor', 'ট্রানজিস্টর', 'semiconductor', 'সেমিকন্ডাক্টর'],
    topicLabel: 'Transistor (ট্রানজিস্টর)',
    bnShort:
      'ট্রানজিস্টর হলো আধুনিক ইলেকট্রনিক্সের মূল ভিত্তি, যা একই সাথে অতি ক্ষুদ্র ইলেকট্রনিক সুইচ এবং দুর্বল সিগন্যাল শক্তিশালী করার অ্যামপ্লিফায়ার হিসেবে কাজ করে।',
    bnDetailed:
      'সিলিকনের মতো অর্ধপরিবাহী (Semiconductor) দিয়ে তৈরি ট্রানজিস্টরের তিনটি প্রান্ত থাকে—বেস/গেট, কালেক্টর/ড্রেইন এবং এমিটার/সোর্স। বেস বা গেটে খুব সামান্য কারেন্ট বা ভোল্টেজ দিলে বাকি দুই প্রান্তের ভেতর দিয়ে বড় কারেন্ট প্রবাহ চালু বা বন্ধ হয়। কোটি কোটি ক্ষুদ্র ট্রানজিস্টর মিলেই ফোনের CPU এবং মেমোরি তৈরি হয়।',
    enShort:
      'A transistor is a semiconductor device that acts as both a tiny electronic switch and a signal amplifier.',
    enDetailed:
      'Using a small control voltage or current at its gate or base terminal, a transistor controls a much larger current between its other two terminals. Billions of microscopic transistors inside a processor switch on and off to represent binary 1s and 0s.',
    hiShort:
      'ट्रांजिस्टर एक सेमीकंडक्टर उपकरण है जो इलेक्ट्रॉनिक स्विच और सिग्नल एम्पलीफायर दोनों का काम करता है।',
  },
  {
    id: 'photosynthesis',
    keywords: ['photosynthesis', 'সালোকসংশ্লেষণ', 'সালোকসংশ্লেষ', 'plant food'],
    topicLabel: 'Photosynthesis (সালোকসংশ্লেষণ)',
    bnShort:
      'সালোকসংশ্লেষণ হলো সেই প্রক্রিয়া, যার মাধ্যমে সবুজ উদ্ভিদ সূর্যের আলো, পানি ও কার্বন ডাই-অক্সাইড ব্যবহার করে নিজের খাদ্য (শর্করা) ও অক্সিজেন তৈরি করে।',
    bnDetailed:
      'উদ্ভিদের পাতার ক্লোরোফিল সূর্যের আলোর শক্তি শোষণ করে। সেই শক্তির সাহায্যে মাটি থেকে শোষিত পানি (H2O) এবং বাতাসের কার্বন ডাই-অক্সাইড (CO2) বিক্রিয়া করে গ্লুকোজ তৈরি হয় এবং উপজাত হিসেবে অক্সিজেন (O2) বাতাসে মুক্ত হয়, যা মানুষ ও প্রাণীর শ্বাস-প্রশ্বাসের জন্য অপরিহার্য।',
    enShort:
      'Photosynthesis is the biological process where green plants use sunlight, water, and carbon dioxide to produce glucose and oxygen.',
    enDetailed:
      'Inside plant chloroplasts, chlorophyll captures sunlight energy to split water molecules and combine carbon dioxide into energy-rich glucose, releasing vital oxygen back into the atmosphere as a byproduct.',
    hiShort:
      'प्रकाश संश्लेषण वह प्रक्रिया है जिससे हरे पौधे सूर्य के प्रकाश, पानी और कार्बन डाइऑक्साइड से भोजन और ऑक्सीजन बनाते हैं।',
  },
  {
    id: 'cpu-ram',
    keywords: ['ram', 'cpu', 'processor', 'প্রসেসর', 'র‍্যাম', 'র্যাম'],
    topicLabel: 'CPU ও RAM কীভাবে কাজ করে',
    bnShort:
      'CPU হলো ডিভাইসের মস্তিষ্ক যা নির্দেশনা হিসাব করে, আর RAM হলো অস্থায়ী দ্রুত মেমোরি যেখানে চলমান অ্যাপের ডেটা রাখা হয়।',
    bnDetailed:
      'যখন আপনি কোনো অ্যাপ বা ভয়েস মডেল চালান, সেটি স্টোরেজ থেকে RAM-এ লোড হয় যাতে CPU ন্যানোসেকেন্ডের মধ্যে ডেটা পড়তে পারে। তাই বড় AI বা Whisper মডেল একসাথে চালু করলে ৪ জিবি RAM দ্রুত ভরে যায়—সেজন্য অব্যবহৃত মডেল আনলোড করে ধাপে ধাপে লোড করা জরুরি।',
    enShort:
      'The CPU executes instructions like the brain of the device, while RAM is fast temporary memory holding active apps and AI models.',
    enDetailed:
      'Storage is slow for direct computation, so active programs and neural network weights are loaded into RAM for instant CPU/GPU access. Unloading unused models frees RAM immediately on 4GB smartphones.',
    hiShort:
      'CPU डिवाइस का दिमाग है जो गणना करता है, और RAM अस्थायी तेज़ मेमोरी है जो चलते हुए ऐप्स का डेटा रखती है।',
  },
];

function lookupOfflineKnowledge(
  query: string,
  lang: 'bn' | 'hi' | 'en',
  detailed: boolean
): HybridBrainResponse | null {
  const lower = query.toLowerCase();
  const matched = OFFLINE_KNOWLEDGE_BASE.find((item) =>
    item.keywords.some((kw) => lower.includes(kw))
  );
  if (!matched) return null;

  const text =
    lang === 'en'
      ? detailed
        ? matched.enDetailed
        : matched.enShort
      : lang === 'hi'
        ? matched.hiShort
        : detailed
          ? matched.bnDetailed
          : matched.bnShort;

  return {
    reply: text,
    category: 'অফলাইন জ্ঞানকোষ',
    status: 'ok',
    verification: 'offline-kb',
    engineUsed: 'Offline Knowledge Base',
    resolvedTopic: matched.topicLabel,
    card: {
      type: 'knowledge',
      title: `অফলাইন জ্ঞানকোষ · ${matched.topicLabel}`,
      primaryValue: matched.topicLabel,
      subtitle: text,
    },
  };
}

// Optional Qwen3 ONNX runtime (strictly loaded ONLY if downloaded by user)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let loadedQwenPipeline: any = null;
let qwenBusy = false;

export function isQwenModelLoaded(): boolean {
  return Boolean(loadedQwenPipeline);
}

export async function unloadQwen3Model(): Promise<void> {
  if (loadedQwenPipeline) {
    try {
      await loadedQwenPipeline.dispose?.();
    } catch {
      // ignore
    }
    loadedQwenPipeline = null;
  }
}

function configureLlmTransformersEnv() {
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

async function tryRunLocalQwen3(
  promptText: string,
  history: ConversationTurn[],
  preferredLang: 'bn' | 'hi' | 'en'
): Promise<HybridBrainResponse | null> {
  if (typeof window === 'undefined' || qwenBusy) return null;

  const dm = new ModelDownloadManager();
  await dm.verifyInstalledModels();
  const states = dm.getStates();
  if (states['qwen3-0.6b-onnx-q4f16']?.status !== 'ready') {
    return null;
  }

  // Memory optimization: unload neural TTS before loading Qwen3 (~1GB RAM)
  await unloadTtsModels();
  configureLlmTransformersEnv();
  qwenBusy = true;

  try {
    if (!loadedQwenPipeline) {
      const hasWebGpu = Boolean((navigator as unknown as { gpu?: unknown }).gpu);
      loadedQwenPipeline = await pipeline('text-generation', 'onnx-community/Qwen3-0.6B-ONNX', {
        local_files_only: true,
        device: hasWebGpu ? 'webgpu' : 'wasm',
        dtype: 'q4f16',
      });
    }

    const langDirective =
      preferredLang === 'en'
        ? 'Reply clearly in natural English.'
        : preferredLang === 'hi'
          ? 'Reply clearly in natural Hindi.'
          : 'Reply clearly in natural, conversational Bengali (বাংলা).';

    const recentContext = history
      .slice(-4)
      .map((t) => `${t.role === 'user' ? 'User' : 'Erina'}: ${t.text}`)
      .join('\n');

    const fullPrompt = `<|im_start|>system\nYou are Erina, a helpful, honest voice assistant. Never invent facts; keep explanations clear and concise. ${langDirective}<|im_end|>\n${
      recentContext ? `<|im_start|>user\nPrevious context:\n${recentContext}<|im_end|>\n` : ''
    }<|im_start|>user\n${promptText}<|im_end|>\n<|im_start|>assistant\n`;

    const out = (await loadedQwenPipeline(fullPrompt, {
      max_new_tokens: 180,
      do_sample: false,
      temperature: 0.4,
      return_full_text: false,
    })) as Array<{ generated_text?: string }>;

    const rawGenerated = (out?.[0]?.generated_text ?? '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<\|im_end\|>/g, '')
      .trim();

    if (!rawGenerated) return null;

    return {
      reply: rawGenerated,
      category: 'Qwen3 লোকাল AI',
      status: 'ok',
      verification: 'local-llm',
      engineUsed: 'Qwen3-0.6B (ONNX Local)',
      resolvedTopic: extractCleanTopic(promptText) || promptText.slice(0, 40),
      card: {
        type: 'knowledge',
        title: 'Qwen3-0.6B · অফলাইন লোকাল AI',
        primaryValue: extractCleanTopic(promptText) || 'লোকাল উত্তর',
        subtitle: rawGenerated,
      },
    };
  } catch {
    return null;
  } finally {
    qwenBusy = false;
  }
}

async function fetchLiveNewsFeed(lang: 'bn' | 'hi' | 'en'): Promise<HybridBrainResponse | null> {
  const now = new Date();
  // Wikipedia Featured Feed updates daily (UTC); check today then yesterday if needed
  for (let offsetDays = 0; offsetDays <= 1; offsetDays++) {
    const d = new Date(now.getTime() - offsetDays * 86_400_000);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');

    try {
      const resp = await fetch(`https://en.wikipedia.org/api/rest_v1/feed/featured/${yyyy}/${mm}/${dd}`);
      if (!resp.ok) continue;
      const data = (await resp.json()) as {
        news?: Array<{
          story?: string;
          links?: Array<{ titles?: { normalized?: string }; content_urls?: { desktop?: { page?: string } } }>;
        }>;
      };
      const items = data.news?.slice(0, 3) ?? [];
      if (items.length === 0) continue;

      const headlines = items
        .map((item) => (item.story || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);

      const firstUrl =
        items[0]?.links?.[0]?.content_urls?.desktop?.page ||
        'https://en.wikinews.org/wiki/Main_Page';

      const reply =
        lang === 'en'
          ? `Here are the latest verified world news highlights: ${headlines.join(' ')}`
          : `আজকের যাচাইকৃত বিশ্ব সংবাদ শিরোনাম: ${headlines
              .map((h, i) => `${i + 1}. ${h}`)
              .join(' ')}`;

      return {
        reply,
        category: 'লাইভ সংবাদ',
        status: 'ok',
        verification: 'verified',
        engineUsed: 'Wikipedia Featured News (Free Public Feed)',
        resolvedTopic: 'Current World News',
        card: {
          type: 'knowledge',
          title: 'যাচাইকৃত লাইভ সংবাদ (Wikipedia Current Events)',
          primaryValue: `${headlines.length}টি প্রধান সংবাদ`,
          subtitle: headlines.join(' • '),
          actionUrl: firstUrl,
          actionLabel: 'মূল প্রতিবেদন দেখুন',
        },
      };
    } catch {
      // try next day or fallback
    }
  }
  return null;
}

async function fetchWikipediaDetailed(
  query: string,
  preferredLang: 'bn' | 'hi' | 'en',
  detailed: boolean
): Promise<HybridBrainResponse | null> {
  const topic = extractCleanTopic(query);
  if (!topic || topic.length < 2) return null;

  const langOrder: Array<'bn' | 'en' | 'hi'> =
    preferredLang === 'en'
      ? ['en', 'bn']
      : preferredLang === 'hi'
        ? ['hi', 'en', 'bn']
        : ['bn', 'en'];

  for (const wikiLang of langOrder) {
    try {
      const searchUrl = `https://${wikiLang}.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
        topic
      )}&limit=1&namespace=0&format=json&origin=*`;
      const sResp = await fetch(searchUrl);
      if (!sResp.ok) continue;
      const sData = (await sResp.json()) as [string, string[]];
      const title = sData?.[1]?.[0];
      if (!title) continue;

      const sumUrl = `https://${wikiLang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
      const sumResp = await fetch(sumUrl);
      if (!sumResp.ok) continue;
      const sumData = (await sumResp.json()) as {
        extract?: string;
        content_urls?: { desktop?: { page?: string } };
      };
      if (!sumData.extract) continue;

      const sentences = sumData.extract.split(/(?<=[।.!?])\s+/).filter(Boolean);
      const count = detailed ? 4 : 2;
      const summary = sentences.slice(0, count).join(' ') || sumData.extract.slice(0, 320);
      const articleUrl =
        sumData.content_urls?.desktop?.page ||
        `https://${wikiLang}.wikipedia.org/wiki/${encodeURIComponent(title)}`;

      return {
        reply: summary,
        category: 'যাচাইকৃত জ্ঞানকোষ',
        status: 'ok',
        verification: 'verified',
        engineUsed: `Wikipedia (${wikiLang.toUpperCase()})`,
        resolvedTopic: title,
        card: {
          type: 'knowledge',
          title: `উইকিপিডিয়া (${wikiLang.toUpperCase()}) · ${title} [Verified]`,
          primaryValue: title,
          subtitle: summary,
          actionUrl: articleUrl,
          actionLabel: 'পুরো আর্টিকেল পড়ুন',
        },
      };
    } catch {
      // try next wiki language
    }
  }
  return null;
}

async function fetchDuckDuckGoInstant(query: string): Promise<HybridBrainResponse | null> {
  const topic = extractCleanTopic(query) || query;
  try {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(topic)}&format=json&no_html=1&skip_disambig=1`;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      Heading?: string;
      AbstractText?: string;
      AbstractURL?: string;
      RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
    };

    const text =
      data.AbstractText?.trim() || data.RelatedTopics?.[0]?.Text?.trim() || '';
    if (!text) return null;

    const cleanSummary = text.split(/(?<=[।.!?])\s+/).slice(0, 3).join(' ');
    const sourceUrl =
      data.AbstractURL ||
      data.RelatedTopics?.[0]?.FirstURL ||
      `https://duckduckgo.com/?q=${encodeURIComponent(topic)}`;

    return {
      reply: cleanSummary,
      category: 'ওয়েব জ্ঞানকোষ',
      status: 'ok',
      verification: data.AbstractText ? 'verified' : 'limited',
      engineUsed: 'DuckDuckGo Instant Answer',
      resolvedTopic: data.Heading || topic,
      card: {
        type: 'knowledge',
        title: `DuckDuckGo · ${data.Heading || topic}`,
        primaryValue: data.Heading || topic,
        subtitle: cleanSummary,
        actionUrl: sourceUrl,
        actionLabel: 'উৎস দেখুন',
      },
    };
  } catch {
    return null;
  }
}

export async function runHybridAiQuery(params: {
  query: string;
  history: ConversationTurn[];
  mode: AiBrainMode;
  languageHint: string;
  isOnline: boolean;
}): Promise<HybridBrainResponse> {
  const { query, history, mode, languageHint, isOnline } = params;
  const resolved = resolveFollowUpTopic(query, history);
  const effectiveQuery = resolved.resolvedQuery;
  const lang = detectQueryLanguage(query, languageHint);
  const detailed = wantsDetailedExplanation(query) || resolved.isFollowUp;
  const lower = effectiveQuery.toLowerCase();

  // 1. News query check (only possible with internet)
  const isNewsQuery =
    lower.includes('news') ||
    lower.includes('খবর') ||
    lower.includes('সংবাদ') ||
    lower.includes('শিরোনাম') ||
    lower.includes('samachar') ||
    lower.includes('समाचार');

  if (isNewsQuery) {
    if (mode !== 'local-only' && isOnline) {
      const news = await fetchLiveNewsFeed(lang);
      if (news) return news;
    }
    return {
      reply:
        lang === 'en'
          ? 'Live news requires an active internet connection and Hybrid or Online mode.'
          : 'সর্বশেষ সংবাদ জানতে ইন্টারনেট সংযোগ এবং Hybrid বা Online মোড চালু থাকতে হবে। এখন অফলাইন মোডে আছি।',
      category: 'লাইভ সংবাদ (অফলাইন)',
      status: 'info',
      verification: 'limited',
      engineUsed: 'Offline Notice',
    };
  }

  // 2. Local Offline Knowledge Base check (for instant accurate STEM / electronics explanations)
  const kbHit = lookupOfflineKnowledge(effectiveQuery, lang, detailed);
  if (kbHit && (mode === 'local-only' || !isOnline || !detailed)) {
    return kbHit;
  }

  // 3. Online verified sources (Wikipedia + DuckDuckGo) when Hybrid or Online-Only & network available
  if (mode !== 'local-only' && isOnline) {
    const wikiHit = await fetchWikipediaDetailed(effectiveQuery, lang, detailed);
    if (wikiHit) return wikiHit;

    const ddgHit = await fetchDuckDuckGoInstant(effectiveQuery);
    if (ddgHit) return ddgHit;
  }

  // Fallback to KB hit if Online missed
  if (kbHit) return kbHit;

  // 4. Local Qwen3 ONNX if downloaded by user (never fake placeholder text!)
  if (mode !== 'online-only') {
    const qwenHit = await tryRunLocalQwen3(effectiveQuery, history, lang);
    if (qwenHit) return qwenHit;
  }

  // 5. Honest uncertainty / missing model report
  const dm = new ModelDownloadManager();
  const hasQwen = dm.getStates()['qwen3-0.6b-onnx-q4f16']?.status === 'ready';

  if (mode === 'local-only' || !isOnline) {
    return {
      reply:
        lang === 'en'
          ? hasQwen
            ? 'Local AI could not produce a confident answer for this query. Try rephrasing or switch to Hybrid mode when online.'
            : 'I am in Offline mode and this topic is outside my built-in knowledge base. Download Qwen3 0.6B in Model Manager for open-ended offline answers, or switch to Hybrid mode online.'
          : hasQwen
            ? 'অফলাইন Qwen3 মডেল থেকে এই প্রশ্নের নিশ্চিত উত্তর তৈরি করা যায়নি। প্রশ্নটি একটু সহজ করে বলুন অথবা অনলাইনে Hybrid মোড ব্যবহার করুন।'
            : 'আমি এখন অফলাইনে আছি এবং এই বিষয়টি বিল্ট-ইন অফলাইন জ্ঞানকোষে নেই। ইন্টারনেট ছাড়া যেকোনো প্রশ্নের উত্তরের জন্য মডেল ম্যানেজার থেকে Qwen3 0.6B নামাতে পারেন অথবা অনলাইনে Hybrid মোড চালু করুন।',
      category: 'অফলাইন সীমাবদ্ধতা',
      status: 'info',
      verification: 'limited',
      engineUsed: 'Honest Fallback',
    };
  }

  return {
    reply:
      lang === 'en'
        ? `I could not find a verified public summary for "${extractCleanTopic(effectiveQuery) || query}". Would you like me to search Google for this?`
        : `"${extractCleanTopic(effectiveQuery) || query}" সম্পর্কে যাচাইকৃত কোনো তথ্য পাওয়া যায়নি। চাইলে নাম বা প্রশ্নটি আরেকটু স্পষ্ট করে বলুন।`,
    category: 'অনিশ্চিত ফলাফল',
    status: 'info',
    verification: 'limited',
    engineUsed: 'Verified Search Miss',
    card: {
      type: 'action',
      title: 'যাচাইকৃত তথ্য পাওয়া যায়নি (Limited)',
      primaryValue: extractCleanTopic(effectiveQuery) || query,
      actionUrl: `https://www.google.com/search?q=${encodeURIComponent(effectiveQuery)}`,
      actionLabel: 'গুগলে নিজে যাচাই করুন',
    },
  };
}
