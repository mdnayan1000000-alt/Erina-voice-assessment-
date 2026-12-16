import { useState } from 'react';
import { Clock, Plus, StickyNote, Trash2, Volume2 } from 'lucide-react';
import { IrinaNote, IrinaTimer } from '../lib/irinaCommandEngine';

interface IrinaNotesTimersTabProps {
  notes: IrinaNote[];
  timers: IrinaTimer[];
  nowMs: number;
  onAddNote: (text: string) => void;
  onRemoveNote: (id: string) => void;
  onClearNotes: () => void;
  onSpeakNotes: () => void;
  onAddTimer: (label: string, seconds: number) => void;
  onCancelTimer: (id: string) => void;
}

export function IrinaNotesTimersTab({
  notes,
  timers,
  nowMs,
  onAddNote,
  onRemoveNote,
  onClearNotes,
  onSpeakNotes,
  onAddTimer,
  onCancelTimer,
}: IrinaNotesTimersTabProps) {
  const [noteInput, setNoteInput] = useState('');

  const handleCreateNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    onAddNote(noteInput.trim());
    setNoteInput('');
  };

  const formatCountdown = (endsAt: number) => {
    const diffSec = Math.max(0, Math.ceil((endsAt - nowMs) / 1000));
    const hrs = Math.floor(diffSec / 3600);
    const mins = Math.floor((diffSec % 3600) / 60);
    const secs = diffSec % 60;
    if (hrs > 0) {
      return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Notes */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <StickyNote className="w-4 h-4 text-teal-700" />
            <h2 className="text-base font-semibold text-slate-900">ভয়েস নোট ও রিমাইন্ডার</h2>
          </div>
          <div className="flex items-center gap-2">
            {notes.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={onSpeakNotes}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>পড়ে শোনাও</span>
                </button>
                <button
                  type="button"
                  onClick={onClearNotes}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>সব মুছুন</span>
                </button>
              </>
            )}
          </div>
        </div>

        <form onSubmit={handleCreateNote} className="flex gap-2">
          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="নতুন নোট লিখুন (অথবা মুখে বলুন: নোট লেখো...)"
            className="flex-1 min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>যোগ</span>
          </button>
        </form>

        {notes.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            কোনো নোট সেভ করা নেই। "ইরিনা, নোট লেখো..." বললে স্বয়ংক্রিয়ভাবে এখানে যোগ হবে।
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {notes.map((n) => (
              <div key={n.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm text-slate-900">{n.text}</div>
                  <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                    {new Date(n.createdAt).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveNote(n.id)}
                  aria-label="নোট মুছুন"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-red-600 rounded-xl shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Timers */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
          <Clock className="w-4 h-4 text-teal-700" />
          <h2 className="text-base font-semibold text-slate-900">কুইক টাইমার ও অ্যালার্ম</h2>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onAddTimer('১ মিনিট টাইমার', 60)}
            className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
          >
            +১ মিনিট
          </button>
          <button
            type="button"
            onClick={() => onAddTimer('৫ মিনিট টাইমার', 300)}
            className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
          >
            +৫ মিনিট
          </button>
          <button
            type="button"
            onClick={() => onAddTimer('১০ মিনিট টাইমার', 600)}
            className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
          >
            +১০ মিনিট
          </button>
        </div>

        {timers.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            কোনো চলমান টাইমার নেই। উপরের বাটনে চাপ দিন অথবা বলুন "ইরিনা, ২ মিনিটের টাইমার দাও"।
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {timers.map((t) => (
              <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-slate-900">{t.label}</div>
                  <div className="text-2xl font-bold font-mono-tabular text-teal-700">
                    {formatCountdown(t.endsAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onCancelTimer(t.id)}
                  className="min-h-[44px] px-3.5 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                >
                  বাতিল
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
