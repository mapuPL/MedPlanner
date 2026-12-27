import 'package:flutter/material.dart';
import 'database_service.dart';
import 'notification_service.dart';

enum AppThemeChoice {
  system,
  light,
  dark,
  highContrast,
}

class AppPreferences {
  final bool simpleModeEnabled;
  final AppThemeChoice themeChoice;
  final bool compactNav4Tabs;
  final int followupReminderMinutes;
  final bool backupReminderEnabled;

  const AppPreferences({
    this.simpleModeEnabled = false,
    this.themeChoice = AppThemeChoice.light,
    this.compactNav4Tabs = false,
    this.followupReminderMinutes = 0,
    this.backupReminderEnabled = true,
  });

  AppPreferences copyWith({
    bool? simpleModeEnabled,
    AppThemeChoice? themeChoice,
    bool? compactNav4Tabs,
    int? followupReminderMinutes,
    bool? backupReminderEnabled,
  }) {
    return AppPreferences(
      simpleModeEnabled: simpleModeEnabled ?? this.simpleModeEnabled,
      themeChoice: themeChoice ?? this.themeChoice,
      compactNav4Tabs: compactNav4Tabs ?? this.compactNav4Tabs,
      followupReminderMinutes: followupReminderMinutes ?? this.followupReminderMinutes,
      backupReminderEnabled: backupReminderEnabled ?? this.backupReminderEnabled,
    );
  }

  static AppThemeChoice parseThemeChoice(String? raw) {
    switch ((raw ?? '').trim()) {
      case 'system':
        return AppThemeChoice.system;
      case 'dark':
        return AppThemeChoice.dark;
      case 'highContrast':
        return AppThemeChoice.highContrast;
      case 'light':
      default:
        return AppThemeChoice.light;
    }
  }

  static String serializeThemeChoice(AppThemeChoice choice) {
    switch (choice) {
      case AppThemeChoice.system:
        return 'system';
      case AppThemeChoice.dark:
        return 'dark';
      case AppThemeChoice.highContrast:
        return 'highContrast';
      case AppThemeChoice.light:
        return 'light';
    }
  }

  static int normalizeFollowupMinutes(int value) {
    if (value == 30) return 30;
    if (value == 60) return 60;
    return 0;
  }

  static String themeLabel(AppThemeChoice choice) {
    switch (choice) {
      case AppThemeChoice.system:
        return 'Systemowy';
      case AppThemeChoice.light:
        return 'Jasny';
      case AppThemeChoice.dark:
        return 'Ciemny';
      case AppThemeChoice.highContrast:
        return 'Wysoki kontrast';
    }
  }

  static ThemeMode toThemeMode(AppThemeChoice choice) {
    switch (choice) {
      case AppThemeChoice.system:
        return ThemeMode.system;
      case AppThemeChoice.dark:
        return ThemeMode.dark;
      case AppThemeChoice.highContrast:
      case AppThemeChoice.light:
        return ThemeMode.light;
    }
  }

  static ThemeData buildLightTheme() {
    return ThemeData(
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(
        seedColor: const Color(0xFF0F766E),
        brightness: Brightness.light,
      ),
      scaffoldBackgroundColor: const Color(0xFFF3F6F6),
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.white,
        foregroundColor: Color(0xFF111827),
        elevation: 0,
        scrolledUnderElevation: 1,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: Colors.white,
        indicatorColor: const Color(0xFFCCFBF1),
        labelTextStyle: WidgetStateProperty.all(
          const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
        ),
      ),
    );
  }

  static ThemeData buildDarkTheme() {
    final scheme = ColorScheme.fromSeed(
      seedColor: const Color(0xFF14B8A6),
      brightness: Brightness.dark,
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: const Color(0xFF0F171A),
      cardColor: const Color(0xFF182428),
      appBarTheme: const AppBarTheme(
        backgroundColor: Color(0xFF141E22),
        foregroundColor: Color(0xFFF3F4F6),
        elevation: 0,
        scrolledUnderElevation: 1,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: const Color(0xFF141E22),
        indicatorColor: const Color(0xFF115E59),
        labelTextStyle: WidgetStateProperty.all(
          const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
        ),
      ),
    );
  }

  static ThemeData buildHighContrastTheme() {
    const scheme = ColorScheme(
      brightness: Brightness.light,
      primary: Color(0xFF004D40),
      onPrimary: Colors.white,
      primaryContainer: Color(0xFFB2DFDB),
      onPrimaryContainer: Colors.black,
      secondary: Colors.black,
      onSecondary: Colors.white,
      secondaryContainer: Color(0xFFFFF59D),
      onSecondaryContainer: Colors.black,
      error: Color(0xFFB00020),
      onError: Colors.white,
      surface: Colors.white,
      onSurface: Colors.black,
      outline: Colors.black,
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: Colors.white,
      dividerColor: Colors.black,
      cardTheme: CardThemeData(
        color: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: Colors.black, width: 2),
        ),
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.white,
        foregroundColor: Colors.black,
        elevation: 0,
        scrolledUnderElevation: 0,
        shape: Border(bottom: BorderSide(color: Colors.black, width: 2)),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: Colors.black,
          side: const BorderSide(color: Colors.black, width: 2),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: Colors.white,
        indicatorColor: const Color(0xFFB2DFDB),
        labelTextStyle: WidgetStateProperty.all(
          const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: Colors.black),
        ),
      ),
    );
  }
}

