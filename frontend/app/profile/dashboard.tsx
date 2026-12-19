"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { API_URL, formatDate, isLessonActive, numberFormat, type LessonItem } from "../lesson-api";
import { Icon, Status, type IconName } from "../ui";

type Summary = {
  uploaded_count: number;
  analyzed_count: number;
  avg_wpm: number | null;
  avg_fillers: number | null;
  avg_pauses: number | null;
};
type TrendPoint = Pick<LessonItem, "id" | "title" | "created_at"> & {
  avg_wpm: number | null;
  fillers_total: number | null;
  pauses_count: number | null;
};
type HistoryItem = Pick<LessonItem, "id" | "title" | "status" | "created_at"> & {
  teacher_name: string | null;
};
type Dashboard = {
  summary: Summary;
  lessons: HistoryItem[];
  page: number;
  pages: number;
  teachers: { id: number; full_name: string; workplace: string }[];
  trend: TrendPoint[];
  latest_recommendations: (Pick<LessonItem, "id" | "title" | "created_at"> & { actions: string[] }) | null;
};

const trendMetrics = [
  { key: "avg_wpm", label: "Темп речи", unit: "слов/мин", icon: "activity" },
  { key: "fillers_total", label: "Слова-паразиты", unit: "на урок", icon: "message" },
  { key: "pauses_count", label: "Паузы ≥ 1,5 с", unit: "на урок", icon: "pause" },
] as const;
const shortDate = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" });

export function ProfileDashboard({ methodist }: { methodist: boolean }) {
  const [dashboard, setDashboard] = useState<Dashboard>();
  const [teacherId, setTeacherId] = useState("");
  const [page, setPage] = useState(1);
  const [request, setRequest] = useState(0);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ page: String(page) });
    if (teacherId) query.set("teacher_id", teacherId);
    let timer: ReturnType<typeof setTimeout>;
    let active = false;

    async function loadDashboard() {
      try {
        const response = await fetch(`${API_URL}/api/profile/dashboard/?${query}`, {
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          active = false;
          setProblem("Войдите снова, чтобы открыть уроки.");
          return;
        }
        if (!response.ok) throw new Error();
        const data: Dashboard = await response.json();
        if (controller.signal.aborted) return;
        setDashboard(data);
        setProblem("");
        active = data.lessons.some(({ status }) => isLessonActive(status));
      } catch {
        if (!controller.signal.aborted) setProblem("Не удалось загрузить список уроков и показатели.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          if (active) timer = setTimeout(loadDashboard, 4000);
        }
      }
    }

    void loadDashboard();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [page, request, teacherId]);

  function changePage(next: number) {
    setPage(next);
    setLoading(true);
    setProblem("");
  }

  const teacher = dashboard?.teachers.find(({ id }) => String(id) === teacherId);
  return (
    <div className="space-y-7">
      {methodist && (
        <section className="report-panel" aria-labelledby="teacher-directory">
          <h2 className="section-title" id="teacher-directory">Педагоги</h2>
          {!!dashboard?.teachers.length && (
            <label className="field mt-4 max-w-lg">
              Выберите педагога
              <select className="field-control" value={teacherId} onChange={(event) => {
                setTeacherId(event.target.value);
                changePage(1);
              }}>
                <option value="">Все педагоги</option>
                {dashboard.teachers.map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}
              </select>
            </label>
          )}
          {teacher?.workplace && <p className="mt-2 text-sm text-muted [overflow-wrap:anywhere]">{teacher.workplace}</p>}
          {dashboard && !dashboard.teachers.length && <p className="mt-2 text-sm text-muted">Доступных педагогов пока нет.</p>}
        </section>
      )}
      {loading ? (
        <p className="report-panel text-sm text-muted" role="status">Загружаем уроки и показатели…</p>
      ) : problem ? (
        <div className="notice-error">
          <p role="alert">{problem}</p>
          {problem.startsWith("Войдите") ? <Link className="text-link mt-2" href="/auth">Войти</Link> : (
            <button type="button" className="button-secondary mt-2" onClick={() => {
              setLoading(true);
              setRequest((value) => value + 1);
            }}>Повторить запрос</button>
          )}
        </div>
      ) : dashboard && (
        <>
          <DashboardSummary summary={dashboard.summary} methodist={methodist} />
          <LessonHistory dashboard={dashboard} onPage={changePage} />
          {!methodist && (
            <>
              <SpeechTrends points={dashboard.trend} />
              <LatestRecommendations latest={dashboard.latest_recommendations} />
            </>
          )}
        </>
      )}
    </div>
  );
}

