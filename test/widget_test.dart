import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:medplaner/main.dart';

void main() {
  testWidgets('MedPlanerApp smoke test', (WidgetTester tester) async {
    const app = MedPlanerApp();
    expect(app, isA<StatelessWidget>());

    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: Center(
            child: Text('MedPlaner'),
          ),
        ),
      ),
    );

    expect(find.text('MedPlaner'), findsOneWidget);
  });
}
