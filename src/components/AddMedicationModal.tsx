import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  X,
  Plus,
  Trash2,
  Clock,
  Calendar,
  AlertCircle,
  Search,
  Database,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Undo2,
  Info,
} from 'lucide-react';
import {
  Therapy,
  Medication,
  MedicationType,
  ScheduleType,
  FamilyProfile,
  MEDICATION_TYPE_LABELS,
  UNIFIED_DOSAGE_TYPES,
  extractPureDoseAmount,
  formatLocalDate,
  formatDoseDisplay,
  validateDateRange,
} from '../utils/medicationLogic';
import { searchMedicines, RegisteredMedicine } from '../data/polishMedicationsRegistry';

interface AddMedicationModalProps {
  isOpen: boolean;
  therapies: Therapy[];
  profiles?: FamilyProfile[];
  initialTherapyId?: string | null;
  medicationToEdit?: Medication | null;
  lowStockPercent?: number;
  onClose: () => void;
  onSave: (medication: Omit<Medication, 'id'>, therapyOverride?: Therapy) => void;
  onGetOrCreateDefaultTherapy?: () => Therapy;
  onUpdate?: (medication: Medication, changeReason?: string) => void;
  onOpenAddTherapy: () => void;
}

const WEEKDAYS = [
  { id: 1, label: 'Pn', fullName: 'Poniedziałek' },
  { id: 2, label: 'Wt', fullName: 'Wtorek' },
  { id: 3, label: 'Śr', fullName: 'Środa' },
  { id: 4, label: 'Cz', fullName: 'Czwartek' },
  { id: 5, label: 'Pt', fullName: 'Piątek' },
  { id: 6, label: 'Sb', fullName: 'Sobota' },
  { id: 7, label: 'Nd', fullName: 'Niedziela' },
];

const WIZARD_STEPS = [
  { id: 1, label: '1. Jaki lek' },
  { id: 2, label: '2. Ile i kiedy' },
  { id: 3, label: '3. Zapas' },
] as const;

type WizardStep = 1 | 2 | 3;

interface OverwriteSnapshot {
  name: string;
  type: MedicationType;
  doseAmount: string;
  instructions: string;
}

