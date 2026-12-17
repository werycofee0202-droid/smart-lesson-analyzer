from django.urls import path
from . import views

urlpatterns = [
    path("api/lessons/", views.lesson_collection, name="lesson_collection"),
    path("api/lessons/<int:pk>/", views.lesson_detail_api, name="lesson_detail_api"),
]