import React from 'react';
import { AlertTriangle, Eye, FileUp, Pill, ShieldCheck, X } from 'lucide-react';
import type { Stage3Preferences } from './MoreSettingsView';

export type WelcomeChoice = 'sample' | 'empty' | 'import';

interface WelcomeScreenProps {
  prefs: Stage3Preferences;
  /** true przy pierwszym uruchomieniu; false, gdy ekran otwarto ponownie z ustawień. */
  isFirstRun: boolean;
  onChoose: (choice: WelcomeChoice) => void;
  /** Tylko przy ponownym otwarciu — pozwala wrócić bez zmian. */
  onClose?: () => void;
}

/**
 * Ekran powitalny pierwszego uruchomienia wersji web.
 * Trzy jasne wybory: przykładowa baza, pusta baza albo wgranie własnej kopii.
 */
export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  prefs,
  isFirstRun,
  onChoose,
  onClose,
}) => {
  const isDark = prefs.themeChoice === 'dark';
  const isHighContrast = prefs.themeChoice === 'highContrast';
  const simple = prefs.simpleModeEnabled;

  const cardClass = isHighContrast
    ? 'bg-white border-4 border-black text-black'
    : isDark
      ? 'bg-[#141E22] border border-slate-700 text-slate-100'
      : 'bg-white border border-slate-200 text-slate-900';

  const mutedClass = isHighContrast
    ? 'text-black'
    : isDark
      ? 'text-slate-300'
      : 'text-slate-600';

  const choiceClass = isHighContrast
    ? 'bg-white border-2 border-black text-black hover:bg-slate-100'
    : isDark
      ? 'bg-slate-800 border border-slate-600 text-slate-100 hover:border-teal-400'
      : 'bg-white border-2 border-slate-200 text-slate-900 hover:border-teal-600 hover:bg-teal-50/60';

  const choices: {
    id: WelcomeChoice;
    icon: React.ReactNode;
    title: string;
    description: string;
  }[] = [
    {
      id: 'sample',
      icon: <Eye className="w-6 h-6" aria-hidden="true" />,
      title: 'Zobacz na przykładowej bazie',
      description: isFirstRun
        ? 'Bezpieczne testowanie na fikcyjnych lekach. Nic nie musisz wpisywać.'
        : 'Zamienisz obecne leki i dawki na przykładowe dane do testów.',
    },
    {
      id: 'empty',
      icon: <Pill className="w-6 h-6" aria-hidden="true" />,
      title: 'Zacznij od pustej bazy',
      description: 'Czysty start — dodasz własne leki krok po kroku.',
    },
    {
      id: 'import',
      icon: <FileUp className="w-6 h-6" aria-hidden="true" />,
      title: 'Wgraj swoją bazę',
      description:
        'Masz plik kopii z aplikacji MedPlaner? Wgraj go i kontynuuj z własnymi lekami.',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[70] overflow-y-auto bg-slate-900/70 backdrop-blur-xs p-4 flex items-start sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
    >
      <div className={`w-full max-w-lg rounded-3xl shadow-2xl p-6 sm:p-8 my-auto ${cardClass}`}>
        <div className="flex items-start gap-3">
          <img
            src="/logo-icon.png"
            alt=""
            className="w-12 h-12 rounded-2xl object-contain bg-white border border-slate-200 p-0.5 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <h2
              id="welcome-title"
              className={`font-extrabold tracking-tight ${simple ? 'text-2xl' : 'text-xl'}`}
            >
              Witaj w MedPlanerze
            </h2>
            <p className={`mt-1 leading-relaxed ${simple ? 'text-base' : 'text-sm'} ${mutedClass}`}>
              Jak chcesz zacząć? Wybierz jedną opcję — później możesz ją zmienić
              w ustawieniach.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Zamknij ekran powitalny bez zmian"
              className={`min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center shrink-0 ${
                isHighContrast
                  ? 'border-2 border-black text-black'
                  : isDark
                    ? 'text-slate-300 hover:bg-slate-700'
                    : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="mt-6 space-y-3">
          {choices.map((choice, index) => (
            <button
              key={choice.id}
              type="button"
              autoFocus={index === 0}
              onClick={() => onChoose(choice.id)}
              className={`w-full min-h-[72px] flex items-center gap-4 text-left rounded-2xl px-5 py-4 transition-colors ${choiceClass}`}
            >
              <span
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                  isHighContrast
                    ? 'bg-white border-2 border-black text-black'
                    : 'bg-teal-50 text-teal-700'
                }`}
              >
                {choice.icon}
              </span>
              <span className="min-w-0">
                <span className={`block font-extrabold ${simple ? 'text-lg' : 'text-base'}`}>
                  {choice.title}
                </span>
                <span className={`block mt-0.5 leading-snug ${simple ? 'text-base' : 'text-sm'} ${mutedClass}`}>
                  {choice.description}
                </span>
              </span>
            </button>
          ))}
        </div>

        <p className={`mt-6 flex items-start gap-2 leading-relaxed ${simple ? 'text-base' : 'text-sm'} ${mutedClass}`}>
          <ShieldCheck
            className={`w-5 h-5 shrink-0 mt-0.5 ${isHighContrast ? 'text-black' : 'text-teal-700'}`}
            aria-hidden="true"
          />
          <span>
            Twoje leki i dawki zostają w tej przeglądarce. Nie zakładasz konta
            i nic nie wysyłamy na serwer producenta.
          </span>
        </p>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className={`mt-4 w-full min-h-[48px] rounded-2xl font-bold ${
              isHighContrast
                ? 'border-2 border-black text-black hover:bg-slate-100'
                : isDark
                  ? 'bg-slate-800 text-slate-100 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Zostaw jak jest
          </button>
        )}
      </div>
    </div>
  );
};

interface DataConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Potwierdzenie czyszczenia danych — duże przyciski, jasne konsekwencje. */
export const DataConfirmDialog: React.FC<DataConfirmDialogProps> = ({
  title,
  message,
  confirmLabel,
  onCancel,
  onConfirm,
}) => (
  <div
    className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="data-confirm-title"
    aria-describedby="data-confirm-message"
  >
    <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
          <AlertTriangle className="w-6 h-6" aria-hidden="true" />
        </div>
        <div>
          <h3 id="data-confirm-title" className="text-base font-extrabold text-slate-900">
            {title}
          </h3>
          <p id="data-confirm-message" className="text-sm text-slate-600 mt-1 leading-relaxed">
            {message}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          autoFocus
          onClick={onCancel}
          className="min-h-[52px] px-4 rounded-2xl border-2 border-slate-300 text-slate-800 font-bold hover:bg-slate-50"
        >
          Anuluj
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="min-h-[52px] px-4 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold"
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  </div>
);
