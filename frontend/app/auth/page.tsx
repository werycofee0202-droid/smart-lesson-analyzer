"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { API_URL } from "../lesson-api";
import { Icon, PublicLayout } from "../ui";

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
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
    const registration = {
      password,
      email: String(form.get("email") ?? "").trim(),
      last_name: String(form.get("last_name") ?? "").trim(),
      first_name: String(form.get("first_name") ?? "").trim(),
      middle_name: String(form.get("middle_name") ?? "").trim(),
      workplace: String(form.get("workplace") ?? "").trim(),
      birth_date: String(form.get("birth_date") ?? ""),
      phone: String(form.get("phone") ?? "").trim(),
    };
    if ((!registering && !username) || !password) {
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
        body: JSON.stringify(registering ? registration : { username, password }),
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
          {!registering && <label className="field">
            Логин или почта
            <input className="field-control" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required disabled={loading} />
          </label>}
          {!registering && <label className="field">
            Пароль
            <input className="field-control" name="password" type="password" autoComplete="current-password" required disabled={loading} />
          </label>}
          {registering && (
            <>
              <label className="field">Фамилия<input className="field-control" name="last_name" autoComplete="family-name" required disabled={loading} /></label>
              <label className="field">Имя<input className="field-control" name="first_name" autoComplete="given-name" required disabled={loading} /></label>
              <label className="field">Отчество<input className="field-control" name="middle_name" autoComplete="additional-name" disabled={loading} /></label>
              <label className="field">Пароль<input className="field-control" name="password" type="password" autoComplete="new-password" required disabled={loading} /></label>
              <label className="field">Место работы<input className="field-control" name="workplace" autoComplete="organization" disabled={loading} /></label>
              <label className="field">Дата рождения<input className="field-control" name="birth_date" type="date" disabled={loading} /></label>
              <label className="field">Номер телефона<input className="field-control" name="phone" type="tel" autoComplete="tel" disabled={loading} /></label>
              <label className="field">Электронная почта<input className="field-control" name="email" type="email" autoComplete="email" required disabled={loading} /></label>
            </>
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
