import 'package:flutter/material.dart';
import '../services/app_preferences.dart';
import '../services/database_service.dart';
import '../widgets/notification_permission_sheet.dart';
import '../widgets/profile_manager_sheet.dart';
import '../widgets/therapy_pdf_report_sheet.dart';
import 'backup_sync_screen.dart';

/// Ekran „Więcej” / „Ustawienia” z opcjonalnym trybem prostym, motywami kontrastu,
/// przełącznikiem 4/5 zakładek, przypomnieniem eskalującym oraz skrótami do PDF, osób i kopii.
class MoreSettingsScreen extends StatelessWidget {
  final bool showBackButton;
  const MoreSettingsScreen({super.key, this.showBackButton = false});

  @override
  Widget build(BuildContext context) {
    final controller = AppPreferencesController.instance;
    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: showBackButton,
        title: const Text('Więcej i ustawienia', style: TextStyle(fontWeight: FontWeight.w800)),
      ),
      body: ValueListenableBuilder<AppPreferences>(
        valueListenable: controller.notifier,
        builder: (context, prefs, _) {
          final scheme = Theme.of(context).colorScheme;
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
            children: [
              _sectionHeader(context, 'Skróty'),
              const SizedBox(height: 8),
              Card(
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                  side: BorderSide(color: scheme.outlineVariant),
                ),
                child: Column(
                  children: [
                    ListTile(
                      leading: Icon(Icons.picture_as_pdf_outlined, color: scheme.primary),
                      title: const Text('Raport PDF dla lekarza', style: TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: const Text('Zapisz lub udostępnij historię przyjętych dawek'),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => TherapyPdfReportSheet.show(context),
                    ),
                    const Divider(height: 1),
                    ListTile(
                      leading: Icon(Icons.people_outline, color: scheme.primary),
                      title: const Text('Osoby (profile)', style: TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: const Text('Zarządzaj listami leków swoich i bliskich'),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => ProfileManagerSheet.show(
                        context,
                        onProfileCreated: (newName) => DatabaseService.instance.setSelectedProfile(newName),
                      ),
                    ),
                    const Divider(height: 1),
                    ListTile(
                      leading: Icon(Icons.cloud_sync_outlined, color: scheme.primary),
                      title: const Text('Kopia zapasowa', style: TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: const Text('Zapisz, przywróć lub zaszyfruj dane hasłem'),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => const BackupSyncScreen()),
                      ),
                    ),
                    const Divider(height: 1),
                    ListTile(
                      leading: Icon(Icons.notifications_active_outlined, color: scheme.primary),
                      title: const Text('Alarmy i uprawnienia', style: TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: const Text('Sprawdź dokładne alarmy i wyślij test'),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => NotificationPermissionSheet.show(context),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 22),
              _sectionHeader(context, 'Czytelność i wygląd'),
              const SizedBox(height: 8),
              Card(
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                  side: BorderSide(color: scheme.outlineVariant),
                ),
                child: Column(
                  children: [
                    Semantics(
                      toggled: prefs.simpleModeEnabled,
                      label: 'Tryb prosty z większymi przyciskami i mniejszą liczbą opcji na ekranie głównym',
                      child: SwitchListTile(
                        value: prefs.simpleModeEnabled,
                        onChanged: (v) => controller.setSimpleMode(v),
                        secondary: Icon(Icons.accessibility_new, color: scheme.primary),
                        title: const Text('Tryb prosty', style: TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: const Text('Większe przyciski „Przyjęte” i „Odłóż”, mniej elementów na karcie leku'),
                      ),
                    ),
                    const Divider(height: 1),
                    Semantics(
                      toggled: prefs.compactNav4Tabs,
                      label: 'Nawigacja 4 zakładek: Dziś, Kalendarz, Leki, Więcej',
                      child: SwitchListTile(
                        value: prefs.compactNav4Tabs,
                        onChanged: (v) => controller.setCompactNav4Tabs(v),
                        secondary: Icon(Icons.view_carousel_outlined, color: scheme.primary),
                        title: const Text('Prosta nawigacja (4 zakładki)', style: TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: const Text('Dziś · Kalendarz · Leki · Więcej (zamiast 5 zakładek)'),
                      ),
                    ),
                    const Divider(height: 1),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(Icons.contrast, color: scheme.primary),
                              const SizedBox(width: 14),
                              const Expanded(
                                child: Text(
                                  'Motyw i kontrast',
                                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: AppThemeChoice.values.map((choice) {
                              final selected = prefs.themeChoice == choice;
                              return ChoiceChip(
                                label: Text(AppPreferences.themeLabel(choice)),
                                selected: selected,
                                onSelected: (_) => controller.setThemeChoice(choice),
                              );
                            }).toList(),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 22),
              _sectionHeader(context, 'Przypomnienia i bezpieczeństwo'),
              const SizedBox(height: 8),
              Card(
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                  side: BorderSide(color: scheme.outlineVariant),
                ),
                child: Column(
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(Icons.repeat_outlined, color: scheme.primary),
                              const SizedBox(width: 14),
                              const Expanded(
                                child: Text(
                                  'Ponowne przypomnienie o dawce',
                                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Jeśli nie potwierdzisz dawki na czas, telefon przypomni jeszcze raz.',
                            style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
                          ),
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              ChoiceChip(
                                label: const Text('Wyłączone'),
                                selected: prefs.followupReminderMinutes == 0,
                                onSelected: (_) => controller.setFollowupReminderMinutes(0),
                              ),
                              ChoiceChip(
                                label: const Text('Po 30 min'),
                                selected: prefs.followupReminderMinutes == 30,
                                onSelected: (_) => controller.setFollowupReminderMinutes(30),
                              ),
                              ChoiceChip(
                                label: const Text('Po 60 min'),
                                selected: prefs.followupReminderMinutes == 60,
                                onSelected: (_) => controller.setFollowupReminderMinutes(60),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                    const Divider(height: 1),
                    Semantics(
                      toggled: prefs.backupReminderEnabled,
                      label: 'Przypomnienie o kopii zapasowej po 30 dniach',
                      child: SwitchListTile(
                        value: prefs.backupReminderEnabled,
                        onChanged: (v) => controller.setBackupReminderEnabled(v),
                        secondary: Icon(Icons.backup_outlined, color: scheme.primary),
                        title: const Text('Przypomnienie o kopii (30 dni)', style: TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: const Text('Dyskretna informacja, gdy minie miesiąc od ostatniego zapisu'),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 18),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: Text(
                  'Wszystkie ustawienia zapisują się wyłącznie na Twoim urządzeniu. Szyfrowanie kopii hasłem nie przechowuje hasła w aplikacji.',
                  style: TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant, height: 1.4),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _sectionHeader(BuildContext context, String title) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 4),
      child: Text(
        title.toUpperCase(),
        style: TextStyle(
          fontSize: 12.5,
          fontWeight: FontWeight.w800,
          letterSpacing: 0.6,
          color: Theme.of(context).colorScheme.primary,
        ),
      ),
    );
  }
}
