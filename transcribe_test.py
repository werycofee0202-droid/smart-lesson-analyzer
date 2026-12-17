import os
import re
import time
import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel

MODEL_SIZE = "small"
AUDIO_PATH = "test.mp3"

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

def calc_pace(segments):
    total_words = 0
    total_chars = 0
    speech_seconds = 0.0
    segment_stats = []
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
        segment_stats.append({
            "start": seg.start,
            "end": seg.end,
            "text": piece,
            "wpm": wpm,
        })
    avg_wpm = (total_words / speech_seconds * 60.0) if speech_seconds > 0 else 0.0
    avg_cpm = (total_chars / speech_seconds * 60.0) if speech_seconds > 0 else 0.0
    return {
        "total_words": total_words,
        "total_chars": total_chars,
        "speech_seconds": speech_seconds,
        "avg_wpm": avg_wpm,
        "avg_cpm": avg_cpm,
        "segments": segment_stats,
    }

def main():
    if not os.path.exists(AUDIO_PATH):
        print(f"Файл {AUDIO_PATH} не найден.")
        return
    start = time.time()
    print(f"Загрузка модели {MODEL_SIZE}...")
    model = WhisperModel(MODEL_SIZE, device="cpu", compute_type="int8")
    print(f"Распознавание файла {AUDIO_PATH}...")
    audio = load_audio_16k(AUDIO_PATH)
    segments, info = model.transcribe(audio, language="ru", vad_filter=True)
    stats = calc_pace(list(segments))
    full_text = " ".join(item["text"] for item in stats["segments"])
    elapsed = time.time() - start
    for item in stats["segments"]:
        print(f"[{item['start']:.1f}s -> {item['end']:.1f}s] ({item['wpm']:.0f} слов/мин) {item['text']}")
    print("\n--- Итоговый анализ ---")
    print(f"Длительность записи: {info.duration:.1f} сек")
    print(f"Время речи в сегментах: {stats['speech_seconds']:.1f} сек")
    print(f"Время обработки: {elapsed:.1f} сек")
    print(f"Всего слов: {stats['total_words']}")
    print(f"Средний темп речи: {stats['avg_wpm']:.1f} слов/мин ({stats['avg_cpm']:.0f} симв/мин)")
    print(f"\nТекст:\n{full_text}")

if __name__ == "__main__":
    main()