export const AddMedicationModal: React.FC<AddMedicationModalProps> = ({
  isOpen,
  therapies,
  profiles = [],
  initialTherapyId = null,
  medicationToEdit = null,
  lowStockPercent = 20,
  onClose,
  onSave,
  onGetOrCreateDefaultTherapy,
  onUpdate,
  onOpenAddTherapy,
}) => {
  const selectableTherapies = useMemo(
    () =>
      therapies.filter(
        (t) => !t.archivedAt || (medicationToEdit && t.id === medicationToEdit.therapyId)
      ),
    [therapies, medicationToEdit]
  );

  const [step, setStep] = useState<WizardStep>(1);
  const [therapyId, setTherapyId] = useState<string>(selectableTherapies[0]?.id || '');
  const [name, setName] = useState('');
  const [type, setType] = useState<MedicationType>('capsule');
  const [doseAmount, setDoseAmount] = useState('1');
  const [instructions, setInstructions] = useState('');
  const [times, setTimes] = useState<string[]>(['08:00', '20:00']);
  const [suggestedTimesUsed, setSuggestedTimesUsed] = useState(true);
  const [newTimeInput, setNewTimeInput] = useState('14:00');
  const [scheduleType, setScheduleType] = useState<ScheduleType>('daily');
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 2, 3, 4, 5, 6, 7]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [packageSize, setPackageSize] = useState('30');
  const [expiryDate, setExpiryDate] = useState('');
  const [changeReason, setChangeReason] = useState('');
  const [error, setError] = useState('');
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  // Registry overwrite warning & undo
  const [pendingOverwriteMed, setPendingOverwriteMed] = useState<RegisteredMedicine | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<OverwriteSnapshot | null>(null);

  // Dirty tracking snapshot
  const [initialSignature, setInitialSignature] = useState('');

  // Registry search
  const [suggestions, setSuggestions] = useState<RegisteredMedicine[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [customMedicines, setCustomMedicines] = useState<RegisteredMedicine[]>(() => {
    try {
      const saved = localStorage.getItem('medplaner_custom_medicines');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const searchContainerRef = useRef<HTMLDivElement>(null);

  const isEditing = Boolean(medicationToEdit);

  const currentSignature = JSON.stringify({
    therapyId,
    name: name.trim(),
    type,
    doseAmount: doseAmount.trim(),
    instructions: instructions.trim(),
    times,
    scheduleType,
    selectedDays,
    startDate,
    endDate,
    packageSize: packageSize.trim(),
    expiryDate,
    changeReason: changeReason.trim(),
  });

  const isDirty = Boolean(initialSignature && currentSignature !== initialSignature);

  const resetAllFields = (preferredTherapyId: string) => {
    const nextState = {
      therapyId: preferredTherapyId,
      name: '',
      type: 'capsule' as MedicationType,
      doseAmount: '1',
      instructions: '',
      times: ['08:00', '20:00'],
      scheduleType: 'daily' as ScheduleType,
      selectedDays: [1, 2, 3, 4, 5, 6, 7],
      startDate: '',
      endDate: '',
      packageSize: '30',
      expiryDate: '',
      changeReason: '',
    };
    setStep(1);
    setTherapyId(nextState.therapyId);
    setName(nextState.name);
    setType(nextState.type);
    setDoseAmount(nextState.doseAmount);
    setInstructions(nextState.instructions);
    setTimes(nextState.times);
    setSuggestedTimesUsed(true);
    setNewTimeInput('14:00');
    setScheduleType(nextState.scheduleType);
    setSelectedDays(nextState.selectedDays);
    setStartDate(nextState.startDate);
    setEndDate(nextState.endDate);
    setPackageSize(nextState.packageSize);
    setExpiryDate(nextState.expiryDate);
    setChangeReason(nextState.changeReason);
    setError('');
    setShowDiscardConfirm(false);
    setPendingOverwriteMed(null);
    setUndoSnapshot(null);
    setSuggestions([]);
    setShowSuggestions(false);
    setInitialSignature(JSON.stringify(nextState));
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      resetAllFields(selectableTherapies[0]?.id || '');
      return;
    }

    if (medicationToEdit) {
      const nextTherapyId = medicationToEdit.therapyId || selectableTherapies[0]?.id || '';
      const nextDose = extractPureDoseAmount(medicationToEdit.doseAmount);
      const nextTimes =
        medicationToEdit.times.length > 0 ? [...medicationToEdit.times] : ['08:00'];
      const nextDays =
        medicationToEdit.selectedDays && medicationToEdit.selectedDays.length > 0
          ? [...medicationToEdit.selectedDays]
          : [1, 2, 3, 4, 5, 6, 7];
      const stockVal = medicationToEdit.stockQuantity ?? medicationToEdit.packageSize;
      const nextPkg = stockVal !== undefined ? String(stockVal) : '';

      const sigState = {
        therapyId: nextTherapyId,
        name: medicationToEdit.name.trim(),
        type: medicationToEdit.type,
        doseAmount: nextDose.trim(),
        instructions: (medicationToEdit.instructions || '').trim(),
        times: nextTimes,
        scheduleType: medicationToEdit.scheduleType,
        selectedDays: nextDays,
        startDate: medicationToEdit.startDate || '',
        endDate: medicationToEdit.endDate || '',
        packageSize: nextPkg.trim(),
        expiryDate: medicationToEdit.expiryDate || '',
        changeReason: '',
      };

      setStep(1);
      setTherapyId(sigState.therapyId);
      setName(medicationToEdit.name);
      setType(sigState.type);
      setDoseAmount(nextDose);
      setInstructions(medicationToEdit.instructions || '');
      setTimes(nextTimes);
      setSuggestedTimesUsed(false);
      setNewTimeInput('14:00');
      setScheduleType(sigState.scheduleType);
      setSelectedDays(nextDays);
      setStartDate(sigState.startDate);
      setEndDate(sigState.endDate);
      setPackageSize(nextPkg);
      setExpiryDate(sigState.expiryDate);
      setChangeReason('');
      setError('');
      setShowDiscardConfirm(false);
      setPendingOverwriteMed(null);
      setUndoSnapshot(null);
      setSuggestions([]);
      setShowSuggestions(false);
      setInitialSignature(JSON.stringify(sigState));
      return;
    }

    const preferred =
      (initialTherapyId && selectableTherapies.some((t) => t.id === initialTherapyId)
        ? initialTherapyId
        : null) ||
      selectableTherapies.find((t) => t.isActive)?.id ||
      selectableTherapies[0]?.id ||
      '';
    resetAllFields(preferred);
  }, [isOpen, initialTherapyId, medicationToEdit, selectableTherapies]);

  if (!isOpen) return null;

  const forceClose = () => {
    resetAllFields(selectableTherapies[0]?.id || '');
    onClose();
  };

  const requestClose = () => {
    if (isDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    forceClose();
  };

  const handleNameChange = (val: string) => {
    setName(val);
    if (error) setError('');
    if (val.trim().length >= 1) {
      const results = searchMedicines(val, customMedicines, 15);
      setSuggestions(results);
      setShowSuggestions(true);
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  };

  const applyMedicineFromRegistry = (med: RegisteredMedicine, saveUndo: boolean) => {
    if (saveUndo) {
      setUndoSnapshot({ name, type, doseAmount, instructions });
    }
    setName(med.name);
    setType(med.defaultType);
    setDoseAmount(extractPureDoseAmount(med.defaultDose));
    if (med.instructions) {
      setInstructions(med.instructions);
    }
    setPendingOverwriteMed(null);
    setShowSuggestions(false);
    setError('');
  };

  const handleSelectMedicine = (med: RegisteredMedicine) => {
    const hasCustomDetails =
      (instructions.trim().length > 0 && instructions.trim() !== (med.instructions || '').trim()) ||
      (doseAmount.trim() !== '1' && doseAmount.trim() !== extractPureDoseAmount(med.defaultDose));

    if (hasCustomDetails) {
      setPendingOverwriteMed(med);
      setShowSuggestions(false);
      return;
    }
    applyMedicineFromRegistry(med, true);
  };

  const handleUndoOverwrite = () => {
    if (!undoSnapshot) return;
    setName(undoSnapshot.name);
    setType(undoSnapshot.type);
    setDoseAmount(undoSnapshot.doseAmount);
    setInstructions(undoSnapshot.instructions);
    setUndoSnapshot(null);
  };

  const handleAddAsCustomMedicine = () => {
    if (!name.trim()) return;
    const pureDose = extractPureDoseAmount(doseAmount);
    const newCustomMed: RegisteredMedicine = {
      id: `custom_${Date.now()}`,
      name: name.trim(),
      substance: 'Lek własny / niestandardowy',
      category: 'Leki Własne',
      defaultType: type,
      defaultDose: pureDose,
      dosageUnit: MEDICATION_TYPE_LABELS[type]?.unit,
      instructions: instructions || 'Zgodnie z zaleceniami',
      isCustom: true,
    };
    const updated = [newCustomMed, ...customMedicines];
    setCustomMedicines(updated);
    try {
      localStorage.setItem('medplaner_custom_medicines', JSON.stringify(updated));
    } catch (_) {}
    setShowSuggestions(false);
  };

  const handleAddTime = () => {
    if (!newTimeInput) return;
    if (times.includes(newTimeInput)) {
      setError('Ta godzina jest już dodana.');
      return;
    }
    setTimes([...times, newTimeInput].sort());
    setSuggestedTimesUsed(false);
    setError('');
  };

  const handleRemoveTime = (timeToRemove: string) => {
    if (times.length <= 1) return;
    setTimes(times.filter((t) => t !== timeToRemove));
    setSuggestedTimesUsed(false);
  };

  const toggleDay = (dayId: number) => {
    if (selectedDays.includes(dayId)) {
      if (selectedDays.length <= 1) {
        setError('Wybierz przynajmniej jeden dzień tygodnia.');
        return;
      }
      setSelectedDays(selectedDays.filter((d) => d !== dayId));
    } else {
      setSelectedDays([...selectedDays, dayId].sort());
    }
    setError('');
  };

  const parseValidatedDose = (): { value: number | null; error: string | null } => {
    const cleaned = doseAmount.trim().replace(',', '.');
    if (!cleaned) return { value: null, error: 'Podaj wielkość dawki.' };
    if (!/^\d+(?:\.\d+)?$/.test(cleaned)) {
      return { value: null, error: 'Dawka musi być liczbą dodatnią (np. 1 lub 2,5).' };
    }
    const num = parseFloat(cleaned);
    if (!Number.isFinite(num) || num <= 0 || num > 10000) {
      return { value: null, error: 'Wpisz prawidłową dawkę większą od 0.' };
    }
    return { value: num, error: null };
  };

  const parseValidatedStock = (): { value: number | undefined; error: string | null } => {
    const cleaned = packageSize.trim().replace(',', '.');
    if (!cleaned) return { value: undefined, error: null };
    if (!/^\d+(?:\.\d+)?$/.test(cleaned)) {
      return { value: undefined, error: 'Stan opakowania musi być liczbą nieujemną (np. 30).' };
    }
    const num = parseFloat(cleaned);
    if (!Number.isFinite(num) || num < 0 || num > 100000) {
      return { value: undefined, error: 'Wpisz poprawny stan opakowania (od 0 do 100 000).' };
    }
    return { value: num, error: null };
  };

  const validateStep = (targetStep: WizardStep): boolean => {
    if (targetStep === 1) {
      if (!name.trim()) {
        setError('Wpisz lub wybierz nazwę leku.');
        return false;
      }
      setError('');
      return true;
    }

    if (targetStep === 2) {
      const doseCheck = parseValidatedDose();
      if (doseCheck.error) {
        setError(doseCheck.error);
        return false;
      }
      if (times.length === 0) {
        setError('Dodaj co najmniej jedną godzinę przypomnienia.');
        return false;
      }
      if (scheduleType === 'date_range' && !endDate.trim()) {
        setError('Dla harmonogramu „Przedział dat” wskaż datę końcową.');
        return false;
      }
      const dateErr = validateDateRange(startDate, endDate);
      if (dateErr) {
        setError(dateErr);
        return false;
      }
      setError('');
      return true;
    }

    const stockCheck = parseValidatedStock();
    if (stockCheck.error) {
      setError(stockCheck.error);
      return false;
    }
    setError('');
    return true;
  };

  const goNextStep = () => {
    if (!validateStep(step)) return;
    setStep((prev) => (prev < 3 ? ((prev + 1) as WizardStep) : prev));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      goNextStep();
      return;
    }
    if (!validateStep(1)) {
      setStep(1);
      return;
    }
    if (!validateStep(2)) {
      setStep(2);
      return;
    }
    if (!validateStep(3)) {
      setStep(3);
      return;
    }

    let effectiveTherapyId = therapyId;
    let autoCreatedTherapy: Therapy | undefined;

    if (!effectiveTherapyId) {
      if (!isEditing && onGetOrCreateDefaultTherapy) {
        autoCreatedTherapy = onGetOrCreateDefaultTherapy();
        effectiveTherapyId = autoCreatedTherapy.id;
      } else {
        setError('Wybierz lub utwórz terapię medyczną.');
        setStep(1);
        return;
      }
    }

    const stockCheck = parseValidatedStock();
    const parsedStock = stockCheck.value;
    const selectedTherapy =
      autoCreatedTherapy || selectableTherapies.find((t) => t.id === effectiveTherapyId);
    const pureDose = extractPureDoseAmount(doseAmount.trim().replace(',', '.'));
    const safePct = Math.max(5, Math.min(50, lowStockPercent));

    if (medicationToEdit && onUpdate) {
      const nextStock = parsedStock;
      const nextPackageSize =
        typeof parsedStock === 'number'
          ? Math.max(medicationToEdit.packageSize ?? 0, parsedStock) || medicationToEdit.packageSize
          : medicationToEdit.packageSize;

      onUpdate(
        {
          ...medicationToEdit,
          therapyId: effectiveTherapyId,
          profileId: selectedTherapy?.profileId || medicationToEdit.profileId || 'self',
          name: name.trim(),
          type,
          doseAmount: pureDose,
          instructions: instructions.trim() || undefined,
          times,
          scheduleType,
          selectedDays: scheduleType === 'specific_days' ? selectedDays : undefined,
          startDate: startDate || medicationToEdit.startDate || formatLocalDate(),
          endDate: endDate || undefined,
          packageSize: nextPackageSize,
          stockQuantity: nextStock,
          lowStockThreshold: nextPackageSize
            ? Math.max(1, Math.round((nextPackageSize * safePct) / 100))
            : medicationToEdit.lowStockThreshold ?? 5,
          expiryDate: expiryDate || undefined,
        },
        changeReason.trim() || undefined
      );
      forceClose();
      return;
    }

    const validPkg = typeof parsedStock === 'number' && parsedStock > 0 ? parsedStock : undefined;
    onSave(
      {
        therapyId: effectiveTherapyId,
        profileId: selectedTherapy?.profileId || 'self',
        name: name.trim(),
        type,
        doseAmount: pureDose,
        instructions: instructions.trim() || undefined,
        times,
        scheduleType,
        selectedDays: scheduleType === 'specific_days' ? selectedDays : undefined,
        startDate: startDate || formatLocalDate(),
        endDate: endDate || undefined,
        packageSize: validPkg,
        stockQuantity: parsedStock,
        lowStockThreshold: validPkg ? Math.max(1, Math.round((validPkg * safePct) / 100)) : 5,
        expiryDate: expiryDate || undefined,
      },
      autoCreatedTherapy
    );

    forceClose();
  };

  const currentUnit = MEDICATION_TYPE_LABELS[type]?.unit || 'dawka';
  const selectedTherapy = selectableTherapies.find((t) => t.id === therapyId);
  const selectedProfile = selectedTherapy
    ? profiles.find((p) => p.id === (selectedTherapy.profileId || 'self'))
    : undefined;

  const scheduleSummaryText = () => {
    const doseTxt = formatDoseDisplay(doseAmount || '1', type);
    const timesTxt = times.join(', ');
    if (scheduleType === 'specific_days') {
      const daysTxt = WEEKDAYS.filter((w) => selectedDays.includes(w.id))
        .map((w) => w.label)
        .join(', ');
      return `Przyjmiesz ${doseTxt} w wybrane dni (${daysTxt}) o godz. ${timesTxt}.`;
    }
    if (scheduleType === 'date_range') {
      const fromTxt = startDate || formatLocalDate();
      const toTxt = endDate || 'wybierz datę';
      return `Przyjmiesz ${doseTxt} codziennie od ${fromTxt} do ${toTxt} o godz. ${timesTxt}.`;
    }
    return `Przyjmiesz ${doseTxt} codziennie o godz. ${timesTxt}.`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto animate-in fade-in duration-200">
      <div
        className="w-full max-w-lg bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-100 my-8"
        role="dialog"
        aria-modal="true"
        aria-labelledby="med-modal-title"
      >
        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 bg-slate-50 space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="med-modal-title" className="font-bold text-slate-800 text-base flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-teal-100 text-teal-800 text-sm">💊</span>
              {isEditing ? 'Edytuj lek' : 'Dodaj lek'}
            </h2>
            <button
              type="button"
              onClick={requestClose}
              aria-label="Zamknij formularz leku"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* 3-Step Indicator */}
          <div className="grid grid-cols-3 gap-1.5">
            {WIZARD_STEPS.map((s) => {
              const active = step === s.id;
              const completed = step > s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    if (s.id < step) {
                      setError('');
                      setStep(s.id);
                    } else if (s.id === step + 1 && validateStep(step)) {
                      setStep(s.id);
                    }
                  }}
                  className={`py-2 px-2 rounded-xl text-[11px] font-bold transition-all text-center ${
                    active
                      ? 'bg-teal-700 text-white shadow-2xs'
                      : completed
                      ? 'bg-teal-50 text-teal-800 border border-teal-200'
                      : 'bg-white text-slate-400 border border-slate-200'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[72vh] overflow-y-auto">
          {error && (
            <div className="p-3 text-xs font-semibold text-red-700 bg-red-50 rounded-xl border border-red-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: Jaki lek */}
          {step === 1 && (
            <div className="space-y-4">
              {/* Therapy selector */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="med-therapy" className="block text-sm font-semibold text-slate-700">
                    Lista / terapia
                  </label>
                  <button
                    type="button"
                    onClick={onOpenAddTherapy}
                    className="text-xs text-teal-700 hover:text-teal-800 font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Nowa terapia
                  </button>
                </div>
                {selectableTherapies.length === 0 ? (
                  <div className="p-3 bg-teal-50 rounded-xl border border-teal-200 text-xs text-teal-950 flex items-center justify-between gap-2">
                    <span>
                      Terapia utworzy się automatycznie jako <strong>„Moje leki”</strong>.
                    </span>
                    <button
                      type="button"
                      onClick={onOpenAddTherapy}
                      className="px-2.5 py-1.5 bg-white border border-teal-300 text-teal-800 rounded-lg text-xs font-bold shrink-0 hover:bg-teal-100/60"
                    >
                      Utwórz własną
                    </button>
                  </div>
                ) : (
                  <>
                    <select
                      id="med-therapy"
                      value={therapyId}
                      onChange={(e) => setTherapyId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 bg-white focus:outline-hidden focus:ring-2 focus:ring-teal-500 text-sm"
                    >
                      {selectableTherapies.map((t) => {
                        const prof = profiles.find((p) => p.id === (t.profileId || 'self'));
                        const profileLabel = prof ? ` · ${prof.name}` : '';
                        return (
                          <option key={t.id} value={t.id}>
                            {t.name}
                            {profileLabel}
                            {!t.isActive ? ' (Wstrzymana)' : ''}
                          </option>
                        );
                      })}
                    </select>
                    {selectedTherapy && (
                      <p className="mt-1.5 text-xs font-semibold text-teal-800 flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full inline-block"
                          style={{
                            backgroundColor: selectedProfile?.avatarColor || selectedTherapy.color,
                          }}
                        />
                        <span>Osoba: {selectedProfile?.name || 'Moje leki'}</span>
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* Undo overwrite banner */}
              {undoSnapshot && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-xs text-amber-950">
                  <span>Uzupełniono dane z bazy leków.</span>
                  <button
                    type="button"
                    onClick={handleUndoOverwrite}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold hover:bg-amber-100 shrink-0"
                  >
                    <Undo2 className="w-3 h-3" />
                    Cofnij
                  </button>
                </div>
              )}

              {/* Search input */}
              <div ref={searchContainerRef} className="relative">
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="med-name" className="block text-sm font-semibold text-slate-700">
                    Nazwa leku *
                  </label>
                  <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1">
                    <Database className="w-3 h-3 text-teal-600" /> Baza URPL / NFZ
                  </span>
                </div>

                <div className="relative">
                  <input
                    id="med-name"
                    type="text"
                    value={name}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(e) => handleNameChange(e.target.value)}
                    onFocus={() => {
                      if (name.trim().length >= 1) {
                        setSuggestions(searchMedicines(name, customMedicines, 15));
                        setShowSuggestions(true);
                      }
                    }}
                    placeholder="Wpisz np. Amotaks, Ibuprofen, Euthyrox..."
                    className="w-full pl-9 pr-8 py-2.5 rounded-xl border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-teal-500 text-sm"
                  />
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  {name && (
                    <button
                      type="button"
                      onClick={() => {
                        setName('');
                        setSuggestions([]);
                        setShowSuggestions(false);
                      }}
                      aria-label="Wyczyść nazwę leku"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {showSuggestions && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50 max-h-56 overflow-y-auto">
                    <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[11px] font-semibold text-slate-500">
                      <span>Podpowiedzi z rejestru:</span>
                      <span>{suggestions.length} wyników</span>
                    </div>

                    {suggestions.map((med) => (
                      <button
                        key={med.id}
                        type="button"
                        onClick={() => handleSelectMedicine(med)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-teal-50/70 border-b border-slate-100 last:border-b-0 transition-colors flex items-start justify-between gap-2 group"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-xs text-slate-800 group-hover:text-teal-900 truncate">
                            {med.name}
                            {med.isCustom && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[10px] font-bold">
                                Własny
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            <span className="font-medium text-slate-600">{med.substance}</span> ·{' '}
                            {med.instructions}
                          </div>
                        </div>
                        <span className="shrink-0 inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 group-hover:bg-teal-100 group-hover:text-teal-800">
                          {MEDICATION_TYPE_LABELS[med.defaultType]?.unit || med.defaultType}
                        </span>
                      </button>
                    ))}

                    {name.trim() && (
                      <button
                        type="button"
                        onClick={handleAddAsCustomMedicine}
                        className="w-full text-left px-3.5 py-2.5 bg-amber-50/80 hover:bg-amber-100 text-amber-900 border-t border-amber-200 transition-colors flex items-center gap-2 text-xs font-bold"
                      >
                        <Plus className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>Użyj „{name.trim()}” jako własny lek</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 flex items-start gap-2">
                <Info className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <span>
                  Możesz wybrać lek z podpowiedzi albo wpisać własną nazwę ręcznie — autokorekta w polu wyszukiwania jest wyłączona.
                </span>
              </div>
            </div>
          )}

          {/* STEP 2: Ile i kiedy */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Live Polish summary */}
              <div className="p-3 rounded-xl bg-teal-50 border border-teal-200/80 text-xs text-teal-950 font-semibold leading-relaxed">
                {scheduleSummaryText()}
              </div>

              {/* Type & Dose */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="med-type" className="block text-sm font-semibold text-slate-700 mb-1">
                    Postać / jednostka *
                  </label>
                  <select
                    id="med-type"
                    value={type}
                    onChange={(e) => setType(e.target.value as MedicationType)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 bg-white focus:outline-hidden focus:ring-2 focus:ring-teal-500 text-sm"
                  >
                    {UNIFIED_DOSAGE_TYPES.map((opt) => (
                      <option key={opt.type} value={opt.type}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="med-amount" className="block text-sm font-semibold text-slate-700 mb-1">
                    Wielkość dawki *
                  </label>
                  <div className="relative">
                    <input
                      id="med-amount"
                      type="text"
                      inputMode="decimal"
                      value={doseAmount}
                      onChange={(e) => {
                        setDoseAmount(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="np. 1, 2.5"
                      className="w-full pl-3.5 pr-14 py-2.5 rounded-xl border border-slate-300 text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-teal-500 text-sm tabular-nums"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
                      {currentUnit}
                    </span>
                  </div>
                </div>
              </div>

              {/* Instructions */}
              <div>
                <label htmlFor="med-instructions" className="block text-sm font-semibold text-slate-700 mb-1">
                  Zalecenia przyjmowania
                </label>
                <input
                  id="med-instructions"
                  type="text"
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="np. Po posiłku, Na czczo, Popić wodą"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-teal-500 text-sm"
                />
              </div>

              {/* Times */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-teal-600" /> Godziny alarmów
                  </label>
                  <span className="text-[11px] text-slate-500 font-medium tabular-nums">
                    {times.length} {times.length === 1 ? 'dawka' : 'dawki'} / dzień
                  </span>
                </div>

                {suggestedTimesUsed && !isEditing && (
                  <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    To sugerowane godziny — sprawdź je i dopasuj do zaleceń lekarza.
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  {times.map((t) => {
                    const isOnlyTime = times.length <= 1;
                    return (
                      <div
                        key={t}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white rounded-lg border border-teal-200 text-teal-900 text-sm font-bold shadow-2xs tabular-nums"
                      >
                        <span>{t}</span>
                        <button
                          type="button"
                          disabled={isOnlyTime}
                          onClick={() => handleRemoveTime(t)}
                          aria-label={`Usuń godzinę ${t}`}
                          className={`transition-colors ${
                            isOnlyTime
                              ? 'text-slate-200 cursor-not-allowed'
                              : 'text-slate-400 hover:text-red-600'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {times.length <= 1 && (
                  <p className="text-[11px] text-slate-500">
                    Musisz zostawić przynajmniej jedną godzinę przypomnienia.
                  </p>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="time"
                    value={newTimeInput}
                    onChange={(e) => setNewTimeInput(e.target.value)}
                    className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 font-semibold focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddTime}
                    className="px-3 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Dodaj godzinę
                  </button>
                </div>
              </div>

              {/* Schedule Type */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-slate-500" /> Harmonogram
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'daily', label: 'Codziennie' },
                    { id: 'specific_days', label: 'Dni tygodnia' },
                    { id: 'date_range', label: 'Przedział dat' },
                  ].map((sch) => {
                    const isSelected = scheduleType === sch.id;
                    return (
                      <button
                        key={sch.id}
                        type="button"
                        onClick={() => {
                          setScheduleType(sch.id as ScheduleType);
                          if (sch.id === 'date_range' && !startDate) {
                            setStartDate(formatLocalDate());
                          }
                          if (error) setError('');
                        }}
                        className={`py-2 px-2 text-xs font-semibold rounded-xl border transition-all ${
                          isSelected
                            ? 'bg-teal-50 border-teal-500 text-teal-800'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {sch.label}
                      </button>
                    );
                  })}
                </div>

                {scheduleType === 'specific_days' && (
                  <div className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-xs font-semibold text-slate-700 block mb-2">
                      Zaznacz dni tygodnia:
                    </span>
                    <div className="flex items-center justify-between gap-1">
                      {WEEKDAYS.map((w) => {
                        const isChecked = selectedDays.includes(w.id);
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => toggleDay(w.id)}
                            aria-label={`Dzień ${w.fullName}`}
                            className={`w-9 h-9 rounded-lg text-xs font-bold transition-all ${
                              isChecked
                                ? 'bg-teal-700 text-white shadow-2xs'
                                : 'bg-white border border-slate-200 text-slate-500 hover:bg-slate-100'
                            }`}
                          >
                            {w.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <span className="text-xs font-semibold text-slate-700 block">
                    {scheduleType === 'date_range'
                      ? 'Okres kuracji (data końcowa wymagana):'
                      : 'Zakres dat stosowania (opcjonalnie):'}
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="start-date-input" className="text-[11px] font-semibold text-slate-600">
                          Od daty
                        </label>
                        {startDate && (
                          <button
                            type="button"
                            onClick={() => {
                              setStartDate('');
                              if (error) setError('');
                            }}
                            className="text-[10px] font-bold text-teal-700 hover:underline"
                          >
                            Wyczyść
                          </button>
                        )}
                      </div>
                      <input
                        id="start-date-input"
                        type="date"
                        value={startDate}
                        onChange={(e) => {
                          setStartDate(e.target.value);
                          if (error) setError('');
                        }}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="end-date-input" className="text-[11px] font-semibold text-slate-600">
                          Do daty {scheduleType === 'date_range' ? '*' : ''}
                        </label>
                        {endDate && (
                          <button
                            type="button"
                            onClick={() => {
                              setEndDate('');
                              if (error) setError('');
                            }}
                            className="text-[10px] font-bold text-teal-700 hover:underline"
                          >
                            Wyczyść
                          </button>
                        )}
                      </div>
                      <input
                        id="end-date-input"
                        type="date"
                        value={endDate}
                        onChange={(e) => {
                          setEndDate(e.target.value);
                          if (error) setError('');
                        }}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                      />
                    </div>
                  </div>
                </div>

                {isEditing && (
                  <div className="mt-3 p-3 bg-amber-50/70 rounded-xl border border-amber-200/80 space-y-2">
                    <p className="text-xs text-amber-950 leading-snug">
                      Zmiana godzin lub dni odświeży oczekujące dawki od dziś. Zapisana historia pozostanie nienaruszona.
                    </p>
                    <div>
                      <label htmlFor="med-change-reason" className="block text-xs font-bold text-slate-800 mb-1">
                        Powód zmiany (opcjonalnie)
                      </label>
                      <input
                        id="med-change-reason"
                        type="text"
                        value={changeReason}
                        onChange={(e) => setChangeReason(e.target.value)}
                        placeholder="np. Zalecenie lekarza po kontroli"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: Zapas */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-teal-50/60 border border-teal-200/80 space-y-3">
                <div>
                  <label htmlFor="med-package-size" className="block text-xs font-bold text-slate-800 mb-1">
                    {isEditing
                      ? `Aktualny stan w apteczce (${currentUnit})`
                      : `Ile masz teraz w opakowaniu (${currentUnit})?`}
                  </label>
                  <input
                    id="med-package-size"
                    type="text"
                    inputMode="decimal"
                    value={packageSize}
                    onChange={(e) => {
                      setPackageSize(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="np. 30 (zostaw puste, jeśli nie chcesz liczyć zapasu)"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-semibold tabular-nums focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Alert o niskim zapasie uruchomi się poniżej {lowStockPercent}% opakowania (próg zmienisz w Apteczce).
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="med-expiry-date" className="block text-xs font-bold text-slate-800">
                      Termin ważności (opcjonalnie)
                    </label>
                    {expiryDate && (
                      <button
                        type="button"
                        onClick={() => setExpiryDate('')}
                        className="text-[11px] font-bold text-teal-700 hover:underline"
                      >
                        Wyczyść datę
                      </button>
                    )}
                  </div>
                  <input
                    id="med-expiry-date"
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>

              {/* Final summary card */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-teal-800">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Podsumowanie przed zapisem</span>
                </div>
                <div className="text-xs text-slate-700 space-y-1">
                  <p>
                    <strong className="text-slate-900">Lek:</strong> {name.trim()}
                  </p>
                  <p>
                    <strong className="text-slate-900">Osoba / terapia:</strong>{' '}
                    {selectedProfile?.name || 'Mój profil'} · {selectedTherapy?.name || 'Moje leki'}
                  </p>
                  <p>
                    <strong className="text-slate-900">Dawkowanie:</strong> {scheduleSummaryText()}
                  </p>
                  {instructions.trim() && (
                    <p>
                      <strong className="text-slate-900">Zalecenia:</strong> {instructions.trim()}
                    </p>
                  )}
                  <p className="tabular-nums">
                    <strong className="text-slate-900">Zapas:</strong>{' '}
                    {packageSize.trim()
                      ? `${packageSize.trim()} ${currentUnit}`
                      : 'nie śledzono'}
                    {expiryDate ? ` · ważny do ${expiryDate}` : ''}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="pt-3 flex items-center justify-between gap-2 border-t border-slate-100">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep((prev) => (prev - 1) as WizardStep);
                }}
                className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold text-xs transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                Wstecz
              </button>
            ) : (
              <button
                type="button"
                onClick={requestClose}
                className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-medium text-xs transition-colors"
              >
                Anuluj
              </button>
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={goNextStep}
                className="inline-flex items-center gap-1 px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs shadow-sm transition-colors"
              >
                Dalej
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs shadow-sm transition-colors"
              >
                {isEditing ? 'Zapisz zmiany' : 'Zapisz lek'}
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Overwrite Registry Confirmation Modal */}
      {pendingOverwriteMed && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 p-4">
          <div
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-3"
            role="dialog"
            aria-modal="true"
          >
            <h3 className="text-sm font-extrabold text-slate-900">
              Nadpisać wpisane dane z bazy?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Masz już wpisane własne dawkowanie lub zalecenia. Wybranie{' '}
              <strong>„{pendingOverwriteMed.name}”</strong> zastąpi je domyślnymi wartościami z rejestru.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingOverwriteMed(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Zostaw moje
              </button>
              <button
                type="button"
                onClick={() => applyMedicineFromRegistry(pendingOverwriteMed, true)}
                className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold"
              >
                Zastąp z bazy
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved Changes Discard Modal */}
      {showDiscardConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 p-4">
          <div
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-3"
            role="dialog"
            aria-modal="true"
          >
            <h3 className="text-sm font-extrabold text-slate-900">
              Odrzucić niezapisane zmiany?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              W formularzu leku znajdują się niezapisane informacje. Czy na pewno chcesz zamknąć okno bez zapisywania?
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowDiscardConfirm(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Wróć do edycji
              </button>
              <button
                type="button"
                onClick={forceClose}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                Odrzuć zmiany
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
