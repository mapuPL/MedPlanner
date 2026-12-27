import 'package:flutter/material.dart';
import 'cabinet_screen.dart';
import 'therapies_screen.dart';

/// Zbiorczy ekran „Leki” używany w opcjonalnej 4-zakładkowej nawigacji
/// (Dziś · Kalendarz · Leki · Więcej).
class MedsHubScreen extends StatefulWidget {
  const MedsHubScreen({super.key});

  @override
  State<MedsHubScreen> createState() => _MedsHubScreenState();
}

class _MedsHubScreenState extends State<MedsHubScreen> {
  int _segment = 0;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Column(
      children: [
        Material(
          color: scheme.surface,
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
              child: Semantics(
                label: 'Przełącz widok między apteczką a terapiami',
                child: SegmentedButton<int>(
                  segments: const [
                    ButtonSegment<int>(
                      value: 0,
                      icon: Icon(Icons.inventory_2_outlined),
                      label: Text('Apteczka'),
                    ),
                    ButtonSegment<int>(
                      value: 1,
                      icon: Icon(Icons.healing_outlined),
                      label: Text('Terapie'),
                    ),
                  ],
                  selected: <int>{_segment},
                  onSelectionChanged: (selection) {
                    if (selection.isNotEmpty) {
                      setState(() => _segment = selection.first);
                    }
                  },
                ),
              ),
            ),
          ),
        ),
        Expanded(
          child: IndexedStack(
            index: _segment,
            children: const [
              CabinetScreen(),
              TherapiesScreen(),
            ],
          ),
        ),
      ],
    );
  }
}
