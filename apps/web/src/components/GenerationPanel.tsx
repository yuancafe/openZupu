"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, BookOpen, ListChecks, Save, Search } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useLanguage } from "@/components/LanguageContext";

type Generation = { id: string; generationNumber: number; character: string; poem?: string | null };
type Person = {
  id: string;
  surname?: string | null;
  givenName?: string | null;
  generationNumber?: number | null;
  generationCharacter?: string | null;
};
type Relation = { fromPersonId: string; toPersonId: string; relationType: string };
type Props = {
  projectId: string;
  persons: Person[];
  relations: Relation[];
  generations: Generation[];
  canEdit: boolean;
  onSaved: (rows: Generation[]) => void;
};

function scan({ persons, relations, generations }: Props, zh: boolean) {
  const issues: { person: Person; message: string; warning: boolean }[] = [];
  const name = (p: Person) => [p.surname, p.givenName].filter(Boolean).join(zh ? "" : " ") || (zh ? "未具名" : "Unnamed");
  const rules = new Map(generations.map(g => [g.generationNumber, g.character]));
  const people = new Map(persons.map(p => [p.id, p]));
  const families = new Map<string, Set<Person>>();
  let compared = 0;
  let pairs = 0;
  let groups = 0;
  for (const person of persons) {
    if (person.generationNumber == null) continue;
    const expected = rules.get(person.generationNumber);
    if (!expected || !(person.generationCharacter || person.givenName)) continue;
    compared++;
    if (person.generationCharacter && person.generationCharacter !== expected) {
      issues.push({ person, warning: false, message: zh
        ? `${name(person)}（第 ${person.generationNumber} 世）登记的辈字为「${person.generationCharacter}」，字辈诗中为「${expected}」。`
        : `${name(person)} (generation ${person.generationNumber}) has “${person.generationCharacter}” on record. The poem gives “${expected}”.` });
    }
    if (person.givenName && !person.givenName.includes(expected)) {
      issues.push({ person, warning: true, message: zh
        ? `${name(person)}的名字未含「${expected}」。请核对是否按字辈取名。`
        : `${name(person)}’s given name omits “${expected}”. Check if the naming rule applies.` });
    }
  }
  for (const r of relations) {
    if (!/^BIOLOGICAL_(FATHER|MOTHER|PARENT|CHILD)_OF$/.test(r.relationType)) continue;
    const inverse = r.relationType === "BIOLOGICAL_CHILD_OF";
    const parent = people.get(inverse ? r.toPersonId : r.fromPersonId);
    const child = people.get(inverse ? r.fromPersonId : r.toPersonId);
    if (!parent || !child) continue;
    const siblings = families.get(parent.id) ?? new Set<Person>();
    if (siblings.has(child)) continue;
    siblings.add(child);
    families.set(parent.id, siblings);
    if (child.generationNumber == null || parent.generationNumber == null) continue;
    pairs++;
    if (child.generationNumber !== parent.generationNumber + 1) {
      issues.push({ person: child, warning: false, message: zh
        ? `${name(parent)}（第 ${parent.generationNumber} 世）与子女 ${name(child)}（第 ${child.generationNumber} 世）的世次不连续，请核对亲子关系与世次。`
        : `${name(parent)} (generation ${parent.generationNumber}) and child ${name(child)} (generation ${child.generationNumber}) are not in consecutive generations.` });
    }
  }
  const seen = new Set<string>();
  for (const children of families.values()) {
    const group = [...children];
    const key = JSON.stringify(group.map(c => c.id).sort());
    if (group.length < 2 || seen.has(key)) continue;
    seen.add(key);
    for (const field of ["generationNumber", "generationCharacter"] as const) {
      const known = group.filter(c => c[field] != null && c[field] !== "");
      if (known.length < 2) continue;
      groups++;
      if (new Set(known.map(c => c[field])).size < 2) continue;
      const warning = field === "generationCharacter";
      const detail = known.map(c => `${name(c)} (${c[field]})`).join(zh ? "、" : ", ");
      issues.push({ person: known[0], warning, message: zh
        ? `同一家庭的子女${warning ? "辈字" : "世次"}不一致。请核对 ${detail}。`
        : `Siblings have different ${warning ? "generation characters" : "generation numbers"}. Review ${detail}.` });
    }
  }
  return { issues, compared, pairs, groups };
}

