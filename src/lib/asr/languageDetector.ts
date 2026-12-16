export type SupportedAsrLanguage =
  | 'auto'
  | 'bn-BD'
  | 'en-US'
  | 'banglish'
  | 'hi-IN'
  | 'hinglish';

export interface DetectedLanguageResult {
  code: 'bn' | 'en' | 'banglish' | 'hi' | 'hinglish' | 'mixed-bn-en' | 'mixed-hi-en';
  labelBn: string;
  confidence: number;
  speechLocale: string;
  whisperLang: 'bengali' | 'english' | 'hindi';
  scripts: {
    bengaliChars: number;
    devanagariChars: number;
    latinChars: number;
  };
}

const BANGLISH_LEXICON = new Set([
  'ami',
  'tumi',
  'apni',
  'tui',
  'amar',
  'tomar',
  'apnar',
  'amader',
  'tomader',
  'kemon',
  'acho',
  'achen',
  'achi',
  'bhalo',
  'valo',
  'kothay',
  'kothai',
  'keno',
  'ki',
  'kobe',
  'kokhon',
  'ekhon',
  'ajke',
  'kal',
  'kalk',
  'korbo',
  'korchi',
  'koro',
  'koren',
  'korcho',
  'jacchi',
  'jabo',
  'ashbo',
  'ashchi',
  'khai',
  'khabo',
  'khabar',
  'lagbe',
  'chai',
  'hobe',
  'hoyeche',
  'hoiche',
  'hoye',
  'parbo',
  'pari',
  'paro',
  'taka',
  'tk',
  'bangla',
  'desh',
  'dhaka',
  'chittagong',
  'sylhet',
  'bhai',
  'apu',
  'dost',
  'bondhu',
  'accha',
  'acha',
  'thik',
  'thak',
  'bolun',
  'bolo',
  'bolte',
  'shuno',
  'shunen',
  'dekho',
  'dekhi',
  'dao',
  'den',
  'nao',
  'nen',
  'eta',
  'ota',
  'kisu',
  'kichu',
  'onek',
  'shob',
  'sob',
  'somoy',
  'shomoy',
  'din',
  'raat',
  'shokal',
  'bikal',
  'shondha',
  'erokhom',
  'erokom',
  'na',
  'nah',
  'naki',
  'toh',
  'to',
  'ar',
  'r',
  'ebong',
  'kintu',
  'tahole',
  'jodi',
  'karon',
  'irina',
  'erina',
]);

const HINGLISH_LEXICON = new Set([
  'main',
  'mein',
  'hum',
  'tum',
  'aap',
  'mera',
  'meri',
  'mere',
  'tera',
  'teri',
  'aapka',
  'aapki',
  'kaise',
  'kaisa',
  'kaisi',
  'kya',
  'kahan',
  'kaha',
  'kab',
  'kyon',
  'kyun',
  'kyunki',
  'hai',
  'hain',
  'hoon',
  'hun',
  'tha',
  'thi',
  'the',
  'hoga',
  'hogi',
  'ho',
  'nahi',
  'nahin',
  'haan',
  'han',
  'theek',
  'thik',
  'achha',
  'accha',
  'badiya',
  'bahut',
  'bohot',
  'karna',
  'karo',
  'kar',
  'raha',
  'rahi',
  'rahe',
  'batao',
  'bataiye',
  'suno',
  'suniye',
  'dekho',
  'dekhiye',
  'jao',
  'aao',
  'chalega',
  'chalo',
  'samjha',
  'samjhe',
  'kuch',
  'sab',
  'yaar',
  'bhai',
  'dost',
  'abhi',
  'aaj',
  'kal',
  'subah',
  'shaam',
  'raat',
  'paise',
  'rupay',
  'rupees',
  'hindi',
  'bharat',
  'india',
  'mujhe',
  'tujhe',
  'hume',
  'unhe',
  'yeh',
  'woh',
  'wo',
  'ye',
  'lekin',
  'magar',
  'phir',
  'fir',
  'aur',
]);

export function mapSelectionToSpeechLocale(
  selected: SupportedAsrLanguage,
  fallbackLocale = 'bn-BD'
): string {
  switch (selected) {
    case 'bn-BD':
      return 'bn-BD';
    case 'en-US':
      return 'en-US';
    case 'banglish':
      return 'en-IN';
    case 'hi-IN':
      return 'hi-IN';
    case 'hinglish':
      return 'en-IN';
    case 'auto':
    default:
      return fallbackLocale;
  }
}

