import React, { useState, useRef, useEffect } from 'react';
import {
  Cloud,
  CloudUpload,
  CloudDownload,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Download,
  Upload,
  LogOut,
  Smartphone,
  ChevronDown,
  Undo2,
  Info,
  Lock,
} from 'lucide-react';
import {
  MIN_PASSWORD_LENGTH,
  decryptBackupJson,
  encryptBackupJson,
  isEncryptedBackupPayload,
} from '../utils/backupCrypto';
import {
  Therapy,
  Medication,
  DoseItem,
  FamilyProfile,
  MedicationChangeRecord,
  MedPlanerBackupPayload,
  formatLocalDate,
  serializeBackupPayload,
  normalizeImportedBackupPayload,
  getDoseLogDateBounds,
} from '../utils/medicationLogic';

export type { MedPlanerBackupPayload };

export interface LastBackupMeta {
  dateLabel: string;
  location: string;
}

interface BackupSyncViewProps {
  therapies: Therapy[];
  medications: Medication[];
  doses: DoseItem[];
  profiles: FamilyProfile[];
  medicationChanges?: MedicationChangeRecord[];
  lastBackupMeta?: LastBackupMeta | null;
  hasUndoRestore?: boolean;
  undoRestoreLabel?: string | null;
  onBackupCompleted?: (location: string) => void;
  onUndoLastRestore?: () => void;
  onImportBackupData: (payload: MedPlanerBackupPayload, mode: 'replace' | 'merge') => void;
  onRestoreSampleBackup?: () => void;
  /** >0 po wyborze „Wgraj swoją bazę” na ekranie powitalnym — otwórz wybór pliku. */
  autoOpenImportSignal?: number;
  onAutoOpenImportConsumed?: () => void;
}

