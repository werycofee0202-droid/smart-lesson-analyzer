"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

type LessonItem = {
  id: number;
  title: string;
  status: "pending" | "processing" | "done" | "error";
  error_message: string;
  duration: number;
  speech_seconds: number;
  word_count: number;
  avg_wpm: number;
  avg_cpm: number;
  created_at: string;
};

export default function HomePage() {
  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const loadLessons = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/lessons/`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setLessons(data.lessons || []);
    } catch {
    
    }
  }, []);

  useEffect(() => {
    loadLessons();
  }, [loadLessons]);

  useEffect(() => {
    const hasActive = lessons.some(
      (item) => item.status === "pending" || item.status === "processing"
    );
    if (!hasActive) return;
    const timer = setInterval(loadLessons, 2500);
    return () => clearInterval(timer);
  }, [lessons, loadLessons]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!title.trim() || !file) {
      setError("Укажи название и выбери аудиофайл.");
      return;
    }
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("title", title.trim());
      formData.append("audio_file", file);
      const res = await fetch(`${API_URL}/api/lessons/`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError("Не удалось загрузить файл. Проверь поля формы.");
        return;
      }
      setTitle("");
      setFile(null);
      setLessons((prev) => [data, ...prev]);
    } catch {
      setError("Ошибка соединения с сервером.");
    } finally {
      setSubmitting(false);
    }
  }``

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100">
      <div className="mx-auto max-w-4xl px-6 py-12">
       <header className="mb-10 border-b border-neutral-800 pb-6">
  <h1 className="text-2xl font-semibold tracking-tight">Speak-Peak</h1>
</header>

        <section className="mb-12 rounded-xl border border-neutral-800 bg-neutral-900/60 p-6">
          <h2 className="mb-4 text-base font-medium">Новая запись</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs text-neutral-400">Название лекции</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Например: Введение в алгоритмы"
                className="w-full rounded-lg border border-neutral-800 bg-neutral-950 px-3.5 py-2.5 text-sm text-neutral-100 outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-neutral-400">Аудиофайл</label>
              <input
                type="file"
                accept="audio/*"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="block w-full text-sm text-neutral-300 file:mr-4 file:rounded-lg file:border-0 file:bg-neutral-800 file:px-4 file:py-2 file:text-xs file:font-medium file:text-neutral-100 hover:file:bg-neutral-700"
              />
            </div>
            {error && <p className="text-sm text-red-400">{error}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-500 disabled:opacity-50"
            >
              {submitting ? "Отправка..." : "Загрузить и анализировать"}
            </button>
          </form>
        </section>

        <section>
          <h2 className="mb-4 text-base font-medium">Загруженные лекции</h2>
          <div className="divide-y divide-neutral-800 rounded-xl border border-neutral-800 bg-neutral-900/40">
            {lessons.length === 0 ? (
              <div className="p-6 text-sm text-neutral-400">Пока записей нет.</div>
            ) : (
              lessons.map((lesson) => (
                <div
                  key={lesson.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                >
                  <div>
                    <Link
                      href={`/lessons/${lesson.id}`}
                      className="text-sm font-medium text-neutral-100 hover:text-blue-400"
                    >
                      {lesson.title}
                    </Link>
                    <div className="mt-1 text-xs text-neutral-400">
                      Статус: <span className="text-neutral-200">{lesson.status}</span>
                      {lesson.status === "done" && (
                        <> · {lesson.avg_wpm} слов/мин · {lesson.word_count} слов</>
                      )}
                    </div>
                  </div>
                  <Link
                    href={`/lessons/${lesson.id}`}
                    className="rounded-lg border border-neutral-800 px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-700"
                  >
                    Открыть
                  </Link>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </main>
  );
}