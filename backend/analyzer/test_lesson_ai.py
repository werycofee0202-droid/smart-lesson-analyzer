import io
import json
from unittest.mock import patch
from urllib.error import HTTPError

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase

from . import lesson_ai, processing
from .models import Lesson
from .services import analyze_speech_and_text


def _segment(text, start):
    return {"text": text, "start": start, "end": start + 5, "wpm": 120}


class LessonAITests(SimpleTestCase):
    def test_discards_feedback_cut_off_at_schema_limit(self):
        complete = {"observation": "Вопрос проверяет ход рассуждений.", "action": "Добавьте второй пример."}
        cut_off = {**complete, "action": "а" * lesson_ai.MAX_FEEDBACK_LENGTH}
        self.assertEqual(lesson_ai._select_feedback([cut_off, complete, complete]), [complete])

    def test_fragment_budget_and_last_segment_quotes(self):
        segments = [
            _segment(f"Объяснение понятия, пример {index}. " * 7, index * 6)
            for index in range(12)
        ]
        segments.append(_segment("Последний вопрос: как доказать вывод?", 72))
        transcript = " ".join(seg["text"] for seg in segments)
        self.assertGreater(len(transcript), 2500)
        analytics = analyze_speech_and_text(segments, transcript)
        ollama = lesson_ai.Ollama()
        seen = []

        def respond(path, payload=None, **kwargs):
            if path == "/api/ps":
                return {"models": []}
            if payload["keep_alive"] == 0:
                self.assertEqual(payload["messages"], [])
                return {"done": True}
            self.assertFalse(payload["stream"])
            self.assertFalse(payload["think"])
            self.assertEqual(payload["options"]["num_ctx"], 4096)
            self.assertEqual(payload["options"]["temperature"], 0.2)
            system, user = (message["content"] for message in payload["messages"])
            self.assertLessEqual(len((system + user).encode()), lesson_ai.PROMPT_BYTES)
            schema = payload["format"]
            if schema == lesson_ai.CHUNK_SCHEMA:
                lines = [json.loads(line) for line in user.splitlines()[1:]]
                seen.extend(line[3] for line in lines)
                observations = []
                if lines[-1][3] == segments[-1]["text"]:
                    observations = [{
                        "kind": "strength", "aspect": "questions", "reference_id": lines[-1][0],
                        "observation": "Вопрос проверяет ход рассуждений.",
                        "action": "Попросите сравнить два доказательства.",
                    }]
                answer = {"topic": "Доказательство", "summary": "Учитель объясняет ход доказательства.",
                          "observations": observations}
            else:
                self.assertEqual(schema, lesson_ai.SPEECH_SCHEMA)
                answer = {key: {"observation": "Проверка показателя.", "action": "Повторите пример."}
                          for key in ("pace", "pauses", "fillers")}
            return {"done": True, "message": {"content": json.dumps(answer)}}

        with patch.object(ollama, "_request", side_effect=respond) as request:
            report = lesson_ai.analyze_lesson(ollama, segments, 120, analytics)
        self.assertGreater(report["chunk_count"], 1)
        self.assertEqual(seen, [seg["text"].strip() for seg in segments])
        self.assertEqual(request.call_args_list[-2].args[1]["keep_alive"], 0)
        self.assertEqual(report["next_lesson"][0]["evidence"], {
            "segment_id": len(segments), "start": 72, "end": 77, "quote": segments[-1]["text"],
        })

    def test_invalid_json_and_invalid_segment_rejected(self):
        ollama = lesson_ai.Ollama()
        wrong_reference = {
            "topic": "Дроби", "summary": "Урок о дробях.",
            "observations": [{
                "kind": "strength", "aspect": "examples", "reference_id": 999,
                "observation": "Удачный пример.", "action": "Возьмите похожие величины.",
            }],
        }
        broken_responses = [
            {"done": True, "message": {"content": "not json"}},
            {"done": True, "message": {"content": json.dumps(wrong_reference)}},
            {"done": True},
            {"models": []},
        ]
        with (
            patch.object(ollama, "_request", side_effect=broken_responses) as request,
            self.assertLogs("analyzer.lesson_ai", level="WARNING"),
        ):
            with self.assertRaises(lesson_ai.InvalidAnswer):
                lesson_ai.analyze_lesson(ollama, [_segment("Урок о дробях.", 0)], 120, {})
        self.assertEqual(request.call_args_list[-2].args[1]["keep_alive"], 0)


class LessonRetryTests(TestCase):
    def test_ollama_memory_error_saves_transcript_and_retry_skips_whisper(self):
        teacher = get_user_model().objects.create_user("lesson-teacher")
        lesson = Lesson.objects.create(owner=teacher, title="Дроби", audio_file="lessons/test.wav")
        segments = [_segment("Сравним две дроби.", 0)]
        transcript = segments[0]["text"]
        metrics = {"pauses_count": 0}
        transcribed = {"transcript": transcript, "segments": segments, "analytics": metrics, "avg_wpm": 120}

        def memory_error(client, path, payload=None, **kwargs):
            if path == "/api/ps":
                return {"models": []}
            if payload["keep_alive"] == 0:
                return {"done": True}
            lesson.refresh_from_db()
            self.assertEqual((lesson.status, lesson.transcript), ("analyzing", transcript))
            error = HTTPError("http://127.0.0.1:11434/api/chat", 500, "Internal Server Error", {},
                              io.BytesIO(b'{"error":"CUDA out of memory"}'))
            with patch.object(client.opener, "open", side_effect=error):
                return actual_request(client, path, payload, **kwargs)

        actual_request = lesson_ai.Ollama._request
        with (
            patch.object(lesson_ai.Ollama, "_request", autospec=True, side_effect=memory_error),
            patch.object(processing.os.path, "isfile", return_value=True),
            patch.object(processing, "_transcribe", return_value=transcribed) as whisper,
            self.assertLogs("analyzer.processing", level="ERROR"),
        ):
            processing.run_lesson(lesson.pk)
        whisper.assert_called_once()
        lesson.refresh_from_db()
        self.assertEqual(lesson.status, "ai_error")
        self.assertIn("память", lesson.error_message)
        self.assertEqual((lesson.segments, lesson.analytics), (segments, metrics))

        url = f"/api/lessons/{lesson.pk}/retry-ai/"
        self.client.force_login(get_user_model().objects.create_user("other-teacher"))
        self.assertEqual(self.client.post(url).status_code, 403)
        self.client.force_login(teacher)
        with patch("analyzer.views.enqueue_lesson") as enqueue:
            self.assertEqual(self.client.post(url).status_code, 202)
            self.assertEqual(self.client.post(url).status_code, 409)
            enqueue.assert_called_once_with(lesson.pk, ai_only=True)
        with (
            patch.object(processing, "_transcribe") as whisper,
            patch.object(processing, "analyze_lesson", return_value={"topic": "Дроби"}),
        ):
            processing.run_lesson(lesson.pk, ai_only=True)
        whisper.assert_not_called()
        lesson.refresh_from_db()
        self.assertEqual((lesson.status, lesson.transcript), ("done", transcript))
        self.assertEqual(lesson.analytics, {**metrics, "ai_report": {"topic": "Дроби"}})
