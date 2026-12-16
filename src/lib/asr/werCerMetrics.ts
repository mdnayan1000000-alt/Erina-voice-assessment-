export interface WerCerEvaluation {
  wer: number; // percentage 0..100+
  cer: number; // percentage 0..100+
  wordAccuracy: number; // percentage 0..100
  charAccuracy: number; // percentage 0..100
  substitutions: number;
  deletions: number;
  insertions: number;
  refWordCount: number;
  hypWordCount: number;
  refCharCount: number;
}

export interface AsrQualityScenario {
  id: string;
  titleBn: string;
  categoryBn: string;
  languageHint: string;
  referenceText: string;
  guidanceBn: string;
}

export const QUALITY_CONTROL_SCENARIOS: AsrQualityScenario[] = [
  {
    id: 'clean-bn',
    titleBn: '১. পরিষ্কার বাংলা উচ্চারণ',
    categoryBn: 'বাংলা মানদণ্ড',
    languageHint: 'bn-BD',
    referenceText: 'আজ ঢাকার আবহাওয়া খুবই সুন্দর এবং আকাশ পরিষ্কার রয়েছে',
    guidanceBn: 'স্বাভাবিক গতিতে স্পষ্ট করে বাক্যটি পড়ুন।',
  },
  {
    id: 'fast-bn',
    titleBn: '২. দ্রুত বাংলা কথা',
    categoryBn: 'গতি পরীক্ষা',
    languageHint: 'bn-BD',
    referenceText: 'আমাকে এখনই বাজারে যেতে হবে তাই পাঁচ মিনিটের মধ্যে তৈরি হও',
    guidanceBn: 'স্বাভাবিকের চেয়ে কিছুটা দ্রুত গতিতে একটানা বলুন।',
  },
  {
    id: 'slow-bn',
    titleBn: '৩. ধীর বাংলা কথা',
    categoryBn: 'ধীর উচ্চারণ',
    languageHint: 'bn-BD',
    referenceText: 'অনুগ্রহ করে আমার জন্য একটি নোট সংরক্ষণ করে রাখো',
    guidanceBn: 'প্রতিটি শব্দের পর সামান্য থেমে ধীরে বলুন।',
  },
  {
    id: 'mixed-bn-en',
    titleBn: '৪. বাংলা ও ইংরেজি মিশ্র কথা',
    categoryBn: 'Code-Switching',
    languageHint: 'bn-BD',
    referenceText: 'আমি আগামীকাল অফিসের মিটিংয়ে প্রেজেন্টেশন এবং রিপোর্ট সাবমিট করবো',
    guidanceBn: 'বাংলা বাক্যের মাঝে ইংরেজি শব্দ স্বাভাবিকভাবে বলুন।',
  },
  {
    id: 'banglish',
    titleBn: '৫. Banglish',
    categoryBn: 'Romanized Bangla',
    languageHint: 'banglish',
    referenceText: 'ami ekhon basay jacchi tomar sathe pore kotha bolbo',
    guidanceBn: 'বাংলিশ উচ্চারণে অথবা ইংরেজি/বাংলিশ মোডে বলুন।',
  },
  {
    id: 'hindi',
    titleBn: '৬. Hindi',
    categoryBn: 'হিন্দি সমর্থন',
    languageHint: 'hi-IN',
    referenceText: 'आज मौसम बहुत अच्छा है और मैं घर जा रहा हूँ',
    guidanceBn: 'ভাষা Hindi সিলেক্ট করে বাক্যটি বলুন।',
  },
  {
    id: 'bg-noise',
    titleBn: '৭. Background Noise-সহ কথা',
    categoryBn: 'RNNoise পরীক্ষা',
    languageHint: 'bn-BD',
    referenceText: 'ফ্যান বা আশেপাশের শব্দের মধ্যেও আমার কথা পরিষ্কার বোঝা যাচ্ছে',
    guidanceBn: 'RNNoise চালু রেখে এবং বন্ধ করে তুলনা করুন।',
  },
  {
    id: 'long-sentence',
    titleBn: '৮. দীর্ঘ বাক্য',
    categoryBn: 'Continuous Mode',
    languageHint: 'bn-BD',
    referenceText: 'সকালে ঘুম থেকে উঠে আমি এক গ্লাস পানি পান করি তারপর খবর পড়ি এবং কাজের পরিকল্পনা তৈরি করি',
    guidanceBn: 'একটানা সম্পূর্ণ দীর্ঘ বাক্যটি বলুন, মাঝখানে থামবে না।',
  },
  {
    id: 'paused-speech',
    titleBn: '৯. বিরতি দিয়ে কথা বলা',
    categoryBn: 'Silence Handling',
    languageHint: 'bn-BD',
    referenceText: 'প্রথম কাজ শেষ হলে আমাকে জানিয়ো আর দ্বিতীয় কাজটি বিকেলে করো',
    guidanceBn: '"জানিয়ো" বলার পর ২ সেকেন্ড বিরতি নিয়ে বাকি অংশ বলুন।',
  },
  {
    id: 'weak-mic',
    titleBn: '১০. দুর্বল Microphone Input',
    categoryBn: 'AGC ও Gain পরীক্ষা',
    languageHint: 'bn-BD',
    referenceText: 'মাইক্রোফোন থেকে একটু দূরে বা নিচু স্বরে কথা বললেও যেন লেখা ওঠে',
    guidanceBn: 'ফোন থেকে ১ হাত দূরে বা নিচু কণ্ঠে কথা বলে পরীক্ষা করুন।',
  },
];

