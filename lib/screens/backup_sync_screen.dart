import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:file_picker/file_picker.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../services/google_drive_sync_service.dart';
import '../services/backup_crypto_service.dart';
import '../services/database_service.dart';

class BackupSyncScreen extends StatefulWidget {
  const BackupSyncScreen({super.key});

  @override
  State<BackupSyncScreen> createState() => _BackupSyncScreenState();
}

class _BackupSyncScreenState extends State<BackupSyncScreen> {
  final _syncService = GoogleDriveSyncService.instance;
  bool _isLoading = false;
  String? _statusMessage;
  bool _isSuccessMessage = true;
  bool _isWarningMessage = false;
  BackupInfo? _latestBackup;
  LastBackupMeta? _lastBackupMeta;
  bool _hasUndoRestore = false;
  DateTime? _undoBackupDate;
  List<LocalBackupCandidate> _detectedLocalBackups = [];

  @override
  void initState() {
    super.initState();
    _checkInitialState();
  }

  Future<void> _checkInitialState() async {
    setState(() => _isLoading = true);
    await _refreshBackupMeta();
    await _scanLocalBackups();
    await _syncService.signInSilently();
    if (_syncService.isSignedIn) {
      _latestBackup = await _syncService.getLatestBackupInfo();
    }
    if (mounted) {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _refreshBackupMeta() async {
    try {
      final meta = await DatabaseService.instance.getLastBackupInfo();
      final hasUndo = await DatabaseService.instance.hasUndoRestoreBackup();
      final undoDate = hasUndo ? await DatabaseService.instance.getUndoRestoreModifiedAt() : null;
      if (mounted) {
        setState(() {
          _lastBackupMeta = meta;
          _hasUndoRestore = hasUndo;
          _undoBackupDate = undoDate;
        });
      }
    } catch (_) {}
  }

  Future<void> _scanLocalBackups() async {
    try {
      final found = await DatabaseService.instance.findExistingBackupCandidates();
      if (mounted) {
        setState(() => _detectedLocalBackups = found);
      }
    } catch (_) {}
  }

  Future<void> _handleSignIn() async {
    setState(() {
      _isLoading = true;
      _statusMessage = null;
      _isWarningMessage = false;
    });

    try {
      final user = await _syncService.signIn();
      if (user != null) {
        _latestBackup = await _syncService.getLatestBackupInfo();
        _statusMessage = 'Zalogowano pomyślnie jako ${user.email}';
        _isSuccessMessage = true;
        _isWarningMessage = false;
      }
    } catch (e) {
      if (e is GoogleAuthException) {
        _statusMessage = '${e.title}\n\n${e.message}';
        _isWarningMessage = true;
      } else {
        _statusMessage = 'Logowanie przez Google zostało przerwane lub chwilowo niedostępne. '
            'Możesz w każdej chwili zapisać kopię na tym telefonie.';
        _isWarningMessage = true;
      }
      _isSuccessMessage = false;
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _handleSignOut() async {
    setState(() => _isLoading = true);
    await _syncService.signOut();
    setState(() {
      _latestBackup = null;
      _statusMessage = 'Wylogowano z konta Google.';
      _isSuccessMessage = true;
      _isWarningMessage = false;
      _isLoading = false;
    });
  }

  Future<void> _handleBackupToDrive() async {
    setState(() {
      _isLoading = true;
      _statusMessage = null;
      _isWarningMessage = false;
    });

    final result = await _syncService.backupDatabase();
    if (result.success && result.backupInfo != null) {
      _latestBackup = result.backupInfo;
    }
    await _refreshBackupMeta();

    if (mounted) {
      setState(() {
        _statusMessage = result.message;
        _isSuccessMessage = result.success;
        _isLoading = false;
      });
    }
  }

  /// Podgląd kopii z Dysku Google i porównanie dat/liczb przed przywróceniem
  Future<void> _handleRestoreFromDrive() async {
    setState(() {
      _isLoading = true;
      _statusMessage = null;
      _isWarningMessage = false;
    });

    try {
      final downloaded = await _syncService.downloadBackupToTempFile();
      if (downloaded == null) {
        if (mounted) {
          setState(() {
            _statusMessage = 'Na Twoim Dysku Google nie znaleziono jeszcze żadnej kopii zapasowej.';
            _isSuccessMessage = false;
            _isWarningMessage = true;
            _isLoading = false;
          });
        }
        return;
      }
      _latestBackup = downloaded.info;
      final preview = await DatabaseService.instance.inspectSqliteBackupFile(downloaded.file.path);
      final current = await DatabaseService.instance.inspectCurrentDatabase();
      if (!mounted) return;
      setState(() => _isLoading = false);

      final confirmed = await _showRestoreComparisonDialog(
        sourceLabel: 'Dysk Google (${downloaded.info.name})',
        backup: preview,
        current: current,
        overrideBackupDate: downloaded.info.modifiedTime.toLocal(),
      );
      if (confirmed != true) return;

      setState(() => _isLoading = true);
      final ok = await DatabaseService.instance.restoreFromBackupFile(downloaded.file.path);
      await _refreshBackupMeta();

      if (mounted) {
        setState(() {
          _statusMessage = ok
              ? 'Przywrócono kopię z Dysku Google. W razie potrzeby możesz użyć przycisku „Cofnij ostatnie przywrócenie”.'
              : 'Nie udało się przywrócić kopii z Dysku Google.';
          _isSuccessMessage = ok;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _statusMessage = 'Nie udało się sprawdzić ani pobrać kopii z Dysku Google. Sprawdź połączenie z internetem.';
          _isSuccessMessage = false;
          _isWarningMessage = true;
          _isLoading = false;
        });
      }
    }
  }

  String? _formatSavedUri(Uri? uri) {
    if (uri == null) return null;
    if (uri.scheme == 'file') {
      try {
        final filePath = uri.toFilePath();
        if (filePath.isNotEmpty) return filePath;
      } catch (_) {}
    }
    final raw = uri.toString();
    return raw.isNotEmpty ? raw : null;
  }

  /// Zapis kopii na tym telefonie — uczciwa obsługa anulowania okna „Zapisz jako”
  Future<void> _handleExportWithPicker() async {
    setState(() {
      _isLoading = true;
      _statusMessage = null;
      _isWarningMessage = false;
    });
    try {
      final exportResult = await DatabaseService.instance.exportBackupWithLocations();
      final sizeKb = (exportResult.sizeBytes / 1024).toStringAsFixed(1);

      final Uri? savedUri = await FilePicker.saveFile(
        dialogTitle: 'Zapisz kopię leków MedPlaner',
        fileName: DatabaseService.backupFileName,
        bytes: exportResult.bytes,
      );

      final savedUserPath = _formatSavedUri(savedUri);
      if (savedUserPath == null) {
        if (mounted) {
          setState(() {
            _statusMessage = 'Anulowano zapis kopii. Żaden nowy plik nie został zapisany w wybranym folderze.';
            _isSuccessMessage = false;
            _isWarningMessage = true;
            _isLoading = false;
          });
        }
        return;
      }

      await DatabaseService.instance.recordBackupCompleted('Ten telefon');
      await _refreshBackupMeta();
      await _scanLocalBackups();

      if (mounted) {
        setState(() {
          _statusMessage = 'Zapisano kopię na tym telefonie ($sizeKb KB).\n\n'
              'Ten plik przetrwa nawet usunięcie aplikacji.';
          _isSuccessMessage = true;
          _isWarningMessage = false;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _statusMessage = 'Nie udało się zapisać kopii na telefonie: $e';
          _isSuccessMessage = false;
          _isLoading = false;
        });
      }
    }
  }

  /// Udostępnienie pliku .db (np. e-mail, Dysk, komunikator)
  Future<void> _handleShareBackup() async {
    setState(() => _isLoading = true);
    try {
      final exportResult = await DatabaseService.instance.exportBackupWithLocations();
      setState(() => _isLoading = false);

      await SharePlus.instance.share(
        ShareParams(
          files: [XFile(exportResult.primaryFile.path, name: DatabaseService.backupFileName)],
          subject: 'Kopia bazy leków MedPlaner',
          text: 'Kopia zapasowa leków i terapii MedPlaner. Uwaga: plik zawiera niezaszyfrowane dane medyczne — przechowuj go w bezpiecznym miejscu.',
        ),
      );
    } catch (e) {
      setState(() {
        _statusMessage = 'Nie udało się udostępnić pliku kopii: $e';
        _isSuccessMessage = false;
        _isLoading = false;
      });
    }
  }

  /// Wybór pliku .db z telefonu z podglądem zawartości i porównaniem dat
  Future<void> _handlePickAndRestoreBackup() async {
    try {
      final PlatformFile? picked = await FilePicker.pickFile(
        dialogTitle: 'Wybierz plik kopii MedPlaner',
        type: FileType.any,
      );

      if (picked == null) {
        if (mounted) {
          setState(() {
            _statusMessage = 'Anulowano wybór pliku kopii.';
            _isSuccessMessage = false;
            _isWarningMessage = true;
          });
        }
        return;
      }

      final selectedPath = picked.path;
      if (selectedPath == null) {
        if (!mounted) return;
        setState(() {
          _statusMessage = 'Nie udało się odczytać wybranego pliku.';
          _isSuccessMessage = false;
        });
        return;
      }

      if (!mounted) return;
      await _confirmAndRestorePath(selectedPath, picked.name);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _statusMessage = 'Nie udało się otworzyć pliku kopii: $e';
        _isSuccessMessage = false;
      });
    }
  }

  Future<bool?> _showRestoreComparisonDialog({
    required String sourceLabel,
    required BackupDbPreview backup,
    required BackupDbPreview current,
    DateTime? overrideBackupDate,
  }) {
    final dateFmt = DateFormat('dd.MM.yyyy HH:mm', 'pl_PL');
    final bDate = overrideBackupDate ?? backup.fileModifiedAt;
    final bDateText = bDate != null ? dateFmt.format(bDate) : 'brak daty';
    final bLogDate = backup.latestLogDate ?? 'brak wpisów';
    final cLogDate = current.latestLogDate ?? 'brak wpisów';
    final backupLooksOlder = current.latestLogDate != null &&
        backup.latestLogDate != null &&
        backup.latestLogDate!.compareTo(current.latestLogDate!) < 0;

    return showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Row(
          children: [
            Icon(Icons.compare_arrows, color: Colors.teal, size: 24),
            SizedBox(width: 8),
            Expanded(
              child: Text('Porównaj przed przywróceniem', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            ),
          ],
        ),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(sourceLabel, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold)),
              const SizedBox(height: 10),
              if (backupLooksOlder)
                Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: Colors.amber.shade50,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: Colors.amber.shade300),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(Icons.warning_amber_rounded, color: Colors.amber.shade900, size: 18),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Ta kopia ma starsze wpisy dawek niż obecne dane w telefonie. Przed zastąpieniem sprawdź poniższe liczby.',
                          style: TextStyle(fontSize: 12, color: Colors.amber.shade900, height: 1.35),
                        ),
                      ),
                    ],
                  ),
                ),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.teal.shade50,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: Colors.teal.shade200),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('W kopii ($bDateText)', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.teal.shade900)),
                    const SizedBox(height: 4),
                    Text('• Osoby: ${backup.profilesCount} · Terapie: ${backup.therapiesCount} · Leki: ${backup.medicationsCount}', style: const TextStyle(fontSize: 12.5)),
                    Text('• Historia dawek: ${backup.doseLogsCount} (najnowszy: $bLogDate)', style: const TextStyle(fontSize: 12.5)),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.grey.shade100,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: Colors.grey.shade300),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Obecnie w telefonie', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 4),
                    Text('• Osoby: ${current.profilesCount} · Terapie: ${current.therapiesCount} · Leki: ${current.medicationsCount}', style: const TextStyle(fontSize: 12.5)),
                    Text('• Historia dawek: ${current.doseLogsCount} (najnowszy: $cLogDate)', style: const TextStyle(fontSize: 12.5)),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              Text(
                'Po przywróceniu obecny stan zostanie automatycznie odłożony jako kopia bezpieczeństwa — możesz go cofnąć przyciskiem „Cofnij ostatnie przywrócenie”.',
                style: TextStyle(fontSize: 12, color: Colors.grey.shade700, height: 1.35),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Anuluj')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.teal.shade700, foregroundColor: Colors.white),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Przywróć tę kopię'),
          ),
        ],
      ),
    );
  }

  Future<void> _confirmAndRestorePath(String filePath, String displayName) async {
    setState(() => _isLoading = true);
    try {
      final preview = await DatabaseService.instance.inspectSqliteBackupFile(filePath);
      final current = await DatabaseService.instance.inspectCurrentDatabase();
      if (!mounted) return;
      setState(() => _isLoading = false);

      final confirmed = await _showRestoreComparisonDialog(
        sourceLabel: 'Plik: „$displayName”',
        backup: preview,
        current: current,
      );
      if (confirmed != true) return;

      setState(() => _isLoading = true);
      final ok = await DatabaseService.instance.restoreFromBackupFile(filePath);
      await _refreshBackupMeta();

      if (mounted) {
        setState(() {
          _statusMessage = ok
              ? 'Przywrócono dane z wybranej kopii. W razie potrzeby możesz użyć przycisku „Cofnij ostatnie przywrócenie”.'
              : 'Nie znaleziono wskazanego pliku kopii zapasowej.';
          _isSuccessMessage = ok;
          _isWarningMessage = false;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _statusMessage = 'Nie udało się odczytać tej kopii: $e';
          _isSuccessMessage = false;
          _isLoading = false;
        });
      }
    }
  }

  Future<void> _handleUndoLastRestore() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text(
          'Cofnąć ostatnie przywrócenie?',
          style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
        ),
        content: const Text(
          'Przywrócimy stan Twoich leków i historii dokładnie sprzed ostatniego wczytania kopii zapasowej.',
          style: TextStyle(fontSize: 14, height: 1.4),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Anuluj')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.teal.shade700,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Przywróć poprzedni stan'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    setState(() => _isLoading = true);
    final ok = await DatabaseService.instance.undoLastRestore();
    await _refreshBackupMeta();
    if (mounted) {
      setState(() {
        _statusMessage = ok
            ? 'Przywrócono stan danych sprzed ostatniego wczytania kopii.'
            : 'Nie znaleziono wcześniejszego stanu do przywrócenia.';
        _isSuccessMessage = ok;
        _isWarningMessage = false;
        _isLoading = false;
      });
    }
  }

  Future<String?> _promptPasswordForExport() async {
    final passCtrl = TextEditingController();
    final confirmCtrl = TextEditingController();
    String? errorText;
    final result = await showDialog<String>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Zaszyfruj kopię hasłem', style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Hasło nie jest zapisywane w aplikacji. Zapamiętaj je — bez niego odzyskanie zaszyfrowanej kopii będzie niemożliwe.',
                style: TextStyle(fontSize: 12.5, height: 1.4),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: passCtrl,
                obscureText: true,
                decoration: const InputDecoration(
                  labelText: 'Hasło (min. 6 znaków)',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: confirmCtrl,
                obscureText: true,
                decoration: const InputDecoration(
                  labelText: 'Powtórz hasło',
                  border: OutlineInputBorder(),
                ),
              ),
              if (errorText != null) ...[
                const SizedBox(height: 8),
                Text(errorText!, style: const TextStyle(color: Colors.red, fontSize: 12.5)),
              ],
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, null), child: const Text('Anuluj')),
            ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0F766E), foregroundColor: Colors.white),
              onPressed: () {
                final p = passCtrl.text;
                if (p.length < BackupCryptoService.minPasswordLength) {
                  setDialogState(() => errorText = 'Hasło musi mieć co najmniej 6 znaków.');
                  return;
                }
                if (p != confirmCtrl.text) {
                  setDialogState(() => errorText = 'Podane hasła nie są takie same.');
                  return;
                }
                Navigator.pop(ctx, p);
              },
              child: const Text('Zapisz kopię'),
            ),
          ],
        ),
      ),
    );
    passCtrl.dispose();
    confirmCtrl.dispose();
    return result;
  }

  Future<String?> _promptPasswordForImport(String fileName) async {
    final passCtrl = TextEditingController();
    final result = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Kopia jest zaszyfrowana', style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Plik „$fileName” jest zabezpieczony hasłem.', style: const TextStyle(fontSize: 13)),
            const SizedBox(height: 12),
            TextField(
              controller: passCtrl,
              obscureText: true,
              decoration: const InputDecoration(
                labelText: 'Wpisz hasło do kopii',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, null), child: const Text('Anuluj')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0F766E), foregroundColor: Colors.white),
            onPressed: () => Navigator.pop(ctx, passCtrl.text),
            child: const Text('Odszyfruj'),
          ),
        ],
      ),
    );
    passCtrl.dispose();
    return result;
  }

  /// Eksport JSON (zwykły lub opcjonalnie zaszyfrowany hasłem)
  Future<void> _handleExportJson({bool encrypted = false}) async {
    String? password;
    if (encrypted) {
      password = await _promptPasswordForExport();
      if (password == null || !mounted) return;
    }

    setState(() {
      _isLoading = true;
      _statusMessage = null;
      _isWarningMessage = false;
    });
    try {
      final rawJson = await DatabaseService.instance.exportBackupJsonString();
      final payload = encrypted
          ? BackupCryptoService.encryptBackupJson(rawJson, password!)
          : rawJson;
      final bytes = Uint8List.fromList(utf8.encode(payload));
      final dateStr = DateFormat('yyyy-MM-dd').format(DateTime.now());
      final fileName = encrypted
          ? 'medplaner-backup-$dateStr-encrypted.json'
          : 'medplaner-backup-$dateStr.json';

      final Uri? savedUri = await FilePicker.saveFile(
        dialogTitle: encrypted ? 'Zapisz zaszyfrowaną kopię JSON' : 'Zapisz kopię JSON MedPlaner',
        fileName: fileName,
        bytes: bytes,
      );
      final savedUserPath = _formatSavedUri(savedUri);

      if (savedUserPath == null) {
        if (mounted) {
          setState(() {
            _statusMessage = 'Anulowano zapis kopii JSON.';
            _isSuccessMessage = false;
            _isWarningMessage = true;
            _isLoading = false;
          });
        }
        return;
      }

      await DatabaseService.instance.recordBackupCompleted(
        encrypted ? 'Zaszyfrowana kopia JSON' : 'Plik JSON na telefonie',
      );
      await _refreshBackupMeta();

      final tempDir = await getTemporaryDirectory();
      final tempFile = File('${tempDir.path}/$fileName');
      await tempFile.writeAsBytes(bytes, flush: true);

      final sizeKb = (bytes.length / 1024).toStringAsFixed(1);
      if (mounted) {
        setState(() {
          _statusMessage = encrypted
              ? 'Zapisano zaszyfrowaną kopię JSON ($sizeKb KB). Zgodna z wersją webową.'
              : 'Zapisano kopię JSON ($sizeKb KB), zgodną z wersją webową MedPlaner.';
          _isSuccessMessage = true;
          _isWarningMessage = false;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _statusMessage = 'Nie udało się zapisać kopii JSON: $e';
          _isSuccessMessage = false;
          _isLoading = false;
        });
      }
    }
  }

  /// Import kopii JSON (przeniesiony do sekcji „Opcje zaawansowane”)
  Future<void> _handleImportJson() async {
    try {
      final PlatformFile? picked = await FilePicker.pickFile(
        dialogTitle: 'Wybierz plik kopii JSON MedPlaner',
        type: FileType.custom,
        allowedExtensions: const ['json'],
      );

      if (picked == null) {
        if (mounted) {
          setState(() {
            _statusMessage = 'Anulowano wybór pliku JSON.';
            _isSuccessMessage = false;
            _isWarningMessage = true;
          });
        }
        return;
      }

      String jsonStr;
      Uint8List? pickedBytes;
      try {
        pickedBytes = await picked.readAsBytes();
      } catch (_) {}

      if (pickedBytes != null && pickedBytes.isNotEmpty) {
        jsonStr = utf8.decode(pickedBytes);
      } else if (picked.path != null) {
        jsonStr = await File(picked.path!).readAsString();
      } else {
        if (!mounted) return;
        setState(() {
          _statusMessage = 'Nie udało się odczytać wybranego pliku JSON.';
          _isSuccessMessage = false;
        });
        return;
      }

      if (BackupCryptoService.isEncryptedBackupPayload(jsonStr)) {
        if (!mounted) return;
        final pass = await _promptPasswordForImport(picked.name);
        if (pass == null) {
          if (mounted) {
            setState(() {
              _statusMessage = 'Anulowano import zaszyfrowanej kopii.';
              _isSuccessMessage = false;
              _isWarningMessage = true;
            });
          }
          return;
        }
        try {
          jsonStr = BackupCryptoService.decryptBackupJson(jsonStr, pass);
        } on BackupCryptoException catch (err) {
          if (mounted) {
            setState(() {
              _statusMessage = err.message;
              _isSuccessMessage = false;
              _isWarningMessage = false;
            });
          }
          return;
        }
      }

      final preview = DatabaseService.instance.inspectBackupJsonString(jsonStr);
      if (!mounted) return;

      final bool? replaceExisting = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Import kopii JSON', style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Plik: „${picked.name}”', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
              const SizedBox(height: 10),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.teal.shade50,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: Colors.teal.shade100),
                ),
                child: Text(
                  '• Osoby: ${preview.profilesCount}\n'
                  '• Terapie: ${preview.therapiesCount}\n'
                  '• Leki: ${preview.medicationsCount}\n'
                  '• Historia dawek: ${preview.doseLogsCount}',
                  style: TextStyle(fontSize: 12.5, height: 1.45, color: Colors.teal.shade900),
                ),
              ),
              const SizedBox(height: 12),
              const Text(
                'Czy chcesz zastąpić obecne dane, czy połączyć je z istniejącymi?',
                style: TextStyle(fontSize: 12.5, height: 1.4),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, null), child: const Text('Anuluj')),
            OutlinedButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Scal z obecnymi'),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: Colors.teal.shade700, foregroundColor: Colors.white),
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Zastąp bieżące'),
            ),
          ],
        ),
      );

      if (replaceExisting == null) return;

      setState(() => _isLoading = true);
      final imported = await DatabaseService.instance.importBackupJsonString(
        jsonStr,
        replaceExisting: replaceExisting,
      );

      if (mounted) {
        final modeLabel = replaceExisting ? 'zastąpiono bieżące dane' : 'scalono z obecnymi danymi';
        setState(() {
          _statusMessage = 'Zaimportowano kopię JSON ($modeLabel): '
              '${imported.therapiesCount} terapii, ${imported.medicationsCount} leków.';
          _isSuccessMessage = true;
          _isWarningMessage = false;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _statusMessage = 'Nie udało się zaimportować kopii JSON: $e';
          _isSuccessMessage = false;
          _isLoading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final dateFormat = DateFormat('dd.MM.yyyy HH:mm', 'pl_PL');
    final user = _syncService.currentUser;

    return Scaffold(
      backgroundColor: const Color(0xFFF4F7F7),
      appBar: AppBar(
        title: const Text('Kopia Zapasowa', style: TextStyle(fontWeight: FontWeight.bold)),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // BANER STATUSU OSTATNIEJ KOPII
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: _lastBackupMeta != null ? Colors.teal.shade50 : Colors.amber.shade50,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: _lastBackupMeta != null ? Colors.teal.shade200 : Colors.amber.shade300,
              ),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(
                  _lastBackupMeta != null ? Icons.verified_user_outlined : Icons.info_outline,
                  color: _lastBackupMeta != null ? Colors.teal.shade800 : Colors.amber.shade900,
                  size: 24,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _lastBackupMeta != null
                      ? Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Ostatnia kopia zapasowa',
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: Colors.teal.shade800,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              '${dateFormat.format(_lastBackupMeta!.savedAt)} · ${_lastBackupMeta!.locationLabel}',
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w800,
                                color: Colors.teal.shade900,
                              ),
                            ),
                          ],
                        )
                      : Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Nie masz jeszcze kopii — zrób ją teraz',
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w800,
                                color: Colors.amber.shade900,
                              ),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              'Zapisanie kopii trwa kilka sekund i chroni Twoją listę leków przy zmianie telefonu.',
                              style: TextStyle(fontSize: 13, color: Colors.grey.shade800, height: 1.35),
                            ),
                          ],
                        ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),

          // OSTRZEŻENIE O NIEZASZYFROWANYCH DANYCH MEDYCZNYCH
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.grey.shade300),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(Icons.lock_open_outlined, color: Colors.orange.shade800, size: 18),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Plik kopii zawiera niezaszyfrowane dane medyczne. Przechowuj go w prywatnym miejscu i nie wysyłaj osobom postronnym.',
                    style: TextStyle(fontSize: 12.5, color: Colors.grey.shade800, height: 1.35),
                  ),
                ),
              ],
            ),
          ),

          // COFNIJ OSTATNIE PRZYWRÓCENIE (.bak)
          if (_hasUndoRestore) ...[
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: Colors.orange.shade900,
                  backgroundColor: Colors.orange.shade50,
                  side: BorderSide(color: Colors.orange.shade300),
                  minimumSize: const Size(0, 48),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
                icon: const Icon(Icons.undo, size: 19),
                label: Text(
                  _undoBackupDate != null
                      ? 'Cofnij ostatnie przywrócenie (stan z ${dateFormat.format(_undoBackupDate!)})'
                      : 'Cofnij ostatnie przywrócenie',
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
                ),
                onPressed: _isLoading ? null : _handleUndoLastRestore,
              ),
            ),
          ],

          // KOMUNIKAT O STATUSIE OPERACJI
          if (_statusMessage != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: _isSuccessMessage
                    ? Colors.green.shade50
                    : (_isWarningMessage ? Colors.amber.shade50 : Colors.red.shade50),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(
                  color: _isSuccessMessage
                      ? Colors.green.shade300
                      : (_isWarningMessage ? Colors.amber.shade400 : Colors.red.shade300),
                ),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    _isSuccessMessage
                        ? Icons.check_circle
                        : (_isWarningMessage ? Icons.info_outline : Icons.error_outline),
                    color: _isSuccessMessage
                        ? Colors.green.shade800
                        : (_isWarningMessage ? Colors.amber.shade900 : Colors.red.shade800),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      _statusMessage!,
                      style: TextStyle(
                        color: _isSuccessMessage
                            ? Colors.green.shade900
                            : (_isWarningMessage ? Colors.amber.shade900 : Colors.red.shade900),
                        fontSize: 13,
                        height: 1.4,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],

          const SizedBox(height: 16),

          // GŁÓWNA KARTA 1: Zapisz kopię na tym telefonie
          Card(
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(18),
              side: BorderSide(color: Colors.grey.shade200),
            ),
            child: Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.teal.shade50,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Icon(Icons.phone_android, color: Colors.teal.shade800, size: 22),
                      ),
                      const SizedBox(width: 12),
                      const Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Zapisz kopię na tym telefonie',
                              style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                            ),
                            Text(
                              'Bez logowania · przetrwa usunięcie aplikacji',
                              style: TextStyle(color: Colors.grey, fontSize: 12),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'Wybierz miejsce w telefonie (np. folder Pobrane), aby bezpiecznie zachować listę leków i całą historię dawek.',
                    style: TextStyle(fontSize: 13, height: 1.4, color: Color(0xFF475569)),
                  ),
                  const SizedBox(height: 14),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.teal.shade700,
                        foregroundColor: Colors.white,
                        minimumSize: const Size(0, 50),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      icon: const Icon(Icons.save_alt, size: 19),
                      label: const Text('Zapisz kopię teraz', style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
                      onPressed: _isLoading ? null : _handleExportWithPicker,
                    ),
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.teal.shade800,
                        side: BorderSide(color: Colors.teal.shade300),
                        minimumSize: const Size(0, 48),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      icon: const Icon(Icons.restore, size: 19),
                      label: const Text('Przywróć z pliku na telefonie', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold)),
                      onPressed: _isLoading ? null : _handlePickAndRestoreBackup,
                    ),
                  ),
                ],
              ),
            ),
          ),

          const SizedBox(height: 14),

          // GŁÓWNA KARTA 2: Zapisz kopię na swoim Dysku Google
          Card(
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(18),
              side: BorderSide(color: Colors.grey.shade200),
            ),
            child: Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.teal.shade50,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Icon(Icons.cloud_outlined, color: Colors.teal.shade800, size: 22),
                      ),
                      const SizedBox(width: 12),
                      const Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Zapisz kopię na swoim Dysku Google',
                              style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                            ),
                            Text(
                              'Wygodne przy zmianie telefonu',
                              style: TextStyle(color: Colors.grey, fontSize: 12),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'Kopia trafia wyłącznie do prywatnego folderu na Twoim Dysku Google. Nikt poza Tobą nie ma do niej dostępu.',
                    style: TextStyle(color: Color(0xFF475569), fontSize: 13, height: 1.4),
                  ),
                  const SizedBox(height: 14),
                  if (user == null) ...[
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.white,
                          foregroundColor: Colors.black87,
                          side: BorderSide(color: Colors.grey.shade300),
                          minimumSize: const Size(0, 48),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        icon: const Icon(Icons.account_circle, color: Colors.teal),
                        label: const Text('Połącz z kontem Google', style: TextStyle(fontWeight: FontWeight.bold)),
                        onPressed: _isLoading ? null : _handleSignIn,
                      ),
                    ),
                  ] else ...[
                    Row(
                      children: [
                        CircleAvatar(
                          backgroundColor: Colors.teal.shade100,
                          child: Text(
                            (user.displayName ?? user.email).substring(0, 1).toUpperCase(),
                            style: TextStyle(color: Colors.teal.shade900, fontWeight: FontWeight.bold),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(user.displayName ?? 'Użytkownik Google', style: const TextStyle(fontWeight: FontWeight.bold)),
                              Text(user.email, style: TextStyle(color: Colors.grey.shade600, fontSize: 12)),
                            ],
                          ),
                        ),
                        TextButton(
                          onPressed: _isLoading ? null : _handleSignOut,
                          child: const Text('Wyloguj', style: TextStyle(color: Colors.redAccent)),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    if (_latestBackup != null) ...[
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.teal.shade50,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Row(
                          children: [
                            Icon(Icons.cloud_done, color: Colors.teal.shade700, size: 20),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                'Kopia w chmurze: ${dateFormat.format(_latestBackup!.modifiedTime.toLocal())} (${_latestBackup!.formattedSize})',
                                style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Colors.teal.shade900),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 12),
                    ],
                    Row(
                      children: [
                        Expanded(
                          child: ElevatedButton.icon(
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Colors.teal.shade700,
                              foregroundColor: Colors.white,
                              minimumSize: const Size(0, 48),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                            icon: const Icon(Icons.cloud_upload_outlined, size: 18),
                            label: const Text('Zapisz na Dysk', style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold)),
                            onPressed: _isLoading ? null : _handleBackupToDrive,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              foregroundColor: Colors.teal.shade800,
                              minimumSize: const Size(0, 48),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                            icon: const Icon(Icons.cloud_download_outlined, size: 18),
                            label: const Text('Przywróć z Dysku', style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold)),
                            onPressed: _isLoading ? null : _handleRestoreFromDrive,
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),

          const SizedBox(height: 14),

          // ZWINIĘTA SEKCJA: Opcje zaawansowane (JSON, udostępnianie, wykryte pliki)
          Container(
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: Colors.grey.shade200),
            ),
            child: ExpansionTile(
              leading: Icon(Icons.tune, color: Colors.grey.shade700),
              title: const Text('Opcje zaawansowane', style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
              subtitle: Text(
                'Wymiana z wersją przeglądarkową, udostępnianie pliku i wyszukiwanie kopii',
                style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
              ),
              childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
              children: [
                if (_detectedLocalBackups.isNotEmpty) ...[
                  Align(
                    alignment: Alignment.centerLeft,
                    child: Text(
                      'Znalezione kopie w pamięci telefonu (${_detectedLocalBackups.length})',
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
                    ),
                  ),
                  const SizedBox(height: 8),
                  ..._detectedLocalBackups.map((cand) {
                    return Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: Colors.grey.shade50,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: Colors.grey.shade200),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(cand.locationLabel, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12.5)),
                                Text(
                                  '${dateFormat.format(cand.modifiedAt)} · ${cand.formattedSize}',
                                  style: TextStyle(fontSize: 11.5, color: Colors.grey.shade600),
                                ),
                              ],
                            ),
                          ),
                          TextButton(
                            onPressed: _isLoading
                                ? null
                                : () => _confirmAndRestorePath(cand.path, cand.locationLabel),
                            child: const Text('Przywróć', style: TextStyle(fontWeight: FontWeight.bold)),
                          ),
                        ],
                      ),
                    );
                  }),
                  const Divider(height: 20),
                ],
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: Colors.teal.shade800,
                      minimumSize: const Size(0, 44),
                    ),
                    icon: const Icon(Icons.share_outlined, size: 17),
                    label: const Text('Udostępnij plik kopii'),
                    onPressed: _isLoading ? null : _handleShareBackup,
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44)),
                        icon: const Icon(Icons.download_outlined, size: 17),
                        label: const Text('Eksport JSON', style: TextStyle(fontSize: 12.5)),
                        onPressed: _isLoading ? null : () => _handleExportJson(encrypted: false),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44)),
                        icon: const Icon(Icons.upload_file_outlined, size: 17),
                        label: const Text('Import JSON', style: TextStyle(fontSize: 12.5)),
                        onPressed: _isLoading ? null : _handleImportJson,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: Colors.teal.shade800,
                      minimumSize: const Size(0, 44),
                    ),
                    icon: const Icon(Icons.lock_outline, size: 17),
                    label: const Text('Eksport JSON zaszyfrowany hasłem', style: TextStyle(fontSize: 12.5)),
                    onPressed: _isLoading ? null : () => _handleExportJson(encrypted: true),
                  ),
                ),
                const SizedBox(height: 8),
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton.icon(
                    icon: const Icon(Icons.refresh, size: 16),
                    label: const Text('Odśwież listę plików'),
                    onPressed: _isLoading ? null : _scanLocalBackups,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),
        ],
      ),
    );
  }
}
