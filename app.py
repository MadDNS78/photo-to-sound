from flask import Flask, request, send_file
from flask_cors import CORS
from PIL import Image
import numpy as np
import wave
import io
import os
import uuid

app = Flask(__name__)
CORS(app)

def image_to_sound(img):
    img = img.convert("L").resize((256, 256))
    pixels = np.asarray(img)
    audio_data = []

    for row in pixels:
        freq = np.mean(row) / 255 * 800 + 200  # Frequenzbereich 200-1000 Hz
        duration = 0.02  # Sekunden pro Ton
        sample_rate = 44100
        t = np.linspace(0, duration, int(sample_rate * duration), False)
        tone = np.sin(freq * 2 * np.pi * t)
        audio_data.extend(tone)

    audio_data = np.array(audio_data)
    audio_data = (audio_data * 32767).astype(np.int16)

    wav_bytes = io.BytesIO()
    with wave.open(wav_bytes, 'wb') as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(44100)
        wav_file.writeframes(audio_data.tobytes())
    wav_bytes.seek(0)
    return wav_bytes

@app.route('/generate', methods=['POST'])
def generate():
    if 'image' not in request.files:
        return 'No image uploaded', 400
    image = Image.open(request.files['image'])
    wav_data = image_to_sound(image)

    filename = f"{uuid.uuid4()}.wav"
    filepath = os.path.join("/tmp", filename)
    with open(filepath, "wb") as f:
        f.write(wav_data.read())
    return send_file(filepath, mimetype="audio/wav", as_attachment=True, download_name=filename)

if __name__ == '__main__':
    app.run(debug=True)