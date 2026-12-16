import {
  AiBrainMode,
  AnswerVerificationLevel,
  ConversationTurn,
  runHybridAiQuery,
} from './ai/hybridAiBrain';

export interface IrinaContact {
  id: string;
  name: string;
  phone: string;
}

export interface IrinaNote {
  id: string;
  text: string;
  createdAt: number;
}

export interface IrinaTimer {
  id: string;
  label: string;
  totalSec: number;
  endsAt: number;
  kind?: 'timer' | 'alarm';
}

export interface CustomCommandRule {
  id: string;
  phrase: string;
  actionType: 'reply' | 'url';
  payload: string;
}

export interface RichCardData {
  type: 'weather' | 'math' | 'knowledge' | 'routine' | 'action' | 'timer';
  title: string;
  primaryValue: string;
  subtitle?: string;
  details?: Array<{ label: string; value: string }>;
  actionUrl?: string;
  actionLabel?: string;
}

export interface PendingConfirmationAction {
  id: string;
  kind: 'call' | 'sms' | 'whatsapp' | 'clear-notes' | 'clear-memory';
  promptText: string;
  targetLabel: string;
  url?: string;
  category: string;
}

export interface CommandLogEntry {
  id: string;
  heard: string;
  reply: string;
  category: string;
  timestamp: number;
  status: 'ok' | 'info' | 'error';
  verification?: AnswerVerificationLevel;
  engineUsed?: string;
  card?: RichCardData;
}

export interface CommandExecutionContext {
  contacts: IrinaContact[];
  notes: IrinaNote[];
  customRules: CustomCommandRule[];
  userCoords: { lat: number; lon: number } | null;
  lastReply: string;
  aiMode?: AiBrainMode;
  conversationMemory?: ConversationTurn[];
  isOnline?: boolean;
  languageHint?: string;
  addNote: (text: string) => void;
  clearNotes: () => void;
  addTimer: (label: string, seconds: number, kind?: 'timer' | 'alarm') => void;
  clearTimers: () => void;
  toggleTorch: (on: boolean) => Promise<boolean>;
  stopListening: () => void;
  clearLogs: () => void;
  clearConversationMemory?: () => void;
}

export interface CommandExecutionResult {
  reply: string;
  category: string;
  status: 'ok' | 'info' | 'error';
  card?: RichCardData;
  endConversation?: boolean;
  stopAll?: boolean;
  pendingConfirmation?: PendingConfirmationAction;
  verification?: AnswerVerificationLevel;
  engineUsed?: string;
  resolvedTopic?: string;
}

export function isConfirmationResponse(text: string): 'yes' | 'no' | null {
  const lower = text.trim().toLowerCase();
  if (!lower) return null;
  if (
    /^(?:হ্যাঁ|হাঁ|হা|জি|জী|অবশ্যই|ঠিক আছে|করো|কর|দাও|yes|yeah|yep|sure|confirm|ok|okay|do it|हाँ|हां|जी)(?:\s|$|[,.!?\u0964])/i.test(
      lower
    ) ||
    lower.includes('হ্যাঁ কর') ||
    lower.includes('কনফার্ম') ||
    lower.includes('yes please')
  ) {
    return 'yes';
  }
  if (
    /^(?:না|নাহ|থাক|বাদ দাও|বাতিল|ক্যানসেল|দরকার নেই|no|nope|cancel|stop|never mind|नहीं|मत करो)(?:\s|$|[,.!?\u0964])/i.test(
      lower
    )
  ) {
    return 'no';
  }
  return null;
}

export function executeConfirmedAction(
  action: PendingConfirmationAction,
  ctx: CommandExecutionContext
): CommandExecutionResult {
  if (action.kind === 'clear-notes') {
    ctx.clearNotes();
    return {
      reply: 'সব নোট মুছে ফেলা হয়েছে।',
      category: 'নোটস (নিশ্চিতকৃত)',
      status: 'ok',
    };
  }
  if (action.kind === 'clear-memory') {
    ctx.clearConversationMemory?.();
    return {
      reply: 'কথোপকথনের সব স্মৃতি (Conversation Memory) মুছে ফেলা হয়েছে।',
      category: 'মেমোরি (নিশ্চিতকৃত)',
      status: 'ok',
    };
  }
  if (action.url) {
    triggerLinkSafely(action.url);
    return {
      reply:
        action.kind === 'call'
          ? `${action.targetLabel}-কে কল করা হচ্ছে।`
          : action.kind === 'whatsapp'
            ? `${action.targetLabel}-এর WhatsApp চ্যাট খোলা হচ্ছে।`
            : `${action.targetLabel}-কে SMS পাঠানোর স্ক্রিন খোলা হচ্ছে।`,
      category: action.category,
      status: 'ok',
      card: {
        type: 'action',
        title: action.category,
        primaryValue: action.targetLabel,
        actionUrl: action.url,
        actionLabel:
          action.kind === 'call'
            ? 'কল করুন'
            : action.kind === 'whatsapp'
              ? 'WhatsApp খুলুন'
              : 'SMS পাঠান',
      },
    };
  }
  return {
    reply: 'অ্যাকশন সম্পন্ন হয়েছে।',
    category: action.category,
    status: 'ok',
  };
}

const WAKE_VARIANTS = [
  'হ্যালো ইরিনা',
  'হ্যালো এরিনা',
  'হ্যালো রিনা',
  'হেই ইরিনা',
  'হেই এরিনা',
  'হেই রিনা',
  'হেই রিণা',
  'হে ইরিনা',
  'হে এরিনা',
  'হে রিনা',
  'এই ইরিনা',
  'এই এরিনা',
  'এই রিনা',
  'হাই ইরিনা',
  'হাই এরিনা',
  'হাই রিনা',
  'ওহে ইরিনা',
  'ওহে এরিনা',
  'ওকে ইরিনা',
  'हे इरिना',
  'हे एरिना',
  'हेलो इरिना',
  'हेलो एरिना',
  'हाय इरिना',
  'इरिना',
  'एरिना',
  'hey irina',
  'hey erina',
  'hey irena',
  'hey rina',
  'hey arena',
  'hey elena',
  'hey alina',
  'hey irene',
  'hello irina',
  'hello erina',
  'hi irina',
  'hi erina',
  'ok irina',
  'ok erina',
  'ইরিনা',
  'ইরীনা',
  'ইরিন',
  'ইরেনা',
  'এরিনা',
  'এরিণা',
  'হিরিনা',
  'হিরেনা',
  'আইরিনা',
  'আয়রিনা',
  'রিণা',
  'রিনা',
  'irina',
  'erina',
  'irena',
  'arina',
  'arena',
  'alina',
  'elena',
  'irene',
  'rina',
];

