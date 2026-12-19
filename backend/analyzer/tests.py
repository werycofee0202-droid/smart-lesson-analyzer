from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse

from .models import Lesson, Teacher


class TeacherAccountTests(TestCase):
    def test_registration_creates_teacher_profile(self):
        response = self.client.post(
            reverse("register_api"),
            data={
                "username": "teacher_one",
                "password": "strong-pass-2026",
                "email": "teacher@example.com",
                "last_name": "Иванова",
                "first_name": "Анна",
                "middle_name": "Петровна",
                "workplace": "IT-Куб",
                "phone": "+79990000000",
            },
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(username="teacher_one")
        teacher = Teacher.objects.get(user=user)
        self.assertEqual(teacher.full_name, "Иванова Анна Петровна")
        self.assertEqual(user.profile.role, "teacher")

    def test_registration_cannot_assign_methodist_role(self):
        response = self.client.post(
            reverse("register_api"),
            data={
                "username": "teacher_two",
                "password": "strong-pass-2026",
                "email": "teacher2@example.com",
                "last_name": "Петров",
                "first_name": "Иван",
                "role": "methodist",
            },
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(User.objects.get(username="teacher_two").profile.role, "teacher")

    def test_teacher_lesson_count_is_calculated_from_lessons(self):
        user = User.objects.create_user(username="teacher_three", password="strong-pass-2026")
        teacher = Teacher.objects.create(user=user, last_name="Сидоров", first_name="Пётр")
        self.assertEqual(teacher.lesson_count, 0)
        Lesson.objects.create(title="Первый урок", teacher=teacher)
        self.assertEqual(teacher.lesson_count, 1)
