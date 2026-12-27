import React from 'react';
import { Bell, Check, Clock, X } from 'lucide-react';
import { DoseItem, formatDoseDisplay } from '../utils/medicationLogic';

interface NotificationBannerProps {
  dose: DoseItem | null;
  profileName?: string;
  isTest?: boolean;
  isVisible: boolean;
  onTake: (doseId: string) => void;
  onSnooze: (doseId: string, minutes: number) => void;
  onOpenDose?: (dose: DoseItem) => void;
  onDismiss: () => void;
}

export const NotificationBanner: React.FC<NotificationBannerProps> = ({
  dose,
  profileName,
  isTest = false,
  isVisible,
  onTake,
  onSnooze,
  onOpenDose,
  onDismiss,
}) => {
  if (!isVisible || !dose) return null;

  const titlePrefix = isTest
    ? 'Testowe powiadomienie'
    : profileName
    ? `Czas na lek — ${profileName}`
    : 'Czas na lek';

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-60 w-full max-w-sm px-4 animate-in slide-in-from-top-4 duration-300">
      <div className="bg-slate-900/95 backdrop-blur-md text-white rounded-2xl p-4 shadow-2xl border border-slate-700/80 ring-1 ring-white/10">
        {/* System Header */}
        <div className="flex items-center justify-between text-xs text-slate-300 mb-2">
          <div className="flex items-center gap-1.5 font-medium min-w-0">
            <span className="w-4 h-4 rounded-full bg-teal-500 text-slate-900 flex items-center justify-center font-bold text-[10px] shrink-0">
              M
            </span>
            <span className="font-semibold text-white shrink-0">MedPlaner</span>
            <span className="shrink-0">•</span>
            <span className="truncate">
              {isTest ? 'POWIADOMIENIE TESTOWE • teraz' : 'PRZYPOMNIENIE • teraz'}
            </span>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Zamknij powiadomienie"
            className="text-slate-400 hover:text-white p-1 rounded transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Notification Body (clickable to open & highlight dose) */}
        <button
          type="button"
          onClick={() => {
            if (!isTest && onOpenDose) {
              onOpenDose(dose);
            }
          }}
          className={`w-full text-left flex items-start gap-3 rounded-xl transition-colors ${
            !isTest && onOpenDose ? 'hover:bg-white/5 -mx-1 px-1 py-1 cursor-pointer' : ''
          }`}
        >
          <div className="p-2 rounded-xl bg-teal-600/30 border border-teal-500/40 text-teal-400 shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h4 className="font-bold text-sm text-white leading-snug">
              {titlePrefix}: {dose.medicationName}
            </h4>
            <p className="text-xs text-slate-300 mt-0.5">
              Dawka:{' '}
              <span className="text-teal-300 font-semibold">
                {formatDoseDisplay(dose.doseAmount, dose.type)}
              </span>{' '}
              • {dose.therapyName}
            </p>
            {dose.instructions && (
              <p className="text-xs text-slate-400 mt-0.5 italic">
                Zalecenie: {dose.instructions}
              </p>
            )}
          </div>
        </button>

        {/* Actions */}
        {isTest ? (
          <div className="mt-3 pt-2.5 border-t border-slate-800 flex items-center justify-between gap-2">
            <p className="text-xs text-slate-300 leading-snug">
              To powiadomienie testowe — nie zmienia żadnej dawki.
            </p>
            <button
              type="button"
              onClick={onDismiss}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs shrink-0 transition-colors border border-slate-700"
            >
              Zamknij
            </button>
          </div>
        ) : (
          <div className="mt-3 pt-2.5 border-t border-slate-800 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onTake(dose.id)}
              className="flex-1 min-h-[40px] py-2 px-3 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs"
            >
              <Check className="w-4 h-4" />
              <span>Przyjęte</span>
            </button>
            <button
              type="button"
              onClick={() => onSnooze(dose.id, 15)}
              className="flex-1 min-h-[40px] py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors border border-slate-700"
            >
              <Clock className="w-4 h-4 text-amber-400" />
              <span>Odłóż (15 min)</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