const BN_DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

const BN_WORD_NUMBERS: Record<string, number> = {
  এক: 1,
  দুই: 2,
  তিন: 3,
  চার: 4,
  পাঁচ: 5,
  ছয়: 6,
  ছয়: 6,
  সাত: 7,
  আট: 8,
  নয়: 9,
  নয়: 9,
  দশ: 10,
  এগারো: 11,
  বারো: 12,
  পনেরো: 15,
  বিশ: 20,
  পঁচিশ: 25,
  ত্রিশ: 30,
  চল্লিশ: 40,
  পঞ্চাশ: 50,
  ষাট: 60,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
};

const JOKES_BN = [
  'শিক্ষক বললেন: বলতো পৃথিবী ঘুরছে কেন? ছাত্র বললো: স্যার, ফ্যানের বাতাস তো আমাদের গায়েও লাগতে হবে!',
  'এক লোক ডাক্তারকে বললো: ডাক্তার সাহেব, আমার ঘুমের মধ্যে স্বপ্ন দেখা বন্ধ হচ্ছে না। ডাক্তার বললেন: তাহলে চোখ খুলে ঘুমান!',
  'বন্ধু ১: দোস্ত আমার ফোনের চার্জ খুব দ্রুত শেষ হয়। বন্ধু ২: তুই চার্জার লাগিয়ে রাখ, চার্জ আর শেষই হবে না!',
];

const FALLBACK_RATES_TO_BDT: Record<string, number> = {
  USD: 119.5,
  EUR: 129.0,
  GBP: 151.0,
  SAR: 31.8,
  AED: 32.5,
  INR: 1.41,
};

export function normalizeBengaliDigits(text: string): string {
  return text.replace(/[০-৯]/g, (d) => BN_DIGIT_MAP[d] ?? d);
}

export function detectWakeWordInText(rawText: string): {
  detected: boolean;
  remainderCommand: string;
} {
  const lower = rawText.trim().toLowerCase();
  if (!lower) return { detected: false, remainderCommand: '' };

  for (const variant of WAKE_VARIANTS) {
    const idx = lower.indexOf(variant);
    if (idx !== -1) {
      const after = rawText
        .slice(idx + variant.length)
        .replace(/^[\s,।:;\-!?]+/, '')
        .trim();
      return { detected: true, remainderCommand: after };
    }
  }

  return { detected: false, remainderCommand: '' };
}

function stripFollowUpLeadIn(text: string): string {
  return text
    .replace(
      /^(?:now|then|also|and|please|okay|ok|আচ্ছা|এখন|এবার|এরপর|তারপর|আর|দয়া করে|প্লিজ|तो|अब|फिर|प्लीज)\s+/i,
      ''
    )
    .trim();
}

function isPureEnglishOrBanglish(text: string): boolean {
  return !/[\u0980-\u09FF\u0900-\u097F]/.test(text);
}

function isHindiDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

function triggerLinkSafely(href: string) {
  try {
    const a = document.createElement('a');
    a.href = href;
    if (href.startsWith('http://') || href.startsWith('https://')) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } catch {
    // Action card fallback always renders in UI as well
  }
}

function parseNumberFromCommand(text: string): number | null {
  const normalized = normalizeBengaliDigits(text);
  const digitMatch = normalized.match(/(\d+(?:\.\d+)?)/);
  if (digitMatch) {
    return Number(digitMatch[1]);
  }
  const lower = normalized.toLowerCase();
  for (const [word, num] of Object.entries(BN_WORD_NUMBERS)) {
    if (new RegExp(`(?:^|\\s)${word}(?:\\s|$)`).test(lower)) return num;
  }
  return null;
}

function parseAlarmSecondsFromNow(raw: string): { seconds: number; timeLabel: string } | null {
  const norm = normalizeBengaliDigits(raw.toLowerCase());
  const match = norm.match(/(\d{1,2})(?::(\d{2}))?\s*(?:টা|টায়|টায়|am|pm)?/);
  if (!match) return null;

  let hour = Number(match[1]);
  const minute = Number(match[2] ?? '0');
  if (hour > 23 || minute > 59) return null;

  const isMorning = norm.includes('সকাল') || norm.includes('ভোর') || norm.includes('am');
  const isEveningOrNight =
    norm.includes('বিকাল') ||
    norm.includes('সন্ধ্যা') ||
    norm.includes('রাত') ||
    norm.includes('দুপুর') ||
    norm.includes('pm');

  if (isEveningOrNight && hour < 12) hour += 12;
  if (isMorning && hour === 12) hour = 0;

  const now = new Date();
  const target = new Date(now);
  target.setHours(hour, minute, 0, 0);
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }

  const seconds = Math.max(10, Math.round((target.getTime() - now.getTime()) / 1000));
  const timeLabel = target.toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
  return { seconds, timeLabel };
}

function evaluateSimpleMath(raw: string): { reply: string; expr: string; result: string } | null {
  const cleaned = normalizeBengaliDigits(raw.toLowerCase());
  // Prevent ISO date strings like 2026-12-15 from matching subtraction
  if (/\d{4}-\d{1,2}-\d{1,2}/.test(cleaned)) return null;

  const hasMathCue =
    cleaned.includes('যোগ') ||
    cleaned.includes('বিয়োগ') ||
    cleaned.includes('বিয়োগ') ||
    cleaned.includes('গুণ') ||
    cleaned.includes('গুন') ||
    cleaned.includes('ভাগ') ||
    cleaned.includes('শতাংশ') ||
    cleaned.includes('%') ||
    /[+*/]/.test(cleaned) ||
    /\d+\s*-\s*\d+/.test(cleaned);

  if (!hasMathCue) return null;

  // Percentage calculation: "500 এর 20%"
  const pctMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:এর|of)\s*(\d+(?:\.\d+)?)\s*(?:%|শতাংশ|পার্সেন্ট)/);
  if (pctMatch) {
    const base = Number(pctMatch[1]);
    const pct = Number(pctMatch[2]);
    const ans = (base * pct) / 100;
    const formatted = Number.isInteger(ans) ? String(ans) : ans.toFixed(2);
    return {
      reply: `${base}-এর ${pct}% হলো ${formatted}`,
      expr: `${base} × ${pct}%`,
      result: formatted,
    };
  }

  const normalized = cleaned
    .replace(/যোগ|প্লাস|plus/g, '+')
    .replace(/বিয়োগ|বিয়োগ|মাইনাস|minus/g, '-')
    .replace(/গুণ|গুন|times|into/g, '*')
    .replace(/ভাগ|divided by/g, '/');

  const match = normalized.match(/(-?\d+(?:\.\d+)?)\s*([+\-*/])\s*(-?\d+(?:\.\d+)?)/);
  if (!match) return null;

  const a = Number(match[1]);
  const op = match[2];
  const b = Number(match[3]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;

  let ans = 0;
  if (op === '+') ans = a + b;
  else if (op === '-') ans = a - b;
  else if (op === '*') ans = a * b;
  else if (op === '/') {
    if (b === 0) {
      return { reply: 'শূন্য দিয়ে ভাগ করা যায় না।', expr: `${a} ÷ 0`, result: 'অনির্ণেয়' };
    }
    ans = a / b;
  }

  const formatted = Number.isInteger(ans) ? String(ans) : ans.toFixed(2);
  const symbol = op === '*' ? '×' : op === '/' ? '÷' : op;
  return {
    reply: `উত্তর হলো ${formatted}`,
    expr: `${a} ${symbol} ${b}`,
    result: formatted,
  };
}

