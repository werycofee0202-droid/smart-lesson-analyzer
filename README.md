# Speak-Peak

Мобильный веб-сервис для анализа аудиозаписей уроков. Speak-Peak распознаёт речь, проверяет структуру занятия, считает речевые метрики и формирует отчёт для педагога и методиста.

## Возможности

- регистрация и вход педагогов;
- профиль педагога с ФИО, местом работы и контактными данными;
- загрузка аудио урока и автоматическое распознавание речи;
- анализ темпа речи, слов-паразитов, повторов и пауз;
- проверка этапов урока по чек-листу;
- история уроков и повторное открытие отчётов;
- привязка каждого урока к педагогу и подсчёт разборов;
- отдельный доступ методиста к урокам педагогов.

## Стек

- Backend: Python, Django, SQLite.
- Frontend: Next.js, React, TypeScript, Tailwind CSS.
- Распознавание: faster-whisper.
- Обработка аудио: PyAV, SoundFile, NumPy.

## Структура

```text
backend/
  analyzer/         # модели, API, анализ аудио и миграции
  config/           # настройки Django и маршруты
  manage.py
frontend/
  app/              # страницы и компоненты Next.js
  public/           # статические ресурсы
```

## Требования

- Python 3.14 или совместимая версия, поддерживаемая установленным Django.
- Node.js 20.9 или новее.
- ffmpeg — рекомендуется для проверки и конвертации аудио.
- NVIDIA GPU и CUDA — необязательно; параметры Whisper можно переопределить переменными окружения.

## Запуск backend

Из корня репозитория:

```powershell
py -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
cd backend
python manage.py migrate
python manage.py runserver
```

Backend будет доступен на `http://127.0.0.1:8000`.

## Запуск frontend

В отдельном терминале из корня репозитория:

```powershell
cd frontend
npm install
npm run dev
```

Frontend будет доступен на `http://localhost:3000`.

Для другого адреса backend создай `frontend/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
```

## Переменные backend

При необходимости задай переменные окружения:

```env
DJANGO_SECRET_KEY=change-this-value
DJANGO_DEBUG=true
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
MAX_AUDIO_SIZE_MB=200
WHISPER_DEVICE=cuda
WHISPER_COMPUTE_TYPE=float16
```

Для локального запуска используется SQLite. Файл базы данных и загруженные аудиозаписи не следует добавлять в Git.

## Проверки

Backend:

```powershell
cd backend
python manage.py check
python manage.py test
```

Frontend:

```powershell
cd frontend
npm run lint
npm run build
```

## Ограничения

- Точность распознавания зависит от качества записи, фонового шума и особенностей речи.
- Автоматический анализ не заменяет экспертную методическую оценку.
- Диаризация и точное определение реплик отдельных учеников требуют отдельной проверки и настройки.
- Для публичного развёртывания нужно настроить HTTPS, секретный ключ, домены, хранилище аудио и очередь фоновых задач.
