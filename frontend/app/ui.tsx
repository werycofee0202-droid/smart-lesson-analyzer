import Link from "next/link";
import type { ReactNode, SVGProps } from "react";
import type { LessonStatus } from "./lesson-api";

const paths = {
  activity: "M3 12h4l3-7 4 14 3-7h4",
  archive: "M4 8h16v12H4zM3 4h18v4H3zM10 12h4",
  arrowLeft: "m12 19-7-7 7-7m-7 7h14",
  arrowRight: "M5 12h14m-7-7 7 7-7 7",
  audio: "M3 9v6m4-9v12m5-15v18m5-15v12m4-9v6",
  check: "m5 12 4 4L19 6",
  chevron: "m9 18 6-6-6-6",
  clock: "M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  document: "M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6",
  error: "M12 8v4m0 4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  exit: "M10 17l5-5-5-5m5 5H3m9-8h8v16h-8",
  lock: "M6 11h12v10H6zm2 0V7a4 4 0 0 1 8 0v4",
  message: "M4 5h16v12H9l-5 4zm4 5h8m-8 3h5",
  pause: "M9 5v14m6-14v14",
  profile: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m12-14a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  repeat: "m16 3 4 4-4 4M4 11V9a2 2 0 0 1 2-2h14M8 21l-4-4 4-4m12 0v2a2 2 0 0 1-2 2H4",
  upload: "M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d={paths[name]} />
    </svg>
  );
}

export function Brand() {
  return (
    <Link href="/" className="brand-mark inline-flex shrink-0 flex-col items-center gap-0.5 rounded-lg font-bold tracking-tight">
      <span className="rounded-full px-3 py-0.5 text-lg leading-tight">Speak-Peak</span>
      <span className="brand-subtitle text-[9px] font-medium">ИИ-распознаватель речи</span>
    </Link>
  );
}

export function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="site-header"><Brand /></header>
      <main className="mx-auto w-full max-w-[500px] px-4 py-10 sm:px-8 sm:py-18">{children}</main>
    </>
  );
}

const statuses = {
  pending: { label: "В очереди", tone: "bg-slate-100 text-slate-700" },
  processing: { label: "Расшифровка", tone: "bg-blue-100 text-blue-800" },
  analyzing: { label: "Анализ урока", tone: "bg-blue-100 text-blue-800" },
  done: { label: "Отчёт готов", tone: "bg-emerald-50 text-emerald-800" },
  error: { label: "Ошибка", tone: "bg-red-50 text-red-800" },
  ai_error: { label: "Ошибка ИИ-анализа", tone: "bg-red-50 text-red-800" },
} satisfies Record<LessonStatus, { label: string; tone: string }>;

export function Status({ status }: { status: LessonStatus }) {
  const { label, tone } = statuses[status];
  return <span className={`status ${tone}`}><span aria-hidden="true" />{label}</span>;
}

const waveHeights = [
  4, 6, 12, 8, 18, 30, 18, 10, 14, 24, 46, 65, 38, 21, 12, 28, 54, 83, 106, 73,
  44, 26, 47, 31, 16, 29, 53, 77, 58, 34, 24, 13, 30, 43, 26, 15, 8, 12, 6, 4,
];

export function Waveform({ active = false }: { active?: boolean }) {
  return (
    <svg viewBox="0 0 400 128" className={`waveform ${active ? "waveform-active" : ""}`} aria-hidden="true">
      <path d="M0 64h400" stroke="#c6dbfb" strokeDasharray="3 5" />
      {waveHeights.map((height, index) => (
        <rect key={index} x={3 + index * 10} y={64 - height / 2} width="4" height={height}
          rx="2" fill={height > 28 ? "#3978e9" : "#87b2f6"}
          style={{ animationDelay: `-${index % 9 * 140}ms` }} />
      ))}
    </svg>
  );
}