function evaluateUnitConversion(raw: string): { reply: string; title: string; result: string } | null {
  const text = normalizeBengaliDigits(raw.toLowerCase());
  const numMatch = text.match(/(-?\d+(?:\.\d+)?)/);
  if (!numMatch) return null;
  const val = Number(numMatch[1]);

  if ((text.includes('কিলোমিটার') || text.includes('km')) && (text.includes('মাইল') || text.includes('mile'))) {
    const res = (val * 0.621371).toFixed(2);
    return { reply: `${val} কিলোমিটার সমান ${res} মাইল।`, title: `${val} কিমি → মাইল`, result: `${res} mi` };
  }
  if ((text.includes('মাইল') || text.includes('mile')) && (text.includes('কিলোমিটার') || text.includes('km'))) {
    const res = (val * 1.60934).toFixed(2);
    return { reply: `${val} মাইল সমান ${res} কিলোমিটার।`, title: `${val} মাইল → কিমি`, result: `${res} km` };
  }
  if ((text.includes('কেজি') || text.includes('kg')) && (text.includes('পাউন্ড') || text.includes('pound'))) {
    const res = (val * 2.20462).toFixed(2);
    return { reply: `${val} কেজি সমান ${res} পাউন্ড।`, title: `${val} কেজি → পাউন্ড`, result: `${res} lb` };
  }
  if ((text.includes('সেলসিয়াস') || text.includes('সেলসিয়াস') || text.includes('celsius')) && text.includes('ফারেনহাইট')) {
    const res = ((val * 9) / 5 + 32).toFixed(1);
    return { reply: `${val} ডিগ্রি সেলসিয়াস সমান ${res} ডিগ্রি ফারেনহাইট।`, title: `${val}°C → °F`, result: `${res}°F` };
  }
  return null;
}

async function evaluateCurrencyConversion(raw: string): Promise<{
  reply: string;
  card: RichCardData;
} | null> {
  const text = normalizeBengaliDigits(raw.toLowerCase());
  const currencyMap: Array<{ keys: string[]; code: string; bnName: string }> = [
    { keys: ['ডলার', 'dollar', 'usd'], code: 'USD', bnName: 'মার্কিন ডলার' },
    { keys: ['ইউরো', 'euro', 'eur'], code: 'EUR', bnName: 'ইউরো' },
    { keys: ['পাউন্ড', 'pound', 'gbp'], code: 'GBP', bnName: 'ব্রিটিশ পাউন্ড' },
    { keys: ['রিয়াল', 'রিয়াল', 'riyal', 'sar'], code: 'SAR', bnName: 'সৌদি রিয়াল' },
    { keys: ['দিরহাম', 'dirham', 'aed'], code: 'AED', bnName: 'দিরহাম' },
    { keys: ['রুপি', 'rupee', 'inr'], code: 'INR', bnName: 'ভারতীয় রুপি' },
  ];

  const found = currencyMap.find((c) => c.keys.some((k) => text.includes(k)));
  if (!found || (!text.includes('টাকা') && !text.includes('bdt') && !text.includes('কত'))) {
    return null;
  }

  const amount = parseNumberFromCommand(text) ?? 1;
  let rateToBdt = FALLBACK_RATES_TO_BDT[found.code] ?? 119.5;
  let sourceNote = 'ক্যাশড রেট';

  try {
    const resp = await fetch(`https://open.er-api.com/v6/latest/${found.code}`);
    if (resp.ok) {
      const data = (await resp.json()) as { rates?: Record<string, number> };
      if (data.rates?.BDT) {
        rateToBdt = data.rates.BDT;
        sourceNote = 'লাইভ এক্সচেঞ্জ রেট';
      }
    }
  } catch {
    // Use fallback rate offline
  }

  const converted = (amount * rateToBdt).toFixed(2);
  return {
    reply: `${amount} ${found.bnName} সমান প্রায় ${converted} টাকা।`,
    card: {
      type: 'math',
      title: `কারেন্সি কনভার্টার · ${sourceNote}`,
      primaryValue: `৳${converted}`,
      subtitle: `${amount} ${found.code} = ${converted} BDT (১ ${found.code} ≈ ৳${rateToBdt.toFixed(2)})`,
    },
  };
}

