import 'package:flutter/material.dart';
import '../models/therapy.dart';
import '../models/medication.dart';
import '../models/user_profile.dart';
import '../services/database_service.dart';
import '../widgets/profile_manager_sheet.dart';
import '../widgets/therapy_pdf_report_sheet.dart';
import 'add_therapy_screen.dart';
import 'add_medication_screen.dart';
import 'backup_sync_screen.dart';

class TherapiesScreen extends StatefulWidget {
  const TherapiesScreen({super.key});

  @override
  State<TherapiesScreen> createState() => _TherapiesScreenState();
}

class _TherapiesScreenState extends State<TherapiesScreen> {
  List<Therapy> _therapies = [];
  List<Therapy> _archivedTherapies = [];
  List<Medication> _medications = [];
  List<Medication> _archivedMedications = [];
  List<UserProfile> _profiles = [];
  String? _selectedProfile;
  bool _isLoading = true;
  bool _archiveExpanded = false;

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
    });
  }

  Future<void> _loadData() async {
    if (!mounted) return;
    setState(() => _isLoading = true);
    final therapies = await DatabaseService.instance.getTherapies();
    final archivedTherapies = await DatabaseService.instance.getArchivedTherapies();
    final medications = await DatabaseService.instance.getAllMedications();
    final archivedMedications = await DatabaseService.instance.getArchivedMedications();
    final profiles = await DatabaseService.instance.getProfiles();
    if (!mounted) return;
    setState(() {
      _therapies = therapies;
      _archivedTherapies = archivedTherapies;
      _medications = medications;
      _archivedMedications = archivedMedications;
      _profiles = profiles;
      _isLoading = false;
    });
  }

  Future<void> _openAddTherapy([Therapy? therapy]) async {
    final result = await Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => AddTherapyScreen(therapyToEdit: therapy)),
    );
    if (result == true || mounted) {
      _loadData();
    }
  }

  Future<void> _toggleTherapyStatus(Therapy therapy) async {
    final nextActive = !therapy.isActive;
    await DatabaseService.instance.setTherapyActive(therapy, nextActive);
    if (!mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    messenger.hideCurrentSnackBar();
    messenger.showSnackBar(
      SnackBar(
        content: Text(
          nextActive
              ? 'Wznowiono terapię: ${therapy.name}'
              : 'Wstrzymano terapię „${therapy.name}” (historia zachowana)',
        ),
        backgroundColor: Colors.teal.shade900,
        duration: const Duration(seconds: 6),
        action: SnackBarAction(
          label: 'Cofnij',
          textColor: Colors.amber.shade200,
          onPressed: () async {
            await DatabaseService.instance.setTherapyActive(
              therapy.copyWith(isActive: nextActive),
              !nextActive,
            );
            if (mounted) _loadData();
          },
        ),
      ),
    );
    _loadData();
  }

  /// Archiwizacja terapii (domyślna, bezpieczna akcja — zachowuje historię dawek dla lekarza)
  Future<void> _archiveTherapy(Therapy therapy) async {
    final impact = await DatabaseService.instance.getDeletionImpactForTherapy(therapy.id);
    if (!mounted) return;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Row(
          children: [
            Icon(Icons.archive_outlined, color: Colors.teal, size: 24),
            SizedBox(width: 8),
            Expanded(
              child: Text(
                'Przenieść terapię do archiwum?',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
              ),
            ),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Terapia „${therapy.name}” (${impact.medicationsCount} leków) zniknie z codziennej listy i apteczki.',
              style: const TextStyle(fontSize: 14, height: 1.35),
            ),
            const SizedBox(height: 10),
            Text(
              'Cała historia dawek (${impact.doseLogsCount} wpisów) i zmian (${impact.changesCount}) pozostanie nienaruszona w raportach dla lekarza. W każdej chwili możesz przywrócić terapię z sekcji „Archiwum”.',
              style: TextStyle(fontSize: 13, color: Colors.grey.shade800, height: 1.4),
            ),
          ],
        ),
        actions: [
          TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Anuluj'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.teal.shade700,
              foregroundColor: Colors.white,
              minimumSize: const Size(0, 48),
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Przenieś do archiwum'),
          ),
        ],
      ),
    );

    if (confirmed != true) return;
    await DatabaseService.instance.archiveTherapy(therapy.id);
    if (!mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    messenger.hideCurrentSnackBar();
    messenger.showSnackBar(
      SnackBar(
        content: Text('Przeniesiono terapię „${therapy.name}” do archiwum (historia zachowana).'),
        backgroundColor: Colors.teal.shade900,
        duration: const Duration(seconds: 6),
        action: SnackBarAction(
          label: 'Cofnij',
          textColor: Colors.amber.shade200,
          onPressed: () async {
            await DatabaseService.instance.restoreTherapy(therapy.id);
            if (mounted) _loadData();
          },
        ),
      ),
    );
    _loadData();
  }

  /// Trwałe usunięcie terapii dostępne wyłącznie w sekcji „Archiwum”
  Future<void> _permanentlyDeleteTherapy(Therapy therapy) async {
    final impact = await DatabaseService.instance.getDeletionImpactForTherapy(therapy.id);
    if (!mounted) return;

    final action = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Row(
          children: [
            Icon(Icons.warning_amber_rounded, color: Colors.red, size: 24),
            SizedBox(width: 8),
            Expanded(
              child: Text(
                'Usunąć terapię na stałe?',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
              ),
            ),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Trwałe usunięcie terapii „${therapy.name}” skasuje:',
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 10),
            Text('• Leki: ${impact.medicationsCount}', style: const TextStyle(fontSize: 14)),
            Text('• Historia dawek: ${impact.doseLogsCount} wpisów', style: const TextStyle(fontSize: 14)),
            Text('• Historia zmian: ${impact.changesCount} wpisów', style: const TextStyle(fontSize: 14)),
            const SizedBox(height: 12),
            Text(
              'Tego nie da się cofnąć. Zostanie to także usunięte z przyszłych raportów PDF.',
              style: TextStyle(fontSize: 13, color: Colors.grey.shade800, height: 1.35),
            ),
          ],
        ),
        actions: [
          TextButton.icon(
            style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
            icon: const Icon(Icons.cloud_sync_outlined, size: 18),
            label: const Text('Najpierw zapisz kopię'),
            onPressed: () => Navigator.pop(ctx, 'backup'),
          ),
          TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
            onPressed: () => Navigator.pop(ctx, 'cancel'),
            child: const Text('Anuluj'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.red.shade700,
              foregroundColor: Colors.white,
              minimumSize: const Size(0, 48),
            ),
            onPressed: () => Navigator.pop(ctx, 'delete'),
            child: const Text('Usuń na stałe'),
          ),
        ],
      ),
    );

    if (action == 'backup' && mounted) {
      await Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => const BackupSyncScreen()),
      );
    } else if (action == 'delete') {
      await DatabaseService.instance.deleteTherapy(therapy.id);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Trwale usunięto terapię „${therapy.name}”.'),
            backgroundColor: Colors.teal.shade900,
            duration: const Duration(seconds: 3),
          ),
        );
        _loadData();
      }
    }
  }

  /// Archiwizacja leku (domyślna akcja z aktywnej karty terapii)
  Future<void> _archiveMedicationFromTherapy(Medication med, String therapyName) async {
    final impact = await DatabaseService.instance.getDeletionImpactForMedication(med.id);
    if (!mounted) return;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Row(
          children: [
            Icon(Icons.archive_outlined, color: Colors.teal, size: 24),
            SizedBox(width: 8),
            Expanded(
              child: Text(
                'Przenieść lek do archiwum?',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
              ),
            ),
          ],
        ),
        content: Text(
          'Lek „${med.name}” z terapii „$therapyName” zniknie z codziennych przypomnień i apteczki.\n\n'
          'Historia przyjętych dawek (${impact.doseLogsCount} wpisów) zostanie zachowana w raportach dla lekarza. '
          'Lek możesz później przywrócić z sekcji „Archiwum”.',
          style: const TextStyle(fontSize: 14, height: 1.4),
        ),
        actions: [
          TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Anuluj'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.teal.shade700,
              foregroundColor: Colors.white,
              minimumSize: const Size(0, 48),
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

  /// Trwałe usunięcie leku wyłącznie z sekcji „Archiwum”
  Future<void> _permanentlyDeleteMedication(Medication med) async {
    final impact = await DatabaseService.instance.getDeletionImpactForMedication(med.id);
    if (!mounted) return;

    final action = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Row(
          children: [
            Icon(Icons.delete_outline, color: Colors.red, size: 24),
            SizedBox(width: 8),
            Expanded(
              child: Text(
                'Usunąć lek na stałe?',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
              ),
            ),
          ],
        ),
        content: Text(
          'Usuniesz lek „${med.name}” oraz jego historię dawek (${impact.doseLogsCount} wpisów).\n\n'
          'Tego nie da się cofnąć.',
          style: const TextStyle(fontSize: 14, height: 1.4),
        ),
        actions: [
          TextButton.icon(
            style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
            icon: const Icon(Icons.cloud_sync_outlined, size: 18),
            label: const Text('Najpierw zapisz kopię'),
            onPressed: () => Navigator.pop(ctx, 'backup'),
          ),
          TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
            onPressed: () => Navigator.pop(ctx, 'cancel'),
            child: const Text('Anuluj'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.red.shade700,
              foregroundColor: Colors.white,
              minimumSize: const Size(0, 48),
            ),
            onPressed: () => Navigator.pop(ctx, 'delete'),
            child: const Text('Usuń na stałe'),
          ),
        ],
      ),
    );

    if (action == 'backup' && mounted) {
      await Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => const BackupSyncScreen()),
      );
    } else if (action == 'delete') {
      await DatabaseService.instance.deleteMedication(med.id);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Trwale usunięto lek „${med.name}”.'),
            backgroundColor: Colors.teal.shade900,
          ),
        );
        _loadData();
      }
    }
  }

  Future<void> _restoreTherapy(Therapy therapy) async {
    await DatabaseService.instance.restoreTherapy(therapy.id);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('Przywrócono terapię „${therapy.name}”.'),
        backgroundColor: Colors.teal.shade800,
      ),
    );
    _loadData();
  }

  Future<void> _restoreMedication(Medication med) async {
    await DatabaseService.instance.restoreMedication(med.id);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('Przywrócono lek „${med.name}”.'),
        backgroundColor: Colors.teal.shade800,
      ),
    );
    _loadData();
  }

  Widget _buildTherapyCard(Therapy therapy) {
    final meds = _medications.where((m) => m.therapyId == therapy.id).toList();
    final isPaused = !therapy.isActive;
    Color therapyColor;
    try {
      therapyColor = Color(int.parse(therapy.colorHex.replaceFirst('#', '0xFF')));
    } catch (_) {
      therapyColor = Colors.teal;
    }

    String? dateSummary;
    if (therapy.startDate != null && therapy.endDate != null) {
      dateSummary =
          'Okres: ${DatabaseService.formatLocalDate(therapy.startDate!)} – ${DatabaseService.formatLocalDate(therapy.endDate!)}';
    } else if (therapy.startDate != null) {
      dateSummary = 'Od: ${DatabaseService.formatLocalDate(therapy.startDate!)}';
    } else if (therapy.endDate != null) {
      dateSummary = 'Do: ${DatabaseService.formatLocalDate(therapy.endDate!)}';
    }

    return Card(
      margin: const EdgeInsets.only(bottom: 14),
      elevation: 0,
      color: isPaused ? Colors.grey.shade50 : Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: isPaused ? Colors.grey.shade300 : Colors.grey.shade200),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 14,
                  height: 14,
                  margin: const EdgeInsets.only(top: 4),
                  decoration: BoxDecoration(
                    color: isPaused ? Colors.grey.shade400 : therapyColor,
                    shape: BoxShape.circle,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        therapy.name,
                        style: TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.bold,
                          color: isPaused ? Colors.grey.shade700 : Colors.black87,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        isPaused
                            ? 'Osoba: ${therapy.profileName} · Wstrzymana'
                            : 'Osoba: ${therapy.profileName} · Aktywna',
                        style: TextStyle(
                          fontSize: 13,
                          color: isPaused ? Colors.amber.shade900 : Colors.teal.shade700,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      if (dateSummary != null) ...[
                        const SizedBox(height: 2),
                        Text(
                          dateSummary,
                          style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
                        ),
                      ],
                    ],
                  ),
                ),
                if (isPaused)
                  FilledButton.tonalIcon(
                    style: FilledButton.styleFrom(
                      backgroundColor: Colors.teal.shade50,
                      foregroundColor: Colors.teal.shade800,
                      visualDensity: VisualDensity.compact,
                    ),
                    icon: const Icon(Icons.play_arrow, size: 17),
                    label: const Text('Wznów', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                    onPressed: () => _toggleTherapyStatus(therapy),
                  )
                else
                  IconButton(
                    icon: const Icon(Icons.pause_circle_outline, size: 21, color: Colors.amber),
                    tooltip: 'Wstrzymaj terapię',
                    onPressed: () => _toggleTherapyStatus(therapy),
                  ),
                IconButton(
                  icon: const Icon(Icons.edit_outlined, size: 20, color: Colors.grey),
                  tooltip: 'Edytuj terapię',
                  onPressed: () => _openAddTherapy(therapy),
                ),
                IconButton(
                  icon: Icon(Icons.archive_outlined, size: 20, color: Colors.grey.shade700),
                  tooltip: 'Przenieś do archiwum',
                  onPressed: () => _archiveTherapy(therapy),
                ),
              ],
            ),
            if (therapy.description != null && therapy.description!.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(
                therapy.description!,
                style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
              ),
            ],
            const SizedBox(height: 12),
            const Divider(height: 1),
            const SizedBox(height: 10),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Przypisane leki (${meds.length})',
                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                ),
                TextButton.icon(
                  style: TextButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                    foregroundColor: Colors.teal,
                  ),
                  icon: const Icon(Icons.add, size: 16),
                  label: const Text('Dodaj lek'),
                  onPressed: () async {
                    await Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => AddMedicationScreen(initialTherapyId: therapy.id),
                      ),
                    );
                    _loadData();
                  },
                ),
              ],
            ),
            if (meds.isNotEmpty) ...[
              const SizedBox(height: 8),
              Column(
                children: meds.map((m) {
                  return Container(
                    margin: const EdgeInsets.only(bottom: 6),
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: Colors.grey.shade200),
                    ),
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(6),
                          decoration: BoxDecoration(
                            color: isPaused ? Colors.grey.shade100 : Colors.teal.shade50,
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Icon(
                            Icons.medication_outlined,
                            size: 18,
                            color: isPaused ? Colors.grey.shade600 : Colors.teal.shade700,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                m.name,
                                style: TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 13,
                                  color: isPaused ? Colors.grey.shade700 : Colors.black87,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                'Dawka: ${m.formatDose()} • Godziny: ${m.times.join(", ")}',
                                style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.edit_outlined, size: 18, color: Colors.teal),
                          tooltip: 'Edytuj lek',
                          visualDensity: VisualDensity.compact,
                          onPressed: () async {
                            await Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => AddMedicationScreen(existingMedication: m),
                              ),
                            );
                            _loadData();
                          },
                        ),
                        IconButton(
                          icon: Icon(Icons.archive_outlined, size: 18, color: Colors.grey.shade700),
                          tooltip: 'Przenieś lek do archiwum',
                          visualDensity: VisualDensity.compact,
                          onPressed: () => _archiveMedicationFromTherapy(m, therapy.name),
                        ),
                      ],
                    ),
                  );
                }).toList(),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildArchiveSection(List<Therapy> archivedTherapies, List<Medication> archivedMeds) {
    final totalArchived = archivedTherapies.length + archivedMeds.length;
    if (totalArchived == 0) return const SizedBox.shrink();

    final allTherapiesMap = {
      for (final t in [..._therapies, ..._archivedTherapies]) t.id: t,
    };

    return Container(
      margin: const EdgeInsets.only(top: 12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: Colors.grey.shade300),
      ),
      child: ExpansionTile(
        initiallyExpanded: _archiveExpanded,
        onExpansionChanged: (v) => setState(() => _archiveExpanded = v),
        leading: Icon(Icons.archive_outlined, color: Colors.grey.shade700),
        title: Text(
          'Archiwum ($totalArchived)',
          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
        ),
        subtitle: Text(
          'Historia dla lekarza zachowana · możesz przywrócić lub usunąć na stałe',
          style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
        ),
        childrenPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
        children: [
          ...archivedTherapies.map((th) => Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.grey.shade50,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: Colors.grey.shade200),
                ),
                child: Row(
                  children: [
                    Icon(Icons.healing_outlined, size: 18, color: Colors.grey.shade600),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            th.name,
                            style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold),
                          ),
                          Text(
                            'Terapia · ${th.profileName}',
                            style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                          ),
                        ],
                      ),
                    ),
                    TextButton(
                      onPressed: () => _restoreTherapy(th),
                      child: const Text('Przywróć', style: TextStyle(fontWeight: FontWeight.bold)),
                    ),
                    IconButton(
                      icon: const Icon(Icons.delete_forever_outlined, color: Colors.redAccent, size: 20),
                      tooltip: 'Usuń terapię na stałe',
                      onPressed: () => _permanentlyDeleteTherapy(th),
                    ),
                  ],
                ),
              )),
          ...archivedMeds.map((med) {
            final th = allTherapiesMap[med.therapyId];
            return Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.grey.shade50,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.grey.shade200),
              ),
              child: Row(
                children: [
                  Icon(Icons.medication_outlined, size: 18, color: Colors.grey.shade600),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          med.name,
                          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold),
                        ),
                        Text(
                          'Lek · ${th?.name ?? "Terapia"} · ${med.formatDose()}',
                          style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                        ),
                      ],
                    ),
                  ),
                  TextButton(
                    onPressed: () => _restoreMedication(med),
                    child: const Text('Przywróć', style: TextStyle(fontWeight: FontWeight.bold)),
                  ),
                  IconButton(
                    icon: const Icon(Icons.delete_forever_outlined, color: Colors.redAccent, size: 20),
                    tooltip: 'Usuń lek na stałe',
                    onPressed: () => _permanentlyDeleteMedication(med),
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final displayedTherapies = _selectedProfile == null
        ? _therapies
        : _therapies.where((t) => t.profileName == _selectedProfile).toList();
    final activeTherapies = displayedTherapies.where((t) => t.isActive).toList();
    final pausedTherapies = displayedTherapies.where((t) => !t.isActive).toList();

    final allTherapiesMap = {
      for (final t in [..._therapies, ..._archivedTherapies]) t.id: t,
    };
    final visibleArchivedTherapies = _selectedProfile == null
        ? _archivedTherapies
        : _archivedTherapies.where((t) => t.profileName == _selectedProfile).toList();
    final visibleArchivedMeds = _archivedMedications.where((m) {
      if (_selectedProfile == null) return true;
      final th = allTherapiesMap[m.therapyId];
      return (th?.profileName ?? 'Mój profil') == _selectedProfile;
    }).toList();

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Moje Terapie', style: TextStyle(fontWeight: FontWeight.bold)),
        actions: [
          TextButton.icon(
            style: TextButton.styleFrom(
              foregroundColor: Colors.teal.shade800,
              minimumSize: const Size(0, 48),
            ),
            icon: const Icon(Icons.picture_as_pdf_outlined, size: 19),
            label: const Text('Raport PDF', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
            onPressed: () => TherapyPdfReportSheet.show(
              context,
              initialProfileName: _selectedProfile,
            ),
          ),
          IconButton(
            icon: const Icon(Icons.people_outline, color: Colors.teal),
            tooltip: 'Zarządzaj osobami',
            onPressed: () => ProfileManagerSheet.show(
              context,
              onProfileCreated: (newName) => DatabaseService.instance.setSelectedProfile(newName),
            ),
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
                Expanded(
                  child: displayedTherapies.isEmpty &&
                          visibleArchivedTherapies.isEmpty &&
                          visibleArchivedMeds.isEmpty
                      ? Center(
                          child: Padding(
                            padding: const EdgeInsets.all(24.0),
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(Icons.healing_outlined, size: 64, color: Colors.teal.shade200),
                                const SizedBox(height: 16),
                                Text(
                                  _selectedProfile == null
                                      ? 'Brak zdefiniowanych terapii'
                                      : 'Brak terapii dla: $_selectedProfile',
                                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                                ),
                                const SizedBox(height: 8),
                                const Text(
                                  'Utwórz pierwszą terapię (np. „Antybiotyk”, „Krople do oczu”), aby grupować swoje leki.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(color: Colors.grey),
                                ),
                                const SizedBox(height: 20),
                                ElevatedButton.icon(
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: Colors.teal,
                                    foregroundColor: Colors.white,
                                    padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                                  ),
                                  onPressed: () => _openAddTherapy(),
                                  icon: const Icon(Icons.add),
                                  label: const Text('Dodaj pierwszą terapię'),
                                ),
                              ],
                            ),
                          ),
                        )
                      : ListView(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
                          children: [
                            if (activeTherapies.isNotEmpty) ...[
                              Padding(
                                padding: const EdgeInsets.only(bottom: 10, left: 4),
                                child: Text(
                                  'Aktywne terapie (${activeTherapies.length})',
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w800,
                                    color: Colors.teal.shade800,
                                  ),
                                ),
                              ),
                              ...activeTherapies.map(_buildTherapyCard),
                            ],
                            if (pausedTherapies.isNotEmpty) ...[
                              Padding(
                                padding: EdgeInsets.only(
                                  top: activeTherapies.isNotEmpty ? 12 : 0,
                                  bottom: 10,
                                  left: 4,
                                ),
                                child: Row(
                                  children: [
                                    Icon(Icons.pause_circle_outline, size: 16, color: Colors.grey.shade700),
                                    const SizedBox(width: 6),
                                    Text(
                                      'Wstrzymane (${pausedTherapies.length})',
                                      style: TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.w800,
                                        color: Colors.grey.shade700,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              ...pausedTherapies.map(_buildTherapyCard),
                            ],
                            _buildArchiveSection(visibleArchivedTherapies, visibleArchivedMeds),
                          ],
                        ),
                ),
              ],
            ),
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: Colors.teal,
        foregroundColor: Colors.white,
        icon: const Icon(Icons.add),
        label: const Text('Nowa Terapia'),
        onPressed: () => _openAddTherapy(),
      ),
    );
  }
}
