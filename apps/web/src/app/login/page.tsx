"use client";
import { useState, useEffect, type FormEvent } from "react";
import { ArrowRight, BookOpen, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { apiFetch, setAuthSession } from "@/lib/api";
import { useLanguage } from "@/components/LanguageContext";

export default function LoginPage() {
  const zh = useLanguage().language === "zh";
  const [demo, setDemo] = useState<boolean>();
  const [register, setRegister] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  useEffect(() => {
    const abort = new AbortController();
    apiFetch("/auth/mode", {signal: abort.signal})
      .then(res => res.ok ? res.json() : Promise.reject())
      .then(info => setDemo(info.demo))
      .catch(() => { if (!abort.signal.aborted) setError(zh ? "暂时无法连接服务，请稍后刷新。" : "Connection unavailable. Please reload."); });
    return () => abort.abort();
  }, [zh]);

  async function login(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const fields = event && Object.fromEntries(new FormData(event.currentTarget));
      const post = (action: string) => apiFetch("/auth/" + action, {method:"POST",body: JSON.stringify(fields)});
      if (register && fields) {
        const result = await post("register");
        if (!result.ok) {
          setError(zh ? "注册失败，请检查邮箱、用户名与密码。" : "Could not register. Check your email, username and password.");
          return;
        }
        setRegister(false);
      }
      const result = await post(fields ? "login" : "demo");
      if (result.ok) {
        setAuthSession(await result.json());
        router.replace("/");
      } else if (result.status === 429) {
        setError(zh ? "尝试次数过多，请稍后重试。" : "Please wait before trying again.");
      } else if (fields && [400,401].includes(result.status)) {
        setError(zh ? "用户名或密码不正确。" : "Check your username and password.");
      } else throw new Error();
    } catch {
      setError(zh ? "暂时无法连接服务，请重试。" : "Connection unavailable. Please retry.");
    } finally { setBusy(false); }
  }

  return <div className="entrance">
    <section className="vista">
      <p className="overline">OPENZUPU &nbsp; / &nbsp; FAMILY ARCHIVE</p>
      <h1>{zh ? "开元族谱" : "Family archive"}</h1>
      <p>{zh ? "翻阅谱书，沿着世系和迁徙足迹，寻访家族往事。" : "Trace your family's history through generations and places."}</p>
    </section>
    <form className="signin" onSubmit={login}>
      <h2>{register ? (zh ? "创建账号" : "Create account") : (zh ? "登录谱书馆" : "Sign in")}</h2>
      {demo && <>
        <button type="button" disabled={busy} className="secondary" onClick={() => login()}><BookOpen size={18}/>{zh ? "以访客身份浏览示例" : "Explore as a guest"}</button>
        <p className="divider">{zh ? "或使用账号登录" : "or sign in with your account"}</p>
      </>}
      <label>{zh ? "用户名" : "Username"}<input name="username" autoComplete="username" required maxLength={100} pattern=".*\S.*"/></label>
      {register && <label>{zh ? "邮箱" : "Email"}<input name="email" type="email" autoComplete="email" required/></label>}
      <label>{zh ? "密码" : "Password"}<input name="password" type="password" autoComplete={register ? "new-password" : "current-password"} minLength={6} required/></label>
      {error && <p className="failure" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{register ? (zh ? "注册并登录" : "Register") : (zh ? "登录" : "Sign in")}{busy ? <LoaderCircle size={17} className="animate-spin"/> : <ArrowRight size={17}/>}</button>
      {demo === false && <button type="button" className="minor" onClick={() => {setRegister(!register); setError("");}}>{register ? (zh ? "返回登录" : "Back to login") : (zh ? "创建新账号" : "Create account")}</button>}
      {demo === undefined && !error && <small role="status">{zh ? "正在连接谱书馆，首次启动可能需要一分钟…" : "Connecting to the archive. This can take a minute…"}</small>}
    </form>
  </div>;
}
