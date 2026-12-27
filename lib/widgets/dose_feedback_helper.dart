import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../models/dose_log.dart';
import '../services/database_service.dart';

class DoseStatusPresentation {
  final String label;
  final Color color;
  final Color backgroundColor;
  final IconData icon;
  final bool isLate;

  const DoseStatusPresentation({
    required this.label,
    required this.color,
    required this.backgroundColor,
    required this.icon,
    this.isLate = false,
  });
}

DateTime parseScheduledDateTime(DoseLog dose) {
  final dateParts = dose.scheduledDate.split('-');
  final timeParts = dose.scheduledTime.split(':');
  final year = dateParts.isNotEmpty ? (int.tryParse(dateParts[0]) ?? DateTime.now().year) : DateTime.now().year;
  final month = dateParts.length > 1 ? (int.tryParse(dateParts[1]) ?? DateTime.now().month) : DateTime.now().month;
  final day = dateParts.length > 2 ? (int.tryParse(dateParts[2]) ?? DateTime.now().day) : DateTime.now().day;
  final hour = timeParts.isNotEmpty ? (int.tryParse(timeParts[0]) ?? 8) : 8;
  final minute = timeParts.length > 1 ? (int.tryParse(timeParts[1]) ?? 0) : 0;
  return DateTime(year, month, day, hour, minute);
}

String _formatDurationPl(Duration duration) {
  final totalMinutes = duration.inMinutes.abs();
  if (totalMinutes < 1) return 'teraz';
  if (totalMinutes < 60) return '$totalMinutes min';
  final hours = totalMinutes ~/ 60;
  final mins = totalMinutes % 60;
  if (hours >= 24) {
    final days = hours ~/ 24;
    if (days == 1) return '1 dzień';
    return '$days dni';
  }
  if (mins == 0) return '$hours godz.';
  return '$hours godz. $mins min';
}

DoseStatusPresentation buildDoseStatusPresentation(DoseLog dose) {
  if (dose.status == DoseStatus.taken) {
    final takenLabel = dose.actualTakenTime != null
        ? 'Wzięte o ${DateFormat('HH:mm').format(dose.actualTakenTime!)}'
        : 'Przyjęte';
    return DoseStatusPresentation(
      label: takenLabel,
      color: Colors.green.shade800,
      backgroundColor: Colors.green.shade50,
      icon: Icons.check_circle,
    );
  }

  if (dose.status == DoseStatus.skipped) {
    return DoseStatusPresentation(
      label: 'Pominięte',
      color: Colors.grey.shade700,
      backgroundColor: Colors.grey.shade200,
      icon: Icons.do_not_disturb_on_outlined,
    );
  }

  if (dose.status == DoseStatus.snoozed && dose.snoozedUntil != null && dose.snoozedUntil!.isNotEmpty) {
    return DoseStatusPresentation(
      label: 'Odłożona do ${dose.snoozedUntil} (była ${dose.scheduledTime})',
      color: Colors.orange.shade900,
      backgroundColor: Colors.orange.shade50,
      icon: Icons.snooze,
    );
  }

  final now = DateTime.now();
  final scheduled = parseScheduledDateTime(dose);
  final today = DateTime(now.year, now.month, now.day);
  final schedDay = DateTime(scheduled.year, scheduled.month, scheduled.day);
  final diff = scheduled.difference(now);

  if (schedDay.isAfter(today)) {
    return DoseStatusPresentation(
      label: 'Do przyjęcia',
      color: Colors.blue.shade800,
      backgroundColor: Colors.blue.shade50,
      icon: Icons.schedule,
    );
  }

  if (schedDay.isBefore(today)) {
    return DoseStatusPresentation(
      label: 'Spóźniona o ${_formatDurationPl(now.difference(scheduled))}',
      color: Colors.red.shade800,
      backgroundColor: Colors.red.shade50,
      icon: Icons.warning_amber_rounded,
      isLate: true,
    );
  }

  if (diff.inMinutes > 15) {
    return DoseStatusPresentation(
      label: 'Za ${_formatDurationPl(diff)}',
      color: Colors.blue.shade800,
      backgroundColor: Colors.blue.shade50,
      icon: Icons.schedule,
    );
  }

  if (diff.inMinutes >= -15) {
    return DoseStatusPresentation(
      label: 'Teraz',
      color: Colors.teal.shade900,
      backgroundColor: Colors.teal.shade50,
      icon: Icons.notifications_active_outlined,
    );
  }

  return DoseStatusPresentation(
    label: 'Spóźniona o ${_formatDurationPl(now.difference(scheduled))}',
    color: Colors.red.shade800,
    backgroundColor: Colors.red.shade50,
    icon: Icons.warning_amber_rounded,
    isLate: true,
  );
}

