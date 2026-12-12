"use client";

import { use, useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ArrowUpRight, BookOpen, Camera, ChevronRight, Dna, Network, Pencil, Plus, Trash2, UsersRound } from "lucide-react";
import { useLanguage } from "@/components/LanguageContext";
import { LoadError, request, useAction, useRecord } from "@/components/RecordForms";
import { readUser } from "@/lib/api";
import { fullName, numericForm, portrait, type Person, type Identity, type Match, type Relation, type Citation, type Place, type Source } from "./profile";
import s from "@/components/RecordForms.module.css";
import css from "./profile.module.css";

type Params = {id: string; personId: string};
type Tab = "basic" | "names" | "generation" | "places" | "career" | "custom" | "dna";
type Label = Parameters<ReturnType<typeof useLanguage>["t"]>[0];

const fields = {
  basic: { surname: "surname", givenName: "givenName", sex: "gender", isLiving: "living", birthDate: "birthDate", deathDate: "deathDate", biography: "biographyLabel", notes: "notesLabel" },
  names: { genealogicalName: "genealogicalName", courtesyName: "courtesyName", artName: "artName", tabooName: "tabooName", posthumousName: "posthumousName", childhoodName: "childhoodName", originalSurname: "originalSurname", adoptedSurname: "adoptedSurname" },
  generation: { generationCharacter: "generationCharacter", generationNumber: "generationNumberField", rankInSiblings: "rankInSiblings" },
  places: { nativePlaceId: "nativePlace", ancestralPlaceId: "ancestralPlace", residencePlaceId: "residencePlace" },
  dna: { dnaSampleId: "dnaSampleId", patrilinealDna: "patrilinealDna", matrilinealDna: "matrilinealDna", dnaMarkers: "strMarkers" },
} as const;
const labels: Record<string,Label> = Object.assign({}, ...Object.values(fields));
const placeFields = { nativePlaceId: "nativePlace", residencePlaceId: "residencePlace", ancestralPlaceId: "ancestralPlace" } as const;
type Field = keyof typeof fields.basic | keyof typeof fields.names | keyof typeof fields.generation | keyof typeof fields.places | keyof typeof fields.dna;

function Options({values}: {values: Record<string,string>}) {
  return Object.entries(values).map(([value,title]) => <option key={value} value={value}>{title}</option>);
}

