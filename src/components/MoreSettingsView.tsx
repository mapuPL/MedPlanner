import React from 'react';
import {
  Accessibility,
  BellRing,
  ChevronRight,
  CloudUpload,
  Contrast,
  FileText,
  HardDriveDownload,
  LayoutGrid,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';

export type WebThemeChoice = 'light' | 'dark' | 'highContrast';

export interface Stage3Preferences {
  simpleModeEnabled: boolean;
  themeChoice: WebThemeChoice;
  compactNav4Tabs: boolean;
  followupReminderMinutes: 0 | 30 | 60;
  backupReminderEnabled: boolean;
}

export const DEFAULT_STAGE3_PREFERENCES: Stage3Preferences = {
  simpleModeEnabled: false,
  themeChoice: 'light',
  compactNav4Tabs: false,
  followupReminderMinutes: 0,
  backupReminderEnabled: true,
};

interface MoreSettingsViewProps {
  prefs: Stage3Preferences;
  onUpdatePrefs: (next: Partial<Stage3Preferences>) => void;
  onOpenPdfReport: () => void;
  onOpenProfiles: () => void;
  onOpenBackup: () => void;
  onStartEmpty?: () => void;
  onShowWelcomeAgain?: () => void;
}

export const MoreSettingsView: React.FC<MoreSettingsViewProps> = ({
  prefs,
  onUpdatePrefs,
  onOpenPdfReport,
  onOpenProfiles,
  onOpenBackup,
  onStartEmpty,
  onShowWelcomeAgain,
}) => {
  const isDark = prefs.themeChoice === 'dark';
  const isHighContrast = prefs.themeChoice === 'highContrast';

  const cardClass = isHighContrast
    ? 'bg-white border-2 border-black text-black'
    : isDark
      ? 'bg-slate-800 border border-slate-700 text-slate-100'
      : 'bg-white border border-slate-200 text-slate-900';

  const mutedText = isHighContrast
    ? 'text-black'
    : isDark
      ? 'text-slate-300'
      : 'text-slate-500';

  const dividerClass = isHighContrast
    ? 'border-black'
    : isDark
      ? 'border-slate-700'
      : 'border-slate-100';

  const sectionLabel = isHighContrast
    ? 'text-black'
    : isDark
      ? 'text-teal-300'
      : 'text-teal-700';

  return (
    <div className="space-y-4 pb-6" aria-label="Więcej i ustawienia">
      <div className="space-y-2">
        <div className={`text-[11px] font-extrabold uppercase tracking-wider px-1 ${sectionLabel}`}>
          Skróty
        </div>
        <div className={`rounded-2xl overflow-hidden ${cardClass}`}>
          <button
            type="button"
            onClick={onOpenPdfReport}
            className={`w-full px-3.5 py-3 flex items-center gap-3 text-left border-b ${dividerClass} hover:opacity-90`}
          >
            <FileText size={18} className={isHighContrast ? 'text-black' : 'text-teal-600'} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold">Raport PDF dla lekarza</div>
              <div className={`text-[11px] ${mutedText}`}>Zapisz lub udostępnij historię przyjętych dawek</div>
            </div>
            <ChevronRight size={16} className={mutedText} />
          </button>

          <button
            type="button"
            onClick={onOpenProfiles}
            className={`w-full px-3.5 py-3 flex items-center gap-3 text-left border-b ${dividerClass} hover:opacity-90`}
          >
            <Users size={18} className={isHighContrast ? 'text-black' : 'text-teal-600'} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold">Osoby (profile)</div>
              <div className={`text-[11px] ${mutedText}`}>Zarządzaj listami leków swoich i bliskich</div>
            </div>
            <ChevronRight size={16} className={mutedText} />
          </button>

          <button
            type="button"
            onClick={onOpenBackup}
            className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:opacity-90"
          >
            <CloudUpload size={18} className={isHighContrast ? 'text-black' : 'text-teal-600'} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold">Kopia zapasowa</div>
              <div className={`text-[11px] ${mutedText}`}>Zapisz, przywróć lub zaszyfruj dane hasłem</div>
            </div>
            <ChevronRight size={16} className={mutedText} />
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <div className={`text-[11px] font-extrabold uppercase tracking-wider px-1 ${sectionLabel}`}>
          Czytelność i wygląd
        </div>
        <div className={`rounded-2xl overflow-hidden ${cardClass}`}>
          <label className={`px-3.5 py-3 flex items-start gap-3 border-b ${dividerClass} cursor-pointer`}>
            <Accessibility size={18} className={`mt-0.5 shrink-0 ${isHighContrast ? 'text-black' : 'text-teal-600'}`} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold">Tryb prosty</div>
              <div className={`text-[11px] ${mutedText}`}>Większe przyciski „Przyjęte” i „Odłóż”, mniej elementów na karcie leku</div>
            </div>
            <input
              type="checkbox"
              aria-label="Tryb prosty"
              checked={prefs.simpleModeEnabled}
              onChange={(e) => onUpdatePrefs({ simpleModeEnabled: e.target.checked })}
              className="mt-1 h-4 w-4 accent-teal-700"
            />
          </label>

          <label className={`px-3.5 py-3 flex items-start gap-3 border-b ${dividerClass} cursor-pointer`}>
            <LayoutGrid size={18} className={`mt-0.5 shrink-0 ${isHighContrast ? 'text-black' : 'text-teal-600'}`} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold">Prosta nawigacja (4 zakładki)</div>
              <div className={`text-[11px] ${mutedText}`}>Dziś · Kalendarz · Leki · Więcej (zamiast 5 zakładek)</div>
            </div>
            <input
              type="checkbox"
              aria-label="Prosta nawigacja 4 zakładek"
              checked={prefs.compactNav4Tabs}
              onChange={(e) => onUpdatePrefs({ compactNav4Tabs: e.target.checked })}
              className="mt-1 h-4 w-4 accent-teal-700"
            />
          </label>

          <div className="px-3.5 py-3 space-y-2">
            <div className="flex items-center gap-2.5">
              <Contrast size={18} className={isHighContrast ? 'text-black' : 'text-teal-600'} />
              <div className="text-sm font-bold">Motyw i kontrast</div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {([
                { value: 'light', label: 'Jasny' },
                { value: 'dark', label: 'Ciemny' },
                { value: 'highContrast', label: 'Wysoki kontrast' },
              ] as const).map((opt) => {
                const active = prefs.themeChoice === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdatePrefs({ themeChoice: opt.value })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      active
                        ? isHighContrast
                          ? 'bg-black text-white border-2 border-black'
                          : 'bg-teal-700 text-white'
                        : isHighContrast
                          ? 'bg-white text-black border-2 border-black'
                          : isDark
                            ? 'bg-slate-700 text-slate-200 border border-slate-600'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <div className={`text-[11px] font-extrabold uppercase tracking-wider px-1 ${sectionLabel}`}>
          Przypomnienia i bezpieczeństwo
        </div>
        <div className={`rounded-2xl overflow-hidden ${cardClass}`}>
          <div className={`px-3.5 py-3 space-y-2 border-b ${dividerClass}`}>
            <div className="flex items-center gap-2.5">
              <BellRing size={18} className={isHighContrast ? 'text-black' : 'text-teal-600'} />
              <div className="text-sm font-bold">Ponowne przypomnienie o dawce</div>
            </div>
            <p className={`text-[11px] ${mutedText}`}>
              Jeśli nie potwierdzisz dawki na czas, otrzymasz łagodne ponowne przypomnienie.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {([
                { value: 0, label: 'Wyłączone' },
                { value: 30, label: 'Po 30 min' },
                { value: 60, label: 'Po 60 min' },
              ] as const).map((opt) => {
                const active = prefs.followupReminderMinutes === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdatePrefs({ followupReminderMinutes: opt.value })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      active
                        ? isHighContrast
                          ? 'bg-black text-white border-2 border-black'
                          : 'bg-teal-700 text-white'
                        : isHighContrast
                          ? 'bg-white text-black border-2 border-black'
                          : isDark
                            ? 'bg-slate-700 text-slate-200 border border-slate-600'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="px-3.5 py-3 flex items-start gap-3 cursor-pointer">
            <HardDriveDownload size={18} className={`mt-0.5 shrink-0 ${isHighContrast ? 'text-black' : 'text-teal-600'}`} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold">Przypomnienie o kopii (30 dni)</div>
              <div className={`text-[11px] ${mutedText}`}>Dyskretna informacja, gdy minie miesiąc od ostatniego zapisu</div>
            </div>
            <input
              type="checkbox"
              aria-label="Przypomnienie o kopii zapasowej po 30 dniach"
              checked={prefs.backupReminderEnabled}
              onChange={(e) => onUpdatePrefs({ backupReminderEnabled: e.target.checked })}
              className="mt-1 h-4 w-4 accent-teal-700"
            />
          </label>
        </div>
      </div>

      {(onStartEmpty || onShowWelcomeAgain) && (
        <div className="space-y-2">
          <div className={`text-[11px] font-extrabold uppercase tracking-wider px-1 ${sectionLabel}`}>
            Start i Twoje dane
          </div>
          <div className={`rounded-2xl overflow-hidden ${cardClass}`}>
            {onShowWelcomeAgain && (
              <button
                type="button"
                onClick={onShowWelcomeAgain}
                className={`w-full min-h-[52px] px-3.5 py-3 flex items-center gap-3 text-left border-b ${dividerClass} hover:opacity-90`}
              >
                <Sparkles size={18} className={isHighContrast ? 'text-black' : 'text-teal-600'} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold">Pokaż ekran powitalny ponownie</div>
                  <div className={`text-[11px] ${mutedText}`}>
                    Przykładowa baza, pusta baza albo wgranie własnej kopii
                  </div>
                </div>
                <ChevronRight size={16} className={mutedText} />
              </button>
            )}
            {onStartEmpty && (
              <button
                type="button"
                onClick={onStartEmpty}
                className="w-full min-h-[52px] px-3.5 py-3 flex items-center gap-3 text-left hover:opacity-90"
              >
                <Trash2 size={18} className={isHighContrast ? 'text-black' : 'text-rose-600'} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold">Zacznij od pustej bazy</div>
                  <div className={`text-[11px] ${mutedText}`}>
                    Usuwa obecne leki i dawki z tej przeglądarki — zapytamy o potwierdzenie
                  </div>
                </div>
                <ChevronRight size={16} className={mutedText} />
              </button>
            )}
          </div>
        </div>
      )}

      <p className={`text-[11px] px-1 leading-relaxed ${mutedText}`}>
        Wszystkie ustawienia zapisują się wyłącznie lokalnie w Twojej przeglądarce. Hasło do szyfrowanej kopii nie jest nigdzie przechowywane.
      </p>
    </div>
  );
};
