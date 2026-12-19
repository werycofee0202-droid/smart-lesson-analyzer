import json
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from .forms import ProfileEditForm, ProfileFieldsForm
from .models import Profile, user_full_name, user_role


def _user_payload(user):
    profile = getattr(user, "profile", None)
    return {
        "id": user.pk,
        "username": user.username,
        "email": user.email,
        "role": user_role(user),
        "profile": {
            "first_name": user.first_name,
            "last_name": user.last_name,
            "middle_name": getattr(profile, "middle_name", ""),
            "workplace": getattr(profile, "workplace", ""),
            "full_name": user_full_name(user),
        },
    }


@csrf_exempt
@require_http_methods(["POST"])
def register_api(request):
    try:
        data = json.loads(request.body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return JsonResponse({"error": "Некорректный JSON."}, status=400)
    if not isinstance(data, dict):
        return JsonResponse({"error": "Некорректный JSON."}, status=400)

    username = data.get("username") or ""
    email = data.get("email") or ""
    password = data.get("password")
    role = data.get("role") or "teacher"

    if not isinstance(password, str) or not password:
        return JsonResponse({"error": "Введите пароль."}, status=400)
    if not isinstance(username, str) or not isinstance(email, str):
        return JsonResponse({"error": "Логин и электронная почта должны быть строками."}, status=400)

    email = email.strip()
    username = username.strip()
    if email or not username:
        try:
            validate_email(email)
        except ValidationError:
            return JsonResponse({"error": "Введите корректный адрес электронной почты."}, status=400)
        if User.objects.filter(email__iexact=email).exists():
            return JsonResponse({"error": "Эта электронная почта уже зарегистрирована."}, status=400)
    username = username or email

    username = User.normalize_username(username)
    if len(username) > User._meta.get_field("username").max_length:
        return JsonResponse({"error": "Логин не должен превышать 150 символов."}, status=400)
    if role not in ("teacher", "methodist"):
        return JsonResponse({"error": "Роль должна быть teacher или methodist."}, status=400)
    if role == "methodist":
        return JsonResponse({"error": "Роль методиста назначает администратор."}, status=403)

    profile_form = ProfileFieldsForm(data)
    if not profile_form.is_valid():
        return JsonResponse({"error": "Проверьте длину ФИО и названия места работы."}, status=400)
    fields = profile_form.cleaned_data

    duplicate = {"error": "Пользователь с таким логином уже есть."}
    if User.objects.filter(username=username).exists():
        return JsonResponse(duplicate, status=400)

    try:
        with transaction.atomic():
            user = User.objects.create_user(
                username=username, password=password, email=email,
                first_name=fields["first_name"], last_name=fields["last_name"],
            )
            user.profile.middle_name = fields["middle_name"]
            user.profile.workplace = fields["workplace"]
            user.profile.save(update_fields=["middle_name", "workplace"])
    except IntegrityError:
        if User.objects.filter(username=username).exists():
            return JsonResponse(duplicate, status=400)
        raise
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


@never_cache
@require_http_methods(["GET", "PATCH"])
def me_api(request):
    if not request.user.is_authenticated:
        return JsonResponse({"user": None}, status=401)
    if request.method == "GET":
        return JsonResponse({"user": _user_payload(request.user), "csrf_token": get_token(request)})

    try:
        data = json.loads(request.body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return JsonResponse({"error": "Некорректный JSON."}, status=400)
    allowed = {*ProfileFieldsForm.base_fields, "email"}
    if not isinstance(data, dict) or data.keys() - allowed:
        return JsonResponse({"error": "Запрос содержит поля, недоступные для редактирования."}, status=400)
    if any(not isinstance(value, str) for value in data.values()):
        return JsonResponse({"error": "Значения полей профиля должны быть строками."}, status=400)

    try:
        with transaction.atomic():
            user = User.objects.select_for_update().get(pk=request.user.pk)
            form = ProfileEditForm(data, user)
            if not form.is_valid():
                errors = {key: list(messages) for key, messages in form.errors.items()}
                return JsonResponse({"error": "Проверьте данные профиля.", "errors": errors}, status=400)

            user_updates = []
            for name in ("first_name", "last_name", "email"):
                if name in form.cleaned_data:
                    setattr(user, name, form.cleaned_data[name])
                    user_updates.append(name)
            if form.username != user.username:
                user.username = form.username
                user_updates.append("username")
            if user_updates:
                user.save(update_fields=user_updates)

            profile_updates = {
                name: form.cleaned_data[name]
                for name in ("middle_name", "workplace") if name in form.cleaned_data
            }
            if profile_updates:
                profile, _ = Profile.objects.get_or_create(user=user)
                for name, value in profile_updates.items():
                    setattr(profile, name, value)
                profile.save(update_fields=list(profile_updates))
    except IntegrityError:
        return JsonResponse({"error": "Адрес для входа уже используется."}, status=409)

    return JsonResponse({"user": _user_payload(user)})
