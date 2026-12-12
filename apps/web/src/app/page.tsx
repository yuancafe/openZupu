"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, BookOpen, Plus, Search, UsersRound, X, Network, ArrowDownAZ, List, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiFetch, readUser } from "@/lib/api";
import { useLanguage } from "@/components/LanguageContext";

type Project = {
  id: string; name: string; description?: string; updatedAt: string;
  _count?: { persons: number; sources: number; kinshipRelations: number };
};

export default function Library() {
  const router = useRouter();
  const zh = useLanguage().language === "zh";
  const [projects, setProjects] = useState<Project[]>();
  const [guest, setGuest] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("updated");
  const [compact, setCompact] = useState(false);
  const [saving, setSaving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    if (!readUser()) { router.replace("/login"); return; }
    const {signal} = controller;
    Promise.all([apiFetch("/projects", {signal}), apiFetch("/auth/mode", {signal})])
      .then(async ([books, mode]) => {
        if (!books.ok || !mode.ok) throw new Error();
        const rows = await books.json();
        const info = await mode.json();
        if (!Array.isArray(rows)) throw new Error();
        if (!signal.aborted) {
          setGuest(info.demo && readUser()?.username === "guest");
          setProjects(rows);
        }
      }).catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [reload,router]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name")).trim();
    if (!name) { setError(zh ? "请填写谱名。" : "Please enter a title."); return; }
    setSaving(true);
    setError("");
    try {
      const result = await apiFetch("/projects", {method:"POST",body:JSON.stringify({
        name, description: String(data.get("description")).trim(), projectType:"FAMILY",
      })});
      if (!result.ok) throw new Error();
      const project = await result.json();
      dialog.current?.close();
      router.push("/projects/" + project.id);
    } catch {
      setError(zh ? "未能新建谱书，请检查网络和权限。" : "Could not create book. Check your connection and permissions.");
    } finally { setSaving(false); }
  }

  const filtered = projects?.filter(p => [p.name, p.description].join(" ").toLowerCase().includes(query.trim().toLowerCase())) ?? [];
  if (sort === "name") filtered.sort((a,b) => a.name.localeCompare(b.name,"zh-CN"));
  if (sort === "size") filtered.sort((a,b) => (b._count?.persons ?? 0) - (a._count?.persons ?? 0));
  const total = projects?.reduce((n,p) => n + (p._count?.persons ?? 0), 0);

  return <div className="library">
    <section className="shelf-hero">
      <p className="overline">{guest ? "OPENZUPU  /  DEMO" : "OPENZUPU  /  COLLECTION"}</p>
      <h1>{zh ? "谱书馆" : "Family library"}</h1>
      {projects && <p>{zh ? <>馆藏 <strong>{projects.length}</strong> 部谱书　收录 <strong>{total}</strong> 位族人</> : <>{projects.length} books · {total} people</>}
        {guest && <span className="guest">{zh ? "示例 · 只读" : "Read only"}</span>}</p>}
    </section>
    {failed ? <div className="notice" role="alert">{zh ? "未能载入谱书。" : "Could not load books."}
      <button className="secondary" onClick={() => {setFailed(false);setReload(r=>r+1);}}>{zh ? "重试" : "Retry"}</button></div>
    : !projects ? <div role="status" className="notice">{zh ? "正在查阅馆藏…" : "Opening library…"}</div> : <>
      <div className="tools">
        <label className="search"><Search size={18}/><input type="search" placeholder={zh ? "搜索谱名、房支或简介" : "Search books and descriptions"} aria-label={zh ? "搜索谱书" : "Search books"} value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <label className="order"><ArrowDownAZ size={16}/><select aria-label={zh ? "排列方式" : "Sort books"} value={sort} onChange={e=>setSort(e.target.value)}>
          <option value="updated">{zh ? "最近更新" : "Recent"}</option>
          <option value="size">{zh ? "人数最多" : "Most people"}</option>
          <option value="name">{zh ? "按谱名" : "Title"}</option>
        </select></label>
        <div className="switch"><button aria-pressed={!compact} aria-label={zh?"网格":"Grid"} onClick={()=>setCompact(false)}><LayoutGrid size={17}/></button><button aria-pressed={compact} aria-label={zh?"列表":"List"} onClick={()=>setCompact(true)}><List size={19}/></button></div>
        {!guest && <button className="primary" onClick={()=>{setError("");dialog.current?.showModal();}}><Plus size={18}/>{zh ? "新建谱书" : "New book"}</button>}
      </div>
      {!filtered.length && <div className="notice">{projects.length ? <>{zh ? "没有匹配的谱书" : "No matches"} <button className="secondary" onClick={()=>setQuery("")}>{zh ? "清空搜索" : "Clear search"}</button></> : (zh ? "这里还没有谱书。" : "Your library is empty.")}</div>}
      <div className={"books" + (compact ? " compact" : "")}>
        {filtered.map(p => {
          const title = p.name.split(/[·•｜|]/)[0].trim();
          const cover = /^[\p{Script=Han}]+$/u.test(title) ? Array.from(title).slice(0,6).join("") : "家譜";
          const color = ({"张":0,"李":1,"王":2,"陈":3} as Record<string,number>)[title[0]] ?? (title.codePointAt(0) ?? 0)%4;
          return <article key={p.id} className="book">
            <div aria-hidden className={"binding cloth"+color}><i/><span>{cover}</span></div>
            <div className="book-info">
              <h2><Link href={"/projects/"+p.id}>{p.name}<ArrowUpRight size={19}/></Link></h2>
              <p>{p.description?.replace(/^演示数据.[:：]/, "") || (zh ? "暂无简介" : "No description yet")}</p>
              <div className="book-meta">
                <span><UsersRound size={15}/>{p._count?.persons ?? "—"} {zh ? "人" : "people"}</span>
                <span><BookOpen size={15}/>{p._count?.sources ?? "—"} {zh ? "份文献" : "sources"}</span>
                <Link href={"/projects/"+p.id+"?tab=tree"}><Network size={15}/>{zh ? "世系图" : "Tree"}</Link>
              </div>
            </div>
          </article>;
        })}
      </div>
    </>}
    <dialog ref={dialog} className="book-dialog" aria-labelledby="new-title">
      <form onSubmit={create}>
        <div className="flex justify-between items-center"><h2 id="new-title">{zh?"新建谱书":"New book"}</h2><button type="button" aria-label={zh?"关闭":"Close"} onClick={()=>dialog.current?.close()}><X size={20}/></button></div>
        <label>{zh?"谱名":"Book title"}<input name="name" required maxLength={120} placeholder={zh?"如 张氏大成宗谱 · 江南支派":"Name of the genealogy"}/></label>
        <label>{zh?"简介（选填）":"Description (optional)"}<textarea name="description" maxLength={5000} rows={4}/></label>
        {error && <p className="failure" role="alert">{error}</p>}
        <button className="primary" disabled={saving}>{zh?"创建并打开":"Create and open"}<ArrowUpRight size={16}/></button>
      </form>
    </dialog>
  </div>;
}