export default function GenerationPanel(props: Props) {
  const { projectId, generations, canEdit, onSaved, persons } = props;
  const zh = useLanguage().language === "zh";
  const ordered = [...generations].sort((a, b) => a.generationNumber - b.generationNumber);
  const [draft, setDraft] = useState<string | null>(null);
  const [offset, setOffset] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"saved" | "error" | null>(null);
  const [checked, setChecked] = useState(false);
  const current = ordered[0]?.poem || ordered.map(g => g.character).join(" ");
  const first = ordered[0]?.generationNumber ?? 1;
  const poem = draft ?? current;
  const start = offset ?? String(first);
  const startGeneration = Number(start);
  const chars = Array.from(poem.replace(/[\s\p{P}]/gu, ""));
  const valid = chars.length > 0 && chars.length <= 512 && chars.every(c => /^[\p{L}\p{N}]$/u.test(c))
    && Number.isInteger(startGeneration) && startGeneration >= 1 && startGeneration <= 100000;
  const changed = poem !== current || startGeneration !== first;
  const result = checked ? scan(props, zh) : null;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || !changed || saving || !valid) return;
    if (ordered.length && !window.confirm(zh
      ? `将替换现有的 ${ordered.length} 条字辈记录及其备注。人物档案将保留原样，确定继续吗？`
      : `Replace all ${ordered.length} generation records and their notes? Person records will stay unchanged.`)) return;
    setSaving(true);
    setStatus(null);
    try {
      const response = await apiFetch("/generations/replace-poem", {
        method: "POST", body: JSON.stringify({ projectId, poem, startGeneration }),
      });
      if (!response.ok) throw new Error();
      const rows: Generation[] = await response.json();
      if (!Array.isArray(rows) || rows.length !== chars.length) throw new Error();
      onSaved(rows);
      setDraft(null);
      setOffset(null);
      setChecked(false);
      setStatus("saved");
    } catch {
      setStatus("error");
    } finally {
      setSaving(false);
    }
  }

  const card = "rounded-2xl border border-[#dedfd5] bg-white p-5 sm:p-6";
  const input = "mt-2 w-full rounded-lg border border-[#c8d2ca] bg-[#fcfbf7] px-3 py-2.5 text-base focus:outline-2 focus:outline-[#174c40]";
  return (
    <div className="space-y-5 text-sm text-[#364c42]">
      <section className={card}>
        <h3 className="flex items-center gap-2 font-serif text-xl font-semibold text-[#174c40]">
          <BookOpen size={20} />{zh ? "字辈诗" : "Generation poem"}
        </h3>
        <p className="mt-2 text-[#60736b]">{zh ? "每个字对应一代。按家谱中的顺序，从起始世次依次排列。" : "Each character represents one generation, starting with the number shown below."}</p>
        {canEdit && (
          <form onSubmit={save} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
              <label>{zh ? "字辈原文，可用空格或标点分隔" : "Characters, optionally separated by spaces or punctuation"}
                <textarea rows={2} maxLength={4096} className={input + " font-serif tracking-widest"} value={poem} disabled={saving}
                  placeholder={zh ? "守 浩 绍 中 德 承 先 启 后 贤" : "e.g. 守 浩 绍 中 德"}
                  onChange={e => { setDraft(e.target.value); setStatus(null); }} />
              </label>
              <label>{zh ? "起始世次" : "First generation"}
                <input className={input} type="number" min={1} max={100000} required disabled={saving} value={start}
                  onChange={e => { setOffset(e.target.value); setStatus(null); }} />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className="primary disabled:opacity-50" disabled={!valid || saving || !changed}>
                <Save size={16} />{saving ? (zh ? "正在保存" : "Saving") : (zh ? "保存字辈" : "Save poem")}
              </button>
              <span role="status">
                {status === "error" ? (zh ? "保存未确认，请刷新后核对。" : "Save unconfirmed. Reload to check.")
                  : status === "saved" ? (zh ? "字辈已保存" : "Poem saved")
                  : changed && !valid ? (zh ? "请输入 1 至 512 个辈字和有效的起始世次。" : "Enter 1–512 characters and a valid starting number.")
                  : changed ? (zh ? `将排为第 ${startGeneration} 至 ${startGeneration + chars.length - 1} 世` : `Preview · generations ${startGeneration}–${startGeneration + chars.length - 1}`)
                  : null}
              </span>
            </div>
          </form>
        )}
        {ordered.length ? (
          <div className="mt-5 grid max-h-80 grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2 overflow-auto border-t border-[#e8e8df] pt-5">
            {ordered.map(g => (
              <div key={g.id} className="rounded-lg border border-[#e6e0d4] bg-[#fbf8ef] p-2.5 text-center">
                <span className="text-xs text-[#786548]">{zh ? `第 ${g.generationNumber} 世` : `Gen. ${g.generationNumber}`}</span>
                <span className="mt-1 block break-all font-serif text-2xl text-[#174c40]">{g.character}</span>
              </div>
            ))}
          </div>
        ) : <p className="mt-5 rounded-lg bg-[#faf8f1] p-4">{zh ? "尚未登记字辈诗，可先核对亲子与同胞的世次。" : "No poem yet. You can still check relatives’ generation numbers."}</p>}
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 font-serif text-xl font-semibold text-[#174c40]"><ListChecks size={21} />{zh ? "世次与辈字校验" : "Check generations"}</h3>
          <button type="button" className="secondary disabled:opacity-50" disabled={!persons.length || saving} onClick={() => setChecked(true)}>
            <Search size={16} />{zh ? "按已保存记录校验" : "Check saved records"}
          </button>
        </div>
        <div role="status" className="mt-4 leading-6">
          {!persons.length ? (zh ? "添加人物后可开始校验。" : "Add a person to run checks.")
            : !result ? (zh ? "尚未校验。将核对辈字、姓名和亲属间的世次。" : "No check run yet. Compare names, generation characters and relatives.")
            : !(result.compared + result.pairs + result.groups) ? (zh ? "现有资料不足以核对，请补充人物世次、亲属关系或字辈诗。" : "Insufficient data. Add generation numbers, relatives or a poem.")
            : <>
              <p>{zh ? `按字辈诗核对 ${result.compared} 人，核对亲子关系 ${result.pairs} 对，同胞比对 ${result.groups} 项。` : `Compared ${result.compared} people to the poem, ${result.pairs} parent–child pairs and ${result.groups} sibling criteria.`}</p>
              <p className="font-semibold">{result.issues.length ? (zh ? `有 ${result.issues.length} 处需要复核` : `${result.issues.length} items to review`) : (zh ? "已核对的记录中未发现异常。" : "No inconsistencies found in the records checked.")}</p>
            </>}
        </div>
        {result && result.issues.length > 0 && (
          <ul className="mt-4 max-h-96 divide-y divide-[#e7e5dc] overflow-auto border-t border-[#e7e5dc]">
            {result.issues.map(({ person, message, warning }, i) => (
              <li key={i} className="flex flex-wrap items-start gap-3 py-4">
                <span className={warning ? "text-[#8a6023]" : "text-[#a24531]"}>{warning ? (zh ? "提示" : "Note") : (zh ? "待核" : "Review")}</span>
                <p className="min-w-0 flex-1 break-words">{message}</p>
                <Link prefetch={false} className="flex items-center gap-1 text-[#174c40] underline underline-offset-4" href={`/projects/${projectId}/persons/${person.id}`}>
                  {zh ? "看档案" : "Profile"}<ArrowUpRight size={15} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
