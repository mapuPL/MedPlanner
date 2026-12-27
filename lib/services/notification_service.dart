import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/data/latest_all.dart' as tz;
import 'package:timezone/timezone.dart' as tz;
import 'package:flutter_timezone/flutter_timezone.dart';
import '../models/dose_log.dart';
import 'database_service.dart';

class NotificationPermissionStatus {
  final bool notificationsEnabled;
  final bool exactAlarmsEnabled;

  const NotificationPermissionStatus({
    required this.notificationsEnabled,
    required this.exactAlarmsEnabled,
  });

  bool get allGranted => notificationsEnabled && exactAlarmsEnabled;
}

class NotificationService {
  static final NotificationService instance = NotificationService._internal();
  NotificationService._internal();

  final FlutterLocalNotificationsPlugin _notificationsPlugin = FlutterLocalNotificationsPlugin();
  final ValueNotifier<String?> pendingDoseHighlightNotifier = ValueNotifier<String?>(null);

  static const String channelId = 'medication_reminders_exact';
  static const String channelName = 'Przypomnienia o Lekach';
  static const String channelDesc = 'Dokładne alarmy o porach przyjmowania leków';

  static const String actionTake = 'ACTION_TAKE';
  static const String actionSnooze5 = 'ACTION_SNOOZE_5';
  static const String actionSnooze15 = 'ACTION_SNOOZE_15';
  static const String actionSnooze30 = 'ACTION_SNOOZE_30';
  static const int testNotificationId = 999999;
  static const int backupReminderNotificationId = 999998;
  static const String backupChannelId = 'backup_alerts_channel';

  static int _doseNotificationId(String doseId) => doseId.hashCode & 0x7fffffff;
  static int _snoozeNotificationId(String doseId) => ('${doseId}_snooze').hashCode & 0x7fffffff;
  static int _followupNotificationId(String doseId) => ('${doseId}_followup').hashCode & 0x7fffffff;

  void clearPendingDoseHighlight() {
    pendingDoseHighlightNotifier.value = null;
  }

  Future<void> initialize({
    Function(String doseId)? onDoseTaken,
    Function(String doseId)? onNotificationTap,
    bool requestPermissionsOnStartup = false,
  }) async {
    tz.initializeTimeZones();
    try {
      final TimezoneInfo currentTimeZone = await FlutterTimezone.getLocalTimezone();
      tz.setLocalLocation(tz.getLocation(currentTimeZone.identifier));
    } catch (_) {
      tz.setLocalLocation(tz.getLocation('Europe/Warsaw'));
    }

    const AndroidInitializationSettings androidSettings =
        AndroidInitializationSettings('@mipmap/ic_launcher');

    const InitializationSettings initSettings = InitializationSettings(android: androidSettings);

    await _notificationsPlugin.initialize(
      initSettings,
      onDidReceiveNotificationResponse: (NotificationResponse response) async {
        final payload = response.payload;
        if (payload == null || payload.isEmpty) return;

        if (response.actionId == actionTake) {
          await DatabaseService.instance.markDoseAsTaken(payload);
          await cancelNotificationForDose(payload);
          await rescheduleAllUpcomingDoses();
          if (onDoseTaken != null) onDoseTaken(payload);
        } else if (response.actionId == actionSnooze5) {
          await DatabaseService.instance.snoozeDose(payload, 5);
          await cancelNotificationForDose(payload);
          await rescheduleAllUpcomingDoses();
        } else if (response.actionId == actionSnooze15) {
          await DatabaseService.instance.snoozeDose(payload, 15);
          await cancelNotificationForDose(payload);
          await rescheduleAllUpcomingDoses();
        } else if (response.actionId == actionSnooze30) {
          await DatabaseService.instance.snoozeDose(payload, 30);
          await cancelNotificationForDose(payload);
          await rescheduleAllUpcomingDoses();
        } else if (response.actionId == null || response.actionId!.isEmpty) {
          pendingDoseHighlightNotifier.value = payload;
          if (onNotificationTap != null) onNotificationTap(payload);
        }
      },
    );

    // Obsługa zimnego startu aplikacji po dotknięciu powiadomienia
    try {
      final launchDetails = await _notificationsPlugin.getNotificationAppLaunchDetails();
      if (launchDetails != null && launchDetails.didNotificationLaunchApp) {
        final response = launchDetails.notificationResponse;
        final payload = response?.payload;
        if (payload != null &&
            payload.isNotEmpty &&
            (response?.actionId == null || response!.actionId!.isEmpty)) {
          pendingDoseHighlightNotifier.value = payload;
          if (onNotificationTap != null) onNotificationTap(payload);
        }
      }
    } catch (_) {}

    if (requestPermissionsOnStartup) {
      await requestPermissions();
    }
  }

