import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  Users,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Pencil,
  Trash2,
  Check,
  AlertCircle,
  SlidersHorizontal,
  FileText,
  Smartphone,
  Download,
} from 'lucide-react';
import {
  Therapy,
  Medication,
  DoseItem,
  DoseStatus,
  FamilyProfile,
  MedicationChangeRecord,
  calculateSnoozeTime,
  parseNumericDose,
  evaluateCabinetStatus,
  calculateCompliance,
  formatLocalDate,
  addDaysToDateStr,
  isMedicationActiveOnDate,
  isDuplicateProfileName,
  refreshDosesAfterMedicationUpdate,
  buildDosesForDate,
  undoDoseStatusResult,
  resolveProfileId,
  applyBackupImport,
  buildMedicationChangeRecord,
  buildTherapyStatusChangeRecords,
  MEDICATION_TYPE_LABELS,
} from './utils/medicationLogic';
import { PhoneSimulator, SimulatorTab } from './components/PhoneSimulator';
import { MedPlanerBackupPayload, LastBackupMeta } from './components/BackupSyncView';
import {
  DEFAULT_STAGE3_PREFERENCES,
  Stage3Preferences,
} from './components/MoreSettingsView';
import { TherapyPdfReportModal } from './components/TherapyPdfReportModal';
import { WelcomeScreen, DataConfirmDialog, WelcomeChoice } from './components/WelcomeScreen';
import {
  ProfileManagerModal,
  PROFILE_COLOR_PALETTE,
  PROFILE_RELATION_OPTIONS,
} from './components/ProfileManagerModal';

const EMPTY_PROFILES: FamilyProfile[] = [
  { id: 'self', name: 'Mój profil', relation: 'Główny', avatarColor: '#0F766E' },
];

const ONBOARDED_KEY = 'medplaner_onboarded';
// Klucze zapisywane przez wcześniejsze wersje — ich obecność oznacza
// użytkownika, który już korzystał z aplikacji w tej przeglądarce.
const EXISTING_DATA_KEYS = [
  'medplaner_profiles',
  'medplaner_therapies',
  'medplaner_meds',
  'medplaner_doses',
  'medplaner_med_changes',
  'medplaner_selected_profile',
  'medplaner_stage3_prefs',
  'medplaner_last_backup_meta',
  'medplaner_last_backup_at',
  'medplaner_pre_restore_snapshot',
];

/**
 * Czy pokazać ekran powitalny. Wywoływane raz, w inicjalizatorze stanu,
 * zanim efekty zapiszą dane demonstracyjne do localStorage.
 * - flaga '1'  -> wybór już dokonany, nie pokazuj;
 * - flaga 'pending' -> pierwsze wejście przerwane przed wyborem, pokaż ponownie;
 * - brak flagi, ale są dane z wcześniejszych wizyt -> istniejący użytkownik,
 *   ustaw flagę automatycznie i nie blokuj go ekranem;
 * - brak flagi i brak danych -> naprawdę nowy użytkownik, pokaż ekran.
 */
function shouldShowWelcomeOnFirstRun(): boolean {
  try {
    const flag = localStorage.getItem(ONBOARDED_KEY);
    if (flag === '1') return false;
    if (flag === 'pending') return true;
    const hasExistingData = EXISTING_DATA_KEYS.some(
      (key) => localStorage.getItem(key) !== null
    );
    if (hasExistingData) {
      localStorage.setItem(ONBOARDED_KEY, '1');
      return false;
    }
    localStorage.setItem(ONBOARDED_KEY, 'pending');
    return true;
  } catch {
    return true;
  }
}

const INITIAL_PROFILES: FamilyProfile[] = [
  { id: 'self', name: 'Mój profil', relation: 'Główny', avatarColor: '#0F766E' },
  { id: 'mom', name: 'Mama', relation: 'Rodzina', avatarColor: '#8B5CF6' },
  { id: 'kid', name: 'Zosia', relation: 'Dziecko', avatarColor: '#3B82F6' },
];

const BASE_TODAY = formatLocalDate();

const INITIAL_THERAPIES: Therapy[] = [
  {
    id: 'th-1',
    name: 'Terapia antybiotykowa',
    description: 'Kuracja 7-dniowa. Przyjmować ściśle w równych odstępach.',
    color: '#8b5cf6',
    icon: 'medical_services',
    profileId: 'self',
    startDate: addDaysToDateStr(BASE_TODAY, -2),
    isActive: true,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'th-2',
    name: 'Krople do oczu',
    description: 'Nawilżanie rogówki 3 razy dziennie.',
    color: '#3b82f6',
    icon: 'droplet',
    profileId: 'mom',
    startDate: addDaysToDateStr(BASE_TODAY, -5),
    isActive: true,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'th-3',
    name: 'Profilaktyka i odporność',
    description: 'Leki codzienne i wsparcie układu krążenia.',
    color: '#10b981',
    icon: 'heart',
    profileId: 'self',
    startDate: addDaysToDateStr(BASE_TODAY, -30),
    isActive: true,
    createdAt: new Date().toISOString(),
  },
];

const in20Days = addDaysToDateStr(BASE_TODAY, 20);
const in8Months = addDaysToDateStr(BASE_TODAY, 240);

const INITIAL_MEDICATIONS: Medication[] = [
  {
    id: 'med-1',
    therapyId: 'th-1',
    profileId: 'self',
    name: 'Amotaks 1g (Amoksycylina)',
    type: 'capsule',
    doseAmount: '1',
    instructions: 'Po posiłku, popić pełną szklanką wody',
    times: ['08:00', '20:00'],
    scheduleType: 'daily',
    startDate: addDaysToDateStr(BASE_TODAY, -2),
    packageSize: 16,
    stockQuantity: 4,
    lowStockThreshold: 5,
    expiryDate: in8Months,
  },
  {
    id: 'med-2',
    therapyId: 'th-2',
    profileId: 'mom',
    name: 'Hyabak krople nawilżające',
    type: 'drops',
    doseAmount: '2',
    instructions: 'Po 1 kropli do każdego oka',
    times: ['08:30', '14:00', '21:00'],
    scheduleType: 'daily',
    startDate: addDaysToDateStr(BASE_TODAY, -5),
    packageSize: 100,
    stockQuantity: 62,
    lowStockThreshold: 15,
    expiryDate: in20Days,
  },
  {
    id: 'med-3',
    therapyId: 'th-3',
    profileId: 'self',
    name: 'Acard 75 mg',
    type: 'capsule',
    doseAmount: '1',
    instructions: 'W trakcie obiadu',
    times: ['13:00'],
    scheduleType: 'daily',
    startDate: addDaysToDateStr(BASE_TODAY, -30),
    packageSize: 60,
    stockQuantity: 34,
    lowStockThreshold: 8,
    expiryDate: in8Months,
  },
  {
    id: 'med-4',
    therapyId: 'th-3',
    profileId: 'kid',
    name: 'Syrop prawoślazowy',
    type: 'ml',
    doseAmount: '10',
    instructions: 'Przed snem łagodząco',
    times: ['21:30'],
    scheduleType: 'daily',
    startDate: BASE_TODAY,
    packageSize: 125,
    stockQuantity: 85,
    lowStockThreshold: 20,
    expiryDate: in8Months,
  },
];

