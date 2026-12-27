import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:share_plus/share_plus.dart';
import '../models/medication.dart';
import '../models/therapy.dart';
import '../models/user_profile.dart';
import '../services/database_service.dart';
import '../services/notification_service.dart';
import '../widgets/profile_manager_sheet.dart';
import '../widgets/therapy_pdf_report_sheet.dart';
import 'add_medication_screen.dart';

class CabinetScreen extends StatefulWidget {
  const CabinetScreen({super.key});

  @override
  State<CabinetScreen> createState() => _CabinetScreenState();
}

class _CabinetScreenState extends State<CabinetScreen> {
  List<Medication> _medications = [];
  List<Therapy> _therapies = [];
  List<UserProfile> _profiles = [];
  String? _selectedProfile;
  bool _isLoading = true;
  bool _showAlertsOnly = false;
  bool _showAllProfilesInCabinet = false;
  int _lowStockPercent = 15;

  @override
  void initState() {
    super.initState();
    _selectedProfile = DatabaseService.instance.selectedProfileNotifier.value;
    DatabaseService.instance.dataVersion.addListener(_onDatabaseChanged);
    DatabaseService.instance.selectedProfileNotifier.addListener(_onSelectedProfileChanged);
    _loadData();
  }

  @override
  void dispose() {
    DatabaseService.instance.dataVersion.removeListener(_onDatabaseChanged);
    DatabaseService.instance.selectedProfileNotifier.removeListener(_onSelectedProfileChanged);
    super.dispose();
  }

  void _onDatabaseChanged() {
    if (mounted) _loadData();
  }

  void _onSelectedProfileChanged() {
    if (!mounted) return;
    setState(() {
      _selectedProfile = DatabaseService.instance.selectedProfileNotifier.value;
      _showAllProfilesInCabinet = false;
    });
  }

  Future<void> _loadData() async {
    if (!mounted) return;
    setState(() => _isLoading = true);
    final meds = await DatabaseService.instance.getAllMedications();
    final therapies = await DatabaseService.instance.getTherapies();
    final profiles = await DatabaseService.instance.getProfiles();
    final pct = await DatabaseService.instance.getLowStockAlertPercent();
    if (mounted) {
      setState(() {
        _medications = meds;
        _therapies = therapies;
        _profiles = profiles;
        _lowStockPercent = pct;
        _isLoading = false;
      });
      _checkAndSendOneShotCabinetAlerts(meds);
    }
  }

  /// Wysyła jednorazowe (niecodzienne) powiadomienia o niskim stanie i kończącej się ważności
  Future<void> _checkAndSendOneShotCabinetAlerts(List<Medication> meds) async {
    for (final med in meds) {
      final daysLeft = _daysUntilExpiry(med);
      if (daysLeft != null && daysLeft < 0) {
        final key = 'expired_${med.id}_${DatabaseService.formatLocalDate(med.expiryDate!)}';
        if (await DatabaseService.instance.shouldSendCabinetAlert(key)) {
          await DatabaseService.instance.markCabinetAlertSent(key);
          await NotificationService.instance.showCabinetAlertNotification(
            id: key.hashCode & 0x7fffffff,
            title: 'Przeterminowany lek: ${med.name}',
            body: 'Nie przyjmuj po terminie — skonsultuj wymianę w aptece.',
          );
        }
      } else if (daysLeft != null && daysLeft <= 30) {
        final key = 'expiring_${med.id}_${DatabaseService.formatLocalDate(med.expiryDate!)}';
        if (await DatabaseService.instance.shouldSendCabinetAlert(key)) {
          await DatabaseService.instance.markCabinetAlertSent(key);
          await NotificationService.instance.showCabinetAlertNotification(
            id: key.hashCode & 0x7fffffff,
            title: 'Zbliża się termin ważności: ${med.name}',
            body: daysLeft == 0
                ? 'Termin ważności upływa dzisiaj.'
                : 'Zostało $daysLeft dni do końca ważności.',
          );
        }
      } else if (_isLowStock(med)) {
        final pkgKey = (med.packageSize ?? 0).toStringAsFixed(0);
        final key = 'low_${med.id}_${pkgKey}_$_lowStockPercent';
        if (await DatabaseService.instance.shouldSendCabinetAlert(key)) {
          await DatabaseService.instance.markCabinetAlertSent(key);
          final daysEst = DatabaseService.instance.estimateStockDaysRemaining(med);
          final estText = daysEst != null ? ' (wystarczy na ok. $daysEst dni)' : '';
          await NotificationService.instance.showCabinetAlertNotification(
            id: key.hashCode & 0x7fffffff,
            title: 'Kończy się zapas: ${med.name}',
            body: 'W apteczce zostało mało leku$estText. Pamiętaj o uzupełnieniu.',
          );
        }
      }
    }
  }

