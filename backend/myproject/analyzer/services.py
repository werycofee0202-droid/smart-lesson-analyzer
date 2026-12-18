import json
import logging
import os
import re
import shutil
import urllib.request
from functools import lru_cache
from pathlib import Path

from faster_whisper import WhisperModel

logger = logging.getLogger(__name__)

FILLER_WORDS = {
    "ну",
    "вот",
    "типа",
    "значит",
    "короче",
    "собственно",
    "понимаешь",
    "понимаете",
    "слушай",
    "слушайте",
    "блин",
    "э",
    "эм",
    "м",
    "мм",
}

FILLER_PHRASES = (
    "как бы",
    "в общем",
    "в принципе",
    "так сказать",
    "на самом деле",
)

STAGE_PATTERNS = {
    "greeting": (
        "здравствуйте",
        "добрый день",
        "доброе утро",
        "добрый вечер",
        "привет",
        "начнём",
        "начинаем урок",
        "начинаем занятие",
    ),
    "goal_setting": (
        "цель урока",
        "цель занятия",
        "сегодня мы разберём",
        "сегодня мы изучим",
        "сегодня научимся",
        "задача сегодня",
        "план урока",
        "тема урока",
        "тема занятия",
    ),
    "explanation": (
        "объясню",
        "рассмотрим",
        "правило",
        "алгоритм",
        "формула",
        "пример",
        "смысл в том",
        "обратите внимание",
        "потому что",
    ),
    "questions_and_answers": (
        "вопросы",
        "есть вопросы",
        "понятно ли",
        "всё ли понятно",
        "кто скажет",
        "как думаете",
        "скажите",
        "ответьте",
    ),
    "summary": (
        "подведём итог",
        "подведем итог",
        "итоги",
        "резюмируем",
        "в завершение",
        "домашнее задание",
        "на сегодня всё",
        "заканчиваем",
    ),
}

STAGE_LABELS = {
    "greeting": "Приветствие и организационный старт",
    "goal_setting": "Постановка цели и темы занятия",
    "explanation": "Объяснение нового материала",
    "questions_and_answers": "Вопросы ученикам и работа с обратной связью",
    "summary": "Подведение итогов и завершение",
}


def ensure_ffmpeg_in_path() -> str | None:
    existing = shutil.which("ffmpeg")
    if existing:
        return existing

    candidates: list[Path] = [
        Path(
            r"C:\Users\weryc\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.1-full_build\bin\ffmpeg.exe"
        ),
        Path(r"C:\ffmpeg\bin\ffmpeg.exe"),
    ]
    winget_root = Path.home() / r"AppData\Local\Microsoft\WinGet\Packages"
    if winget_root.exists():
        candidates.extend(winget_root.glob("Gyan.FFmpeg*/*/bin/ffmpeg.exe"))

    for candidate in candidates:
        if candidate.is_file():
            bin_dir = str(candidate.parent)
            os.environ["PATH"] = bin_dir + os.pathsep + os.environ.get("PATH", "")
            logger.info("Добавлен ffmpeg в PATH: %s", bin_dir)
            return str(candidate)

    return None


def _tokenize_words(text: str) -> list[str]:
    return re.findall(r"[а-яёa-z0-9]+", text.lower())


def _count_chars_no_spaces(text: str) -> int:
    return len(re.sub(r"\s+", "", text))


@lru_cache(maxsize=1)
def _get_whisper_model() -> WhisperModel:
    model_size = os.getenv("WHISPER_MODEL_SIZE", "small")
    device = (os.getenv("WHISPER_DEVICE") or "auto").strip().lower()
    compute_type = (os.getenv("WHISPER_COMPUTE_TYPE") or "").strip()

    if device == "auto":
        device = "cuda" if os.getenv("CUDA_VISIBLE_DEVICES") != "" else "cpu"

    if not compute_type:
        compute_type = "float16" if device == "cuda" else "int8"

    try:
        logger.info(
            "Загружаю WhisperModel: model=%s device=%s compute_type=%s",
            model_size,
            device,
            compute_type,
        )
        return WhisperModel(model_size, device=device, compute_type=compute_type)
    except Exception as exc:
        if device != "cpu":
            logger.warning(
                "Не удалось поднять Whisper на %s (%s): %s. Переключаюсь на CPU (int8).",
                device,
                compute_type,
                exc,
            )
            return WhisperModel(model_size, device="cpu", compute_type="int8")
        raise


