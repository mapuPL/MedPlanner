import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';
import '../models/therapy.dart';
import '../models/medication.dart';
import '../services/database_service.dart';
import '../services/medication_registry_service.dart';
import 'add_therapy_screen.dart';

class _RegistryUndoSnapshot {
  final String name;
  final MedicationType type;
  final String doseAmount;
  final String instructions;
  final RegisteredMedicine? registryItem;

  const _RegistryUndoSnapshot({
    required this.name,
    required this.type,
    required this.doseAmount,
    required this.instructions,
    this.registryItem,
  });
}

class AddMedicationScreen extends StatefulWidget {
  final String? initialTherapyId;
  final Medication? existingMedication;

  const AddMedicationScreen({
    super.key,
    this.initialTherapyId,
    this.existingMedication,
  });

  @override
  State<AddMedicationScreen> createState() => _AddMedicationScreenState();
}

class _AddMedicationScreenState extends State<AddMedicationScreen> {
  final _nameController = TextEditingController();
  final _doseAmountController = TextEditingController(text: '1');
  final _instructionsController = TextEditingController();
  final _packageSizeController = TextEditingController(text: '30');
  final _changeReasonController = TextEditingController();

  final _doseFocusNode = FocusNode();
  final _instructionsFocusNode = FocusNode();
  final _changeReasonFocusNode = FocusNode();

  int _currentStep = 0;
  DateTime? _expiryDate;
  DateTime? _startDate;
  DateTime? _endDate;
  String? _dateError;
  String? _stepError;
  String? _doseError;
  String? _stockError;
  int _lowStockPercent = 15;

  List<Therapy> _therapies = [];
  String? _selectedTherapyId;

  MedicationType _selectedType = MedicationType.capsule;
  ScheduleType _selectedSchedule = ScheduleType.daily;

  List<TimeOfDay> _selectedTimes = [
    const TimeOfDay(hour: 8, minute: 0),
    const TimeOfDay(hour: 20, minute: 0),
  ];

  final List<int> _selectedDays = [1, 2, 3, 4, 5, 6, 7];
  bool _timesConfirmed = false;

  // Baza leków URPL / NFZ
  List<RegisteredMedicine> _suggestions = [];
  RegisteredMedicine? _selectedRegistryItem;
  _RegistryUndoSnapshot? _lastRegistryUndo;
  bool _showSuggestions = false;
  String _selectedCategory = 'Wszystkie';
  late final List<String> _categories = MedicationRegistryService.instance.getAllCategories();

  // Początkowy stan do wykrywania niezapisanych zmian
  late final String _initialSignature;
  bool _allowPopWithoutConfirm = false;

  bool get _isEditing => widget.existingMedication != null;

  static String _extractPureDoseAmount(String raw) {
    final trimmed = raw.trim();
    final match = RegExp(r'^(\d+(?:[.,]\d+)?)').firstMatch(trimmed);
    return match != null ? match.group(1)! : (trimmed.isNotEmpty ? trimmed : '1');
  }

  static String _formatStockValue(double? value) {
    if (value == null) return '';
    if (value == value.roundToDouble()) {
      return value.toInt().toString();
    }
    return value.toString();
  }

  String _currentSignature() {
    final times = _selectedTimes
        .map((t) => '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}')
        .join(',');
    final days = ([..._selectedDays]..sort()).join(',');
    return [
      _nameController.text.trim(),
      _selectedType.name,
      _doseAmountController.text.trim(),
      _instructionsController.text.trim(),
      _packageSizeController.text.trim(),
      _changeReasonController.text.trim(),
      _selectedSchedule.name,
      times,
      days,
      _startDate != null ? DatabaseService.formatLocalDate(_startDate!) : '',
      _endDate != null ? DatabaseService.formatLocalDate(_endDate!) : '',
      _expiryDate != null ? DatabaseService.formatLocalDate(_expiryDate!) : '',
    ].join('|');
  }

  bool get _hasUnsavedChanges => _currentSignature() != _initialSignature;

  @override
  void initState() {
    super.initState();
    final existing = widget.existingMedication;
    if (existing != null) {
      _selectedTherapyId = existing.therapyId;
      _nameController.text = existing.name;
      _selectedType = existing.type;
      _doseAmountController.text = _extractPureDoseAmount(existing.doseAmount);
      _instructionsController.text = existing.instructions ?? '';
      _selectedSchedule = existing.scheduleType;
      if (existing.selectedDays.isNotEmpty) {
        _selectedDays
          ..clear()
          ..addAll(existing.selectedDays);
      }
      if (existing.times.isNotEmpty) {
        _selectedTimes = existing.times.map((t) {
          final parts = t.split(':');
          final h = int.tryParse(parts[0]) ?? 8;
          final m = parts.length > 1 ? (int.tryParse(parts[1]) ?? 0) : 0;
          return TimeOfDay(hour: h.clamp(0, 23), minute: m.clamp(0, 59));
        }).toList();
      }
      _startDate = existing.startDate;
      _endDate = existing.endDate;
      final stock = existing.stockQuantity ?? existing.packageSize;
      _packageSizeController.text = stock != null ? _formatStockValue(stock) : '';
      _expiryDate = existing.expiryDate;
      _timesConfirmed = true;
    }
    _initialSignature = _currentSignature();
    _loadTherapies();
    _loadLowStockPercent();
  }

  @override
  void dispose() {
    _nameController.dispose();
    _doseAmountController.dispose();
    _instructionsController.dispose();
    _packageSizeController.dispose();
    _changeReasonController.dispose();
    _doseFocusNode.dispose();
    _instructionsFocusNode.dispose();
    _changeReasonFocusNode.dispose();
    super.dispose();
  }