const INITIAL_MED_CHANGES: MedicationChangeRecord[] = [
  {
    id: 'chg-init-1',
    medicationId: 'med-3',
    therapyId: 'th-3',
    profileId: 'self',
    medicationName: 'Acard 75 mg',
    changedAt: `${addDaysToDateStr(BASE_TODAY, -6)}T09:30:00.000Z`,
    previousDose: '0.5 tabl. (13:00)',
    newDose: '1 tabl. (13:00)',
    previousTimes: ['13:00'],
    newTimes: ['13:00'],
    changeType: 'dose_change',
    changeReason: 'Kontrolna wizyta kardiologiczna – ustalenie dawki podtrzymującej',
  },
];

function generateSampleDoses(therapies: Therapy[], medications: Medication[]): DoseItem[] {
  const doses: DoseItem[] = [];
  const todayStr = formatLocalDate();
  const yesterdayStr = addDaysToDateStr(todayStr, -1);

  for (const date of [yesterdayStr, todayStr]) {
    const isYesterday = date === yesterdayStr;

    for (const med of medications) {
      const therapy = therapies.find((t) => t.id === med.therapyId) || therapies[0];

      for (const time of med.times) {
        let status: DoseStatus = 'pending';
        let takenAt: string | undefined;
        let snoozedUntil: string | undefined;

        if (isYesterday) {
          status = 'taken';
          takenAt = time;
        } else if (time <= '09:00') {
          status = 'taken';
          takenAt = time;
        } else if (time === '14:00') {
          status = 'snoozed';
          snoozedUntil = '14:15';
        }

        doses.push({
          id: `${med.id}_${date}_${time.replace(':', '')}`,
          medicationId: med.id,
          therapyId: therapy.id,
          profileId: med.profileId || therapy.profileId || 'self',
          medicationName: med.name,
          therapyName: therapy.name,
          therapyColor: therapy.color,
          type: med.type,
          doseAmount: med.doseAmount,
          instructions: med.instructions,
          date,
          time,
          status,
          takenAt,
          snoozedUntil,
        });
      }
    }
  }

  return doses;
}

