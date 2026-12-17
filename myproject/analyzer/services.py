import re
import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel

MODEL_SIZE = "small"
_model = None

def get_model():
    global _model
    if _model is None:
        _model = WhisperModel(MODEL_SIZE, device="cpu", compute_type="int8")
    return _model

def load_audio_16k(path):
    data, sr = sf.read(path, dtype="float32", always_2d=True)
    mono = data.mean(axis=1)
    if sr != 16000:
        old_len = len(mono)
        new_len = int(round(old_len * 16000 / sr))
        old_x = np.linspace(0, old_len - 1, old_len)
        new_x = np.linspace(0, old_len - 1, new_len)
        mono = np.interp(new_x, old_x, mono).astype(np.float32)
    return mono

def analyze_audio_file(file_path):
    model = get_model()
    audio = load_audio_16k(file_path)
    segments, info = model.transcribe(audio, language="ru", vad_filter=True)
    total_words = 0
    total_chars = 0
    speech_seconds = 0.0
    parts = []
    segment_items = []
    for seg in segments:
        piece = seg.text.strip()
        if not piece:
            continue
        duration = max(0.0, seg.end - seg.start)
        words = re.findall(r"\b\w+\b", piece, flags=re.UNICODE)
        chars_no_spaces = len(re.sub(r"\s+", "", piece))
        wpm = (len(words) / duration * 60.0) if duration > 0 else 0.0
        total_words += len(words)
        total_chars += chars_no_spaces
        speech_seconds += duration
        parts.append(piece)
        segment_items.append({
            "start": round(seg.start, 1),
            "end": round(seg.end, 1),
            "wpm": round(wpm, 1),
            "text": piece,
        })
    avg_wpm = (total_words / speech_seconds * 60.0) if speech_seconds > 0 else 0.0
    avg_cpm = (total_chars / speech_seconds * 60.0) if speech_seconds > 0 else 0.0
    return {
        "transcript": " ".join(parts),
        "duration": round(float(info.duration), 1),
        "speech_seconds": round(speech_seconds, 1),
        "word_count": total_words,
        "avg_wpm": round(avg_wpm, 1),
        "avg_cpm": round(avg_cpm, 1),
        "segments": segment_items,
    }
