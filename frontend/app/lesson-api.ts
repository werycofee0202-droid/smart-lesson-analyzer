export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export type LessonStatus = "pending" | "processing" | "analyzing" | "done" | "error" | "ai_error";

export function isLessonActive(status: LessonStatus) {
  return status === "pending" || status === "processing" || status === "analyzing";
}

export type LessonItem = {
  id: number;
  title: string;
  subject?: string;
  teacher?: { id: number; full_name: string } | null;
  status: LessonStatus;
  created_at: string;
  duration: number;
  speech_seconds: number;
  word_count: number;
  avg_wpm: number;
  avg_cpm: number;
};

export type CurrentUser = {
  id: number;
  username: string;
  email: string;
  role: "teacher" | "methodist";
  profile: {
    full_name: string;
    last_name: string;
    first_name: string;
    middle_name: string;
    workplace: string;
  };
};

const dateFormat = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export const numberFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });

export function formatDate(date: string) {
  return dateFormat.format(new Date(date));
}

export function formatTime(seconds: number, precision = false) {
  const milliseconds = Math.round(Math.max(0, seconds) * 1000);
  const totalSeconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const remainder = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  const fraction = precision && milliseconds % 1000
    ? "," + String(milliseconds % 1000).padStart(3, "0").replace(/0+$/, "")
    : "";
  return (hours ? hours + ":" : "") + pad(minutes) + ":" + pad(remainder) + fraction;
}