function normalizeForEvaluation(text: string): string {
  return text
    .toLowerCase()
    .replace(/[।,?!.:;"'()\[\]{}\-—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function editOps<T>(refArr: T[], hypArr: T[]): { s: number; d: number; i: number } {
  const m = refArr.length;
  const n = hypArr.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  const op: Array<Array<'match' | 'sub' | 'del' | 'ins'>> = Array.from({ length: m + 1 }, () =>
    new Array<'match' | 'sub' | 'del' | 'ins'>(n + 1).fill('match')
  );

  for (let i = 1; i <= m; i++) {
    dp[i][0] = i;
    op[i][0] = 'del';
  }
  for (let j = 1; j <= n; j++) {
    dp[0][j] = j;
    op[0][j] = 'ins';
  }

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (refArr[i - 1] === hypArr[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
        op[i][j] = 'match';
      } else {
        const subCost = dp[i - 1][j - 1] + 1;
        const delCost = dp[i - 1][j] + 1;
        const insCost = dp[i][j - 1] + 1;

        if (subCost <= delCost && subCost <= insCost) {
          dp[i][j] = subCost;
          op[i][j] = 'sub';
        } else if (delCost <= insCost) {
          dp[i][j] = delCost;
          op[i][j] = 'del';
        } else {
          dp[i][j] = insCost;
          op[i][j] = 'ins';
        }
      }
    }
  }

  let s = 0;
  let d = 0;
  let i = 0;
  let r = m;
  let h = n;
  while (r > 0 || h > 0) {
    const curr = op[r][h];
    if (curr === 'match') {
      r--;
      h--;
    } else if (curr === 'sub') {
      s++;
      r--;
      h--;
    } else if (curr === 'del') {
      d++;
      r--;
    } else {
      i++;
      h--;
    }
  }

  return { s, d, i };
}

export function evaluateWerCer(referenceText: string, hypothesisText: string): WerCerEvaluation {
  const normRef = normalizeForEvaluation(referenceText);
  const normHyp = normalizeForEvaluation(hypothesisText);

  const refWords = normRef ? normRef.split(' ') : [];
  const hypWords = normHyp ? normHyp.split(' ') : [];

  const wordOps = editOps(refWords, hypWords);
  const totalWordErr = wordOps.s + wordOps.d + wordOps.i;
  const wer = refWords.length === 0 ? 0 : (totalWordErr / refWords.length) * 100;

  const refChars = Array.from(normRef);
  const hypChars = Array.from(normHyp);
  const charOps = editOps(refChars, hypChars);
  const totalCharErr = charOps.s + charOps.d + charOps.i;
  const cer = refChars.length === 0 ? 0 : (totalCharErr / refChars.length) * 100;

  return {
    wer: Number(wer.toFixed(1)),
    cer: Number(cer.toFixed(1)),
    wordAccuracy: Number(Math.max(0, 100 - wer).toFixed(1)),
    charAccuracy: Number(Math.max(0, 100 - cer).toFixed(1)),
    substitutions: wordOps.s,
    deletions: wordOps.d,
    insertions: wordOps.i,
    refWordCount: refWords.length,
    hypWordCount: hypWords.length,
    refCharCount: refChars.length,
  };
}