  Future<NotificationPermissionStatus> getPermissionStatus() async {
    try {
      final androidImpl = _notificationsPlugin.resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin>();
      if (androidImpl == null) {
        return const NotificationPermissionStatus(
          notificationsEnabled: true,
          exactAlarmsEnabled: true,
        );
      }
      final notificationsEnabled = await androidImpl.areNotificationsEnabled() ?? true;
      final exactAlarmsEnabled = await androidImpl.canScheduleExactNotifications() ?? true;
      return NotificationPermissionStatus(
        notificationsEnabled: notificationsEnabled,
        exactAlarmsEnabled: exactAlarmsEnabled,
      );
    } catch (_) {
      return const NotificationPermissionStatus(
        notificationsEnabled: true,
        exactAlarmsEnabled: true,
      );
    }
  }

  Future<NotificationPermissionStatus> requestPermissions() async {
    try {
      final androidImpl = _notificationsPlugin.resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin>();
      if (androidImpl != null) {
        await androidImpl.requestNotificationsPermission();
        await androidImpl.requestExactAlarmsPermission();
      }
    } catch (_) {}
    final status = await getPermissionStatus();
    if (status.notificationsEnabled) {
      await rescheduleAllUpcomingDoses();
    }
    return status;
  }

  Future<void> scheduleExactDoseNotification({
    required int notificationId,
    required String doseId,
    required String medicationName,
    required String doseAmount,
    required String therapyName,
    String? profileName,
    String? instructions,
    required DateTime scheduledDateTime,
  }) async {
    final tz.TZDateTime tzTime = tz.TZDateTime.from(scheduledDateTime, tz.local);
    if (tzTime.isBefore(tz.TZDateTime.now(tz.local))) return;

    final trimmedProfile = profileName?.trim() ?? '';
    final titleText = trimmedProfile.isNotEmpty
        ? '💊 Czas na lek — $trimmedProfile'
        : '💊 Czas na lek: $medicationName';

    final trimmedInst = instructions?.trim() ?? '';
    final baseBody = '$medicationName · $doseAmount ($therapyName)';
    final bodyText = trimmedInst.isNotEmpty ? '$baseBody · $trimmedInst' : baseBody;

    final androidDetails = AndroidNotificationDetails(
      channelId,
      channelName,
      channelDescription: channelDesc,
      importance: Importance.max,
      priority: Priority.high,
      fullScreenIntent: true,
      category: AndroidNotificationCategory.alarm,
      styleInformation: BigTextStyleInformation(bodyText),
      actions: const <AndroidNotificationAction>[
        AndroidNotificationAction(
          actionTake,
          'Przyjęte',
          showsUserInterface: false,
          cancelNotification: true,
        ),
        AndroidNotificationAction(
          actionSnooze15,
          'Odłóż (15 min)',
          showsUserInterface: false,
          cancelNotification: true,
        ),
      ],
    );

    await _notificationsPlugin.zonedSchedule(
      notificationId,
      titleText,
      bodyText,
      tzTime,
      NotificationDetails(android: androidDetails),
      androidScheduleMode: AndroidScheduleMode.exactAllowWhileIdle,
      payload: doseId,
    );
  }

  Future<void> scheduleSnoozeNotification({
    required String doseId,
    required String title,
    required String body,
    required int minutes,
  }) async {
    final scheduledTime = tz.TZDateTime.now(tz.local).add(Duration(minutes: minutes));
    final notificationId = _snoozeNotificationId(doseId);

    final androidDetails = AndroidNotificationDetails(
      channelId,
      channelName,
      channelDescription: channelDesc,
      importance: Importance.max,
      priority: Priority.high,
      fullScreenIntent: true,
      category: AndroidNotificationCategory.alarm,
      styleInformation: BigTextStyleInformation(body),
      actions: const <AndroidNotificationAction>[
        AndroidNotificationAction(actionTake, 'Przyjęte', showsUserInterface: false, cancelNotification: true),
        AndroidNotificationAction(actionSnooze15, 'Odłóż (15 min)', showsUserInterface: false, cancelNotification: true),
      ],
    );

    await _notificationsPlugin.zonedSchedule(
      notificationId,
      title,
      body,
      scheduledTime,
      NotificationDetails(android: androidDetails),
      androidScheduleMode: AndroidScheduleMode.exactAllowWhileIdle,
      payload: doseId,
    );
  }

