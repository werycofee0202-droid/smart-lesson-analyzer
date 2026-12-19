"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { API_URL, type CurrentUser } from "../lesson-api";
import { Icon, PublicLayout } from "../ui";
import { Workspace } from "../workspace";
import { ProfileDashboard } from "./dashboard";

type Session = { user: CurrentUser; csrf_token: string };
const fields = [
  { key: "last_name", label: "Фамилия", autocomplete: "family-name", maxLength: 150 },
  { key: "first_name", label: "Имя", autocomplete: "given-name", maxLength: 150 },
  { key: "middle_name", label: "Отчество", autocomplete: "additional-name", maxLength: 150 },
  { key: "email", label: "Электронная почта", autocomplete: "email", maxLength: 254 },
  { key: "workplace", label: "Место работы", autocomplete: "organization", maxLength: 255 },
] as const;

export default function ProfilePage() {
  const [session, setSession] = useState<Session>();
  const [problem, setProblem] = useState("");
  const [signedOut, setSignedOut] = useState(false);
  const [request, setRequest] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function loadProfile() {
      try {
        const response = await fetch(`${API_URL}/api/auth/me/`, {
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          setSignedOut(true);
          return;
        }
        if (!response.ok) throw new Error();
        const data: Session = await response.json();
        if (!controller.signal.aborted) setSession(data);
      } catch {
        if (!controller.signal.aborted) setProblem("Не удалось загрузить личный кабинет.");
      }
    }
    void loadProfile();
    return () => controller.abort();
  }, [request]);

  if (!session) {
    return (
      <PublicLayout>
        <section className="panel p-5 sm:p-6">
          <h1 className="section-title">Личный кабинет</h1>
          {signedOut ? (
            <>
              <p className="mt-2 text-sm text-muted">Войдите, чтобы открыть личный кабинет.</p>
              <Link href="/auth" className="button-primary mt-4">Войти</Link>
            </>
          ) : problem ? (
            <>
              <p className="notice-error mt-3" role="alert">{problem}</p>
              <button type="button" className="button-secondary mt-4" onClick={() => {
                setProblem("");
                setRequest((value) => value + 1);
              }}>Повторить запрос</button>
            </>
          ) : <p className="mt-2 text-sm text-muted" role="status">Загружаем профиль…</p>}
        </section>
      </PublicLayout>
    );
  }

  return (
    <Workspace user={session.user} profilePage>
      <h1 className="page-title mb-5 sm:mb-7">Личный кабинет</h1>
      <div className="space-y-7">
        <ProfileDetails session={session} onSave={(user) => setSession({ ...session, user })} />
        <ProfileDashboard methodist={session.user.role === "methodist"} />
      </div>
    </Workspace>
  );
}

function ProfileDetails({ session, onSave }: {
  session: Session;
  onSave: (user: CurrentUser) => void;
}) {
  const { user, csrf_token: csrfToken } = session;
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const values = { ...user.profile, email: user.email };

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const changes: Record<string, string> = {};
    for (const { key } of fields) {
      const value = String(form.get(key) ?? "").trim();
      if (value !== values[key]) changes[key] = value;
    }
    if (!Object.keys(changes).length) {
      setEditing(false);
      return;
    }

    setSaving(true);
    setError("");
    setFieldErrors({});
    try {
      const response = await fetch(`${API_URL}/api/auth/me/`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-CSRFToken": csrfToken },
        body: JSON.stringify(changes),
      });
      if (response.status === 401 || response.status === 403) {
        setError("Сессия истекла. Обновите страницу или войдите снова.");
        return;
      }
      const data = await response.json();
      if (!response.ok) {
        setFieldErrors(data.errors ?? {});
        setError(data.error || "Не удалось сохранить профиль.");
        return;
      }
      onSave(data.user);
      setEditing(false);
      setSaved(true);
    } catch {
      setError("Не удалось сохранить профиль. Проверьте соединение и повторите.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="report-panel" aria-labelledby="profile-details">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="icon-tile"><Icon name="profile" /></div>
          <h2 className="section-title" id="profile-details">Профиль</h2>
        </div>
        {!editing && (
          <button type="button" className="button-secondary" onClick={() => {
            setSaved(false);
            setEditing(true);
          }}>Редактировать</button>
        )}
      </div>
      {editing ? (
        <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={saveProfile}>
          {fields.map(({ key, label, autocomplete, maxLength }) => (
            <label key={key} className={key === "workplace" ? "field sm:col-span-2" : "field"}>
              {label}
              <input
                autoComplete={autocomplete}
                aria-describedby={fieldErrors[key] ? `profile-${key}-error` : undefined}
                aria-invalid={Boolean(fieldErrors[key])}
                className="field-control"
                defaultValue={values[key]}
                disabled={saving}
                maxLength={maxLength}
                name={key}
                type={key === "email" ? "email" : "text"}
              />
              {fieldErrors[key] && <span id={`profile-${key}-error`} className="text-sm text-rose-200">{fieldErrors[key].join(" ")}</span>}
            </label>
          ))}
          {error && <p className="notice-error sm:col-span-2" role="alert">{error}</p>}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="submit" className="button-primary" disabled={saving}>{saving ? "Сохраняем…" : "Сохранить"}</button>
            <button type="button" className="button-secondary" disabled={saving} onClick={() => {
              setEditing(false);
              setError("");
              setFieldErrors({});
            }}>Отмена</button>
          </div>
        </form>
      ) : (
        <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["ФИО", user.profile.full_name],
            ["Электронная почта", user.email],
            ["Место работы", user.profile.workplace],
            ["Роль", user.role === "methodist" ? "Методист" : "Педагог"],
          ].map(([label, value]) => (
            <div className="min-w-0" key={label}>
              <dt className="text-muted">{label}</dt>
              <dd className="mt-1 font-semibold [overflow-wrap:anywhere]">{value || "Не указано"}</dd>
            </div>
          ))}
        </dl>
      )}
      {saved && <p role="status" className="mt-4 flex items-center gap-2 text-sm text-accent"><Icon name="check" className="size-4" />Профиль сохранён</p>}
    </section>
  );
}
