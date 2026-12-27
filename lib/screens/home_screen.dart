import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../models/dose_log.dart';
import '../models/user_profile.dart';
import '../services/app_preferences.dart';
import '../services/database_service.dart';
import '../services/notification_service.dart';
import '../widgets/dose_feedback_helper.dart';
import '../widgets/notification_permission_sheet.dart';
import '../widgets/profile_manager_sheet.dart';
import '../widgets/snooze_bottom_sheet.dart';
import 'add_medication_screen.dart';
import 'backup_sync_screen.dart';
import 'more_settings_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> with WidgetsBindingObserver {
  DateTime _currentDate = DateTime.now();
  List<DoseLog> _doses = [];
  List<DoseLog> _yesterdayUnconfirmed = [];
  List<UserProfile> _profiles = [];
  int _totalMedicationsCount = 0;
  String? _selectedProfile;
  bool _isLoading = true;
  bool _showBackupBanner = false;
  NotificationPermissionStatus _permissionStatus = const NotificationPermissionStatus(
    notificationsEnabled: true,
    exactAlarmsEnabled: true,
  );

  // Highlighting dose after tapping a notification
  final ScrollController _scrollController = ScrollController();
  final Map<String, GlobalKey> _doseKeys = {};
  String? _highlightedDoseId;

  // Kontroler wyszukiwania leków i terapii na dziś
  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _selectedProfile = DatabaseService.instance.selectedProfileNotifier.value;
    DatabaseService.instance.dataVersion.addListener(_onDatabaseChanged);
    DatabaseService.instance.selectedProfileNotifier.addListener(_onSelectedProfileChanged);
    NotificationService.instance.pendingDoseHighlightNotifier.addListener(_onPendingDoseHighlight);
    _loadDoses().then((_) => _consumePendingDoseHighlight());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    DatabaseService.instance.dataVersion.removeListener(_onDatabaseChanged);
    DatabaseService.instance.selectedProfileNotifier.removeListener(_onSelectedProfileChanged);
    NotificationService.instance.pendingDoseHighlightNotifier.removeListener(_onPendingDoseHighlight);
    _searchController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _refreshPermissionStatus();
      _loadDoses();
    }
  }

  void _onDatabaseChanged() {
    if (mounted) _loadDoses();
  }

  void _onSelectedProfileChanged() {
    if (!mounted) return;
    setState(() {
      _selectedProfile = DatabaseService.instance.selectedProfileNotifier.value;
    });
  }

  void _onPendingDoseHighlight() {
    if (mounted) {
      _consumePendingDoseHighlight();
    }
  }

  Future<void> _consumePendingDoseHighlight() async {
    final targetDoseId = NotificationService.instance.pendingDoseHighlightNotifier.value;
    if (targetDoseId == null || targetDoseId.isEmpty) return;

    NotificationService.instance.clearPendingDoseHighlight();
    final today = DateTime.now();
    final isViewingToday = _currentDate.year == today.year &&
        _currentDate.month == today.month &&
        _currentDate.day == today.day;

    if (!isViewingToday) {
      setState(() => _currentDate = today);
    }

    // Upewnij się, że dawka nie jest ukryta przez filtr osoby lub wyszukiwarkę
    _searchController.clear();
    _searchQuery = '';
    await _loadDoses();
    if (!mounted) return;

    final matchesCurrentProfile = _doses.any((d) =>
        d.id == targetDoseId &&
        (_selectedProfile == null || (d.profileName ?? 'Mój profil') == _selectedProfile));
    if (!matchesCurrentProfile && _doses.any((d) => d.id == targetDoseId)) {
      DatabaseService.instance.setSelectedProfile(null);
    }

    setState(() => _highlightedDoseId = targetDoseId);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final ctx = _doseKeys[targetDoseId]?.currentContext;
      if (ctx != null) {
        Scrollable.ensureVisible(
          ctx,
          duration: const Duration(milliseconds: 350),
          curve: Curves.easeOutCubic,
          alignment: 0.25,
        );
      }
    });
    Future.delayed(const Duration(seconds: 4), () {
      if (mounted && _highlightedDoseId == targetDoseId) {
        setState(() => _highlightedDoseId = null);
      }
    });
  }

  Future<void> _refreshPermissionStatus() async {
    final status = await NotificationService.instance.getPermissionStatus();
    if (mounted) {
      setState(() => _permissionStatus = status);
    }
  }

  Future<void> _loadDoses() async {
    if (!mounted) return;
    setState(() => _isLoading = true);
    final doses = await DatabaseService.instance.getDosesForDate(_currentDate);
    final yesterdayUnconfirmed = await DatabaseService.instance.getUnconfirmedYesterdayDoses(
      profileName: _selectedProfile,
    );
    final profiles = await DatabaseService.instance.getProfiles();
    final medsCount = await DatabaseService.instance.getMedicationsCount();
    final status = await NotificationService.instance.getPermissionStatus();
    final showBackup = await DatabaseService.instance.shouldShowBackupReminder();
    if (!mounted) return;
    setState(() {
      _doses = doses;
      _yesterdayUnconfirmed = yesterdayUnconfirmed;
      _profiles = profiles;
      _totalMedicationsCount = medsCount;
      _permissionStatus = status;
      _showBackupBanner = showBackup;
      _isLoading = false;
    });
  }

  Widget _buildBackupReminderBanner() {
    if (!_showBackupBanner || _totalMedicationsCount == 0) return const SizedBox.shrink();
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.teal.shade50,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: Colors.teal.shade200),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.backup_outlined, color: Colors.teal.shade800, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Warto zrobić kopię zapasową',
                  style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800, color: Colors.teal.shade900),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            'Minęło ponad 30 dni od ostatniego zapisu. Jednym dotknięciem zabezpieczysz listę leków i historię.',
            style: TextStyle(fontSize: 13, color: Colors.grey.shade800, height: 1.35),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0F766E),
                  foregroundColor: Colors.white,
                  minimumSize: const Size(0, 44),
                ),
                icon: const Icon(Icons.backup_outlined, size: 18),
                label: const Text('Zrób kopię'),
                onPressed: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const BackupSyncScreen()),
                  );
                },
              ),
              TextButton(
                style: TextButton.styleFrom(minimumSize: const Size(0, 44)),
                onPressed: () async {
                  await DatabaseService.instance.markBackupReminderShown();
                  if (mounted) setState(() => _showBackupBanner = false);
                },
                child: const Text('Przypomnij później'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildYesterdayUnconfirmedCard() {
    if (_yesterdayUnconfirmed.isEmpty) return const SizedBox.shrink();
    final dose = _yesterdayUnconfirmed.first;
    final remaining = _yesterdayUnconfirmed.length - 1;
    final medLabel = dose.medicationName ?? 'Lek';
    return Semantics(
      label: 'Wczoraj o ${dose.scheduledTime} nie potwierdzono dawki $medLabel',
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: Colors.amber.shade50,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: Colors.amber.shade300),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.history_toggle_off, color: Colors.brown.shade800, size: 20),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Wczoraj o ${dose.scheduledTime} nie potwierdzono dawki — przyjęta czy pominięta?',
                    style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: Colors.brown.shade900),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              remaining > 0
                  ? '$medLabel · ${dose.formattedDose} (oraz $remaining więcej z wczoraj)'
                  : '$medLabel · ${dose.formattedDose}',
              style: TextStyle(fontSize: 13, color: Colors.grey.shade900),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0F766E),
                    foregroundColor: Colors.white,
                    minimumSize: const Size(0, 44),
                  ),
                  icon: const Icon(Icons.check, size: 18),
                  label: const Text('Przyjęta'),
                  onPressed: () async {
                    await DatabaseService.instance.markDoseAsTaken(dose.id);
                    if (mounted) {
                      showDoseUndoSnackBar(
                        context,
                        message: 'Oznaczono wczorajszą dawkę jako przyjętą: $medLabel',
                        doseId: dose.id,
                      );
                    }
                  },
                ),
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.brown.shade900,
                    minimumSize: const Size(0, 44),
                  ),
                  icon: const Icon(Icons.do_not_disturb_on_outlined, size: 18),
                  label: const Text('Pominięta'),
                  onPressed: () async {
                    await DatabaseService.instance.markDoseAsSkipped(dose.id);
                    if (mounted) {
                      showDoseUndoSnackBar(
                        context,
                        message: 'Oznaczono wczorajszą dawkę jako pominiętą: $medLabel',
                        doseId: dose.id,
                      );
                    }
                  },
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Color _profileColorForName(String? name) {
    final target = (name ?? 'Mój profil').trim();
    for (final p in _profiles) {
      if (p.name == target) {
        return parseProfileColor(p.colorHex);
      }
    }
    return const Color(0xFF0F766E);
  }

  Future<void> _openAddMedication() async {
    final added = await Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => const AddMedicationScreen()),
    );
    await _loadDoses();
    if (added == true && mounted) {
      final prompted = await DatabaseService.instance.getSetting(
        DatabaseService.settingOnboardingPermissionsPrompted,
      );
      final status = await NotificationService.instance.getPermissionStatus();
      if (prompted != '1' && !status.allGranted && mounted) {
        await NotificationPermissionSheet.show(
          context,
          isFirstMedicationOnboarding: true,
        );
        await _refreshPermissionStatus();
      }
    }
  }

  Widget _buildPermissionBanner() {
    final missingNotifications = !_permissionStatus.notificationsEnabled;
    final missingExact = !_permissionStatus.exactAlarmsEnabled;
    if (!missingNotifications && !missingExact) return const SizedBox.shrink();

    final title = missingNotifications
        ? 'Przypomnienia są wyłączone'
        : 'Dokładne alarmy są wyłączone';
    final body = missingNotifications
        ? 'Nie otrzymasz powiadomień o porach leków, dopóki nie włączysz ich w ustawieniach telefonu.'
        : 'Telefon może opóźniać przypomnienia o lekach. Włącz dokładne alarmy, aby przychodziły o czasie.';

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.orange.shade50,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: Colors.orange.shade400),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.notifications_off_outlined, color: Colors.orange.shade900, size: 22),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  title,
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                    color: Colors.orange.shade900,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            body,
            style: TextStyle(fontSize: 13, color: Colors.grey.shade900, height: 1.35),
          ),
          const SizedBox(height: 10),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton.icon(
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.orange.shade800,
                foregroundColor: Colors.white,
                minimumSize: const Size(double.infinity, 48),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
              icon: const Icon(Icons.settings_outlined, size: 18),
              label: const Text('Włącz przypomnienia', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
              onPressed: () async {
                await NotificationPermissionSheet.show(context);
                await _refreshPermissionStatus();
              },
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildWelcomeEmptyState() {
    return Container(
      padding: const EdgeInsets.all(28),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Colors.teal.shade100),
      ),
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.teal.shade50,
              shape: BoxShape.circle,
            ),
            child: Icon(Icons.medication_outlined, size: 48, color: Colors.teal.shade700),
          ),
          const SizedBox(height: 16),
          const Text(
            'Zacznij od dodania pierwszego leku',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          Text(
            'Zajmie to około minuty. Automatycznie utworzymy listę „Moje leki” i przygotujemy Twój harmonogram na dziś.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 14, color: Colors.grey.shade700, height: 1.45),
          ),
          const SizedBox(height: 20),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton.icon(
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF0F766E),
                foregroundColor: Colors.white,
                minimumSize: const Size(double.infinity, 52),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              ),
              onPressed: _openAddMedication,
              icon: const Icon(Icons.add),
              label: const Text('Dodaj pierwszy lek', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final dateFormat = DateFormat('EEEE, d MMMM', 'pl_PL');
    final profileDoses = _selectedProfile == null
        ? _doses
        : _doses.where((d) => (d.profileName ?? 'Mój profil') == _selectedProfile).toList();
    final total = profileDoses.length;
    final taken = profileDoses.where((d) => d.status == DoseStatus.taken).length;
    final progress = total > 0 ? (taken / total) : 0.0;
    final isFirstStart = _totalMedicationsCount == 0 && _searchQuery.trim().isEmpty;

    // 7-dniowy pasek wyboru dnia (-2 do +4)
    final today = DateTime.now();
    final weekDays = List.generate(7, (i) => DateTime(today.year, today.month, today.day).add(Duration(days: i - 2)));

    // Filtrowanie dawek według wpisanej frazy wyszukiwania
    final filteredDoses = profileDoses.where((d) {
      if (_searchQuery.trim().isEmpty) return true;
      final q = _searchQuery.toLowerCase().trim();
      final name = (d.medicationName ?? '').toLowerCase();
      final therapy = (d.therapyName ?? '').toLowerCase();
      final profile = (d.profileName ?? '').toLowerCase();
      return name.contains(q) || therapy.contains(q) || profile.contains(q);
    }).toList();

    // Podział przefiltrowanych dawek na pory dnia
    final morningDoses = filteredDoses.where((d) => d.effectiveTime.compareTo('12:00') < 0).toList();
    final afternoonDoses = filteredDoses.where((d) => d.effectiveTime.compareTo('12:00') >= 0 && d.effectiveTime.compareTo('18:00') < 0).toList();
    final eveningDoses = filteredDoses.where((d) => d.effectiveTime.compareTo('18:00') >= 0).toList();

    return Scaffold(
      backgroundColor: const Color(0xFFF4F7F7),
      appBar: AppBar(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.white,
        title: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Image.asset(
                'assets/images/logo_icon.png',
                width: 30,
                height: 30,
                fit: BoxFit.contain,
                errorBuilder: (_, __, ___) => const Icon(Icons.medication, color: Color(0xFF0F766E)),
              ),
            ),
            const SizedBox(width: 10),
            const Text('MedPlaner', style: TextStyle(fontWeight: FontWeight.w800)),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Alarmy i uprawnienia',
            icon: const Icon(Icons.notifications_active_outlined),
            onPressed: () async {
              await NotificationPermissionSheet.show(context);
              await _refreshPermissionStatus();
            },
          ),
          IconButton(
            tooltip: 'Ustawienia i tryb prosty',
            icon: const Icon(Icons.tune),
            onPressed: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => const MoreSettingsScreen(showBackButton: true)),
              );
            },
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              controller: _scrollController,
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
              children: [
                if (_totalMedicationsCount > 0) _buildPermissionBanner(),
                _buildBackupReminderBanner(),
                _buildYesterdayUnconfirmedCard(),

                if (isFirstStart) ...[
                  _buildWelcomeEmptyState(),
                ] else ...[
                  // 7-dniowy poziomy pasek wyboru dnia
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: Colors.grey.shade200),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceAround,
                      children: weekDays.map((day) {
                        final isSelected = day.year == _currentDate.year &&
                            day.month == _currentDate.month &&
                            day.day == _currentDate.day;
                        final shortDay = DateFormat('E', 'pl_PL').format(day).replaceAll('.', '');
                        return InkWell(
                          borderRadius: BorderRadius.circular(12),
                          onTap: () {
                            setState(() => _currentDate = day);
                            _loadDoses();
                          },
                          child: Container(
                            constraints: const BoxConstraints(minWidth: 46, minHeight: 52),
                            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
                            decoration: BoxDecoration(
                              color: isSelected ? const Color(0xFF0F766E) : Colors.transparent,
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Text(
                                  shortDay.toUpperCase(),
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.bold,
                                    color: isSelected ? Colors.teal.shade50 : Colors.grey.shade700,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  '${day.day}',
                                  style: TextStyle(
                                    fontSize: 15,
                                    fontWeight: FontWeight.w800,
                                    color: isSelected ? Colors.white : Colors.black87,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ),

                  const SizedBox(height: 12),

                  if (_profiles.length > 1) ...[
                    ProfileFilterBar(
                      profiles: _profiles,
                      selectedProfile: _selectedProfile,
                      onSelected: (name) => DatabaseService.instance.setSelectedProfile(name),
                      onManagePressed: () => ProfileManagerSheet.show(
                        context,
                        onProfileCreated: (newName) => DatabaseService.instance.setSelectedProfile(newName),
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],

                  // Karta podsumowania dnia
                  Container(
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: Colors.grey.shade200),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                dateFormat.format(_currentDate).toUpperCase(),
                                style: TextStyle(
                                  color: Colors.teal.shade800,
                                  fontSize: 13,
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: 0.4,
                                ),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                total == 0 ? 'Brak dawek na ten dzień' : '$taken z $total dawek',
                                style: const TextStyle(
                                  color: Colors.black87,
                                  fontSize: 21,
                                  fontWeight: FontWeight.w900,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                total == 0
                                    ? 'Tego dnia nie masz zaplanowanych leków.'
                                    : taken == total
                                        ? 'Wszystkie leki na ten dzień przyjęte'
                                        : 'Pozostało ${total - taken} do przyjęcia',
                                style: TextStyle(color: Colors.grey.shade700, fontSize: 13),
                              ),
                            ],
                          ),
                        ),
                        if (total > 0) ...[
                          const SizedBox(width: 14),
                          SizedBox(
                            width: 64,
                            height: 64,
                            child: Stack(
                              fit: StackFit.expand,
                              children: [
                                CircularProgressIndicator(
                                  value: progress,
                                  strokeWidth: 6,
                                  backgroundColor: Colors.grey.shade200,
                                  color: const Color(0xFF0F766E),
                                ),
                                Center(
                                  child: Text(
                                    '${(progress * 100).toInt()}%',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w900,
                                      fontSize: 14,
                                      color: Colors.black87,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),

                  if (profileDoses.isNotEmpty || _searchQuery.isNotEmpty) ...[
                    const SizedBox(height: 14),
                    Container(
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: Colors.grey.shade300),
                      ),
                      child: TextField(
                        controller: _searchController,
                        onChanged: (val) => setState(() => _searchQuery = val),
                        style: const TextStyle(fontSize: 14),
                        decoration: InputDecoration(
                          hintText: 'Szukaj leku lub terapii...',
                          hintStyle: TextStyle(color: Colors.grey.shade600, fontSize: 14),
                          prefixIcon: const Icon(Icons.search, size: 20, color: Colors.teal),
                          suffixIcon: _searchQuery.isNotEmpty
                              ? IconButton(
                                  icon: const Icon(Icons.clear, size: 20, color: Colors.grey),
                                  tooltip: 'Wyczyść wyszukiwanie',
                                  onPressed: () {
                                    _searchController.clear();
                                    setState(() => _searchQuery = '');
                                  },
                                )
                              : null,
                          border: InputBorder.none,
                          contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
                        ),
                      ),
                    ),
                  ],

                  const SizedBox(height: 18),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Harmonogram dawek',
                        style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                      ),
                      if (_searchQuery.isNotEmpty)
                        Text(
                          'Wyniki: ${filteredDoses.length}',
                          style: TextStyle(fontSize: 13, color: Colors.teal.shade800, fontWeight: FontWeight.bold),
                        ),
                    ],
                  ),
                  const SizedBox(height: 12),

                  if (filteredDoses.isEmpty)
                    Container(
                      padding: const EdgeInsets.all(28),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: Colors.grey.shade200),
                      ),
                      alignment: Alignment.center,
                      child: Column(
                        children: [
                          Icon(
                            _searchQuery.isNotEmpty ? Icons.search_off : Icons.event_available_outlined,
                            size: 48,
                            color: Colors.teal.shade300,
                          ),
                          const SizedBox(height: 12),
                          Text(
                            _searchQuery.isNotEmpty
                                ? 'Brak dawek pasujących do „$_searchQuery”'
                                : 'Brak zaplanowanych leków na wybrany dzień',
                            textAlign: TextAlign.center,
                            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                          ),
                          const SizedBox(height: 8),
                          if (_searchQuery.isNotEmpty)
                            TextButton(
                              style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
                              onPressed: () {
                                _searchController.clear();
                                setState(() => _searchQuery = '');
                              },
                              child: const Text('Wyczyść filtr wyszukiwania', style: TextStyle(fontSize: 14)),
                            )
                          else ...[
                            Text(
                              'Możesz wybrać inny dzień powyżej albo dodać kolejny lek.',
                              textAlign: TextAlign.center,
                              style: TextStyle(color: Colors.grey.shade700, fontSize: 14),
                            ),
                            const SizedBox(height: 14),
                            ElevatedButton.icon(
                              style: ElevatedButton.styleFrom(
                                backgroundColor: const Color(0xFF0F766E),
                                foregroundColor: Colors.white,
                                minimumSize: const Size(0, 48),
                                padding: const EdgeInsets.symmetric(horizontal: 20),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                              ),
                              onPressed: _openAddMedication,
                              icon: const Icon(Icons.add),
                              label: const Text('Dodaj lek', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold)),
                            ),
                          ],
                        ],
                      ),
                    )
                  else ...[
                    if (morningDoses.isNotEmpty)
                      _buildTimeOfDaySection(
                        title: 'RANO · DO 12:00',
                        icon: Icons.wb_sunny_outlined,
                        iconColor: Colors.orange.shade800,
                        doses: morningDoses,
                      ),
                    if (afternoonDoses.isNotEmpty)
                      _buildTimeOfDaySection(
                        title: 'POPOŁUDNIE · 12:00–18:00',
                        icon: Icons.wb_sunny,
                        iconColor: Colors.blue.shade800,
                        doses: afternoonDoses,
                      ),
                    if (eveningDoses.isNotEmpty)
                      _buildTimeOfDaySection(
                        title: 'WIECZÓR · OD 18:00',
                        icon: Icons.nights_stay_outlined,
                        iconColor: Colors.indigo.shade800,
                        doses: eveningDoses,
                      ),
                  ],
                ],
              ],
            ),
      floatingActionButton: isFirstStart
          ? null
          : FloatingActionButton.extended(
              backgroundColor: const Color(0xFF0F766E),
              foregroundColor: Colors.white,
              icon: const Icon(Icons.add),
              label: const Text('Dodaj lek', style: TextStyle(fontWeight: FontWeight.bold)),
              onPressed: _openAddMedication,
            ),
    );
  }

  Widget _buildTimeOfDaySection({
    required String title,
    required IconData icon,
    required Color iconColor,
    required List<DoseLog> doses,
  }) {
    final takenCount = doses.where((d) => d.status == DoseStatus.taken).length;

    return Padding(
      padding: const EdgeInsets.only(bottom: 18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
            child: Row(
              children: [
                Icon(icon, size: 18, color: iconColor),
                const SizedBox(width: 6),
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    color: Colors.grey.shade800,
                    letterSpacing: 0.4,
                  ),
                ),
                const Spacer(),
                Text(
                  '$takenCount/${doses.length}',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.bold,
                    color: Colors.grey.shade700,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 6),
          ...doses.map((dose) => _buildDoseItem(dose)),
        ],
      ),
    );
  }

  Future<void> _showDoseNoteDialog(DoseLog dose) async {
    final previousNote = dose.notes;
    final controller = TextEditingController(text: dose.notes ?? '');
    final result = await showDialog<String?>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Row(
          children: [
            const Icon(Icons.edit_note, color: Colors.teal),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'Notatka do dawki: ${dose.medicationName ?? "Lek"}',
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
            ),
          ],
        ),
        content: TextField(
          controller: controller,
          maxLines: 3,
          autofocus: true,
          decoration: const InputDecoration(
            labelText: 'Notatka (opcjonalnie)',
            hintText: 'np. Zmierzone ciśnienie 125/80, po śniadaniu...',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          if (dose.notes != null && dose.notes!.trim().isNotEmpty)
            TextButton(
              style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
              onPressed: () => Navigator.pop(ctx, ''),
              child: Text('Usuń notatkę', style: TextStyle(color: Colors.red.shade700)),
            ),
          TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
            onPressed: () => Navigator.pop(ctx, null),
            child: const Text('Anuluj'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF0F766E),
              foregroundColor: Colors.white,
              minimumSize: const Size(0, 48),
            ),
            onPressed: () => Navigator.pop(ctx, controller.text),
            child: const Text('Zapisz'),
          ),
        ],
      ),
    );
    controller.dispose();

    if (result != null) {
      final deleted = result.trim().isEmpty && previousNote != null && previousNote.trim().isNotEmpty;
      await DatabaseService.instance.updateDoseNote(dose.id, result);
      if (mounted) {
        final messenger = ScaffoldMessenger.of(context);
        messenger.hideCurrentSnackBar();
        messenger.showSnackBar(
          SnackBar(
            content: Text(deleted ? 'Usunięto notatkę do dawki.' : 'Zapisano notatkę do dawki.'),
            duration: Duration(seconds: deleted ? 6 : 3),
            backgroundColor: Colors.teal.shade900,
            action: deleted
                ? SnackBarAction(
                    label: 'Cofnij',
                    textColor: Colors.amber.shade200,
                    onPressed: () async {
                      await DatabaseService.instance.updateDoseNote(dose.id, previousNote);
                    },
                  )
                : null,
          ),
        );
      }
    }
  }

  Widget _buildDoseItem(DoseLog dose) {
    final isTaken = dose.status == DoseStatus.taken;
    final isSnoozed = dose.status == DoseStatus.snoozed;
    final isSkipped = dose.status == DoseStatus.skipped;
    final hasInstructions = dose.instructions != null && dose.instructions!.trim().isNotEmpty;
    final hasNotes = dose.notes != null && dose.notes!.trim().isNotEmpty;
    final statusInfo = buildDoseStatusPresentation(dose);
    final isHighlighted = _highlightedDoseId == dose.id;
    final personName = dose.profileName ?? 'Mój profil';
    final personColor = _profileColorForName(personName);
    final key = _doseKeys.putIfAbsent(dose.id, () => GlobalKey());

    return AnimatedContainer(
      key: key,
      duration: const Duration(milliseconds: 300),
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: isHighlighted ? Colors.teal.shade50 : Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          width: isHighlighted ? 2.2 : 1,
          color: isHighlighted
              ? const Color(0xFF0F766E)
              : (isTaken
                  ? Colors.green.shade300
                  : (statusInfo.isLate
                      ? Colors.red.shade300
                      : (isSnoozed ? Colors.orange.shade300 : Colors.grey.shade300))),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8),
                decoration: BoxDecoration(
                  color: isTaken
                      ? Colors.green.shade50
                      : (isSnoozed
                          ? Colors.orange.shade50
                          : (isSkipped ? Colors.grey.shade200 : (statusInfo.isLate ? Colors.red.shade50 : Colors.grey.shade100))),
                  borderRadius: BorderRadius.circular(11),
                ),
                child: Text(
                  dose.effectiveTime,
                  style: TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 14,
                    color: isTaken
                        ? Colors.green.shade900
                        : (isSkipped
                            ? Colors.grey.shade700
                            : (statusInfo.isLate ? Colors.red.shade900 : Colors.black87)),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      dose.medicationName ?? 'Lek',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                        decoration: (isTaken || isSkipped) ? TextDecoration.lineThrough : null,
                        color: (isTaken || isSkipped) ? Colors.grey.shade600 : Colors.black87,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      '${dose.formattedDose} · ${dose.therapyName ?? "Terapia"}',
                      style: TextStyle(color: Colors.grey.shade800, fontSize: 13),
                    ),
                    if (_selectedProfile == null && _profiles.length > 1) ...[
                      const SizedBox(height: 5),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: personColor.withOpacity(0.12),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: personColor.withOpacity(0.4)),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Container(
                              width: 8,
                              height: 8,
                              decoration: BoxDecoration(
                                color: personColor,
                                shape: BoxShape.circle,
                              ),
                            ),
                            const SizedBox(width: 6),
                            Text(
                              personName,
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w700,
                                color: Colors.grey.shade900,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              PopupMenuButton<String>(
                tooltip: 'Więcej opcji dawki',
                icon: Icon(Icons.more_vert, color: Colors.grey.shade700),
                onSelected: (value) async {
                  if (value == 'note') {
                    await _showDoseNoteDialog(dose);
                  } else if (value == 'skip') {
                    final confirmed = await confirmSkipDoseDialog(context, dose);
                    if (confirmed && mounted) {
                      await DatabaseService.instance.markDoseAsSkipped(dose.id);
                      if (mounted) {
                        showDoseUndoSnackBar(
                          context,
                          message: 'Pominięto: ${dose.medicationName ?? "Lek"}',
                          doseId: dose.id,
                        );
                      }
                    }
                  } else if (value == 'undo') {
                    await DatabaseService.instance.undoDoseStatus(dose.id);
                  }
                },
                itemBuilder: (_) => [
                  PopupMenuItem(
                    value: 'note',
                    child: Row(
                      children: [
                        Icon(hasNotes ? Icons.sticky_note_2 : Icons.edit_note_outlined, size: 20),
                        const SizedBox(width: 10),
                        Text(hasNotes ? 'Edytuj notatkę' : 'Dodaj notatkę'),
                      ],
                    ),
                  ),
                  if (!isTaken && !isSkipped)
                    const PopupMenuItem(
                      value: 'skip',
                      child: Row(
                        children: [
                          Icon(Icons.do_not_disturb_on_outlined, size: 20),
                          SizedBox(width: 10),
                          Text('Pomiń dawkę'),
                        ],
                      ),
                    )
                  else
                    const PopupMenuItem(
                      value: 'undo',
                      child: Row(
                        children: [
                          Icon(Icons.undo, size: 20),
                          SizedBox(width: 10),
                          Text('Cofnij status'),
                        ],
                      ),
                    ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            decoration: BoxDecoration(
              color: statusInfo.backgroundColor,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(statusInfo.icon, size: 15, color: statusInfo.color),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    statusInfo.label,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: statusInfo.color,
                    ),
                  ),
                ),
              ],
            ),
          ),
          if (hasInstructions) ...[
            const SizedBox(height: 8),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(Icons.info_outline, size: 16, color: Colors.teal.shade800),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    dose.instructions!.trim(),
                    style: TextStyle(
                      fontSize: 13,
                      color: Colors.teal.shade900,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
              ],
            ),
          ],
          if (hasNotes) ...[
            const SizedBox(height: 8),
            InkWell(
              onTap: () => _showDoseNoteDialog(dose),
              borderRadius: BorderRadius.circular(8),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                decoration: BoxDecoration(
                  color: Colors.amber.shade50,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.amber.shade300),
                ),
                child: Row(
                  children: [
                    Icon(Icons.sticky_note_2_outlined, size: 16, color: Colors.brown.shade800),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        dose.notes!.trim(),
                        style: TextStyle(fontSize: 13, color: Colors.brown.shade900),
                      ),
                    ),
                    Icon(Icons.edit, size: 14, color: Colors.brown.shade800),
                  ],
                ),
              ),
            ),
          ],
          if (!isTaken && !isSkipped) ...[
            const SizedBox(height: 12),
            ValueListenableBuilder<AppPreferences>(
              valueListenable: AppPreferencesController.instance.notifier,
              builder: (context, prefs, _) {
                final btnHeight = prefs.simpleModeEnabled ? 56.0 : 48.0;
                final labelSize = prefs.simpleModeEnabled ? 16.5 : 15.0;
                return Row(
                  children: [
                    Expanded(
                      flex: 2,
                      child: Semantics(
                        button: true,
                        label: 'Oznacz jako przyjęte: ${dose.medicationName ?? "Lek"}',
                        child: ElevatedButton.icon(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: const Color(0xFF0F766E),
                            foregroundColor: Colors.white,
                            minimumSize: Size(0, btnHeight),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          icon: Icon(Icons.check, size: prefs.simpleModeEnabled ? 22 : 18),
                          label: Text(
                            'Przyjęte',
                            style: TextStyle(fontWeight: FontWeight.bold, fontSize: labelSize),
                          ),
                          onPressed: () async {
                            final confirmed = await confirmFutureDoseIfNeeded(context, dose);
                            if (!confirmed || !mounted) return;
                            await DatabaseService.instance.markDoseAsTaken(dose.id);
                            if (mounted) {
                              showDoseUndoSnackBar(
                                context,
                                message: 'Oznaczono jako przyjęte: ${dose.medicationName ?? "Lek"}',
                                doseId: dose.id,
                              );
                            }
                          },
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Semantics(
                        button: true,
                        label: 'Odłóż dawkę: ${dose.medicationName ?? "Lek"}',
                        child: OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            minimumSize: Size(0, btnHeight),
                            foregroundColor: Colors.grey.shade900,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          icon: Icon(Icons.snooze, size: prefs.simpleModeEnabled ? 20 : 18),
                          label: Text(
                            'Odłóż',
                            style: TextStyle(fontSize: prefs.simpleModeEnabled ? 15 : 14, fontWeight: FontWeight.w600),
                          ),
                          onPressed: () {
                            SnoozeBottomSheet.show(
                              context,
                              medicationName: dose.medicationName ?? 'Lek',
                              onSnoozeSelected: (mins) async {
                                await DatabaseService.instance.snoozeDose(dose.id, mins);
                                if (mounted) {
                                  showDoseUndoSnackBar(
                                    context,
                                    message: 'Odłożono o $mins min: ${dose.medicationName ?? "Lek"}',
                                    doseId: dose.id,
                                  );
                                }
                              },
                            );
                          },
                        ),
                      ),
                    ),
                  ],
                );
              },
            ),
          ] else ...[
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                style: TextButton.styleFrom(
                  foregroundColor: Colors.teal.shade800,
                  minimumSize: const Size(0, 48),
                ),
                icon: const Icon(Icons.undo, size: 18),
                label: const Text('Cofnij', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
                onPressed: () async {
                  await DatabaseService.instance.undoDoseStatus(dose.id);
                },
              ),
            ),
          ],
        ],
      ),
    );
  }
}