  /// Anuluje zaplanowane powiadomienie główne, odroczone oraz ponowne (eskalujące) dla podanej dawki
  Future<void> cancelNotificationForDose(String doseId) async {
    try {
      await _notificationsPlugin.cancel(_doseNotificationId(doseId));
      await _notificationsPlugin.cancel(_snoozeNotificationId(doseId));
      await _notificationsPlugin.cancel(_followupNotificationId(doseId));
    } catch (_) {}
  }

  Future<void> scheduleFollowupDoseNotification({
    required String doseId,
    required String medicationName,
    required String doseAmount,
    required String therapyName,
    String? profileName,
    required DateTime followupDateTime,
    required int delayMinutes,
  }) async {
    final tz.TZDateTime tzTime = tz.TZDateTime.from(followupDateTime, tz.local);
    if (tzTime.isBefore(tz.TZDateTime.now(tz.local))) return;

    final trimmedProfile = profileName?.trim() ?? '';
    final titleText = trimmedProfile.isNotEmpty
        ? '🔔 Ponowne przypomnienie — $trimmedProfile'
        : '🔔 Ponowne przypomnienie o dawce';
    final bodyText =
        'Minęło $delayMinutes min: $medicationName · $doseAmount ($therapyName). Czy dawka została przyjęta?';

    final androidDetails = AndroidNotificationDetails(
      channelId,
      channelName,
      channelDescription: channelDesc,
      importance: Importance.high,
      priority: Priority.high,
      category: AndroidNotificationCategory.reminder,
      styleInformation: BigTextStyleInformation(bodyText),
      actions: const <AndroidNotificationAction>[
        AndroidNotificationAction(
          actionTake,
          'Przyjęte',
          showsUserInterface: false,
          cancelNotification: true,
        ),
        AndroidNotificationAction(
          actionSnooze15,
          'Odłóż (15 min)',
          showsUserInterface: false,
          cancelNotification: true,
        ),
      ],
    );

    await _notificationsPlugin.zonedSchedule(
      _followupNotificationId(doseId),
      titleText,
      bodyText,
      tzTime,
      NotificationDetails(android: androidDetails),
      androidScheduleMode: AndroidScheduleMode.exactAllowWhileIdle,
      payload: doseId,
    );
  }

  /// Przelicza i planuje dokładne alarmy w tle dla wszystkich nadchodzących dawek (dzisiaj + 6 dni)
  /// Działa w trybie exactAllowWhileIdle, dzięki czemu budzi urządzenie nawet w trybie uśpienia (Doze mode)
  Future<void> rescheduleAllUpcomingDoses() async {
    try {
      final pending = await _notificationsPlugin.pendingNotificationRequests();
      for (final req in pending) {
        if (req.id != testNotificationId) {
          await _notificationsPlugin.cancel(req.id);
        }
      }

      final now = DateTime.now();
      final followupMinutes = await DatabaseService.instance.getFollowupReminderMinutes();

      // Przelicz powiadomienia na dzisiaj oraz kolejne 6 dni w przód (łącznie 7 dni)
      for (int i = 0; i < 7; i++) {
        final targetDate = now.add(Duration(days: i));
        final doses = await DatabaseService.instance.getDosesForDate(targetDate);

        for (final dose in doses) {
          if (dose.status == DoseStatus.taken || dose.status == DoseStatus.skipped) continue;

          DateTime scheduledAt;
          int notifId;
          final bool isSnoozed = dose.status == DoseStatus.snoozed && dose.snoozedUntil != null;

          if (isSnoozed) {
            final parts = dose.snoozedUntil!.split(':');
            if (parts.length >= 2) {
              final alarmBaseDate = dose.snoozedUntil!.compareTo(dose.scheduledTime) < 0
                  ? targetDate.add(const Duration(days: 1))
                  : targetDate;
              scheduledAt = DateTime(
                alarmBaseDate.year,
                alarmBaseDate.month,
                alarmBaseDate.day,
                int.tryParse(parts[0]) ?? 8,
                int.tryParse(parts[1]) ?? 0,
              );
              notifId = _snoozeNotificationId(dose.id);
            } else {
              continue;
            }
          } else {
            final parts = dose.scheduledTime.split(':');
            scheduledAt = DateTime(
              targetDate.year,
              targetDate.month,
              targetDate.day,
              int.tryParse(parts[0]) ?? 8,
              int.tryParse(parts[1]) ?? 0,
            );
            notifId = _doseNotificationId(dose.id);
          }

          if (scheduledAt.isAfter(now)) {
            await scheduleExactDoseNotification(
              notificationId: notifId,
              doseId: dose.id,
              medicationName: dose.medicationName ?? 'Lek',
              doseAmount: dose.formattedDose,
              therapyName: dose.therapyName ?? 'Terapia',
              profileName: dose.profileName,
              instructions: dose.instructions,
              scheduledDateTime: scheduledAt,
            );
          }

          if (!isSnoozed && followupMinutes > 0) {
            final followupAt = scheduledAt.add(Duration(minutes: followupMinutes));
            if (followupAt.isAfter(now)) {
              await scheduleFollowupDoseNotification(
                doseId: dose.id,
                medicationName: dose.medicationName ?? 'Lek',
                doseAmount: dose.formattedDose,
                therapyName: dose.therapyName ?? 'Terapia',
                profileName: dose.profileName,
                followupDateTime: followupAt,
                delayMinutes: followupMinutes,
              );
            }
          }
        }
      }
    } catch (_) {}
  }

