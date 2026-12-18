"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { API_URL, type CurrentUser } from "../lesson-api";
import { Icon, PublicLayout } from "../ui";

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [role, setRole] = useState<CurrentUser["role"]>("teacher");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const registering = mode === "register";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError("");
    const form = new FormData(event.currentTarget);
    const username = String(form.get("username") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (!username || !password) {
      setError("Введите логин и пароль.");
      return;
    }

    let navigating = false;
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/auth/${mode}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(registering ? { username, password, role } : { username, password }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Не удалось выполнить запрос.");
        return;
      }
      navigating = true;
      router.push("/");
      router.refresh();
    } catch {
      setError("Ошибка соединения с сервером.");
    } finally {
      if (!navigating) setLoading(false);
    }
  }

  return (
    <PublicLayout>
      <Link href="/" className="text-link mb-4 text-sm"><Icon name="arrowLeft" className="size-4" /> На главную</Link>
      <section className="panel p-5 sm:p-8" aria-labelledby="auth-title">
        <div className="icon-tile mb-4"><Icon name="lock" /></div>
        <h1 id="auth-title" className="section-title">{registering ? "Регистрация" : "Вход в Speak-Peak"}</h1>
        <form onSubmit={handleSubmit} className="mt-6 grid gap-4">
          <label className="field">
            Логин
            <input className="field-control" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required disabled={loading} />
          </label>
          <label className="field">
            Пароль
            <input className="field-control" name="password" type="password" autoComplete={registering ? "new-password" : "current-password"} required disabled={loading} />
          </label>
          {registering && (
            <label className="field">
              Роль
              <select className="field-control" value={role} onChange={(event) => setRole(event.target.value as CurrentUser["role"])} disabled={loading}>
                <option value="teacher">Педагог</option>
                <option value="methodist">Методист</option>
              </select>
            </label>
          )}
          {error && <p className="notice-error" role="alert">{error}</p>}
          <button type="submit" disabled={loading} className="button-primary mt-1 w-full">
            {loading ? "Отправляем…" : registering ? "Зарегистрироваться" : "Войти"}<Icon name="arrowRight" className="size-4" />
          </button>
        </form>
        <p className="mt-5 border-t border-line pt-5 text-center text-sm text-muted">
          {registering ? "Уже есть аккаунт? " : "Нет аккаунта? "}
          <button type="button" disabled={loading} className="text-link" onClick={() => {
            setMode(registering ? "login" : "register");
            setError("");
          }}>{registering ? "Войти" : "Зарегистрироваться"}</button>
        </p>
      </section>
    </PublicLayout>
  );
}
