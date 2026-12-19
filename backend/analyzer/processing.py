import json
import logging
import os
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from django.db import close_old_connections, transaction
from filelock import FileLock

from .lesson_ai import AnalysisError, Ollama, analyze_lesson
from .models import Lesson

logger = logging.getLogger(__name__)
executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="lesson")
LOCK_PATH = Path(tempfile.gettempdir()) / "speak-peak-models.lock"


def _transcribe(audio_path):
    process = subprocess.run(
        [sys.executable, "-m", "analyzer.transcribe", audio_path],
        cwd=Path(__file__).resolve().parents[1],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if process.returncode:
        details = process.stderr.decode("utf-8", errors="replace")
        logger.error("Подпроцесс Whisper завершился с кодом %s.\n%s", process.returncode, details)
        lower = details.lower()
        if "invalid data found when processing input" in lower:
            raise AnalysisError("Не удалось прочитать аудиофайл. Проверьте, что запись воспроизводится.")
        if any(marker in lower for marker in ("out of memory", "bad_alloc", "memoryerror", "failed to allocate")):
            raise AnalysisError("Whisper не хватило памяти. Освободите ОЗУ и видеопамять.")
        if ".dll is not found" in lower:
            raise AnalysisError("Whisper не нашёл библиотеки CUDA. Проверьте cuBLAS 12 и cuDNN 9.")
        raise AnalysisError("Не удалось выполнить расшифровку Whisper. Проверьте модель и журнал backend.")
    return json.loads(process.stdout)


def run_lesson(lesson_id, *, ai_only=False):
    close_old_connections()
    try:
        # Serialize model use across Django processes on this machine as well as requests.
        with FileLock(LOCK_PATH):
            lesson = Lesson.objects.filter(pk=lesson_id, status="pending").first()
            if not lesson:
                return
            phase = "analyzing" if ai_only else "processing"
            try:
                lesson.status = phase
                lesson.error_message = ""
                lesson.save(update_fields=["status", "error_message"])
                ollama = Ollama()
                if not ai_only:
                    if not lesson.audio_file or not os.path.isfile(lesson.audio_file.path):
                        raise AnalysisError("Аудиофайл не найден на диске.")
                    ollama.unload_before_whisper()
                    result = _transcribe(lesson.audio_file.path)
                    for field, value in result.items():
                        setattr(lesson, field, value)
                    lesson.status = "analyzing"
                    lesson.save(update_fields=[*result, "status"])
                    phase = "analyzing"

                report = analyze_lesson(ollama, lesson.segments, lesson.avg_wpm, lesson.analytics)
                lesson.analytics = {**lesson.analytics, "ai_report": report}
                lesson.status = "done"
                lesson.save(update_fields=["analytics", "status"])
            except Exception as exc:
                logger.exception("Урок %s: сбой на этапе %s.", lesson_id, phase)
                lesson.status = "ai_error" if phase == "analyzing" else "error"
                lesson.error_message = str(exc)[:1000] if isinstance(exc, AnalysisError) else (
                    "Не удалось проанализировать урок. Проверьте журнал backend."
                    if phase == "analyzing" else "Не удалось расшифровать запись. Проверьте журнал backend."
                )
                lesson.save(update_fields=["status", "error_message"])
    finally:
        close_old_connections()


def enqueue_lesson(lesson_id, *, ai_only=False):
    transaction.on_commit(lambda: executor.submit(run_lesson, lesson_id, ai_only=ai_only))