Future<bool> confirmFutureDoseIfNeeded(BuildContext context, DoseLog dose) async {
  final now = DateTime.now();
  final scheduled = parseScheduledDateTime(dose);
  final today = DateTime(now.year, now.month, now.day);
  final schedDay = DateTime(scheduled.year, scheduled.month, scheduled.day);

  final isFutureDay = schedDay.isAfter(today);
  final isLaterToday = schedDay == today && scheduled.difference(now).inMinutes > 60;
  if (!isFutureDay && !isLaterToday) return true;

  final dateLabel = isFutureDay
      ? DateFormat('d MMMM', 'pl_PL').format(scheduled)
      : 'dziś';
  final tomorrowCheck = schedDay == today.add(const Duration(days: 1));
  final whenText = tomorrowCheck
      ? 'jutro o ${dose.scheduledTime}'
      : '$dateLabel o ${dose.scheduledTime}';

  final confirmed = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Row(
        children: [
          Icon(Icons.schedule, color: Colors.orange),
          SizedBox(width: 8),
          Expanded(
            child: Text(
              'To przyszła dawka',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
            ),
          ),
        ],
      ),
      content: Text(
        'Ta dawka leku „${dose.medicationName ?? "Lek"}” jest zaplanowana na $whenText.\n\nNa pewno chcesz oznaczyć ją jako przyjętą już teraz?',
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
            backgroundColor: const Color(0xFF0F766E),
            foregroundColor: Colors.white,
            minimumSize: const Size(0, 48),
          ),
          onPressed: () => Navigator.pop(ctx, true),
          child: const Text('Tak, przyjęte'),
        ),
      ],
    ),
  );
  return confirmed == true;
}

Future<bool> confirmSkipDoseDialog(BuildContext context, DoseLog dose) async {
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text(
        'Pominąć tę dawkę?',
        style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
      ),
      content: Text(
        'Dawka leku „${dose.medicationName ?? "Lek"}” (${dose.effectiveTime}) zostanie oznaczona jako pominięta. Możesz to później cofnąć.',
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
            backgroundColor: Colors.grey.shade800,
            foregroundColor: Colors.white,
            minimumSize: const Size(0, 48),
          ),
          onPressed: () => Navigator.pop(ctx, true),
          child: const Text('Pomiń dawkę'),
        ),
      ],
    ),
  );
  return confirmed == true;
}

void showDoseUndoSnackBar(
  BuildContext context, {
  required String message,
  required String doseId,
}) {
  final messenger = ScaffoldMessenger.of(context);
  messenger.hideCurrentSnackBar();
  messenger.showSnackBar(
    SnackBar(
      content: Text(message, style: const TextStyle(fontSize: 14)),
      duration: const Duration(seconds: 6),
      backgroundColor: Colors.teal.shade900,
      action: SnackBarAction(
        label: 'Cofnij',
        textColor: Colors.amber.shade200,
        onPressed: () async {
          await DatabaseService.instance.undoDoseStatus(doseId);
        },
      ),
    ),
  );
}