class AppPreferencesController {
  AppPreferencesController._();
  static final AppPreferencesController instance = AppPreferencesController._();

  final ValueNotifier<AppPreferences> notifier = ValueNotifier<AppPreferences>(const AppPreferences());

  AppPreferences get current => notifier.value;

  Future<void> load() async {
    final db = DatabaseService.instance;
    final simpleRaw = await db.getSetting(DatabaseService.settingSimpleMode);
    final themeRaw = await db.getSetting(DatabaseService.settingThemeMode);
    final compactNavRaw = await db.getSetting(DatabaseService.settingCompactNav4Tabs);
    final followupRaw = await db.getSetting(DatabaseService.settingFollowupReminderMinutes);
    final backupRemRaw = await db.getSetting(DatabaseService.settingBackupReminderEnabled);

    final parsedFollowup = int.tryParse((followupRaw ?? '').trim()) ?? 0;

    notifier.value = AppPreferences(
      simpleModeEnabled: simpleRaw == 'true',
      themeChoice: AppPreferences.parseThemeChoice(themeRaw),
      compactNav4Tabs: compactNavRaw == 'true',
      followupReminderMinutes: AppPreferences.normalizeFollowupMinutes(parsedFollowup),
      backupReminderEnabled: backupRemRaw != 'false',
    );
  }

  Future<void> setSimpleMode(bool enabled) async {
    notifier.value = notifier.value.copyWith(simpleModeEnabled: enabled);
    await DatabaseService.instance.setSetting(
      DatabaseService.settingSimpleMode,
      enabled ? 'true' : 'false',
    );
    DatabaseService.instance.notifyDataChanged();
  }

  Future<void> setThemeChoice(AppThemeChoice choice) async {
    notifier.value = notifier.value.copyWith(themeChoice: choice);
    await DatabaseService.instance.setSetting(
      DatabaseService.settingThemeMode,
      AppPreferences.serializeThemeChoice(choice),
    );
    DatabaseService.instance.notifyDataChanged();
  }

  Future<void> setCompactNav4Tabs(bool enabled) async {
    notifier.value = notifier.value.copyWith(compactNav4Tabs: enabled);
    await DatabaseService.instance.setSetting(
      DatabaseService.settingCompactNav4Tabs,
      enabled ? 'true' : 'false',
    );
    DatabaseService.instance.notifyDataChanged();
  }

  Future<void> setFollowupReminderMinutes(int minutes) async {
    final normalized = AppPreferences.normalizeFollowupMinutes(minutes);
    notifier.value = notifier.value.copyWith(followupReminderMinutes: normalized);
    await DatabaseService.instance.setSetting(
      DatabaseService.settingFollowupReminderMinutes,
      normalized.toString(),
    );
    try {
      await NotificationService.instance.rescheduleAllUpcomingDoses();
    } catch (_) {}
    DatabaseService.instance.notifyDataChanged();
  }

  Future<void> setBackupReminderEnabled(bool enabled) async {
    notifier.value = notifier.value.copyWith(backupReminderEnabled: enabled);
    await DatabaseService.instance.setSetting(
      DatabaseService.settingBackupReminderEnabled,
      enabled ? 'true' : 'false',
    );
    DatabaseService.instance.notifyDataChanged();
  }
}
