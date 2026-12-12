"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, CalendarDays, ChevronDown, MapPin, Search } from "lucide-react";
import { useLanguage } from "@/components/LanguageContext";

type Place = { name: string; fullName?: string | null };
type Person = {
  id: string;
  surname?: string | null;
  givenName?: string | null;
  sex?: string | null;
  generationNumber?: number | null;
  birthDate?: string | null;
  deathDate?: string | null;
  isLiving: boolean;
  dnaSampleId?: string | null;
  dnaMarkers?: string | null;
  patrilinealDna?: string | null;
  matrilinealDna?: string | null;
  nativePlace?: Place | null;
  residencePlace?: Place | null;
  ancestralPlace?: Place | null;
};
type Props = { projectId: string; persons: Person[] };
const card = "min-w-0 rounded-2xl border border-[#dedfd5] bg-white p-5 sm:p-6";
const title = "font-serif text-xl font-semibold text-[#174c40]";
const months = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ");

// Preserve historical expressions verbatim. Only sort explicit calendar dates.
function dateKey(input?: string | null) {
  const value = input?.trim();
  if (!value) return null;
  const plain = /^(\d{3,4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/.exec(value)
    ?? /^(\d{3,4})年(?:(\d{1,2})月(?:(\d{1,2})日)?)?$/.exec(value);
  const ged = /^(?:(\d{1,2}) )?([A-Z]{3}) (\d{3,4})$/i.exec(value);
  if (!plain && !ged) return null;
  const year = Number(plain?.[1] ?? ged?.[3]);
  const month = ged ? months.indexOf(ged[2].toUpperCase()) + 1 : Number(plain?.[2] ?? 0);
  const day = Number(plain?.[3] ?? ged?.[1] ?? 0);
  if (year < 1 || month > 12 || (!month && (ged || plain?.[2]))) return null;
  if ((ged?.[1] || plain?.[3]) && (day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate())) return null;
  return year * 10000 + month * 100 + day;
}

function name(p: Person, zh: boolean) {
  return [p.surname, p.givenName].filter(Boolean).join(zh ? "" : " ") || (zh ? "未具名" : "Unnamed");
}

function Profile({ p, projectId }: { p: Person; projectId: string }) {
  const zh = useLanguage().language === "zh";
  return (
    <Link href={`/projects/${projectId}/persons/${p.id}`} prefetch={false}
      className="inline-flex max-w-full items-center gap-1 break-all font-medium text-[#174c40] underline-offset-4 hover:underline">
      {name(p, zh)}<ArrowUpRight size={14} className="shrink-0" />
    </Link>
  );
}

function grouped(persons: Person[], key: (person: Person) => string | undefined) {
  const map = new Map<string, Person[]>();
  for (const person of persons) {
    const label = key(person);
    if (!label) continue;
    const members = map.get(label) ?? [];
    members.push(person);
    map.set(label, members);
  }
  return Array.from(map).sort((a, b) => b[1].length - a[1].length);
}

function Chart({ heading, rows, projectId, color }: {
  heading: string; rows: [string, Person[]][]; projectId: string; color: string;
}) {
  const zh = useLanguage().language === "zh";
  const total = rows.reduce((n, [, people]) => n + people.length, 0);
  return (
    <section className={card}>
      <h3 className={title}>{heading}</h3>
      <p className="mt-2 text-xs text-[#60736b]">
        {total ? (zh ? `共 ${total} 人，展开条目查看名单` : `${total} people · Expand a row to see names`) : (zh ? "尚无记录" : "No records yet")}
      </p>
      <div className="mt-3 max-h-80 divide-y divide-[#ecece4] overflow-auto">
        {rows.map(([label, people]) => {
          const percent = 100 * people.length / total;
          return (
            <details key={label} className="group">
              <summary className="list-none cursor-pointer py-3">
                <span className="flex items-center gap-2">
                  <span className="mr-auto break-all font-medium">{label}</span>
                  <span className="shrink-0 tabular-nums">{people.length} · {percent.toFixed(1)}%</span>
                  <ChevronDown size={15} className="shrink-0 group-open:rotate-180" aria-hidden />
                </span>
                <span className="mt-2 block h-2 rounded-full bg-[#f2f1e9]">
                  <span className="block h-full min-w-1 rounded-full" style={{width: percent+"%", backgroundColor: color}} />
                </span>
              </summary>
              <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2 rounded-lg bg-[#f8f8f3] p-3">
                {people.map(p => <Profile key={p.id} p={p} projectId={projectId} />)}
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}

export function Statistics({ persons, projectId }: Props) {
  const zh = useLanguage().language === "zh";
  const unknown = zh ? "未登记" : "Unrecorded";
  const genders = grouped(persons, p => {
    const sex = p.sex?.toUpperCase();
    if (sex === "MALE" || sex === "M") return zh ? "男" : "Male";
    if (sex === "FEMALE" || sex === "F") return zh ? "女" : "Female";
    return unknown;
  });
  const byGeneration = grouped(persons, p => p.generationNumber == null ? unknown : String(p.generationNumber));
  const generations = byGeneration.filter(([key]) => key !== unknown).sort(([a], [b]) => Number(a) - Number(b));
  const unassigned = byGeneration.find(([key]) => key === unknown);
  const rows: [string, Person[]][] = generations.map(([key, people]) => [zh ? `第 ${key} 世` : `Gen. ${key}`, people]);
  if (unassigned) rows.push(unassigned);
  const dna = persons.filter(p => [p.dnaSampleId,p.dnaMarkers,p.patrilinealDna,p.matrilinealDna].some(item => item?.trim()));
  const ages: number[] = [];
  for (const p of persons) {
    const birth = dateKey(p.birthDate);
    const death = dateKey(p.deathDate);
    if (!p.isLiving && birth && death && death >= birth) {
      ages.push(Math.floor(death / 10000) - Math.floor(birth / 10000));
    }
  }
  const mean = ages.length ? (ages.reduce((sum, n) => sum + n, 0) / ages.length).toFixed(1) : "—";
  const living = persons.filter(p => p.isLiving).length;
  const metrics = [
    [zh ? "在册人物" : "People", persons.length, zh ? `在世 ${living} 人` : `${living} living`],
    [zh ? "已载世次" : "Generations", generations.length, zh ? `${unassigned?.[1].length ?? 0} 人未登记世次` : `${unassigned?.[1].length ?? 0} unassigned`],
    [zh ? "平均寿命（估算）" : "Mean lifespan (est.)", mean, zh ? `按 ${ages.length} 人的生卒年份差计算` : `Year differences · ${ages.length} records`],
    [zh ? "有 DNA 记录" : "DNA records", dna.length, zh ? "含单倍群、标记或样本号" : "Group, marker or sample ID"],
  ];
  return (
    <div className="space-y-4 text-sm text-[#364c42]">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-[#dedfd5] bg-[#dedfd5] lg:grid-cols-4">
        {metrics.map(([label, value, note]) => (
          <div key={label} className="bg-[#fcfaf3] p-4 sm:p-6">
            <dt className="font-medium">{label}</dt>
            <dd className="my-2 font-serif text-3xl font-semibold tabular-nums text-[#174c40]">{value}</dd>
            <dd className="text-xs leading-5 text-[#60736b]">{note}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-4 lg:grid-cols-2">
        <Chart heading={zh ? "世次分布" : "Generations"} rows={rows} projectId={projectId} color="#327361" />
        <Chart heading={zh ? "性别分布" : "Sex distribution"} rows={genders} projectId={projectId} color="#b48346" />
        <Chart heading={zh ? "父系单倍群 · Y-DNA" : "Y-DNA haplogroups"} rows={grouped(persons, p => p.patrilinealDna?.trim().toUpperCase())} projectId={projectId} color="#327361" />
        <Chart heading={zh ? "母系单倍群 · mtDNA" : "mtDNA haplogroups"} rows={grouped(persons, p => p.matrilinealDna?.trim().toUpperCase())} projectId={projectId} color="#b48346" />
      </div>
    </div>
  );
}

type Entry = { person: Person; label: string; detail: string; key: number | null; isPlace: boolean };

export function Timeline({ persons, projectId }: Props) {
  const zh = useLanguage().language === "zh";
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(40);
  const [descending, setDescending] = useState(false);
  const [filter, setFilter] = useState("all");
  const entries: Entry[] = [];
  for (const person of persons) {
    const add = (label: string, detail?: string | null, isPlace = false) => {
      if (!detail?.trim()) return;
      entries.push({ person, label, detail, isPlace, key: isPlace ? null : dateKey(detail) });
    };
    add(zh ? "出生" : "Birth", person.birthDate);
    add(zh ? "逝世" : "Death", person.deathDate);
    const place = (p?: Place | null) => p?.fullName?.trim() || p?.name;
    add(zh ? "籍贯" : "Native place", place(person.nativePlace), true);
    add(zh ? "祖籍" : "Ancestral home", place(person.ancestralPlace), true);
    add(zh ? "常住地" : "Residence", place(person.residencePlace), true);
  }
  const needle = query.trim().toLowerCase();
  const matches = entries.filter(e =>
    (filter === "all" || (filter === "places" ? e.isPlace : !e.isPlace)) &&
    [name(e.person, zh), e.label, e.detail].join(" ").toLowerCase().includes(needle)
  );
  const dated = matches.filter(e => e.key != null).sort((a, b) => (descending ? -1 : 1) * (a.key! - b.key!));
  const undated = matches.filter(e => e.key == null);
  const control = "rounded-lg border border-[#c8d2ca] bg-[#fcfbf7] px-3 py-2.5";
  const list = (heading: string, items: Entry[]) => items.length > 0 && (
    <section className={card}>
      <h3 className={title}>{heading} <span className="ml-2 font-sans text-sm font-normal text-[#60736b]">{items.length}</span></h3>
      <ol className="mt-5 ml-2 border-l border-[#cbcfc2] pl-5">
        {items.slice(0, limit).map(({ person, label, detail, isPlace }) => (
          <li className="relative flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:gap-5" key={person.id + label}>
            <span aria-hidden className="absolute top-4 -left-[26px] size-2.5 rounded-full border-2 border-white bg-[#327361] ring-1 ring-[#327361]" />
            <span className="flex min-w-24 items-center gap-2 text-[#795631]">
              {isPlace ? <MapPin size={16} /> : <CalendarDays size={16} />}{label}
            </span>
            <span className="mr-auto min-w-0 break-words font-serif text-lg">{detail}</span>
            <span className="flex max-w-full flex-wrap items-center gap-3 sm:max-w-1/2">
              {person.generationNumber != null && <span className="text-xs text-[#60736b]">{zh ? `第 ${person.generationNumber} 世` : `Gen. ${person.generationNumber}`}</span>}
              <Profile p={person} projectId={projectId} />
            </span>
          </li>
        ))}
      </ol>
      {limit < items.length && <button className="secondary mt-4" onClick={() => setLimit(n => n+40)}>{zh ? "显示更多" : "Show more"}</button>}
    </section>
  );
  return (
    <div className="space-y-4 text-sm text-[#364c42]">
      <div className={card}>
        <h3 className={title}>{zh ? "生卒与乡土" : "Life dates and places"}</h3>
        <p className="mt-2 leading-6 text-[#60736b]">{zh ? "生卒按公历日期排序。籍贯、祖籍和常住地单列，保留未能换算的纪年原文。" : "Births and deaths are sorted by calendar date. Places and historical dates without a clear year appear separately."}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <label className={control + " flex min-w-0 flex-auto items-center gap-2"}>
            <Search size={16} /><input className="min-w-0 flex-1" type="search" aria-label={zh ? "搜索记录" : "Search records"} placeholder={zh ? "姓名、地点或年份" : "Name, place or year"} value={query} onChange={e => {setQuery(e.target.value); setLimit(40);}} />
          </label>
          <select className={control} aria-label={zh ? "记录类型" : "Record type"} value={filter} onChange={e => { setFilter(e.target.value); setLimit(40); }}>
            <option value="all">{zh ? "全部记录" : "All records"}</option>
            <option value="dates">{zh ? "生卒" : "Life dates"}</option>
            <option value="places">{zh ? "地点" : "Places"}</option>
          </select>
          {filter !== "places" && <button className="secondary" onClick={() => setDescending(!descending)}>{descending ? (zh ? "从晚到早 ↓" : "Latest first ↓") : (zh ? "从早到晚 ↑" : "Earliest first ↑")}</button>}
        </div>
      </div>
      {list(zh ? "生卒年表" : "Chronology", dated)}
      {list(zh ? "年代未详或待考" : "Undated or unconverted", undated)}
      {!matches.length && <p className={card}>{!entries.length ? (zh ? "在人物档案中登记生卒日期或地点后，即可查看。" : "Record dates or places in a profile to begin.") : (zh ? "没有符合条件的记录。" : "No records match your filters.")}</p>}
    </div>
  );
}