function PersonPicker({people, currentId, name}: {people: Identity[]; currentId: string; name: string}) {
  const {language, t} = useLanguage();
  const [query, setQuery] = useState("");
  const choices = people.filter(p => p.id !== currentId).map(p => ({
    id: p.id,
    label: [fullName(p) || t("unknown"),p.generationNumber && (language === "zh" ? `第${p.generationNumber}世` : `Gen. ${p.generationNumber}`),p.birthDate].filter(Boolean).join(" · ")
  })).filter(p => p.label.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="grid gap-1">
      <label className={s.field}>{t("targetPersonLabel")}
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={language === "zh" ? "按姓名、世代或生年筛选" : "Filter by name, generation or birth year"}/>
      </label>
      <label className={s.field}>
        <span className="sr-only">{t("name")}</span>
        <select key={query} name={name} required defaultValue="">
          <option value="" disabled>{language === "zh" ? `请选择（${choices.length} 人）` : `Choose a person (${choices.length})`}</option>
          {choices.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </label>
    </div>
  );
}

export default function PersonDetails({ params }: { params: Promise<Params> }) {
  const route = use(params);
  return <Profile key={`${route.id}/${route.personId}`} {...route}/>;
}

function Profile({ id, personId }: Params) {
  const { t, language } = useLanguage();
  const zh = language === "zh";
  const [tab, setTab] = useState<Tab>("basic");
  const [editing, setEditing] = useState(false);
  const [living, setLiving] = useState(false);
  const [addingRelation, setAddingRelation] = useState(false);
  const [addingCitation, setAddingCitation] = useState(false);
  const [dirty, setDirty] = useState(false);
  const {busy, run, feedback, fail} = useAction();
  const projectPath = `/projects/${encodeURIComponent(id)}`;
  const personPath = `/persons/${encodeURIComponent(personId)}`;
  const profile = useRecord<Person>(personPath);
  const project = useRecord<{ownerId: string; name: string}>(projectPath);
  const members = useRecord<{userId: string; role: string}[]>(`${projectPath}/members`);
  const relatives = useRecord<Relation[]>(`/kinship-relation?personId=${encodeURIComponent(personId)}`);
  const citations = useRecord<Citation[]>(`/claims?subjectType=PERSON&subjectId=${encodeURIComponent(personId)}`);
  const sources = useRecord<Source[]>(`/sources?projectId=${encodeURIComponent(id)}`);
  const places = useRecord<Place[]>(tab === "places" && editing ? "/places" : null);
  const people = useRecord<Identity[]>(addingRelation || tab === "career" ? `/persons?projectId=${encodeURIComponent(id)}` : null);
  const matches = useRecord<Match[]>(tab === "dna" ? `${personPath}/genetic-matches` : null);
  const discard = () => !dirty || confirm(zh ? "放弃尚未保存的档案修改？" : "Discard your unsaved profile changes?");
  const protect = (e: {preventDefault: () => void}) => { if (!discard()) e.preventDefault(); };
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const back = <Link href={`${projectPath}?tab=list`} onNavigate={protect} className={s.link}><ArrowLeft size={17}/>{t("backToProject")}</Link>;
  if (profile.failed || profile.data === null || (profile.data && profile.data.projectId !== id)) {
    return <div className={s.page}>{back}<LoadError retry={profile.reload}/></div>;
  }
  if (!profile.data) return <p className={s.empty}>{t("loading")}</p>;
  const person = profile.data;
  const user = readUser();
  const role = members.data?.find(member => member.userId === user?.id)?.role;
  const canEdit = !!user && (user.role === "ADMIN" || project.data?.ownerId === user.id || ["EDITOR","ADMIN","OWNER"].includes(role ?? ""));
  const name = fullName(person) || t("unknown");
  const genders: Record<string,string> = {UNKNOWN:t("unknown"), MALE:t("male"), FEMALE:t("female"), OTHER:t("other")};
  const sex = person.sex?.toUpperCase() || "UNKNOWN";
  const tabs: Record<Tab,string> = zh
    ? { basic:"基本资料", names:"名讳", generation:"字辈", places:"籍贯", career:"生平履历", custom:"扩展", dna:"DNA" }
    : { basic:"Profile", names:"Names", generation:"Generation", places:"Places", career:"Life", custom:"Custom", dna:"DNA" };
  const titles = { basic:t("basicProfileTitle"), names:t("lineageNamesTitle"), generation:t("generationRankTitle"), places:t("historicalPlacesTitle"), dna:zh ? "DNA 谱系记录" : "DNA records" };
  const relations: Record<string, [string, string]> = {
    BIOLOGICAL_CHILD_OF: [zh ? "父母" : "Parent", zh ? "子女" : "Child"],
    BIOLOGICAL_FATHER_OF: [zh ? "子女" : "Child", t("father")],
    BIOLOGICAL_MOTHER_OF: [zh ? "子女" : "Child", t("mother")],
    BIOLOGICAL_PARENT_OF: [zh ? "子女" : "Child", zh ? "父母" : "Parent"],
    ADOPTIVE_FATHER_OF: [zh ? "养子女" : "Adopted child", zh ? "养父" : "Adoptive father"],
    ADOPTIVE_MOTHER_OF: [zh ? "养子女" : "Adopted child", zh ? "养母" : "Adoptive mother"],
    SPOUSE_OF: [t("spouseLabel"), t("spouseLabel")],
    SIBLING_OF: [zh ? "兄弟姐妹" : "Sibling", zh ? "兄弟姐妹" : "Sibling"],
    ADOPTED_OUT_TO: [zh ? "出嗣至" : "Adopted into", zh ? "承嗣自" : "Adopted from"],
  };
  const careerTypes: Record<string,string> = { CIVIL:t("careerTypeCivil"), MILITARY:t("careerTypeMilitary"), TRADE:t("careerTypeTrade"), ACADEMIC:t("careerTypeAcademic") };
  const statusTypes: Record<string,string> = zh ? {DEGREE:"学位", TITLE:"头衔", EXILE:"流放", HONORS:"荣誉"} : {DEGREE:"Degree", TITLE:"Title", EXILE:"Exile", HONORS:"Honors"};
  const socialTypes: Record<string,string> = { TEACHER:t("socialTypeTeacher"), STUDENT:t("socialTypeStudent"), FRIEND:t("socialTypeFriend"), COLLEAGUE:t("socialTypeColleague") };
  const sexLabel = genders[sex] || t("unknown");
  const submit = (label = t("save")) => <button type="submit" className={s.primary} disabled={busy}>{label}</button>;
  const textField = (label: string, key: string, required = false) => (
    <label className={s.field}>{label}<input name={key} required={required} pattern={required ? ".*\\S.*" : undefined}/></label>
  );

  function changeTab(next: Tab) {
    if (next === tab || !discard()) return;
    setEditing(false);
    setDirty(false);
    setTab(next);
  }

  function saveSection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data = numericForm(form, "generationNumber");
    const updates: Record<string,string | boolean | number | null> = {};
    for (const [key,value] of Object.entries(data)) {
      const old = key === "sex" ? sex : person[key as Field];
      // Preserve untouched historical wording, including indentation in transcripts.
      if (String(old ?? "").replace(/\r\n/g,"\n") === form.get(key)) continue;
      if ((old ?? null) !== value) updates[key] = value;
    }
    if (tab === "basic") {
      if (!data.givenName) return fail(zh ? "请填写名。" : "Enter a given name.");
      if (living !== person.isLiving) updates.isLiving = living;
      if (living && !person.isLiving) updates.deathDate = null;
    }
    if (!Object.keys(updates).length) {
      setDirty(false);
      setEditing(false);
      return;
    }
    void run(async () => {
      await request(personPath, {method:"PATCH", body: JSON.stringify(updates)});
      setEditing(false);
      setDirty(false);
      profile.reload();
      if (tab === "dna") matches.reload();
    }, zh ? "档案已保存" : "Profile saved");
  }

  function changePortrait(file?: File) {
    if (!file && !confirm(zh ? "确认移除照片？" : "Remove this portrait?")) return;
    void run(async () => {
      const avatarUrl = file ? await portrait(file).catch(() => null) : null;
      if (file && !avatarUrl) {
        fail(zh ? "请选择 10 MB 内的 JPG、PNG 或 WebP 图片。" : "Choose a JPG, PNG or WebP image up to 10 MB.");
        return;
      }
      await request(personPath, {method:"PATCH", body: JSON.stringify({avatarUrl})});
      profile.reload();
    }, "");
  }

  function addRecord(path: string, fixed: Record<string,string>, refresh = profile.reload) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = numericForm(new FormData(form), "confidence", "latitude", "longitude");
      void run(async () => {
        await request(path, {method:"POST", body: JSON.stringify({...fixed,...data})});
        form.reset();
        if (path === "/claims") setAddingCitation(false);
        if (path === "/kinship-relation") setAddingRelation(false);
        refresh();
      }, path.startsWith("/places") ? (zh ? "地点已创建，请选择并保存关联。" : "Place created. Select it and save the link.") : t("success"));
    };
  }

  function remove(path: string, reload = profile.reload) {
    if (!canEdit) return null;
    return (
      <button className={s.danger} disabled={busy} onClick={() => {
        if (!confirm(zh ? "确认删除这条记录？此操作无法撤销。" : "Permanently delete this record?")) return;
        void run(async () => {await request(path, {method:"DELETE"}); reload();});
      }}><Trash2 size={15}/>{t("delete")}</button>
    );
  }

  function references(key: string) {
    return citations.data?.map((item,index) => item.predicate === key ? (
      <a key={item.id} href={`#citation-${item.id}`} className={css.reference} title={item.quote || t("citationTitle")}>[{index+1}]</a>
    ) : null);
  }

  function displayValue(key: Field) {
    if (key === "sex") return sexLabel;
    if (key === "isLiving") return person.isLiving ? t("living") : t("deceased");
    if (key in placeFields) return person[placeFields[key as keyof typeof placeFields]]?.name;
    return person[key];
  }

  function editor(key: Field) {
    const value = person[key] ?? "";
    if (key === "isLiving") return <label key={key} className={`${s.field} self-end mb-2`}><input type="checkbox" checked={living} onChange={e => setLiving(e.target.checked)}/>{t("living")}</label>;
    const long = ["biography","notes","dnaMarkers"].includes(key);
    const initial = String(value);
    return (
      <label key={key} className={`${s.field} ${long ? "col-span-full" : ""}`}>
        {t(labels[key])}
        {key === "sex" ? (
          <select name={key} defaultValue={sex}>
            {!genders[sex] && <option value={sex}>{person.sex}</option>}
            <Options values={genders}/>
          </select>
        ) : key in placeFields ? (
          <select name={key} defaultValue={initial}>
            <option value="">{t("selectPlacePlaceholder")}</option>
            {initial && !places.data?.some(p => p.id === initial) && <option value={initial}>{displayValue(key) || t("unknown")}</option>}
            {places.data?.map(p => <option key={p.id} value={p.id}>{p.name}{p.historicalName && ` (${p.historicalName})`}</option>)}
          </select>
        ) : long ? (
          <textarea name={key} defaultValue={initial} rows={key === "biography" ? 5 : 3} placeholder={key === "dnaMarkers" ? t("strMarkersPlaceholder") : undefined}/>
        ) : key === "generationNumber" ? (
          <input name={key} type="number" step={1} min={1} max={2147483647} defaultValue={initial}/>
        ) : (
          <input name={key} defaultValue={initial} required={key === "givenName"} disabled={key === "deathDate" && living}
            maxLength={key.endsWith("Date") ? 50 : undefined}
            placeholder={key === "rankInSiblings" ? t("rankInSiblingsPlaceholder") : key.endsWith("Date") ? (zh ? "如 1896 年或光绪二十二年" : "Year or date") : undefined}/>
        )}
      </label>
    );
  }

  function records(items: ReactNode[] | undefined, empty: string) {
    return items?.length ? <ul className={`${s.list} mt-3`}>{items}</ul> : <p className={s.empty}>{empty}</p>;
  }

  const subject = { projectId:id, personId };
  const picker = (key: string) => people.failed ? <LoadError retry={people.reload}/> : people.data ? (
    <PersonPicker people={people.data} currentId={personId} name={key}/>
  ) : <p>{t("loading")}</p>;

  return (
    <div className={s.page}>
      <div className={s.row}>
        <div className="flex items-center flex-wrap gap-x-3">{back}<span className={s.subtle}>{project.data?.name}</span></div>
        <Link href={`${projectPath}?tab=tree&root=${personId}`} onNavigate={protect} className={s.secondary}><Network size={16}/>{zh ? "查看世系图" : "View family tree"}</Link>
      </div>
      <header className={`${s.card} ${s.row}`}>
        <div className={css.identity}>
          <div className={css.portrait}>
            {person.avatarUrl ?
              <Image src={person.avatarUrl} unoptimized alt={name} width={112} height={112} referrerPolicy="no-referrer"/> :
              Array.from(name)[0]}
          </div>
          <div>
            <div className="flex flex-wrap gap-3 items-center">
              <h1>{name}</h1>
              {person.generationNumber != null && <span className={s.badge}>{zh ? `第${person.generationNumber}世` : `Gen. ${person.generationNumber}`}</span>}
            </div>
            <p className="mt-1">{[sexLabel,person.isLiving ? t("living") : t("deceased"),person.birthDate || person.deathDate ? `${person.birthDate || "?"} – ${person.isLiving ? (zh ? "今" : "present") : person.deathDate || "?"}` : "",person.nativePlace?.name].filter(Boolean).join("　·　")}</p>
            <p className={s.subtle}>{[person.courtesyName && (zh ? `字${person.courtesyName}` : person.courtesyName),person.artName && (zh ? `号${person.artName}` : person.artName),person.rankInSiblings].filter(Boolean).join("　·　")}</p>
          </div>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-3">
            <label className={`${s.secondary} cursor-pointer`}><Camera size={16}/>{t("uploadAvatarBtn")}
              <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => {
                const file = e.target.files?.[0];
                if (file) changePortrait(file);
                e.target.value = "";
              }}/>
            </label>
            {person.avatarUrl && <button onClick={() => changePortrait()} className={s.danger} disabled={busy}>{zh ? "移除照片" : "Remove photo"}</button>}
          </div>
        ) : members.failed ? <LoadError retry={members.reload}/> : members.data && <span className={s.badge}>{zh ? "只读" : "Read only"}</span>}
      </header>
      <div className={s.split}>
        <div className={`${css.main} grid gap-5 min-w-0`}>
          <section className={s.card}>
            <nav className={css.tabs} aria-label={zh ? "档案栏目" : "Profile sections"}>
              {(Object.keys(tabs) as Tab[]).map(key => (
                <button key={key} aria-pressed={key === tab} onClick={() => changeTab(key)} disabled={busy}>{tabs[key]}</button>
              ))}
            </nav>
            {tab !== "career" && tab !== "custom" && (
              <>
                <div className={s.row}>
                  <h2>{titles[tab]}</h2>
                  {canEdit && !editing && <button className={s.secondary} disabled={busy} onClick={() => {setLiving(person.isLiving); setEditing(true);}}><Pencil size={15}/>{t("edit")}</button>}
                </div>
                {canEdit && editing ? (
                  tab === "places" && places.failed ? <LoadError retry={places.reload}/> :
                  tab === "places" && !places.data ? <p className={s.empty}>{t("loading")}</p> :
                  <form onSubmit={saveSection} onChange={() => setDirty(true)} className="mt-5">
                    <fieldset className={s.fields} disabled={busy}>
                      {(Object.keys(fields[tab]) as Field[]).map(editor)}
                      <div className="col-span-full flex gap-3 justify-end">
                        <button type="button" className={s.secondary} onClick={() => {setEditing(false); setDirty(false);}}>{t("cancel")}</button>
                        {submit(tab === "places" ? t("savePlaces") : tab === "dna" ? t("saveDna") : t("save"))}
                      </div>
                    </fieldset>
                  </form>
                ) : (
                  <dl className={css.facts}>
                    {(Object.keys(fields[tab]) as Field[]).map(key => (
                      <div key={key} className={["biography","notes","dnaMarkers"].includes(key) ? css.long : ""}>
                        <dt>{key === "isLiving" ? t("status") : t(labels[key])}{references(key)}</dt>
                        <dd>{displayValue(key)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </>
            )}
            {tab === "places" && canEdit && editing && (
              <details className={s.divider}>
                <summary>{t("createPlaceTitle")}</summary>
                <form onSubmit={addRecord(`/places?projectId=${id}`, {}, places.reload)} className="mt-4">
                  <fieldset className={s.fields} disabled={busy}>
                    {textField(t("placeNameLabel"),"name",true)}
                    <label className={s.field}>{t("placeTypeLabel")}
                      <select name="placeType" defaultValue="CITY">
                        <Options values={zh ? {PROVINCE:"省",CITY:"府市",COUNTY:"州县",TOWN:"乡镇",VILLAGE:"村庄"} : {PROVINCE:"Province",CITY:"City",COUNTY:"County",TOWN:"Town",VILLAGE:"Village"}}/>
                      </select>
                    </label>
                    {textField(t("historicalNameLabel"),"historicalName")}
                    {textField(t("currentNameLabel"),"currentName")}
                    <label className={s.field}>{t("latLabel")}<input type="number" name="latitude" step="any" min={-90} max={90}/></label>
                    <label className={s.field}>{t("lngLabel")}<input type="number" name="longitude" step="any" min={-180} max={180}/></label>
                    {submit(t("createPlaceTitle"))}
                  </fieldset>
                </form>
              </details>
            )}
            {tab === "dna" && (
              <div className={s.divider}>
                <h3><Dna size={18}/>{zh ? "相同标记线索" : "Shared markers"}</h3>
                <p className={s.subtle}>{zh ? "分值仅供检索，不代表亲缘概率。" : "Scores help rank records and do not indicate a probability of kinship."}</p>
                {matches.failed ? <LoadError retry={matches.reload}/> : !matches.data ? <p>{t("loading")}</p> :
                 records(matches.data.map(match => (
                  <li key={match.person.id}>
                    <div className={s.row}>
                      <strong>{fullName(match.person) || t("unknown")}</strong>
                      <span className={s.badge}>{match.score} {zh ? "分" : "points"}</span>
                    </div>
                    <p>Y-DNA {match.person.patrilinealDna || "—"} · mtDNA {match.person.matrilinealDna || "—"}</p>
                    <p className={s.subtle}>{match.reasons.map(reason => zh ? reason.replace("Patrilineal Y-DNA haplogroup match","父系单倍群相同").replace("Matrilineal mtDNA haplogroup match","母系单倍群相同").replace("DNA STR Markers match:", "STR 位点相符").replace("matching loci","") : reason).join(" · ")}</p>
                  </li>
                 )), t("noDnaMatches"))}
              </div>
            )}

            {tab === "career" && (
              <>
                <h2>{t("tabCareer")}</h2>
                {records(person.occupations?.map(item => (
                  <li key={item.id} className={s.row}>
                    <div><strong>{item.title}</strong><p className={s.subtle}>{careerTypes[item.type] || item.type} · {item.startDate || "?"} – {item.endDate || "?"}</p></div>
                    {remove(`/office-occupations/${item.id}`)}
                  </li>
                )),t("noCareers"))}
                {canEdit && (
                  <form onSubmit={addRecord("/office-occupations",subject)} className="mt-3">
                    <fieldset disabled={busy} className={s.fields}>
                      {textField(t("careerTitle"),"title",true)}
                      <label className={s.field}>{t("careerType")}<select name="type"><Options values={careerTypes}/></select></label>
                      {textField(t("startDate"),"startDate")}
                      {textField(t("endDate"),"endDate")}
                      {submit(t("addCareer"))}
                    </fieldset>
                  </form>
                )}
                <h2 className={s.divider}>{t("tabEducation")}</h2>
                {records(person.statusRecords?.map(item => (
                  <li key={item.id} className={s.row}>
                    <div><strong>{item.statusValue}</strong><p className={s.subtle}>{statusTypes[item.statusType] || item.statusType} · {item.date || "?"}</p></div>
                    {remove(`/status-records/${item.id}`)}
                  </li>
                )),t("noStatusRecords"))}
                {canEdit && (
                  <form onSubmit={addRecord("/status-records",subject)} className="mt-3">
                    <fieldset disabled={busy} className={s.fields}>
                      <label className={s.field}>{t("statusType")}<select name="statusType"><Options values={statusTypes}/></select></label>
                      {textField(t("statusValue"),"statusValue",true)}
                      {textField(t("statusDate"),"date")}
                      <div className="self-end">{submit(t("addStatusRecord"))}</div>
                    </fieldset>
                  </form>
                )}
                <h2 className={s.divider}>{t("tabSocial")}</h2>
                {records(person.socialAssociations?.map(item => {
                  const other = people.data?.find(p => p.id === (item.fromId === personId ? item.toId : item.fromId));
                  return (
                    <li className={s.row} key={item.id}>
                      <div>
                        {other ? <Link href={`${projectPath}/persons/${other.id}`} className={s.link}>{fullName(other) || t("unknown")} <ArrowUpRight size={15}/></Link> : t("unknown")}
                        <p className={s.subtle}>{socialTypes[item.relationType] || item.relationType}　{item.notes}</p>
                      </div>
                      {remove(`/social-associations/${item.id}`)}
                    </li>
                  );
                }),t("noSocials"))}
                {canEdit && (
                  <form onSubmit={addRecord("/social-associations",{projectId:id, fromId:personId})} className="mt-3">
                    <fieldset className={s.fields} disabled={busy}>
                      <label className={s.field}>{t("socialType")}<select name="relationType" defaultValue="FRIEND"><Options values={socialTypes}/></select></label>
                      {picker("toId")}
                      {textField(t("socialNotes"),"notes")}
                      <div className="self-end">{people.data && submit(t("addSocial"))}</div>
                    </fieldset>
                  </form>
                )}
              </>
            )}
            {tab === "custom" && (
              <>
                <h2>{t("tabCustom")}</h2>
                {records(person.customFields?.map(item => (
                  <li key={item.id} className={s.row}>
                    <div><strong>{item.fieldName}</strong><p>{item.fieldValue}</p></div>
                    {remove(`/custom-fields/${item.id}`)}
                  </li>
                )),t("noCustomFields"))}
                {canEdit && (
                  <form onSubmit={addRecord("/custom-fields",{entityType:"PERSON",entityId:personId,fieldType:"STRING"})} className="mt-3">
                    <fieldset className={s.fields} disabled={busy}>
                      {textField(t("fieldName"),"fieldName",true)}
                      {textField(t("fieldValue"),"fieldValue",true)}
                      {submit(t("addCustomField"))}
                    </fieldset>
                  </form>
                )}
              </>
            )}
          </section>

          <section className={s.card}>
            <div className={s.row}>
              <h2><BookOpen size={20}/>{zh ? "文献考证" : "Citations"} {citations.data && <span className={s.badge}>{citations.data.length}</span>}</h2>
              {canEdit && <button className={s.secondary} disabled={busy} onClick={() => setAddingCitation(!addingCitation)}>
                {!addingCitation && <Plus size={15}/>}{addingCitation ? t("cancel") : t("addCitation")}
              </button>}
            </div>
            {sources.failed && <LoadError retry={sources.reload}/>}
            {canEdit && addingCitation && !sources.failed && (!sources.data ? <p>{t("loading")}</p> : !sources.data.length ?
              <Link className={s.link} onNavigate={protect} href={`${projectPath}?tab=sources`}>{zh ? "请先到文献资料库登记来源" : "Register a source in the project first"}<ArrowUpRight size={15}/></Link> : (
              <form className={s.divider} onSubmit={addRecord("/claims",{subjectType:"PERSON",subjectId:personId},citations.reload)}>
                <fieldset disabled={busy} className={s.fields}>
                  <label className={s.field}>{t("fieldSupported")}
                    <select name="predicate" defaultValue="birthDate">
                      {Object.entries(labels).filter(([key]) => !(key in fields.dna)).map(([key,label]) => <option key={key} value={key}>{t(label)}</option>)}
                    </select>
                  </label>
                  <label className={s.field}>{t("reliabilityLabel")}
                    <select name="confidence">
                      <option value={0.9}>{zh ? "高" : "High"}</option>
                      <option value={0.6}>{zh ? "中" : "Medium"}</option>
                      <option value={0.3}>{zh ? "低" : "Low"}</option>
                    </select>
                  </label>
                  <label className={`${s.field} col-span-full`}>{t("sourceTitleLabel")}
                    <select name="sourceId" required>
                      {sources.data.map(src => <option key={src.id} value={src.id}>{[src.title,src.dynasty,src.volume].filter(Boolean).join(" · ")}</option>)}
                    </select>
                  </label>
                  <label className={`${s.field} col-span-full`}>{t("quoteLabel")}<textarea rows={3} name="quote"/></label>
                  <label className={`${s.field} col-span-full`}>{t("interpretationLabel")}<textarea rows={2} name="interpretation"/></label>
                  {submit()}
                </fieldset>
              </form>
            ))}
            {citations.failed ? <LoadError retry={citations.reload}/> : !citations.data ? <p>{t("loading")}</p> :
              records(citations.data.map((item,i) => {
                const source = sources.data?.find(src => src.id === item.sourceId);
                const confidence = item.confidence >= .8 ? (zh ? "高" : "High") : item.confidence >= .5 ? (zh ? "中" : "Medium") : (zh ? "低" : "Low");
                return (
                  <li key={item.id} className={css.citation} id={`citation-${item.id}`}>
                    <div className={s.row}>
                      <strong>[{i+1}] {labels[item.predicate] ? t(labels[item.predicate]) : item.predicate}　{source?.title || t("unknown")}</strong>
                      <span className={s.badge}>{t("reliabilityLabel")} · {confidence}</span>
                    </div>
                    {item.quote && <blockquote>{item.quote}</blockquote>}
                    {item.interpretation && <p className="whitespace-pre-wrap">{item.interpretation}</p>}
                    <div className={s.row}><span className={s.subtle}>{[source?.dynasty,source?.author,source?.volume,source?.page].filter(Boolean).join(" · ")}</span>{remove(`/claims/${item.id}`,citations.reload)}</div>
                  </li>
                );
              }), zh ? "暂无文献记录。" : "No sources cited yet.")}
          </section>
        </div>

        <aside className={`${s.card} ${css.side}`}>
          <div className={s.row}>
            <h2><UsersRound size={19}/>{zh ? "亲属" : "Relatives"} {relatives.data && <span className={s.badge}>{relatives.data.length}</span>}</h2>
            {canEdit && <button className={s.link} disabled={busy} onClick={() => setAddingRelation(!addingRelation)}>{!addingRelation && <Plus size={15}/>}{addingRelation ? t("cancel") : t("addRelation")}</button>}
          </div>
          {canEdit && addingRelation && (
            <form onSubmit={addRecord("/kinship-relation", {projectId:id, fromPersonId:personId, status:"CONFIRMED"}, relatives.reload)} className={s.divider}>
              <fieldset className="grid gap-3" disabled={busy}>
                <label className={s.field}>{t("relationTypeLabel")}
                  <select name="relationType">
                    <option value="BIOLOGICAL_CHILD_OF">{t("relationChildOf")}</option>
                    <option value="BIOLOGICAL_FATHER_OF">{t("relationFatherOf")}</option>
                    <option value="BIOLOGICAL_MOTHER_OF">{t("relationMotherOf")}</option>
                    <option value="SPOUSE_OF">{t("relationSpouseOf")}</option>
                    <option value="SIBLING_OF">{zh ? "兄弟姐妹" : "Sibling"}</option>
                    <option value="ADOPTIVE_FATHER_OF">{zh ? "此人是对方的养父" : "This person is the adoptive father"}</option>
                    <option value="ADOPTIVE_MOTHER_OF">{zh ? "此人是对方的养母" : "This person is the adoptive mother"}</option>
                    <option value="ADOPTED_OUT_TO">{t("relationAdoptedTo")}</option>
                  </select>
                </label>
                {picker("toPersonId")}
                {people.data && submit(t("saveRelation"))}
              </fieldset>
            </form>
          )}
          {relatives.failed ? <LoadError retry={relatives.reload}/> : !relatives.data ? <p>{t("loading")}</p> :
           records(relatives.data.map(item => {
             const from = item.fromPersonId === personId;
             const other = from ? item.toPerson : item.fromPerson;
             const label = relations[item.relationType]?.[from ? 0 : 1] || item.relationType;
             const target = from ? item.toPersonId : item.fromPersonId;
             const cross = other?.projectId && other.projectId !== id;
             return (
               <li key={item.id}>
                 <Link className={`${s.row} hover:text-[#a6442e]`} href={`/projects/${other?.projectId || id}/persons/${target}`} onNavigate={protect}>
                   <span className={s.subtle}>{label}</span>
                   <strong className="flex-1">{other && fullName(other) || t("unknown")}</strong>
                   {cross && <span className={s.badge}>{zh ? "跨谱" : "Linked"}</span>}
                   <ChevronRight size={16}/>
                 </Link>
                 <div className={s.row}>
                   <span className={s.subtle}>{item.status === "CONFIRMED" ? (zh ? "已确认" : "Confirmed") : item.status}</span>
                   {!cross && item.projectId === id && remove(`/kinship-relation/${item.id}`,relatives.reload)}
                 </div>
               </li>
             );
           }),t("noRelations"))}
        </aside>
      </div>
      {feedback}
    </div>
  );
}
