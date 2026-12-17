"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

type SegmentItem = {
  start: number;
  end: number;
  wpm: number;
  text: string;
};

type LessonDetail = {
  id: number;
  title: string;
  status: "pending" | "processing" | "done" | "error";
  error_message: string;
  audio_url: string | null;
  transcript: string;
  segments: SegmentItem[];
  duration: number;
  speech_seconds: number;
  word_count: number;
  avg_wpm: number;
  avg_cpm: number;
};

function LessonDetailContent() {
  const params = useParams<{ id: string }>();
  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!params?.id) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function fetchDetail() {
      try {
        const res = await fetch(`${API_URL}/api/lessons/${params.id}/`, {
          cache: "no-store",
        });
        if (!res.ok) {
          if (active) setLoading(false);
          return;
        }
        const data: LessonDetail = await res.json();
        if (!active) return;
        setLesson(data);
        setLoading(false);
        if (data.status === "pending" || data.status === "processing") {
          timer = setTimeout(fetchDetail, 2500);
        }
      } catch {
        if (active) setLoading(false);
      }
    }

    fetchDetail();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [params?.id]);

  if (loading) {
    return (
      <main className="min-h-screen bg-neutral-950 p-10 text-sm text-neutral-400">
        Загрузка данных...
      </main>
    );
  }

  if (!lesson) {
    return (
      <main className="min-h-screen bg-neutral-950 p-10 text-sm text-neutral-300">
        Урок не найден.{" "}
        <Link href="/" className="text-blue-400 underline">
          Назад
        </Link>
      </main>
    );
  }

  const audioSrc = lesson.audio_url
    ? lesson.audio_url.startsWith("http")
      ? lesson.audio_url
      : `${API_URL}${lesson.audio_url}`
    : null;

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100">
      <div className="mx-auto max-w-4xl px-6 py-12">
        <Link href="/" className="text-xs text-neutral-400 hover:text-neutral-200">
          ← К списку лекций
        </Link>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-b border-neutral-800 pb-6">
          <h1 className="text-2xl font-semibold tracking-tight">{lesson.title}</h1>
          <span className="rounded-md border border-neutral-800 bg-neutral-900 px-3 py-1 text-xs text-neutral-300">
            {lesson.status}
          </span>
        </div>

        {audioSrc && (
          <div className="mt-6">
            <audio controls src={audioSrc} className="w-full" />
          </div>
        )}

        {lesson.status === "error" && (
          <div className="mt-6 rounded-xl border border-red-900/60 bg-red-950/30 p-4 text-sm text-red-300">
            Ошибка обработки: {lesson.error_message || "неизвестная ошибка"}
          </div>
        )}

        <section className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
            <div className="text-xs text-neutral-400">Длительность</div>
            <div className="mt-1 text-lg font-semibold">{lesson.duration} сек</div>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
            <div className="text-xs text-neutral-400">Время речи</div>
            <div className="mt-1 text-lg font-semibold">{lesson.speech_seconds} сек</div>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
            <div className="text-xs text-neutral-400">Темп (WPM)</div>
            <div className="mt-1 text-lg font-semibold">{lesson.avg_wpm} слов/мин</div>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
            <div className="text-xs text-neutral-400">Слов / CPM</div>
            <div className="mt-1 text-lg font-semibold">
              {lesson.word_count} / {lesson.avg_cpm}
            </div>
          </div>
        </section>

        <section className="mt-8 rounded-xl border border-neutral-800 bg-neutral-900/40 p-6">
          <h2 className="mb-3 text-base font-medium">Расшифровка</h2>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-neutral-200">
            {lesson.transcript || "Текст появится после завершения обработки."}
          </p>
        </section>

        <section className="mt-8">
          <h2 className="mb-3 text-base font-medium">Сегменты и темп</h2>
          <div className="divide-y divide-neutral-800 rounded-xl border border-neutral-800 bg-neutral-900/40">
            {lesson.segments && lesson.segments.length > 0 ? (
              lesson.segments.map((seg, idx) => (
                <div key={idx} className="px-5 py-3.5 text-sm">
                  <div className="mb-1 flex items-center justify-between text-xs text-neutral-400">
                    <span>
                      {seg.start}s — {seg.end}s
                    </span>
                    <span>{seg.wpm} слов/мин</span>
                  </div>
                  <p className="text-neutral-200">{seg.text}</p>
                </div>
              ))
            ) : (
              <div className="p-5 text-sm text-neutral-400">Сегментов пока нет.</div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

export default function LessonDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-neutral-950 p-10 text-sm text-neutral-400">
          Загрузка данных...
        </main>
      }
    >
      <LessonDetailContent />
    </Suspense>
  );
}