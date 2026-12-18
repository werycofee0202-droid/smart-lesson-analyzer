import os
import threading
from django.db import close_old_connections
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from .forms import LessonUploadForm
from .models import Lesson
from .services import analyze_audio_file

ALLOWED_EXTENSIONS = {".mp3", ".wav", ".m4a", ".ogg", ".webm", ".flac"}
MAX_FILE_SIZE_MB = int(os.getenv("MAX_AUDIO_SIZE_MB", "200"))


def _validate_audio_file(uploaded_file):
    if not uploaded_file:
        return "Не выбран аудиофайл."
    ext = os.path.splitext(uploaded_file.name or "")[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        return (
            f"Неподдерживаемый формат файла ({ext or 'без расширения'}). "
            f"Разрешены: {', '.join(sorted(ALLOWED_EXTENSIONS))}."
        )
    if uploaded_file.size <= 0:
        return "Загруженный файл пустой."
    max_bytes = MAX_FILE_SIZE_MB * 1024 * 1024
    if uploaded_file.size > max_bytes:
        return f"Файл слишком большой (максимум {MAX_FILE_SIZE_MB} МБ)."
    return None


def _run_analysis(lesson_id):
    close_old_connections()
    lesson = Lesson.objects.filter(pk=lesson_id).first()
    if not lesson:
        return
    lesson.status = "processing"
    lesson.error_message = ""
    lesson.save(update_fields=["status", "error_message"])
    try:
        if not lesson.audio_file or not os.path.exists(lesson.audio_file.path):
            raise FileNotFoundError("Аудиофайл не найден на диске.")

        result = analyze_audio_file(lesson.audio_file.path)
        lesson.transcript = result.get("transcript", "")
        lesson.segments = result.get("segments", [])
        lesson.analytics = result.get("analytics", {})
        lesson.duration = result.get("duration", 0.0)
        lesson.speech_seconds = result.get("speech_seconds", 0.0)
        lesson.word_count = result.get("word_count", 0)
        lesson.avg_wpm = result.get("avg_wpm", 0.0)
        lesson.avg_cpm = result.get("avg_cpm", 0.0)
        lesson.status = "done"
        lesson.save()
    except Exception as exc:
        lesson.status = "error"
        lesson.error_message = str(exc)[:1000]
        lesson.save(update_fields=["status", "error_message"])
    finally:
        close_old_connections()


def _serialize_lesson(lesson, include_details=False):
    data = {
        "id": lesson.pk,
        "title": lesson.title,
        "status": lesson.status,
        "error_message": lesson.error_message,
        "duration": lesson.duration,
        "speech_seconds": lesson.speech_seconds,
        "word_count": lesson.word_count,
        "avg_wpm": lesson.avg_wpm,
        "avg_cpm": lesson.avg_cpm,
        "created_at": lesson.created_at.isoformat(),
    }
    if include_details:
        data["audio_url"] = lesson.audio_file.url if lesson.audio_file else None
        data["transcript"] = lesson.transcript
        data["segments"] = lesson.segments
        data["analytics"] = lesson.analytics
    return data


def _user_role(request):
    if not request.user.is_authenticated:
        return None
    return getattr(getattr(request.user, "profile", None), "role", "teacher")


@csrf_exempt
@require_http_methods(["GET", "POST"])
def lesson_collection(request):
    if request.method == "GET":
        if not request.user.is_authenticated:
            return JsonResponse({"error": "Нужна авторизация."}, status=401)
        role = _user_role(request)
        qs = Lesson.objects.order_by("-created_at")
        if role != "methodist":
            qs = qs.filter(owner=request.user)
        return JsonResponse({"lessons": [_serialize_lesson(item) for item in qs]})

    if not request.user.is_authenticated:
        return JsonResponse({"error": "Нужна авторизация."}, status=401)

    form = LessonUploadForm(request.POST, request.FILES)
    if not form.is_valid():
        return JsonResponse({"errors": form.errors}, status=400)

    file_error = _validate_audio_file(request.FILES.get("audio_file"))
    if file_error:
        return JsonResponse({"errors": {"audio_file": [file_error]}}, status=400)

    lesson = form.save(commit=False)
    lesson.owner = request.user
    lesson.status = "pending"
    lesson.save()
    worker = threading.Thread(target=_run_analysis, args=(lesson.pk,), daemon=True)
    worker.start()
    return JsonResponse(_serialize_lesson(lesson, include_details=True), status=201)


@require_http_methods(["GET"])
def lesson_detail_api(request, pk):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Нужна авторизация."}, status=401)
    lesson = get_object_or_404(Lesson, pk=pk)
    role = _user_role(request)
    if role != "methodist" and lesson.owner_id != request.user.id:
        return JsonResponse({"error": "Нет доступа к этому уроку."}, status=403)
    return JsonResponse(_serialize_lesson(lesson, include_details=True))