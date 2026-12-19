from django.urls import path
from . import auth_views, profile_views, views

urlpatterns = [
    path("api/auth/register/", auth_views.register_api, name="register_api"),
    path("api/auth/login/", auth_views.login_api, name="login_api"),
    path("api/auth/logout/", auth_views.logout_api, name="logout_api"),
    path("api/auth/me/", auth_views.me_api, name="me_api"),
    path("api/profile/dashboard/", profile_views.profile_dashboard, name="profile_dashboard"),
    path("api/lessons/", views.lesson_collection, name="lesson_collection"),
    path("api/lessons/<int:pk>/", views.lesson_detail_api, name="lesson_detail_api"),
    path("api/lessons/<int:pk>/retry-ai/", views.lesson_retry_ai, name="lesson_retry_ai"),
]
