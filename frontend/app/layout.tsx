import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Speak-Peak — Разбор урока",
  description: "Анализ аудиозаписей уроков для педагогов и методистов.",
  icons: { icon: "/speak-peak.svg" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className="antialiased">
      <body>{children}</body>
    </html>
  );
}