  bool _isLowStock(Medication med) {
    if (med.stockQuantity == null) return false;
    final pkg = med.packageSize;
    if (pkg != null && pkg > 0) {
      final threshold = (pkg * (_lowStockPercent / 100.0)).clamp(1.0, pkg);
      return med.stockQuantity! <= threshold;
    }
    return med.stockQuantity! <= med.lowStockThreshold;
  }

  int? _daysUntilExpiry(Medication med) {
    if (med.expiryDate == null) return null;
    final now = DateTime.now();
    final todayDate = DateTime(now.year, now.month, now.day);
    final expiryDay = DateTime(med.expiryDate!.year, med.expiryDate!.month, med.expiryDate!.day);
    return expiryDay.difference(todayDate).inDays;
  }

  bool _hasAlert(Medication med) {
    if (_isLowStock(med)) return true;
    final days = _daysUntilExpiry(med);
    if (days != null && days <= 30) return true;
    return false;
  }

  String _formatQty(double v) => v == v.roundToDouble() ? v.toInt().toString() : v.toStringAsFixed(1);

  Future<void> _showLowStockThresholdDialog() async {
    int selected = _lowStockPercent;
    final saved = await showDialog<int>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text(
            'Próg niskiego zapasu',
            style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Ostrzegaj w apteczce, gdy w opakowaniu zostanie mniej niż:',
                style: TextStyle(fontSize: 13.5, height: 1.4),
              ),
              const SizedBox(height: 12),
              Center(
                child: Text(
                  '$selected% opakowania',
                  style: TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    color: Colors.teal.shade800,
                  ),
                ),
              ),
              Slider(
                value: selected.toDouble(),
                min: 5,
                max: 50,
                divisions: 9,
                activeColor: Colors.teal.shade700,
                label: '$selected%',
                onChanged: (v) => setDialogState(() => selected = v.round()),
              ),
              Wrap(
                spacing: 6,
                children: [10, 15, 20, 30].map((preset) {
                  return ChoiceChip(
                    label: Text('$preset%'),
                    selected: selected == preset,
                    selectedColor: Colors.teal.shade100,
                    onSelected: (_) => setDialogState(() => selected = preset),
                  );
                }).toList(),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Anuluj')),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.teal.shade700,
                foregroundColor: Colors.white,
              ),
              onPressed: () => Navigator.pop(ctx, selected),
              child: const Text('Zapisz próg'),
            ),
          ],
        ),
      ),
    );
    if (saved != null) {
      await DatabaseService.instance.setLowStockAlertPercent(saved);
      if (mounted) _loadData();
    }
  }

  /// Potwierdzenie przed „+ Opakowanie” (pokazuje dodawaną ilość, nowy stan i opcjonalną datę ważności) + Cofnij
  Future<void> _refillPackage(Medication med) async {
    final pkgSize = med.packageSize ?? 30.0;
    final previousStock = med.stockQuantity ?? 0.0;
    final nextStock = previousStock + pkgSize;
    final previousExpiry = med.expiryDate;
    DateTime? nextExpiry = med.expiryDate;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text(
            'Dodać opakowanie: ${med.name}?',
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.teal.shade50,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: Colors.teal.shade200),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Dodasz: +${_formatQty(pkgSize)} ${med.type.shortUnit}',
                      style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Colors.teal.shade900),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Nowy stan: ${_formatQty(previousStock)} → ${_formatQty(nextStock)} ${med.type.shortUnit}',
                      style: TextStyle(fontSize: 13.5, color: Colors.teal.shade800),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              const Text(
                'Data ważności nowego opakowania (opcjonalnie):',
                style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 6),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      icon: const Icon(Icons.calendar_today, size: 16),
                      label: Text(
                        nextExpiry != null
                            ? DateFormat('dd.MM.yyyy').format(nextExpiry!)
                            : 'Ustaw termin',
                        style: const TextStyle(fontSize: 12.5),
                      ),
                      onPressed: () async {
                        final picked = await showDatePicker(
                          context: ctx,
                          initialDate: nextExpiry ?? DateTime.now().add(const Duration(days: 365)),
                          firstDate: DateTime(2020),
                          lastDate: DateTime(2035),
                        );
                        if (picked != null) {
                          setDialogState(() => nextExpiry = picked);
                        }
                      },
                    ),
                  ),
                  if (nextExpiry != null)
                    IconButton(
                      icon: const Icon(Icons.clear, size: 18),
                      tooltip: 'Wyczyść datę',
                      onPressed: () => setDialogState(() => nextExpiry = null),
                    ),
                ],
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Anuluj')),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.teal.shade700,
                foregroundColor: Colors.white,
              ),
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Dodaj opakowanie'),
            ),
          ],
        ),
      ),
    );

    if (confirmed != true) return;

    await DatabaseService.instance.updateMedicationStock(
      med.id,
      nextStock,
      expiryDate: nextExpiry,
      clearExpiryDate: nextExpiry == null && previousExpiry != null,
    );
    await _loadData();
    if (mounted) {
      final messenger = ScaffoldMessenger.of(context);
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            'Dodano opakowanie (+${_formatQty(pkgSize)} ${med.type.shortUnit}) dla „${med.name}”. Nowy stan: ${_formatQty(nextStock)}.',
          ),
          backgroundColor: Colors.teal.shade900,
          duration: const Duration(seconds: 6),
          action: SnackBarAction(
            label: 'Cofnij',
            textColor: Colors.amber.shade200,
            onPressed: () async {
              await DatabaseService.instance.updateMedicationStock(
                med.id,
                previousStock,
                expiryDate: previousExpiry,
                clearExpiryDate: previousExpiry == null,
              );
              if (mounted) _loadData();
            },
          ),
        ),
      );
    }
  }

  Future<void> _showEditStockDialog(Medication med) async {
    final stockCtrl = TextEditingController(
      text: _formatQty(med.stockQuantity ?? med.packageSize ?? 30),
    );
    DateTime? selectedExpiry = med.expiryDate;
    String? validationError;

    final saved = await showDialog<double>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text('Stan: ${med.name}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: stockCtrl,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                onChanged: (_) {
                  if (validationError != null) setDialogState(() => validationError = null);
                },
                decoration: InputDecoration(
                  labelText: 'Pozostała ilość (${med.type.shortUnit})',
                  errorText: validationError,
                  border: const OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      icon: const Icon(Icons.calendar_today, size: 16),
                      label: Text(
                        selectedExpiry != null
                            ? 'Ważność: ${DateFormat('dd.MM.yyyy').format(selectedExpiry!)}'
                            : 'Ustaw termin ważności',
                        style: const TextStyle(fontSize: 12.5),
                      ),
                      onPressed: () async {
                        final picked = await showDatePicker(
                          context: ctx,
                          initialDate: selectedExpiry ?? DateTime.now().add(const Duration(days: 180)),
                          firstDate: DateTime(2020),
                          lastDate: DateTime(2035),
                        );
                        if (picked != null) {
                          setDialogState(() => selectedExpiry = picked);
                        }
                      },
                    ),
                  ),
                  if (selectedExpiry != null)
                    IconButton(
                      icon: const Icon(Icons.clear, size: 18),
                      tooltip: 'Wyczyść datę ważności',
                      onPressed: () => setDialogState(() => selectedExpiry = null),
                    ),
                ],
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Anuluj')),
            ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: Colors.teal, foregroundColor: Colors.white),
              onPressed: () {
                final cleaned = stockCtrl.text.trim().replaceAll(',', '.');
                final parsed = double.tryParse(cleaned);
                if (cleaned.isEmpty || parsed == null) {
                  setDialogState(() => validationError = 'Wpisz poprawną liczbę (np. 14 lub 7.5).');
                  return;
                }
                if (parsed < 0) {
                  setDialogState(() => validationError = 'Stan nie może być ujemny.');
                  return;
                }
                if (parsed > 10000) {
                  setDialogState(() => validationError = 'Wartość jest zbyt duża (maks. 10 000).');
                  return;
                }
                Navigator.pop(ctx, parsed);
              },
              child: const Text('Zapisz'),
            ),
          ],
        ),
      ),
    );

    if (saved != null) {
      await DatabaseService.instance.updateMedicationStock(
        med.id,
        saved,
        expiryDate: selectedExpiry,
        clearExpiryDate: selectedExpiry == null,
      );
      _loadData();
    }
  }

  Future<void> _archiveExpiredMedication(Medication med) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text(
          'Wstrzymać przeterminowany lek?',
          style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
        ),
        content: Text(
          'Lek „${med.name}” zostanie przeniesiony do archiwum i przestanie pojawiać się w codziennych przypomnieniach. '
          'Cała dotychczasowa historia dawek pozostanie dostępna dla lekarza.',
          style: const TextStyle(fontSize: 14, height: 1.4),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Anuluj')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.red.shade700,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Przenieś do archiwum'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    await DatabaseService.instance.archiveMedication(med.id);
    if (!mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    messenger.hideCurrentSnackBar();
    messenger.showSnackBar(
      SnackBar(
        content: Text('Lek „${med.name}” przeniesiony do archiwum.'),
        backgroundColor: Colors.teal.shade900,
        duration: const Duration(seconds: 6),
        action: SnackBarAction(
          label: 'Cofnij',
          textColor: Colors.amber.shade200,
          onPressed: () async {
            await DatabaseService.instance.restoreMedication(med.id);
            if (mounted) _loadData();
          },
        ),
      ),
    );
    _loadData();
  }

  String _buildDoctorReportText(DoctorReportSummary report) {
    final buf = StringBuffer();
    buf.writeln('RAPORT LEKOWY MEDPLANER');
    buf.writeln('Zakres dat: ${report.startDate} – ${report.endDate} (${report.days} dni)');
    buf.writeln('Osoba: ${report.profileName ?? "Wszystkie osoby"}');
    buf.writeln(
      'Przyjęte dawki łącznie: ${report.overallPercentage}% (${report.totalTaken}/${report.totalScheduled} dawek)',
    );
    buf.writeln('');
    if (report.items.isEmpty) {
      buf.writeln('Brak zarejestrowanych leków dla wybranego zakresu.');
    } else {
      buf.writeln('LEKI I REALIZACJA:');
      for (final item in report.items) {
        final pctStr = item.adherencePercentage != null ? '${item.adherencePercentage}%' : 'brak zaplanowanych';
        buf.writeln(
          '• ${item.medication.name} (${item.medication.formatDose()}) — ${item.therapyName} [${item.profileName}]',
        );
        buf.writeln(
          '  Przyjęte dawki: $pctStr (${item.takenCount}/${item.scheduledCount} przyjętych, pominiętych: ${item.skippedCount})',
        );
        if (item.medication.times.isNotEmpty) {
          buf.writeln('  Godziny: ${item.medication.times.join(", ")}');
        }
        final instr = item.medication.instructions?.trim();
        if (instr != null && instr.isNotEmpty) {
          buf.writeln('  Zalecenia: $instr');
        }
      }
    }
    return buf.toString().trim();
  }

  Future<void> _openDoctorReportSheet() async {
    int reportDays = 7;
    String? reportProfile = _showAllProfilesInCabinet ? null : _selectedProfile;
    Future<DoctorReportSummary> reportFuture = DatabaseService.instance.getDoctorReportData(
      days: reportDays,
      profileName: reportProfile,
    );

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          void refreshReport(int nextDays, String? nextProfile) {
            setSheetState(() {
              reportDays = nextDays;
              reportProfile = nextProfile;
              reportFuture = DatabaseService.instance.getDoctorReportData(
                days: nextDays,
                profileName: nextProfile,
              );
            });
          }

          return SafeArea(
            child: ConstrainedBox(
              constraints: BoxConstraints(
                maxHeight: MediaQuery.of(ctx).size.height * 0.88,
              ),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 14, 20, 16),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Center(
                      child: Container(
                        width: 40,
                        height: 4,
                        decoration: BoxDecoration(
                          color: Colors.grey.shade300,
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: Colors.teal.shade50,
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Icon(Icons.assignment_outlined, color: Colors.teal.shade700, size: 20),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'Raport lekowy dla lekarza',
                                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                              ),
                              Text(
                                'Zestawienie przyjmowanych leków i przyjętych dawek',
                                style: TextStyle(fontSize: 13, color: Colors.grey.shade700),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.close),
                          onPressed: () => Navigator.pop(ctx),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    SizedBox(
                      width: double.infinity,
                      child: OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.teal.shade800,
                          side: BorderSide(color: Colors.teal.shade300),
                          minimumSize: const Size(0, 44),
                        ),
                        icon: const Icon(Icons.picture_as_pdf_outlined, size: 18),
                        label: const Text('Otwórz pełny raport PDF'),
                        onPressed: () {
                          Navigator.pop(ctx);
                          TherapyPdfReportSheet.show(
                            context,
                            initialProfileName: reportProfile,
                          );
                        },
                      ),
                    ),
                    const SizedBox(height: 12),
                    if (_selectedProfile != null) ...[
                      Wrap(
                        spacing: 8,
                        children: [
                          ChoiceChip(
                            label: Text('Osoba: $_selectedProfile', style: const TextStyle(fontSize: 13)),
                            selected: reportProfile == _selectedProfile,
                            selectedColor: Colors.teal.shade100,
                            onSelected: (_) => refreshReport(reportDays, _selectedProfile),
                          ),
                          ChoiceChip(
                            label: const Text('Wszystkie osoby', style: TextStyle(fontSize: 13)),
                            selected: reportProfile == null,
                            selectedColor: Colors.teal.shade100,
                            onSelected: (_) => refreshReport(reportDays, null),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                    ],
                    Row(
                      children: [7, 14, 30].map((d) {
                        final selected = reportDays == d;
                        return Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: ChoiceChip(
                            label: Text('$d dni', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                            selected: selected,
                            selectedColor: Colors.teal.shade700,
                            labelStyle: TextStyle(
                              color: selected ? Colors.white : Colors.black87,
                            ),
                            onSelected: (_) => refreshReport(d, reportProfile),
                          ),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 12),
                    Expanded(
                      child: FutureBuilder<DoctorReportSummary>(
                        future: reportFuture,
                        builder: (context, snapshot) {
                          if (snapshot.connectionState == ConnectionState.waiting) {
                            return const Center(child: CircularProgressIndicator());
                          }
                          if (snapshot.hasError || !snapshot.hasData) {
                            return Center(
                              child: Text(
                                'Nie udało się wygenerować raportu: ${snapshot.error ?? ""}',
                                style: const TextStyle(color: Colors.red),
                              ),
                            );
                          }
                          final summary = snapshot.data!;
                          final reportText = _buildDoctorReportText(summary);

                          return Column(
                            children: [
                              Container(
                                width: double.infinity,
                                padding: const EdgeInsets.all(14),
                                decoration: BoxDecoration(
                                  color: Colors.teal.shade50,
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(color: Colors.teal.shade200),
                                ),
                                child: Row(
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            'Okres: ${summary.startDate} – ${summary.endDate}',
                                            style: TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w600,
                                              color: Colors.teal.shade800,
                                            ),
                                          ),
                                          const SizedBox(height: 3),
                                          Text(
                                            'Przyjęto ${summary.totalTaken} z ${summary.totalScheduled} zaplanowanych dawek',
                                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                                          ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                      decoration: BoxDecoration(
                                        color: Colors.teal.shade700,
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: Text(
                                        '${summary.overallPercentage}%',
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontWeight: FontWeight.bold,
                                          fontSize: 15,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 12),
                              Expanded(
                                child: summary.items.isEmpty
                                    ? const Center(
                                        child: Text(
                                          'Brak leków przypisanych do wybranego profilu.',
                                          style: TextStyle(color: Colors.grey),
                                        ),
                                      )
                                    : ListView.separated(
                                        itemCount: summary.items.length,
                                        separatorBuilder: (_, __) => const SizedBox(height: 8),
                                        itemBuilder: (_, idx) {
                                          final item = summary.items[idx];
                                          final pct = item.adherencePercentage;
                                          final ratio = item.scheduledCount > 0
                                              ? (item.takenCount / item.scheduledCount).clamp(0.0, 1.0)
                                              : 0.0;
                                          final Color badgeColor = pct == null
                                              ? Colors.grey
                                              : (pct >= 80
                                                  ? Colors.teal.shade700
                                                  : (pct >= 50 ? Colors.amber.shade800 : Colors.red.shade700));

                                          return Container(
                                            padding: const EdgeInsets.all(12),
                                            decoration: BoxDecoration(
                                              color: Colors.grey.shade50,
                                              borderRadius: BorderRadius.circular(12),
                                              border: Border.all(color: Colors.grey.shade200),
                                            ),
                                            child: Column(
                                              crossAxisAlignment: CrossAxisAlignment.start,
                                              children: [
                                                Row(
                                                  children: [
                                                    Expanded(
                                                      child: Text(
                                                        '${item.medication.name} • ${item.medication.formatDose()}',
                                                        style: const TextStyle(
                                                          fontSize: 14,
                                                          fontWeight: FontWeight.bold,
                                                        ),
                                                      ),
                                                    ),
                                                    Text(
                                                      pct != null ? '$pct%' : '—',
                                                      style: TextStyle(
                                                        fontSize: 13,
                                                        fontWeight: FontWeight.bold,
                                                        color: badgeColor,
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                                const SizedBox(height: 2),
                                                Text(
                                                  '${item.therapyName} · ${item.profileName} · godz. ${item.medication.times.join(", ")}',
                                                  style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
                                                ),
                                                if (item.medication.instructions?.trim().isNotEmpty == true) ...[
                                                  const SizedBox(height: 3),
                                                  Text(
                                                    'Zalecenia: ${item.medication.instructions!.trim()}',
                                                    style: TextStyle(fontSize: 11, color: Colors.teal.shade800),
                                                  ),
                                                ],
                                                const SizedBox(height: 8),
                                                Row(
                                                  children: [
                                                    Expanded(
                                                      child: ClipRRect(
                                                        borderRadius: BorderRadius.circular(4),
                                                        child: LinearProgressIndicator(
                                                          value: ratio,
                                                          minHeight: 6,
                                                          backgroundColor: Colors.grey.shade200,
                                                          color: badgeColor,
                                                        ),
                                                      ),
                                                    ),
                                                    const SizedBox(width: 10),
                                                    Text(
                                                      '${item.takenCount}/${item.scheduledCount}',
                                                      style: const TextStyle(
                                                        fontSize: 11,
                                                        fontWeight: FontWeight.bold,
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ],
                                            ),
                                          );
                                        },
                                      ),
                              ),
                              const SizedBox(height: 12),
                              Row(
                                children: [
                                  Expanded(
                                    child: OutlinedButton.icon(
                                      style: OutlinedButton.styleFrom(
                                        foregroundColor: Colors.teal.shade800,
                                        side: BorderSide(color: Colors.teal.shade300),
                                        padding: const EdgeInsets.symmetric(vertical: 12),
                                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                                      ),
                                      icon: const Icon(Icons.copy, size: 17),
                                      label: const Text('Kopiuj raport', style: TextStyle(fontWeight: FontWeight.bold)),
                                      onPressed: () async {
                                        await Clipboard.setData(ClipboardData(text: reportText));
                                        if (ctx.mounted) {
                                          ScaffoldMessenger.of(ctx).showSnackBar(
                                            const SnackBar(
                                              content: Text('Skopiowano raport lekowy do schowka.'),
                                              backgroundColor: Colors.teal,
                                            ),
                                          );
                                        }
                                      },
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: ElevatedButton.icon(
                                      style: ElevatedButton.styleFrom(
                                        backgroundColor: Colors.teal.shade700,
                                        foregroundColor: Colors.white,
                                        padding: const EdgeInsets.symmetric(vertical: 12),
                                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                                      ),
                                      icon: const Icon(Icons.share_outlined, size: 17),
                                      label: const Text('Udostępnij', style: TextStyle(fontWeight: FontWeight.bold)),
                                      onPressed: () async {
                                        await SharePlus.instance.share(
                                          ShareParams(
                                            text: reportText,
                                            subject: 'Raport lekowy MedPlaner (${summary.days} dni)',
                                          ),
                                        );
                                      },
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          );
                        },
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final String? effectiveProfile = _showAllProfilesInCabinet ? null : _selectedProfile;
    final profileMeds = effectiveProfile == null
        ? _medications
        : _medications.where((med) {
            final therapy = _therapies.cast<Therapy?>().firstWhere(
                  (t) => t?.id == med.therapyId,
                  orElse: () => null,
                );
            return (therapy?.profileName ?? 'Mój profil') == effectiveProfile;
          }).toList();

    final alertCount = profileMeds.where(_hasAlert).length;
    final displayed = _showAlertsOnly ? profileMeds.where(_hasAlert).toList() : profileMeds;

    return Scaffold(
      backgroundColor: const Color(0xFFF4F7F7),
      appBar: AppBar(
        title: const Text('Domowa Apteczka', style: TextStyle(fontWeight: FontWeight.bold)),
        actions: [
          TextButton.icon(
            style: TextButton.styleFrom(
              minimumSize: const Size(0, 48),
              foregroundColor: Colors.teal.shade800,
            ),
            icon: const Icon(Icons.assignment_outlined, size: 18),
            label: const Text(
              'Raport',
              style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
            ),
            onPressed: _openDoctorReportSheet,
          ),
          IconButton(
            icon: const Icon(Icons.tune, color: Colors.teal),
            tooltip: 'Próg niskiego zapasu ($_lowStockPercent%)',
            onPressed: _showLowStockThresholdDialog,
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                if (_profiles.length > 1)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                    child: ProfileFilterBar(
                      profiles: _profiles,
                      selectedProfile: _selectedProfile,
                      onSelected: (name) => DatabaseService.instance.setSelectedProfile(name),
                      onManagePressed: () => ProfileManagerSheet.show(
                        context,
                        onProfileCreated: (newName) => DatabaseService.instance.setSelectedProfile(newName),
                      ),
                    ),
                  ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 6, 16, 2),
                  child: Row(
                    children: [
                      FilterChip(
                        label: Text(
                          'Alerty ($alertCount)',
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                        ),
                        selected: _showAlertsOnly,
                        selectedColor: Colors.amber.shade100,
                        onSelected: (v) => setState(() => _showAlertsOnly = v),
                      ),
                      const SizedBox(width: 8),
                      ActionChip(
                        avatar: Icon(Icons.percent, size: 14, color: Colors.teal.shade800),
                        label: Text(
                          'Próg: $_lowStockPercent%',
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                        ),
                        onPressed: _showLowStockThresholdDialog,
                      ),
                      if (_selectedProfile != null && _profiles.length > 1) ...[
                        const Spacer(),
                        TextButton(
                          style: TextButton.styleFrom(
                            minimumSize: const Size(0, 40),
                            padding: const EdgeInsets.symmetric(horizontal: 8),
                          ),
                          onPressed: () => setState(() => _showAllProfilesInCabinet = !_showAllProfilesInCabinet),
                          child: Text(
                            _showAllProfilesInCabinet ? 'Tylko $_selectedProfile' : 'Wszyscy',
                            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.bold, color: Colors.teal.shade800),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                Expanded(
                  child: displayed.isEmpty
                      ? Center(
                          child: Padding(
                            padding: const EdgeInsets.all(24),
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(Icons.inventory_2_outlined, size: 60, color: Colors.teal.shade300),
                                const SizedBox(height: 12),
                                Text(
                                  _showAlertsOnly ? 'Brak alertów w apteczce' : 'Apteczka jest pusta',
                                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  _showAlertsOnly
                                      ? 'Wszystkie Twoje leki mają wystarczający zapas (powyżej $_lowStockPercent%) i ważny termin.'
                                      : 'Dodaj leki z podanym rozmiarem opakowania, aby śledzić zapas i terminy ważności.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(color: Colors.grey.shade700, fontSize: 14, height: 1.4),
                                ),
                                if (!_showAlertsOnly) ...[
                                  const SizedBox(height: 18),
                                  ElevatedButton.icon(
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: const Color(0xFF0F766E),
                                      foregroundColor: Colors.white,
                                      minimumSize: const Size(0, 48),
                                      padding: const EdgeInsets.symmetric(horizontal: 22),
                                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                                    ),
                                    icon: const Icon(Icons.add),
                                    label: const Text('Dodaj lek', style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
                                    onPressed: () async {
                                      await Navigator.push(
                                        context,
                                        MaterialPageRoute(builder: (_) => const AddMedicationScreen()),
                                      );
                                      _loadData();
                                    },
                                  ),
                                ],
                              ],
                            ),
                          ),
                        )
                      : ListView.builder(
                          padding: const EdgeInsets.all(16),
                          itemCount: displayed.length,
                          itemBuilder: (ctx, idx) {
                            final med = displayed[idx];
                            final therapy = _therapies.cast<Therapy?>().firstWhere(
                                  (t) => t?.id == med.therapyId,
                                  orElse: () => null,
                                );
                            final pkg = med.packageSize ?? (med.stockQuantity ?? 30.0);
                            final stock = med.stockQuantity;
                            final ratio = (stock != null && pkg > 0) ? (stock / pkg).clamp(0.0, 1.0) : 1.0;
                            final estimatedDays = DatabaseService.instance.estimateStockDaysRemaining(med);

                            final daysLeft = _daysUntilExpiry(med);
                            final isExpired = daysLeft != null && daysLeft < 0;
                            final isExpiringSoon = daysLeft != null && daysLeft >= 0 && daysLeft <= 30;
                            final isLow = _isLowStock(med);
                            final alertActive = isExpired || isExpiringSoon || isLow;

                            return Container(
                              margin: const EdgeInsets.only(bottom: 12),
                              padding: const EdgeInsets.all(16),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(
                                  color: isExpired
                                      ? Colors.red.shade300
                                      : (alertActive ? Colors.amber.shade300 : Colors.grey.shade200),
                                ),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          '${therapy?.name ?? "Terapia"} · ${therapy?.profileName ?? "Mój profil"}',
                                          style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Colors.grey.shade700),
                                        ),
                                      ),
                                      if (isExpired)
                                        Text('Przeterminowany', style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: Colors.red.shade800))
                                      else if (isExpiringSoon)
                                        Text(
                                          daysLeft == 0 ? 'Wygasa dzisiaj!' : 'Wygasa za $daysLeft d',
                                          style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: Colors.orange.shade900),
                                        )
                                      else if (isLow)
                                        Text('Kończy się zapas', style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: Colors.orange.shade900)),
                                    ],
                                  ),
                                  const SizedBox(height: 4),
                                  Text(med.name, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                                  if (isExpired) ...[
                                    const SizedBox(height: 10),
                                    Container(
                                      padding: const EdgeInsets.all(12),
                                      decoration: BoxDecoration(
                                        color: Colors.red.shade50,
                                        borderRadius: BorderRadius.circular(12),
                                        border: Border.all(color: Colors.red.shade200),
                                      ),
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Row(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Icon(Icons.error_outline, color: Colors.red.shade800, size: 19),
                                              const SizedBox(width: 8),
                                              Expanded(
                                                child: Text(
                                                  'Nie przyjmuj po terminie — skonsultuj wymianę w aptece.',
                                                  style: TextStyle(
                                                    fontSize: 13,
                                                    fontWeight: FontWeight.w700,
                                                    color: Colors.red.shade900,
                                                    height: 1.35,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                          const SizedBox(height: 8),
                                          OutlinedButton.icon(
                                            style: OutlinedButton.styleFrom(
                                              foregroundColor: Colors.red.shade800,
                                              side: BorderSide(color: Colors.red.shade300),
                                              minimumSize: const Size(0, 40),
                                            ),
                                            icon: const Icon(Icons.archive_outlined, size: 17),
                                            label: const Text('Wstrzymaj / przenieś do archiwum'),
                                            onPressed: () => _archiveExpiredMedication(med),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                  const SizedBox(height: 10),
                                  if (stock != null) ...[
                                    Row(
                                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                      children: [
                                        Text('Pozostało w opakowaniu:', style: TextStyle(fontSize: 13, color: Colors.grey.shade700)),
                                        Text(
                                          '${_formatQty(stock)} / ${_formatQty(pkg)} ${med.type.shortUnit}',
                                          style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 6),
                                    ClipRRect(
                                      borderRadius: BorderRadius.circular(6),
                                      child: LinearProgressIndicator(
                                        value: ratio,
                                        minHeight: 8,
                                        backgroundColor: Colors.grey.shade200,
                                        color: isExpired
                                            ? Colors.red.shade700
                                            : (alertActive ? Colors.orange.shade800 : Colors.teal.shade700),
                                      ),
                                    ),
                                    if (estimatedDays != null) ...[
                                      const SizedBox(height: 6),
                                      Text(
                                        estimatedDays == 0
                                            ? 'Brak zapasu — uzupełnij opakowanie'
                                            : 'Wystarczy na ok. $estimatedDays ${estimatedDays == 1 ? "dzień" : "dni"}',
                                        style: TextStyle(
                                          fontSize: 13,
                                          fontWeight: FontWeight.w600,
                                          color: estimatedDays <= 7 ? Colors.orange.shade900 : Colors.teal.shade800,
                                        ),
                                      ),
                                    ],
                                  ] else
                                    Text(
                                      'Brak ustawionego stanu opakowania',
                                      style: TextStyle(fontSize: 13, color: Colors.grey.shade700),
                                    ),
                                  const SizedBox(height: 10),
                                  Wrap(
                                    alignment: WrapAlignment.spaceBetween,
                                    crossAxisAlignment: WrapCrossAlignment.center,
                                    spacing: 8,
                                    runSpacing: 8,
                                    children: [
                                      Text(
                                        med.expiryDate != null
                                            ? 'Ważność: ${DateFormat('dd.MM.yyyy').format(med.expiryDate!)}'
                                            : 'Ważność: nie podano',
                                        style: TextStyle(fontSize: 13, color: Colors.grey.shade700),
                                      ),
                                      Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          TextButton(
                                            style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
                                            onPressed: () => _showEditStockDialog(med),
                                            child: const Text('Edytuj', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                                          ),
                                          const SizedBox(width: 4),
                                          ElevatedButton.icon(
                                            style: ElevatedButton.styleFrom(
                                              backgroundColor: Colors.teal.shade700,
                                              foregroundColor: Colors.white,
                                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                              minimumSize: const Size(0, 48),
                                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                            ),
                                            icon: const Icon(Icons.add, size: 17),
                                            label: const Text('Opakowanie', style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold)),
                                            onPressed: () => _refillPackage(med),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            );
                          },
                        ),
                ),
              ],
            ),
    );
  }
}
