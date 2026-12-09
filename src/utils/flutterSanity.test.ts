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
