import React, { useState, useMemo } from 'react';
import {
  Check,
  Clock,
  Plus,
  Calendar,
  Layers,
  BellRing,
  Sparkles,
  Pill,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  RotateCcw,
  Sun,
  SunMedium,
  Moon,
  Search,
  X,
  Cloud,
  Trash2,
  Database,
  Lock,
  Unlock,
  HelpCircle,
  Volume2,
  Package,
  AlertTriangle,
  Users,
  Pencil,
  PauseCircle,
  PlayCircle,
  Archive,
  StickyNote,
  Undo2,
  FileText,
  MoreVertical,
  Bell,
  SlidersHorizontal,
  Menu,
  History,
  HardDriveDownload,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { normalizePolishText } from '../data/polishMedicationsRegistry';
import {
  Therapy,
  Medication,
  DoseItem,
  FamilyProfile,
  MedicationChangeRecord,
  calculateCompliance,
  buildDosesForDate,
  formatDoseDisplay,
  formatLocalDate,
  addDaysToDateStr,
  isDoseVisibleForTherapy,
  evaluateCabinetStatus,
  MEDICATION_TYPE_LABELS,
} from '../utils/medicationLogic';
import {
  formatDoseTimingPresentation,
  isFutureDoseItem,
  polishPlural,
  getBrowserNotificationPermission,
} from '../utils/dosePresentation';
import { CalendarView } from './CalendarView';
import { SnoozeModal } from './SnoozeModal';
import { AddMedicationModal } from './AddMedicationModal';
import { AddTherapyModal } from './AddTherapyModal';
import { NotificationBanner } from './NotificationBanner';
import { BackupSyncView, MedPlanerBackupPayload, LastBackupMeta } from './BackupSyncView';
import { DrugDatabaseOverlay } from './DrugDatabaseOverlay';
import { MedicineCabinetView } from './MedicineCabinetView';
import { ProfileManagerModal, ConfirmDialogModal } from './ProfileManagerModal';
import { TherapyPdfReportModal } from './TherapyPdfReportModal';
import {
  DEFAULT_STAGE3_PREFERENCES,
  MoreSettingsView,
  Stage3Preferences,
} from './MoreSettingsView';

export type SimulatorTab = 'today' | 'calendar' | 'cabinet' | 'therapies' | 'sync' | 'more';

interface PhoneSimulatorProps {
  therapies: Therapy[];
  medications: Medication[];
  doses: DoseItem[];
  profiles: FamilyProfile[];
  medicationChanges: MedicationChangeRecord[];
  activeProfileId: string;
  lowStockPercent?: number;
  onChangeLowStockPercent?: (pct: number) => void;
  lastBackupMeta?: LastBackupMeta | null;
  hasUndoRestore?: boolean;
  undoRestoreLabel?: string | null;
  stage3Prefs?: Stage3Preferences;
  onUpdateStage3Prefs?: (partial: Partial<Stage3Preferences>) => void;
  showBackupReminderBanner?: boolean;
  onDismissBackupReminderBanner?: () => void;
  onBackupCompleted?: (location: string) => void;
  onUndoLastRestore?: () => void;
  activeTab?: SimulatorTab;
  onTabChange?: (tab: SimulatorTab) => void;
  onSelectProfile: (profileId: string) => void;
  onCreateProfile: (data: Omit<FamilyProfile, 'id'>) => FamilyProfile;
  onUpdateProfile: (profile: FamilyProfile) => void;
  onDeleteProfile: (
    profileId: string,
    options: { mode: 'transfer' | 'cascade'; targetProfileId?: string }
  ) => void;
  onTakeDose: (doseId: string, virtualDose?: DoseItem) => void;
  onSnoozeDose: (doseId: string, minutes: number, virtualDose?: DoseItem) => void;
  onSkipDose: (doseId: string, virtualDose?: DoseItem) => void;
  onUndoDose: (doseId: string) => void;
  onUpdateDoseNote?: (doseId: string, note: string | undefined, virtualDose?: DoseItem) => void;
  onAddTherapy: (therapy: Omit<Therapy, 'id' | 'createdAt'>) => Therapy;
  onGetOrCreateDefaultTherapy?: () => Therapy;
  onUpdateTherapy: (therapy: Therapy) => void;
  onToggleTherapyActive: (therapyId: string) => void;
  onArchiveTherapy?: (therapyId: string) => void;
  onRestoreTherapy?: (therapyId: string) => void;
  onDeleteTherapy: (therapyId: string) => void;
  onAddMedication: (medication: Omit<Medication, 'id'>, therapyOverride?: Therapy) => void;
  onUpdateMedication?: (medication: Medication, changeReason?: string) => void;
  onArchiveMedication?: (medicationId: string) => void;
  onRestoreMedication?: (medicationId: string) => void;
  onDeleteMedication?: (medicationId: string) => void;
  onRefillMedication: (medicationId: string, addAmount?: number, expiryDate?: string) => void;
  onUpdateStockAndExpiry: (medicationId: string, stockQuantity: number, expiryDate?: string) => void;
  onImportBackupData: (payload: MedPlanerBackupPayload, mode: 'replace' | 'merge') => void;
  onResetSampleData: () => void;
  onShowToast?: (message: string, undoAction?: () => void) => void;
}

export const PhoneSimulator: React.FC<PhoneSimulatorProps> = ({
  therapies,
  medications,
  doses,
  profiles,
  medicationChanges,
  activeProfileId,
  lowStockPercent = 20,
  onChangeLowStockPercent,
  lastBackupMeta = null,
  hasUndoRestore = false,
  undoRestoreLabel = null,
  stage3Prefs: controlledStage3Prefs,
  onUpdateStage3Prefs,
  showBackupReminderBanner = false,
  onDismissBackupReminderBanner,
  onBackupCompleted,
  onUndoLastRestore,
  activeTab: controlledTab,
  onTabChange,
  onSelectProfile,
  onCreateProfile,
  onUpdateProfile,
  onDeleteProfile,
  onTakeDose,
  onSnoozeDose,
  onSkipDose,
  onUndoDose,
  onUpdateDoseNote,
  onAddTherapy,
  onGetOrCreateDefaultTherapy,
  onUpdateTherapy,
  onToggleTherapyActive,
  onArchiveTherapy,
  onRestoreTherapy,
  onDeleteTherapy,
  onAddMedication,
  onUpdateMedication,
  onArchiveMedication,
  onRestoreMedication,
  onDeleteMedication,
  onRefillMedication,
  onUpdateStockAndExpiry,
  onImportBackupData,
  onResetSampleData,
  onShowToast,
}) => {
  const [internalTab, setInternalTab] = useState<SimulatorTab>('today');
  const [medsHubSegment, setMedsHubSegment] = useState<'cabinet' | 'therapies'>('cabinet');
  const [isArchiveExpanded, setIsArchiveExpanded] = useState(false);
  const [localStage3Prefs, setLocalStage3Prefs] = useState<Stage3Preferences>(
    DEFAULT_STAGE3_PREFERENCES,
  );
  const stage3Prefs = controlledStage3Prefs ?? localStage3Prefs;
  const updateStage3Prefs = (partial: Partial<Stage3Preferences>) => {
    if (onUpdateStage3Prefs) {
      onUpdateStage3Prefs(partial);
    } else {
      setLocalStage3Prefs((prev) => ({ ...prev, ...partial }));
    }
  };
  const isSimpleMode = stage3Prefs.simpleModeEnabled;
  const isDarkTheme = stage3Prefs.themeChoice === 'dark';
  const isHighContrast = stage3Prefs.themeChoice === 'highContrast';
  const use4Tabs = stage3Prefs.compactNav4Tabs;
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (tab: SimulatorTab) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };
  const yesterdayUnconfirmedDoses = useMemo(() => {
    const yesterdayStr = addDaysToDateStr(formatLocalDate(), -1);
    return buildDosesForDate(
      yesterdayStr,
      therapies,
      medications,
      doses,
      activeProfileId,
    ).filter((d) => d.status === 'pending' || d.status === 'snoozed');
  }, [doses, therapies, medications, activeProfileId]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'taken' | 'snoozed'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [isAddMedOpen, setIsAddMedOpen] = useState(false);
  const [preselectedTherapyIdForMed, setPreselectedTherapyIdForMed] = useState<string | null>(null);
  const [editingMedicationTarget, setEditingMedicationTarget] = useState<Medication | null>(null);
  const [isAddTherapyOpen, setIsAddTherapyOpen] = useState(false);
  const [reopenAddMedAfterTherapy, setReopenAddMedAfterTherapy] = useState(false);
  const [editingTherapyTarget, setEditingTherapyTarget] = useState<Therapy | null>(null);
  const [isDrugDatabaseOpen, setIsDrugDatabaseOpen] = useState(false);
  const [isBgDiagnosisOpen, setIsBgDiagnosisOpen] = useState(false);
  const [isPermissionSheetOpen, setIsPermissionSheetOpen] = useState(false);
  const [notificationPermStatus, setNotificationPermStatus] = useState<
    NotificationPermission | 'unsupported'
  >(() => getBrowserNotificationPermission());
  const [isProfileManagerOpen, setIsProfileManagerOpen] = useState(false);
  const [isPdfReportOpen, setIsPdfReportOpen] = useState(false);
  const [snoozeDoseTarget, setSnoozeDoseTarget] = useState<DoseItem | null>(null);
  const [noteDoseTarget, setNoteDoseTarget] = useState<DoseItem | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [futureDoseConfirmTarget, setFutureDoseConfirmTarget] = useState<DoseItem | null>(null);
  const [skipConfirmTarget, setSkipConfirmTarget] = useState<DoseItem | null>(null);
  const [openDoseMenuId, setOpenDoseMenuId] = useState<string | null>(null);
  const [highlightedDoseId, setHighlightedDoseId] = useState<string | null>(null);
  const [confirmDeleteMedTarget, setConfirmDeleteMedTarget] = useState<{
    med: Medication;
    therapyName: string;
  } | null>(null);
  const [confirmDeleteTherapyTarget, setConfirmDeleteTherapyTarget] = useState<Therapy | null>(null);

  // Background / Locked Phone Simulation
  const [isPhoneLocked, setIsPhoneLocked] = useState(false);
  const [bgCountdown, setBgCountdown] = useState<number | null>(null);
  const [incomingNotificationDose, setIncomingNotificationDose] = useState<DoseItem | null>(null);
  const [incomingNotificationIsTest, setIncomingNotificationIsTest] = useState(false);

  // Selected date in Today strip (default today)
  const todayStr = formatLocalDate();
  const [selectedDayStr, setSelectedDayStr] = useState<string>(todayStr);

  // Build 7-day strip centered around today (-2 to +4 days)
  const weekStrip = useMemo(() => {
    const days = [];
    for (let i = -2; i <= 4; i++) {
      const iso = addDaysToDateStr(todayStr, i);
      const d = new Date(`${iso}T12:00:00Z`);
      const dayShort = d.toLocaleDateString('pl-PL', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
      days.push({
        iso,
        dayShort,
        dayNum: d.getUTCDate(),
        isToday: iso === todayStr,
      });
    }
    return days;
  }, [todayStr]);

  // Stored doses visible according to therapy/medication active & archived status
  const visibleStoredDoses = useMemo(() => {
    return doses.filter((d) => {
      const therapy = therapies.find((t) => t.id === d.therapyId);
      const med = medications.find((m) => m.id === d.medicationId);
      return isDoseVisibleForTherapy(d, therapy, med);
    });
  }, [doses, therapies, medications]);

  // Build doses for selectedDayStr using shared schedule engine
  const dosesForSelectedDay = useMemo(
    () =>
      buildDosesForDate(
        selectedDayStr,
        therapies,
        medications,
        visibleStoredDoses,
        activeProfileId
      ),
    [visibleStoredDoses, medications, therapies, selectedDayStr, activeProfileId]
  );

  const displayedDoses = dosesForSelectedDay.filter((d) => {
    if (statusFilter !== 'all' && d.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = normalizePolishText(searchQuery);
      const normName = normalizePolishText(d.medicationName);
      const normTherapy = normalizePolishText(d.therapyName);
      const normInstructions = d.instructions ? normalizePolishText(d.instructions) : '';
      return normName.includes(q) || normTherapy.includes(q) || normInstructions.includes(q);
    }
    return true;
  });

  const compliance = calculateCompliance(dosesForSelectedDay);

  // Cabinet low-stock / expiry alerts count (excludes archived items)
  const cabinetAlertsCount = useMemo(() => {
    return medications.filter((med) => {
      if (med.archivedAt) return false;
      const therapy = therapies.find((t) => t.id === med.therapyId);
      if (therapy?.archivedAt) return false;
      if (activeProfileId !== 'all') {
        const profId = med.profileId || therapy?.profileId || 'self';
        if (profId !== activeProfileId) return false;
      }
      return evaluateCabinetStatus(med, undefined, lowStockPercent).status !== 'ok';
    }).length;
  }, [medications, therapies, activeProfileId, lowStockPercent]);

  const filteredTherapies = useMemo(() => {
    return therapies.filter(
      (t) => activeProfileId === 'all' || (t.profileId || 'self') === activeProfileId
    );
  }, [therapies, activeProfileId]);

  const activeTherapies = useMemo(
    () => filteredTherapies.filter((t) => !t.archivedAt && t.isActive),
    [filteredTherapies]
  );

  const pausedTherapies = useMemo(
    () => filteredTherapies.filter((t) => !t.archivedAt && !t.isActive),
    [filteredTherapies]
  );

  const archivedTherapies = useMemo(
    () => filteredTherapies.filter((t) => Boolean(t.archivedAt)),
    [filteredTherapies]
  );

  const archivedMedications = useMemo(() => {
    return medications.filter((m) => {
      if (!m.archivedAt) return false;
      const th = therapies.find((t) => t.id === m.therapyId);
      if (th?.archivedAt) return false;
      if (activeProfileId !== 'all') {
        return (m.profileId || th?.profileId || 'self') === activeProfileId;
      }
      return true;
    });
  }, [medications, therapies, activeProfileId]);

  const playGentleChime = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.22, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.85);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.85);
    } catch {
      // Audio playback blocked by browser autoplay policy
    }
  };

  const triggerNativeDesktopNotification = (dose: DoseItem, isTest = false) => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        const prof = profiles.find((p) => p.id === (dose.profileId || 'self'));
        const titlePrefix = isTest
          ? 'Test powiadomienia'
          : prof
          ? `Czas na lek — ${prof.name}`
          : 'Czas na lek';
        new Notification(`${titlePrefix}: ${dose.medicationName}`, {
          body: `Dawka: ${formatDoseDisplay(dose.doseAmount, dose.type)} · ${dose.therapyName}`,
        });
      }
    }
  };

  const requestBrowserNotifications = async () => {
    try {
      localStorage.setItem('medplaner_onboarding_permissions_prompted', 'true');
    } catch {}
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermStatus('unsupported');
      setIsPermissionSheetOpen(false);
      onShowToast?.('Ta przeglądarka nie obsługuje powiadomień systemowych.');
      return;
    }
    try {
      const res = await Notification.requestPermission();
      setNotificationPermStatus(res);
      setIsPermissionSheetOpen(false);
      if (res === 'granted') {
        onShowToast?.('Przypomnienia zostały włączone.');
      } else {
        onShowToast?.('Powiadomienia są wyłączone. Możesz je włączyć w ustawieniach przeglądarki.');
      }
    } catch {
      setIsPermissionSheetOpen(false);
    }
  };

  const maybeOpenOnboardingPermissions = () => {
    try {
      const alreadyPrompted = localStorage.getItem('medplaner_onboarding_permissions_prompted');
      const currentPerm = getBrowserNotificationPermission();
      setNotificationPermStatus(currentPerm);
      if (!alreadyPrompted && currentPerm === 'default') {
        setIsPermissionSheetOpen(true);
      }
    } catch {}
  };

  const commitTakeDose = (dose: DoseItem) => {
    onTakeDose(dose.id, dose);
    onShowToast?.(`Oznaczono jako przyjęte: ${dose.medicationName}`, () => onUndoDose(dose.id));

    const remainingPending = dosesForSelectedDay.filter(
      (d) => d.id !== dose.id && d.status !== 'taken'
    ).length;
    if (remainingPending === 0 && dosesForSelectedDay.length > 0) {
      confetti({
        particleCount: 65,
        spread: 58,
        origin: { y: 0.6 },
        colors: ['#0f766e', '#14b8a6', '#f59e0b', '#3b82f6'],
      });
    }
  };

  const handleTakeDoseWithFeedback = (dose: DoseItem) => {
    setOpenDoseMenuId(null);
    if (isFutureDoseItem(dose, todayStr)) {
      setFutureDoseConfirmTarget(dose);
      return;
    }
    commitTakeDose(dose);
  };

  const handleSnoozeDoseWithFeedback = (doseId: string, minutes: number, virtualDose?: DoseItem) => {
    onSnoozeDose(doseId, minutes, virtualDose);
    const medName = virtualDose?.medicationName || 'dawka';
    onShowToast?.(`Odłożono „${medName}” o ${minutes} min.`, () => onUndoDose(doseId));
  };

  const handleSkipDoseConfirmed = (dose: DoseItem) => {
    onSkipDose(dose.id, dose);
    onShowToast?.(`Pominięto dawkę: ${dose.medicationName}`, () => onUndoDose(dose.id));
  };

  const handleAddMedicationWithFeedback = (
    medData: Omit<Medication, 'id'>,
    therapyOverride?: Therapy
  ) => {
    const hadNoMeds = medications.length === 0;
    onAddMedication(medData, therapyOverride);
    const th = therapyOverride || therapies.find((t) => t.id === medData.therapyId);
    const prof = profiles.find((p) => p.id === (medData.profileId || th?.profileId || 'self'));
    const thName = th?.name || 'Moje leki';
    const profName = prof?.name ? ` (${prof.name})` : '';
    onShowToast?.(`Lek „${medData.name}” dodany do „${thName}”${profName}.`);
    if (hadNoMeds) {
      maybeOpenOnboardingPermissions();
    }
  };

  const handleHighlightDoseFromNotification = (dose: DoseItem) => {
    setIncomingNotificationDose(null);
    setActiveTab('today');
    setSelectedDayStr(dose.date || todayStr);
    setStatusFilter('all');
    setHighlightedDoseId(dose.id);
    window.setTimeout(() => {
      setHighlightedDoseId((curr) => (curr === dose.id ? null : curr));
    }, 4000);
  };

  const handleTriggerSimulatedAlarm = () => {
    const target =
      dosesForSelectedDay.find((d) => d.status === 'pending' || d.status === 'snoozed') ||
      dosesForSelectedDay[0];
    if (target) {
      playGentleChime();
      setIncomingNotificationIsTest(true);
      setIncomingNotificationDose(target);
      triggerNativeDesktopNotification(target, true);
    } else {
      onShowToast?.('Dodaj najpierw lek, aby przetestować powiadomienie.');
    }
  };

  const handleStartBackgroundTest = () => {
    setIsPhoneLocked(true);
    setBgCountdown(5);
    const target =
      dosesForSelectedDay.find((d) => d.status === 'pending' || d.status === 'snoozed') ||
      dosesForSelectedDay[0];

    let remaining = 5;
    const interval = setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        setBgCountdown(remaining);
      } else {
        clearInterval(interval);
        setBgCountdown(null);
        playGentleChime();
        if (target) {
          setIncomingNotificationIsTest(true);
          setIncomingNotificationDose(target);
          triggerNativeDesktopNotification(target, true);
        }
      }
    }, 1000);
  };

  // Ring geometry for SVG Adherence Ring
  const ringRadius = 26;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - compliance.percentage / 100);

  const renderTherapyCard = (therapy: Therapy) => {
    const therapyMeds = medications.filter((m) => m.therapyId === therapy.id && !m.archivedAt);
    const profile = profiles.find((p) => p.id === (therapy.profileId || 'self'));
    const isPaused = !therapy.isActive;
    const dateRangeLabel =
      therapy.startDate && therapy.endDate
        ? `${therapy.startDate} – ${therapy.endDate}`
        : therapy.startDate
        ? `Od ${therapy.startDate}`
        : therapy.endDate
        ? `Do ${therapy.endDate}`
        : null;

    return (
      <div
        key={therapy.id}
        className={`rounded-2xl border p-4 shadow-2xs space-y-3 transition-colors ${
          isPaused
            ? 'bg-slate-50/90 border-slate-200/80 opacity-90'
            : 'bg-white border-slate-200/80'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className={`w-3.5 h-3.5 rounded-full shrink-0 mt-1 ${isPaused ? 'opacity-50' : ''}`}
              style={{ backgroundColor: therapy.color }}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h4
                  className={`font-bold text-sm leading-tight truncate ${
                    isPaused ? 'text-slate-600' : 'text-slate-900'
                  }`}
                >
                  {therapy.name}
                </h4>
                {isPaused && (
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                    Wstrzymana
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {profile?.name || 'Mój profil'}
                {dateRangeLabel ? ` · ${dateRangeLabel}` : ''}
                {therapy.description ? ` · ${therapy.description}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onToggleTherapyActive(therapy.id)}
              title={isPaused ? 'Wznów terapię' : 'Wstrzymaj terapię'}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors ${
                isPaused
                  ? 'bg-teal-700 hover:bg-teal-800 text-white'
                  : 'bg-slate-100 hover:bg-amber-100 text-slate-600 hover:text-amber-800'
              }`}
            >
              {isPaused ? (
                <>
                  <PlayCircle className="w-3 h-3" />
                  <span>Wznów</span>
                </>
              ) : (
                <>
                  <PauseCircle className="w-3 h-3" />
                  <span>Wstrzymaj</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingTherapyTarget(therapy);
                setIsAddTherapyOpen(true);
              }}
              title="Edytuj terapię"
              aria-label={`Edytuj terapię ${therapy.name}`}
              className="p-1.5 text-slate-400 hover:text-teal-700 hover:bg-teal-50 rounded-lg transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (onArchiveTherapy) {
                  onArchiveTherapy(therapy.id);
                } else {
                  setConfirmDeleteTherapyTarget(therapy);
                }
              }}
              title="Przenieś terapię do archiwum"
              aria-label={`Przenieś terapię ${therapy.name} do archiwum`}
              className="p-1.5 text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
            >
              <Archive className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="bg-slate-50 rounded-xl p-2.5 space-y-2 border border-slate-100">
          <div className="text-[11px] font-bold text-slate-500 flex items-center justify-between px-1">
            <span>Leki w terapii ({therapyMeds.length})</span>
            <button
              type="button"
              onClick={() => {
                setEditingMedicationTarget(null);
                setPreselectedTherapyIdForMed(therapy.id);
                setIsAddMedOpen(true);
              }}
              className="text-teal-700 hover:underline font-bold"
            >
              + Dodaj lek
            </button>
          </div>

          {therapyMeds.length === 0 ? (
            <p className="text-xs text-slate-400 italic px-1">Brak aktywnych leków.</p>
          ) : (
            therapyMeds.map((m) => (
              <div
                key={m.id}
                className="bg-white p-2.5 rounded-xl border border-slate-200/80 flex items-center justify-between text-xs"
              >
                <div className="flex-1 min-w-0 pr-2">
                  <div className="font-bold text-slate-900 truncate">{m.name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    {formatDoseDisplay(m.doseAmount, m.type)} · {m.times.join(', ')}
                    {typeof m.stockQuantity === 'number' && ` · Zapas: ${m.stockQuantity}`}
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMedicationTarget(m);
                      setPreselectedTherapyIdForMed(therapy.id);
                      setIsAddMedOpen(true);
                    }}
                    className="p-2 text-slate-400 hover:text-teal-700 hover:bg-teal-50 rounded-lg transition-colors"
                    title="Edytuj lek"
                    aria-label={`Edytuj lek ${m.name}`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (onArchiveMedication) {
                        onArchiveMedication(m.id);
                      } else {
                        setConfirmDeleteMedTarget({ med: m, therapyName: therapy.name });
                      }
                    }}
                    className="p-2 text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                    title="Przenieś lek do archiwum"
                    aria-label={`Przenieś lek ${m.name} do archiwum`}
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col items-center w-full">
      {/* Compact Simulator Utility Strip */}
      <div className="w-full max-w-[400px] mb-3 flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleStartBackgroundTest}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-semibold transition-colors"
            title="Zablokuj ekran i przetestuj powiadomienie za 5s"
          >
            <Lock className="w-3.5 h-3.5 text-teal-300" />
            <span>{bgCountdown !== null ? `Alarm za ${bgCountdown}s` : 'Test w tle (5s)'}</span>
          </button>

          <button
            type="button"
            onClick={handleTriggerSimulatedAlarm}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-semibold transition-colors"
            title="Wyślij testowe powiadomienie teraz"
          >
            <BellRing className="w-3.5 h-3.5" />
            <span>Alarm</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIsBgDiagnosisOpen(true)}
            className="p-2 text-slate-500 hover:text-teal-700 hover:bg-white rounded-xl transition-colors"
            title="Diagnostyka powiadomień w tle"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onResetSampleData}
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-white rounded-xl transition-colors"
            title="Przywróć dane demonstracyjne"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Dawko-inspired Refined Mobile Device Frame */}
      <div className="relative w-full max-w-[400px] rounded-[46px] bg-[#161B22] p-3 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.28)] ring-1 ring-slate-800/80">
        {/* Dynamic Island Speaker Pill */}
        <div className="absolute top-5 left-1/2 -translate-x-1/2 w-24 h-5 bg-black rounded-full z-40 flex items-center justify-end pr-2">
          <div className="w-2 h-2 rounded-full bg-slate-800 ring-1 ring-slate-700" />
        </div>

        {/* Screen Container */}
        <div
          className={`relative w-full rounded-[36px] overflow-hidden flex flex-col h-[752px] ${
            isHighContrast
              ? 'bg-white border-4 border-black text-black'
              : isDarkTheme
                ? 'bg-[#0F171A] border border-slate-700 text-slate-100'
                : 'bg-[#F5F7F8] border border-slate-200/80'
          } ${isSimpleMode ? 'text-[15px]' : ''}`}
        >
          {/* Device Status Bar */}
          <div
            className={`pt-3 px-7 pb-1.5 flex items-center justify-between text-[11px] font-bold shrink-0 select-none tabular-nums ${
              isHighContrast
                ? 'bg-white text-black'
                : isDarkTheme
                  ? 'bg-[#141E22] text-slate-200'
                  : 'bg-white text-slate-800'
            }`}
          >
            <span>09:41</span>
            <div className="flex items-center gap-1.5">
              <span>5G</span>
              <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
              <span>100%</span>
            </div>
          </div>

          {/* Realistic Lock Screen Overlay (Background Test Mode) */}
          {isPhoneLocked && (
            <div className="absolute inset-0 z-30 bg-slate-950 text-white flex flex-col justify-between p-6">
              <div className="flex items-center justify-between text-xs text-slate-400 pt-5">
                <span className="flex items-center gap-1.5 font-medium">
                  <Lock className="w-3.5 h-3.5 text-teal-400" /> Ekran zablokowany
                </span>
                <span className="tabular-nums">100%</span>
              </div>

              <div className="text-center my-auto space-y-2">
                <div className="text-5xl font-light tracking-tight text-white tabular-nums">
                  {new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}
                </div>
                <div className="text-xs text-teal-200/90 font-medium capitalize">
                  {new Date().toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })}
                </div>

                {bgCountdown !== null ? (
                  <div className="mt-6 mx-auto max-w-[240px] p-4 rounded-3xl bg-white/10 border border-white/15 backdrop-blur-md space-y-1">
                    <div className="text-xs font-semibold text-teal-300">Budzenie alarmu w tle</div>
                    <div className="text-3xl font-black text-white tabular-nums">{bgCountdown} s</div>
                    <p className="text-[11px] text-slate-300 leading-snug">
                      System Android wybudzi powiadomienie przez exactAllowWhileIdle.
                    </p>
                  </div>
                ) : (
                  <div className="mt-5 p-3.5 rounded-2xl bg-white/10 border border-white/15 text-xs text-slate-200 max-w-[240px] mx-auto">
                    Powiadomienie zostało wyzwolone w pasku systemowym.
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsPhoneLocked(false)}
                className="w-full py-3 px-4 bg-white/15 hover:bg-white/25 border border-white/20 rounded-2xl text-xs font-bold text-white flex items-center justify-center gap-2 transition-colors"
              >
                <Unlock className="w-4 h-4 text-teal-300" />
                Odblokuj telefon
              </button>
            </div>
          )}

          {/* Clean iOS-inspired App Header */}
          <div
            className={`px-5 pt-2 pb-3 border-b shrink-0 ${
              isHighContrast
                ? 'bg-white border-b-2 border-black'
                : isDarkTheme
                  ? 'bg-[#141E22] border-slate-700'
                  : 'bg-white border-slate-200/70'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/logo-icon.png"
                  alt="MedPlaner logo"
                  className="w-9 h-9 rounded-xl object-contain bg-white border border-slate-200/80 p-0.5 shrink-0"
                />
                <div className="min-w-0">
                  <h1
                    className={`font-extrabold text-base leading-tight tracking-tight truncate ${
                      isDarkTheme ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    MedPlaner
                  </h1>
                  <p
                    className={`text-xs font-medium truncate ${
                      isHighContrast
                        ? 'text-black'
                        : isDarkTheme
                          ? 'text-slate-300'
                          : 'text-slate-600'
                    }`}
                  >
                    {activeProfileId === 'all'
                      ? profiles.length <= 1
                        ? profiles[0]?.name || 'Moje leki'
                        : 'Wszystkie osoby'
                      : `Osoba: ${profiles.find((p) => p.id === activeProfileId)?.name || 'Moje leki'}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('more')}
                  aria-label="Ustawienia i tryb prosty"
                  className={`p-1.5 rounded-xl transition-colors ${
                    isHighContrast
                      ? 'border-2 border-black text-black bg-white'
                      : isDarkTheme
                        ? 'text-slate-200 hover:bg-slate-700'
                        : 'text-slate-600 hover:bg-slate-100'
                  }`}
                  title="Ustawienia i tryb prosty"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsDrugDatabaseOpen(true)}
                  className="px-2 py-1.5 text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-xl text-xs font-bold flex items-center gap-1 transition-colors"
                  title="Otwórz bazę ponad 2700 leków"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>Baza</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingMedicationTarget(null);
                    setPreselectedTherapyIdForMed(null);
                    setIsAddMedOpen(true);
                  }}
                  className="px-2.5 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold flex items-center gap-1 transition-colors"
                  title="Dodaj nowy lek"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Lek</span>
                </button>
              </div>
            </div>

            {/* Profile Switcher Strip (hidden when only 1 person exists to reduce clutter) */}
            {activeTab !== 'sync' && profiles.length > 1 && (
              <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => onSelectProfile('all')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                    activeProfileId === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Wszyscy
                </button>
                {profiles.map((prof) => {
                  const selected = activeProfileId === prof.id;
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => onSelectProfile(prof.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                        selected
                          ? 'bg-teal-700 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: selected ? '#99F6E4' : prof.avatarColor }}
                      />
                      <span>{prof.name}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setIsProfileManagerOpen(true)}
                  title="Zarządzaj osobami"
                  aria-label="Zarządzaj osobami"
                  className="ml-auto px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap bg-teal-50 text-teal-800 hover:bg-teal-100 border border-teal-200/70 flex items-center gap-1 shrink-0 transition-colors"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Osoby</span>
                </button>
              </div>
            )}
          </div>

          {/* Main Scrollable Screen Content */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5 no-scrollbar">
            {/* TAB 1: DZIŚ (DAWKO-INSPIRED TODAY VIEW) */}
            {activeTab === 'today' && medications.length === 0 && (
              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 text-center space-y-4 my-6 shadow-2xs">
                <div className="w-16 h-16 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
                  <Pill className="w-8 h-8" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Zacznij od dodania pierwszego leku
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Zajmie to minutę. Domyślna lista „Moje leki” utworzy się automatycznie w tle, a o przypomnienia poprosimy dopiero potem.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingMedicationTarget(null);
                    setPreselectedTherapyIdForMed(null);
                    setIsAddMedOpen(true);
                  }}
                  className="w-full min-h-[48px] py-3 px-4 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-xs"
                >
                  <Plus className="w-5 h-5" />
                  <span>Dodaj pierwszy lek</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsDrugDatabaseOpen(true)}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Database className="w-3.5 h-3.5 text-teal-700" />
                  <span>Lub wybierz z bazy 2700+ leków</span>
                </button>
              </div>
            )}

            {activeTab === 'today' && medications.length > 0 && (
              <>
                {/* Discrete 30-day overdue backup reminder banner */}
                {showBackupReminderBanner && (
                  <div
                    role="status"
                    className="p-3 rounded-2xl bg-teal-50 border border-teal-200 space-y-2"
                  >
                    <div className="flex items-start gap-2">
                      <HardDriveDownload className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-teal-950">
                          Warto zrobić kopię zapasową
                        </p>
                        <p className="text-[11px] text-teal-900 leading-snug">
                          Minęło ponad 30 dni od ostatniego zapisu. Zabezpiecz listę leków i historię.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab('sync')}
                        className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold"
                      >
                        Zrób kopię
                      </button>
                      <button
                        type="button"
                        onClick={() => onDismissBackupReminderBanner?.()}
                        className="px-2.5 py-1.5 rounded-lg text-teal-800 hover:bg-teal-100 text-[11px] font-bold"
                      >
                        Przypomnij później
                      </button>
                    </div>
                  </div>
                )}

                {/* Gentle unconfirmed yesterday dose prompt */}
                {yesterdayUnconfirmedDoses.length > 0 && (() => {
                  const yd = yesterdayUnconfirmedDoses[0];
                  const extraCount = yesterdayUnconfirmedDoses.length - 1;
                  return (
                    <div
                      role="region"
                      aria-label={`Wczoraj o ${yd.time} nie potwierdzono dawki ${yd.medicationName}`}
                      className="p-3 rounded-2xl bg-amber-50 border border-amber-300 space-y-2"
                    >
                      <div className="flex items-start gap-2">
                        <History className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-amber-950 leading-snug">
                            Wczoraj o {yd.time} nie potwierdzono dawki — przyjęta czy pominięta?
                          </p>
                          <p className="text-[11px] text-amber-900">
                            {yd.medicationName} · {formatDoseDisplay(yd.doseAmount, yd.type)}
                            {extraCount > 0 ? ` (oraz ${extraCount} więcej)` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onTakeDose(yd.id, yd);
                            onShowToast?.(
                              `Oznaczono wczorajszą dawkę jako przyjętą: ${yd.medicationName}`,
                              () => onUndoDose(yd.id),
                            );
                          }}
                          className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold"
                        >
                          Przyjęta
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSkipDose(yd.id, yd);
                            onShowToast?.(
                              `Oznaczono wczorajszą dawkę jako pominiętą: ${yd.medicationName}`,
                              () => onUndoDose(yd.id),
                            );
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white border border-amber-400 text-amber-950 text-[11px] font-bold"
                        >
                          Pominięta
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Notification permission warning banner */}
                {(notificationPermStatus === 'denied' || notificationPermStatus === 'default') && (
                  <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300/80 flex items-center justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Bell className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-amber-950">
                          {notificationPermStatus === 'denied'
                            ? 'Powiadomienia są zablokowane'
                            : 'Włącz przypomnienia o lekach'}
                        </p>
                        <p className="text-xs text-amber-900 leading-snug">
                          {notificationPermStatus === 'denied'
                            ? 'Bez zgody w przeglądarce alarmy nie pojawią się w tle.'
                            : 'Aplikacja wyśle sygnał o wybranej porze.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsPermissionSheetOpen(true)}
                      className="px-2.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold shrink-0 whitespace-nowrap"
                    >
                      Włącz
                    </button>
                  </div>
                )}

                {/* 7-Day Horizontal Strip right inside Today */}
                <div className="bg-white rounded-2xl border border-slate-200/80 p-2 grid grid-cols-7 gap-1">
                  {weekStrip.map((day) => {
                    const isSelected = day.iso === selectedDayStr;
                    return (
                      <button
                        key={day.iso}
                        type="button"
                        onClick={() => setSelectedDayStr(day.iso)}
                        className={`flex flex-col items-center justify-center py-2 rounded-xl transition-all tabular-nums ${
                          isSelected
                            ? 'bg-teal-700 text-white'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`text-[11px] uppercase font-bold ${
                            isSelected ? 'text-teal-200' : 'text-slate-500'
                          }`}
                        >
                          {day.dayShort}
                        </span>
                        <span className="text-sm font-extrabold mt-0.5">{day.dayNum}</span>
                        <span
                          className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                            day.isToday
                              ? isSelected
                                ? 'bg-emerald-300'
                                : 'bg-teal-600'
                              : 'bg-transparent'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Hero Summary Card (hides 100% ring when 0 doses scheduled) */}
                <div className="rounded-2xl bg-white border border-slate-200/80 p-4 shadow-2xs flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
                      {selectedDayStr === todayStr
                        ? 'Dzisiejsze dawkowanie'
                        : new Date(`${selectedDayStr}T12:00:00Z`).toLocaleDateString('pl-PL', {
                            weekday: 'long',
                            day: 'numeric',
                            month: 'short',
                          })}
                    </p>
                    <div className="text-2xl font-black text-slate-900 tracking-tight tabular-nums">
                      {compliance.total === 0 ? (
                        <span>Brak dawek</span>
                      ) : (
                        <>
                          {compliance.taken} z {compliance.total}{' '}
                          <span className="text-sm font-semibold text-slate-500">dawek</span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">
                      {compliance.total === 0
                        ? 'Na ten dzień nie zaplanowano żadnego leku'
                        : compliance.taken === compliance.total
                        ? 'Wszystkie dawki na ten dzień przyjęte'
                        : `Pozostało ${compliance.total - compliance.taken} do przyjęcia`}
                    </p>
                  </div>

                  {compliance.total > 0 && (
                    <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
                      <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
                        <circle
                          cx="32"
                          cy="32"
                          r={ringRadius}
                          fill="none"
                          stroke="#E2E8F0"
                          strokeWidth="6"
                        />
                        <circle
                          cx="32"
                          cy="32"
                          r={ringRadius}
                          fill="none"
                          stroke="#0F766E"
                          strokeWidth="6"
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringOffset}
                          className="transition-all duration-500 ease-out"
                        />
                      </svg>
                      <span className="absolute text-xs font-extrabold text-slate-900 tabular-nums">
                        {compliance.percentage}%
                      </span>
                    </div>
                  )}
                </div>

                {/* Cabinet Alert Shortcut */}
                {cabinetAlertsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('cabinet')}
                    className="w-full p-3 rounded-2xl bg-amber-50/90 border border-amber-300/80 flex items-center justify-between text-left hover:bg-amber-50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                      <div>
                        <p className="text-xs font-bold text-amber-950">
                          Apteczka: {cabinetAlertsCount}{' '}
                          {cabinetAlertsCount === 1 ? 'lek wymaga uwagi' : 'leki wymagają uwagi'}
                        </p>
                        <p className="text-xs text-amber-900">
                          Sprawdź kończące się opakowania i daty ważności
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-amber-800 shrink-0" />
                  </button>
                )}

                {/* Search + Segmented Status Filter */}
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Szukaj leku, dawki lub terapii..."
                      className="w-full pl-9 pr-8 py-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-teal-600"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Wyczyść wyszukiwanie"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Clean segmented filter tabs */}
                  <div className="grid grid-cols-4 bg-slate-200/70 p-0.5 rounded-xl text-xs font-bold tabular-nums">
                    {[
                      { id: 'all', label: `Wszyst. (${dosesForSelectedDay.length})` },
                      {
                        id: 'pending',
                        label: `Czeka (${dosesForSelectedDay.filter((d) => d.status === 'pending').length})`,
                      },
                      {
                        id: 'taken',
                        label: `Przyjęte (${dosesForSelectedDay.filter((d) => d.status === 'taken').length})`,
                      },
                      {
                        id: 'snoozed',
                        label: `Odłoż. (${dosesForSelectedDay.filter((d) => d.status === 'snoozed').length})`,
                      },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setStatusFilter(f.id as 'all' | 'pending' | 'taken' | 'snoozed')}
                        className={`py-1.5 px-1 rounded-lg transition-all truncate ${
                          statusFilter === f.id
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick Drug Registry Link */}
                <button
                  type="button"
                  onClick={() => setIsDrugDatabaseOpen(true)}
                  className="w-full p-3 rounded-2xl bg-white border border-slate-200/80 hover:border-teal-400 flex items-center justify-between text-left transition-colors group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                      <Database className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-extrabold text-slate-900">
                        Baza Leków URPL / NFZ · 2700+ pozycji
                      </div>
                      <div className="text-xs text-slate-600">
                        Wyszukaj lek po nazwie lub substancji czynnej
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-teal-700 transition-colors shrink-0" />
                </button>

                {/* Chronological Time-of-Day Timeline */}
                {displayedDoses.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center">
                    <Sparkles className="w-7 h-7 text-teal-500 mx-auto mb-2" />
                    <p className="text-slate-800 font-bold text-sm">
                      {searchQuery
                        ? `Brak dawek dla "${searchQuery}"`
                        : 'Brak dawek do wyświetlenia'}
                    </p>
                    <p className="text-slate-500 text-xs mt-1">
                      Dodaj lek z bazy lub zmień wybrany filtr.
                    </p>
                  </div>
                ) : (
                  (() => {
                    const morning = displayedDoses.filter(
                      (d) => (d.status === 'snoozed' && d.snoozedUntil ? d.snoozedUntil : d.time) < '12:00'
                    );
                    const afternoon = displayedDoses.filter((d) => {
                      const t = d.status === 'snoozed' && d.snoozedUntil ? d.snoozedUntil : d.time;
                      return t >= '12:00' && t < '18:00';
                    });
                    const evening = displayedDoses.filter(
                      (d) => (d.status === 'snoozed' && d.snoozedUntil ? d.snoozedUntil : d.time) >= '18:00'
                    );

                    const renderSection = (
                      title: string,
                      items: DoseItem[],
                      icon: React.ReactNode
                    ) => {
                      if (items.length === 0) return null;
                      const takenCount = items.filter((d) => d.status === 'taken').length;

                      return (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between px-1">
                            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                              {icon}
                              <span>{title}</span>
                            </div>
                            <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                              {takenCount}/{items.length}
                            </span>
                          </div>

                          <div className="space-y-2">
                            {items.map((dose) => {
                              const isTaken = dose.status === 'taken';
                              const isSnoozed = dose.status === 'snoozed';
                              const isSkipped = dose.status === 'skipped';
                              const isHighlighted = highlightedDoseId === dose.id;
                              const linkedMed = medications.find((m) => m.id === dose.medicationId);
                              const stockEval = linkedMed
                                ? evaluateCabinetStatus(linkedMed, undefined, lowStockPercent)
                                : null;
                              const timing = formatDoseTimingPresentation(dose, todayStr);
                              const doseProfile = profiles.find((p) => p.id === (dose.profileId || 'self'));
                              const isMenuOpen = openDoseMenuId === dose.id;

                              const timingBadgeColor =
                                timing.tone === 'emerald'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : timing.tone === 'rose'
                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                  : timing.tone === 'amber'
                                  ? 'bg-amber-100 text-amber-950 border-amber-300'
                                  : timing.tone === 'teal'
                                  ? 'bg-teal-50 text-teal-900 border-teal-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200';

                              return (
                                <div
                                  key={dose.id}
                                  className={`relative bg-white rounded-2xl border p-3.5 transition-all ${
                                    isHighlighted
                                      ? 'ring-2 ring-teal-600 border-teal-500 shadow-md'
                                      : isTaken
                                      ? 'border-emerald-200/70 bg-emerald-50/20'
                                      : isSnoozed
                                      ? 'border-amber-300/80'
                                      : timing.tone === 'rose'
                                      ? 'border-rose-300/80'
                                      : 'border-slate-200/80'
                                  }`}
                                >
                                  <div className="flex items-start gap-3">
                                    {/* Time Block */}
                                    <div
                                      className={`w-16 py-2 px-1 rounded-xl text-center shrink-0 tabular-nums ${
                                        isTaken
                                          ? 'bg-emerald-50 text-emerald-800'
                                          : isSnoozed
                                          ? 'bg-amber-100 text-amber-950'
                                          : timing.tone === 'rose'
                                          ? 'bg-rose-50 text-rose-900'
                                          : 'bg-slate-100 text-slate-900'
                                      }`}
                                    >
                                      <div className="text-xs font-black leading-none">
                                        {isSnoozed && dose.snoozedUntil ? dose.snoozedUntil : dose.time}
                                      </div>
                                      <div className="text-[10px] font-bold mt-1 leading-tight opacity-85">
                                        {timing.shortBadge}
                                      </div>
                                    </div>

                                    {/* Metadata + Drug Name */}
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center gap-1.5 text-xs text-slate-600 font-medium">
                                        <span
                                          className="w-2 h-2 rounded-full shrink-0"
                                          style={{ backgroundColor: dose.therapyColor }}
                                        />
                                        <span className="truncate">{dose.therapyName}</span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setNoteDoseTarget(dose);
                                            setNoteDraft(dose.note || '');
                                          }}
                                          title={dose.note ? 'Edytuj notatkę do dawki' : 'Dodaj notatkę do dawki'}
                                          aria-label="Notatka do dawki"
                                          className={`ml-auto p-1 rounded-md transition-colors shrink-0 ${
                                            dose.note
                                              ? 'text-amber-700 bg-amber-50 hover:bg-amber-100'
                                              : 'text-slate-400 hover:text-teal-700 hover:bg-slate-100'
                                          }`}
                                        >
                                          <StickyNote className="w-3.5 h-3.5" />
                                        </button>
                                      </div>

                                      {/* Strong colored person badge when viewing all persons */}
                                      {activeProfileId === 'all' && profiles.length > 1 && doseProfile && (
                                        <div className="mt-1">
                                          <span
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold text-white"
                                            style={{ backgroundColor: doseProfile.avatarColor }}
                                          >
                                            {doseProfile.name}
                                          </span>
                                        </div>
                                      )}

                                      <h4
                                        className={`font-bold text-sm leading-snug mt-0.5 truncate ${
                                          isTaken || isSkipped ? 'line-through text-slate-400' : 'text-slate-900'
                                        }`}
                                      >
                                        {dose.medicationName}
                                      </h4>

                                      <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                                        <strong className="text-teal-800">
                                          {formatDoseDisplay(dose.doseAmount, dose.type)}
                                        </strong>
                                        {dose.instructions && (
                                          <span className="text-slate-500"> · {dose.instructions}</span>
                                        )}
                                      </p>

                                      {/* Timing delta indicator */}
                                      {!isTaken && !isSkipped && (
                                        <div className="mt-1.5">
                                          <span
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold tabular-nums ${timingBadgeColor}`}
                                          >
                                            <Clock className="w-3 h-3 shrink-0" />
                                            <span>{timing.label}</span>
                                          </span>
                                        </div>
                                      )}

                                      {dose.note && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setNoteDoseTarget(dose);
                                            setNoteDraft(dose.note || '');
                                          }}
                                          className="mt-1.5 w-full text-left px-2.5 py-1.5 rounded-lg bg-amber-50/90 border border-amber-200/80 text-xs text-amber-900 flex items-center justify-between gap-2 hover:bg-amber-100/70 transition-colors"
                                        >
                                          <span className="truncate">{dose.note}</span>
                                          <Pencil className="w-3 h-3 text-amber-700 shrink-0" />
                                        </button>
                                      )}

                                      {linkedMed &&
                                        stockEval?.isLowStock &&
                                        typeof linkedMed.stockQuantity === 'number' && (
                                          <p className="text-xs font-semibold text-amber-800 mt-1 flex items-center gap-1 tabular-nums">
                                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                            <span>
                                              Zapas: {linkedMed.stockQuantity}{' '}
                                              {MEDICATION_TYPE_LABELS[linkedMed.type]?.unit || 'szt.'}
                                            </span>
                                          </p>
                                        )}
                                    </div>
                                  </div>

                                  {!isTaken && !isSkipped ? (
                                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center gap-2 relative">
                                      <button
                                        type="button"
                                        aria-label={`Oznacz jako przyjęte: ${dose.medicationName}`}
                                        onClick={() => handleTakeDoseWithFeedback(dose)}
                                        className={`flex-1 px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold flex items-center justify-center gap-1.5 transition-colors ${
                                          isSimpleMode ? 'min-h-[52px] py-2.5 text-sm' : 'min-h-[42px] py-2 text-xs'
                                        }`}
                                      >
                                        <Check className={isSimpleMode ? 'w-5 h-5' : 'w-4 h-4'} />
                                        <span>Przyjęte</span>
                                      </button>
                                      <button
                                        type="button"
                                        aria-label={`Odłóż dawkę: ${dose.medicationName}`}
                                        onClick={() => {
                                          setOpenDoseMenuId(null);
                                          setSnoozeDoseTarget(dose);
                                        }}
                                        className={`px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold flex items-center justify-center gap-1 transition-colors ${
                                          isSimpleMode ? 'min-h-[52px] py-2.5 text-sm' : 'min-h-[42px] py-2 text-xs'
                                        }`}
                                      >
                                        <Clock className={isSimpleMode ? 'w-4 h-4 text-amber-700' : 'w-3.5 h-3.5 text-amber-700'} />
                                        <span>Odłóż</span>
                                      </button>
                                      <div className="relative">
                                        <button
                                          type="button"
                                          aria-label="Więcej opcji dawki"
                                          onClick={() =>
                                            setOpenDoseMenuId((curr) =>
                                              curr === dose.id ? null : dose.id
                                            )
                                          }
                                          className="min-h-[42px] min-w-[38px] rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 flex items-center justify-center transition-colors"
                                        >
                                          <MoreVertical className="w-4 h-4" />
                                        </button>
                                        {isMenuOpen && (
                                          <div className="absolute right-0 bottom-full mb-1 z-20 w-44 bg-white rounded-xl border border-slate-200 shadow-xl py-1">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setOpenDoseMenuId(null);
                                                setNoteDoseTarget(dose);
                                                setNoteDraft(dose.note || '');
                                              }}
                                              className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                            >
                                              <StickyNote className="w-3.5 h-3.5 text-amber-600" />
                                              <span>{dose.note ? 'Edytuj notatkę' : 'Dodaj notatkę'}</span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setOpenDoseMenuId(null);
                                                setSkipConfirmTarget(dose);
                                              }}
                                              className="w-full text-left px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 flex items-center gap-2"
                                            >
                                              <X className="w-3.5 h-3.5" />
                                              <span>Pomiń tę dawkę</span>
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                                      {isTaken ? (
                                        <span className="text-xs font-bold text-emerald-700 flex items-center gap-1.5 tabular-nums">
                                          <Check className="w-4 h-4" />
                                          {timing.label}
                                        </span>
                                      ) : (
                                        <span className="text-xs font-semibold text-slate-600">
                                          Pominięte
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => onUndoDose(dose.id)}
                                        className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-teal-50 text-teal-800 text-xs font-bold flex items-center gap-1.5 transition-colors"
                                      >
                                        <Undo2 className="w-3.5 h-3.5" />
                                        <span>Cofnij</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    };

                    return (
                      <div className="space-y-4">
                        {renderSection(
                          'Rano · do 12:00',
                          morning,
                          <SunMedium className="w-3.5 h-3.5 text-amber-600" />
                        )}
                        {renderSection(
                          'Popołudnie · 12:00–18:00',
                          afternoon,
                          <Sun className="w-3.5 h-3.5 text-sky-600" />
                        )}
                        {renderSection(
                          'Wieczór · od 18:00',
                          evening,
                          <Moon className="w-3.5 h-3.5 text-indigo-600" />
                        )}
                      </div>
                    );
                  })()
                )}
              </>
            )}

            {/* TAB 2: KALENDARZ */}
            {activeTab === 'calendar' && (
              <CalendarView
                currentDate={todayStr}
                selectedDate={selectedDayStr}
                therapies={therapies}
                medications={medications}
                storedDoses={visibleStoredDoses}
                profiles={profiles}
                activeProfileId={activeProfileId}
                onSelectDate={(d) => setSelectedDayStr(d)}
                onTakeDose={(dose) => handleTakeDoseWithFeedback(dose)}
                onSnoozeDose={(dose) => setSnoozeDoseTarget(dose)}
                onSkipDose={(dose) => setSkipConfirmTarget(dose)}
                onUndoDose={onUndoDose}
                onAddMedication={() => {
                  setEditingMedicationTarget(null);
                  setPreselectedTherapyIdForMed(null);
                  setIsAddMedOpen(true);
                }}
                onEditDoseNote={(dose) => {
                  setNoteDoseTarget(dose);
                  setNoteDraft(dose.note || '');
                }}
              />
            )}

            {/* TAB 3: DOMOWA APTECZKA (DAWKO FEATURE) */}
            {activeTab === 'cabinet' && (
              <MedicineCabinetView
                medications={medications}
                therapies={therapies}
                profiles={profiles}
                doses={doses}
                activeProfileId={activeProfileId}
                lowStockPercent={lowStockPercent}
                onChangeLowStockPercent={onChangeLowStockPercent}
                onRefillMedication={onRefillMedication}
                onUpdateStockAndExpiry={onUpdateStockAndExpiry}
                onArchiveMedication={onArchiveMedication}
                onOpenPdfReport={() => setIsPdfReportOpen(true)}
                onAddMedication={() => {
                  setEditingMedicationTarget(null);
                  setPreselectedTherapyIdForMed(null);
                  setIsAddMedOpen(true);
                }}
                compact
              />
            )}

            {/* TAB 4: TERAPIE I LEKI */}
            {activeTab === 'therapies' && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-extrabold text-slate-900 text-sm">Aktywne terapie</h3>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {profiles.length <= 1 && (
                      <button
                        type="button"
                        onClick={() => setIsProfileManagerOpen(true)}
                        className="px-2 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 transition-colors whitespace-nowrap"
                        title="Zarządzaj osobami"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Osoby</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsPdfReportOpen(true)}
                      className="px-2.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold flex items-center gap-1 transition-colors whitespace-nowrap"
                      title="Generuj kartę przebiegu terapii PDF dla lekarza"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Raport PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTherapyTarget(null);
                        setReopenAddMedAfterTherapy(false);
                        setIsAddTherapyOpen(true);
                      }}
                      className="text-xs text-teal-700 hover:text-teal-800 font-bold flex items-center gap-1 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" /> Nowa
                    </button>
                  </div>
                </div>

                {activeTherapies.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-5 text-center space-y-1">
                    <p className="text-xs font-bold text-slate-700">Brak aktywnych terapii</p>
                    <p className="text-[11px] text-slate-400">
                      Utwórz nową terapię lub wznów wstrzymaną poniżej.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">{activeTherapies.map(renderTherapyCard)}</div>
                )}

                {pausedTherapies.length > 0 && (
                  <div className="pt-2 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-500 px-1">
                      <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                      <span>Wstrzymane ({pausedTherapies.length})</span>
                    </div>
                    <div className="space-y-3">{pausedTherapies.map(renderTherapyCard)}</div>
                  </div>
                )}

                {/* Collapsible Archive Section */}
                {(archivedTherapies.length > 0 || archivedMedications.length > 0) && (
                  <div className="pt-2">
                    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setIsArchiveExpanded((v) => !v)}
                        className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <Archive className="w-4 h-4 text-slate-500" />
                          <span className="text-xs font-extrabold text-slate-800">
                            Archiwum ({archivedTherapies.length + archivedMedications.length})
                          </span>
                        </div>
                        <ChevronRight
                          className={`w-4 h-4 text-slate-400 transition-transform ${
                            isArchiveExpanded ? 'rotate-90' : ''
                          }`}
                        />
                      </button>

                      {isArchiveExpanded && (
                        <div className="px-3 pb-3 pt-1 border-t border-slate-100 space-y-2.5">
                          <p className="text-[11px] text-slate-500 px-1 leading-relaxed">
                            Pozycje w archiwum nie planują nowych dawek, ale zachowują pełną historię w raportach PDF.
                          </p>

                          {archivedTherapies.map((th) => {
                            const medsCount = medications.filter((m) => m.therapyId === th.id).length;
                            return (
                              <div
                                key={th.id}
                                className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-700 truncate">
                                      {th.name}
                                    </p>
                                    <p className="text-[11px] text-slate-500 tabular-nums">
                                      Terapia · {medsCount} {medsCount === 1 ? 'lek' : 'leków'}
                                    </p>
                                  </div>
                                  <span className="text-[10px] font-bold text-slate-600 bg-slate-200 px-1.5 py-0.5 rounded">
                                    Archiwum
                                  </span>
                                </div>
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onRestoreTherapy?.(th.id)}
                                    className="px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold"
                                  >
                                    Przywróć
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteTherapyTarget(th)}
                                    className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-[11px] font-bold"
                                  >
                                    Usuń na stałe
                                  </button>
                                </div>
                              </div>
                            );
                          })}

                          {archivedMedications.map((m) => {
                            const th = therapies.find((t) => t.id === m.therapyId);
                            return (
                              <div
                                key={m.id}
                                className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-700 truncate">
                                      {m.name}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      Lek · {th?.name || 'Terapia'}
                                    </p>
                                  </div>
                                  <span className="text-[10px] font-bold text-slate-600 bg-slate-200 px-1.5 py-0.5 rounded">
                                    Archiwum
                                  </span>
                                </div>
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onRestoreMedication?.(m.id)}
                                    className="px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold"
                                  >
                                    Przywróć
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDeleteMedTarget({
                                        med: m,
                                        therapyName: th?.name || 'Terapia',
                                      })
                                    }
                                    className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-[11px] font-bold"
                                  >
                                    Usuń na stałe
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 5: KOPIA I DYSK */}
            {activeTab === 'sync' && (
              <BackupSyncView
                therapies={therapies}
                medications={medications}
                doses={doses}
                profiles={profiles}
                medicationChanges={medicationChanges}
                lastBackupMeta={lastBackupMeta}
                hasUndoRestore={hasUndoRestore}
                undoRestoreLabel={undoRestoreLabel}
                onBackupCompleted={onBackupCompleted}
                onUndoLastRestore={onUndoLastRestore}
                onImportBackupData={onImportBackupData}
                onRestoreSampleBackup={onResetSampleData}
              />
            )}

            {/* TAB 6: WIĘCEJ I USTAWIENIA (ETAP 3) */}
            {activeTab === 'more' && (
              <MoreSettingsView
                prefs={stage3Prefs}
                onUpdatePrefs={updateStage3Prefs}
                onOpenPdfReport={() => setIsPdfReportOpen(true)}
                onOpenProfiles={() => setIsProfileManagerOpen(true)}
                onOpenBackup={() => setActiveTab('sync')}
              />
            )}
          </div>

          {/* Segmented switcher inside MedsHub when 4-tab mode is active */}
          {use4Tabs && (activeTab === 'cabinet' || activeTab === 'therapies') && (
            <div
              className={`px-4 py-2 border-t flex gap-2 shrink-0 ${
                isHighContrast
                  ? 'bg-white border-t-2 border-black'
                  : isDarkTheme
                    ? 'bg-[#141E22] border-slate-700'
                    : 'bg-white border-slate-200/70'
              }`}
            >
              <button
                type="button"
                aria-pressed={activeTab === 'cabinet'}
                onClick={() => {
                  setMedsHubSegment('cabinet');
                  setActiveTab('cabinet');
                }}
                className={`flex-1 py-1.5 rounded-xl text-xs font-bold ${
                  activeTab === 'cabinet'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                Apteczka
              </button>
              <button
                type="button"
                aria-pressed={activeTab === 'therapies'}
                onClick={() => {
                  setMedsHubSegment('therapies');
                  setActiveTab('therapies');
                }}
                className={`flex-1 py-1.5 rounded-xl text-xs font-bold ${
                  activeTab === 'therapies'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                Terapie
              </button>
            </div>
          )}

          {/* Switchable 4-Tab or 5-Tab Bottom Navigation Bar (44px+ targets) */}
          <nav
            aria-label="Dolna nawigacja aplikacji MedPlaner"
            className={`px-2 py-1.5 grid shrink-0 ${
              use4Tabs ? 'grid-cols-4' : 'grid-cols-5'
            } ${
              isHighContrast
                ? 'bg-white border-t-2 border-black'
                : isDarkTheme
                  ? 'bg-[#141E22] border-t border-slate-700'
                  : 'bg-white border-t border-slate-200/80'
            }`}
          >
            {(use4Tabs
              ? [
                  { id: 'today', label: 'Dziś', icon: Pill, badge: 0 },
                  { id: 'calendar', label: 'Kalendarz', icon: Calendar, badge: 0 },
                  { id: medsHubSegment, label: 'Leki', icon: Package, badge: cabinetAlertsCount },
                  { id: 'more', label: 'Więcej', icon: Menu, badge: 0 },
                ]
              : [
                  { id: 'today', label: 'Dziś', icon: Pill, badge: 0 },
                  { id: 'calendar', label: 'Kalendarz', icon: Calendar, badge: 0 },
                  { id: 'cabinet', label: 'Apteczka', icon: Package, badge: cabinetAlertsCount },
                  { id: 'therapies', label: 'Terapie', icon: Layers, badge: 0 },
                  { id: 'sync', label: 'Kopia', icon: Cloud, badge: 0 },
                ]
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive =
                activeTab === tab.id ||
                (use4Tabs &&
                  tab.label === 'Leki' &&
                  (activeTab === 'cabinet' || activeTab === 'therapies')) ||
                (use4Tabs && tab.id === 'more' && activeTab === 'sync');
              return (
                <button
                  key={`${tab.id}-${tab.label}`}
                  type="button"
                  aria-label={tab.label}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setActiveTab(tab.id as SimulatorTab)}
                  className={`relative min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
                    isActive
                      ? isHighContrast
                        ? 'text-black font-black underline underline-offset-4'
                        : isDarkTheme
                          ? 'text-teal-300 font-bold'
                          : 'text-teal-700 font-bold'
                      : isHighContrast
                        ? 'text-black font-semibold'
                        : isDarkTheme
                          ? 'text-slate-400 hover:text-white'
                          : 'text-slate-400 hover:text-slate-700'
                  }`}
                >
                  <div className="relative">
                    <Icon className="w-[18px] h-[18px]" />
                    {typeof tab.badge === 'number' && tab.badge > 0 && (
                      <span className="absolute -top-1 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-amber-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                        {tab.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] leading-tight">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Interactive Notification Banner Simulator */}
      <NotificationBanner
        dose={incomingNotificationDose}
        profileName={
          incomingNotificationDose
            ? profiles.find((p) => p.id === (incomingNotificationDose.profileId || 'self'))?.name
            : undefined
        }
        isTest={incomingNotificationIsTest}
        isVisible={incomingNotificationDose !== null}
        onTake={(doseId) => {
          if (incomingNotificationDose) {
            handleTakeDoseWithFeedback(incomingNotificationDose);
          } else {
            onTakeDose(doseId);
          }
          setIncomingNotificationDose(null);
        }}
        onSnooze={(doseId, minutes) => {
          handleSnoozeDoseWithFeedback(doseId, minutes, incomingNotificationDose || undefined);
          setIncomingNotificationDose(null);
        }}
        onOpenDose={handleHighlightDoseFromNotification}
        onDismiss={() => setIncomingNotificationDose(null)}
      />

      {/* Snooze Options Modal */}
      <SnoozeModal
        isOpen={snoozeDoseTarget !== null}
        dose={snoozeDoseTarget}
        onClose={() => setSnoozeDoseTarget(null)}
        onSnooze={(id, mins) =>
          handleSnoozeDoseWithFeedback(id, mins, snoozeDoseTarget || undefined)
        }
        onTakeNow={(id) => {
          if (snoozeDoseTarget && snoozeDoseTarget.id === id) {
            handleTakeDoseWithFeedback(snoozeDoseTarget);
          } else {
            onTakeDose(id);
          }
        }}
      />

      {/* Add / Edit Therapy Modal */}
      <AddTherapyModal
        isOpen={isAddTherapyOpen}
        profiles={profiles}
        defaultProfileId={activeProfileId}
        therapyToEdit={editingTherapyTarget}
        onClose={() => {
          setIsAddTherapyOpen(false);
          setEditingTherapyTarget(null);
          if (reopenAddMedAfterTherapy) {
            setReopenAddMedAfterTherapy(false);
            setIsAddMedOpen(true);
          }
        }}
        onSave={(data) => {
          const created = onAddTherapy(data);
          onShowToast?.(`Utworzono terapię „${created.name}”.`);
          if (reopenAddMedAfterTherapy) {
            setPreselectedTherapyIdForMed(created.id);
            setReopenAddMedAfterTherapy(false);
            setIsAddMedOpen(true);
          }
          return created;
        }}
        onUpdate={onUpdateTherapy}
        onCreateProfile={onCreateProfile}
      />

      {/* Add / Edit Medication Modal */}
      <AddMedicationModal
        isOpen={isAddMedOpen}
        therapies={therapies}
        profiles={profiles}
        initialTherapyId={preselectedTherapyIdForMed}
        medicationToEdit={editingMedicationTarget}
        lowStockPercent={lowStockPercent}
        onClose={() => {
          setIsAddMedOpen(false);
          setPreselectedTherapyIdForMed(null);
          setEditingMedicationTarget(null);
        }}
        onSave={handleAddMedicationWithFeedback}
        onGetOrCreateDefaultTherapy={onGetOrCreateDefaultTherapy}
        onUpdate={onUpdateMedication}
        onOpenAddTherapy={() => {
          setIsAddMedOpen(false);
          setEditingMedicationTarget(null);
          setEditingTherapyTarget(null);
          setReopenAddMedAfterTherapy(true);
          setIsAddTherapyOpen(true);
        }}
      />

      {/* Drug Database Overlay */}
      <DrugDatabaseOverlay
        isOpen={isDrugDatabaseOpen}
        therapies={therapies}
        profiles={profiles}
        initialTherapyId={preselectedTherapyIdForMed}
        onClose={() => setIsDrugDatabaseOpen(false)}
        onAddMedicationToTherapy={handleAddMedicationWithFeedback}
        onOpenAddTherapy={() => {
          setIsDrugDatabaseOpen(false);
          setEditingTherapyTarget(null);
          setReopenAddMedAfterTherapy(false);
          setIsAddTherapyOpen(true);
        }}
      />

      {/* Dose Note Quick-Edit Modal */}
      {noteDoseTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-3"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dose-note-title"
          >
            <div className="flex items-center justify-between">
              <h3 id="dose-note-title" className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <StickyNote className="w-4 h-4 text-amber-600" />
                <span>Notatka: {noteDoseTarget.medicationName}</span>
              </h3>
              <button
                type="button"
                onClick={() => setNoteDoseTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Zamknij okno notatki"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="np. Ciśnienie 125/80, po śniadaniu, bez dolegliwości..."
              autoFocus
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-teal-600"
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              {noteDoseTarget.note ? (
                <button
                  type="button"
                  onClick={() => {
                    const prevNote = noteDoseTarget.note;
                    const targetDose = noteDoseTarget;
                    onUpdateDoseNote?.(targetDose.id, undefined, targetDose);
                    setNoteDoseTarget(null);
                    onShowToast?.('Usunięto notatkę z dawki.', () => {
                      onUpdateDoseNote?.(targetDose.id, prevNote, targetDose);
                    });
                  }}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold text-rose-700 hover:bg-rose-50"
                >
                  Usuń notatkę
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNoteDoseTarget(null)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Anuluj
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cleaned = noteDraft.trim() || undefined;
                    onUpdateDoseNote?.(noteDoseTarget.id, cleaned, noteDoseTarget);
                    setNoteDoseTarget(null);
                  }}
                  className="px-4 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold"
                >
                  Zapisz notatkę
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Profile Manager Modal (from simulator strip) */}
      <ProfileManagerModal
        isOpen={isProfileManagerOpen}
        profiles={profiles}
        therapies={therapies}
        medications={medications}
        onClose={() => setIsProfileManagerOpen(false)}
        onCreateProfile={onCreateProfile}
        onUpdateProfile={onUpdateProfile}
        onDeleteProfile={onDeleteProfile}
      />

      {/* Confirm Future Dose Modal */}
      <ConfirmDialogModal
        isOpen={futureDoseConfirmTarget !== null}
        title="Oznaczyć przyszłą dawkę?"
        message={
          futureDoseConfirmTarget
            ? `Dawka „${futureDoseConfirmTarget.medicationName}” jest zaplanowana na później (${futureDoseConfirmTarget.date}, godz. ${
                futureDoseConfirmTarget.snoozedUntil || futureDoseConfirmTarget.time
              }). Czy na pewno chcesz ją już oznaczyć jako przyjętą?`
            : ''
        }
        confirmLabel="Tak, przyjęte"
        destructive={false}
        onCancel={() => setFutureDoseConfirmTarget(null)}
        onConfirm={() => {
          if (futureDoseConfirmTarget) {
            commitTakeDose(futureDoseConfirmTarget);
          }
          setFutureDoseConfirmTarget(null);
        }}
      />

      {/* Confirm Skip Dose Modal */}
      <ConfirmDialogModal
        isOpen={skipConfirmTarget !== null}
        title="Pominąć tę dawkę?"
        message={
          skipConfirmTarget
            ? `Dawka „${skipConfirmTarget.medicationName}” (${skipConfirmTarget.time}) zostanie oznaczona jako pominięta. Możesz to później cofnąć.`
            : ''
        }
        confirmLabel="Pomiń dawkę"
        destructive
        onCancel={() => setSkipConfirmTarget(null)}
        onConfirm={() => {
          if (skipConfirmTarget) {
            handleSkipDoseConfirmed(skipConfirmTarget);
          }
          setSkipConfirmTarget(null);
        }}
      />

      {/* Honest Delete Medication Modal */}
      {confirmDeleteMedTarget && (() => {
        const medId = confirmDeleteMedTarget.med.id;
        const doseCount = doses.filter((d) => d.medicationId === medId).length;
        const changesCount = medicationChanges.filter((c) => c.medicationId === medId).length;
        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4">
            <div
              className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-4"
              role="dialog"
              aria-modal="true"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Usunąć lek „{confirmDeleteMedTarget.med.name}”?
                  </h3>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    Z terapii „{confirmDeleteMedTarget.therapyName}” trwale usunięte zostaną:
                  </p>
                  <ul className="text-xs font-semibold text-slate-800 list-disc pl-4 space-y-0.5 tabular-nums">
                    <li>{polishPlural(doseCount, 'wpis dawki', 'wpisy dawek', 'wpisów dawek')}</li>
                    {changesCount > 0 && (
                      <li>{polishPlural(changesCount, 'zmiana w historii', 'zmiany w historii', 'zmian w historii')}</li>
                    )}
                  </ul>
                  <p className="text-xs text-rose-700 font-semibold">
                    Tej operacji nie można cofnąć.
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteMedTarget(null);
                    setActiveTab('sync');
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-xs font-bold transition-colors"
                >
                  Najpierw zapisz kopię
                </button>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteMedTarget(null)}
                    className="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50"
                  >
                    Anuluj
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteMedication?.(medId);
                      setConfirmDeleteMedTarget(null);
                      onShowToast?.(`Usunięto lek „${confirmDeleteMedTarget.med.name}”.`);
                    }}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                  >
                    Usuń lek
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Honest Delete Therapy Modal */}
      {confirmDeleteTherapyTarget && (() => {
        const thId = confirmDeleteTherapyTarget.id;
        const thMedIds = new Set(medications.filter((m) => m.therapyId === thId).map((m) => m.id));
        const medsCount = thMedIds.size;
        const doseCount = doses.filter(
          (d) => d.therapyId === thId || thMedIds.has(d.medicationId)
        ).length;
        const changesCount = medicationChanges.filter(
          (c) => c.therapyId === thId || thMedIds.has(c.medicationId)
        ).length;
        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4">
            <div
              className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-4"
              role="dialog"
              aria-modal="true"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Usunąć terapię „{confirmDeleteTherapyTarget.name}”?
                  </h3>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    Usunięcie jest trwałe i obejmie:
                  </p>
                  <ul className="text-xs font-semibold text-slate-800 list-disc pl-4 space-y-0.5 tabular-nums">
                    <li>{polishPlural(medsCount, 'lek', 'leki', 'leków')}</li>
                    <li>{polishPlural(doseCount, 'wpis historii dawek', 'wpisy historii dawek', 'wpisów historii dawek')}</li>
                    {changesCount > 0 && (
                      <li>{polishPlural(changesCount, 'zmiana w historii', 'zmiany w historii', 'zmian w historii')}</li>
                    )}
                  </ul>
                  <p className="text-xs text-rose-700 font-semibold">
                    Aby zachować historię, lepiej wstrzymać terapię zamiast ją usuwać.
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteTherapyTarget(null);
                    setActiveTab('sync');
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 text-xs font-bold transition-colors"
                >
                  Najpierw zapisz kopię
                </button>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteTherapyTarget(null)}
                    className="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50"
                  >
                    Anuluj
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const thName = confirmDeleteTherapyTarget.name;
                      onDeleteTherapy(thId);
                      setConfirmDeleteTherapyTarget(null);
                      onShowToast?.(`Usunięto terapię „${thName}”.`);
                    }}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                  >
                    Usuń terapię
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Notification Permission Explanation Sheet */}
      {isPermissionSheetOpen && (
        <div className="fixed inset-0 z-[60] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="perm-sheet-title"
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h3 id="perm-sheet-title" className="text-base font-extrabold text-slate-900 leading-tight">
                  Włączyć przypomnienia?
                </h3>
                <p className="text-xs text-slate-500">
                  Sam decydujesz — bez nachalnych pytań na starcie
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-700 leading-relaxed">
              <p>
                MedPlaner używa powiadomień wyłącznie po to, by przypomnieć Ci o porze przyjęcia leku — także gdy przeglądarka jest zminimalizowana.
              </p>
              <p className="text-slate-600">
                W każdej chwili możesz je wyłączyć lub zmienić w ustawieniach urządzenia.
              </p>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={requestBrowserNotifications}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition-colors"
              >
                Włącz przypomnienia
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.setItem('medplaner_onboarding_permissions_prompted', 'true');
                  } catch {}
                  setIsPermissionSheetOpen(false);
                }}
                className="w-full min-h-[40px] py-2 px-4 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-semibold transition-colors"
              >
                Nie teraz
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PDF Therapy Report Configurator & Preview Modal */}
      <TherapyPdfReportModal
        isOpen={isPdfReportOpen}
        onClose={() => setIsPdfReportOpen(false)}
        profiles={profiles}
        therapies={therapies}
        medications={medications}
        doses={doses}
        medicationChanges={medicationChanges}
        activeProfileId={activeProfileId}
      />

      {/* Background Notification Diagnosis & Settings Modal */}
      {isBgDiagnosisOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 leading-tight">
                    Działanie powiadomień w tle
                  </h3>
                  <p className="text-xs text-slate-500">
                    Dlaczego alarmy dzwonią nawet przy zamkniętej aplikacji
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBgDiagnosisOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-600 leading-relaxed max-h-[60vh] overflow-y-auto pr-1">
              <div className="p-3 bg-teal-50 border border-teal-200 rounded-2xl text-teal-950 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-teal-800">
                  <CheckCircle2 className="w-4 h-4 text-teal-600" />
                  Automatyczne planowanie dokładnych alarmów
                </div>
                <p className="text-xs">
                  Każde dodanie leku lub przywrócenie kopii zapasowej automatycznie planuje dokładne przypomnienia na kolejne 7 dni.
                </p>
              </div>

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-amber-950 space-y-1.5">
                <div className="font-bold flex items-center gap-1.5 text-amber-800">
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                  Ustawienia systemu Android (Doze Mode):
                </div>
                <ul className="text-xs space-y-1 pl-2 list-disc list-inside">
                  <li>
                    <strong>Alarmy i przypomnienia:</strong> włączone dla MedPlaner w Android 12–15.
                  </li>
                  <li>
                    <strong>Samsung:</strong> Bateria &rarr; „Nieograniczone” (Unrestricted).
                  </li>
                  <li>
                    <strong>Xiaomi / POCO:</strong> włącz „Autostart” i brak oszczędzania baterii.
                  </li>
                </ul>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined' && 'Notification' in window) {
                    Notification.requestPermission().then((res) => {
                      if (res === 'granted') {
                        new Notification('MedPlaner: Powiadomienia włączone', {
                          body: 'Alarmy będą pojawiać się w pasku systemowym urządzenia.',
                        });
                      }
                    });
                  }
                }}
                className="w-full py-2.5 px-3 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold text-slate-800 flex items-center justify-center gap-1.5"
              >
                <Volume2 className="w-4 h-4 text-teal-700" />
                Przetestuj powiadomienie systemowe w przeglądarce
              </button>
            </div>

            <div className="pt-2 flex justify-end border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsBgDiagnosisOpen(false)}
                className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white font-bold rounded-xl text-xs"
              >
                Rozumiem
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
