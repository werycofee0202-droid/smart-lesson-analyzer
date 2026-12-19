"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { API_URL, formatDate, numberFormat, type CurrentUser, type LessonItem } from "./lesson-api";
import { Icon, PublicLayout, Status, Waveform } from "./ui";
import { Workspace } from "./workspace";

const formats = ".mp3,.wav,.m4a,.ogg,.webm,.flac";

export default function HomePage() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const subjectField = useRef<HTMLInputElement>(null);
  const uploadField = useRef<HTMLInputElement>(null);
  const [user, setUser] = useState<CurrentUser>();
  const [teachers, setTeachers] = useState<{ id: number; full_name: string; workplace: string; lesson_count: number }[]>([]);
  const [selectedTeacher, setSelectedTeacher] = useState("");
  const [authChecked, setAuthChecked] = useState(false);
  const [authError, setAuthError] = useState(false);
  const [lessons, setLessons] = useState<LessonItem[]>();
  const [historyError, setHistoryError] = useState(false);
  const [historyRequest, setHistoryRequest] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [uploadError, setUploadError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function checkSession() {
      try {
        const response = await fetch(`${API_URL}/api/auth/me/`, {
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        });
        if (response.status === 401) return;
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) setUser(data.user);
      } catch {
        if (!controller.signal.aborted) setAuthError(true);
      } finally {
        if (!controller.signal.aborted) setAuthChecked(true);
      }
    }
    void checkSession();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!user || user.role !== "methodist") return;
    const controller = new AbortController();
    fetch(`${API_URL}/api/teachers/`, { credentials: "include", signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) setTeachers(data.teachers);
      })
      .catch(() => {
        if (!controller.signal.aborted) setUploadError("Не удалось загрузить список педагогов.");
      });
    return () => controller.abort();
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let hadActiveLessons = false;

    async function loadHistory() {
      try {
        const response = await fetch(`${API_URL}/api/lessons/`, {
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        });
        if (response.status === 401) {
          if (!controller.signal.aborted) router.replace("/auth");
          return;
        }
        if (!response.ok) throw new Error();
        const data: { lessons: LessonItem[] } = await response.json();
        if (controller.signal.aborted) return;
        setLessons(data.lessons);
        setHistoryError(false);
        hadActiveLessons = data.lessons.some(({ status }) => status === "pending" || status === "processing");
      } catch {
        if (controller.signal.aborted) return;
        setHistoryError(true);
      }
      if (hadActiveLessons) timer = setTimeout(loadHistory, 2500);
    }

    void loadHistory();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [historyRequest, router, user]);

  function openUpload() {
    setUploadError("");
    dialog.current?.showModal();
    titleField.current?.focus();
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setUploadError("");
    const title = titleField.current?.value.trim();
    const file = uploadField.current?.files?.[0];
    if (user?.role === "methodist" && !selectedTeacher) {
      setUploadError("Выберите преподавателя.");
      return;
    }
    if (!title || !file) {
      setUploadError("Укажите название урока и выберите аудиофайл.");
      return;
    }

    let navigating = false;
    setSubmitting(true);
    try {
      const body = new FormData();
      body.append("title", title);
      body.append("subject", subjectField.current?.value.trim() || "");
      if (user?.role === "methodist") body.append("teacher_id", selectedTeacher);
      body.append("audio_file", file);
      const response = await fetch(`${API_URL}/api/lessons/`, {
        method: "POST",
        credentials: "include",
        body,
      });
      if (response.status === 401) {
        navigating = true;
        router.replace("/auth");
        return;
      }
      const data = await response.json();
      if (!response.ok) {
        const errors = Object.values(data.errors ?? {}).flat();
        setUploadError(errors.join("\n") || data.error || "Не удалось загрузить запись.");
        return;
      }
      navigating = true;
      router.push(`/lessons/${data.id}`);
    } catch {
      setUploadError("Ошибка соединения с сервером. Попробуйте ещё раз.");
    } finally {
      if (!navigating) setSubmitting(false);
    }
  }

  if (!authChecked) return <PublicLayout><p role="status" className="text-muted">Загрузка…</p></PublicLayout>;

  if (!user) {
    return (
      <PublicLayout>
        <section className="panel p-6 sm:p-8">
          <div className="icon-tile mb-5"><Icon name="audio" /></div>
          <h1 className="page-title">Разбор урока</h1>
          <p className="mt-3 leading-relaxed text-muted">Загрузите аудиозапись и получите расшифровку, метрики речи и рекомендации по уроку.</p>
          {authError ? (
            <p className="notice-error mt-5" role="alert">Сервис временно недоступен. Обновите страницу или попробуйте войти.</p>
          ) : (
            <p className="mt-4 text-sm text-muted">Войдите, чтобы загрузить запись и открыть историю уроков.</p>
          )}
          <Link className="button-primary mt-6" href="/auth">Войти или зарегистрироваться <Icon name="arrowRight" className="size-4" /></Link>
        </section>
      </PublicLayout>
    );
  }

  return (
    <Workspace user={user}>
      {user.teacher && (
        <section className="panel mb-5 flex items-center justify-between gap-4 p-4" aria-label="Профиль педагога">
          <div className="min-w-0">
            <p className="text-xs text-muted">Педагог</p>
            <p className="truncate font-semibold">{user.teacher.full_name}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-2xl font-bold tabular-nums">{numberFormat.format(user.teacher.lesson_count)}</p>
            <p className="text-xs text-muted">разборов</p>
          </div>
        </section>
      )}
      <section id="upload" aria-labelledby="page-title">
        <h1 id="page-title" className="page-title">Разбор урока</h1>
        <p className="mt-2 text-sm leading-6 text-muted sm:text-base">Анализ аудиозаписей уроков для педагогов и методистов.</p>
        <div className="upload-hero mt-6">
          <div>
            <div className="grid size-11 place-items-center rounded-xl border border-blue-100 bg-white text-accent">
              <Icon name="audio" className="size-5" />
            </div>
            <h2 className="section-title mt-4">Загрузите запись урока</h2>
            <p className="mt-2 max-w-[36ch] text-sm leading-6 text-muted">Получите расшифровку с таймкодами, метрики речи и методические рекомендации.</p>
            <button type="button" className="button-primary mt-5" onClick={openUpload}>
              <Icon name="upload" className="size-4" /> Загрузить аудио
            </button>
            <p className="mt-3 text-xs leading-5 text-muted">MP3, WAV, M4A, OGG, WEBM, FLAC</p>
          </div>
          <div className="mt-4 min-w-0 lg:mt-0"><Waveform /></div>
        </div>
      </section>

      <section id="history" className="mt-8 sm:mt-10" aria-labelledby="history-title">
        <h2 id="history-title" className="section-title">История уроков</h2>
        <p className="mt-1.5 text-sm text-muted">{user.role === "methodist" ? "Записи всех педагогов и результаты анализа" : "Ваши записи и результаты анализа"}</p>
        {historyError && (
          <div className="notice-error mt-4">
            <p role="alert">Не удалось загрузить историю.</p>
            <button className="mt-1 font-semibold underline" type="button" onClick={() => setHistoryRequest((request) => request + 1)}>Повторить</button>
          </div>
        )}
        <div className="panel mt-4 overflow-hidden">
          {lessons?.length ? (
            <>
              <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1fr)_9rem_8rem_1.25rem] gap-3 border-b border-line bg-slate-50 px-5 py-3 text-xs font-semibold text-muted md:grid">
                <span>Урок</span><span>Дата загрузки</span><span>Статус</span>
              </div>
              <ul className="divide-y divide-line">
                {lessons.map((lesson) => (
                  <li key={lesson.id}>
                    <Link href={`/lessons/${lesson.id}`} className="grid grid-cols-[2.25rem_minmax(0,1fr)_1rem] items-center gap-x-3 gap-y-2 px-4 py-3.5 outline-offset-[-3px] hover:bg-slate-50 md:grid-cols-[minmax(0,1fr)_9rem_8rem_1.25rem] md:px-5">
                      <span className="col-span-2 flex min-w-0 items-center gap-3 md:col-span-1">
                        <span className="icon-tile size-9"><Icon name="audio" /></span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold [overflow-wrap:anywhere]">{lesson.title}</span>
                          {(lesson.teacher?.full_name || lesson.subject) && (
                            <span className="mt-0.5 block text-xs text-muted">
                              {[lesson.teacher?.full_name, lesson.subject].filter(Boolean).join(" · ")}
                            </span>
                          )}
                          {lesson.status === "done" && (
                            <span className="mt-0.5 block text-xs text-muted">
                              {numberFormat.format(lesson.avg_wpm)} слов/мин · {numberFormat.format(lesson.word_count)} слов
                            </span>
                          )}
                        </span>
                      </span>
                      <time dateTime={lesson.created_at} className="col-start-2 row-start-2 text-xs text-muted md:col-start-auto md:row-start-auto md:text-sm">{formatDate(lesson.created_at)}</time>
                      <span className="col-start-2 row-start-3 md:col-start-auto md:row-start-auto"><Status status={lesson.status} /></span>
                      <Icon name="chevron" className="col-start-3 row-start-1 size-4 text-muted md:col-start-auto md:row-start-auto" />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="flex items-start gap-3 px-4 py-5 sm:px-5">
              <div className="icon-tile"><Icon name="archive" /></div>
              <div>
                <p className="text-sm font-semibold" role="status">{lessons ? "Записей пока нет" : historyError ? "История недоступна" : "Загружаем историю…"}</p>
                {lessons && <p className="mt-1 text-sm text-muted">Загруженные уроки появятся здесь.</p>}
              </div>
            </div>
          )}
        </div>
      </section>

      <dialog ref={dialog} className="upload-dialog" aria-labelledby="upload-title" onCancel={(event) => {
        if (submitting) event.preventDefault();
      }}>
        <h2 id="upload-title" className="section-title">Загрузить аудио</h2>
        <form className="mt-5 grid gap-4" onSubmit={upload}>
          <label className="field">
            Название урока
            <input ref={titleField} className="field-control" placeholder="Например, введение в алгоритмы" maxLength={255} required disabled={submitting} />
          </label>
          <label className="field">
            Предмет
            <input ref={subjectField} className="field-control" placeholder="Например, информатика" maxLength={255} disabled={submitting} />
          </label>
          {user.role === "methodist" ? (
            <label className="field">
              ФИО преподавателя
              <select className="field-control" value={selectedTeacher} onChange={(event) => setSelectedTeacher(event.target.value)} required disabled={submitting}>
                <option value="">Выберите педагога</option>
                {teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.full_name}</option>)}
              </select>
            </label>
          ) : user.teacher ? (
            <p className="text-sm text-muted">Педагог: <strong>{user.teacher.full_name}</strong></p>
          ) : null}
          <label className="field">
            Аудиофайл
            <input ref={uploadField} className="field-control file:mr-2 file:rounded-md file:border-0 file:bg-blue-50 file:px-2 file:py-1 file:font-semibold file:text-accent-hover" type="file" accept={formats} required disabled={submitting} />
          </label>
          {uploadError && <p className="notice-error" role="alert">{uploadError}</p>}
          {submitting && (
            <div role="status" className="rounded-xl bg-blue-50 px-4 pt-3 pb-1 text-sm font-medium text-accent-hover">
              Загружаем аудио…
              <div className="mx-auto max-w-56"><Waveform active /></div>
            </div>
          )}
          <div className="mt-1 flex flex-wrap justify-end gap-2">
            <button className="button-secondary" type="button" onClick={() => dialog.current?.close()} disabled={submitting}>Отмена</button>
            <button className="button-primary" type="submit" disabled={submitting}><Icon name="upload" className="size-4" />Загрузить</button>
          </div>
        </form>
      </dialog>
    </Workspace>
  );
}
