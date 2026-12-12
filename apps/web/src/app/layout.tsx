import { Suspense } from "react";
import { LanguageProvider } from "@/components/LanguageContext";
import { Masthead } from "@/components/Masthead";
import "./globals.css";
import "./archive.css";

export const metadata = {
  title: "开元族谱 · openZupu",
  description: "管理家谱，查阅世系与迁徙记录。Open source genealogy archive.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <LanguageProvider>
          <Masthead />
          <main id="content" className="archive-width">
            <Suspense fallback={<div className="notice" role="status">正在载入… / Loading…</div>}>{children}</Suspense>
          </main>
        </LanguageProvider>
      </body>
    </html>
  );
}
