from django.conf import settings
from django.db import models
from django.db.models.signals import post_save
from django.dispatch import receiver


class Lesson(models.Model):
    STATUS_CHOICES = [
        ("pending", "pending"),
        ("processing", "processing"),
        ("analyzing", "analyzing"),
        ("done", "done"),
        ("error", "error"),
        ("ai_error", "ai_error"),
    ]
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="lessons",
    )
    title = models.CharField(max_length=255)
    audio_file = models.FileField(upload_to="lessons/")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    error_message = models.TextField(blank=True)
    transcript = models.TextField(blank=True)
    segments = models.JSONField(default=list, blank=True)
    analytics = models.JSONField(default=dict, blank=True)
    duration = models.FloatField(default=0.0)
    speech_seconds = models.FloatField(default=0.0)
    word_count = models.IntegerField(default=0)
    avg_wpm = models.FloatField(default=0.0)
    avg_cpm = models.FloatField(default=0.0)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.title


class Profile(models.Model):
    ROLE_CHOICES = [
        ("teacher", "Педагог"),
        ("methodist", "Методист"),
    ]
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default="teacher")
    middle_name = models.CharField(max_length=150, blank=True)
    workplace = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user.username} ({self.role})"


def user_role(user):
    return getattr(getattr(user, "profile", None), "role", "teacher")


def user_full_name(user):
    middle_name = getattr(getattr(user, "profile", None), "middle_name", "")
    return " ".join(filter(None, (user.last_name, user.first_name, middle_name)))


@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def create_profile(sender, instance, created, **kwargs):
    if created:
        Profile.objects.create(user=instance)
