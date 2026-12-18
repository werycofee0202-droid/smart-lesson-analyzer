from django.db import models


class Lesson(models.Model):
    STATUS_CHOICES = [
        ("pending", "pending"),
        ("processing", "processing"),
        ("done", "done"),
        ("error", "error"),
    ]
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