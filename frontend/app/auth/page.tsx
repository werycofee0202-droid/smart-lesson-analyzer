"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"teacher" | "methodist">("teacher");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    setError("");
    if (!username.trim() || !password) {
      setError("Введи логин и пароль.");
      return;
    }
    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login/" : "/api/auth/register/";
      const body: Record<string, string> = { username: username.trim(), password };
      if (mode === "register") body.role = role;

      const res = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Ошибка запроса.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Ошибка соединения с сервером.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100">
      <div className="mx-auto max-w-md px-6 py-16">
        <Link href="/" className="text-xs text-neutral-400 hover:text-neutral-200">
          ← На главную
        </Link>

        <h1 className="mt-4 text-2xl font-semibold tracking-tight">
          {mode === "login" ? "Вход" : "Регистрация"}
        </h1>

        <div className="mt-8 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs text-neutral-400">Логин</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-neutral-800 bg-neutral-950 px-3.5 py-2.5 text-sm text-neutral-100 outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-neutral-400">Пароль</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-neutral-800 bg-neutral-950 px-3.5 py-2.5 text-sm text-neutral-100 outline-none focus:border-blue-500"
            />
          </div>

          {mode === "register" && (
            <div>
              <label className="mb-1.5 block text-xs text-neutral-400">Роль</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as "teacher" | "methodist")}
                className="w-full rounded-lg border border-neutral-800 bg-neutral-950 px-3.5 py-2.5 text-sm text-neutral-100 outline-none focus:border-blue-500"
              >
                <option value="teacher">Педагог</option>
                <option value="methodist">Методист</option>
              </select>
            </div>
          )}

          {error && <p className="text-sm text-red-400">{error}</p>}

          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="w-full rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-500 disabled:opacity-50"
          >
            {loading ? "Отправка..." : mode === "login" ? "Войти" : "Зарегистрироваться"}
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setMode(mode === "login" ? "register" : "login");
            setError("");
          }}
          className="mt-4 text-xs text-neutral-400 underline hover:text-neutral-200"
        >
          {mode === "login" ? "Нет аккаунта? Зарегистрироваться" : "Уже есть аккаунт? Войти"}
        </button>
      </div>
    </main>
  );
}