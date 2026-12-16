import { useState } from 'react';
import { Phone, Plus, Trash2 } from 'lucide-react';
import { CustomCommandRule, IrinaContact } from '../lib/irinaCommandEngine';

interface IrinaCommandsTabProps {
  contacts: IrinaContact[];
  onAddContact: (name: string, phone: string) => void;
  onRemoveContact: (id: string) => void;
  customRules: CustomCommandRule[];
  onAddRule: (phrase: string, actionType: 'reply' | 'url', payload: string) => void;
  onRemoveRule: (id: string) => void;
  onTestCommand: (cmd: string) => void;
}

const EXAMPLE_GROUPS = [
  {
    title: 'ফোন কল, WhatsApp ও SMS',
    items: [
      'হেই ইরিনা, আম্মুকে কল দাও',
      'হেই ইরিনা, আম্মুকে হোয়াটসঅ্যাপ মেসেজ পাঠাও',
      'হেই ইরিনা, আম্মুকে এসএমএস পাঠাও',
    ],
  },
  {
    title: 'আবহাওয়া, জ্ঞানকোষ ও বিনোদন',
    items: [
      'হেই ইরিনা, আজকের আবহাওয়া কেমন?',
      'হেই ইরিনা, রবীন্দ্রনাথ ঠাকুর কে?',
      'হেই ইরিনা, একটা জোক বলো',
      'হেই ইরিনা, ১০ কিলোমিটার সমান কত মাইল?',
    ],
  },
  {
    title: 'মোবাইল কন্ট্রোল, নোটস ও অ্যাপ',
    items: [
      'হেই এরিনা, ফ্ল্যাশলাইট অন করো',
      'হেই ইরিনা, ৫ মিনিটের টাইমার দাও',
      'হেই ইরিনা, ব্যাটারি কত পার্সেন্ট?',
      'হেই ইরিনা, নোট লেখো বাজার থেকে দুধ আনতে হবে',
      'হেই ইরিনা, ২৫ গুণ ১২ কত?',
      'হেই ইরিনা, ইউটিউবে সার্চ করো বাংলা নাটক',
    ],
  },
];

export function IrinaCommandsTab({
  contacts,
  onAddContact,
  onRemoveContact,
  customRules,
  onAddRule,
  onRemoveRule,
  onTestCommand,
}: IrinaCommandsTabProps) {
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  const [rulePhrase, setRulePhrase] = useState('');
  const [ruleType, setRuleType] = useState<'reply' | 'url'>('reply');
  const [rulePayload, setRulePayload] = useState('');

  const handleSaveContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactPhone.trim()) return;
    onAddContact(contactName.trim(), contactPhone.trim());
    setContactName('');
    setContactPhone('');
  };

  const handleSaveRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rulePhrase.trim() || !rulePayload.trim()) return;
    onAddRule(rulePhrase.trim(), ruleType, rulePayload.trim());
    setRulePhrase('');
    setRulePayload('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Contacts & Custom Rules */}
      <div className="lg:col-span-6 space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">ভয়েস কল ও WhatsApp কন্টাক্টস</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              এখানে নাম ও নাম্বার সেভ করলে মুখে নাম বললেই ইরিনা কল বা মেসেজ স্ক্রিন খুলে দেবে।
            </p>
          </div>

          <form onSubmit={handleSaveContact} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="নাম (যেমন: আম্মু)"
              className="sm:col-span-2 min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
            <input
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="নাম্বার (017...)"
              className="sm:col-span-2 min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 min-h-[44px] px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>যোগ</span>
            </button>
          </form>

          {contacts.length === 0 ? (
            <div className="text-xs text-slate-500 py-4 text-center">
              এখনো কোনো কন্টাক্ট যোগ করা হয়নি।
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {contacts.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-700">
                      <Phone className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{c.name}</div>
                      <div className="text-xs font-mono-tabular text-slate-500">{c.phone}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveContact(c.id)}
                    aria-label={`${c.name} মুছুন`}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-red-600 rounded-xl"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">কাস্টম ভয়েস কমান্ড তৈরি করুন</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              যেকোনো নির্দিষ্ট কথা বললে ইরিনা কী উত্তর দেবে বা কোন ওয়েবসাইট/লিংক খুলবে তা ঠিক করে দিন।
            </p>
          </div>

          <form onSubmit={handleSaveRule} className="space-y-2.5">
            <input
              type="text"
              value={rulePhrase}
              onChange={(e) => setRulePhrase(e.target.value)}
              placeholder="ট্রিগার কথা (যেমন: অফিস মোড)"
              className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
            <div className="flex gap-2">
              <select
                value={ruleType}
                onChange={(e) => setRuleType(e.target.value as 'reply' | 'url')}
                className="min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
              >
                <option value="reply">মুখে উত্তর</option>
                <option value="url">লিংক / অ্যাপ খুলুন</option>
              </select>
              <input
                type="text"
                value={rulePayload}
                onChange={(e) => setRulePayload(e.target.value)}
                placeholder={ruleType === 'url' ? 'https://...' : 'ইরিনার উত্তর লিখুন...'}
                className="flex-1 min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                সেভ
              </button>
            </div>
          </form>

          {customRules.length > 0 && (
            <div className="divide-y divide-slate-100 pt-2">
              {customRules.map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">{r.phrase}</div>
                    <div className="text-xs text-slate-500 truncate">
                      {r.actionType === 'url' ? 'লিংক: ' : 'উত্তর: '}
                      {r.payload}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveRule(r.id)}
                    aria-label="রুল মুছুন"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-red-600 rounded-xl shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Supported Voice Command Reference */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="pb-3 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">ইরিনাকে যা যা বলতে পারবেন</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            যেকোনো উদাহরণে ট্যাপ করে সরাসরি টেস্ট করতে পারেন
          </p>
        </div>

        <div className="space-y-5">
          {EXAMPLE_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-500">{group.title}</h3>
              <div className="space-y-2">
                {group.items.map((phrase) => (
                  <button
                    key={phrase}
                    type="button"
                    onClick={() => onTestCommand(phrase.replace(/^ইরিনা,\s*/, ''))}
                    className="w-full min-h-[44px] px-4 py-2.5 text-left text-sm text-slate-800 bg-slate-50 hover:bg-slate-100 rounded-xl transition-colors flex items-center justify-between gap-3"
                  >
                    <span>{phrase}</span>
                    <span className="text-xs font-medium text-teal-700 shrink-0">টেস্ট</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