  Future<void> _loadLowStockPercent() async {
    final pct = await DatabaseService.instance.getLowStockAlertPercent();
    if (mounted) setState(() => _lowStockPercent = pct);
  }

  Future<void> _loadTherapies() async {
    final list = await DatabaseService.instance.getTherapies();
    if (!mounted) return;
    setState(() {
      _therapies = list;
      if (list.isNotEmpty) {
        if (_selectedTherapyId != null && list.any((t) => t.id == _selectedTherapyId)) {
          return;
        }
        if (widget.initialTherapyId != null &&
            list.any((t) => t.id == widget.initialTherapyId)) {
          _selectedTherapyId = widget.initialTherapyId;
        } else {
          final activeList = list.where((t) => t.isActive).toList();
          final pool = activeList.isNotEmpty ? activeList : list;
          final activeProfile = DatabaseService.instance.selectedProfileNotifier.value;
          final matching = activeProfile != null
              ? pool.cast<Therapy?>().firstWhere(
                    (t) => t?.profileName == activeProfile,
                    orElse: () => null,
                  )
              : null;
          _selectedTherapyId = (matching ?? pool.first).id;
        }
      } else {
        _selectedTherapyId = null;
      }
    });
  }

  void _refreshSuggestions(String query, String category) {
    final trimmed = query.trim();
    if (trimmed.length >= 2 || category != 'Wszystkie') {
      final results = MedicationRegistryService.instance.search(
        trimmed,
        category: category,
        limit: 12,
      );
      setState(() {
        _suggestions = results;
        _showSuggestions = true;
      });
    } else {
      setState(() {
        _suggestions = [];
        _showSuggestions = false;
      });
    }
  }

  void _onNameChanged(String val) {
    setState(() => _stepError = null);
    _refreshSuggestions(val, _selectedCategory);
  }

