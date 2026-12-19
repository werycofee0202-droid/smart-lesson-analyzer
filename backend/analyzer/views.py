import os
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from .forms import LessonUploadForm
from .models import Lesson
from .processing import enqueue_lesson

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


def _serialize_lesson(lesson, include_details=False, user_id=None):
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
        data["can_retry_ai"] = (
            lesson.owner_id == user_id and lesson.status == "ai_error" and bool(lesson.segments)
        )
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
    enqueue_lesson(lesson.pk)
    return JsonResponse(_serialize_lesson(lesson, include_details=True, user_id=request.user.id), status=201)


@require_http_methods(["GET"])
def lesson_detail_api(request, pk):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Нужна авторизация."}, status=401)
    lesson = get_object_or_404(Lesson, pk=pk)
    role = _user_role(request)
    if role != "methodist" and lesson.owner_id != request.user.id:
        return JsonResponse({"error": "Нет доступа к этому уроку."}, status=403)
    return JsonResponse(_serialize_lesson(lesson, include_details=True, user_id=request.user.id))


@csrf_exempt
@require_http_methods(["POST"])
def lesson_retry_ai(request, pk):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Нужна авторизация."}, status=401)
    lesson = get_object_or_404(Lesson, pk=pk)
    if lesson.owner_id != request.user.id:
        return JsonResponse({"error": "Повторить анализ может владелец урока."}, status=403)
    if not lesson.segments or not Lesson.objects.filter(pk=pk, status="ai_error").update(
        status="pending", error_message=""
    ):
        return JsonResponse({"error": "Сейчас повторный анализ недоступен."}, status=409)

    lesson.status = "pending"
    lesson.error_message = ""
    enqueue_lesson(lesson.pk, ai_only=True)
    return JsonResponse(_serialize_lesson(lesson, include_details=True, user_id=request.user.id), status=202)