export function mapSelectionToWhisperLanguage(
  selected: SupportedAsrLanguage,
  detected?: DetectedLanguageResult
): 'bengali' | 'english' | 'hindi' | undefined {
  switch (selected) {
    case 'bn-BD':
      return 'bengali';
    case 'en-US':
    case 'banglish':
    case 'hinglish':
      return 'english';
    case 'hi-IN':
      return 'hindi';
    case 'auto':
    default:
      return detected?.whisperLang;
  }
}

export function detectLanguageFromText(text: string): DetectedLanguageResult {
  const clean = text.trim();
  if (!clean) {
    return {
      code: 'bn',
      labelBn: 'বাংলা',
      confidence: 0,
      speechLocale: 'bn-BD',
      whisperLang: 'bengali',
      scripts: { bengaliChars: 0, devanagariChars: 0, latinChars: 0 },
    };
  }

  let bengaliChars = 0;
  let devanagariChars = 0;
  let latinChars = 0;

  for (const ch of clean) {
    const code = ch.charCodeAt(0);
    if (code >= 0x0980 && code <= 0x09ff) {
      bengaliChars += 1;
    } else if (code >= 0x0900 && code <= 0x097f) {
      devanagariChars += 1;
    } else if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
      latinChars += 1;
    }
  }

  const totalScript = Math.max(1, bengaliChars + devanagariChars + latinChars);

  // Mixed Bengali + English
  if (bengaliChars >= 3 && latinChars >= 3) {
    return {
      code: 'mixed-bn-en',
      labelBn: 'বাংলা + English (মিশ্র)',
      confidence: Number(Math.min(0.98, (bengaliChars + latinChars) / totalScript).toFixed(2)),
      speechLocale: 'bn-BD',
      whisperLang: 'bengali',
      scripts: { bengaliChars, devanagariChars, latinChars },
    };
  }

  // Mixed Hindi + English
  if (devanagariChars >= 3 && latinChars >= 3) {
    return {
      code: 'mixed-hi-en',
      labelBn: 'हिन्दी + English (মিশ্র)',
      confidence: Number(Math.min(0.98, (devanagariChars + latinChars) / totalScript).toFixed(2)),
      speechLocale: 'hi-IN',
      whisperLang: 'hindi',
      scripts: { bengaliChars, devanagariChars, latinChars },
    };
  }

  // Pure Bengali script
  if (bengaliChars > devanagariChars && bengaliChars >= latinChars) {
    return {
      code: 'bn',
      labelBn: 'বাংলা (Bangla)',
      confidence: Number(Math.min(0.99, bengaliChars / totalScript + 0.1).toFixed(2)),
      speechLocale: 'bn-BD',
      whisperLang: 'bengali',
      scripts: { bengaliChars, devanagariChars, latinChars },
    };
  }

  // Pure Devanagari Hindi script
  if (devanagariChars > bengaliChars && devanagariChars >= latinChars) {
    return {
      code: 'hi',
      labelBn: 'हिन्दी (Hindi)',
      confidence: Number(Math.min(0.99, devanagariChars / totalScript + 0.1).toFixed(2)),
      speechLocale: 'hi-IN',
      whisperLang: 'hindi',
      scripts: { bengaliChars, devanagariChars, latinChars },
    };
  }

  // Latin script: discriminate between English, Banglish, and Romanized Hindi
  const tokens = clean
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  let banglishHits = 0;
  let hinglishHits = 0;
  for (const tok of tokens) {
    if (BANGLISH_LEXICON.has(tok)) banglishHits += 1;
    if (HINGLISH_LEXICON.has(tok)) hinglishHits += 1;
  }

  if (banglishHits > hinglishHits && banglishHits >= 1) {
    const ratio = banglishHits / Math.max(1, tokens.length);
    return {
      code: 'banglish',
      labelBn: 'Banglish (রোমানাইজড বাংলা)',
      confidence: Number(Math.min(0.95, 0.58 + ratio * 0.4).toFixed(2)),
      speechLocale: 'bn-BD',
      whisperLang: 'bengali',
      scripts: { bengaliChars, devanagariChars, latinChars },
    };
  }

  if (hinglishHits > banglishHits && hinglishHits >= 1) {
    const ratio = hinglishHits / Math.max(1, tokens.length);
    return {
      code: 'hinglish',
      labelBn: 'Romanized Hindi (Hinglish)',
      confidence: Number(Math.min(0.95, 0.58 + ratio * 0.4).toFixed(2)),
      speechLocale: 'hi-IN',
      whisperLang: 'hindi',
      scripts: { bengaliChars, devanagariChars, latinChars },
    };
  }

  return {
    code: 'en',
    labelBn: 'English',
    confidence: Number(Math.min(0.98, 0.72 + (latinChars / totalScript) * 0.25).toFixed(2)),
    speechLocale: 'en-US',
    whisperLang: 'english',
    scripts: { bengaliChars, devanagariChars, latinChars },
  };
}
