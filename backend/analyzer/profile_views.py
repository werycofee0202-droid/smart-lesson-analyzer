from django.contrib.auth.models import User
from django.core.paginator import Paginator
from django.db.models import Avg, Count, FloatField, Q
from django.db.models.functions import Cast
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from .models import Lesson, user_full_name, user_role

COMPLETED = Q(status="done")
RECENT_LESSONS = 8
TREND_LESSONS = 10
TREND_FIELDS = ("analytics__fillers_total", "analytics__pauses_count")
HISTORY_FIELDS = ("id", "title", "status", "created_at")


def _summarize_lessons(lessons):
    def average_count(field):
        measured = COMPLETED & Q(**{f"{field}__isnull": False}) & ~Q(**{field: None})
        return Avg(Cast(field, FloatField()), filter=measured)

    return lessons.aggregate(
        uploaded_count=Count("pk"),
        analyzed_count=Count("pk", filter=COMPLETED),
        avg_wpm=Avg("avg_wpm", filter=COMPLETED & Q(speech_seconds__gt=0)),
        avg_fillers=average_count("analytics__fillers_total"),
        avg_pauses=average_count("analytics__pauses_count"),
    )


def _teacher_trend(lessons):
    points = lessons.filter(COMPLETED).values(
        "id", "title", "created_at", "avg_wpm", "speech_seconds", *TREND_FIELDS
    )[:TREND_LESSONS]
    return [
        {
            "id": point["id"],
            "title": point["title"],
            "created_at": point["created_at"],
            "avg_wpm": point["avg_wpm"] if point["speech_seconds"] > 0 else None,
            "fillers_total": point["analytics__fillers_total"],
            "pauses_count": point["analytics__pauses_count"],
        }
        for point in reversed(list(points))
    ]


def _latest_recommendations(lessons):
    latest = (
        lessons.filter(COMPLETED, analytics__ai_report__next_lesson__0__action__isnull=False)
        .values("id", "title", "created_at", "analytics__ai_report__next_lesson").first()
    )
    if latest:
        items = latest.pop("analytics__ai_report__next_lesson")
        latest["actions"] = [
            item["action"] for item in items
            if isinstance(item, dict) and isinstance(item.get("action"), str) and item["action"].strip()
        ][:5]
    return latest


@never_cache
@require_GET
def profile_dashboard(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Нужна авторизация."}, status=401)

    methodist = user_role(request.user) == "methodist"
    teacher_id = request.GET.get("teacher_id")
    teachers = {}
    lessons = Lesson.objects.order_by("-created_at", "-pk")
    if methodist:
        directory = User.objects.filter(profile__role="teacher").select_related("profile").order_by(
            "last_name", "first_name", "pk"
        )
        teachers = {
            str(teacher.pk): {
                "id": teacher.pk,
                "full_name": user_full_name(teacher) or f"Педагог №{teacher.pk}",
                "workplace": teacher.profile.workplace,
            }
            for teacher in directory
        }
        if teacher_id is not None and teacher_id not in teachers:
            return JsonResponse({"error": "Педагог не найден."}, status=404)
        lessons = (
            lessons.filter(owner_id=teachers[teacher_id]["id"])
            if teacher_id is not None else lessons.filter(owner__profile__role="teacher")
        )
    else:
        if teacher_id is not None:
            return JsonResponse({"error": "Нет доступа к урокам другого педагога."}, status=403)
        lessons = lessons.filter(owner=request.user)

    page = Paginator(lessons.values(*HISTORY_FIELDS, "owner_id"), RECENT_LESSONS).get_page(
        request.GET.get("page", 1)
    )
    history = list(page)
    for lesson in history:
        teacher = teachers.get(str(lesson.pop("owner_id")))
        lesson["teacher_name"] = teacher["full_name"] if teacher else None
    return JsonResponse({
        "summary": _summarize_lessons(lessons),
        "lessons": history,
        "page": page.number,
        "pages": page.paginator.num_pages,
        "teachers": list(teachers.values()),
        "trend": [] if methodist else _teacher_trend(lessons),
        "latest_recommendations": None if methodist else _latest_recommendations(lessons),
    })
