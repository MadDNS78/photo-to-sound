import 'dart:io';
import 'package:flutter/material.dart';
import 'package:file_picker/file_picker.dart';

class PhotoToSoundScreen extends StatefulWidget {
  @override
  _PhotoToSoundScreenState createState() => _PhotoToSoundScreenState();
}

class _PhotoToSoundScreenState extends State<PhotoToSoundScreen> {
  File? _selectedImage;

  void _pickImage() async {
    final result = await FilePicker.platform.pickFiles(type: FileType.image);
    if (result != null && result.files.single.path != null) {
      setState(() {
        _selectedImage = File(result.files.single.path!);
      });

      // TODO: API-Aufruf zur Soundgenerierung basierend auf Bild
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('Foto zu Klang')),
      body: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          _selectedImage != null
              ? Image.file(_selectedImage!, height: 250)
              : Icon(Icons.image, size: 100, color: Colors.grey),
          SizedBox(height: 20),
          ElevatedButton(
            onPressed: _pickImage,
            child: Text('Bild auswählen'),
          ),
          SizedBox(height: 20),
          ElevatedButton(
            onPressed: () {
              // TODO: Klang abspielen (nach Backend-Integration)
            },
            child: Text('Sound generieren'),
          ),
        ],
      ),
    );
  }
}