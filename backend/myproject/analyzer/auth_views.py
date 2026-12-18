import json
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from .models import Profile


def _user_payload(user):
    role = getattr(getattr(user, "profile", None), "role", "teacher")
    return {
        "id": user.pk,
        "username": user.username,
        "email": user.email,
        "role": role,
    }


@csrf_exempt
@require_http_methods(["POST"])
def register_api(request):
    try:
        data = json.loads(request.body.decode("utf-8"))
    except Exception:
        return JsonResponse({"error": "Некорректный JSON."}, status=400)

    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    email = (data.get("email") or "").strip()
    role = data.get("role") or "teacher"

    if not username or not password:
        return JsonResponse({"error": "Укажи username и password."}, status=400)
    if role not in ("teacher", "methodist"):
        return JsonResponse({"error": "Роль должна быть teacher или methodist."}, status=400)
    if User.objects.filter(username=username).exists():
        return JsonResponse({"error": "Пользователь с таким username уже есть."}, status=400)

    user = User.objects.create_user(username=username, password=password, email=email)
    user.profile.role = role
    user.profile.save()
    login(request, user)
    return JsonResponse({"user": _user_payload(user)}, status=201)


@csrf_exempt
@require_http_methods(["POST"])
def login_api(request):
    try:
        data = json.loads(request.body.decode("utf-8"))
    except Exception:
        return JsonResponse({"error": "Некорректный JSON."}, status=400)

    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    user = authenticate(request, username=username, password=password)
    if user is None:
        return JsonResponse({"error": "Неверный логин или пароль."}, status=400)
    login(request, user)
    return JsonResponse({"user": _user_payload(user)})


@csrf_exempt
@require_http_methods(["POST"])
def logout_api(request):
    logout(request)
    return JsonResponse({"ok": True})


@require_http_methods(["GET"])
def me_api(request):
    if not request.user.is_authenticated:
        return JsonResponse({"user": None}, status=401)
    return JsonResponse({"user": _user_payload(request.user)})