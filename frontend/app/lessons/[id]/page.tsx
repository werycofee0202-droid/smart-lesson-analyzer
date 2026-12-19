"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { API_URL, formatDate, isLessonActive } from "../../lesson-api";
import { Icon, PublicLayout, Status, Waveform } from "../../ui";
import { Workspace } from "../../workspace";
import { LessonReport, type LessonDetail } from "./report";

const backLink = (
  <Link href="/#history" className="text-link mb-4 text-sm">
    <Icon name="arrowLeft" className="size-4" /> К истории уроков
  </Link>
);

export default function LessonDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <LessonView key={id} id={id} />;
}

function LessonView({ id }: { id: string }) {
  const [lesson, setLesson] = useState<LessonDetail>();
  const [problem, setProblem] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [request, setRequest] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [retryProblem, setRetryProblem] = useState("");
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let previouslyProcessing = false;

    async function fetchDetail() {
      try {
        const response = await fetch(`${API_URL}/api/lessons/${encodeURIComponent(id)}/`, {
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if ([401, 403, 404].includes(response.status)) {
          setLesson(undefined);
          setNeedsSignIn(response.status === 401);
          setProblem(response.status === 401 ? "Войдите, чтобы открыть урок."
            : response.status === 403 ? "У вас нет доступа к этому уроку."
            : "Урок не найден.");
          return;
        }
        if (!response.ok) throw new Error();
        const data: LessonDetail = await response.json();
        if (controller.signal.aborted) return;
        setLesson(data);
        setProblem("");
        setNeedsSignIn(false);
        previouslyProcessing = isLessonActive(data.status);
      } catch {
        if (controller.signal.aborted) return;
        setProblem("Не удалось получить данные урока. Проверьте соединение.");
      }
      if (previouslyProcessing) timer = setTimeout(fetchDetail, 2500);
    }

    void fetchDetail();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, request]);

  if (!lesson) {
    return (
      <PublicLayout>
        {backLink}
        <section className="panel p-5 sm:p-6">
          <h1 className="section-title">Урок</h1>
          <p className="mt-2 text-sm text-muted" role="status">{problem || "Загружаем данные…"}</p>
          {needsSignIn && <Link href="/auth" className="button-primary mt-4">Войти</Link>}
          {problem.startsWith("Не удалось") && (
            <button type="button" className="button-secondary mt-4" onClick={() => {
              setProblem("");
              setRequest((value) => value + 1);
            }}>Повторить запрос</button>
          )}
        </section>
      </PublicLayout>
    );
  }

  const audioSrc = lesson.audio_url ? new URL(lesson.audio_url, API_URL).href : null;
  const processing = isLessonActive(lesson.status);

  async function retryAnalysis() {
    setRetrying(true);
    setRetryProblem("");
    try {
      const response = await fetch(`${API_URL}/api/lessons/${encodeURIComponent(id)}/retry-ai/`, {
        method: "POST",
        credentials: "include",
      });
      if (response.status === 409) {
        setRequest((value) => value + 1);
        return;
      }
      if (!response.ok) throw new Error();
      setLesson(await response.json());
      setRequest((value) => value + 1);
    } catch {
      setRetryProblem("Не удалось запустить повторный анализ. Проверьте соединение и сессию.");
    } finally {
      setRetrying(false);
    }
  }

  function seek(seconds: number) {
    const player = audio.current;
    if (!player) return;
    player.currentTime = seconds;
    void player.play().catch(() => player.focus());
  }

  return (
    <Workspace lessonPage>
      {backLink}
      <header className="mb-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <h1 className="page-title min-w-0 [overflow-wrap:anywhere]">{lesson.title}</h1>
          <div role="status"><Status status={lesson.status} /></div>
        </div>
        <p className="mt-2 text-sm text-muted">
          {lesson.teacher?.full_name && <span>{lesson.teacher.full_name} · </span>}
          {lesson.subject && <span>{lesson.subject} · </span>}
          Загружено <time dateTime={lesson.created_at}>{formatDate(lesson.created_at)}</time>
        </p>
      </header>

      {audioSrc && (
        <section className="report-panel mb-5" aria-labelledby="audio-title">
          <div className="mb-3 flex items-center gap-3">
            <div className="icon-tile"><Icon name="audio" /></div>
            <h2 id="audio-title" className="font-semibold">Аудиозапись урока</h2>
          </div>
          <audio ref={audio} controls preload="metadata" src={audioSrc} className="block h-12 w-full" aria-label="Аудиозапись урока" />
        </section>
      )}

      {problem && <p className="notice-error mb-5" role="alert">{problem}</p>}

      {processing && (
        <section className="upload-hero mb-6" aria-label="Обработка урока">
          <p className="text-sm leading-6 text-muted">
            {lesson.status === "pending" ? "Урок начнёт обрабатываться, когда освободится очередь."
              : lesson.status === "processing" ? "Whisper распознаёт речь и отмечает время каждого фрагмента."
              : "Расшифровка сохранена. Qwen анализирует содержание урока и подбирает рекомендации."}
          </p>
          <div className="mt-3 min-w-0 lg:mt-0"><Waveform active /></div>
        </section>
      )}

      {lesson.status === "error" && (
        <section className="notice-error" role="alert">
          <h2 className="flex items-center gap-2 font-semibold"><Icon name="error" className="size-5" /> Не удалось обработать запись</h2>
          <p className="mt-2">
            {lesson.error_message?.includes("Invalid data found when processing input")
              ? "Не удалось прочитать аудиофайл. Проверьте, что запись воспроизводится, или выберите другой файл."
              : lesson.error_message || "Попробуйте загрузить запись ещё раз."}
          </p>
          <Link className="text-link mt-3" href="/#upload">К загрузке аудио <Icon name="arrowRight" className="size-4" /></Link>
        </section>
      )}

      {lesson.status === "ai_error" && (
        <section className="notice-error mb-6" aria-labelledby="ai-error-title">
          <h2 id="ai-error-title" className="flex items-center gap-2 font-semibold">
            <Icon name="error" className="size-5" /> Не удалось выполнить ИИ-анализ
          </h2>
          <p className="mt-2" role="alert">{lesson.error_message}</p>
          <p className="mt-2">Расшифровка и речевые метрики сохранены.</p>
          {lesson.can_retry_ai && (
            <button type="button" className="button-secondary mt-3" disabled={retrying} onClick={retryAnalysis}>
              {retrying ? "Запускаем анализ…" : "Повторить ИИ-анализ"}
            </button>
          )}
          {retryProblem && <p className="mt-2" role="alert">{retryProblem}</p>}
        </section>
      )}

      {(lesson.status === "done" || lesson.status === "ai_error" || lesson.status === "analyzing"
        || (lesson.status === "pending" && lesson.segments.length > 0)) && (
        <LessonReport lesson={lesson} onSeek={audioSrc ? seek : undefined} />
      )}
    </Workspace>
  );
}