  Future<void> _selectMedicine(RegisteredMedicine med) async {
    final nextType = MedicationType.fromString(med.defaultType);
    final nextDose = _extractPureDoseAmount(med.defaultDose);
    final nextInstructions = med.instructions;

    final hasExistingCustomValues = _doseAmountController.text.trim().isNotEmpty &&
        (_doseAmountController.text.trim() != '1' ||
            _instructionsController.text.trim().isNotEmpty ||
            _isEditing);

    final wouldOverwrite = hasExistingCustomValues &&
        (_selectedType != nextType ||
            _doseAmountController.text.trim() != nextDose ||
            (nextInstructions.isNotEmpty &&
                _instructionsController.text.trim() != nextInstructions));

    if (wouldOverwrite) {
      final confirm = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Row(
            children: [
              Icon(Icons.warning_amber_rounded, color: Colors.amber, size: 24),
              SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Nadpisać obecne dane leku?',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
              ),
            ],
          ),
          content: Text(
            'Wybrany lek z rejestru „${med.name}” podmieni dawkę ($nextDose ${nextType.shortUnit}) '
            'i zalecenia. Po podmianie możesz też cofnąć tę zmianę jednym kliknięciem.',
            style: const TextStyle(fontSize: 14, height: 1.4),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Zostaw obecne'),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.teal.shade700,
                foregroundColor: Colors.white,
              ),
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Podmień danymi z bazy'),
            ),
          ],
        ),
      );
      if (confirm != true || !mounted) return;
    }

    final snapshot = _RegistryUndoSnapshot(
      name: _nameController.text,
      type: _selectedType,
      doseAmount: _doseAmountController.text,
      instructions: _instructionsController.text,
      registryItem: _selectedRegistryItem,
    );

    setState(() {
      _lastRegistryUndo = snapshot;
      _nameController.text = med.name;
      _selectedRegistryItem = med;
      _showSuggestions = false;
      _suggestions = [];
      _stepError = null;
      _selectedType = nextType;
      _doseAmountController.text = nextDose;
      if (nextInstructions.isNotEmpty) {
        _instructionsController.text = nextInstructions;
      }
    });

    final messenger = ScaffoldMessenger.of(context);
    messenger.hideCurrentSnackBar();
    messenger.showSnackBar(
      SnackBar(
        content: Text('Uzupełniono dane z bazy: ${med.name}'),
        duration: const Duration(seconds: 5),
        backgroundColor: Colors.teal.shade800,
        action: SnackBarAction(
          label: 'Cofnij',
          textColor: Colors.amber.shade200,
          onPressed: _undoRegistryOverwrite,
        ),
      ),
    );
  }

  void _undoRegistryOverwrite() {
    final prev = _lastRegistryUndo;
    if (prev == null) return;
    setState(() {
      _nameController.text = prev.name;
      _selectedType = prev.type;
      _doseAmountController.text = prev.doseAmount;
      _instructionsController.text = prev.instructions;
      _selectedRegistryItem = prev.registryItem;
      _lastRegistryUndo = null;
    });
  }

  void _useCustomMedicineName(String customName) {
    setState(() {
      _nameController.text = customName.trim();
      _selectedRegistryItem = null;
      _showSuggestions = false;
      _suggestions = [];
      _stepError = null;
    });
  }

  Future<void> _addTime() async {
    final picked = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.now(),
      helpText: 'WYBIERZ DOKŁADNĄ GODZINĘ DAWKI',
    );
    if (picked != null) {
      final exists = _selectedTimes.any((t) => t.hour == picked.hour && t.minute == picked.minute);
      if (exists) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Ta godzina jest już na liście')),
          );
        }
        return;
      }
      setState(() {
        _selectedTimes.add(picked);
        _selectedTimes.sort((a, b) => (a.hour * 60 + a.minute).compareTo(b.hour * 60 + b.minute));
        _timesConfirmed = true;
      });
    }
  }

  double? _parsePositiveDose(String raw) {
    final cleaned = raw.trim().replaceAll(',', '.');
    if (cleaned.isEmpty) return null;
    final val = double.tryParse(cleaned);
    if (val == null || val <= 0 || val > 1000) return null;
    return val;
  }

  String? _validateStockField(String raw) {
    final cleaned = raw.trim().replaceAll(',', '.');
    if (cleaned.isEmpty) return null; // Opcjonalne
    final val = double.tryParse(cleaned);
    if (val == null) {
      return 'Wpisz poprawną liczbę (np. 30 lub 14.5) albo zostaw pole puste.';
    }
    if (val < 0) {
      return 'Zapas nie może być ujemny.';
    }
    if (val > 10000) {
      return 'Wartość jest zbyt duża (maks. 10 000).';
    }
    return null;
  }

  String? _validateDateRange() {
    if (_startDate != null && _endDate != null) {
      final start = DateTime(_startDate!.year, _startDate!.month, _startDate!.day);
      final end = DateTime(_endDate!.year, _endDate!.month, _endDate!.day);
      if (end.isBefore(start)) {
        return 'Data zakończenia nie może być wcześniejsza niż data rozpoczęcia.';
      }
    }
    if (_selectedSchedule == ScheduleType.dateRange && _endDate == null) {
      return 'Dla harmonogramu „Okres” wybierz datę zakończenia (lub przełącz na „Codziennie”).';
    }
    return null;
  }

  String _formatPolishSummary() {
    final doseRaw = _doseAmountController.text.trim();
    final doseLabel = doseRaw.isEmpty ? '1 ${_selectedType.shortUnit}' : '$doseRaw ${_selectedType.shortUnit}';

    final sortedTimes = [..._selectedTimes]
      ..sort((a, b) => (a.hour * 60 + a.minute).compareTo(b.hour * 60 + b.minute));
    final timeStrings = sortedTimes
        .map((t) => '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}')
        .toList();

    String timesPhrase;
    if (timeStrings.isEmpty) {
      timesPhrase = 'brak godzin';
    } else if (timeStrings.length == 1) {
      timesPhrase = 'o ${timeStrings.first}';
    } else if (timeStrings.length == 2) {
      timesPhrase = 'o ${timeStrings[0]} i ${timeStrings[1]}';
    } else {
      timesPhrase = 'o ${timeStrings.sublist(0, timeStrings.length - 1).join(', ')} i ${timeStrings.last}';
    }

    String freqPhrase;
    if (_selectedSchedule == ScheduleType.daily) {
      freqPhrase = 'codziennie';
    } else if (_selectedSchedule == ScheduleType.specificDays) {
      const names = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb', 'Nd'];
      final sortedDays = [..._selectedDays]..sort();
      final dayStr = sortedDays.map((d) => (d >= 1 && d <= 7) ? names[d - 1] : '$d').join(', ');
      freqPhrase = 'w dni: $dayStr';
    } else {
      final fromStr = _startDate != null ? DatabaseService.formatLocalDate(_startDate!) : 'dziś';
      final toStr = _endDate != null ? DatabaseService.formatLocalDate(_endDate!) : 'bez limitu';
      freqPhrase = 'w okresie od $fromStr do $toStr';
    }

    String extraRange = '';
    if (_selectedSchedule != ScheduleType.dateRange && _endDate != null) {
      extraRange = ' (do ${DatabaseService.formatLocalDate(_endDate!)})';
    }

    return '$doseLabel $timesPhrase, $freqPhrase$extraRange';
  }

  bool _validateStep(int step) {
    if (step == 0) {
      if (_nameController.text.trim().isEmpty) {
        setState(() => _stepError = 'Wpisz nazwę leku lub wybierz go z listy.');
        return false;
      }
      setState(() => _stepError = null);
      return true;
    }
    if (step == 1) {
      final parsedDose = _parsePositiveDose(_doseAmountController.text);
      final dateErr = _validateDateRange();
      setState(() {
        _doseError = parsedDose == null ? 'Podaj dodatnią liczbę (np. 1, 2 lub 0.5).' : null;
        _dateError = dateErr;
      });
      if (parsedDose == null || dateErr != null) {
        return false;
      }
      if (_selectedTimes.isEmpty) {
        setState(() => _stepError = 'Dodaj co najmniej jedną godzinę przypomnienia.');
        return false;
      }
      if (_selectedSchedule == ScheduleType.specificDays && _selectedDays.isEmpty) {
        setState(() => _stepError = 'Wybierz przynajmniej jeden dzień tygodnia.');
        return false;
      }
      setState(() {
        _stepError = null;
        _timesConfirmed = true;
      });
      return true;
    }
    if (step == 2) {
      final stockErr = _validateStockField(_packageSizeController.text);
      setState(() => _stockError = stockErr);
      return stockErr == null;
    }
    return true;
  }

  void _goNext() {
    if (!_validateStep(_currentStep)) return;
    if (_currentStep < 2) {
      FocusScope.of(context).unfocus();
      setState(() {
        _currentStep++;
        _stepError = null;
      });
    }
  }

  void _goBack() {
    if (_currentStep > 0) {
      FocusScope.of(context).unfocus();
      setState(() {
        _currentStep--;
        _stepError = null;
      });
    }
  }

  Future<bool> _confirmDiscardIfDirty() async {
    if (!_hasUnsavedChanges) return true;
    final discard = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text(
          'Odrzucić niezapisane zmiany?',
          style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
        ),
        content: const Text(
          'Wprowadzone dane tego leku nie zostały jeszcze zapisane. Czy chcesz wyjść bez zapisywania?',
          style: TextStyle(fontSize: 14, height: 1.4),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Zostań'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.red.shade700,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Wyjdź bez zapisu'),
          ),
        ],
      ),
    );
    return discard == true;
  }

  Future<void> _save() async {
    if (!_validateStep(0)) {
      setState(() => _currentStep = 0);
      return;
    }
    if (!_validateStep(1)) {
      setState(() => _currentStep = 1);
      return;
    }
    if (!_validateStep(2)) {
      setState(() => _currentStep = 2);
      return;
    }

    Therapy? targetTherapy;
    if (_selectedTherapyId == null) {
      targetTherapy = await DatabaseService.instance.getOrCreateDefaultTherapy();
      _selectedTherapyId = targetTherapy.id;
    } else {
      targetTherapy = _therapies.cast<Therapy?>().firstWhere(
            (t) => t?.id == _selectedTherapyId,
            orElse: () => null,
          );
    }

    final formattedTimes = _selectedTimes.map((t) {
      final h = t.hour.toString().padLeft(2, '0');
      final m = t.minute.toString().padLeft(2, '0');
      return '$h:$m';
    }).toList();

    final rawPkg = _packageSizeController.text.trim().replaceAll(',', '.');
    final parsedPkg = rawPkg.isEmpty ? null : double.tryParse(rawPkg);
    final now = DateTime.now();
    final effectiveStart = _startDate ?? widget.existingMedication?.startDate ?? now;
    final normalizedStart = DateTime(effectiveStart.year, effectiveStart.month, effectiveStart.day);
    final normalizedEnd = _endDate != null
        ? DateTime(_endDate!.year, _endDate!.month, _endDate!.day)
        : null;

    final existing = widget.existingMedication;
    final nextPackageSize = existing != null
        ? (parsedPkg != null
            ? ((existing.packageSize != null && existing.packageSize! > parsedPkg)
                ? existing.packageSize
                : parsedPkg)
            : existing.packageSize)
        : parsedPkg;

    final med = Medication(
      id: existing?.id ?? const Uuid().v4(),
      therapyId: _selectedTherapyId!,
      name: _nameController.text.trim(),
      type: _selectedType,
      doseAmount: _extractPureDoseAmount(_doseAmountController.text),
      instructions: _instructionsController.text.trim().isNotEmpty ? _instructionsController.text.trim() : null,
      times: formattedTimes,
      scheduleType: _selectedSchedule,
      selectedDays: _selectedSchedule == ScheduleType.specificDays ? List<int>.from(_selectedDays) : const [],
      startDate: normalizedStart,
      endDate: normalizedEnd,
      packageSize: nextPackageSize,
      stockQuantity: parsedPkg,
      lowStockThreshold: nextPackageSize != null
          ? (nextPackageSize * (_lowStockPercent / 100.0)).clamp(1.0, nextPackageSize)
          : (existing?.lowStockThreshold ?? 5.0),
      expiryDate: _expiryDate,
    );

    if (existing != null) {
      await DatabaseService.instance.updateMedication(
        med,
        changeReason: _changeReasonController.text,
      );
    } else {
      await DatabaseService.instance.insertMedication(med);
    }

    if (mounted) {
      final messenger = ScaffoldMessenger.of(context);
      final therapyLabel = targetTherapy?.name ?? 'Moje leki';
      final profileLabel = targetTherapy?.profileName ?? 'Mój profil';
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            existing != null
                ? 'Zaktualizowano „${med.name}” i odświeżono nadchodzące dawki.'
                : 'Lek „${med.name}” dodany do terapii „$therapyLabel” ($profileLabel).',
          ),
          backgroundColor: Colors.teal.shade900,
          duration: const Duration(seconds: 4),
        ),
      );
      _allowPopWithoutConfirm = true;
      Navigator.pop(context, true);
    }
  }

  Widget _buildStepHeader() {
    const labels = ['1. Jaki lek', '2. Ile i kiedy', '3. Zapas'];
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border(bottom: BorderSide(color: Colors.grey.shade200)),
      ),
      child: Row(
        children: List.generate(labels.length, (idx) {
          final isActive = idx == _currentStep;
          final isDone = idx < _currentStep;
          return Expanded(
            child: InkWell(
              borderRadius: BorderRadius.circular(10),
              onTap: () {
                if (idx < _currentStep || _validateStep(_currentStep)) {
                  setState(() {
                    _currentStep = idx;
                    _stepError = null;
                  });
                }
              },
              child: Container(
                margin: EdgeInsets.only(right: idx < labels.length - 1 ? 6 : 0),
                padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 6),
                decoration: BoxDecoration(
                  color: isActive
                      ? Colors.teal.shade700
                      : (isDone ? Colors.teal.shade50 : Colors.grey.shade100),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(
                    color: isActive
                        ? Colors.teal.shade700
                        : (isDone ? Colors.teal.shade200 : Colors.grey.shade200),
                  ),
                ),
                child: Text(
                  labels[idx],
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: isActive
                        ? Colors.white
                        : (isDone ? Colors.teal.shade900 : Colors.grey.shade700),
                  ),
                ),
              ),
            ),
          );
        }),
      ),
    );
  }

  Widget _buildStep1Medicine() {
    final queryText = _nameController.text.trim();
    final selectedTherapy = _therapies.cast<Therapy?>().firstWhere(
          (t) => t?.id == _selectedTherapyId,
          orElse: () => null,
        );

    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text(
          'Jaki lek chcesz dodać?',
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 6),
        Text(
          'Wyszukaj lek w bazie URPL / NFZ albo wpisz własną nazwę.',
          style: TextStyle(fontSize: 14, color: Colors.grey.shade700),
        ),
        const SizedBox(height: 16),

        // Wybór terapii
        if (_therapies.isEmpty && !_isEditing) ...[
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.teal.shade50,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.teal.shade200),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(Icons.auto_awesome, size: 18, color: Colors.teal.shade800),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Terapia zostanie utworzona automatycznie: „Moje leki”',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: Colors.teal.shade900,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  'Nie musisz nic wcześniej zakładać — możesz od razu wpisać nazwę leku.',
                  style: TextStyle(fontSize: 13, color: Colors.grey.shade800),
                ),
                const SizedBox(height: 4),
                TextButton.icon(
                  style: TextButton.styleFrom(
                    minimumSize: const Size(0, 44),
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                  ),
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text(
                    'Wolę utworzyć własną terapię',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                  ),
                  onPressed: () async {
                    final created = await Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => const AddTherapyScreen()),
                    );
                    await _loadTherapies();
                    if (created is Therapy && mounted) {
                      setState(() => _selectedTherapyId = created.id);
                    }
                  },
                ),
              ],
            ),
          ),
        ] else ...[
          Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Przypisz do terapii',
                    border: OutlineInputBorder(),
                  ),
                  value: _selectedTherapyId,
                  items: _therapies.map((t) {
                    final statusSuffix = t.isActive ? '' : ' · Wstrzymana';
                    return DropdownMenuItem(
                      value: t.id,
                      child: Text(
                        '${t.name} (${t.profileName}$statusSuffix)',
                        overflow: TextOverflow.ellipsis,
                      ),
                    );
                  }).toList(),
                  onChanged: (val) => setState(() => _selectedTherapyId = val),
                ),
              ),
              const SizedBox(width: 8),
              IconButton.filledTonal(
                style: IconButton.styleFrom(minimumSize: const Size(48, 48)),
                icon: const Icon(Icons.add),
                tooltip: 'Stwórz nową terapię',
                onPressed: () async {
                  final created = await Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const AddTherapyScreen()),
                  );
                  await _loadTherapies();
                  if (created is Therapy && mounted) {
                    setState(() => _selectedTherapyId = created.id);
                  }
                },
              ),
            ],
          ),
          if (selectedTherapy != null) ...[
            const SizedBox(height: 6),
            Text(
              'Osoba: ${selectedTherapy.profileName}',
              style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Colors.teal.shade800),
            ),
          ],
        ],
        const SizedBox(height: 16),

        // Filtry kategorii
        SizedBox(
          height: 36,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: _categories.length,
            separatorBuilder: (_, __) => const SizedBox(width: 6),
            itemBuilder: (context, idx) {
              final cat = _categories[idx];
              final selected = _selectedCategory == cat;
              return ChoiceChip(
                label: Text(cat, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600)),
                selected: selected,
                selectedColor: Colors.teal.shade100,
                visualDensity: VisualDensity.compact,
                onSelected: (_) {
                  setState(() => _selectedCategory = cat);
                  _refreshSuggestions(_nameController.text, cat);
                },
              );
            },
          ),
        ),
        const SizedBox(height: 12),

        // Nazwa leku (wyłączona autokorekta dla nazw leków)
        TextFormField(
          controller: _nameController,
          autocorrect: false,
          enableSuggestions: false,
          textCapitalization: TextCapitalization.sentences,
          textInputAction: TextInputAction.next,
          onFieldSubmitted: (_) => _goNext(),
          onChanged: _onNameChanged,
          decoration: InputDecoration(
            labelText: 'Nazwa leku *',
            hintText: 'Wpisz np. Paracetamol, Amotaks, Ventolin...',
            errorText: _stepError,
            border: const OutlineInputBorder(),
            prefixIcon: const Icon(Icons.medication, color: Colors.teal),
            suffixIcon: _nameController.text.isNotEmpty
                ? IconButton(
                    icon: const Icon(Icons.clear, size: 18),
                    tooltip: 'Wyczyść nazwę',
                    onPressed: () {
                      _nameController.clear();
                      setState(() {
                        _selectedRegistryItem = null;
                        _selectedCategory = 'Wszystkie';
                        _showSuggestions = false;
                        _suggestions = [];
                        _stepError = null;
                      });
                    },
                  )
                : null,
          ),
        ),

        if (_lastRegistryUndo != null) ...[
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: Colors.amber.shade50,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: Colors.amber.shade200),
            ),
            child: Row(
              children: [
                Icon(Icons.history, size: 18, color: Colors.amber.shade900),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Podmieniono dane z rejestru leków.',
                    style: TextStyle(fontSize: 12, color: Colors.amber.shade900),
                  ),
                ),
                TextButton(
                  onPressed: _undoRegistryOverwrite,
                  child: const Text('Cofnij', style: TextStyle(fontWeight: FontWeight.bold)),
                ),
              ],
            ),
          ),
        ],

        if (_selectedRegistryItem != null) ...[
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: Colors.teal.shade50,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: Colors.teal.shade200),
            ),
            child: Row(
              children: [
                Icon(Icons.verified, size: 18, color: Colors.teal.shade700),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Baza URPL / NFZ: ${_selectedRegistryItem!.substance}',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                          color: Colors.teal.shade900,
                        ),
                      ),
                      Text(
                        'Kategoria: ${_selectedRegistryItem!.category}',
                        style: TextStyle(fontSize: 11, color: Colors.teal.shade700),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close, size: 16),
                  tooltip: 'Wyczyść powiązanie',
                  onPressed: () => setState(() => _selectedRegistryItem = null),
                ),
              ],
            ),
          ),
        ],

        if (_showSuggestions && (queryText.length >= 2 || _selectedCategory != 'Wszystkie')) ...[
          const SizedBox(height: 10),
          Container(
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.teal.shade100),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withAlpha(15),
                  blurRadius: 8,
                  offset: const Offset(0, 3),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  child: Row(
                    children: [
                      Icon(Icons.library_books, size: 14, color: Colors.teal.shade700),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          _selectedCategory != 'Wszystkie'
                              ? 'Baza leków · $_selectedCategory (${_suggestions.length}):'
                              : 'Podpowiedzi z rejestru (${_suggestions.length}):',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                            color: Colors.teal.shade800,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const Divider(height: 1),
                if (_suggestions.isEmpty)
                  Padding(
                    padding: const EdgeInsets.all(12),
                    child: Text(
                      'Brak leku w urzędowym spisie dla „$queryText”.',
                      style: TextStyle(
                        fontSize: 13,
                        color: Colors.grey.shade600,
                        fontStyle: FontStyle.italic,
                      ),
                    ),
                  )
                else
                  ..._suggestions.map((item) {
                    return ListTile(
                      dense: true,
                      title: Text(
                        item.name,
                        style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                      ),
                      subtitle: Text(
                        '${item.substance} • ${item.category} (${item.defaultDose} ${item.medicationType.shortUnit})',
                        style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                      ),
                      trailing: const Icon(Icons.arrow_forward_ios, size: 14, color: Colors.teal),
                      onTap: () => _selectMedicine(item),
                    );
                  }),
                if (queryText.isNotEmpty) ...[
                  const Divider(height: 1),
                  InkWell(
                    onTap: () => _useCustomMedicineName(queryText),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                      color: Colors.grey.shade50,
                      child: Row(
                        children: [
                          const Icon(Icons.add_circle_outline, size: 18, color: Colors.teal),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'Użyj „$queryText” jako własny lek',
                              style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                                color: Colors.teal,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildStep2Schedule() {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text(
          'Ile i kiedy przyjmować?',
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 6),
        Text(
          'Ustaw dawkę i godziny przypomnień dla „${_nameController.text.trim()}”.',
          style: TextStyle(fontSize: 14, color: Colors.grey.shade700),
        ),
        const SizedBox(height: 16),

        // Dynamiczne podsumowanie zdaniem
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Colors.teal.shade50,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: Colors.teal.shade200),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.summarize_outlined, color: Colors.teal.shade800, size: 20),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Podsumowanie planu',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: Colors.teal.shade800,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      _formatPolishSummary(),
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        color: Colors.teal.shade900,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 18),

        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              flex: 3,
              child: DropdownButtonFormField<MedicationType>(
                decoration: const InputDecoration(
                  labelText: 'Postać / jednostka *',
                  border: OutlineInputBorder(),
                ),
                value: _selectedType,
                items: MedicationRegistryService.unifiedDosageTypes.map((t) {
                  return DropdownMenuItem(value: t, child: Text(t.displayName));
                }).toList(),
                onChanged: (val) {
                  if (val != null) setState(() => _selectedType = val);
                },
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              flex: 2,
              child: TextFormField(
                controller: _doseAmountController,
                focusNode: _doseFocusNode,
                textInputAction: TextInputAction.next,
                onFieldSubmitted: (_) => _instructionsFocusNode.requestFocus(),
                onChanged: (_) => setState(() {
                  _doseError = null;
                }),
                decoration: InputDecoration(
                  labelText: 'Dawka *',
                  hintText: 'np. 1, 2, 0.5',
                  suffixText: _selectedType.shortUnit,
                  errorText: _doseError,
                  border: const OutlineInputBorder(),
                ),
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
              ),
            ),
          ],
        ),
        const SizedBox(height: 14),
        TextFormField(
          controller: _instructionsController,
          focusNode: _instructionsFocusNode,
          textInputAction: _isEditing ? TextInputAction.next : TextInputAction.done,
          onFieldSubmitted: (_) {
            if (_isEditing) _changeReasonFocusNode.requestFocus();
          },
          decoration: const InputDecoration(
            labelText: 'Zalecenia (opcjonalnie)',
            hintText: 'np. Po posiłku, popić szklanką wody',
            border: OutlineInputBorder(),
            prefixIcon: Icon(Icons.info_outline),
          ),
        ),
        const SizedBox(height: 20),

        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'Godziny dawkowania',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            TextButton.icon(
              style: TextButton.styleFrom(minimumSize: const Size(0, 44)),
              onPressed: _addTime,
              icon: const Icon(Icons.add_alarm),
              label: const Text('Dodaj godzinę'),
            ),
          ],
        ),
        if (!_timesConfirmed && !_isEditing) ...[
          Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: Colors.amber.shade50,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: Colors.amber.shade200),
            ),
            child: Row(
              children: [
                Icon(Icons.schedule, size: 17, color: Colors.amber.shade900),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'To proponowane godziny — sprawdź i potwierdź lub zmień je zgodnie z zaleceniem lekarza.',
                    style: TextStyle(fontSize: 12.5, color: Colors.amber.shade900),
                  ),
                ),
              ],
            ),
          ),
        ],
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: _selectedTimes.map((t) {
            final h = t.hour.toString().padLeft(2, '0');
            final m = t.minute.toString().padLeft(2, '0');
            return Chip(
              avatar: const Icon(Icons.access_time, size: 16, color: Colors.teal),
              label: Text('$h:$m', style: const TextStyle(fontWeight: FontWeight.bold)),
              deleteIcon: _selectedTimes.length > 1 ? const Icon(Icons.close, size: 16) : null,
              onDeleted: _selectedTimes.length > 1
                  ? () => setState(() {
                        _selectedTimes.remove(t);
                        _timesConfirmed = true;
                      })
                  : null,
            );
          }).toList(),
        ),
        if (_selectedTimes.length == 1) ...[
          const SizedBox(height: 6),
          Text(
            'Lek musi mieć co najmniej jedną godzinę przypomnienia. Aby ją zmienić, najpierw dodaj nową godzinę, potem usuń poprzednią.',
            style: TextStyle(fontSize: 12, color: Colors.grey.shade700, height: 1.35),
          ),
        ],
        const SizedBox(height: 20),

        const Text('Kiedy przyjmować?', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        SegmentedButton<ScheduleType>(
          segments: const [
            ButtonSegment(value: ScheduleType.daily, label: Text('Codziennie', style: TextStyle(fontSize: 12))),
            ButtonSegment(value: ScheduleType.specificDays, label: Text('Dni tyg.', style: TextStyle(fontSize: 12))),
            ButtonSegment(value: ScheduleType.dateRange, label: Text('Okres', style: TextStyle(fontSize: 12))),
          ],
          selected: {_selectedSchedule},
          onSelectionChanged: (sel) => setState(() {
            _selectedSchedule = sel.first;
            _dateError = _validateDateRange();
          }),
        ),
        if (_selectedSchedule == ScheduleType.specificDays) ...[
          const SizedBox(height: 10),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: const [
              MapEntry(1, 'Pn'),
              MapEntry(2, 'Wt'),
              MapEntry(3, 'Śr'),
              MapEntry(4, 'Cz'),
              MapEntry(5, 'Pt'),
              MapEntry(6, 'Sb'),
              MapEntry(7, 'Nd'),
            ].map((entry) {
              final selected = _selectedDays.contains(entry.key);
              return FilterChip(
                label: Text(entry.value, style: const TextStyle(fontWeight: FontWeight.bold)),
                selected: selected,
                selectedColor: Colors.teal.shade100,
                onSelected: (val) {
                  setState(() {
                    if (val) {
                      if (!_selectedDays.contains(entry.key)) {
                        _selectedDays.add(entry.key);
                        _selectedDays.sort();
                      }
                    } else if (_selectedDays.length > 1) {
                      _selectedDays.remove(entry.key);
                    }
                  });
                },
              );
            }).toList(),
          ),
        ],
        const SizedBox(height: 14),
        Text(
          _selectedSchedule == ScheduleType.dateRange
              ? 'Zakres dat kuracji (wymagana data końcowa)'
              : 'Zakres dat stosowania (opcjonalnie)',
          style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: InputDecorator(
                decoration: const InputDecoration(
                  labelText: 'Od daty',
                  border: OutlineInputBorder(),
                  contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: InkWell(
                        onTap: () async {
                          final picked = await showDatePicker(
                            context: context,
                            initialDate: _startDate ?? DateTime.now(),
                            firstDate: DateTime(2020),
                            lastDate: DateTime(2035),
                          );
                          if (picked != null) {
                            setState(() {
                              _startDate = DateTime(picked.year, picked.month, picked.day);
                              _dateError = _validateDateRange();
                            });
                          }
                        },
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child: Text(
                            _startDate != null
                                ? DatabaseService.formatLocalDate(_startDate!)
                                : 'Od dziś',
                            style: TextStyle(
                              fontSize: 12.5,
                              color: _startDate != null ? Colors.black87 : Colors.grey.shade600,
                            ),
                          ),
                        ),
                      ),
                    ),
                    if (_startDate != null)
                      IconButton(
                        icon: const Icon(Icons.close, size: 16),
                        tooltip: 'Wyczyść datę rozpoczęcia',
                        visualDensity: VisualDensity.compact,
                        onPressed: () => setState(() {
                          _startDate = null;
                          _dateError = _validateDateRange();
                        }),
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: InputDecorator(
                decoration: InputDecoration(
                  labelText: _selectedSchedule == ScheduleType.dateRange ? 'Do daty *' : 'Do daty',
                  border: const OutlineInputBorder(),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: InkWell(
                        onTap: () async {
                          final picked = await showDatePicker(
                            context: context,
                            initialDate: _endDate ?? (_startDate ?? DateTime.now()).add(const Duration(days: 7)),
                            firstDate: DateTime(2020),
                            lastDate: DateTime(2035),
                          );
                          if (picked != null) {
                            setState(() {
                              _endDate = DateTime(picked.year, picked.month, picked.day);
                              _dateError = _validateDateRange();
                            });
                          }
                        },
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child: Text(
                            _endDate != null
                                ? DatabaseService.formatLocalDate(_endDate!)
                                : 'Bez limitu',
                            style: TextStyle(
                              fontSize: 12.5,
                              color: _endDate != null ? Colors.black87 : Colors.grey.shade600,
                            ),
                          ),
                        ),
                      ),
                    ),
                    if (_endDate != null)
                      IconButton(
                        icon: const Icon(Icons.close, size: 16),
                        tooltip: 'Wyczyść datę zakończenia',
                        visualDensity: VisualDensity.compact,
                        onPressed: () => setState(() {
                          _endDate = null;
                          _dateError = _validateDateRange();
                        }),
                      ),
                  ],
                ),
              ),
            ),
          ],
        ),
        if (_dateError != null) ...[
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: Colors.red.shade50,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: Colors.red.shade200),
            ),
            child: Text(
              _dateError!,
              style: TextStyle(color: Colors.red.shade800, fontSize: 12.5, fontWeight: FontWeight.w600),
            ),
          ),
        ],
        if (_stepError != null) ...[
          const SizedBox(height: 8),
          Text(_stepError!, style: TextStyle(color: Colors.red.shade700, fontSize: 13, fontWeight: FontWeight.w600)),
        ],
        if (_isEditing) ...[
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.blue.shade50,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: Colors.blue.shade200),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(Icons.info_outline, size: 18, color: Colors.blue.shade900),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Zmiana godzin lub dni odświeży oczekujące i odroczone dawki od dziś. Przyjęte i pominięte dawki pozostaną w historii.',
                    style: TextStyle(fontSize: 13, color: Colors.blue.shade900, height: 1.35),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          TextFormField(
            controller: _changeReasonController,
            focusNode: _changeReasonFocusNode,
            textInputAction: TextInputAction.done,
            decoration: const InputDecoration(
              labelText: 'Powód zmiany dawki / schematu (opcjonalnie)',
              hintText: 'np. Zalecenie lekarza rodzinnego z dnia...',
              border: OutlineInputBorder(),
              prefixIcon: Icon(Icons.history_edu_outlined, color: Colors.teal),
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildStep3Stock() {
    final selectedTherapy = _therapies.cast<Therapy?>().firstWhere(
          (t) => t?.id == _selectedTherapyId,
          orElse: () => null,
        );

    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text(
          'Opcjonalnie: zapas i ważność',
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 6),
        Text(
          'Możesz pominąć ten krok albo wpisać liczbę sztuk w opakowaniu, aby aplikacja ostrzegła, gdy lek będzie się kończyć.',
          style: TextStyle(fontSize: 14, color: Colors.grey.shade700, height: 1.4),
        ),
        const SizedBox(height: 18),

        TextFormField(
          controller: _packageSizeController,
          textInputAction: TextInputAction.done,
          onChanged: (_) => setState(() => _stockError = _validateStockField(_packageSizeController.text)),
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(
            labelText: _isEditing
                ? 'Stan apteczki (${_selectedType.shortUnit})'
                : 'Ile masz w opakowaniu? (${_selectedType.shortUnit})',
            hintText: 'np. 30 (zostaw puste, jeśli nie chcesz śledzić)',
            errorText: _stockError,
            border: const OutlineInputBorder(),
            prefixIcon: const Icon(Icons.inventory_2_outlined),
          ),
        ),
        const SizedBox(height: 14),

        InputDecorator(
          decoration: const InputDecoration(
            labelText: 'Data ważności (opcjonalnie)',
            border: OutlineInputBorder(),
            contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          ),
          child: Row(
            children: [
              const Icon(Icons.event_outlined, size: 20, color: Colors.teal),
              const SizedBox(width: 10),
              Expanded(
                child: InkWell(
                  onTap: () async {
                    final picked = await showDatePicker(
                      context: context,
                      initialDate: _expiryDate ?? DateTime.now().add(const Duration(days: 180)),
                      firstDate: DateTime(2020),
                      lastDate: DateTime(2035),
                    );
                    if (picked != null) setState(() => _expiryDate = picked);
                  },
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    child: Text(
                      _expiryDate != null
                          ? '${_expiryDate!.day.toString().padLeft(2, '0')}.${_expiryDate!.month.toString().padLeft(2, '0')}.${_expiryDate!.year}'
                          : 'Nie ustawiono — dotknij, aby wybrać',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: _expiryDate != null ? FontWeight.w600 : FontWeight.normal,
                        color: _expiryDate != null ? Colors.black87 : Colors.grey.shade600,
                      ),
                    ),
                  ),
                ),
              ),
              if (_expiryDate != null)
                TextButton.icon(
                  style: TextButton.styleFrom(
                    foregroundColor: Colors.red.shade700,
                    minimumSize: const Size(0, 44),
                  ),
                  icon: const Icon(Icons.clear, size: 17),
                  label: const Text('Wyczyść'),
                  onPressed: () => setState(() => _expiryDate = null),
                ),
            ],
          ),
        ),
        const SizedBox(height: 22),

        // Karta końcowego podsumowania przed zapisem
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: Colors.teal.shade200),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.check_circle_outline, color: Colors.teal.shade700, size: 20),
                  const SizedBox(width: 8),
                  const Text(
                    'Gotowe do zapisania',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                _nameController.text.trim(),
                style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 4),
              Text(
                _formatPolishSummary(),
                style: TextStyle(fontSize: 14, color: Colors.teal.shade900, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 4),
              Text(
                'Terapia: ${selectedTherapy?.name ?? "Moje leki"} (${selectedTherapy?.profileName ?? "Mój profil"})',
                style: TextStyle(fontSize: 13, color: Colors.grey.shade700),
              ),
              if (_instructionsController.text.trim().isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  'Zalecenia: ${_instructionsController.text.trim()}',
                  style: TextStyle(fontSize: 13, color: Colors.grey.shade700),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: _allowPopWithoutConfirm,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        final shouldLeave = await _confirmDiscardIfDirty();
        if (shouldLeave && mounted) {
          setState(() => _allowPopWithoutConfirm = true);
          Navigator.pop(context);
        }
      },
      child: Scaffold(
        backgroundColor: const Color(0xFFF8FAFC),
        appBar: AppBar(
          title: Text(_isEditing ? 'Edytuj lek' : 'Dodaj lek'),
        ),
        body: Column(
          children: [
            _buildStepHeader(),
            Expanded(
              child: IndexedStack(
                index: _currentStep,
                children: [
                  _buildStep1Medicine(),
                  _buildStep2Schedule(),
                  _buildStep3Stock(),
                ],
              ),
            ),
            SafeArea(
              top: false,
              child: Container(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 14),
                decoration: BoxDecoration(
                  color: Colors.white,
                  border: Border(top: BorderSide(color: Colors.grey.shade200)),
                ),
                child: Row(
                  children: [
                    if (_currentStep > 0) ...[
                      OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(0, 50),
                          padding: const EdgeInsets.symmetric(horizontal: 18),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        onPressed: _goBack,
                        child: const Text('Wstecz', style: TextStyle(fontWeight: FontWeight.bold)),
                      ),
                      const SizedBox(width: 10),
                    ],
                    Expanded(
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.teal.shade700,
                          foregroundColor: Colors.white,
                          minimumSize: const Size(0, 50),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        onPressed: _currentStep < 2 ? _goNext : _save,
                        child: Text(
                          _currentStep < 2
                              ? 'Dalej'
                              : (_isEditing ? 'Zapisz zmiany' : 'Zapisz lek'),
                          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
