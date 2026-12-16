import { ArrowUpRight, Calculator, CloudSun, Globe, Sparkles, Timer } from 'lucide-react';
import { RichCardData } from '../lib/irinaCommandEngine';

interface AssistantResultCardProps {
  card: RichCardData;
  darkSurface?: boolean;
}

export function AssistantResultCard({ card, darkSurface = false }: AssistantResultCardProps) {
  const Icon =
    card.type === 'weather'
      ? CloudSun
      : card.type === 'math'
        ? Calculator
        : card.type === 'knowledge'
          ? Globe
          : card.type === 'timer'
            ? Timer
            : Sparkles;

  return (
    <div
      className={`rounded-xl p-4 border space-y-3 ${
        darkSurface
          ? 'bg-slate-900/90 border-slate-700 text-slate-100'
          : 'bg-slate-50 border-slate-200 text-slate-900'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div
            className={`text-xs font-medium flex items-center gap-1.5 ${
              darkSurface ? 'text-cyan-300' : 'text-teal-700'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{card.title}</span>
          </div>
          <div className="text-xl font-bold font-mono-tabular mt-1 break-words">
            {card.primaryValue}
          </div>
          {card.subtitle && (
            <p
              className={`text-xs mt-1 leading-relaxed ${
                darkSurface ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {card.subtitle}
            </p>
          )}
        </div>

        {card.actionUrl && (
          <a
            href={card.actionUrl}
            target={card.actionUrl.startsWith('http') ? '_blank' : undefined}
            rel={card.actionUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <span>{card.actionLabel || 'খুলুন'}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        )}
      </div>

      {card.details && card.details.length > 0 && (
        <div
          className={`grid grid-cols-3 gap-2 pt-2.5 border-t text-xs ${
            darkSurface ? 'border-slate-800' : 'border-slate-200'
          }`}
        >
          {card.details.map((d) => (
            <div key={d.label}>
              <div className={darkSurface ? 'text-slate-400' : 'text-slate-500'}>{d.label}</div>
              <div className="font-semibold font-mono-tabular mt-0.5">{d.value}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
