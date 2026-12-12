"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { LoaderCircle, MapPin, MapPinOff, RotateCcw } from "lucide-react";
import { useLanguage } from "./LanguageContext";

type Place = {
  id: string;
  name: string;
  fullName?: string | null;
  historicalName?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

type Person = {
  id: string;
  surname?: string | null;
  givenName?: string | null;
  sex?: string | null;
  generationNumber?: number | null;
  branchId?: string | null;
  nativePlace?: Place | null;
  ancestralPlace?: Place | null;
  residencePlace?: Place | null;
  nativePlaceId?: string | null;
  ancestralPlaceId?: string | null;
  residencePlaceId?: string | null;
};

type MigrationMapProps = {
  persons: Person[];
  places: Place[];
  branches: {id: string; name: string}[];
};

type Point = Place & {latitude:number; longitude:number};
type Usage = {
  place: Point;
  origins: number;
  residents: number;
  people: Map<string,string>;
};
type Route = {from: Point; to: Point; name: string; generation?: number | null; sex?: string | null};
export type MapData = {usages: Usage[]; routes: Route[]; matching: number; mapped: number};

function hasCoordinates(place?: Place | null): place is Point {
  return !!place && typeof place.latitude === "number" && Math.abs(place.latitude) <= 90
    && typeof place.longitude === "number" && Math.abs(place.longitude) <= 180;
}

const normalize = (text: string) => text.replace(/\s+/g, "").toLowerCase();

// The counters, accessible list and interactive map share the same selection.
export function migrationData(persons: Person[], places: Place[], branch: string, query: string): MapData {
  const byId = new Map(places.map(place => [place.id, place]));
  const usages = new Map<string,Usage>();
  const routes: Route[] = [];
  const search = normalize(query);
  let matching = 0;
  let mapped = 0;

  function locate(place?: Place | null, id?: string | null) {
    if (hasCoordinates(place)) return place;
    const saved = byId.get(place?.id ?? id ?? "");
    return hasCoordinates(saved) ? saved : null;
  }

  function record(place: Point, type: "origins" | "residents", id: string, name: string) {
    let usage = usages.get(place.id);
    if (!usage) {
      usage = {place, origins:0, residents:0, people:new Map()};
      usages.set(place.id, usage);
    }
    usage[type]++;
    usage.people.set(id, name);
  }

  for (const person of persons) {
    if (branch && branch !== person.branchId) continue;
    const name = (person.surname || "") + (person.givenName || "");
    if (!normalize(name).includes(search)) continue;
    matching++;
    const from = locate(person.nativePlace, person.nativePlaceId)
      ?? locate(person.ancestralPlace, person.ancestralPlaceId);
    const to = locate(person.residencePlace, person.residencePlaceId);
    if (!from && !to) continue;
    mapped++;
    if (from) record(from, "origins", person.id, name);
    if (to) record(to, "residents", person.id, name);
    if (from && to && (from.latitude !== to.latitude || from.longitude !== to.longitude)) {
      routes.push({from,to,name,generation:person.generationNumber,sex:person.sex});
    }
  }

  return {matching,mapped,usages:Array.from(usages.values()),routes};
}

function Loading() {
  const { t } = useLanguage();
  return <div className="flex items-center justify-center gap-2 h-96"><LoaderCircle className="animate-spin" size={18}/>{t("loading")}</div>;
}

const MapContent = dynamic(() => import("./MigrationMapContent"), {ssr:false, loading:Loading});

export default function MigrationMap({ persons, places, branches }: MigrationMapProps) {
  const { language, t } = useLanguage();
  const zh = language === "zh";
  const [branch, setBranch] = useState("");
  const [query, setQuery] = useState("");
  const data = useMemo(() => migrationData(persons,places,branch,query), [persons, places, branch, query]);
  const field = "block w-full rounded-lg border border-[#d6dcd4] bg-white px-3 py-2 mt-1 text-base sm:text-sm text-[#213f35] focus-visible:outline-[#174c40]";

  return (
    <section className="rounded-xl bg-[#fffefa] border border-[#e5e4db] p-4 md:p-6 space-y-4 text-sm text-[#213f35]">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-xl text-[#174c40] font-serif font-bold flex gap-2 items-center"><MapPin size={20}/>{t("migrationMapTab")}</h2>
        <p role="status" className="text-[#56675f]">
          {zh ? `匹配 ${data.matching} 人 · 已定位 ${data.mapped} 人 · ${data.usages.length} 处地点` :
            `${data.matching} matched · ${data.mapped} mapped · ${data.usages.length} places`}
        </p>
      </div>
      <div className="flex flex-wrap gap-3 items-end">
        <label className="flex-1 min-w-[min(100%,12rem)] max-w-full">{zh ? "房支" : "Branch"}
          <select className={field} value={branch} onChange={e => setBranch(e.target.value)}>
            <option value="">{zh ? "全部房支" : "All branches"}</option>
            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label className="flex-1 min-w-[min(100%,12rem)] max-w-full">{t("name")}
          <input className={field} type="search" placeholder={zh ? "搜索族人姓名" : "Search by name"} value={query} onChange={e => setQuery(e.target.value)}/>
        </label>
        <button className="inline-flex gap-1.5 items-center text-[#174c40] py-2.5 px-2 disabled:opacity-50" disabled={!branch && !query} onClick={() => {setQuery(""); setBranch("");}}>
          <RotateCcw size={15}/>{zh ? "重置" : "Reset"}
        </button>
      </div>

      {data.usages.length ? (
        <>
          <MapContent data={data} zh={zh}/>
          <p className="text-[#56675f]">{zh ? "圆点大小表示关联人数。连线从籍贯指向居住地，籍贯无坐标时采用祖籍，仅作地点对照。" :
            "Circle size shows the number of people. Lines connect the recorded home or ancestral place to the residence and do not trace an actual journey."}</p>
          <details>
            <summary className="cursor-pointer font-medium text-[#174c40]">{zh ? "查看地点与关联人物" : "View places and associated people"}</summary>
            <ul className="mt-3 divide-y divide-[#e5e4db] max-h-80 overflow-y-auto">
              {data.usages.map(({place,people}) => (
                <li key={place.id} className="py-3 grid sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] gap-2 wrap-anywhere">
                  <strong>{place.name} ({people.size})</strong>
                  <span>{Array.from(people.values(), name => name || t("unknown")).join(zh ? "、" : ", ")}</span>
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : (
        <div className="flex flex-col items-center justify-center gap-3 text-center p-8 min-h-64 rounded-lg bg-[#f7f6ef] text-[#57685e]">
          <MapPinOff size={26}/>
          <p>{data.matching ? (zh ? "暂无可定位的地点。请在人物档案中关联带经纬度的籍贯、祖籍或居住地。" : "Add a home, ancestral place or residence with coordinates to a profile.") :
            (zh ? "没有符合筛选条件的人物。" : "No people match these filters.")}</p>
        </div>
      )}
    </section>
  );
}
