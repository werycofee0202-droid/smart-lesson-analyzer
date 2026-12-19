from django import forms
from .models import Lesson

class LessonUploadForm(forms.ModelForm):
    class Meta:
        model = Lesson
        fields = ["title", "audio_file"]


class ProfileFieldsForm(forms.Form):
    first_name = forms.CharField(max_length=150, required=False, label="Имя")
    last_name = forms.CharField(max_length=150, required=False, label="Фамилия")
    middle_name = forms.CharField(max_length=150, required=False, label="Отчество")
    workplace = forms.CharField(max_length=255, required=False, label="Место работы")


class ProfileEditForm(ProfileFieldsForm):
    email = forms.EmailField(
        max_length=254,
        label="Электронная почта",
        error_messages={
            "required": "Введите адрес электронной почты.",
            "invalid": "Введите корректный адрес электронной почты.",
        },
    )

    def __init__(self, data, user):
        super().__init__(data)
        self.user = user
        self.username = user.username
        for field in set(self.fields) - data.keys():
            del self.fields[field]

    def clean_email(self):
        email = self.cleaned_data["email"]
        user = self.user
        if email == user.email:
            return email
        users = type(user).objects.exclude(pk=user.pk)
        if users.filter(email__iexact=email).exists():
            raise forms.ValidationError("Эта электронная почта уже зарегистрирована.")
        if user.email and user.username.casefold() == user.email.casefold():
            username = type(user).normalize_username(email)
            if len(username) > user._meta.get_field("username").max_length:
                raise forms.ValidationError("Адрес для входа не должен превышать 150 символов.")
            if users.filter(username__iexact=username).exists():
                raise forms.ValidationError("Этот адрес уже используется как логин.")
            self.username = username
        return email
