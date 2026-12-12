"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Languages, LibraryBig, LogOut, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { useLanguage } from "./LanguageContext";
import { readUser, signOut, type User } from "@/lib/api";

export function Masthead() {
  const { language, setLanguage, t } = useLanguage();
  const [user, setUser] = useState<User | null>(null);
  const path = usePathname();
  const zh = language === "zh";
  useEffect(() => { document.documentElement.lang = zh ? "zh-CN" : "en"; }, [zh]);
  useEffect(() => {
    const sync = () => setUser(readUser());
    const onStorage = (event: StorageEvent) => {
      if (event.key === "user" && event.oldValue !== event.newValue) location.reload();
    };
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    sync();
    window.addEventListener("openzupu-auth-change", sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("openzupu-auth-change", sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return <header className="masthead print:hidden">
    <div className="archive-width">
      <Link className="brand" href="/" aria-label="开元族谱 openZupu">
        <svg viewBox="0 0 44 52" width="35" height="42" fill="none" stroke="#ed661e" strokeWidth="3.2" strokeLinecap="round" aria-hidden>
          <path d="M12 38a19.5 19.5 0 1 1 20 0M22 42V18M22 33 14 25m8 8 8-8"/>
          <circle cx="22" cy="13" r="4"/><circle cx="11.8" cy="22" r="3.8"/><circle cx="32.2" cy="22" r="3.8"/><circle cx="22" cy="45.5" r="4.6" stroke="#087f75"/>
        </svg>
        <span>open<b>Zupu</b></span>{zh && <strong>开元族谱</strong>}
      </Link>
      {user && path !== "/login" && <Link className="shelf-link" href="/" aria-current={path === "/" ? "page" : undefined}>
        <LibraryBig size={17}/>{zh ? "谱书馆" : "Library"}
      </Link>}
      <div className="utilities">
        <button onClick={() => setLanguage(zh ? "en" : "zh")}><Languages size={17}/>{zh ? "EN" : "中文"}</button>
        {user && path !== "/login" && <>
          <Link href="/settings" title={t("settings")} aria-label={t("settings")}><Settings size={18}/><span>{user.username}</span></Link>
          <button title={t("signOut")} aria-label={t("signOut")} onClick={() => signOut().catch(() => alert(zh ? "未能退出，请重试。" : "Could not sign out. Please retry."))}><LogOut size={17}/></button>
        </>}
      </div>
    </div>
  </header>;
}
