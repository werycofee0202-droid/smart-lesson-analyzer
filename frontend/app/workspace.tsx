"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { API_URL, type CurrentUser } from "./lesson-api";
import { Brand, Icon } from "./ui";

function subscribeToHash(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

export function Workspace({ children, user, lessonPage = false }: {
  children: ReactNode;
  user?: CurrentUser;
  lessonPage?: boolean;
}) {
  const router = useRouter();
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash, () => "");
  const onHistory = lessonPage || hash === "#history";
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");

  async function logout() {
    setLeaving(true);
    setError("");
    try {
      const response = await fetch(`${API_URL}/api/auth/logout/`, {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok) throw new Error();
      router.replace("/auth");
    } catch {
      setError("Не удалось выйти. Попробуйте ещё раз.");
      setLeaving(false);
    }
  }

  return (
    <div className="workspace">
      <header className="site-header">
        <Brand />
        {user && (
          <div className="flex min-w-0 items-center gap-2.5">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-blue-50 text-sm font-bold text-accent">
              {Array.from(user.username)[0]?.toLocaleUpperCase("ru")}
            </span>
            <div className="min-w-0 text-xs">
              <p className="truncate font-semibold" title={user.username}>{user.username}</p>
              <p className="text-muted">{user.role === "methodist" ? "Методист" : "Педагог"}</p>
            </div>
          </div>
        )}
      </header>
      <nav className="workspace-nav" aria-label="Основная навигация">
        {lessonPage ? (
          <Link className="nav-item" href="/#upload"><Icon name="upload" />Новый разбор</Link>
        ) : (
          <a className="nav-item" href="#upload" aria-current={!onHistory ? "location" : undefined}>
            <Icon name="upload" />Новый разбор
          </a>
        )}
        {lessonPage ? (
          <Link className="nav-item" href="/#history" aria-current="location"><Icon name="archive" />История</Link>
        ) : (
          <a className="nav-item" href="#history" aria-current={onHistory ? "location" : undefined}>
            <Icon name="archive" />История
          </a>
        )}
        <button className="nav-item nav-exit" type="button" onClick={logout} disabled={leaving}>
          <Icon name="exit" />Выйти
        </button>
      </nav>
      <main className="workspace-main">
        {error && <p className="notice-error mb-5" role="alert">{error}</p>}
        {children}
      </main>
    </div>
  );
}