def _find_stage_evidence(segments: list[dict], keywords: tuple[str, ...]) -> list[dict]:
    matches = []
    for idx, seg in enumerate(segments):
        text = (seg.get("text") or "").strip()
        lower = text.lower()
        if any(kw in lower for kw in keywords):
            matches.append({
                "segment_index": idx,
                "start": seg.get("start", 0.0),
                "end": seg.get("end", 0.0),
                "quote": text[:220],
            })
        if len(matches) >= 3:
            break
    return matches


def _build_heuristic_methodical_report(
    segments: list[dict],
    transcript: str,
    avg_wpm: float,
    fillers_total: int,
    repeats_total: int,
    pauses_count: int,
) -> dict:
    total_segments = len(segments)
    stages = {}
    detected_count = 0

    for key, label in STAGE_LABELS.items():
        evidence = _find_stage_evidence(segments, STAGE_PATTERNS[key])
        if key == "questions_and_answers" and not evidence:
            for idx, seg in enumerate(segments):
                text = (seg.get("text") or "").strip()
                if "?" in text:
                    evidence.append({
                        "segment_index": idx,
                        "start": seg.get("start", 0.0),
                        "end": seg.get("end", 0.0),
                        "quote": text[:220],
                    })
                if len(evidence) >= 3:
                    break

        detected = len(evidence) > 0
        if detected:
            detected_count += 1

        stages[key] = {
            "label": label,
            "detected": detected,
            "mentions_count": len(evidence),
            "evidence": evidence,
        }

    questions_count = sum(1 for seg in segments if "?" in (seg.get("text") or ""))
    explanation_ratio = (
        round(min(1.0, stages["explanation"]["mentions_count"] / max(1, total_segments // 3)), 2)
        if total_segments
        else 0.0
    )

    teacher_recommendations = []
    methodist_recommendations = []

    if not stages["goal_setting"]["detected"]:
        teacher_recommendations.append(
            "Чётко проговаривайте цель и ожидаемый результат занятия в начале урока — так ученикам проще удерживать фокус."
        )
        methodist_recommendations.append(
            "Проверить вводную часть следующих занятий педагога на наличие явной постановки учебных целей."
        )

    if not stages["summary"]["detected"]:
        teacher_recommendations.append(
            "Оставляйте 2–3 минуты в конце на подведение итогов и фиксацию ключевых выводов."
        )
        methodist_recommendations.append(
            "Обратить внимание на завершение уроков: фиксируется ли достижение цели и домашнее задание/следующий шаг."
        )

    if questions_count == 0:
        teacher_recommendations.append(
            "Добавьте проверочные вопросы к классу после объяснения сложных фрагментов, чтобы проверять понимание на ходу."
        )
        methodist_recommendations.append(
            "Отметить низкую долю интерактивных вопросов в речи; при повторном наблюдении оценить вовлечённость учеников."
        )

    if avg_wpm > 155:
        teacher_recommendations.append(
            f"Средний темп речи ({avg_wpm} слов/мин) высоковат для учебного объяснения — делайте короткие смысловые акценты."
        )
        methodist_recommendations.append(
            f"Зафиксирован ускоренный темп речи ({avg_wpm} слов/мин) — стоит проверить, успевают ли ученики конспектировать и осмыслять."
        )
    elif 0 < avg_wpm < 85:
        teacher_recommendations.append(
            f"Темп речи ({avg_wpm} слов/мин) замедлен — следите, чтобы паузы не снижали динамику занятия."
        )

    if fillers_total > 0 or repeats_total > 0:
        teacher_recommendations.append(
            f"Замечены слова-паразиты ({fillers_total}) и повторы слов ({repeats_total}) — полезно делать короткую паузу вместо заполнения тишины."
        )

    if pauses_count >= 5:
        methodist_recommendations.append(
            f"Выявлено {pauses_count} длинных пауз между сегментами — проверьте по таймкодам, связаны ли они с практикой/вопросами или с организационными заминками."
        )

    if not teacher_recommendations:
        teacher_recommendations.append(
            "Структура и темп речи выглядят сбалансированно — продолжайте опираться на понятные примеры и обратную связь."
        )

    if not methodist_recommendations:
        methodist_recommendations.append(
            f"Выявлено {detected_count} из {len(STAGE_LABELS)} этапов занятия по ключевым маркерам; используйте отчёт для динамики по серии уроков."
        )

    return {
        "source": "heuristic",
        "stages_detected": detected_count,
        "stages_total": len(STAGE_LABELS),
        "questions_count": questions_count,
        "explanation_density": explanation_ratio,
        "stages": stages,
        "for_teacher": {
            "summary": f"Определено этапов по маркерам: {detected_count} из {len(STAGE_LABELS)}, вопросов в речи: {questions_count}.",
            "recommendations": teacher_recommendations,
        },
        "for_methodist": {
            "summary": f"Этапов структуры: {detected_count}/{len(STAGE_LABELS)}, пауз >= 1.5с: {pauses_count}, слов-паразитов: {fillers_total}.",
            "recommendations": methodist_recommendations,
        },
        "transcript_preview": transcript[:400],
    }


def _try_enhance_with_llm(base_report: dict, transcript: str) -> dict:
    llm_base_url = (os.getenv("LLM_BASE_URL") or "").strip().rstrip("/")
    llm_model = (os.getenv("LLM_MODEL") or "").strip()
    if not llm_base_url or not llm_model or not transcript.strip():
        return base_report

    prompt = (
        "Ты методист ЦЦОД «IT-Куб». На основе краткого отчёта и фрагмента транскрипта "
        "верни строго JSON с ключами teacher_summary, teacher_recommendations (список строк), "
        "methodist_summary, methodist_recommendations (список строк). Без markdown.\n"
        f"Метрики: {json.dumps({'stages_detected': base_report['stages_detected'], 'questions_count': base_report['questions_count']}, ensure_ascii=False)}\n"
        f"Транскрипт: {transcript[:2500]}"
    )

    payload = {
        "model": llm_model,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.2,
    }

    try:
        req = urllib.request.Request(
            f"{llm_base_url}/v1/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        content = raw["choices"][0]["message"]["content"].strip()
        parsed = json.loads(content)

        if isinstance(parsed.get("teacher_summary"), str):
            base_report["for_teacher"]["summary"] = parsed["teacher_summary"]
        if isinstance(parsed.get("teacher_recommendations"), list):
            base_report["for_teacher"]["recommendations"] = [
                str(x) for x in parsed["teacher_recommendations"] if x
            ]
        if isinstance(parsed.get("methodist_summary"), str):
            base_report["for_methodist"]["summary"] = parsed["methodist_summary"]
        if isinstance(parsed.get("methodist_recommendations"), list):
            base_report["for_methodist"]["recommendations"] = [
                str(x) for x in parsed["methodist_recommendations"] if x
            ]
        base_report["source"] = "llm+heuristic"
    except Exception:
        return base_report

    return base_report


def analyze_speech_and_text(
    segments: list[dict],
    transcript: str,
    pause_threshold: float = 1.5,
    avg_wpm: float = 0.0,
) -> dict:
    pauses = []
    for i in range(1, len(segments)):
        prev_end = float(segments[i - 1].get("end", 0.0))
        curr_start = float(segments[i].get("start", 0.0))
        gap = round(curr_start - prev_end, 2)
        if gap >= pause_threshold:
            pauses.append({
                "after_segment": i - 1,
                "before_segment": i,
                "start": round(prev_end, 2),
                "end": round(curr_start, 2),
                "duration": gap,
            })

    valid_wpm_segments = [
        (idx, seg)
        for idx, seg in enumerate(segments)
        if float(seg.get("end", 0.0)) > float(seg.get("start", 0.0))
        and len(_tokenize_words(seg.get("text", ""))) >= 3
    ]

    fastest_segment = None
    slowest_segment = None
    if valid_wpm_segments:
        fast_idx, fast_seg = max(
            valid_wpm_segments, key=lambda item: float(item[1].get("wpm", 0.0))
        )
        slow_idx, slow_seg = min(
            valid_wpm_segments, key=lambda item: float(item[1].get("wpm", 0.0))
        )
        fastest_segment = {
            "index": fast_idx,
            "start": fast_seg.get("start"),
            "end": fast_seg.get("end"),
            "wpm": fast_seg.get("wpm"),
            "text": fast_seg.get("text", ""),
        }
        slowest_segment = {
            "index": slow_idx,
            "start": slow_seg.get("start"),
            "end": slow_seg.get("end"),
            "wpm": slow_seg.get("wpm"),
            "text": slow_seg.get("text", ""),
        }

    words = _tokenize_words(transcript)
    filler_counts: dict[str, int] = {}
    for word in words:
        if word in FILLER_WORDS:
            filler_counts[word] = filler_counts.get(word, 0) + 1

    lower_transcript = " ".join(words)
    for phrase in FILLER_PHRASES:
        cnt = lower_transcript.count(phrase)
        if cnt > 0:
            filler_counts[phrase] = cnt

    sorted_fillers = dict(
        sorted(filler_counts.items(), key=lambda item: item[1], reverse=True)
    )

    repeats = []
    for i in range(1, len(words)):
        if words[i] == words[i - 1] and len(words[i]) > 1:
            repeats.append(words[i])

    repeat_counts: dict[str, int] = {}
    for item in repeats:
        repeat_counts[item] = repeat_counts.get(item, 0) + 1

    unique_words = len(set(words))
    avg_words_per_segment = round(len(words) / len(segments), 1) if segments else 0.0
    fillers_total = sum(sorted_fillers.values())
    repeats_total = len(repeats)

    methodical = _build_heuristic_methodical_report(
        segments=segments,
        transcript=transcript,
        avg_wpm=avg_wpm,
        fillers_total=fillers_total,
        repeats_total=repeats_total,
        pauses_count=len(pauses),
    )
    methodical = _try_enhance_with_llm(methodical, transcript)

    return {
        "pauses_count": len(pauses),
        "pauses": pauses,
        "fastest_segment": fastest_segment,
        "slowest_segment": slowest_segment,
        "fillers_total": fillers_total,
        "fillers": sorted_fillers,
        "repeats_total": repeats_total,
        "repeats": repeat_counts,
        "unique_words": unique_words,
        "avg_words_per_segment": avg_words_per_segment,
        "methodical_report": methodical,
    }


def analyze_audio_file(audio_path: str) -> dict:
    if not audio_path or not os.path.exists(audio_path):
        raise FileNotFoundError(f"Аудиофайл не найден: {audio_path}")

    if ensure_ffmpeg_in_path() is None:
        raise RuntimeError("Не найден ffmpeg в системе — невозможно декодировать аудио.")

    model = _get_whisper_model()
    language = os.getenv("WHISPER_LANGUAGE") or "ru"
    raw_segments, info = model.transcribe(audio_path, language=language, vad_filter=True)

    segments: list[dict] = []
    transcript_parts: list[str] = []
    speech_seconds = 0.0
    total_words = 0
    total_chars = 0

    for seg in raw_segments:
        text = (seg.text or "").strip()
        if not text:
            continue

        start = round(float(seg.start or 0.0), 2)
        end = round(float(seg.end or 0.0), 2)
        seg_duration = max(0.0, float(seg.end or 0.0) - float(seg.start or 0.0))

        seg_words = _tokenize_words(text)
        seg_word_count = len(seg_words)
        seg_char_count = _count_chars_no_spaces(text)

        minutes = seg_duration / 60.0 if seg_duration > 0 else 0.0
        seg_wpm = round(seg_word_count / minutes, 1) if minutes > 0 else 0.0

        speech_seconds += seg_duration
        total_words += seg_word_count
        total_chars += seg_char_count
        transcript_parts.append(text)

        segments.append({
            "start": start,
            "end": end,
            "wpm": seg_wpm,
            "text": text,
        })

    transcript = " ".join(transcript_parts)
    raw_duration = float(getattr(info, "duration", 0.0) or 0.0)
    if raw_duration <= 0.0 and segments:
        raw_duration = float(segments[-1]["end"])

    duration = round(raw_duration, 2)
    speech_seconds_rounded = round(speech_seconds, 2)
    speech_minutes = speech_seconds / 60.0 if speech_seconds > 0 else 0.0

    avg_wpm = round(total_words / speech_minutes, 1) if speech_minutes > 0 else 0.0
    avg_cpm = round(total_chars / speech_minutes, 1) if speech_minutes > 0 else 0.0

    analytics = analyze_speech_and_text(
        segments=segments,
        transcript=transcript,
        avg_wpm=avg_wpm,
    )

    return {
        "transcript": transcript,
        "segments": segments,
        "duration": duration,
        "speech_seconds": speech_seconds_rounded,
        "word_count": total_words,
        "avg_wpm": avg_wpm,
        "avg_cpm": avg_cpm,
        "analytics": analytics,
    }