  /// Natychmiastowy test działania w tle – za x sekund (np. 5s)
  /// Bez przycisków akcji, ponieważ to powiadomienie testowe nie jest powiązane z konkretną dawką.
  Future<void> scheduleTestBackgroundNotification({int secondsDelay = 5}) async {
    final tz.TZDateTime tzTime = tz.TZDateTime.now(tz.local).add(Duration(seconds: secondsDelay));
    const androidDetails = AndroidNotificationDetails(
      channelId,
      channelName,
      channelDescription: channelDesc,
      importance: Importance.max,
      priority: Priority.high,
      fullScreenIntent: true,
      category: AndroidNotificationCategory.alarm,
      styleInformation: BigTextStyleInformation(
        'To jest powiadomienie testowe — przypomnienia MedPlaner działają poprawnie także przy wyłączonej aplikacji.',
      ),
    );

    await _notificationsPlugin.zonedSchedule(
      testNotificationId,
      '🔔 Test przypomnienia MedPlaner',
      'To jest powiadomienie testowe — przypomnienia MedPlaner działają poprawnie nawet przy wyłączonej aplikacji.',
      tzTime,
      const NotificationDetails(android: androidDetails),
      androidScheduleMode: AndroidScheduleMode.exactAllowWhileIdle,
    );
  }

  /// Jednorazowe, łagodne powiadomienie z apteczki (niski zapas lub kończący się termin ważności)
  Future<void> showCabinetAlertNotification({
    required int id,
    required String title,
    required String body,
  }) async {
    try {
      final androidDetails = AndroidNotificationDetails(
        'cabinet_alerts_channel',
        'Alerty apteczki',
        channelDescription: 'Jednorazowe powiadomienia o niskim zapasie i terminie ważności leków',
        importance: Importance.defaultImportance,
        priority: Priority.defaultPriority,
        styleInformation: BigTextStyleInformation(body),
      );
      await _notificationsPlugin.show(
        id,
        title,
        body,
        NotificationDetails(android: androidDetails),
      );
    } catch (_) {}
  }

  /// Dyskretne powiadomienie przypominające o wykonaniu kopii zapasowej (np. po 30 dniach)
  Future<void> showBackupReminderNotification() async {
    try {
      const body =
          'Minęło ponad 30 dni od ostatniej kopii zapasowej. Zapisz kopię w zakładce „Kopia”, aby bezpiecznie chronić swoje dane.';
      const androidDetails = AndroidNotificationDetails(
        backupChannelId,
        'Przypomnienia o kopii',
        channelDescription: 'Łagodne przypomnienia o regularnym zapisywaniu kopii zapasowej',
        importance: Importance.defaultImportance,
        priority: Priority.defaultPriority,
        styleInformation: BigTextStyleInformation(body),
      );
      await _notificationsPlugin.show(
        backupReminderNotificationId,
        'Zrób kopię zapasową MedPlaner',
        body,
        const NotificationDetails(android: androidDetails),
      );
    } catch (_) {}
  }
}