export const BackupSyncView: React.FC<BackupSyncViewProps> = ({
  therapies,
  medications,
  doses,
  profiles,
  medicationChanges = [],
  lastBackupMeta = null,
  hasUndoRestore = false,
  undoRestoreLabel = null,
  onBackupCompleted,
  onUndoLastRestore,
  onImportBackupData,
  onRestoreSampleBackup,
  autoOpenImportSignal = 0,
  onAutoOpenImportConsumed,
}) => {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userEmail] = useState<string>('uzytkownik@gmail.com');
  const [userName] = useState<string>('Konto prywatne');
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastDriveSize, setLastDriveSize] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showConfirmRestore, setShowConfirmRestore] = useState(false);
  const [pendingJsonImport, setPendingJsonImport] = useState<{
    fileName: string;
    payload: MedPlanerBackupPayload;
  } | null>(null);
  const [showEncryptModal, setShowEncryptModal] = useState(false);
  const [exportPassword, setExportPassword] = useState('');
  const [exportPasswordConfirm, setExportPasswordConfirm] = useState('');
  const [exportPasswordError, setExportPasswordError] = useState<string | null>(null);
  const [pendingEncryptedImport, setPendingEncryptedImport] = useState<{
    fileName: string;
    rawJson: string;
  } | null>(null);
  const [importPassword, setImportPassword] = useState('');
  const [importPasswordError, setImportPasswordError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Wejście z ekranu powitalnego („Wgraj swoją bazę”): od razu otwórz wybór
  // pliku kopii. Gdy przeglądarka zablokuje automatyczne otwarcie, komunikat
  // prowadzi do przycisku „Przywróć z pliku” na tej samej karcie.
  useEffect(() => {
    if (autoOpenImportSignal <= 0) return;
    setStatusMessage({
      text: 'Wybierz plik kopii MedPlanera. Przed wgraniem zobaczysz podgląd i wybierzesz, czy zastąpić obecne dane, czy je połączyć.',
    });
    const raf = window.requestAnimationFrame(() => {
      fileInputRef.current?.click();
      onAutoOpenImportConsumed?.();
    });
    return () => window.cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenImportSignal]);

  const currentBounds = getDoseLogDateBounds(doses);

  const handleSignIn = () => {
    setIsProcessing(true);
    setStatusMessage(null);
    setTimeout(() => {
      setIsLoggedIn(true);
      setIsProcessing(false);
      setStatusMessage({
        text: 'Połączono konto demonstracyjne Google. W podglądzie webowym do prawdziwego zapisu użyj przycisku na karcie urządzenia.',
      });
    }, 500);
  };

  const handleSignOut = () => {
    setIsLoggedIn(false);
    setStatusMessage({
      text: 'Wylogowano z trybu demonstracyjnego. Twoje dane są bezpieczne lokalnie.',
    });
  };

  const handleCloudBackup = () => {
    setIsProcessing(true);
    setStatusMessage(null);

    setTimeout(() => {
      const approxBytes = 48 * 1024 + therapies.length * 2048 + medications.length * 1024;
      const sizeStr = `${(approxBytes / 1024).toFixed(1)} KB`;
      setLastDriveSize(sizeStr);
      setIsProcessing(false);
      onBackupCompleted?.('Dysk Google (demo)');
      setStatusMessage({
        text: `Zapisano symulację kopii na Dysku Google (${sizeStr}). W wersji mobilnej kopia trafia na Twoje prywatne konto Google.`,
      });
    }, 600);
  };

  const handleConfirmCloudRestore = () => {
    setShowConfirmRestore(false);
    setIsProcessing(true);
    setStatusMessage(null);

    setTimeout(() => {
      setIsProcessing(false);
      if (onRestoreSampleBackup) {
        onRestoreSampleBackup();
      }
      setStatusMessage({
        text: 'Przywrócono przykładowe dane demonstracyjne i odświeżono harmonogram.',
      });
    }, 550);
  };

  const downloadJsonFile = (content: string, filename: string, locationLabel: string, messageText: string) => {
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    const sizeKb = (blob.size / 1024).toFixed(1);
    onBackupCompleted?.(locationLabel);
    setStatusMessage({
      text: `${messageText} (${sizeKb} KB).`,
    });
  };

  const handleDownloadRealBackup = () => {
    const payload = serializeBackupPayload({
      profiles,
      therapies,
      medications,
      doses,
      medicationChanges,
    });
    const dateStamp = formatLocalDate();
    const filename = `medplaner-kopia-${dateStamp}.json`;
    downloadJsonFile(
      JSON.stringify(payload, null, 2),
      filename,
      'To urządzenie',
      `Zapisano kopię „${filename}” zgodną z aplikacją Android/Flutter`,
    );
  };

  const handleConfirmEncryptedExport = () => {
    if (exportPassword.length < MIN_PASSWORD_LENGTH) {
      setExportPasswordError('Hasło musi mieć co najmniej 6 znaków.');
      return;
    }
    if (exportPassword !== exportPasswordConfirm) {
      setExportPasswordError('Podane hasła nie są takie same.');
      return;
    }
    try {
      const payload = serializeBackupPayload({
        profiles,
        therapies,
        medications,
        doses,
        medicationChanges,
      });
      const encrypted = encryptBackupJson(JSON.stringify(payload, null, 2), exportPassword);
      const dateStamp = formatLocalDate();
      const filename = `medplaner-kopia-${dateStamp}-encrypted.json`;
      setShowEncryptModal(false);
      setExportPassword('');
      setExportPasswordConfirm('');
      setExportPasswordError(null);
      downloadJsonFile(
        encrypted,
        filename,
        'Zaszyfrowana kopia JSON',
        `Zapisano zaszyfrowaną kopię „${filename}” zgodną z aplikacją Android/Flutter`,
      );
    } catch (err: unknown) {
      setExportPasswordError(err instanceof Error ? err.message : 'Nie udało się zaszyfrować kopii.');
    }
  };

  const handleConfirmDecryptImport = () => {
    if (!pendingEncryptedImport) return;
    try {
      const decryptedJson = decryptBackupJson(pendingEncryptedImport.rawJson, importPassword);
      const rawParsed = JSON.parse(decryptedJson);
      const normalized = normalizeImportedBackupPayload(rawParsed, profiles);
      const fileName = pendingEncryptedImport.fileName;
      setPendingEncryptedImport(null);
      setImportPassword('');
      setImportPasswordError(null);
      setPendingJsonImport({
        fileName,
        payload: normalized,
      });
    } catch (err: unknown) {
      setImportPasswordError(
        err instanceof Error ? err.message : 'Nieprawidłowe hasło lub uszkodzony plik kopii.',
      );
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      if (isEncryptedBackupPayload(text)) {
        setImportPassword('');
        setImportPasswordError(null);
        setPendingEncryptedImport({ fileName: file.name, rawJson: text });
        return;
      }
      const rawParsed = JSON.parse(text);
      const normalized = normalizeImportedBackupPayload(rawParsed, profiles);
      setPendingJsonImport({
        fileName: file.name,
        payload: normalized,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Nie udało się odczytać pliku kopii. Sprawdź, czy to plik z MedPlanera.';
      setStatusMessage({
        text: msg,
        isError: true,
      });
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleExecuteJsonImport = (mode: 'replace' | 'merge') => {
    if (!pendingJsonImport) return;
    const { fileName, payload } = pendingJsonImport;
    onImportBackupData(payload, mode);
    setPendingJsonImport(null);
    setStatusMessage({
      text:
        mode === 'replace'
          ? `Przywrócono dane z „${fileName}”. Poprzedni stan możesz cofnąć przyciskiem powyżej.`
          : `Scalono dane z „${fileName}” z obecną listą (${payload.therapies.length} terapii, ${payload.medications.length} leków).`,
    });
  };

  const incomingBounds = pendingJsonImport
    ? getDoseLogDateBounds(pendingJsonImport.payload.doseLogs)
    : null;

  return (
    <div className="flex flex-col gap-3.5 text-slate-800">
      {/* Top Status Banner */}
      <div
        className={`rounded-2xl p-4 border flex items-start gap-3 ${
          lastBackupMeta
            ? 'bg-emerald-50/85 border-emerald-200'
            : 'bg-amber-50/90 border-amber-300'
        }`}
      >
        <div
          className={`p-2 rounded-xl shrink-0 ${
            lastBackupMeta ? 'bg-emerald-600 text-white' : 'bg-amber-600 text-white'
          }`}
        >
          {lastBackupMeta ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <AlertTriangle className="w-4 h-4" />
          )}
        </div>
        <div className="min-w-0">
          <h3
            className={`text-sm font-extrabold ${
              lastBackupMeta ? 'text-emerald-950' : 'text-amber-950'
            }`}
          >
            {lastBackupMeta
              ? 'Masz zapisaną kopię zapasową'
              : 'Nie masz jeszcze kopii — zrób ją teraz'}
          </h3>
          <p
            className={`text-xs mt-0.5 leading-relaxed tabular-nums ${
              lastBackupMeta ? 'text-emerald-900' : 'text-amber-900'
            }`}
          >
            {lastBackupMeta
              ? `Ostatnia kopia: ${lastBackupMeta.dateLabel} · ${lastBackupMeta.location}`
              : 'Jedno kliknięcie zabezpieczy wszystkie leki, terapie i historię dawek.'}
          </p>
        </div>
      </div>

      {/* Undo last restore button */}
      {hasUndoRestore && onUndoLastRestore && (
        <div className="p-3 rounded-2xl bg-slate-900 text-white flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-xs font-extrabold">Cofnij ostatnie przywrócenie</p>
            {undoRestoreLabel && (
              <p className="text-[11px] text-slate-300 truncate tabular-nums">
                Stan sprzed przywrócenia: {undoRestoreLabel}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              onUndoLastRestore();
              setStatusMessage({ text: 'Przywrócono stan sprzed ostatniego importu.' });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-400 hover:bg-teal-300 text-slate-950 text-xs font-extrabold shrink-0"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Cofnij</span>
          </button>
        </div>
      )}

      {/* Unencrypted medical data warning */}
      <div className="p-3 rounded-2xl bg-slate-100 border border-slate-200 flex items-start gap-2.5 text-[11px] text-slate-700 leading-relaxed">
        <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <span>
          Plik kopii zawiera <strong>niezaszyfrowane dane medyczne</strong>. Przechowuj go w prywatnym miejscu i nie wysyłaj osobom postronnym.
        </span>
      </div>

      {/* Feedback Banner */}
      {statusMessage && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
            statusMessage.isError
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {statusMessage.isError ? (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          )}
          <span className="flex-1 leading-relaxed">{statusMessage.text}</span>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Main Card 1: Save on device */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-extrabold text-slate-900">
              Zapisz kopię na tym urządzeniu
            </h4>
            <p className="text-[11px] text-slate-500">
              Działa bez internetu i bez logowania
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownloadRealBackup}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Zapisz kopię</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs transition-colors"
          >
            <Upload className="w-3.5 h-3.5 text-teal-700" />
            <span>Przywróć z pliku</span>
          </button>
        </div>
      </div>

      {/* Main Card 2: Google Drive */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4 text-teal-700" />
            </div>
            <div>
              <h4 className="text-sm font-extrabold text-slate-900">
                Zapisz kopię na swoim Dysku Google
              </h4>
              <p className="text-[11px] font-semibold text-amber-800">
                Podgląd webowy (symulacja lokalna)
              </p>
            </div>
          </div>
          {isLoggedIn && (
            <button
              type="button"
              onClick={handleSignOut}
              className="text-[11px] text-rose-600 hover:underline font-semibold flex items-center gap-1 shrink-0"
            >
              <LogOut className="w-3 h-3" />
              Wyloguj
            </button>
          )}
        </div>

        <div className="p-2.5 rounded-xl bg-amber-50/85 border border-amber-200/80 flex items-start gap-2 text-[11px] text-amber-950 leading-relaxed">
          <Info className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
          <span>
            W przeglądarce połączenie z Dyskiem Google działa jako podgląd. Do prawdziwego zapisu użyj karty urządzenia powyżej.
          </span>
        </div>

        {!isLoggedIn ? (
          <button
            type="button"
            onClick={handleSignIn}
            disabled={isProcessing}
            className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold text-xs rounded-xl transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.35 24 12 24z" />
              <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 10.03 0 12s.45 3.82 1.25 5.42l4.03-3.15z" />
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.35 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
            </svg>
            <span>{isProcessing ? 'Łączenie...' : 'Połącz konto Google (podgląd)'}</span>
          </button>
        ) : (
          <div className="space-y-2.5">
            <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-teal-700 text-white font-bold flex items-center justify-center text-xs">
                  K
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900">{userName}</p>
                  <p className="text-[11px] text-slate-500">{userEmail} · podgląd</p>
                </div>
              </div>
              {lastDriveSize && (
                <span className="text-[11px] font-bold text-teal-800 tabular-nums">
                  {lastDriveSize}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCloudBackup}
                disabled={isProcessing}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>Zapisz na Dysk</span>
              </button>
              <button
                type="button"
                onClick={() => setShowConfirmRestore(true)}
                disabled={isProcessing}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-teal-700 text-teal-800 hover:bg-teal-50 font-bold text-xs"
              >
                <CloudDownload className="w-3.5 h-3.5" />
                <span>Przywróć z Dysku</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Advanced Options */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
        >
          <span className="text-xs font-extrabold text-slate-800">Opcje zaawansowane</span>
          <ChevronDown
            className={`w-4 h-4 text-slate-500 transition-transform ${
              showAdvanced ? 'rotate-180' : ''
            }`}
          />
        </button>

        {showAdvanced && (
          <div className="px-4 pb-4 pt-1 border-t border-slate-100 space-y-3 text-xs text-slate-600">
            <p className="leading-relaxed">
              Eksportowany plik <strong>.json</strong> jest w pełni zgodny z aplikacją Android/Flutter (przenosi profile, terapie, leki, archiwum, historię zmian oraz wpisy dawek).
            </p>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 tabular-nums space-y-1 text-[11px]">
              <p className="font-bold text-slate-800">Obecny stan lokalny:</p>
              <p>
                {profiles.length} profili · {therapies.length} terapii · {medications.length} leków ·{' '}
                {doses.length} wpisów dawek
              </p>
              <p className="text-slate-500">
                Zakres historii: {currentBounds.earliest || '—'} – {currentBounds.latest || '—'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownloadRealBackup}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-[11px]"
              >
                Eksportuj JSON
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-[11px]"
              >
                Importuj JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportPassword('');
                  setExportPasswordConfirm('');
                  setExportPasswordError(null);
                  setShowEncryptModal(true);
                }}
                className="px-3 py-2 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 font-bold text-[11px] flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Eksport JSON z hasłem</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Restore Preview & Comparison Modal */}
      {pendingJsonImport && incomingBounds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-3"
            role="dialog"
            aria-modal="true"
            aria-labelledby="json-import-choice-title"
          >
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-xl bg-teal-50 text-teal-700 shrink-0">
                <Upload className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h4 id="json-import-choice-title" className="font-extrabold text-sm text-slate-900">
                  Porównanie przed przywróceniem
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5 break-all">
                  Plik: {pendingJsonImport.fileName}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 overflow-hidden text-[11px] tabular-nums">
              <div className="grid grid-cols-3 bg-slate-100 font-bold text-slate-700 px-3 py-1.5">
                <span>Zakres</span>
                <span className="text-center">Obecnie</span>
                <span className="text-center text-teal-800">W kopii</span>
              </div>
              {[
                { label: 'Osoby', curr: profiles.length, inc: pendingJsonImport.payload.profiles.length },
                { label: 'Terapie', curr: therapies.length, inc: pendingJsonImport.payload.therapies.length },
                { label: 'Leki', curr: medications.length, inc: pendingJsonImport.payload.medications.length },
                { label: 'Dawki', curr: doses.length, inc: pendingJsonImport.payload.doseLogs.length },
              ].map((row) => (
                <div
                  key={row.label}
                  className="grid grid-cols-3 px-3 py-1.5 border-t border-slate-100 text-slate-700"
                >
                  <span className="font-semibold">{row.label}</span>
                  <span className="text-center">{row.curr}</span>
                  <span className="text-center font-bold text-teal-800">{row.inc}</span>
                </div>
              ))}
              <div className="grid grid-cols-3 px-3 py-1.5 border-t border-slate-100 text-slate-700">
                <span className="font-semibold">Ostatni wpis</span>
                <span className="text-center">{currentBounds.latest || '—'}</span>
                <span className="text-center font-bold text-teal-800">
                  {incomingBounds.latest || '—'}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Przed zastąpieniem zapiszemy bezpieczny punkt powrotu — będziesz mógł cofnąć tę zmianę jednym kliknięciem.
            </p>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => handleExecuteJsonImport('merge')}
                className="w-full py-2.5 px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition-colors"
              >
                Scal z obecnymi danymi
              </button>
              <button
                type="button"
                onClick={() => handleExecuteJsonImport('replace')}
                className="w-full py-2.5 px-3 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold transition-colors"
              >
                Zastąp bieżące dane
              </button>
              <button
                type="button"
                onClick={() => setPendingJsonImport(null)}
                className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
              >
                Anuluj
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cloud Demo Confirmation Modal */}
      {showConfirmRestore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-xl border border-slate-200 space-y-3">
            <h4 className="font-extrabold text-sm text-slate-900">
              Przywrócić dane demonstracyjne?
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              To działanie jest częścią podglądu Dysku Google i przywróci przykładowy zestaw terapii oraz leków.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowConfirmRestore(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Anuluj
              </button>
              <button
                type="button"
                onClick={handleConfirmCloudRestore}
                className="px-4 py-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold rounded-xl"
              >
                Przywróć dane demo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Password Export Modal */}
      {showEncryptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-3"
            role="dialog"
            aria-modal="true"
            aria-labelledby="encrypt-backup-title"
          >
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-xl bg-teal-50 text-teal-700 shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h4 id="encrypt-backup-title" className="font-extrabold text-sm text-slate-900">
                  Zaszyfruj kopię hasłem
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                  Hasło nie jest nigdzie zapisywane. Zapamiętaj je — bez niego odzyskanie kopii będzie niemożliwe.
                </p>
              </div>
            </div>
            <div className="space-y-2">
              <input
                type="password"
                aria-label="Hasło do kopii"
                placeholder="Hasło (min. 6 znaków)"
                value={exportPassword}
                onChange={(e) => setExportPassword(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              <input
                type="password"
                aria-label="Powtórz hasło"
                placeholder="Powtórz hasło"
                value={exportPasswordConfirm}
                onChange={(e) => setExportPasswordConfirm(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              {exportPasswordError && (
                <p className="text-[11px] font-semibold text-rose-700">{exportPasswordError}</p>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowEncryptModal(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Anuluj
              </button>
              <button
                type="button"
                onClick={handleConfirmEncryptedExport}
                className="px-4 py-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold rounded-xl"
              >
                Zapisz kopię
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Password Decrypt Modal */}
      {pendingEncryptedImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-3"
            role="dialog"
            aria-modal="true"
            aria-labelledby="decrypt-backup-title"
          >
            <h4 id="decrypt-backup-title" className="font-extrabold text-sm text-slate-900">
              Kopia jest zaszyfrowana
            </h4>
            <p className="text-xs text-slate-600 break-all">
              Plik „{pendingEncryptedImport.fileName}” jest zabezpieczony hasłem.
            </p>
            <input
              type="password"
              aria-label="Wpisz hasło do kopii"
              placeholder="Wpisz hasło do kopii"
              value={importPassword}
              onChange={(e) => setImportPassword(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            {importPasswordError && (
              <p className="text-[11px] font-semibold text-rose-700">{importPasswordError}</p>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingEncryptedImport(null)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Anuluj
              </button>
              <button
                type="button"
                onClick={handleConfirmDecryptImport}
                className="px-4 py-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold rounded-xl"
              >
                Odszyfruj
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
