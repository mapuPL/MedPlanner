import 'package:flutter/material.dart';
import '../services/database_service.dart';
import '../services/notification_service.dart';

class NotificationPermissionSheet extends StatefulWidget {
  final bool isFirstMedicationOnboarding;

  const NotificationPermissionSheet({
    super.key,
    this.isFirstMedicationOnboarding = false,
  });

  static Future<NotificationPermissionStatus?> show(
    BuildContext context, {
    bool isFirstMedicationOnboarding = false,
  }) {
    return showModalBottomSheet<NotificationPermissionStatus>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => NotificationPermissionSheet(
        isFirstMedicationOnboarding: isFirstMedicationOnboarding,
      ),
    );
  }

  @override
  State<NotificationPermissionSheet> createState() => _NotificationPermissionSheetState();
}

class _NotificationPermissionSheetState extends State<NotificationPermissionSheet> {
  bool _isRequesting = false;
  bool _isTesting = false;
  NotificationPermissionStatus? _status;

  @override
  void initState() {
    super.initState();
    _checkStatus();
  }

  Future<void> _checkStatus() async {
    final status = await NotificationService.instance.getPermissionStatus();
    if (mounted) {
      setState(() => _status = status);
    }
  }

  Future<void> _requestPermissions() async {
    setState(() => _isRequesting = true);
    await DatabaseService.instance.setSetting(
      DatabaseService.settingOnboardingPermissionsPrompted,
      '1',
    );
    final status = await NotificationService.instance.requestPermissions();
    if (!mounted) return;
    setState(() {
      _status = status;
      _isRequesting = false;
    });
    if (status.allGranted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: const Text('Przypomnienia są włączone i gotowe do działania.'),
          backgroundColor: Colors.teal.shade800,
          duration: const Duration(seconds: 4),
        ),
      );
      Navigator.pop(context, status);
    }
  }

  Future<void> _skip() async {
    await DatabaseService.instance.setSetting(
      DatabaseService.settingOnboardingPermissionsPrompted,
      '1',
    );
    if (mounted) {
      Navigator.pop(context, _status);
    }
  }

  Future<void> _runTest() async {
    setState(() => _isTesting = true);
    try {
      await NotificationService.instance.scheduleTestBackgroundNotification(secondsDelay: 5);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text('Testowe przypomnienie pojawi się za 5 sekund. Możesz zablokować telefon.'),
            backgroundColor: Colors.teal.shade800,
            duration: const Duration(seconds: 5),
          ),
        );
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text('Nie udało się zaplanować testu. Sprawdź, czy powiadomienia są włączone w telefonie.'),
            backgroundColor: Colors.red.shade700,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isTesting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final notificationsMissing = _status != null && !_status!.notificationsEnabled;
    final exactMissing = _status != null && !_status!.exactAlarmsEnabled;

    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          20,
          12,
          20,
          20 + MediaQuery.of(context).viewInsets.bottom,
        ),
        child: SingleChildScrollView(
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
              const SizedBox(height: 16),
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: Colors.teal.shade50,
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Icon(Icons.notifications_active_outlined, color: Colors.teal.shade800, size: 28),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      widget.isFirstMedicationOnboarding
                          ? 'Chcesz otrzymywać przypomnienia o leku?'
                          : 'Przypomnienia o lekach',
                      style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Text(
                'MedPlaner wyśle głośne przypomnienie o wybranej godzinie — także wtedy, gdy telefon jest zablokowany, a aplikacja zamknięta.',
                style: TextStyle(fontSize: 14, color: Colors.grey.shade800, height: 1.45),
              ),
              const SizedBox(height: 14),
              if (notificationsMissing || exactMissing) ...[
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.orange.shade50,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: Colors.orange.shade300),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Co warto teraz włączyć:',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.bold,
                          color: Colors.orange.shade900,
                        ),
                      ),
                      const SizedBox(height: 6),
                      if (notificationsMissing)
                        Text(
                          '• Powiadomienia dla aplikacji MedPlaner',
                          style: TextStyle(fontSize: 13, color: Colors.grey.shade900),
                        ),
                      if (exactMissing)
                        Text(
                          '• Dokładne godziny alarmów (bez opóźnień)',
                          style: TextStyle(fontSize: 13, color: Colors.grey.shade900),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
              ],
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFF4F7F7),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: Colors.grey.shade300),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Jeśli przypomnienia nie przychodzą na Twoim telefonie:',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.bold,
                        color: Colors.grey.shade900,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      '1. Otwórz Ustawienia telefonu → Aplikacje → MedPlaner → Powiadomienia i włącz je.',
                      style: TextStyle(fontSize: 13, color: Colors.grey.shade800, height: 1.35),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '2. W sekcji Bateria wybierz „Bez ograniczeń”.',
                      style: TextStyle(fontSize: 13, color: Colors.grey.shade800, height: 1.35),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '3. Na telefonach Xiaomi lub Huawei włącz dodatkowo „Autostart”.',
                      style: TextStyle(fontSize: 13, color: Colors.grey.shade800, height: 1.35),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0F766E),
                    foregroundColor: Colors.white,
                    minimumSize: const Size(double.infinity, 50),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed: _isRequesting ? null : _requestPermissions,
                  icon: const Icon(Icons.notifications_active),
                  label: Text(
                    _isRequesting ? 'Sprawdzam uprawnienia...' : 'Włącz przypomnienia',
                    style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
                  ),
                ),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(0, 48),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      onPressed: _isTesting ? null : _runTest,
                      icon: const Icon(Icons.timer_outlined, size: 18),
                      label: Text(
                        _isTesting ? 'Planuję...' : 'Test za 5 s',
                        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextButton(
                      style: TextButton.styleFrom(
                        minimumSize: const Size(0, 48),
                        foregroundColor: Colors.grey.shade700,
                      ),
                      onPressed: _skip,
                      child: Text(
                        widget.isFirstMedicationOnboarding ? 'Nie teraz' : 'Zamknij',
                        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
