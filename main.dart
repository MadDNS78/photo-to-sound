import 'package:flutter/material.dart';
import 'photo_to_sound.dart';

void main() {
  runApp(PhotoToSoundApp());
}

class PhotoToSoundApp extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Photo Sounder',
      theme: ThemeData(primarySwatch: Colors.teal),
      home: PhotoToSoundScreen(),
    );
  }
}