export default function App() {
  const [appTab, setAppTab] = useState<SimulatorTab>('today');
  const [welcomeOpen, setWelcomeOpen] = useState<boolean>(() =>
    shouldShowWelcomeOnFirstRun()
  );
  const [welcomeIsFirstRun, setWelcomeIsFirstRun] = useState<boolean>(welcomeOpen);
  const [pendingDataConfirm, setPendingDataConfirm] = useState<
    'empty' | 'sample' | null
  >(null);
  const [autoOpenImportSignal, setAutoOpenImportSignal] = useState(0);
  const [activeProfileId, setActiveProfileId] = useState<string>(() => {
    try {
      return localStorage.getItem('medplaner_selected_profile') || 'all';
    } catch {
      return 'all';
    }
  });
  const [sidebarShowAllProfiles, setSidebarShowAllProfiles] = useState(false);

  // Global 6-second feedback / Undo toast
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    undoAction?: () => void;
  } | null>(null);

  const showToast = (message: string, undoAction?: () => void) => {
    setToast({ id: Date.now(), message, undoAction });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((curr) => (curr?.id === toast.id ? null : curr));
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    setSidebarShowAllProfiles(false);
  }, [activeProfileId]);

  // Inline sidebar add profile form state
  const [isAddingProfile, setIsAddingProfile] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileRelation, setNewProfileRelation] = useState('Rodzina');
  const [newProfileColor, setNewProfileColor] = useState(PROFILE_COLOR_PALETTE[0]);
  const [profileFormError, setProfileFormError] = useState('');

  // Full Profile Manager modal state (triggered from sidebar)
  const [isSidebarProfileManagerOpen, setIsSidebarProfileManagerOpen] = useState(false);
  const [sidebarEditProfileId, setSidebarEditProfileId] = useState<string | null>(null);
  const [sidebarDeleteProfileId, setSidebarDeleteProfileId] = useState<string | null>(null);
  const [isDesktopPdfReportOpen, setIsDesktopPdfReportOpen] = useState(false);

  const [profiles, setProfiles] = useState<FamilyProfile[]>(() => {
    try {
      const saved = localStorage.getItem('medplaner_profiles');
      return saved ? JSON.parse(saved) : INITIAL_PROFILES;
    } catch {
      return INITIAL_PROFILES;
    }
  });

  const [therapies, setTherapies] = useState<Therapy[]>(() => {
    try {
      const saved = localStorage.getItem('medplaner_therapies');
      return saved ? JSON.parse(saved) : INITIAL_THERAPIES;
    } catch {
      return INITIAL_THERAPIES;
    }
  });

  const [medications, setMedications] = useState<Medication[]>(() => {
    try {
      const saved = localStorage.getItem('medplaner_meds');
      return saved ? JSON.parse(saved) : INITIAL_MEDICATIONS;
    } catch {
      return INITIAL_MEDICATIONS;
    }
  });

  const [doses, setDoses] = useState<DoseItem[]>(() => {
    try {
      const saved = localStorage.getItem('medplaner_doses');
      return saved ? JSON.parse(saved) : generateSampleDoses(INITIAL_THERAPIES, INITIAL_MEDICATIONS);
    } catch {
      return generateSampleDoses(INITIAL_THERAPIES, INITIAL_MEDICATIONS);
    }
  });

  const [medicationChanges, setMedicationChanges] = useState<MedicationChangeRecord[]>(() => {
    try {
      const saved = localStorage.getItem('medplaner_med_changes');
      return saved ? JSON.parse(saved) : INITIAL_MED_CHANGES;
    } catch {
      return INITIAL_MED_CHANGES;
    }
  });

  const [lowStockPercent, setLowStockPercent] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem('medplaner_low_stock_pct'));
      return Number.isFinite(raw) && raw >= 5 && raw <= 50 ? raw : 20;
    } catch {
      return 20;
    }
  });

  const [lastBackupMeta, setLastBackupMeta] = useState<LastBackupMeta | null>(() => {
    try {
      const saved = localStorage.getItem('medplaner_last_backup_meta');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [lastBackupAtIso, setLastBackupAtIso] = useState<string | null>(() => {
    try {
      return localStorage.getItem('medplaner_last_backup_at');
    } catch {
      return null;
    }
  });

  const [backupReminderShownAtIso, setBackupReminderShownAtIso] = useState<string | null>(() => {
    try {
      return localStorage.getItem('medplaner_backup_reminder_shown_at');
    } catch {
      return null;
    }
  });

  const [stage3Prefs, setStage3Prefs] = useState<Stage3Preferences>(() => {
    try {
      const saved = localStorage.getItem('medplaner_stage3_prefs');
      if (!saved) return DEFAULT_STAGE3_PREFERENCES;
      return { ...DEFAULT_STAGE3_PREFERENCES, ...JSON.parse(saved) };
    } catch {
      return DEFAULT_STAGE3_PREFERENCES;
    }
  });

  const [preRestoreSnapshot, setPreRestoreSnapshot] = useState<{
    savedAtLabel: string;
    profiles: FamilyProfile[];
    therapies: Therapy[];
    medications: Medication[];
    doses: DoseItem[];
    medicationChanges: MedicationChangeRecord[];
  } | null>(() => {
    try {
      const saved = localStorage.getItem('medplaner_pre_restore_snapshot');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    localStorage.setItem('medplaner_profiles', JSON.stringify(profiles));
  }, [profiles]);

  useEffect(() => {
    localStorage.setItem('medplaner_therapies', JSON.stringify(therapies));
  }, [therapies]);

  useEffect(() => {
    localStorage.setItem('medplaner_meds', JSON.stringify(medications));
  }, [medications]);

  useEffect(() => {
    localStorage.setItem('medplaner_doses', JSON.stringify(doses));
  }, [doses]);

  useEffect(() => {
    localStorage.setItem('medplaner_med_changes', JSON.stringify(medicationChanges));
  }, [medicationChanges]);

  useEffect(() => {
    try {
      localStorage.setItem('medplaner_selected_profile', activeProfileId);
    } catch {}
  }, [activeProfileId]);

  useEffect(() => {
    try {
      localStorage.setItem('medplaner_low_stock_pct', String(lowStockPercent));
    } catch {}
  }, [lowStockPercent]);

  useEffect(() => {
    try {
      if (lastBackupMeta) {
        localStorage.setItem('medplaner_last_backup_meta', JSON.stringify(lastBackupMeta));
      } else {
        localStorage.removeItem('medplaner_last_backup_meta');
      }
    } catch {}
  }, [lastBackupMeta]);

  useEffect(() => {
    try {
      if (lastBackupAtIso) {
        localStorage.setItem('medplaner_last_backup_at', lastBackupAtIso);
      } else {
        localStorage.removeItem('medplaner_last_backup_at');
      }
    } catch {}
  }, [lastBackupAtIso]);

  useEffect(() => {
    try {
      if (backupReminderShownAtIso) {
        localStorage.setItem('medplaner_backup_reminder_shown_at', backupReminderShownAtIso);
      } else {
        localStorage.removeItem('medplaner_backup_reminder_shown_at');
      }
    } catch {}
  }, [backupReminderShownAtIso]);

  useEffect(() => {
    try {
      localStorage.setItem('medplaner_stage3_prefs', JSON.stringify(stage3Prefs));
    } catch {}
  }, [stage3Prefs]);

  useEffect(() => {
    try {
      if (preRestoreSnapshot) {
        localStorage.setItem('medplaner_pre_restore_snapshot', JSON.stringify(preRestoreSnapshot));
      } else {
        localStorage.removeItem('medplaner_pre_restore_snapshot');
      }
    } catch {}
  }, [preRestoreSnapshot]);

  useEffect(() => {
    if (activeProfileId !== 'all' && !profiles.some((p) => p.id === activeProfileId)) {
      setActiveProfileId('all');
    }
  }, [profiles, activeProfileId]);

  const handleTakeDose = (doseId: string, virtualDose?: DoseItem) => {
    const nowTime = new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
    const existing = doses.find((d) => d.id === doseId);
    const targetMedId = existing?.medicationId ?? virtualDose?.medicationId;
    const shouldDecrementStock = existing ? existing.status !== 'taken' : Boolean(virtualDose);

    setDoses((prev) => {
      if (prev.some((d) => d.id === doseId)) {
        return prev.map((d) =>
          d.id === doseId ? { ...d, status: 'taken', takenAt: nowTime, snoozedUntil: undefined } : d
        );
      }
      if (virtualDose) {
        return [...prev, { ...virtualDose, status: 'taken', takenAt: nowTime, snoozedUntil: undefined }];
      }
      return prev;
    });

    if (targetMedId && shouldDecrementStock) {
      setMedications((prev) =>
        prev.map((m) => {
          if (m.id !== targetMedId || typeof m.stockQuantity !== 'number') return m;
          const amount = parseNumericDose(m.doseAmount);
          const next = Math.max(0, Number((m.stockQuantity - amount).toFixed(2)));
          return { ...m, stockQuantity: next };
        })
      );
    }
  };

  const handleSnoozeDose = (doseId: string, minutes: number, virtualDose?: DoseItem) => {
    setDoses((prev) => {
      const exists = prev.some((d) => d.id === doseId);
      if (exists) {
        return prev.map((d) => {
          if (d.id === doseId) {
            const snoozedTime = calculateSnoozeTime(d.time, minutes);
            return {
              ...d,
              status: 'snoozed',
              snoozedUntil: snoozedTime,
              snoozeCount: (d.snoozeCount || 0) + 1,
            };
          }
          return d;
        });
      }
      if (virtualDose) {
        const snoozedTime = calculateSnoozeTime(virtualDose.time, minutes);
        return [
          ...prev,
          { ...virtualDose, status: 'snoozed', snoozedUntil: snoozedTime, snoozeCount: 1 },
        ];
      }
      return prev;
    });
  };

  const handleSkipDose = (doseId: string, virtualDose?: DoseItem) => {
    setDoses((prev) => {
      const exists = prev.some((d) => d.id === doseId);
      if (exists) {
        return prev.map((d) =>
          d.id === doseId ? { ...d, status: 'skipped', snoozedUntil: undefined } : d
        );
      }
      if (virtualDose) {
        return [...prev, { ...virtualDose, status: 'skipped', snoozedUntil: undefined }];
      }
      return prev;
    });
  };

  const handleUndoDose = (doseId: string) => {
    const result = undoDoseStatusResult(doses, medications, doseId);
    setDoses(result.doses);
    setMedications(result.medications);
  };

  const handleUpdateDoseNote = (
    doseId: string,
    note: string | undefined,
    virtualDose?: DoseItem
  ) => {
    const cleaned = note?.trim() ? note.trim() : undefined;
    setDoses((prev) => {
      const exists = prev.some((d) => d.id === doseId);
      if (exists) {
        return prev.map((d) => (d.id === doseId ? { ...d, note: cleaned } : d));
      }
      if (virtualDose) {
        return [...prev, { ...virtualDose, note: cleaned }];
      }
      return prev;
    });
  };

  const handleArchiveMedication = (medicationId: string) => {
    const target = medications.find((m) => m.id === medicationId);
    if (!target) return;
    const nowIso = new Date().toISOString();
    setMedications((prev) =>
      prev.map((m) => (m.id === medicationId ? { ...m, archivedAt: nowIso } : m))
    );
    showToast(`Przeniesiono lek „${target.name}” do archiwum.`, () => {
      setMedications((prev) =>
        prev.map((m) => (m.id === medicationId ? { ...m, archivedAt: undefined } : m))
      );
    });
  };

  const handleRestoreMedication = (medicationId: string) => {
    const target = medications.find((m) => m.id === medicationId);
    if (!target) return;
    setMedications((prev) =>
      prev.map((m) => (m.id === medicationId ? { ...m, archivedAt: undefined } : m))
    );
    showToast(`Przywrócono lek „${target.name}”.`);
  };

  const handleDeleteMedication = (medicationId: string) => {
    setMedications((prev) => prev.filter((m) => m.id !== medicationId));
    setDoses((prev) => prev.filter((d) => d.medicationId !== medicationId));
  };

  const handleAddTherapy = (newTherapyData: Omit<Therapy, 'id' | 'createdAt'>): Therapy => {
    const newTherapy: Therapy = {
      ...newTherapyData,
      id: `th-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    setTherapies((prev) => [newTherapy, ...prev]);
    return newTherapy;
  };

  const handleGetOrCreateDefaultTherapy = (): Therapy => {
    const existing = therapies.find((t) => t.isActive) || therapies[0];
    if (existing) return existing;
    const defaultProfileId =
      activeProfileId !== 'all' && profiles.some((p) => p.id === activeProfileId)
        ? activeProfileId
        : profiles[0]?.id || 'self';
    const created: Therapy = {
      id: `th-default-${Date.now()}`,
      name: 'Moje leki',
      description: 'Domyślna lista leków utworzona automatycznie.',
      color: '#0F766E',
      icon: 'medical_services',
      profileId: defaultProfileId,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    setTherapies((prev) => [created, ...prev]);
    return created;
  };

  const handleUpdateTherapy = (updatedTherapy: Therapy) => {
    setTherapies((prev) =>
      prev.map((t) => (t.id === updatedTherapy.id ? updatedTherapy : t))
    );
    setMedications((prev) =>
      prev.map((m) =>
        m.therapyId === updatedTherapy.id
          ? { ...m, profileId: updatedTherapy.profileId || m.profileId }
          : m
      )
    );
    setDoses((prev) =>
      prev.map((d) =>
        d.therapyId === updatedTherapy.id
          ? {
              ...d,
              therapyName: updatedTherapy.name,
              therapyColor: updatedTherapy.color,
              profileId: updatedTherapy.profileId || d.profileId,
            }
          : d
      )
    );
  };

  const handleToggleTherapyActive = (therapyId: string) => {
    const target = therapies.find((t) => t.id === therapyId);
    if (!target) return;
    const nextIsActive = !target.isActive;
    const statusAudit = buildTherapyStatusChangeRecords({
      therapy: target,
      medications,
      nextIsActive,
    });
    const addedAuditIds = new Set(statusAudit.map((r) => r.id));
    setMedicationChanges((prev) => [...prev, ...statusAudit]);
    setTherapies((prev) =>
      prev.map((t) => (t.id === therapyId ? { ...t, isActive: nextIsActive } : t))
    );
    showToast(
      nextIsActive
        ? `Wznowiono terapię „${target.name}”.`
        : `Wstrzymano terapię „${target.name}”.`,
      () => {
        setTherapies((prev) =>
          prev.map((t) => (t.id === therapyId ? { ...t, isActive: target.isActive } : t))
        );
        setMedicationChanges((prev) => prev.filter((r) => !addedAuditIds.has(r.id)));
      }
    );
  };

  const handleArchiveTherapy = (therapyId: string) => {
    const target = therapies.find((t) => t.id === therapyId);
    if (!target) return;
    const nowIso = new Date().toISOString();
    setTherapies((prev) =>
      prev.map((t) => (t.id === therapyId ? { ...t, archivedAt: nowIso } : t))
    );
    showToast(`Przeniesiono terapię „${target.name}” do archiwum.`, () => {
      setTherapies((prev) =>
        prev.map((t) => (t.id === therapyId ? { ...t, archivedAt: undefined } : t))
      );
    });
  };

  const handleRestoreTherapy = (therapyId: string) => {
    const target = therapies.find((t) => t.id === therapyId);
    if (!target) return;
    setTherapies((prev) =>
      prev.map((t) => (t.id === therapyId ? { ...t, archivedAt: undefined } : t))
    );
    showToast(`Przywrócono terapię „${target.name}”.`);
  };

  const handleDeleteTherapy = (therapyId: string) => {
    const removedMedIds = new Set(
      medications.filter((m) => m.therapyId === therapyId).map((m) => m.id)
    );
    setTherapies((prev) => prev.filter((t) => t.id !== therapyId));
    setMedications((prev) => prev.filter((m) => m.therapyId !== therapyId));
    setDoses((prev) =>
      prev.filter((d) => d.therapyId !== therapyId && !removedMedIds.has(d.medicationId))
    );
  };

  const handleAddMedication = (
    newMedData: Omit<Medication, 'id'>,
    therapyOverride?: Therapy
  ) => {
    const newMed: Medication = {
      ...newMedData,
      id: `med-${Date.now()}`,
    };
    setMedications((prev) => [...prev, newMed]);

    const todayStr = formatLocalDate();
    const therapy = therapyOverride || therapies.find((t) => t.id === newMed.therapyId);
    if (!isMedicationActiveOnDate(newMed, todayStr, therapy)) return;

    const newDoses: DoseItem[] = newMed.times.map((time) => ({
      id: `${newMed.id}_${todayStr}_${time.replace(':', '')}`,
      medicationId: newMed.id,
      therapyId: newMed.therapyId,
      profileId: newMed.profileId || therapy?.profileId || 'self',
      medicationName: newMed.name,
      therapyName: therapy?.name || 'Moje leki',
      therapyColor: therapy?.color || '#0F766E',
      type: newMed.type,
      doseAmount: newMed.doseAmount,
      instructions: newMed.instructions,
      date: todayStr,
      time,
      status: 'pending',
    }));

    setDoses((prev) => [...prev, ...newDoses]);
  };

  const handleUpdateMedication = (updatedMed: Medication, changeReason?: string) => {
    const prevMed = medications.find((m) => m.id === updatedMed.id);
    if (prevMed) {
      const prevTherapy = therapies.find((t) => t.id === prevMed.therapyId);
      const nextTherapy = therapies.find((t) => t.id === updatedMed.therapyId);
      const changeRecord = buildMedicationChangeRecord({
        prevMed,
        nextMed: updatedMed,
        prevTherapy,
        nextTherapy,
        changeReason,
      });
      if (changeRecord) {
        setMedicationChanges((prev) => [...prev, changeRecord]);
      }
    }

    setMedications((prev) => prev.map((m) => (m.id === updatedMed.id ? updatedMed : m)));
    const therapy = therapies.find((t) => t.id === updatedMed.therapyId);
    const today = formatLocalDate();
    setDoses((prev) => refreshDosesAfterMedicationUpdate(prev, updatedMed, therapy, today));
  };

  const handleRefillMedication = (
    medicationId: string,
    addAmount?: number,
    expiryDate?: string
  ) => {
    const target = medications.find((m) => m.id === medicationId);
    if (!target) return;
    const prevStock = target.stockQuantity;
    const prevPkg = target.packageSize;
    const prevExpiry = target.expiryDate;
    const pkg = addAmount ?? target.packageSize ?? 30;
    const unit = MEDICATION_TYPE_LABELS[target.type]?.unit || 'szt.';

    setMedications((prev) =>
      prev.map((m) => {
        if (m.id !== medicationId) return m;
        const nextStock = Number(((m.stockQuantity ?? 0) + pkg).toFixed(2));
        return {
          ...m,
          stockQuantity: nextStock,
          packageSize: m.packageSize ?? pkg,
          expiryDate: expiryDate !== undefined ? expiryDate : m.expiryDate,
        };
      })
    );

    showToast(`Dodano opakowanie (+${pkg} ${unit}) dla „${target.name}”.`, () => {
      setMedications((prev) =>
        prev.map((m) =>
          m.id === medicationId
            ? { ...m, stockQuantity: prevStock, packageSize: prevPkg, expiryDate: prevExpiry }
            : m
        )
      );
    });
  };

  const handleUpdateStockAndExpiry = (
    medicationId: string,
    stockQuantity: number,
    expiryDate?: string
  ) => {
    setMedications((prev) =>
      prev.map((m) =>
        m.id === medicationId ? { ...m, stockQuantity, expiryDate } : m
      )
    );
  };

  const handleBackupCompleted = (location: string) => {
    const now = new Date();
    const dateLabel =
      now.toLocaleDateString('pl-PL') +
      ' ' +
      now.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
    setLastBackupMeta({ dateLabel, location });
    setLastBackupAtIso(now.toISOString());
  };

  const handleUpdateStage3Prefs = (partial: Partial<Stage3Preferences>) => {
    setStage3Prefs((prev) => ({ ...prev, ...partial }));
  };

  const showBackupReminderBanner = useMemo(() => {
    if (!stage3Prefs.backupReminderEnabled || medications.length === 0) return false;
    const nowMs = Date.now();
    const overdue = lastBackupAtIso
      ? (nowMs - Date.parse(lastBackupAtIso)) / (1000 * 60 * 60 * 24) >= 30
      : false;
    if (!overdue) return false;
    if (backupReminderShownAtIso) {
      const daysSinceDismiss = (nowMs - Date.parse(backupReminderShownAtIso)) / (1000 * 60 * 60 * 24);
      if (daysSinceDismiss < 7) return false;
    }
    return true;
  }, [stage3Prefs.backupReminderEnabled, medications.length, lastBackupAtIso, backupReminderShownAtIso]);

  const handleImportBackupData = (
    payload: MedPlanerBackupPayload,
    mode: 'replace' | 'merge'
  ) => {
    const now = new Date();
    const savedAtLabel =
      now.toLocaleDateString('pl-PL') +
      ' ' +
      now.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
    setPreRestoreSnapshot({
      savedAtLabel,
      profiles,
      therapies,
      medications,
      doses,
      medicationChanges,
    });

    const nextState = applyBackupImport(
      { profiles, therapies, medications, doses, medicationChanges },
      payload,
      mode,
      INITIAL_PROFILES
    );
    setProfiles(nextState.profiles);
    setTherapies(nextState.therapies);
    setMedications(nextState.medications);
    setDoses(nextState.doses);
    setMedicationChanges(nextState.medicationChanges ?? []);
    if (
      activeProfileId !== 'all' &&
      !nextState.profiles.some((p) => p.id === activeProfileId)
    ) {
      setActiveProfileId('all');
    }
  };

  const handleUndoLastRestore = () => {
    if (!preRestoreSnapshot) return;
    setProfiles(preRestoreSnapshot.profiles);
    setTherapies(preRestoreSnapshot.therapies);
    setMedications(preRestoreSnapshot.medications);
    setDoses(preRestoreSnapshot.doses);
    setMedicationChanges(preRestoreSnapshot.medicationChanges);
    setPreRestoreSnapshot(null);
    showToast('Przywrócono dane sprzed ostatniego importu.');
  };

  const handleResetSampleData = () => {
    setProfiles(INITIAL_PROFILES);
    setTherapies(INITIAL_THERAPIES);
    setMedications(INITIAL_MEDICATIONS);
    setDoses(generateSampleDoses(INITIAL_THERAPIES, INITIAL_MEDICATIONS));
    setMedicationChanges(INITIAL_MED_CHANGES);
    setPreRestoreSnapshot(null);
    setActiveProfileId('all');
    localStorage.removeItem('medplaner_profiles');
    localStorage.removeItem('medplaner_therapies');
    localStorage.removeItem('medplaner_meds');
    localStorage.removeItem('medplaner_doses');
    localStorage.removeItem('medplaner_med_changes');
    localStorage.removeItem('medplaner_selected_profile');
    localStorage.removeItem('medplaner_onboarding_permissions_prompted');
    localStorage.removeItem('medplaner_pre_restore_snapshot');
    showToast('Przywrócono przykładowe dane.');
  };

  const markOnboarded = () => {
    try {
      localStorage.setItem(ONBOARDED_KEY, '1');
    } catch {}
  };

  const handleStartEmpty = () => {
    setProfiles(EMPTY_PROFILES);
    setTherapies([]);
    setMedications([]);
    setDoses([]);
    setMedicationChanges([]);
    setPreRestoreSnapshot(null);
    setActiveProfileId('self');
    setAppTab('today');
    showToast('Zaczynasz od pustej bazy. Dodaj pierwszy lek, gdy będziesz gotowy.');
  };

  const handleWelcomeChoice = (choice: WelcomeChoice) => {
    if (choice === 'import') {
      markOnboarded();
      setWelcomeOpen(false);
      setAppTab('sync');
      setAutoOpenImportSignal((n) => n + 1);
      return;
    }
    if (!welcomeIsFirstRun) {
      // Ponowne otwarcie ekranu: wybór zastąpi obecne dane, więc najpierw potwierdź.
      setPendingDataConfirm(choice);
      return;
    }
    markOnboarded();
    setWelcomeOpen(false);
    if (choice === 'empty') {
      handleStartEmpty();
    } else {
      setAppTab('today');
      showToast('Oglądasz przykładową bazę z fikcyjnymi lekami.');
    }
  };

  const handleShowWelcomeAgain = () => {
    setWelcomeIsFirstRun(false);
    setWelcomeOpen(true);
  };

  const handleConfirmPendingData = () => {
    const action = pendingDataConfirm;
    setPendingDataConfirm(null);
    markOnboarded();
    setWelcomeOpen(false);
    if (action === 'empty') {
      handleStartEmpty();
    } else if (action === 'sample') {
      handleResetSampleData();
      setAppTab('today');
    }
  };

  const handleCreateProfileData = (data: Omit<FamilyProfile, 'id'>): FamilyProfile => {
    const created: FamilyProfile = {
      id: `prof-${Date.now()}`,
      name: data.name.trim(),
      relation: data.relation.trim() || 'Bliski',
      avatarColor: data.avatarColor || PROFILE_COLOR_PALETTE[profiles.length % PROFILE_COLOR_PALETTE.length],
    };
    setProfiles((prev) => [...prev, created]);
    return created;
  };

  const handleUpdateProfile = (updated: FamilyProfile) => {
    setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleDeleteProfile = (
    profileId: string,
    options: { mode: 'transfer' | 'cascade'; targetProfileId?: string }
  ) => {
    if (profiles.length <= 1) return;
    const remaining = profiles.filter((p) => p.id !== profileId);

    if (options.mode === 'transfer' && remaining.length > 0) {
      const targetId =
        options.targetProfileId && remaining.some((p) => p.id === options.targetProfileId)
          ? options.targetProfileId
          : remaining[0].id;

      setTherapies((prev) =>
        prev.map((t) => ((t.profileId || 'self') === profileId ? { ...t, profileId: targetId } : t))
      );
      setMedications((prev) =>
        prev.map((m) => ((m.profileId || 'self') === profileId ? { ...m, profileId: targetId } : m))
      );
      setDoses((prev) =>
        prev.map((d) => ((d.profileId || 'self') === profileId ? { ...d, profileId: targetId } : d))
      );
    } else {
      const removedTherapyIds = new Set(
        therapies.filter((t) => (t.profileId || 'self') === profileId).map((t) => t.id)
      );
      const removedMedIds = new Set(
        medications
          .filter((m) => (m.profileId || 'self') === profileId || removedTherapyIds.has(m.therapyId))
          .map((m) => m.id)
      );

      setTherapies((prev) => prev.filter((t) => (t.profileId || 'self') !== profileId));
      setMedications((prev) =>
        prev.filter((m) => (m.profileId || 'self') !== profileId && !removedTherapyIds.has(m.therapyId))
      );
      setDoses((prev) =>
        prev.filter(
          (d) =>
            (d.profileId || 'self') !== profileId &&
            !removedTherapyIds.has(d.therapyId) &&
            !removedMedIds.has(d.medicationId)
        )
      );
    }

    setProfiles(remaining);
    if (activeProfileId === profileId) {
      setActiveProfileId('all');
    }
  };

  const handleCreateProfileFromSidebar = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newProfileName.trim();
    if (!trimmed) {
      setProfileFormError('Wpisz imię lub nazwę osoby.');
      return;
    }
    if (isDuplicateProfileName(trimmed, profiles)) {
      setProfileFormError(`Osoba o nazwie "${trimmed}" już istnieje.`);
      return;
    }
    const created = handleCreateProfileData({
      name: trimmed,
      relation: newProfileRelation,
      avatarColor: newProfileColor,
    });
    setActiveProfileId(created.id);
    setNewProfileName('');
    setNewProfileRelation('Rodzina');
    setNewProfileColor(PROFILE_COLOR_PALETTE[(profiles.length + 1) % PROFILE_COLOR_PALETTE.length]);
    setProfileFormError('');
    setIsAddingProfile(false);
  };

  const todayStr = formatLocalDate();
  const todayCompliance = useMemo(() => {
    const todayDoses = buildDosesForDate(
      todayStr,
      therapies,
      medications,
      doses,
      activeProfileId
    );
    return calculateCompliance(todayDoses);
  }, [doses, medications, therapies, todayStr, activeProfileId]);

  const sidebarScopeProfileId = sidebarShowAllProfiles ? 'all' : activeProfileId;
  const activeProfileObj = profiles.find((p) => p.id === activeProfileId);
  const sidebarScopeLabel =
    sidebarScopeProfileId === 'all'
      ? 'Wszystkie osoby'
      : activeProfileObj?.name || 'Wybrana osoba';

  const sidebarMedications = useMemo(() => {
    return medications.filter((m) => {
      if (m.archivedAt) return false;
      const therapy = therapies.find((t) => t.id === m.therapyId);
      if (therapy?.archivedAt) return false;
      if (sidebarScopeProfileId === 'all') return true;
      return resolveProfileId(m.profileId, m, therapy) === sidebarScopeProfileId;
    });
  }, [medications, therapies, sidebarScopeProfileId]);

  const cabinetAlerts = useMemo(
    () =>
      sidebarMedications
        .map((m) => ({ med: m, eval: evaluateCabinetStatus(m, undefined, lowStockPercent) }))
        .filter((x) => x.eval.status !== 'ok'),
    [sidebarMedications, lowStockPercent]
  );

  return (
    <div className="min-h-screen bg-[#F4F7F7] flex flex-col font-sans text-slate-900">
      {/* 3-Zone Application Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Left Zone: Brand */}
          <div className="flex items-center gap-3">
            <img
              src="/logo-icon.png"
              alt="MedPlaner logo"
              className="w-9 h-9 rounded-xl object-contain bg-white border border-slate-200/80 p-0.5 shrink-0"
            />
            <div>
              <span className="font-extrabold text-base text-slate-900 tracking-tight block leading-none">
                MedPlaner
              </span>
              <span className="text-[11px] text-slate-500 font-medium hidden sm:block mt-1">
                Terapie · Domowa apteczka · Dane w tej przeglądarce
              </span>
            </div>
          </div>

          {/* Prawa strona: pobranie aplikacji mobilnej i strona produktu */}
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/landing.html"
              className="hidden sm:inline-flex items-center justify-center px-3.5 py-2 min-h-[44px] rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-sm font-bold transition-colors whitespace-nowrap"
            >
              O aplikacji
            </a>
            <a
              href="/landing.html#pobierz"
              className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold transition-colors whitespace-nowrap"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline">Pobierz aplikację na swój telefon</span>
              <span className="md:hidden">Pobierz aplikację</span>
            </a>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Główna kolumna aplikacji */}
            <div className="lg:col-span-7 min-w-0">
              <PhoneSimulator
                therapies={therapies}
                medications={medications}
                doses={doses}
                profiles={profiles}
                medicationChanges={medicationChanges}
                activeProfileId={activeProfileId}
                lowStockPercent={lowStockPercent}
                onChangeLowStockPercent={setLowStockPercent}
                lastBackupMeta={lastBackupMeta}
                hasUndoRestore={Boolean(preRestoreSnapshot)}
                undoRestoreLabel={preRestoreSnapshot?.savedAtLabel ?? null}
                stage3Prefs={stage3Prefs}
                onUpdateStage3Prefs={handleUpdateStage3Prefs}
                showBackupReminderBanner={showBackupReminderBanner}
                onDismissBackupReminderBanner={() => setBackupReminderShownAtIso(new Date().toISOString())}
                onBackupCompleted={handleBackupCompleted}
                onUndoLastRestore={handleUndoLastRestore}
                activeTab={appTab}
                onTabChange={setAppTab}
                onSelectProfile={setActiveProfileId}
                onCreateProfile={handleCreateProfileData}
                onUpdateProfile={handleUpdateProfile}
                onDeleteProfile={handleDeleteProfile}
                onTakeDose={handleTakeDose}
                onSnoozeDose={handleSnoozeDose}
                onSkipDose={handleSkipDose}
                onUndoDose={handleUndoDose}
                onUpdateDoseNote={handleUpdateDoseNote}
                onAddTherapy={handleAddTherapy}
                onGetOrCreateDefaultTherapy={handleGetOrCreateDefaultTherapy}
                onUpdateTherapy={handleUpdateTherapy}
                onToggleTherapyActive={handleToggleTherapyActive}
                onArchiveTherapy={handleArchiveTherapy}
                onRestoreTherapy={handleRestoreTherapy}
                onDeleteTherapy={handleDeleteTherapy}
                onAddMedication={handleAddMedication}
                onUpdateMedication={handleUpdateMedication}
                onArchiveMedication={handleArchiveMedication}
                onRestoreMedication={handleRestoreMedication}
                onDeleteMedication={handleDeleteMedication}
                onRefillMedication={handleRefillMedication}
                onUpdateStockAndExpiry={handleUpdateStockAndExpiry}
                onImportBackupData={handleImportBackupData}
                onResetSampleData={handleResetSampleData}
                onStartEmpty={() => setPendingDataConfirm('empty')}
                onShowWelcomeAgain={handleShowWelcomeAgain}
                autoOpenImportSignal={autoOpenImportSignal}
                onAutoOpenImportConsumed={() => setAutoOpenImportSignal(0)}
                onShowToast={showToast}
              />
            </div>

            {/* Panel boczny: podsumowanie, osoby, zapasy */}
            <aside className="lg:col-span-5 space-y-4 lg:sticky lg:top-24">
              {/* Zachęta do pobrania aplikacji mobilnej */}
              <div className="bg-teal-800 rounded-2xl p-5 shadow-2xs text-white">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                    <Smartphone className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold leading-tight">
                      Pobierz aplikację na swój telefon
                    </h2>
                    <p className="text-sm text-teal-50 mt-1 leading-snug">
                      Przypomnienia o dawkach działają na telefonie także bez internetu —
                      alarm odezwie się o właściwej godzinie, nawet gdy nie masz otwartej strony.
                    </p>
                  </div>
                </div>
                <a
                  href="/landing.html#pobierz"
                  className="mt-4 w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-white hover:bg-teal-50 text-teal-900 text-sm font-extrabold transition-colors"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Pobierz aplikację na telefon</span>
                </a>
                <p className="text-xs text-teal-100 mt-2.5 leading-snug">
                  Zobaczysz krótką instrukcję krok po kroku. Wersja w przeglądarce działa dalej bez zmian.
                </p>
              </div>

              {/* Podsumowanie terapii i apteczki */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                      Podgląd Terapii i Apteczki · {sidebarScopeLabel}
                    </p>
                    <h2 className="text-lg font-extrabold text-slate-900 mt-0.5">
                      Wspólna apteczka i realizacja dawek
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Każde odhaczenie dawki automatycznie pomniejsza stan opakowania.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsDesktopPdfReportOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition-colors shrink-0 whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Raport PDF</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-3 mt-4 pt-4 border-t border-slate-100 tabular-nums">
                  <div>
                    <p className="text-[11px] text-slate-500 font-medium">Dzisiejsza realizacja</p>
                    <p className="text-xl font-black text-slate-900 mt-0.5">
                      {todayCompliance.percentage}%
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 font-medium">Leki w apteczce</p>
                    <p className="text-xl font-black text-slate-900 mt-0.5">{sidebarMedications.length}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 font-medium">Alerty zapasów</p>
                    <p
                      className={`text-xl font-black mt-0.5 ${
                        cabinetAlerts.length > 0 ? 'text-amber-600' : 'text-emerald-700'
                      }`}
                    >
                      {cabinetAlerts.length}
                    </p>
                  </div>
                </div>
              </div>

              {/* Family Profiles Card */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-teal-700" />
                    <h3 className="text-sm font-extrabold text-slate-900">Osoby</h3>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSidebarEditProfileId(null);
                        setSidebarDeleteProfileId(null);
                        setIsSidebarProfileManagerOpen(true);
                      }}
                      className="text-xs font-bold text-slate-600 hover:text-teal-700 flex items-center gap-1"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Zarządzaj</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingProfile(!isAddingProfile);
                        setProfileFormError('');
                        setNewProfileColor(
                          PROFILE_COLOR_PALETTE[profiles.length % PROFILE_COLOR_PALETTE.length]
                        );
                      }}
                      className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Dodaj osobę</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveProfileId('all')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                      activeProfileId === 'all'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Wszyscy ({medications.length})
                  </button>
                  {profiles.map((p) => {
                    const count = medications.filter((m) => {
                      const th = therapies.find((t) => t.id === m.therapyId);
                      return (m.profileId || th?.profileId || 'self') === p.id;
                    }).length;
                    const selected = activeProfileId === p.id;
                    const canDelete = profiles.length > 1;
                    return (
                      <div
                        key={p.id}
                        className={`inline-flex items-center rounded-xl overflow-hidden border transition-colors ${
                          selected
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-slate-100 text-slate-700 border-slate-200/60 hover:bg-slate-200/80'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveProfileId(p.id)}
                          className="pl-3 pr-2 py-1.5 text-xs font-bold flex items-center gap-2 tabular-nums"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: selected ? '#99F6E4' : p.avatarColor }}
                          />
                          <span>{p.name}</span>
                          <span className="opacity-75">({count})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSidebarDeleteProfileId(null);
                            setSidebarEditProfileId(p.id);
                            setIsSidebarProfileManagerOpen(true);
                          }}
                          title={`Edytuj osobę ${p.name}`}
                          aria-label={`Edytuj osobę ${p.name}`}
                          className={`p-1.5 transition-colors ${
                            selected
                              ? 'text-teal-100 hover:text-white hover:bg-teal-800'
                              : 'text-slate-400 hover:text-teal-700 hover:bg-white/70'
                          }`}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={!canDelete}
                          onClick={() => {
                            setSidebarEditProfileId(null);
                            setSidebarDeleteProfileId(p.id);
                            setIsSidebarProfileManagerOpen(true);
                          }}
                          title={
                            canDelete
                              ? `Usuń osobę ${p.name}`
                              : 'Ostatniej osoby nie można usunąć'
                          }
                          aria-label={`Usuń osobę ${p.name}`}
                          className={`p-1.5 pr-2 transition-colors ${
                            !canDelete
                              ? 'opacity-30 cursor-not-allowed'
                              : selected
                              ? 'text-teal-100 hover:text-rose-200 hover:bg-teal-800'
                              : 'text-slate-400 hover:text-rose-600 hover:bg-white/70'
                          }`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {isAddingProfile && (
                  <form
                    onSubmit={handleCreateProfileFromSidebar}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5"
                  >
                    {profileFormError && (
                      <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{profileFormError}</span>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={newProfileName}
                        onChange={(e) => {
                          setNewProfileName(e.target.value);
                          if (profileFormError) setProfileFormError('');
                        }}
                        placeholder="Imię np. Tata, Babcia..."
                        className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-teal-600"
                      />
                      <select
                        value={newProfileRelation}
                        onChange={(e) => setNewProfileRelation(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-teal-600"
                      >
                        {PROFILE_RELATION_OPTIONS.map((rel) => (
                          <option key={rel} value={rel}>
                            {rel}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-bold text-slate-600 mr-1">Kolor:</span>
                        {PROFILE_COLOR_PALETTE.map((hex) => {
                          const active = newProfileColor === hex;
                          return (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => setNewProfileColor(hex)}
                              aria-label={`Wybierz kolor ${hex}`}
                              className={`w-9 h-9 rounded-full flex items-center justify-center transition-transform ${
                                active ? 'ring-2 ring-offset-1 ring-slate-900 scale-105' : ''
                              }`}
                              style={{ backgroundColor: hex }}
                            >
                              {active && <Check className="w-4 h-4 text-white" />}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingProfile(false);
                            setProfileFormError('');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-600 text-xs font-bold"
                        >
                          Anuluj
                        </button>
                        <button
                          type="submit"
                          className="px-4 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold"
                        >
                          Zapisz
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>

              {/* Quick Cabinet Alerts Preview */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Kontrola zapasów i ważności
                    </h3>
                    <p className="text-[11px] text-slate-500">{sidebarScopeLabel}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {activeProfileId !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setSidebarShowAllProfiles((v) => !v)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                          sidebarShowAllProfiles
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                      >
                        {sidebarShowAllProfiles
                          ? `Tylko ${activeProfileObj?.name || 'wybrana osoba'}`
                          : 'Wszystkie osoby'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAppTab('cabinet');
                        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }
                      }}
                      className="text-xs font-bold text-teal-700 hover:underline whitespace-nowrap"
                    >
                      Przejdź do apteczki &rarr;
                    </button>
                  </div>
                </div>

                {cabinetAlerts.length === 0 ? (
                  <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200/60 flex items-center gap-2.5 text-xs text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Wszystkie leki ({sidebarScopeLabel}) mają bezpieczny zapas i ważną datę.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {cabinetAlerts.map(({ med, eval: st }) => {
                      const unit = MEDICATION_TYPE_LABELS[med.type]?.unit || 'szt.';
                      return (
                        <div
                          key={med.id}
                          className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">{med.name}</p>
                              <p className="text-[11px] text-amber-900 tabular-nums">
                                {st.status === 'expired'
                                  ? `Przeterminowany (${med.expiryDate})`
                                  : st.status === 'expiring_soon'
                                  ? `Termin ważności za ${st.daysUntilExpiry} dni (${med.expiryDate})`
                                  : `Pozostało tylko ${med.stockQuantity} ${unit}`}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRefillMedication(med.id)}
                            className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-950 text-[11px] font-bold shrink-0"
                          >
                            + Opakowanie
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </aside>
          </div>
      </main>

      {/* Sidebar Profile Manager Modal */}
      <ProfileManagerModal
        isOpen={isSidebarProfileManagerOpen}
        profiles={profiles}
        therapies={therapies}
        medications={medications}
        initialEditProfileId={sidebarEditProfileId}
        initialDeleteProfileId={sidebarDeleteProfileId}
        onClose={() => {
          setIsSidebarProfileManagerOpen(false);
          setSidebarEditProfileId(null);
          setSidebarDeleteProfileId(null);
        }}
        onCreateProfile={handleCreateProfileData}
        onUpdateProfile={handleUpdateProfile}
        onDeleteProfile={handleDeleteProfile}
      />

      {/* Desktop PDF Report Modal */}
      <TherapyPdfReportModal
        isOpen={isDesktopPdfReportOpen}
        onClose={() => setIsDesktopPdfReportOpen(false)}
        profiles={profiles}
        therapies={therapies}
        medications={medications}
        doses={doses}
        medicationChanges={medicationChanges}
        activeProfileId={activeProfileId}
      />

      {/* Clean Footer */}
      <footer className="bg-white border-t border-slate-200/80 py-4 px-6 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-teal-700" />
            <span>100% Offline · Lokalna baza SQLite · Kopia do pliku w folderze Pobrane i opcjonalnie Dysk Google</span>
          </div>
          <code className="text-slate-400">flutter build apk --release</code>
        </div>
      </footer>

      {welcomeOpen && (
        <WelcomeScreen
          prefs={stage3Prefs}
          isFirstRun={welcomeIsFirstRun}
          onChoose={handleWelcomeChoice}
          onClose={welcomeIsFirstRun ? undefined : () => setWelcomeOpen(false)}
        />
      )}

      {pendingDataConfirm && (
        <DataConfirmDialog
          title={
            pendingDataConfirm === 'empty'
              ? 'Zacząć od pustej bazy?'
              : 'Zamienić dane na przykładowe?'
          }
          message={
            pendingDataConfirm === 'empty'
              ? 'Usuniemy z tej przeglądarki wszystkie obecne leki, terapie, dawki i osoby. Zostanie jeden pusty profil „Mój profil”. Jeśli chcesz zachować obecne dane, najpierw zapisz kopię w zakładce „Kopia”.'
              : 'Obecne leki, terapie i dawki zostaną zastąpione przykładowymi danymi do testów. Jeśli chcesz zachować obecne dane, najpierw zapisz kopię w zakładce „Kopia”.'
          }
          confirmLabel={pendingDataConfirm === 'empty' ? 'Tak, wyczyść' : 'Tak, zamień'}
          onCancel={() => setPendingDataConfirm(null)}
          onConfirm={handleConfirmPendingData}
        />
      )}

      {/* Global 6s Toast / Undo Snackbar */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-2rem)] max-w-md bg-slate-900 text-white rounded-2xl px-4 py-3 shadow-2xl border border-slate-700 flex items-center justify-between gap-3"
        >
          <span className="text-xs font-semibold leading-snug">{toast.message}</span>
          {toast.undoAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.undoAction;
                setToast(null);
                fn?.();
              }}
              className="px-3 py-1.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-extrabold shrink-0 transition-colors"
            >
              Cofnij
            </button>
          )}
        </div>
      )}
    </div>
  );
}