function DashboardSummary({ summary, methodist }: { summary: Summary; methodist: boolean }) {
  const stats: { label: string; value: number | null; icon: IconName; unit?: string }[] = [
    { label: "Загруженные уроки", value: summary.uploaded_count, icon: "archive" },
    { label: "Проанализированные уроки", value: summary.analyzed_count, icon: "check" },
  ];
  if (methodist) {
    stats.push(
      { label: "Средний темп", value: summary.avg_wpm, unit: "слов/мин", icon: "activity" },
      { label: "Слова-паразиты в среднем", value: summary.avg_fillers, unit: "на урок", icon: "message" },
      { label: "Паузы ≥ 1,5 с в среднем", value: summary.avg_pauses, unit: "на урок", icon: "pause" },
    );
  }
  return (
    <section aria-labelledby="dashboard-summary">
      <h2 className="section-title" id="dashboard-summary">{methodist ? "Сводка по урокам" : "Мои уроки"}</h2>
      <dl className={`mt-3 grid gap-3 sm:grid-cols-2 ${methodist ? "lg:grid-cols-3 2xl:grid-cols-5" : ""}`}>
        {stats.map(({ label, value, icon, unit }) => (
          <div className="panel flex min-w-0 items-center gap-3 p-4" key={label}>
            <div className="icon-tile"><Icon name={icon} /></div>
            <div className="min-w-0">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="flex flex-wrap items-baseline gap-x-1.5">
                {value === null ? <span className="text-sm font-semibold">Нет данных</span> : (
                  <>
                    <span className="text-xl font-bold tabular-nums">{numberFormat.format(value)}</span>
                    {unit && <span className="text-xs text-muted">{unit}</span>}
                  </>
                )}
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
}

function LessonHistory({ dashboard, onPage }: { dashboard: Dashboard; onPage: (page: number) => void }) {
  return (
    <section aria-labelledby="profile-history">
      <h2 className="section-title" id="profile-history">История уроков</h2>
      <div className="panel mt-3">
        {dashboard.lessons.length ? (
          <ul className="divide-y divide-line">
            {dashboard.lessons.map((lesson) => (
              <li key={lesson.id}>
                <Link
                  href={`/lessons/${lesson.id}`}
                  className="grid gap-2 rounded-xl px-4 py-3 hover:bg-slate-50 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-4 sm:px-5"
                >
                  <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">
                    {lesson.title}
                    {lesson.teacher_name && <span className="mt-1 block text-xs font-normal text-muted">{lesson.teacher_name}</span>}
                  </span>
                  <time className="text-sm text-muted" dateTime={lesson.created_at}>{formatDate(lesson.created_at)}</time>
                  <span className="flex items-center gap-2">
                    <Status status={lesson.status} />
                    <Icon name="chevron" className="hidden size-4 text-accent sm:block" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="p-4 text-sm text-muted sm:px-5">Записей пока нет.</p>}
        {dashboard.pages > 1 && (
          <nav aria-label="Страницы истории" className="flex flex-wrap items-center gap-3 border-t border-line p-4">
            <button type="button" className="button-secondary" disabled={dashboard.page <= 1} onClick={() => onPage(dashboard.page - 1)}>Назад</button>
            <span className="text-sm text-muted">{dashboard.page} из {dashboard.pages}</span>
            <button type="button" className="button-secondary" disabled={dashboard.page >= dashboard.pages} onClick={() => onPage(dashboard.page + 1)}>Дальше</button>
          </nav>
        )}
      </div>
    </section>
  );
}

function SpeechTrends({ points }: { points: TrendPoint[] }) {
  return (
    <section aria-labelledby="speech-trends">
      <h2 id="speech-trends" className="section-title">Динамика речи</h2>
      {points.length ? (
        <>
          <p className="mt-1 text-sm text-muted">Последние завершённые уроки по порядку загрузки</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {trendMetrics.map((metric) => (
              <TrendChart key={metric.key} metric={metric} points={points} />
            ))}
          </div>
        </>
      ) : <p className="report-panel mt-3 text-sm text-muted">Показатели появятся после завершения анализа урока.</p>}
    </section>
  );
}

function TrendChart({ metric, points }: { metric: typeof trendMetrics[number]; points: TrendPoint[] }) {
  const measured = points.flatMap((point) => {
    const value = point[metric.key];
    return value === null ? [] : [value];
  });
  const scale = Math.max(1, ...measured);
  const last = points.at(-1);
  return (
    <div className="report-panel min-w-0">
      <div className="flex items-center gap-2">
        <Icon name={metric.icon} className="size-5 shrink-0 text-accent" />
        <h3 className="font-semibold">{metric.label}</h3>
      </div>
      {measured.length ? (
        <>
          <ol className="mt-3 flex h-28 gap-1">
            {points.map((point) => {
              const value = point[metric.key];
              const reading = value === null ? "Нет данных" : numberFormat.format(value);
              const description = `${formatDate(point.created_at)} · ${point.title} · ${reading}${value === null ? "" : ` ${metric.unit}`}`;
              return (
                <li className="min-w-0 flex-1" key={point.id}>
                  <Link href={`/lessons/${point.id}`} aria-label={description} title={description}
                    className="flex h-full flex-col items-center justify-end gap-1 rounded px-0.5 hover:bg-slate-50">
                    <span className="text-[10px] leading-none tabular-nums" aria-hidden="true">{value === null ? "–" : reading}</span>
                    <span aria-hidden="true" className="block w-full max-w-9 rounded-t bg-accent/70"
                      style={{ height: value === null ? 0 : `max(2px, ${(value / scale) * 82}%)` }} />
                  </Link>
                </li>
              );
            })}
          </ol>
          <div className="flex justify-between gap-2 border-t border-line pt-2 text-xs text-muted">
            <time dateTime={points[0].created_at}>{shortDate.format(new Date(points[0].created_at))}</time>
            {points.length > 1 && last && <time dateTime={last.created_at}>{shortDate.format(new Date(last.created_at))}</time>}
          </div>
          <p className="mt-2 text-xs text-muted">{metric.unit}</p>
        </>
      ) : <p className="mt-3 text-sm text-muted">Нет измерений по завершённым урокам.</p>}
    </div>
  );
}

function LatestRecommendations({ latest }: { latest: Dashboard["latest_recommendations"] }) {
  return (
    <section aria-labelledby="latest-ai">
      <h2 className="section-title" id="latest-ai">Последние рекомендации ИИ</h2>
      <div className="report-panel mt-3">
        {latest?.actions.length ? (
          <>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <Link className="text-link min-w-0 [overflow-wrap:anywhere]" href={`/lessons/${latest.id}`}>{latest.title}</Link>
              <time className="text-xs text-muted" dateTime={latest.created_at}>{formatDate(latest.created_at)}</time>
            </div>
            <ul className="report-copy mt-3 list-disc space-y-1 pl-5">
              {latest.actions.map((action, index) => <li key={index}>{action}</li>)}
            </ul>
          </>
        ) : <p className="text-sm text-muted">Здесь появятся рекомендации из последнего готового ИИ-отчёта.</p>}
      </div>
    </section>
  );
}
