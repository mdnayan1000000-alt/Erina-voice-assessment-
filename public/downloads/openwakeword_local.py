"""
100% Free & Offline Wake Word Detection (Python Desktop / Raspberry Pi)
Uses the pre-downloaded OpenWakeWord ONNX models + Silero VAD.

Install dependencies (one-time):
  pip install openwakeword pyaudio numpy onnxruntime

Run:
  python openwakeword_local.py
"""

import time
import numpy as np
import pyaudio
import openwakeword
from openwakeword.model import Model

# Point to the downloaded local ONNX models (or leave empty to use package defaults)
MODEL_PATHS = [
    "models/openwakeword/hey_jarvis_v0.1.onnx",
    "models/openwakeword/hey_mycroft_v0.1.onnx",
    "models/openwakeword/alexa_v0.1.onnx",
]

SAMPLE_RATE = 16000
CHUNK_SIZE = 1280  # 80ms frame @ 16kHz
THRESHOLD = 0.5
COOLDOWN_SEC = 1.5


def main():
    print("Loading offline OpenWakeWord models...")
    oww_model = Model(
        wakeword_models=MODEL_PATHS,
        inference_framework="onnx",
        vad_threshold=0.5,
    )

    audio = pyaudio.PyAudio()
    stream = audio.open(
        format=pyaudio.paInt16,
        channels=1,
        rate=SAMPLE_RATE,
        input=True,
        frames_per_buffer=CHUNK_SIZE,
    )

    print("Listening offline... Speak 'Hey Jarvis', 'Hey Mycroft', or 'Alexa'")
    last_trigger = 0.0

    try:
        while True:
            raw = stream.read(CHUNK_SIZE, exception_on_overflow=False)
            pcm = np.frombuffer(raw, dtype=np.int16)

            prediction = oww_model.predict(pcm)
            now = time.time()

            for model_name, score in prediction.items():
                if score >= THRESHOLD and (now - last_trigger) >= COOLDOWN_SEC:
                    last_trigger = now
                    print(f"[DETECTED] {model_name} (confidence: {score:.3f})")
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        stream.stop_stream()
        stream.close()
        audio.terminate()


if __name__ == "__main__":
    main()
