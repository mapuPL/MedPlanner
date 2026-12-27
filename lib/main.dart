import 'package:flutter/material.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'screens/home_screen.dart';
import 'screens/calendar_screen.dart';
import 'screens/cabinet_screen.dart';
import 'screens/therapies_screen.dart';
import 'screens/backup_sync_screen.dart';
import 'screens/meds_hub_screen.dart';
import 'screens/more_settings_screen.dart';
import 'services/app_preferences.dart';
import 'services/database_service.dart';
import 'services/notification_service.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('pl_PL', null);

  await DatabaseService.instance.database;
  await DatabaseService.instance.loadSavedSelectedProfile();
  await AppPreferencesController.instance.load();
  try {
    await NotificationService.instance.initialize(
      requestPermissionsOnStartup: false,
    );
    await NotificationService.instance.rescheduleAllUpcomingDoses();
    final shouldRemindBackup = await DatabaseService.instance.shouldShowBackupReminder();
    if (shouldRemindBackup) {
      await NotificationService.instance.showBackupReminderNotification();
      await DatabaseService.instance.markBackupReminderShown();
    }
  } catch (_) {}

  runApp(const MedPlanerApp());
}

class MedPlanerApp extends StatelessWidget {
  const MedPlanerApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<AppPreferences>(
      valueListenable: AppPreferencesController.instance.notifier,
      builder: (context, prefs, _) {
        final isHighContrast = prefs.themeChoice == AppThemeChoice.highContrast;
        final lightTheme = isHighContrast
            ? AppPreferences.buildHighContrastTheme()
            : AppPreferences.buildLightTheme();
        final darkTheme = AppPreferences.buildDarkTheme();

        return MaterialApp(
          title: 'MedPlaner',
          debugShowCheckedModeBanner: false,
          theme: lightTheme,
          darkTheme: darkTheme,
          themeMode: AppPreferences.toThemeMode(prefs.themeChoice),
          builder: (context, child) {
            final mediaQuery = MediaQuery.of(context);
            final currentScale = mediaQuery.textScaler.scale(1.0);
            final boost = prefs.simpleModeEnabled ? 1.12 : 1.0;
            final clampedScale = (currentScale * boost).clamp(1.0, 2.0);
            return MediaQuery(
              data: mediaQuery.copyWith(
                textScaler: TextScaler.linear(clampedScale),
              ),
              child: child ?? const SizedBox.shrink(),
            );
          },
          home: const MainShell(),
        );
      },
    );
  }
}

class MainShell extends StatefulWidget {
  const MainShell({super.key});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _idx = 0;

  static const List<Widget> _screens5Tabs = [
    HomeScreen(),
    CalendarScreen(),
    CabinetScreen(),
    TherapiesScreen(),
    BackupSyncScreen(),
  ];

  static const List<Widget> _screens4Tabs = [
    HomeScreen(),
    CalendarScreen(),
    MedsHubScreen(),
    MoreSettingsScreen(),
  ];

  @override
  void initState() {
    super.initState();
    NotificationService.instance.pendingDoseHighlightNotifier.addListener(_onPendingNotificationTap);
    if (NotificationService.instance.pendingDoseHighlightNotifier.value != null) {
      _idx = 0;
    }
  }

  @override
  void dispose() {
    NotificationService.instance.pendingDoseHighlightNotifier.removeListener(_onPendingNotificationTap);
    super.dispose();
  }

  void _onPendingNotificationTap() {
    if (!mounted) return;
    if (NotificationService.instance.pendingDoseHighlightNotifier.value != null && _idx != 0) {
      setState(() => _idx = 0);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<AppPreferences>(
      valueListenable: AppPreferencesController.instance.notifier,
      builder: (context, prefs, _) {
        final use4Tabs = prefs.compactNav4Tabs;
        final screens = use4Tabs ? _screens4Tabs : _screens5Tabs;
        final safeIdx = _idx >= screens.length ? 0 : _idx;

        return Scaffold(
          body: IndexedStack(index: safeIdx, children: screens),
          bottomNavigationBar: Semantics(
            label: 'Dolna nawigacja aplikacji MedPlaner',
            child: NavigationBar(
              selectedIndex: safeIdx,
              onDestinationSelected: (i) => setState(() => _idx = i),
              destinations: use4Tabs
                  ? const [
                      NavigationDestination(
                        icon: Icon(Icons.today),
                        label: 'Dziś',
                        tooltip: 'Dzisiejszy harmonogram dawek',
                      ),
                      NavigationDestination(
                        icon: Icon(Icons.calendar_month),
                        label: 'Kalendarz',
                        tooltip: 'Kalendarz i historia terapii',
                      ),
                      NavigationDestination(
                        icon: Icon(Icons.medication_outlined),
                        label: 'Leki',
                        tooltip: 'Apteczka i terapie',
                      ),
                      NavigationDestination(
                        icon: Icon(Icons.menu),
                        label: 'Więcej',
                        tooltip: 'Ustawienia, raport PDF, osoby i kopia',
                      ),
                    ]
                  : const [
                      NavigationDestination(
                        icon: Icon(Icons.today),
                        label: 'Dziś',
                        tooltip: 'Dzisiejszy harmonogram dawek',
                      ),
                      NavigationDestination(
                        icon: Icon(Icons.calendar_month),
                        label: 'Kalendarz',
                        tooltip: 'Kalendarz i historia terapii',
                      ),
                      NavigationDestination(
                        icon: Icon(Icons.inventory_2_outlined),
                        label: 'Apteczka',
                        tooltip: 'Zapasy i daty ważności leków',
                      ),
                      NavigationDestination(
                        icon: Icon(Icons.healing),
                        label: 'Terapie',
                        tooltip: 'Listy leków i raport PDF',
                      ),
                      NavigationDestination(
                        icon: Icon(Icons.cloud_sync_outlined),
                        label: 'Kopia',
                        tooltip: 'Kopia zapasowa danych',
                      ),
                    ],
            ),
          ),
        );
      },
    );
  }
}