async function fetchLiveWeather(coords: { lat: number; lon: number } | null): Promise<{
  reply: string;
  card: RichCardData;
}> {
  const lat = coords?.lat ?? 23.8103;
  const lon = coords?.lon ?? 90.4125;
  const areaLabel = coords ? 'আপনার বর্তমান লোকেশনের' : 'ঢাকার';

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code&timezone=auto`;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error('Weather API unavailable');
  const data = (await resp.json()) as {
    current?: {
      temperature_2m?: number;
      relative_humidity_2m?: number;
      apparent_temperature?: number;
      wind_speed_10m?: number;
      weather_code?: number;
    };
  };
  const cur = data.current;
  if (!cur) throw new Error('No weather data');

  const temp = Math.round(cur.temperature_2m ?? 0);
  const feels = Math.round(cur.apparent_temperature ?? temp);
  const humidity = Math.round(cur.relative_humidity_2m ?? 0);
  const wind = Math.round(cur.wind_speed_10m ?? 0);
  const code = cur.weather_code ?? 0;

  let condition = 'পরিষ্কার আকাশ';
  if (code >= 95) condition = 'বজ্রসহ বৃষ্টি';
  else if (code >= 61) condition = 'বৃষ্টি হচ্ছে';
  else if (code >= 45) condition = 'কুয়াশাচ্ছন্ন';
  else if (code >= 1) condition = 'আংশিক মেঘলা';

  return {
    reply: `${areaLabel} আবহাওয়া এখন ${condition}, তাপমাত্রা ${temp} ডিগ্রি সেলসিয়াস।`,
    card: {
      type: 'weather',
      title: `${coords ? 'বর্তমান লোকেশন' : 'ঢাকা'} · লাইভ আবহাওয়া`,
      primaryValue: `${temp}°C`,
      subtitle: condition,
      details: [
        { label: 'অনুভূত', value: `${feels}°C` },
        { label: 'আর্দ্রতা', value: `${humidity}%` },
        { label: 'বাতাস', value: `${wind} km/h` },
      ],
    },
  };
}

export async function executeIrinaCommand(
  rawCommand: string,
  ctx: CommandExecutionContext
): Promise<CommandExecutionResult> {
  const cleaned = stripFollowUpLeadIn(rawCommand.trim());
  const lower = cleaned.toLowerCase();
  const preferEn = isPureEnglishOrBanglish(cleaned);
  const preferHi = isHindiDevanagari(cleaned);

  if (!cleaned) {
    return {
      reply: 'কিছু শুনতে পাইনি, অনুগ্রহ করে আবার বলুন।',
      category: 'Empty',
      status: 'info',
    };
  }

  // 1. User custom rules first
  for (const rule of ctx.customRules) {
    const phrase = rule.phrase.trim().toLowerCase();
    if (phrase && lower.includes(phrase)) {
      if (rule.actionType === 'url') {
        triggerLinkSafely(rule.payload);
        return {
          reply: `${rule.phrase} চালু করা হচ্ছে।`,
          category: 'কাস্টম রুল',
          status: 'ok',
          card: {
            type: 'action',
            title: 'কাস্টম অ্যাকশন',
            primaryValue: rule.phrase,
            actionUrl: rule.payload,
            actionLabel: 'লিংক খুলুন',
          },
        };
      }
      return {
        reply: rule.payload,
        category: 'কাস্টম রুল',
        status: 'ok',
      };
    }
  }

  // 2. Google Assistant Routines (Good Morning / Good Night)
  if (lower.includes('গুড মর্নিং') || lower.includes('শুভ সকাল') || lower.includes('good morning')) {
    const timeStr = new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
    const dateStr = new Date().toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long' });
    let weatherShort = '';
    try {
      const w = await fetchLiveWeather(ctx.userCoords);
      weatherShort = w.reply;
    } catch {
      weatherShort = 'অফলাইনে থাকায় আবহাওয়া পাওয়া যায়নি।';
    }
    const noteInfo =
      ctx.notes.length > 0 ? `আপনার ${ctx.notes.length}টি নোট সেভ করা আছে।` : 'আজ কোনো পেন্ডিং নোট নেই।';
    return {
      reply: `শুভ সকাল! এখন সময় ${timeStr}, আজ ${dateStr}। ${weatherShort} ${noteInfo}`,
      category: 'মর্নিং রুটিন',
      status: 'ok',
      card: {
        type: 'routine',
        title: 'গুড মর্নিং রুটিন',
        primaryValue: timeStr,
        subtitle: dateStr,
        details: [
          { label: 'নোটস', value: `${ctx.notes.length}টি` },
          { label: 'আবহাওয়া', value: weatherShort.slice(0, 28) + '...' },
        ],
      },
    };
  }

  if (lower.includes('গুড নাইট') || lower.includes('শুভ রাত্রি') || lower.includes('good night')) {
    await ctx.toggleTorch(false);
    return {
      reply: 'শুভ রাত্রি! ফ্ল্যাশলাইট বন্ধ রাখা হয়েছে। কোনো অ্যালার্ম লাগলে বলবেন।',
      category: 'নাইট রুটিন',
      status: 'ok',
    };
  }

  // 3. Repeat / Copy Last Answer
  if (lower.includes('আবার বল') || lower.includes('repeat')) {
    return {
      reply: ctx.lastReply || 'আগে কোনো উত্তর দেওয়া হয়নি।',
      category: 'রিপিট',
      status: 'info',
    };
  }

  if (lower.includes('কপি কর') || lower.includes('copy')) {
    if (ctx.lastReply && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(ctx.lastReply);
        return {
          reply: 'সর্বশেষ উত্তর ক্লিপবোর্ডে কপি করা হয়েছে।',
          category: 'ক্লিপবোর্ড',
          status: 'ok',
        };
      } catch {
        // ignore
      }
    }
  }

  // 4. Conversational Greetings & Jokes
  if (lower.includes('তুমি কে') || lower.includes('তোমার নাম') || lower.includes('who are you')) {
    return {
      reply: 'আমি ইরিনা, আপনার ব্যক্তিগত মোবাইল ভয়েস অ্যাসিস্ট্যান্ট। কল, নোট, টাইমার, অ্যালার্ম, আবহাওয়া, কারেন্সি হিসাব ও যেকোনো প্রশ্নে আমাকে ডাকতে পারেন।',
      category: 'পরিচিতি',
      status: 'ok',
    };
  }

  if (lower.includes('কেমন আছ') || lower.includes('how are you')) {
    return {
      reply: 'আমি একদম ভালো আছি! বলুন, কীভাবে আপনাকে সাহায্য করতে পারি?',
      category: 'কথোপকথন',
      status: 'ok',
    };
  }

  if (
    lower.includes('ধন্যবাদ') ||
    lower.includes('thank') ||
    lower.includes('thanks') ||
    lower.includes('that is all') ||
    lower.includes("that's all") ||
    lower.includes('আর কিছু না') ||
    lower.includes('bye erina') ||
    lower.includes('bye irina')
  ) {
    return {
      reply: preferEn
        ? 'You are welcome. Say Hey Erina anytime you need me.'
        : preferHi
          ? 'आपका स्वागत है! ज़रूरत होने पर हे इरिना बोलें।'
          : 'আপনাকেও ধন্যবাদ! প্রয়োজনে আবার হেই ইরিনা বলবেন।',
      category: 'কথোপকথন',
      status: 'ok',
      endConversation: true,
    };
  }

  if (lower.includes('জোক') || lower.includes('কৌতুক') || lower.includes('joke') || lower.includes('হাসির')) {
    const joke = JOKES_BN[Math.floor(Math.random() * JOKES_BN.length)];
    return { reply: joke, category: 'বিনোদন', status: 'ok' };
  }

  // 5. Standby vs Full Sleep / Stop
  if (
    lower === 'standby' ||
    lower.includes('স্ট্যান্ডবাই') ||
    lower.includes('কথা শেষ') ||
    lower.includes('go back to standby')
  ) {
    return {
      reply: preferEn
        ? 'Okay, returning to standby.'
        : 'ঠিক আছে, স্ট্যান্ডবাই মোডে যাচ্ছি।',
      category: 'সিস্টেম',
      status: 'info',
      endConversation: true,
    };
  }

  if (
    lower.includes('বন্ধ কর') ||
    lower.includes('চুপ থাক') ||
    lower.includes('ঘুমাও') ||
    lower.includes('stop listening') ||
    lower.includes('go to sleep') ||
    lower.includes('turn off mic') ||
    lower.includes('बंद करो')
  ) {
    ctx.stopListening();
    return {
      reply: preferEn
        ? 'Okay, turning the microphone off.'
        : preferHi
          ? 'ठीक है, मैं माइक्रोफ़ोन बंद कर रही हूँ।'
          : 'ঠিক আছে, আমি মাইক্রোফোন বন্ধ করছি। প্রয়োজনে আবার চালু করবেন।',
      category: 'সিস্টেম',
      status: 'info',
      stopAll: true,
      endConversation: true,
    };
  }

  // 6. Flashlight / Torch
  if (lower.includes('টর্চ') || lower.includes('ফ্ল্যাশ') || lower.includes('flashlight') || lower.includes('torch')) {
    const turnOff = lower.includes('বন্ধ') || lower.includes('অফ') || lower.includes('off');
    const ok = await ctx.toggleTorch(!turnOff);
    if (ok) {
      return {
        reply: turnOff ? 'ফ্ল্যাশলাইট বন্ধ করা হয়েছে।' : 'ফ্ল্যাশলাইট চালু করা হয়েছে।',
        category: 'ডিভাইস টর্চ',
        status: 'ok',
      };
    }
    return {
      reply: 'এই ডিভাইস বা ব্রাউজারে ফ্ল্যাশলাইট কন্ট্রোল সমর্থিত নয়।',
      category: 'ডিভাইস টর্চ',
      status: 'error',
    };
  }

  // 7. Clock Alarms ("সকাল ৭টায় অ্যালার্ম দাও") & Countdown Timers
  if (lower.includes('অ্যালার্ম') || lower.includes('alarm')) {
    if (lower.includes('বন্ধ') || lower.includes('cancel')) {
      ctx.clearTimers();
      return { reply: 'সব অ্যালার্ম ও টাইমার বাতিল করা হয়েছে।', category: 'অ্যালার্ম', status: 'ok' };
    }
    const parsedAlarm = parseAlarmSecondsFromNow(cleaned);
    if (parsedAlarm) {
      ctx.addTimer(`${parsedAlarm.timeLabel} অ্যালার্ম`, parsedAlarm.seconds, 'alarm');
      return {
        reply: `${parsedAlarm.timeLabel}-এর জন্য অ্যালার্ম সেট করা হয়েছে।`,
        category: 'অ্যালার্ম',
        status: 'ok',
        card: {
          type: 'timer',
          title: 'অ্যালার্ম সেট হয়েছে',
          primaryValue: parsedAlarm.timeLabel,
          subtitle: 'সময় হলে রিং ও নোটিফিকেশন বাজবে',
        },
      };
    }
  }

  if (lower.includes('টাইমার') || lower.includes('timer')) {
    if (lower.includes('বন্ধ') || lower.includes('cancel') || lower.includes('clear')) {
      ctx.clearTimers();
      return { reply: 'সব সক্রিয় টাইমার বাতিল করা হয়েছে।', category: 'টাইমার', status: 'ok' };
    }
    const num = parseNumberFromCommand(cleaned) ?? 1;
    const isSeconds = lower.includes('সেকেন্ড') || lower.includes('second');
    const isHours = lower.includes('ঘণ্টা') || lower.includes('ঘন্টা') || lower.includes('hour');
    const seconds = isHours ? num * 3600 : isSeconds ? num : num * 60;
    const unitLabel = isHours ? 'ঘণ্টা' : isSeconds ? 'সেকেন্ড' : 'মিনিট';
    ctx.addTimer(`${num} ${unitLabel} টাইমার`, seconds, 'timer');
    return {
      reply: `${num} ${unitLabel}-এর টাইমার সেট করা হয়েছে।`,
      category: 'টাইমার',
      status: 'ok',
      card: {
        type: 'timer',
        title: 'কাউন্টডাউন টাইমার',
        primaryValue: `${num} ${unitLabel}`,
        subtitle: 'লাইভ টাইমার চালু হয়েছে',
      },
    };
  }

  // 8. Phone Call / WhatsApp / SMS
  if (
    lower.includes('কল') ||
    lower.includes('ফোন') ||
    lower.includes('call') ||
    lower.includes('হোয়াটসঅ্যাপ') ||
    lower.includes('হোয়াটসঅ্যাপ') ||
    lower.includes('whatsapp') ||
    lower.includes('মেসেজ') ||
    lower.includes('এসএমএস') ||
    lower.includes('sms')
  ) {
    const matchedContact = ctx.contacts.find((c) => lower.includes(c.name.toLowerCase()));
    const phoneDigits = normalizeBengaliDigits(cleaned).replace(/[^\d+]/g, '');
    const targetNumber = matchedContact?.phone || (phoneDigits.length >= 6 ? phoneDigits : '');
    const targetLabel = matchedContact?.name || targetNumber;

    if (!targetNumber) {
      return {
        reply: 'কার নাম্বারে যোগাযোগ করব বুঝতে পারিনি। কন্টাক্টস ট্যাবে নাম্বার সেভ করুন বা নাম্বার বলুন।',
        category: 'যোগাযোগ',
        status: 'error',
      };
    }

    if (lower.includes('হোয়াটসঅ্যাপ') || lower.includes('হোয়াটসঅ্যাপ') || lower.includes('whatsapp')) {
      const cleanWa = targetNumber.replace(/[^\d]/g, '');
      const waNum = cleanWa.startsWith('01') ? `88${cleanWa}` : cleanWa;
      const url = `https://wa.me/${waNum}`;
      const prompt = preferEn
        ? `Do you want me to open WhatsApp chat with ${targetLabel}? Say yes or no.`
        : `${targetLabel}-এর WhatsApp চ্যাট খুলব? হ্যাঁ বা না বলুন।`;
      return {
        reply: prompt,
        category: 'নিশ্চিতকরণ · WhatsApp',
        status: 'info',
        pendingConfirmation: {
          id: `wa-${Date.now()}`,
          kind: 'whatsapp',
          promptText: prompt,
          targetLabel,
          url,
          category: 'WhatsApp',
        },
      };
    }

    if (lower.includes('মেসেজ') || lower.includes('এসএমএস') || lower.includes('sms')) {
      const url = `sms:${targetNumber}`;
      const prompt = preferEn
        ? `Do you want me to send an SMS to ${targetLabel}? Say yes or no.`
        : `${targetLabel}-কে SMS পাঠানোর স্ক্রিন খুলব? হ্যাঁ বা না বলুন।`;
      return {
        reply: prompt,
        category: 'নিশ্চিতকরণ · SMS',
        status: 'info',
        pendingConfirmation: {
          id: `sms-${Date.now()}`,
          kind: 'sms',
          promptText: prompt,
          targetLabel,
          url,
          category: 'SMS',
        },
      };
    }

    const telUrl = `tel:${targetNumber}`;
    const prompt = preferEn
      ? `Do you want me to call ${targetLabel}? Say yes or no.`
      : `${targetLabel}-কে (${targetNumber}) কল করব? হ্যাঁ বা না বলুন।`;
    return {
      reply: prompt,
      category: 'নিশ্চিতকরণ · ফোন কল',
      status: 'info',
      pendingConfirmation: {
        id: `call-${Date.now()}`,
        kind: 'call',
        promptText: prompt,
        targetLabel,
        url: telUrl,
        category: 'ফোন কল',
      },
    };
  }

  // 9. Notes & Lists (Deletion requires confirmation!)
  if (lower.includes('নোট মুছ') || lower.includes('delete note') || lower.includes('clear note')) {
    if (ctx.notes.length === 0) {
      return { reply: 'মুছে ফেলার মতো কোনো নোট নেই।', category: 'নোটস', status: 'info' };
    }
    const prompt = preferEn
      ? `Are you sure you want to delete all ${ctx.notes.length} notes? Say yes or no.`
      : `আপনার সংরক্ষিত ${ctx.notes.length}টি নোটই স্থায়ীভাবে মুছে ফেলব? হ্যাঁ বা না বলুন।`;
    return {
      reply: prompt,
      category: 'নিশ্চিতকরণ · নোটস',
      status: 'info',
      pendingConfirmation: {
        id: `notes-${Date.now()}`,
        kind: 'clear-notes',
        promptText: prompt,
        targetLabel: `${ctx.notes.length}টি নোট`,
        category: 'নোটস',
      },
    };
  }

  if (lower.includes('নোট পড়') || lower.includes('নোট দেখ') || lower.includes('read note')) {
    if (ctx.notes.length === 0) {
      return { reply: 'আপনার কোনো নোট সেভ করা নেই।', category: 'নোটস', status: 'info' };
    }
    const summary = ctx.notes
      .slice(0, 3)
      .map((n, i) => `${i + 1}. ${n.text}`)
      .join(' ');
    return { reply: `আপনার সর্বশেষ নোটগুলো হলো: ${summary}`, category: 'নোটস', status: 'ok' };
  }

  if (
    lower.includes('নোট লেখ') ||
    lower.includes('নোট কর') ||
    lower.includes('লিখে রাখ') ||
    lower.includes('মনে করিয়ে') ||
    lower.includes('মনে করিয়ে') ||
    lower.includes('note') ||
    lower.includes('remember')
  ) {
    const content = cleaned
      .replace(/(?:নোট লেখো|নোট লেখ|নোট করো|নোট কর|লিখে রাখো|লিখে রাখ|মনে করিয়ে দাও|মনে করিয়ে দাও|take a note|note|remember)/gi, '')
      .trim();
    if (!content) {
      return {
        reply: 'নোটের লেখাটি বলুন, যেমন: নোট লেখো দুধ কিনতে হবে।',
        category: 'নোটস',
        status: 'info',
      };
    }
    ctx.addNote(content);
    return { reply: `নোট সেভ করা হয়েছে: ${content}`, category: 'নোটস', status: 'ok' };
  }

  // 10. Time, Date & Battery
  if (lower.includes('কয়টা বাজে') || lower.includes('কয়টা বাজে') || lower.includes('সময়') || lower.includes('সময়') || /\btime\b/.test(lower)) {
    const nowStr = new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
    return {
      reply: `এখন সময় ${nowStr}`,
      category: 'সময়',
      status: 'ok',
      card: { type: 'math', title: 'বর্তমান সময়', primaryValue: nowStr },
    };
  }

  if (lower.includes('তারিখ') || lower.includes('কী বার') || lower.includes('কি বার') || /\bdate\b/.test(lower)) {
    const dateStr = new Date().toLocaleDateString('bn-BD', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    return {
      reply: `আজ ${dateStr}`,
      category: 'তারিখ',
      status: 'ok',
      card: { type: 'math', title: 'আজকের তারিখ', primaryValue: dateStr },
    };
  }

  if (lower.includes('ব্যাটারি') || lower.includes('চার্জ') || lower.includes('battery')) {
    const nav = navigator as unknown as {
      getBattery?: () => Promise<{ level: number; charging: boolean }>;
    };
    if (nav.getBattery) {
      try {
        const bat = await nav.getBattery();
        const pct = Math.round(bat.level * 100);
        const chargingText = bat.charging ? ' এবং চার্জ হচ্ছে' : '';
        return {
          reply: `ডিভাইসে এখন ${pct} শতাংশ চার্জ আছে${chargingText}।`,
          category: 'ব্যাটারি',
          status: 'ok',
          card: {
            type: 'math',
            title: 'ডিভাইস ব্যাটারি',
            primaryValue: `${pct}%`,
            subtitle: bat.charging ? 'চার্জার সংযুক্ত আছে' : 'ব্যাটারি মোড',
          },
        };
      } catch {
        // fallback below
      }
    }
    return {
      reply: 'এই ব্রাউজারে ব্যাটারির তথ্য সরাসরি পড়া যাচ্ছে না।',
      category: 'ব্যাটারি',
      status: 'info',
    };
  }

  // 11. Live Weather
  if (lower.includes('আবহাওয়া') || lower.includes('আবহাওয়া') || lower.includes('তাপমাত্রা') || lower.includes('বৃষ্টি') || lower.includes('weather')) {
    try {
      const weather = await fetchLiveWeather(ctx.userCoords);
      return {
        reply: weather.reply,
        category: 'লাইভ আবহাওয়া',
        status: 'ok',
        card: weather.card,
      };
    } catch {
      const url = `https://www.google.com/search?q=${encodeURIComponent('weather today ' + cleaned)}`;
      triggerLinkSafely(url);
      return {
        reply: 'অফলাইনে থাকায় গুগলে আবহাওয়ার লিংক খোলা হচ্ছে।',
        category: 'আবহাওয়া',
        status: 'info',
        card: {
          type: 'action',
          title: 'আবহাওয়া',
          primaryValue: 'গুগল ওয়েদার',
          actionUrl: url,
          actionLabel: 'ব্রাউজারে দেখুন',
        },
      };
    }
  }

  // 12. Live Currency, Unit Conversion & Math
  const currencyAns = await evaluateCurrencyConversion(cleaned);
  if (currencyAns) {
    return {
      reply: currencyAns.reply,
      category: 'কারেন্সি কনভার্টার',
      status: 'ok',
      card: currencyAns.card,
    };
  }

  const unitAns = evaluateUnitConversion(cleaned);
  if (unitAns) {
    return {
      reply: unitAns.reply,
      category: 'ইউনিট কনভার্টার',
      status: 'ok',
      card: { type: 'math', title: unitAns.title, primaryValue: unitAns.result },
    };
  }

  const mathAns = evaluateSimpleMath(cleaned);
  if (mathAns) {
    return {
      reply: mathAns.reply,
      category: 'ক্যালকুলেটর',
      status: 'ok',
      card: {
        type: 'math',
        title: `হিসাব · ${mathAns.expr}`,
        primaryValue: mathAns.result,
      },
    };
  }

  // 13. Web & App Launchers
  if (
    lower.includes('ইউটিউব') ||
    lower.includes('यूट्यूब') ||
    lower.includes('youtube')
  ) {
    const query = cleaned
      .replace(
        /(?:ইউটিউবে সার্চ করো|ইউটিউবে|ইউটিউব খোলো|ইউটিউব|यूट्यूब खोलो|यूट्यूब|youtube search|open youtube|youtube|kholo|khol|chalu koro)/gi,
        ''
      )
      .trim();
    const url = query
      ? `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
      : 'https://www.youtube.com';
    triggerLinkSafely(url);
    return {
      reply: query
        ? preferEn
          ? `Searching YouTube for ${query}.`
          : preferHi
            ? `यूट्यूब पर ${query} खोजा जा रहा है।`
            : `ইউটিউবে "${query}" খোঁজা হচ্ছে।`
        : preferEn
          ? 'Opening YouTube.'
          : preferHi
            ? 'यूट्यूब खोला जा रहा है।'
            : 'ইউটিউব খোলা হচ্ছে।',
      category: 'ইউটিউব',
      status: 'ok',
      card: {
        type: 'action',
        title: 'YouTube',
        primaryValue: query || 'YouTube Home',
        actionUrl: url,
        actionLabel: 'YouTube খুলুন',
      },
    };
  }

  if (lower.includes('ম্যাপ') || lower.includes('লোকেশন') || lower.includes('मैप') || lower.includes('map')) {
    const query = cleaned
      .replace(/(?:ম্যাপে দেখো|ম্যাপ খোলো|ম্যাপ|मैप खोलो|मैप|open maps|open map|maps|map)/gi, '')
      .trim();
    const url = query
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
      : 'https://www.google.com/maps';
    triggerLinkSafely(url);
    return {
      reply: query
        ? preferEn
          ? `Showing ${query} on Maps.`
          : `ম্যাপে "${query}" দেখা হচ্ছে।`
        : preferEn
          ? 'Opening Google Maps.'
          : 'গুগল ম্যাপ খোলা হচ্ছে।',
      category: 'ম্যাপ',
      status: 'ok',
      card: {
        type: 'action',
        title: 'Google Maps',
        primaryValue: query || 'বর্তমান ম্যাপ',
        actionUrl: url,
        actionLabel: 'ম্যাপ খুলুন',
      },
    };
  }

  if (
    lower.includes('ফেসবুক') ||
    lower.includes('फेसबुक') ||
    lower.includes('facebook')
  ) {
    const url = 'https://www.facebook.com';
    triggerLinkSafely(url);
    return {
      reply: preferEn
        ? 'Opening Facebook.'
        : preferHi
          ? 'फेसबुक खोला जा रहा है।'
          : 'ফেসবুক খোলা হচ্ছে।',
      category: 'অ্যাপ লঞ্চার',
      status: 'ok',
      card: {
        type: 'action',
        title: 'Facebook',
        primaryValue: 'facebook.com',
        actionUrl: url,
        actionLabel: 'Facebook খুলুন',
      },
    };
  }

  if (
    lower.includes('গুগল') ||
    lower.includes('সার্চ') ||
    lower.includes('খুঁজ') ||
    lower.includes('गूगल') ||
    lower.includes('google') ||
    lower.includes('search')
  ) {
    const query = cleaned
      .replace(
        /(?:গুগলে সার্চ করো|গুগল সার্চ করো|গুগলে|গুগল|সার্চ করো|সার্চ|খুঁজে দাও|गूगल खोलो|गूगल|google search|open google|search for|search|google)/gi,
        ''
      )
      .trim();
    const url = query
      ? `https://www.google.com/search?q=${encodeURIComponent(query)}`
      : 'https://www.google.com';
    triggerLinkSafely(url);
    return {
      reply: query
        ? preferEn
          ? `Searching Google for ${query}.`
          : `গুগলে "${query}" সার্চ করা হচ্ছে।`
        : preferEn
          ? 'Opening Google.'
          : 'গুগল খোলা হচ্ছে।',
      category: 'গুগল সার্চ',
      status: 'ok',
      card: {
        type: 'action',
        title: 'Google Search',
        primaryValue: query || 'Google',
        actionUrl: url,
        actionLabel: 'সার্চ রেজাল্ট দেখুন',
      },
    };
  }

  // Messenger Launcher
  if (lower.includes('মেসেঞ্জার') || lower.includes('messenger')) {
    const url = 'https://www.messenger.com';
    triggerLinkSafely(url);
    return {
      reply: preferEn ? 'Opening Messenger.' : 'মেসেঞ্জার খোলা হচ্ছে।',
      category: 'অ্যাপ লঞ্চার',
      status: 'ok',
      card: {
        type: 'action',
        title: 'Messenger',
        primaryValue: 'messenger.com',
        actionUrl: url,
        actionLabel: 'Messenger খুলুন',
      },
    };
  }

  // Music Search
  if (
    lower.includes('গান') ||
    lower.includes('মিউজিক') ||
    lower.includes('music') ||
    lower.startsWith('play ')
  ) {
    const query = cleaned
      .replace(/(?:গান শোনাও|গান চালাও|গান খোঁজো|গান|মিউজিক|play music|play|search music|music)/gi, '')
      .trim();
    const url = query
      ? `https://music.youtube.com/search?q=${encodeURIComponent(query)}`
      : 'https://music.youtube.com';
    triggerLinkSafely(url);
    return {
      reply: query
        ? preferEn
          ? `Searching music for ${query}.`
          : `"${query}" গান ইউটিউব মিউজিকে খোঁজা হচ্ছে।`
        : preferEn
          ? 'Opening YouTube Music.'
          : 'ইউটিউব মিউজিক খোলা হচ্ছে।',
      category: 'মিউজিক সার্চ',
      status: 'ok',
      card: {
        type: 'action',
        title: 'YouTube Music',
        primaryValue: query || 'Music Search',
        actionUrl: url,
        actionLabel: 'মিউজিক খুলুন',
      },
    };
  }

  // Camera, Wi-Fi, Bluetooth, Volume, Settings (honest browser vs Android OS capability)
  if (lower.includes('ক্যামেরা') || lower.includes('camera')) {
    return {
      reply: preferEn
        ? 'Native Camera intent is handled by CommandProcessor.java in the Android APK; in browser mode, use the Home Camera/Torch button or tap to grant camera access.'
        : 'নেটিভ Android অ্যাপে সরাসরি Camera অ্যাপ খোলে (`CommandProcessor.java`); ব্রাউজারে হোম ট্যাবের ক্যামেরা/টর্চ পারমিশন ব্যবহার করুন।',
      category: 'ডিভাইস ক্যামেরা',
      status: 'info',
    };
  }

  if (
    lower.includes('ওয়াইফাই') ||
    lower.includes('ওয়াইফাই') ||
    lower.includes('wifi') ||
    lower.includes('ব্লুটুথ') ||
    lower.includes('bluetooth') ||
    lower.includes('ভলিউম') ||
    lower.includes('volume') ||
    lower.includes('সেটিংস') ||
    lower.includes('settings')
  ) {
    return {
      reply: preferEn
        ? 'Web browsers cannot directly change Android Wi-Fi, Bluetooth, or system volume. Build the included Android Java+XML pack (CommandProcessor.java) to control system Settings.Panel and AudioManager.'
        : 'ওয়েব ব্রাউজার নিরাপত্তার কারণে ফোনের Wi-Fi, Bluetooth বা সিস্টেম ভলিউম পরিবর্তন করতে পারে না। সেটিংস ট্যাবের Android Java+XML প্রজেক্ট বিল্ড করলে `Settings.Panel` ও `AudioManager` দিয়ে সরাসরি কাজ করবে।',
      category: 'Android সিস্টেম কমান্ড',
      status: 'info',
    };
  }

  if (
    lower.includes('default assistant') ||
    lower.includes('ডিফল্ট অ্যাসিস্ট্যান্ট') ||
    lower.includes('গুগল অ্যাসিস্ট্যান্ট')
  ) {
    return {
      reply:
        'Android Settings > Apps > Default apps > Digital assistant app থেকে Erina সেট করতে **ট্রেইন ও সেটিংস** ট্যাব থেকে সম্পূর্ণ Java+XML প্রজেক্ট ZIP ডাউনলোড করে Android Studio-তে বিল্ড করুন।',
      category: 'Default Digital Assistant',
      status: 'info',
    };
  }

  if (
    lower.includes('মেমোরি মুছ') ||
    lower.includes('ইতিহাস মুছ') ||
    lower.includes('clear memory') ||
    lower.includes('clear history')
  ) {
    const prompt = preferEn
      ? 'Do you want to clear conversation memory? Say yes or no.'
      : 'কথোপকথনের সংরক্ষিত মেমোরি মুছে ফেলব? হ্যাঁ বা না বলুন।';
    return {
      reply: prompt,
      category: 'নিশ্চিতকরণ · মেমোরি',
      status: 'info',
      pendingConfirmation: {
        id: `mem-${Date.now()}`,
        kind: 'clear-memory',
        promptText: prompt,
        targetLabel: 'Conversation Memory',
        category: 'কথোপকথন মেমোরি',
      },
    };
  }

  if (lower.includes('লগ মুছ') || lower.includes('clear log')) {
    ctx.clearLogs();
    return { reply: 'কমান্ড ইতিহাস পরিষ্কার করা হয়েছে।', category: 'সিস্টেম', status: 'ok' };
  }

  // 14. Intelligent Hybrid AI Brain (Local KB + Qwen3 ONNX + Free Verified Wikipedia / DDG / News + Follow-up Memory)
  const brainAnswer = await runHybridAiQuery({
    query: cleaned,
    history: ctx.conversationMemory ?? [],
    mode: ctx.aiMode ?? 'hybrid',
    languageHint: ctx.languageHint ?? (preferEn ? 'en-US' : preferHi ? 'hi-IN' : 'bn-BD'),
    isOnline: ctx.isOnline ?? (typeof navigator !== 'undefined' ? navigator.onLine : true),
  });

  if (brainAnswer.verification !== 'limited' || brainAnswer.card) {
    return {
      reply: brainAnswer.reply,
      category: brainAnswer.category,
      status: brainAnswer.status,
      verification: brainAnswer.verification,
      engineUsed: brainAnswer.engineUsed,
      resolvedTopic: brainAnswer.resolvedTopic,
      card: brainAnswer.card,
    };
  }

  // Keep honest uncertainty reply rather than silently hijacking to a Google tab unless explicitly asked to search
  return {
    reply: brainAnswer.reply,
    category: brainAnswer.category,
    status: brainAnswer.status,
    verification: brainAnswer.verification,
    engineUsed: brainAnswer.engineUsed,
    resolvedTopic: brainAnswer.resolvedTopic,
  };
}
