import type { LessonItem } from "../../lesson-api";
import { formatTime, numberFormat } from "../../lesson-api";
import { Icon, type IconName } from "../../ui";

type Segment = { start: number; end: number; wpm: number; text: string };
type Recommendations = { summary: string; recommendations: string[] };
type Stage = {
  label: string;
  detected: boolean;
  evidence: { segment_index: number; start: number; end: number; quote: string }[];
};
type MethodicalReport = {
  stages_detected: number;
  stages_total: number;
  questions_count: number;
  stages: Record<string, Stage>;
  for_teacher: Recommendations;
  for_methodist: Recommendations;
};
type Analytics = {
  pauses_count?: number;
  pauses?: { start: number; end: number; duration: number }[];
  fillers_total?: number;
  fillers?: Record<string, number>;
  repeats_total?: number;
  repeats?: Record<string, number>;
  unique_words?: number;
  methodical_report?: MethodicalReport;
};

export type LessonDetail = LessonItem & {
  error_message: string;
  audio_url: string | null;
  transcript: string;
  segments: Segment[];
  analytics: Analytics | null;
};

type Seek = (seconds: number) => void;

function Timecode({ time, onSeek }: { time: number; onSeek?: Seek }) {
  const label = formatTime(time, true);
  return onSeek ? (
    <button className="timecode hover:bg-blue-100" type="button" onClick={() => onSeek(time)} aria-label={`Прослушать с ${label}`}>{label}</button>
  ) : (
    <span className="timecode">{label}</span>
  );
}

function Metric({ label, value, unit, icon }: { label: string; value?: string; unit?: string; icon: IconName }) {
  return (
    <div className="panel flex min-w-0 flex-col gap-3 p-3 sm:p-4">
      <div className="icon-tile size-9"><Icon name={icon} /></div>
      <dl>
        <dt className="text-xs leading-5 font-semibold text-muted">{label}</dt>
        <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
          {value === undefined ? (
            <span className="text-xs text-muted">Нет данных</span>
          ) : (
            <>
              <span className="text-xl font-bold tracking-tight tabular-nums">{value}</span>
              {unit && <span className="text-xs text-muted">{unit}</span>}
            </>
          )}
        </dd>
      </dl>
    </div>
  );
}

function count(value?: number) {
  return typeof value === "number" ? numberFormat.format(value) : undefined;
}

