from django.shortcuts import get_object_or_404, redirect, render
from .forms import LessonUploadForm
from .models import Lesson
from .services import analyze_audio_file

def lesson_list(request):
    if request.method == "POST":
        form = LessonUploadForm(request.POST, request.FILES)
        if form.is_valid():
            lesson = form.save()
            result = analyze_audio_file(lesson.audio_file.path)
            lesson.transcript = result["transcript"]
            lesson.duration = result["duration"]
            lesson.speech_seconds = result["speech_seconds"]
            lesson.word_count = result["word_count"]
            lesson.avg_wpm = result["avg_wpm"]
            lesson.avg_cpm = result["avg_cpm"]
            lesson.save()
            return redirect("lesson_detail", pk=lesson.pk)
    else:
        form = LessonUploadForm()
    lessons = Lesson.objects.order_by("-created_at")
    return render(request, "analyzer/index.html", {"form": form, "lessons": lessons})

def lesson_detail(request, pk):
    lesson = get_object_or_404(Lesson, pk=pk)
    return render(request, "analyzer/detail.html", {"lesson": lesson})