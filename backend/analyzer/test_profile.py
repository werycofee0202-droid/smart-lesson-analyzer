from tempfile import TemporaryDirectory

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from django.urls import reverse

from .models import Lesson


class ProfileTests(TestCase):
    def test_registration_details_and_email_change_keep_email_login(self):
        client = Client(enforce_csrf_checks=True)
        password = "profile-test-password"
        registration = {
            "email": "anna@example.test", "password": password,
            "first_name": "Анна", "last_name": "Иванова", "middle_name": "Олеговна", "workplace": "Школа №1",
        }
        response = client.post(reverse("register_api"), registration, content_type="application/json")
        self.assertEqual(response.status_code, 201)
        user = response.json()["user"]
        self.assertEqual(user["profile"]["full_name"], "Иванова Анна Олеговна")
        self.assertEqual(user["profile"]["workplace"], "Школа №1")

        url = reverse("me_api")
        token = client.get(url).json()["csrf_token"]
        changes = {"email": "anna.new@example.test", "workplace": "Лицей"}
        self.assertEqual(client.patch(url, changes, content_type="application/json").status_code, 403)
        response = client.patch(url, changes, content_type="application/json", headers={"X-CSRFToken": token})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["user"]["username"], changes["email"])
        self.assertEqual(client.get(url).json()["user"]["profile"]["workplace"], "Лицей")
        client.post(reverse("logout_api"))
        self.assertEqual(client.get(url).status_code, 401)
        response = client.post(reverse("login_api"), {
            "username": changes["email"], "password": password,
        }, content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["user"]["id"], user["id"])

    def test_profile_allows_partial_edits_and_rejects_email_conflicts(self):
        user = User.objects.create_user(username="teacher", email="teacher@example.test")
        User.objects.create_user(username="other", email="other@example.test")
        self.client.force_login(user)
        url = reverse("me_api")
        for value in ("OTHER@example.test", "invalid address", 123):
            with self.subTest(value=value):
                response = self.client.patch(url, {"email": value}, content_type="application/json")
                self.assertEqual(response.status_code, 400)
        response = self.client.patch(url, {"email": "updated@example.test"}, content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["user"]["username"], "teacher")
        self.assertEqual(response.json()["user"]["email"], "updated@example.test")

    def test_profile_cannot_set_role_or_other_user_id(self):
        teacher = User.objects.create_user(username="teacher")
        other = User.objects.create_user(username="other")
        self.client.force_login(teacher)
        for data in ({"role": "methodist"}, {"id": other.pk, "first_name": "Чужое имя"}):
            response = self.client.patch(reverse("me_api"), data, content_type="application/json")
            self.assertEqual(response.status_code, 400)
        teacher.profile.refresh_from_db()
        other.refresh_from_db()
        self.assertEqual(teacher.profile.role, "teacher")
        self.assertEqual(other.first_name, "")

    def test_public_registration_cannot_grant_methodist_access(self):
        response = self.client.post(reverse("register_api"), {
            "email": "new@example.test", "password": "profile-test-password", "role": "methodist",
        }, content_type="application/json")
        self.assertEqual(response.status_code, 403)
        self.assertFalse(User.objects.filter(email="new@example.test").exists())


