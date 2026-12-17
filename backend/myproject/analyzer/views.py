import threading
from django.db import close_old_connections
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from .forms import LessonUploadForm
from .models import Lesson
from .services import analyze_audio_file

def _run_analysis(lesson_id):
    close_old_connections()
    lesson = Lesson.objects.filter(pk=lesson_id).first()
    if not lesson:
        return
    lesson.status = "processing"
    lesson.error_message = ""
    lesson.save(update_fields=["status", "error_message"])
    try:
        result = analyze_audio_file(lesson.audio_file.path)
        lesson.transcript = result["transcript"]
        lesson.segments = result["segments"]
        lesson.duration = result["duration"]
        lesson.speech_seconds = result["speech_seconds"]
        lesson.word_count = result["word_count"]
        lesson.avg_wpm = result["avg_wpm"]
        lesson.avg_cpm = result["avg_cpm"]
        lesson.status = "done"
        lesson.save()
    except Exception as exc:
        lesson.status = "error"
        lesson.error_message = str(exc)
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
    return data

@csrf_exempt
@require_http_methods(["GET", "POST"])
def lesson_collection(request):
    if request.method == "GET":
        lessons = Lesson.objects.order_by("-created_at")
        return JsonResponse({"lessons": [_serialize_lesson(item) for item in lessons]})
    form = LessonUploadForm(request.POST, request.FILES)
    if not form.is_valid():
        return JsonResponse({"errors": form.errors}, status=400)
    lesson = form.save(commit=False)
    lesson.status = "pending"
    lesson.save()
    worker = threading.Thread(target=_run_analysis, args=(lesson.pk,), daemon=True)
    worker.start()
    return JsonResponse(_serialize_lesson(lesson, include_details=True), status=201)

@require_http_methods(["GET"])
def lesson_detail_api(request, pk):
    lesson = get_object_or_404(Lesson, pk=pk)
    return JsonResponse(_serialize_lesson(lesson, include_details=True))