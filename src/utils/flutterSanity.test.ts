import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FLUTTER_PROJECT_FILES } from '../data/flutterFiles';

const ROOT = process.cwd();

function collectDartFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectDartFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.dart')) {
      results.push(full);
    }
  }
  return results.sort();
}

/**
 * Strips Dart comments and string literals (replacing them with spaces)
 * so identifier/delimiter checks don't false-positive on text inside strings/comments.
 */
function stripDartCommentsAndStrings(src: string): string {
  let out = '';
  let i = 0;
  const n = src.length;

  while (i < n) {
    // Line comment
    if (src[i] === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    // Block comment (supports nesting in Dart)
    if (src[i] === '/' && src[i + 1] === '*') {
      let depth = 1;
      i += 2;
      while (i < n && depth > 0) {
        if (src[i] === '/' && src[i + 1] === '*') {
          depth++;
          i += 2;
        } else if (src[i] === '*' && src[i + 1] === '/') {
          depth--;
          i += 2;
        } else {
          if (src[i] === '\n') out += '\n';
          i++;
        }
      }
      continue;
    }

    // Raw string r'...' or r"..." or r'''...''' or r"""..."""
    if (src[i] === 'r' && (src[i + 1] === "'" || src[i + 1] === '"')) {
      const q = src[i + 1];
      const triple = src[i + 2] === q && src[i + 3] === q;
      const delim = triple ? q.repeat(3) : q;
      i += 1 + delim.length;
      while (i < n) {
        if (src.startsWith(delim, i)) {
          i += delim.length;
          break;
        }
        if (src[i] === '\n') out += '\n';
        i++;
      }
      out += ' ';
      continue;
    }

    // Regular string '...' or "..." or '''...''' or """..."""
    if (src[i] === "'" || src[i] === '"') {
      const q = src[i];
      const triple = src[i + 1] === q && src[i + 2] === q;
      const delim = triple ? q.repeat(3) : q;
      i += delim.length;
      while (i < n) {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (src.startsWith(delim, i)) {
          i += delim.length;
          break;
        }
        if (src[i] === '\n') out += '\n';
        i++;
      }
      out += ' ';
      continue;
    }

    out += src[i];
    i++;
  }

  return out;
}

const dartFiles = [
  ...collectDartFiles(path.join(ROOT, 'lib')),
  ...collectDartFiles(path.join(ROOT, 'test')),
];

test('flutterFiles.ts stays 100% synchronized with disk files', () => {
  assert.ok(FLUTTER_PROJECT_FILES.length >= 30, 'Expected full Flutter file manifest');
  for (const file of FLUTTER_PROJECT_FILES) {
    const absPath = path.join(ROOT, file.path);
    assert.ok(fs.existsSync(absPath), `Missing file on disk: ${file.path}`);
    if (file.isBase64) {
      const actualB64 = fs.readFileSync(absPath).toString('base64');
      assert.equal(actualB64, file.content, `Base64 mismatch for ${file.path}`);
    } else {
      const actualText = fs.readFileSync(absPath, 'utf8');
      assert.equal(actualText, file.content, `Content mismatch for ${file.path}`);
    }
  }
});

test('Dart files have no JS/TS syntax leaks or invalid Flutter constants', () => {
  for (const absPath of dartFiles) {
    const rel = path.relative(ROOT, absPath);
    const raw = fs.readFileSync(absPath, 'utf8');
    const code = stripDartCommentsAndStrings(raw);

    assert.equal(/\.\s*has\s*\(/.test(code), false, `${rel} uses JS Set.has() instead of .contains()`);
    assert.equal(/\.\s*includes\s*\(/.test(code), false, `${rel} uses JS .includes() instead of .contains()`);
    const withoutNavigatorPush = code.replace(
      /\bNavigator(?:\s*\.\s*of\s*\([^)]*\))?\s*\.\s*push\s*\(/g,
      ' ',
    );
    assert.equal(/\.\s*push\s*\(/.test(withoutNavigatorPush), false, `${rel} uses JS Array.push() instead of .add()`);
    assert.equal(/===|!==/.test(code), false, `${rel} uses JS strict equality ===/!==`);
    assert.equal(/\bundefined\b/.test(code), false, `${rel} references JS undefined`);
    assert.equal(/\bFontWeight\.extrabold\b/.test(code), false, `${rel} uses invalid FontWeight.extrabold`);
  }
});

test('Dart files have balanced brackets, parentheses, and braces', () => {
  for (const absPath of dartFiles) {
    const rel = path.relative(ROOT, absPath);
    const raw = fs.readFileSync(absPath, 'utf8');
    const code = stripDartCommentsAndStrings(raw);

    const stack: string[] = [];
    const matching: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

    for (const ch of code) {
      if (ch === '(' || ch === '[' || ch === '{') {
        stack.push(ch);
      } else if (ch === ')' || ch === ']' || ch === '}') {
        const top = stack.pop();
        assert.equal(top, matching[ch], `${rel} has mismatched delimiter '${ch}'`);
      }
    }
    assert.equal(stack.length, 0, `${rel} has unclosed delimiters: ${stack.join(' ')}`);
  }
});

test('Dart files import local models/services when referencing their symbols', () => {
  const symbolChecks: Array<{
    symbol: RegExp;
    fileSuffix: string;
    label: string;
  }> = [
    { symbol: /\bDoseStatus\b/, fileSuffix: 'models/dose_log.dart', label: 'DoseStatus' },
    { symbol: /\bDoseLog\b/, fileSuffix: 'models/dose_log.dart', label: 'DoseLog' },
    { symbol: /\bMedicationType\b|\bScheduleType\b/, fileSuffix: 'models/medication.dart', label: 'MedicationType/ScheduleType' },
    { symbol: /\bUserProfile\b/, fileSuffix: 'models/user_profile.dart', label: 'UserProfile' },
    { symbol: /\bMedicationChange\b/, fileSuffix: 'models/medication_change.dart', label: 'MedicationChange' },
    { symbol: /\bDatabaseService\b/, fileSuffix: 'services/database_service.dart', label: 'DatabaseService' },
    { symbol: /\bPdfReportService\b/, fileSuffix: 'services/pdf_report_service.dart', label: 'PdfReportService' },
  ];

  for (const absPath of dartFiles) {
    const rel = path.relative(ROOT, absPath).replace(/\\/g, '/');
    const raw = fs.readFileSync(absPath, 'utf8');
    const code = stripDartCommentsAndStrings(raw);

    for (const check of symbolChecks) {
      if (rel.endsWith(check.fileSuffix)) continue;
      if (check.symbol.test(code)) {
        const targetDir = path.posix.dirname(`lib/${check.fileSuffix}`);
        const baseName = path.posix.basename(check.fileSuffix);
        const sameDir = path.posix.dirname(rel) === targetDir;
        const importPattern = sameDir
          ? new RegExp(`import\\s+['"](?:[^'"]*\\/)?${baseName}['"]\\s*;`)
          : new RegExp(`import\\s+['"][^'"]*${check.fileSuffix}['"]\\s*;`);
        assert.ok(
          importPattern.test(raw),
          `${rel} references ${check.label} without importing ${check.fileSuffix}`,
        );
      }
    }
  }
});

test('Plugin API usage matches pinned pubspec.yaml versions', () => {
  const backupSrc = fs.readFileSync(path.join(ROOT, 'lib/screens/backup_sync_screen.dart'), 'utf8');
  assert.equal(/\bwithData\s*:/.test(backupSrc), false, 'file_picker v13 removed withData parameter');
  assert.equal(
    /String\?\s+\w+\s*=\s*await\s+FilePicker\.saveFile\(/.test(backupSrc) ||
      /\bsavedUserPath\s*=\s*await\s+FilePicker\.saveFile\(/.test(backupSrc),
    false,
    'FilePicker.saveFile returns Uri? in file_picker v13, not String?',
  );
  assert.match(backupSrc, /Uri\?\s+\w+\s*=\s*await\s+FilePicker\.saveFile\(/);

  const notifSrc = fs.readFileSync(path.join(ROOT, 'lib/services/notification_service.dart'), 'utf8');
  assert.equal(
    /uiLocalNotificationDateInterpretation/.test(notifSrc),
    false,
    'flutter_local_notifications v19 removed uiLocalNotificationDateInterpretation',
  );

  const pubspec = fs.readFileSync(path.join(ROOT, 'pubspec.yaml'), 'utf8');
  assert.match(pubspec, /pdf:\s*['"]>=3\.11\.1 <3\.13\.0['"]/, 'pubspec.yaml must cap pdf below 3.13.0 for xml ^6.5.0 compatibility');
  assert.match(pubspec, /printing:\s*['"]>=5\.14\.2 <5\.15\.0['"]/, 'pubspec.yaml must cap printing below 5.15.0 for pdf <3.13.0 compatibility');
  assert.match(pubspec, /image:\s*['"]>=4\.5\.4 <4\.11\.0['"]/, 'pubspec.yaml must cap image below 4.11.0 to avoid decodeLazy / archive 4.4 conflict');
  assert.equal(/archive:\s*\^4\.4\.0/.test(pubspec), false, 'archive ^4.4.0 conflicts with pdf <3.13.1');

  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/build.yml'), 'utf8');
  assert.match(workflow, /FORCE_JAVASCRIPT_ACTIONS_TO_NODE24:\s*['"]?true['"]?/);
  assert.match(workflow, /actions\/checkout@v6/);
  assert.match(workflow, /actions\/setup-java@v5/);
  assert.match(workflow, /java-version:\s*'21'/);
  assert.match(workflow, /actions\/upload-artifact@v6/);
  assert.equal(/actions\/(checkout|setup-java|upload-artifact)@v4\b/.test(workflow), false, 'Deprecated Node 20 GitHub Actions must not remain in build.yml');
  assert.match(workflow, /flutter create \/tmp\/android_scaffold --platforms=android/);
  assert.equal(/flutter create \.\s+--platforms=android/.test(workflow), false, 'CI must not run flutter create . directly in repo root');
  assert.match(workflow, /flutter analyze --no-fatal-infos --no-fatal-warnings/);
  assert.match(workflow, /flutter build apk --release/);
  assert.match(workflow, /flutter build appbundle --release/);

  const widgetTestPath = path.join(ROOT, 'test/widget_test.dart');
  assert.ok(fs.existsSync(widgetTestPath), 'test/widget_test.dart must exist');
  const widgetTest = fs.readFileSync(widgetTestPath, 'utf8');
  assert.match(widgetTest, /MedPlanerApp/);
  assert.equal(/\bMyApp\b/.test(widgetTest), false, 'test/widget_test.dart must not reference template MyApp');

  const appGradle = fs.readFileSync(path.join(ROOT, 'android/app/build.gradle.kts'), 'utf8');
  assert.equal(/kotlinOptions\s*\{/.test(appGradle), false, 'Use compilerOptions instead of kotlinOptions');
  assert.match(appGradle, /compilerOptions\s*\{/);
});

test('Stage 1 UX invariants hold across Flutter sources', () => {
  for (const absPath of dartFiles) {
    const rel = path.relative(ROOT, absPath).replace(/\\/g, '/');
    const raw = fs.readFileSync(absPath, 'utf8');
    if (rel !== 'lib/models/dose_log.dart') {
      assert.equal(/Wziąłem/.test(raw), false, `${rel} must use neutral 'Przyjęte' instead of 'Wziąłem'`);
    }
    const lines = raw.split('\n');
    lines.forEach((line, i) => {
      if (/\bconst\s+(Expanded|Column|Row|Container|Padding|Center|AlertDialog|SnackBar|Text|Icon|SizedBox|InputDecoration|BoxDecoration|TextStyle|Wrap|Card|ListTile|RadioListTile|PopupMenuItem|ButtonSegment|ChoiceChip|ActionChip|FilterChip)\s*\(/.test(line)) {
        let depth = 0;
        let chunk = '';
        for (let j = i; j < Math.min(lines.length, i + 40); j++) {
          chunk += `${lines[j]}\n`;
          for (const ch of lines[j]) {
            if (ch === '(') depth++;
            else if (ch === ')') depth--;
          }
          if (depth <= 0 && j > i) break;
          if (depth === 0 && lines[j].includes('(') && lines[j].includes(')')) break;
        }
        assert.equal(
          /\.shade\d+/.test(chunk),
          false,
          `${rel}:${i + 1} wraps a non-const Colors.*.shade* expression inside a const widget`,
        );
      }
    });
  }

  const dbSrc = fs.readFileSync(path.join(ROOT, 'lib/services/database_service.dart'), 'utf8');
  assert.match(dbSrc, /CREATE TABLE app_settings/);
  assert.match(dbSrc, /CREATE TABLE IF NOT EXISTS app_settings/);
  assert.match(dbSrc, /getOrCreateDefaultTherapy/);
  assert.match(dbSrc, /getDeletionImpactForTherapy/);
  assert.match(dbSrc, /loadSavedSelectedProfile/);

  const notifSrc = fs.readFileSync(path.join(ROOT, 'lib/services/notification_service.dart'), 'utf8');
  assert.match(notifSrc, /requestPermissionsOnStartup\s*=\s*false/);
  assert.match(notifSrc, /areNotificationsEnabled/);
  assert.match(notifSrc, /canScheduleExactNotifications/);
  assert.match(notifSrc, /getNotificationAppLaunchDetails/);

  const mainSrc = fs.readFileSync(path.join(ROOT, 'lib/main.dart'), 'utf8');
  assert.match(mainSrc, /requestPermissionsOnStartup:\s*false/);
  assert.match(mainSrc, /loadSavedSelectedProfile/);

  const addTherapySrc = fs.readFileSync(path.join(ROOT, 'lib/screens/add_therapy_screen.dart'), 'utf8');
  assert.match(addTherapySrc, /Navigator\.pop\(context,\s*therapy\)/);
  assert.equal(/Navigator\.pop\(context,\s*true\)/.test(addTherapySrc), false);

  const addMedSrc = fs.readFileSync(path.join(ROOT, 'lib/screens/add_medication_screen.dart'), 'utf8');
  assert.match(addMedSrc, /getOrCreateDefaultTherapy/);

  const calendarSrc = fs.readFileSync(path.join(ROOT, 'lib/screens/calendar_screen.dart'), 'utf8');
  assert.match(calendarSrc, /bool _isMonthExpanded = false;/);

  const pdfSheetSrc = fs.readFileSync(path.join(ROOT, 'lib/widgets/therapy_pdf_report_sheet.dart'), 'utf8');
  assert.match(pdfSheetSrc, /Udostępnij PDF/);
  assert.equal(/Eksportuj PDF/.test(pdfSheetSrc), false);
  assert.match(pdfSheetSrc, /_isDateRangeInvalid/);

  const pdfSvcSrc = fs.readFileSync(path.join(ROOT, 'lib/services/pdf_report_service.dart'), 'utf8');
  assert.equal(/Skuteczność/.test(pdfSvcSrc), false);
});

test('Stage 2 UX invariants hold across Flutter sources', () => {
  const therapySrc = fs.readFileSync(path.join(ROOT, 'lib/models/therapy.dart'), 'utf8');
  assert.match(therapySrc, /final DateTime\? archivedAt;/);
  assert.match(therapySrc, /bool get isArchived => archivedAt != null;/);
  assert.match(therapySrc, /archived_at/);

  const medSrc = fs.readFileSync(path.join(ROOT, 'lib/models/medication.dart'), 'utf8');
  assert.match(medSrc, /final DateTime\? archivedAt;/);
  assert.match(medSrc, /bool get isArchived => archivedAt != null;/);
  assert.match(medSrc, /archived_at/);

  const dbSrc = fs.readFileSync(path.join(ROOT, 'lib/services/database_service.dart'), 'utf8');
  assert.match(dbSrc, /version:\s*7/);
  assert.match(dbSrc, /archived_at TEXT/);
  assert.match(dbSrc, /archiveTherapy\(/);
  assert.match(dbSrc, /restoreTherapy\(/);
  assert.match(dbSrc, /archiveMedication\(/);
  assert.match(dbSrc, /restoreMedication\(/);
  assert.match(dbSrc, /inspectSqliteBackupFile\(/);
  assert.match(dbSrc, /undoLastRestore\(/);
  assert.match(dbSrc, /settingLowStockAlertPct/);
  assert.match(dbSrc, /settingLastBackupAt/);
  assert.match(dbSrc, /shouldSendCabinetAlert/);

  const notifSrc = fs.readFileSync(path.join(ROOT, 'lib/services/notification_service.dart'), 'utf8');
  assert.match(notifSrc, /showCabinetAlertNotification/);

  const pdfSvcSrc = fs.readFileSync(path.join(ROOT, 'lib/services/pdf_report_service.dart'), 'utf8');
  assert.match(pdfSvcSrc, /Zarchiwizowana/);

  const homeSrc = fs.readFileSync(path.join(ROOT, 'lib/screens/home_screen.dart'), 'utf8');
  assert.equal(/cloud_sync_outlined/.test(homeSrc), false, 'HomeScreen must not duplicate backup icon in AppBar');

  const addMedSrc = fs.readFileSync(path.join(ROOT, 'lib/screens/add_medication_screen.dart'), 'utf8');
  assert.match(addMedSrc, /PopScope/);
  assert.match(addMedSrc, /autocorrect:\s*false/);
  assert.match(addMedSrc, /1\. Jaki lek/);
  assert.match(addMedSrc, /2\. Ile i kiedy/);
  assert.match(addMedSrc, /3\. Zapas/);

  const backupSrc = fs.readFileSync(path.join(ROOT, 'lib/screens/backup_sync_screen.dart'), 'utf8');
  assert.match(backupSrc, /Anulowano zapis kopii/);
  assert.match(backupSrc, /Opcje zaawansowane/);
  assert.match(backupSrc, /Cofnij ostatnie przywrócenie/);
  assert.match(backupSrc, /niezaszyfrowane dane medyczne/i);
  assert.equal(/SHA-1/.test(backupSrc), false, 'Backup screen must not expose SHA-1 jargon');
  assert.equal(/ApiException: 10/.test(backupSrc), false, 'Backup screen must not expose ApiException: 10');
  assert.equal(/com\.example\.medplaner/.test(backupSrc), false, 'Backup screen must not expose package ID');

  const driveSrc = fs.readFileSync(path.join(ROOT, 'lib/services/google_drive_sync_service.dart'), 'utf8');
  assert.match(driveSrc, /downloadBackupToTempFile/);
  const throwAuthBlocks = driveSrc.match(/throw GoogleAuthException\([\s\S]*?\);/g) || [];
  for (const block of throwAuthBlocks) {
    const userMsgPart = block.replace(/rawError:[\s\S]*?\);/, '');
    assert.equal(/SHA-1|DEVELOPER_ERROR|Google Cloud Console|com\.example\.medplaner/.test(userMsgPart), false, `GoogleAuthException user message leaks jargon: ${userMsgPart}`);
  }

  const cabinetSrc = fs.readFileSync(path.join(ROOT, 'lib/screens/cabinet_screen.dart'), 'utf8');
  assert.match(cabinetSrc, /Nie przyjmuj po terminie/);
  assert.match(cabinetSrc, /Wystarczy na ok\./);
  assert.match(cabinetSrc, /Próg niskiego zapasu/);
  assert.match(cabinetSrc, /showCabinetAlertNotification/);

  const therapiesSrc = fs.readFileSync(path.join(ROOT, 'lib/screens/therapies_screen.dart'), 'utf8');
  assert.match(therapiesSrc, /Archiwum/);
  assert.match(therapiesSrc, /archiveTherapy/);
  assert.match(therapiesSrc, /restoreTherapy/);
});

test('Stage 3 UX, accessibility, escalating reminders, and crypto invariants hold', () => {
  const cryptoSrc = fs.readFileSync(path.join(ROOT, 'lib/services/backup_crypto_service.dart'), 'utf8');
  assert.match(cryptoSrc, /medplaner-encrypted-v1/);
  assert.match(cryptoSrc, /PBKDF2-HMAC-SHA256/);
  assert.match(cryptoSrc, /ChaCha20-HMAC-SHA256/);
  assert.match(cryptoSrc, /defaultIterations = 60000/);
  assert.match(cryptoSrc, /encryptBackupJson/);
  assert.match(cryptoSrc, /decryptBackupJson/);
  assert.match(cryptoSrc, /_constantTimeEquals/);

  const prefsSrc = fs.readFileSync(path.join(ROOT, 'lib/services/app_preferences.dart'), 'utf8');
  assert.match(prefsSrc, /enum AppThemeChoice/);
  assert.match(prefsSrc, /highContrast/);
  assert.match(prefsSrc, /simpleModeEnabled/);
  assert.match(prefsSrc, /compactNav4Tabs/);
  assert.match(prefsSrc, /followupReminderMinutes/);
  assert.match(prefsSrc, /backupReminderEnabled/);

  const dbSrc = fs.readFileSync(path.join(ROOT, 'lib/services/database_service.dart'), 'utf8');
  assert.match(dbSrc, /settingSimpleMode/);
  assert.match(dbSrc, /settingThemeMode/);
  assert.match(dbSrc, /settingCompactNav4Tabs/);
  assert.match(dbSrc, /settingFollowupReminderMinutes/);
  assert.match(dbSrc, /settingBackupReminderEnabled/);
  assert.match(dbSrc, /getUnconfirmedYesterdayDoses\(/);
  assert.match(dbSrc, /isBackupOverdue\(/);
  assert.match(dbSrc, /shouldShowBackupReminder\(/);

  const notifSrc = fs.readFileSync(path.join(ROOT, 'lib/services/notification_service.dart'), 'utf8');
  assert.match(notifSrc, /_followupNotificationId/);
  assert.match(notifSrc, /scheduleFollowupDoseNotification/);
  assert.match(notifSrc, /showBackupReminderNotification/);
  assert.match(notifSrc, /backup_alerts_channel/);
  assert.match(notifSrc, /actionTake\)[\s\S]*?rescheduleAllUpcomingDoses\(\)/);
  assert.match(notifSrc, /actionSnooze15\)[\s\S]*?rescheduleAllUpcomingDoses\(\)/);

  const mainSrc = fs.readFileSync(path.join(ROOT, 'lib/main.dart'), 'utf8');
  assert.match(mainSrc, /MedsHubScreen/);
  assert.match(mainSrc, /MoreSettingsScreen/);
  assert.match(mainSrc, /compactNav4Tabs/);
  assert.match(mainSrc, /buildHighContrastTheme/);
  assert.match(mainSrc, /TextScaler\.linear/);
  assert.match(mainSrc, /Semantics\(/);

  const homeSrc = fs.readFileSync(path.join(ROOT, 'lib/screens/home_screen.dart'), 'utf8');
  assert.match(homeSrc, /getUnconfirmedYesterdayDoses/);
  assert.match(homeSrc, /Wczoraj o /);
  assert.match(homeSrc, /Warto zrobić kopię zapasową/);
  assert.match(homeSrc, /MoreSettingsScreen/);
  assert.match(homeSrc, /Semantics\(/);

  const calSrc = fs.readFileSync(path.join(ROOT, 'lib/screens/calendar_screen.dart'), 'utf8');
  assert.match(calSrc, /_statusSemanticLabel/);
  assert.match(calSrc, /Semantics\(/);

  const moreSrc = fs.readFileSync(path.join(ROOT, 'lib/screens/more_settings_screen.dart'), 'utf8');
  assert.match(moreSrc, /Tryb prosty/);
  assert.match(moreSrc, /Prosta nawigacja \(4 zakładki\)/);
  assert.match(moreSrc, /Wysoki kontrast|AppThemeChoice\.values/);
  assert.match(moreSrc, /Po 30 min/);
  assert.match(moreSrc, /Po 60 min/);
  assert.match(moreSrc, /Przypomnienie o kopii \(30 dni\)/);

  const backupSrc = fs.readFileSync(path.join(ROOT, 'lib/screens/backup_sync_screen.dart'), 'utf8');
  assert.match(backupSrc, /BackupCryptoService\.encryptBackupJson/);
  assert.match(backupSrc, /BackupCryptoService\.decryptBackupJson/);
  assert.match(backupSrc, /Eksport JSON zaszyfrowany hasłem/);
});