function WordCounts({ title, words }: { title: string; words?: Record<string, number> }) {
  const entries = Object.entries(words ?? {});
  if (!entries.length) return null;
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {entries.map(([word, total]) => (
          <li key={word} className="max-w-full rounded-lg border border-line bg-slate-50 px-2.5 py-1 text-xs [overflow-wrap:anywhere]">
            {word} × {numberFormat.format(total)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Advice({ title, data }: { title: string; data: Recommendations }) {
  return (
    <div className="report-panel min-w-0">
      <h3 className="flex items-center gap-2 font-semibold"><Icon name="message" className="size-5 text-accent" />{title}</h3>
      <p className="report-copy mt-2">{data.summary}</p>
      {data.recommendations.length > 0 && (
        <ul className="report-copy mt-3 list-disc space-y-2 pl-5">
          {data.recommendations.map((text, index) => <li key={index}>{text}</li>)}
        </ul>
      )}
    </div>
  );
}

export function LessonReport({ lesson, onSeek }: { lesson: LessonDetail; onSeek?: Seek }) {
  const analytics = lesson.analytics;
  const methodical = analytics?.methodical_report;

  return (
    <div className="space-y-8">
      <section aria-labelledby="metrics-title">
        <h2 id="metrics-title" className="section-title">Метрики речи</h2>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 xl:grid-cols-5">
          <Metric label="Темп речи" value={count(lesson.avg_wpm)} unit="слов/мин" icon="activity" />
          <Metric label="Длительность" value={formatTime(lesson.duration, true)} icon="clock" />
          <Metric label="Паузы ≥ 1,5 с" value={count(analytics?.pauses_count)} icon="pause" />
          <Metric label="Слова-паразиты" value={count(analytics?.fillers_total)} icon="message" />
          <Metric label="Повторы" value={count(analytics?.repeats_total)} icon="repeat" />
        </div>
        <details className="report-panel mt-3">
          <summary className="text-sm font-semibold">Подробные метрики</summary>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div><dt className="text-muted">Время речи</dt><dd className="font-semibold">{numberFormat.format(lesson.speech_seconds)} с</dd></div>
            <div><dt className="text-muted">Всего слов</dt><dd className="font-semibold">{numberFormat.format(lesson.word_count)}</dd></div>
            <div><dt className="text-muted">Символов в минуту</dt><dd className="font-semibold">{numberFormat.format(lesson.avg_cpm)}</dd></div>
            {analytics?.unique_words !== undefined && (
              <div><dt className="text-muted">Уникальных слов</dt><dd className="font-semibold">{numberFormat.format(analytics.unique_words)}</dd></div>
            )}
          </dl>
          <div className="mt-4 grid gap-4">
            <WordCounts title="Слова-паразиты" words={analytics?.fillers} />
            <WordCounts title="Повторы" words={analytics?.repeats} />
            {!!analytics?.pauses?.length && (
              <div>
                <h3 className="text-sm font-semibold">Длинные паузы</h3>
                <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                  {analytics.pauses.map((pause, index) => (
                    <li key={index} className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      <Timecode time={pause.start} onSeek={onSeek} />– {formatTime(pause.end, true)} ({numberFormat.format(pause.duration)} с)
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </details>
      </section>

      <section aria-labelledby="transcript-title">
        <h2 id="transcript-title" className="section-title">Расшифровка</h2>
        <div className="panel mt-4">
          {lesson.segments?.length ? (
            <ol className="divide-y divide-line">
              {lesson.segments.map((segment, index) => (
                <li key={index} className="grid gap-2 px-4 py-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3 sm:px-5">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted sm:items-start">
                    <div className="flex items-center gap-1.5">
                      <Timecode time={segment.start} onSeek={onSeek} /><span>– {formatTime(segment.end, true)}</span>
                    </div>
                    <span className="whitespace-nowrap sm:basis-full">{numberFormat.format(segment.wpm)} слов/мин</span>
                  </div>
                  <p className="report-copy">{segment.text}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="report-copy p-4 sm:px-5">{lesson.transcript || "В записи нет распознанного текста."}</p>
          )}
          {!!lesson.segments?.length && lesson.transcript && (
            <details className="border-t border-line px-4 py-4 sm:px-5">
              <summary className="text-sm font-semibold">Сплошной текст</summary>
              <p className="report-copy mt-3 max-w-[80ch]">{lesson.transcript}</p>
            </details>
          )}
        </div>
      </section>

      {methodical && (
        <>
          <section aria-labelledby="methodical-title">
            <h2 id="methodical-title" className="section-title">Методический отчёт</h2>
            <div className="panel mt-4">
              <div className="flex flex-wrap gap-x-5 gap-y-1 border-b border-line px-4 py-4 text-sm text-muted sm:px-5">
                <p>Педагогических этапов найдено <strong className="text-ink">{methodical.stages_detected} из {methodical.stages_total}</strong></p>
                {methodical.questions_count !== undefined && <p>Вопросов <strong className="text-ink">{methodical.questions_count}</strong></p>}
              </div>
              <ul className="divide-y divide-line">
                {Object.entries(methodical.stages).map(([key, stage]) => (
                  <li key={key} className="px-4 py-4 sm:px-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold [overflow-wrap:anywhere]">{stage.label}</h3>
                      <span className={`status ${stage.detected ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>
                        {stage.detected && <Icon name="check" className="size-3.5" />}
                        {stage.detected ? "Найдено" : "Не найдено"}
                      </span>
                    </div>
                    {!!stage.evidence.length && (
                      <ul className="mt-2 space-y-1.5">
                        {stage.evidence.map((entry, index) => (
                          <li key={index} className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-1 sm:flex-nowrap">
                            <Timecode time={entry.start} onSeek={onSeek} />
                            <blockquote className="report-copy min-w-0">«{entry.quote}»</blockquote>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </section>
          <section aria-labelledby="advice-title">
            <h2 id="advice-title" className="section-title">Рекомендации</h2>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <Advice title="Для педагога" data={methodical.for_teacher} />
              <Advice title="Для методиста" data={methodical.for_methodist} />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
