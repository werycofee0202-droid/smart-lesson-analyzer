"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
type SegmentItem = {
  start: number;
  end: number;
  wpm: number;
  text: string;
};

type StageItem = {
  label: string;
  detected: boolean;
  mentions_count: number;
  evidence: { segment_index: number; start: number; end: number; quote: string }[];
};

type MethodicalReport = {
  source: string;
  stages_detected: number;
  stages_total: number;
  questions_count: number;
  explanation_density: number;
  stages: Record<string, StageItem>;
  for_teacher: { summary: string; recommendations: string[] };
  for_methodist: { summary: string; recommendations: string[] };
  transcript_preview: string;
};

type Analytics = {
  pauses_count: number;
  pauses: { after_segment: number; before_segment: number; start: number; end: number; duration: number }[];
  fastest_segment: { index: number; start: number; end: number; wpm: number; text: string } | null;
  slowest_segment: { index: number; start: number; end: number; wpm: number; text: string } | null;
  fillers_total: number;
  fillers: Record<string, number>;
  repeats_total: number;
  repeats: Record<string, number>;
  unique_words: number;
  avg_words_per_segment: number;
  methodical_report: MethodicalReport;
};

type LessonDetail = {
  id: number;
  title: string;
  status: "pending" | "processing" | "done" | "error";
  error_message: string;
  audio_url: string | null;
  transcript: string;
  segments: SegmentItem[];
  analytics: Analytics | null;
  duration: number;
  speech_seconds: number;
  word_count: number;
  avg_wpm: number;
  avg_cpm: number;
};

export default function LessonDetailPage() {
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
          credentials: "include",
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

  const analytics = lesson.analytics;
  const methodical = analytics?.methodical_report;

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

        {analytics && (
          <>
            <section className="mt-8 rounded-xl border border-neutral-800 bg-neutral-900/40 p-6">
              <h2 className="mb-4 text-base font-medium">Речевая аналитика</h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-neutral-400">Слов-паразитов</div>
                  <div className="mt-1 text-lg font-semibold">{analytics.fillers_total}</div>
                </div>
                <div>
                  <div className="text-xs text-neutral-400">Повторов</div>
                  <div className="mt-1 text-lg font-semibold">{analytics.repeats_total}</div>
                </div>
                <div>
                  <div className="text-xs text-neutral-400">Пауз (≥1.5с)</div>
                  <div className="mt-1 text-lg font-semibold">{analytics.pauses_count}</div>
                </div>
                <div>
                  <div className="text-xs text-neutral-400">Уникальных слов</div>
                  <div className="mt-1 text-lg font-semibold">{analytics.unique_words}</div>
                </div>
              </div>

              {analytics.fillers_total > 0 && (
                <div className="mt-4">
                  <div className="mb-1 text-xs text-neutral-400">Слова-паразиты</div>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(analytics.fillers).map(([word, count]) => (
                      <span
                        key={word}
                        className="rounded-md border border-neutral-700 bg-neutral-800 px-2 py-1 text-xs"
                      >
                        {word} × {count}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {analytics.pauses_count > 0 && (
                <div className="mt-4">
                  <div className="mb-1 text-xs text-neutral-400">Длинные паузы</div>
                  <div className="flex flex-wrap gap-2">
                    {analytics.pauses.map((p, i) => (
                      <span
                        key={i}
                        className="rounded-md border border-neutral-700 bg-neutral-800 px-2 py-1 text-xs"
                      >
                        {p.start}s–{p.end}s ({p.duration}с)
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {methodical && (
              <>
                <section className="mt-8 rounded-xl border border-neutral-800 bg-neutral-900/40 p-6">
                  <h2 className="mb-4 text-base font-medium">
                    Этапы урока ({methodical.stages_detected} из {methodical.stages_total})
                  </h2>
                  <div className="space-y-3">
                    {Object.entries(methodical.stages).map(([key, stage]) => (
                      <div
                        key={key}
                        className="rounded-lg border border-neutral-800 bg-neutral-950/50 p-4"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium">{stage.label}</span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-xs ${
                              stage.detected
                                ? "bg-emerald-900/50 text-emerald-300"
                                : "bg-neutral-800 text-neutral-400"
                            }`}
                          >
                            {stage.detected ? "найдено" : "не найдено"}
                          </span>
                        </div>
                        {stage.evidence.length > 0 && (
                          <div className="mt-2 space-y-1">
                            {stage.evidence.map((ev, i) => (
                              <div key={i} className="text-xs text-neutral-400">
                                {ev.start}s — «{ev.quote}»
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                <section className="mt-8 grid gap-6 sm:grid-cols-2">
                  <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-6">
                    <h2 className="mb-3 text-base font-medium">Для педагога</h2>
                    <p className="text-sm text-neutral-300">{methodical.for_teacher.summary}</p>
                    <ul className="mt-3 space-y-2">
                      {methodical.for_teacher.recommendations.map((rec, i) => (
                        <li key={i} className="flex gap-2 text-sm text-neutral-300">
                          <span className="text-neutral-500">•</span>
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-6">
                    <h2 className="mb-3 text-base font-medium">Для методиста</h2>
                    <p className="text-sm text-neutral-300">{methodical.for_methodist.summary}</p>
                    <ul className="mt-3 space-y-2">
                      {methodical.for_methodist.recommendations.map((rec, i) => (
                        <li key={i} className="flex gap-2 text-sm text-neutral-300">
                          <span className="text-neutral-500">•</span>
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              </>
            )}
          </>
        )}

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