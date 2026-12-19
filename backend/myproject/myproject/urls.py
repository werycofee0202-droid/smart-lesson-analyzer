from django.contrib import admin
from django.urls import path

urlpatterns = [
    path('admin/', admin.site.urls),
]
from django.conf import settings
from django.contrib import admin
from django.urls import include, path
from analyzer.views import lesson_audio_api

urlpatterns = [
    path("admin/", admin.site.urls),
    path(f"{settings.MEDIA_URL.strip('/')}/lessons/<path:filename>", lesson_audio_api, name="lesson_audio_api"),
    path("", include("analyzer.urls")),
]
