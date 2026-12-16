import { IrinaContact } from '../irinaCommandEngine';

export interface CorrectionEdit {
  original: string;
  corrected: string;
  reason: string;
}

export interface SmartCorrectionResult {
  rawText: string;
  correctedText: string;
  edits: CorrectionEdit[];
  lowConfidenceFlag: boolean;
}

const KNOWN_APP_AND_ENTITY_TERMS: Array<{ canonical: string; aliases: string[] }> = [
  { canonical: 'ইরিনা', aliases: ['এরিনা', 'হিরিনা', 'আইরিনা', 'ইরীনা', 'ইরেনা'] },
  { canonical: 'Irina', aliases: ['Erina', 'Irena', 'Arina', 'Irinaa'] },
  { canonical: 'WhatsApp', aliases: ['Whatsup', 'Watsapp', 'Whastapp'] },
  { canonical: 'হোয়াটসঅ্যাপ', aliases: ['হোয়াটসঅ্যাপ', 'হোয়াটস্যাপ', 'ওয়াটসঅ্যাপ'] },
  { canonical: 'YouTube', aliases: ['Youtub', 'Youtupe', 'U-tube'] },
  { canonical: 'ইউটিউব', aliases: ['ইউটিউপ', 'ইওটিউব', 'ইউটুব'] },
  { canonical: 'Google', aliases: ['Gogle', 'Googel', 'Gugel'] },
  { canonical: 'গুগল', aliases: ['গুগোল', 'গুগুল'] },
  { canonical: 'Facebook', aliases: ['Facebok', 'Fesbook'] },
  { canonical: 'ফেসবুক', aliases: ['ফেজবুক', 'ফেইসবুক'] },
  { canonical: 'Telegram', aliases: ['Teligram', 'Telegrame'] },
  { canonical: 'টেলিগ্রাম', aliases: ['টেলীগ্রাম', 'টেলিগাম'] },
  { canonical: 'Gmail', aliases: ['G-mail', 'Gmel'] },
  { canonical: 'ChatGPT', aliases: ['Chat GPT', 'Chatgpt'] },
  { canonical: 'Wikipedia', aliases: ['Wikipidia', 'Wekipedia'] },
];

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

function similarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(a, b) / maxLen;
}

/**
 * Deterministic, meaning-preserving speech post-processor.
 * - Never invents new words or alters sentence intent.
 * - Only normalizes repeated stutters, punctuation spacing, and high-similarity known entity/contact names.
 */
export function applyContextAwareCorrection(params: {
  rawText: string;
  confidence: number;
  contacts: IrinaContact[];
  enabled: boolean;
}): SmartCorrectionResult {
  const raw = params.rawText.trim();
  const lowConfidenceFlag = params.confidence > 0 && params.confidence < 0.55;

  if (!raw || !params.enabled) {
    return {
      rawText: raw,
      correctedText: raw,
      edits: [],
      lowConfidenceFlag,
    };
  }

  const edits: CorrectionEdit[] = [];

  // 1. Clean extra whitespace & spacing before punctuation
  let text = raw
    .replace(/\s+/g, ' ')
    .replace(/\s+([,।?!.:;])/g, '$1')
    .trim();

  // 2. Remove exact consecutive duplicate words (common ASR stutter artifact: "আমি আমি যাব")
  const tokens = text.split(' ');
  const deduped: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const curr = tokens[i];
    const prev = deduped[deduped.length - 1];
    if (prev && curr.toLowerCase() === prev.toLowerCase() && curr.length >= 2) {
      edits.push({
        original: `${prev} ${curr}`,
        corrected: prev,
        reason: 'পুনরাবৃত্তি শব্দ পরিষ্কার',
      });
      continue;
    }
    deduped.push(curr);
  }

  // 3. Exact alias matching for known apps/assistant & high-threshold phonetic contact matching
  const contactList = params.contacts.filter((c) => c.name.trim().length >= 3);

  const correctedTokens = deduped.map((token) => {
    const stripped = token.replace(/[,।?!.:;]+$/g, '');
    const suffix = token.slice(stripped.length);
    const lower = stripped.toLowerCase();

    if (!stripped) return token;

    // Known app/assistant aliases (exact alias match only — never guessing!)
    for (const entry of KNOWN_APP_AND_ENTITY_TERMS) {
      if (entry.aliases.some((alias) => alias.toLowerCase() === lower)) {
        if (stripped !== entry.canonical) {
          edits.push({
            original: stripped,
            corrected: entry.canonical,
            reason: 'অ্যাপ/নাম বানান সংশোধন',
          });
          return entry.canonical + suffix;
        }
      }
    }

    // Context-aware Contact Name match (only when similarity >= 0.78 and confidence isn't absurdly ambiguous)
    for (const contact of contactList) {
      const target = contact.name.trim();
      const targetLower = target.toLowerCase();
      if (lower === targetLower) {
        if (stripped !== target) {
          edits.push({
            original: stripped,
            corrected: target,
            reason: 'কন্টাক্ট নামের বানান মিল',
          });
          return target + suffix;
        }
        return token;
      }

      if (stripped.length >= 3 && target.length >= 3) {
        const sim = similarity(lower, targetLower);
        if (sim >= 0.78 && sim < 1) {
          edits.push({
            original: stripped,
            corrected: target,
            reason: `কন্টাক্ট প্রসঙ্গ (${Math.round(sim * 100)}% মিল)`,
          });
          return target + suffix;
        }
      }
    }

    return token;
  });

  text = correctedTokens.join(' ').trim();

  return {
    rawText: raw,
    correctedText: text || raw,
    edits,
    lowConfidenceFlag,
  };
}
