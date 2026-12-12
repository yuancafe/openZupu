"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { Check, CircleUserRound, Languages, LogOut, Search, Trash2, UserPlus, UsersRound } from "lucide-react";
import { useLanguage } from "@/components/LanguageContext";
import { LoadError, request, useAction, useRecord } from "@/components/RecordForms";
import s from "@/components/RecordForms.module.css";
import { readUser, signOut } from "@/lib/api";

type Account = {id: string; username: string; email: string; role: string};

function subscribe(onChange: () => void) {
  window.addEventListener("openzupu-auth-change", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener("openzupu-auth-change", onChange);
    window.removeEventListener("storage", onChange);
  };
}

export default function SettingsPage() {
  const { t, language, setLanguage } = useLanguage();
  const zh = language === "zh";
  const sessionId = useSyncExternalStore(subscribe, () => readUser()?.id || "", () => null);
  const profile = useRecord<Account>(sessionId ? `/users/${sessionId}` : null);
  const user = profile.data;
  const {run, busy, feedback} = useAction();
  const roleName = (account: Account) => account.role === "ADMIN" ? t("roleSystemAdmin") : t("roleUser");
  return (
    <div className={s.page}>
      <h1>{t("settings")}</h1>
      <section className={`${s.card} grid md:grid-cols-2 gap-6`}>
        <div>
          <h2><CircleUserRound size={21}/>{zh ? "当前账号" : "Your account"}</h2>
          {user ? (
            <div className={`${s.row} mt-4`}>
              <div>
                <div className="flex items-center gap-3 flex-wrap"><strong>{user.username}</strong><span className={s.badge}>{roleName(user)}</span></div>
                <p className={s.subtle}>{user.email}</p>
              </div>
              <button disabled={busy} onClick={() => run(signOut, "")} className={s.danger}><LogOut size={16}/>{t("signOut")}</button>
            </div>
          ) : profile.failed ? <LoadError retry={profile.reload}/> : sessionId === "" ? (
            <Link className={s.link} href="/login">{zh ? "登录" : "Sign in"}</Link>
          ) : <p className={s.empty}>{t("loading")}</p>}
        </div>
        <div className="md:border-l md:pl-6 border-[#e5e4db]">
          <h2><Languages size={21}/>{t("languageSettingLabel")}</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {(["zh", "en"] as const).map(lang => (
              <button key={lang} onClick={() => setLanguage(lang)} className={s.secondary} aria-pressed={language === lang}>
                {language === lang && <Check size={16}/>}{lang === "zh" ? "简体中文" : "English"}
              </button>
            ))}
          </div>
        </div>
      </section>
      {user?.role === "ADMIN" && <UserAdmin key={user.id} user={user} roleName={roleName}/>}
      {feedback}
    </div>
  );
}

function UserAdmin({user, roleName}: {user: Account; roleName: (u: Account) => string}) {
  const { t, language } = useLanguage();
  const zh = language === "zh";
  const accounts = useRecord<Account[]>("/users");
  const {busy, run, feedback, fail} = useAction();
  const [query, setQuery] = useState("");
  const visible = accounts.data?.filter(account =>
    [account.username, account.email].some(value => value?.toLowerCase().includes(query.trim().toLowerCase()))
  );

  function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const username = String(data.get("username")).trim();
    const role = data.get("role");
    if (!username) return fail(zh ? "请输入用户名。" : "Enter a username.");
    if (role === "ADMIN" && !confirm(zh ? `确认授予 ${username} 系统管理权限？` : `Grant system administrator access to ${username}?`)) return;
    void run(async () => {
      await request("/users", {
        method: "POST",
        body: JSON.stringify({ username, email: String(data.get("email")).trim(), password: data.get("password"), role }),
      });
      form.reset();
      accounts.reload();
      setQuery("");
    }, zh ? "已创建账号" : "Account created");
  }

  function removeAccount(account: Account) {
    if (account.id === user.id) return;
    if (!confirm(zh ? `确认删除账号「${account.username}」？此操作无法撤销。` : `Permanently delete the account “${account.username}”?`)) return;
    void run(async () => {
      await request(`/users/${account.id}`, { method: "DELETE" });
      accounts.reload();
    }, zh ? "已删除账号" : "Account deleted");
  }

  return (
    <div className={s.split}>
      <section className={s.card}>
        <h2><UserPlus size={21}/>{t("createUser")}</h2>
        <form onSubmit={createAccount} className={s.divider}>
          <fieldset disabled={busy} className="grid gap-4">
            <label className={s.field}>{t("usernameLabel")}<input name="username" required autoComplete="off"/></label>
            <label className={s.field}>{t("emailLabel")}<input name="email" required type="email" autoComplete="off"/></label>
            <label className={s.field}>{t("passwordLabel")}<input name="password" required type="password" minLength={6} autoComplete="new-password" placeholder={zh ? "至少 6 个字符" : "At least 6 characters"}/></label>
            <label className={s.field}>{t("roleLabel")}
              <select name="role">
                <option value="USER">{t("roleUser")}</option>
                <option value="ADMIN">{t("roleSystemAdmin")}</option>
              </select>
            </label>
            <button type="submit" className={s.primary}>{t("saveUser")}</button>
          </fieldset>
        </form>
      </section>
      <section className={s.card}>
        <div className={s.row}>
          <h2><UsersRound size={21}/>{t("registeredUsers")} {accounts.data && <span className={s.badge}>{accounts.data.length}</span>}</h2>
          <label className={`${s.field} relative w-full sm:w-64`}>
            <span className="sr-only">{zh ? "查找用户" : "Search users"}</span>
            <Search size={17} className="absolute left-3 top-[calc(50%+2px)] -translate-y-1/2"/>
            <input type="search" style={{paddingLeft:"2.3rem"}} placeholder={zh ? "搜索用户名或邮箱" : "Search name or email"} value={query} onChange={e => setQuery(e.target.value)}/>
          </label>
        </div>
        {accounts.failed ? <LoadError retry={accounts.reload}/> : !visible ? <p className={s.empty}>{t("loading")}</p> :
         !visible.length ? <p className={s.empty}>{zh ? "未找到匹配的用户。" : "No users found."}</p> : (
          <ul className={`${s.list} mt-4`}>
            {visible.map(account => (
              <li key={account.id} className={s.row}>
                <div className="flex-1 min-w-32">
                  <strong>{account.username}</strong>
                  <div className={s.subtle}>{account.email}</div>
                </div>
                <span className={s.badge}>{roleName(account)}</span>
                {account.id !== user.id ? (
                  <button className={s.danger} disabled={busy} aria-label={`${t("delete")} ${account.username}`} onClick={() => removeAccount(account)}>
                    <Trash2 size={15}/>{t("delete")}
                  </button>
                ) : <span className={`${s.subtle} text-center min-w-[3.5rem]`}>{zh ? "本人" : "You"}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {feedback}
    </div>
  );
}
