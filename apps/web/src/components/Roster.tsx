"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowUpDown, ChevronLeft, ChevronRight, Network, RotateCcw, Search, UsersRound } from "lucide-react";
import { useLanguage } from "./LanguageContext";
import s from "./Roster.module.css";

type Person = {
  id: string;
  surname?: string | null;
  givenName?: string | null;
  genealogicalName?: string | null;
  courtesyName?: string | null;
  generationNumber?: number | null;
  generationCharacter?: string | null;
  sex?: string | null;
  avatarUrl?: string | null;
  birthDate?: string | null;
  deathDate?: string | null;
  isLiving: boolean;
  updatedAt?: string;
};

type Props = {
  persons: Person[];
  projectId: string;
  onRoot: (id: string) => void;
};

const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/\s+/g,"");
const byName = new Intl.Collator("zh-Hans-CN", { numeric:true });
const pageSize = 20;

function nameOf(person: Person) {
  const parts = [person.surname, person.givenName].filter(Boolean);
  return parts.join(/[\u3400-\u9fff]/.test(parts.join("")) ? "" : " ") || person.genealogicalName || "";
}

export default function Roster({ persons, projectId, onRoot }: Props) {
  const { t, language } = useLanguage();
  const zh = language === "zh";
  const [query, setQuery] = useState("");
  const [generation, setGeneration] = useState("");
  const [status, setStatus] = useState("");
  const [order, setOrder] = useState("default");
  const [requestedPage, setPage] = useState(1);
  const top = useRef<HTMLDivElement>(null);
  const generations = useMemo(() => {
    const numbers = persons.map(p => p.generationNumber).filter((n): n is number => n != null);
    return Array.from(new Set(numbers)).sort((a,b) => a-b);
  }, [persons]);
  const rows = useMemo(() => {
    const term = normalize(query);
    const result = persons.filter(person => {
      if (status && (person.isLiving ? "living" : "deceased") !== status) return false;
      if (generation && String(person.generationNumber ?? "unknown") !== generation) return false;
      return !term || [nameOf(person), person.genealogicalName, person.courtesyName, person.generationCharacter]
        .some(value => value && normalize(value).includes(term));
    });
    if (order === "name") result.sort((a,b) => byName.compare(nameOf(a),nameOf(b)));
    if (order === "recent") result.sort((a,b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
    if (order === "oldest" || order === "youngest") {
      result.sort((a,b) => {
        if (a.generationNumber == null) return b.generationNumber == null ? 0 : 1;
        if (b.generationNumber == null) return -1;
        return (a.generationNumber-b.generationNumber) * (order === "oldest" ? 1 : -1);
      });
    }
    return result;
  }, [persons,query,generation,status,order]);
  const pages = Math.max(1,Math.ceil(rows.length/pageSize));
  const page = Math.min(requestedPage,pages);
  const start = (page-1)*pageSize;
  const end = Math.min(start+pageSize, rows.length);
  const generationName = (n: number) => zh ? `第${n}世` : `Gen. ${n}`;
  const filtered = !!(query || generation || status || order !== "default");

  function reset() {
    setQuery("");
    setGeneration("");
    setStatus("");
    setOrder("default");
    setPage(1);
  }

  function turn(next: number) {
    setPage(next);
    top.current?.focus({preventScroll:true});
    top.current?.scrollIntoView({block:"start"});
  }

  return (
    <div className={s.roster}>
      <div className={s.controls}>
        <label className={s.search}>
          <Search size={17} aria-hidden/>
          <input type="search" aria-label={zh ? "搜索人物" : "Search people"} value={query}
            placeholder={zh ? "搜索姓名、谱名、字或字辈" : "Name, alias or generation character"}
            onChange={event => {setQuery(event.target.value); setPage(1);}}/>
        </label>
        <select aria-label={zh ? "世代" : "Generation"} value={generation} onChange={event => {setGeneration(event.target.value);setPage(1);}}>
          <option value="">{zh ? "全部世代" : "All generations"}</option>
          {generations.map(n => <option key={n} value={n}>{generationName(n)}</option>)}
          {persons.some(person => person.generationNumber == null) && <option value="unknown">{zh ? "世代未录" : "Unrecorded"}</option>}
        </select>
        <select aria-label={t("status")} value={status} onChange={event => {setStatus(event.target.value);setPage(1);}}>
          <option value="">{zh ? "全部状态" : "All statuses"}</option>
          <option value="living">{t("living")}</option>
          <option value="deceased">{t("deceased")}</option>
        </select>
        <label className={s.order}>
          <ArrowUpDown size={16} aria-hidden/>
          <select aria-label={zh ? "排序" : "Sort"} value={order} onChange={event => {setOrder(event.target.value);setPage(1);}}>
            <option value="default">{zh ? "默认排序" : "Default order"}</option>
            <option value="oldest">{zh ? "世代从早到晚" : "First generation first"}</option>
            <option value="youngest">{zh ? "世代从晚到早" : "Last generation first"}</option>
            <option value="name">{zh ? "姓名顺序" : "Name"}</option>
            <option value="recent">{zh ? "最近更新" : "Recently updated"}</option>
          </select>
        </label>
      </div>
      <div className={s.summary} ref={top} tabIndex={-1}>
        <span role="status">
          {zh ? `共 ${rows.length} 人` : `${rows.length} ${rows.length === 1 ? "person" : "people"}`}
          {pages > 1 && (zh ? ` · 当前显示 ${start+1}–${end}` : ` · Showing ${start+1}–${end}`)}
        </span>
        {filtered && <button onClick={reset}><RotateCcw size={14}/>{zh ? "清除筛选" : "Reset filters"}</button>}
      </div>
      {!rows.length ? (
        <div className={s.empty}>
          <UsersRound size={28}/>
          {persons.length ? (zh ? "没有匹配的人物，请尝试其他姓名或筛选条件。" : "No matches. Try another name or change the filters.") : t("noPersons")}
        </div>
      ) : (
        <table aria-label={t("personListTab")}>
          <thead><tr>
            <th>{t("name")}</th>
            <th>{t("gender")}</th>
            <th>{zh ? "世代 / 字辈" : "Generation"}</th>
            <th>{t("lifetime")}</th>
            <th>{t("status")}</th>
            <th>{t("actions")}</th>
          </tr></thead>
          <tbody>
            {rows.slice(start,end).map(person => {
              const name = nameOf(person) || t("unknown");
              const sex = person.sex?.toUpperCase();
              const href = `/projects/${encodeURIComponent(projectId)}/persons/${encodeURIComponent(person.id)}`;
              const tree = zh ? `查看${name}的世系图` : `View ${name}’s family tree`;
              const lifetime = person.birthDate || person.deathDate ?
                `${person.birthDate || "?"} – ${person.isLiving ? (zh ? "今" : "present") : person.deathDate || "?"}` : "—";
              return (
                <tr key={person.id}>
                  <th scope="row">
                    <Link className={s.name} href={href}>
                      <span className={s.avatar} aria-hidden>
                        {person.avatarUrl ? <Image unoptimized src={person.avatarUrl} alt="" width={40} height={40} referrerPolicy="no-referrer"/> : Array.from(name)[0]}
                      </span>
                      {name}
                    </Link>
                  </th>
                  <td className={s.sex}>{sex === "MALE" ? t("male") : sex === "FEMALE" ? t("female") : sex === "OTHER" ? t("other") : t("unknown")}</td>
                  <td className={s.generation}>
                    {person.generationNumber == null ? (zh ? "世代未录" : "Unrecorded") : generationName(person.generationNumber)}
                    {person.generationCharacter && <span> · {person.generationCharacter}</span>}
                  </td>
                  <td className={s.dates}>{lifetime}</td>
                  <td className={s.status}><span className={person.isLiving ? s.living : s.deceased}>{person.isLiving ? t("living") : t("deceased")}</span></td>
                  <td className={s.actions}>
                    <button title={tree} aria-label={tree} onClick={() => onRoot(person.id)}><Network size={17}/>{zh ? "世系" : "Tree"}</button>
                    <Link href={href}>{t("detailsLink")}<ChevronRight size={15}/></Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {pages > 1 && (
        <nav className={s.pager} aria-label={zh ? "名册分页" : "Roster pages"}>
          <button disabled={page <= 1} onClick={() => turn(page-1)}><ChevronLeft size={16}/>{zh ? "上一页" : "Prev"}</button>
          <select value={page} aria-label={zh ? "跳至页码" : "Go to page"} onChange={event => turn(Number(event.target.value))}>
            {Array.from({length:pages}, (_,i) => <option key={i} value={i+1}>{i+1} / {pages}</option>)}
          </select>
          <button disabled={page >= pages} onClick={() => turn(page+1)}>{zh ? "下一页" : "Next"}<ChevronRight size={16}/></button>
        </nav>
      )}
    </div>
  );
}