class ProfileDashboardTests(TestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(username="teacher", first_name="Анна", last_name="Иванова")
        self.other = User.objects.create_user(username="other", first_name="Мария")
        self.methodist = User.objects.create_user(username="methodist")
        self.methodist.profile.role = "methodist"
        self.methodist.profile.save(update_fields=["role"])
        self.dashboard = reverse("profile_dashboard")

    def test_teacher_metrics_history_and_ai_are_scoped_and_ordered(self):
        first = Lesson.objects.create(owner=self.teacher, title="Первый", status="done", avg_wpm=110,
                                      speech_seconds=10, analytics={"fillers_total": 3, "pauses_count": 0})
        report = Lesson.objects.create(owner=self.teacher, title="Отчёт", status="done", avg_wpm=130,
                                       speech_seconds=10, analytics={"fillers_total": 1, "pauses_count": 2,
                                                                    "ai_report": {"next_lesson": [
                                                                        {"action": "Добавьте второй пример."}
                                                                    ]}})
        pending = Lesson.objects.create(owner=self.teacher, title="В работе", status="analyzing")
        foreign = Lesson.objects.create(owner=self.other, title="Чужой отчёт", status="done", avg_wpm=200,
                                        analytics={"ai_report": {"next_lesson": [{"action": "Чужой совет."}]}})
        self.assertEqual(self.client.get(self.dashboard).status_code, 401)
        self.client.force_login(self.teacher)
        data = self.client.get(self.dashboard).json()
        self.assertEqual(data["summary"], {
            "uploaded_count": 3, "analyzed_count": 2, "avg_wpm": 120, "avg_fillers": 2, "avg_pauses": 1,
        })
        self.assertEqual([lesson["id"] for lesson in data["lessons"]], [pending.pk, report.pk, first.pk])
        self.assertEqual([point["id"] for point in data["trend"]], [first.pk, report.pk])
        self.assertEqual(data["trend"][0]["pauses_count"], 0)
        self.assertEqual(data["latest_recommendations"]["actions"], ["Добавьте второй пример."])
        self.assertEqual(data["latest_recommendations"]["id"], report.pk)
        self.assertEqual(data["teachers"], [])
        self.assertEqual(self.client.get(self.dashboard, {"teacher_id": self.other.pk}).status_code, 403)
        self.assertEqual(self.client.get(reverse("lesson_detail_api", args=[foreign.pk])).status_code, 403)

    def test_methodist_can_browse_each_teacher_and_filter_summary(self):
        mine = Lesson.objects.create(owner=self.teacher, title="Учитель", status="done", speech_seconds=20,
                                     avg_wpm=90, analytics={"fillers_total": 5, "pauses_count": None})
        Lesson.objects.create(owner=self.other, title="Коллега", status="done")
        Lesson.objects.create(owner=self.methodist, title="Личная запись методиста", status="done")
        Lesson.objects.create(title="Архив без владельца", status="done")
        self.client.force_login(self.methodist)
        all_teachers = self.client.get(self.dashboard).json()
        self.assertCountEqual([row["id"] for row in all_teachers["teachers"]], [self.teacher.pk, self.other.pk])
        self.assertEqual(all_teachers["summary"]["uploaded_count"], 2)
        self.assertEqual(all_teachers["summary"]["avg_fillers"], 5)
        self.assertIsNone(all_teachers["summary"]["avg_pauses"])
        self.assertNotIn("email", all_teachers["teachers"][0])
        filtered = self.client.get(self.dashboard, {"teacher_id": self.teacher.pk}).json()
        self.assertEqual(filtered["summary"]["analyzed_count"], 1)
        self.assertEqual(filtered["summary"]["avg_wpm"], 90)
        self.assertEqual([row["id"] for row in filtered["lessons"]], [mine.pk])
        self.assertEqual(filtered["lessons"][0]["teacher_name"], "Иванова Анна")
        self.assertEqual(self.client.get(reverse("lesson_detail_api", args=[mine.pk])).status_code, 200)
        self.assertEqual(self.client.get(self.dashboard, {"teacher_id": self.methodist.pk}).status_code, 404)

    def test_history_paginates_and_legacy_metrics_stay_missing(self):
        Lesson.objects.bulk_create(
            [Lesson(owner=self.teacher, title=f"Урок {i}", status="done") for i in range(10)]
        )
        self.client.force_login(self.teacher)
        first = self.client.get(self.dashboard).json()
        second = self.client.get(self.dashboard, {"page": 2}).json()
        self.assertEqual((len(first["lessons"]), len(second["lessons"]), second["page"]), (8, 2, 2))
        self.assertIsNone(first["trend"][0]["avg_wpm"])
        self.assertIsNone(first["trend"][0]["fillers_total"])
        self.assertIsNone(first["latest_recommendations"])

    def test_uploaded_audio_uses_same_access_rules_as_report(self):
        with TemporaryDirectory() as media, override_settings(MEDIA_ROOT=media):
            self.client.force_login(self.teacher)
            audio = SimpleUploadedFile("test.wav", b"test wave", content_type="audio/wav")
            uploaded = self.client.post(reverse("lesson_collection"), {"title": "Урок", "audio_file": audio})
            self.assertEqual(uploaded.status_code, 201)
            url = uploaded.json()["audio_url"]
            response = self.client.get(url)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(b"".join(response.streaming_content), b"test wave")
            response.close()
            self.client.force_login(self.other)
            self.assertEqual(self.client.get(url).status_code, 403)
            self.client.force_login(self.methodist)
            response = self.client.head(url)
            self.assertEqual(response.status_code, 200)
            response.close()
            self.client.logout()
            self.assertEqual(self.client.get(url).status_code, 401)
