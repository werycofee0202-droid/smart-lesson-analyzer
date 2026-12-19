"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore, type ReactNode, type TouchEvent } from "react";
import { API_URL, type CurrentUser } from "./lesson-api";
import { Brand, Icon } from "./ui";

function subscribeToHash(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

export function Workspace({ children, user, lessonPage = false, profilePage = false }: {
  children: ReactNode;
  user?: CurrentUser;
  lessonPage?: boolean;
  profilePage?: boolean;
}) {
  const router = useRouter();
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash, () => "");
  const onHome = !lessonPage && !profilePage;
  const onHistory = lessonPage || (onHome && hash === "#history");
  const name = user?.profile.full_name || user?.username;
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  function startSwipe(event: TouchEvent<HTMLElement>) {
    if (!onHome) return;
    const touch = event.touches[0];
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  }

  function endSwipe(event: TouchEvent<HTMLElement>) {
    if (!onHome || !touchStart.current) return;
    const touch = event.changedTouches[0];
    const deltaX = touch.clientX - touchStart.current.x;
    const deltaY = touch.clientY - touchStart.current.y;
    touchStart.current = null;
    if (Math.abs(deltaX) < 70 || Math.abs(deltaX) < Math.abs(deltaY) * 1.3) return;
    window.location.hash = deltaX < 0 ? "history" : "upload";
  }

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
        {user && name && (
          <div className="flex min-w-0 items-center gap-2.5">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-blue-50 text-sm font-bold text-accent">
              {Array.from(name)[0]?.toLocaleUpperCase("ru")}
            </span>
            <div className="min-w-0 text-xs">
              <p className="truncate font-semibold" title={name}>{name}</p>
              <p className="text-muted">{user.role === "methodist" ? "Методист" : "Педагог"}</p>
            </div>
          </div>
        )}
      </header>
      <nav className="workspace-nav" aria-label="Основная навигация">
        {!onHome ? (
          <Link className="nav-item" href="/#upload"><Icon name="upload" />Новый разбор</Link>
        ) : (
          <a className="nav-item" href="#upload" aria-current={!onHistory ? "location" : undefined}>
            <Icon name="upload" />Новый разбор
          </a>
        )}
        {!onHome ? (
          <Link className="nav-item" href="/#history" aria-current={onHistory ? "location" : undefined}><Icon name="archive" />История</Link>
        ) : (
          <a className="nav-item" href="#history" aria-current={onHistory ? "location" : undefined}>
            <Icon name="archive" />История
          </a>
        )}
        <Link className="nav-item" href="/profile" aria-current={profilePage ? "page" : undefined} title="Личный кабинет">
          <Icon name="profile" />Личный кабинет
        </Link>
        <button className="nav-item nav-exit" type="button" onClick={logout} disabled={leaving}>
          <Icon name="exit" />Выйти
        </button>
      </nav>
      <main className="workspace-main" onTouchStart={startSwipe} onTouchEnd={endSwipe}>
        {error && <p className="notice-error mb-5" role="alert">{error}</p>}
        {children}
      </main>
    </div>
  );
}
