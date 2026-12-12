"use client";
import { useRef, useEffect, useState, use, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { apiFetch, readUser } from "@/lib/api";
import { useLanguage } from "@/components/LanguageContext";
import MigrationMap from "@/components/MigrationMap";

import { ArrowLeft, UsersRound, Network, ChartColumn, History, MapPinned, BookOpen, ScrollText, UserRoundCog, ArrowDownUp, Plus, Download, Upload, Printer, ShieldCheck, FileText } from "lucide-react";
import GenerationPanel from "@/components/GenerationPanel";
import { Statistics, Timeline } from "@/components/Insights";
import Roster from "@/components/Roster";

import Image from "next/image";
import type { Person, Relation, Source } from "./persons/[personId]/profile";

type CatalogueEntry = Source & { sourceType: string; year?: string; url?: string; notes?: string };
type Member = { id: string; userId:string; role:string; user?:{username:string;email?:string} };
type Line = {person:Person; generation:number; relationPath:string};
type Sequence = {id:string; generationNumber:number; character:string; poem?:string | null};

function ProjectDetailsContent({ params }: { params: Promise<{ id: string }> }) {
  const unwrappedParams = use(params);
  const { t, language } = useLanguage();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const [project, setProject] = useState<{id:string;name:string;description?:string;ownerId:string}|null>(null);
  const [persons, setPersons] = useState<Person[]>([]);
  const [relations, setRelations] = useState<Relation[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [currentUser, setCurrentUser] = useState<ReturnType<typeof readUser>>(null);

  const zh = language === "zh";
  const tabs = [
    ["list","族人名册","People",UsersRound], ["tree","世系图","Tree",Network],
    ["stats","统计","Statistics",ChartColumn], ["migration","年表","Timeline",History],
    ["map","迁徙地图","Map",MapPinned], ["sources","文献","Sources",BookOpen],
    ["generations","字辈","Generations",ScrollText], ["members","协作者","Members",UserRoundCog],
    ["tools","导入导出","Data",ArrowDownUp],
  ] as const;
  const tab = searchParams.get("tab");
  const activeTab = tabs.find(([key]) => key === tab)?.[0] ?? "list";
  const [loadFailed, setLoadFailed] = useState(false);
  const [failure, setFailure] = useState("");
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  const nav = useRef<HTMLElement>(null);
  const fetchProjectData = () => setRevision(n => n + 1);
  const { id } = unwrappedParams;
  const requestedRoot = searchParams.get("root");
  useEffect(() => {
    const selected = nav.current?.querySelector('[aria-current]');
    if (selected && nav.current) {
      const { left, right } = selected.getBoundingClientRect();
      const bounds = nav.current.getBoundingClientRect();
      if (left < bounds.left || right > bounds.right) nav.current.scrollLeft += left - bounds.left - 20;
    }
  }, [activeTab, project]);
  const showTree = (root: string) => {
    if (activeTab === "list") setTreeSubTab("descendant");
    setSelectedBranchId("");
    setExpandedNodes({});
    router.push(pathname + "?tab=tree&root=" + encodeURIComponent(root), {scroll:false});
  };

  // Tree Tab Substate: 'descendant', 'ancestry', 'table'
  const [treeSubTab, setTreeSubTab] = useState("descendant");
  const rootPersonId = persons.find(p => p.id === requestedRoot)?.id ?? persons[0]?.id ?? "";
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});

  // Add Member form state
  const [newMemberUsername, setNewMemberUsername] = useState("");
  const [newMemberRole, setNewMemberRole] = useState("EDITOR");
  const [isAddingMember, setIsAddingMember] = useState(false);

  // Person form state
  const [isCreatingPerson, setIsCreatingPerson] = useState(false);
  const [newGivenName, setNewGivenName] = useState("");
  const [newSurname, setNewSurname] = useState("");
  const [newGender, setNewGender] = useState("UNKNOWN");
  const [newBirthDate, setNewBirthDate] = useState("");
  const [newDeathDate, setNewDeathDate] = useState("");
  const [newIsLiving, setNewIsLiving] = useState(true);

  // GEDCOM Import State
  const [gedcomFile, setGedcomFile] = useState<File | null>(null);
  const [importStatus, setImportStatus] = useState({ text: "", isError: false, loading: false });

  // V1.5 Traditional Chinese Pedigree settings
  const [minGen, setMinGen] = useState<number>(1);
  const [maxGen, setMaxGen] = useState<number>(10);
  const [selectedBranchId, setSelectedBranchId] = useState<string>("");
  const [excludeLiving, setExcludeLiving] = useState<boolean>(false);

  // V1.7 Sources Tab State
  const [sources, setSources] = useState<CatalogueEntry[]>([]);
  const [isCreatingSource, setIsCreatingSource] = useState(false);
  const [newSourceTitle, setNewSourceTitle] = useState("");
  const [newSourceType, setNewSourceType] = useState("BOOK");
  const [newSourceAuthor, setNewSourceAuthor] = useState("");
  const [newSourceCompiler, setNewSourceCompiler] = useState("");
  const [newSourceYear, setNewSourceYear] = useState("");
  const [newSourceDynasty, setNewSourceDynasty] = useState("");
  const [newSourceVolume, setNewSourceVolume] = useState("");
  const [newSourcePage, setNewSourcePage] = useState("");
  const [newSourceUrl, setNewSourceUrl] = useState("");
  const [newSourceNotes, setNewSourceNotes] = useState("");

  // V1.8 & V1.9 states
  const [generations, setGenerations] = useState<Sequence[]>([]);
  const [branches, setBranches] = useState<{id:string;name:string}[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const load = async (path: string) => {
      const res = await apiFetch(path, {signal: controller.signal});
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    };
    const query = "?projectId=" + id;
    Promise.all([
      load("/projects/" + id), load("/persons" + query), load("/kinship-relation" + query),
      load("/projects/" + id + "/members"), load("/sources" + query),
      load("/generations" + query), load("/branches" + query),
    ]).then(([book, people, links, collaborators, references, sequence, branches]) => {
      if (controller.signal.aborted) return;
      if (!book?.id || ![people,links,collaborators,references,sequence,branches].every(Array.isArray)) throw new Error();
      setProject(book);
      setPersons(people);
      setRelations(links);
      setMembers(collaborators);
      setSources(references);
      setGenerations(sequence);
      setBranches(branches);
      setCurrentUser(readUser());
      setLoadFailed(false);
    }).catch(() => { if (!controller.signal.aborted) setLoadFailed(true); });
    return () => controller.abort();
  }, [id, revision]);

  const handleCreatePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      setFailure("");
      if (!newGivenName.trim()) throw new Error();
      const response = await apiFetch("/persons", {
        method: "POST",
        body: JSON.stringify({
          projectId: unwrappedParams.id,
          givenName: newGivenName.trim(),
          surname: newSurname.trim(),
          sex: newGender,
          birthDate: newBirthDate || null,
          deathDate: newIsLiving ? null : newDeathDate || null,
          isLiving: newIsLiving,
          privacyLevel: "Private",
        }),
      });
      if (!response.ok) throw new Error();
      setIsCreatingPerson(false);
      setNewGivenName("");
      setNewSurname("");
      setNewGender("UNKNOWN");
      setNewBirthDate("");
      setNewDeathDate("");
      setNewIsLiving(true);
      fetchProjectData();
    } catch {
      setFailure(zh ? "未能保存。请检查姓名、日期和权限，填写的内容已保留。" : "Check name, dates and permissions. Your draft was kept.");
    } finally { setSaving(false); }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch(`/projects/${unwrappedParams.id}/members`, {
        method: "POST",
        body: JSON.stringify({
          username: newMemberUsername,
          role: newMemberRole,
        }),
      });
      if (res.ok) {
        setIsAddingMember(false);
        setNewMemberUsername("");
        setNewMemberRole("EDITOR");
        fetchProjectData();
      } else {
        const error = await res.json();
        alert(error.message || "Failed to add member");
      }
    } catch {
      setFailure(zh ? "未能更新协作者，请重试。" : "Could not update members. Please retry.");
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!confirm(t("removeMemberConfirm"))) return;
    try {
      const res = await apiFetch(`/projects/${unwrappedParams.id}/members/${memberId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        fetchProjectData();
      } else {
        const error = await res.json();
        alert(error.message || "Failed to remove member");
      }
    } catch {
      setFailure(zh ? "未能更新协作者，请重试。" : "Could not update members. Please retry.");
    }
  };

  const handleRoleChange = async (memberId: string, role: string) => {
    try {
      const res = await apiFetch(`/projects/${unwrappedParams.id}/members/${memberId}`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      if (res.ok) {
        fetchProjectData();
      } else {
        const error = await res.json();
        alert(error.message || "Failed to update role");
      }
    } catch {
      setFailure(zh ? "未能更新协作者，请重试。" : "Could not update members. Please retry.");
    }
  };

  // --- GEDCOM / GraphML / JSON & CSV Tools ---
  const handleGedcomImport = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!gedcomFile || importStatus.loading || !canEdit) return;
    const form = e.currentTarget;
    const json = gedcomFile.name.toLowerCase().endsWith(".json");
    if (json && !confirm(zh ? "合并本项目的 JSON 备份？相同 ID 的记录将按备份恢复。" : "Merge this backup? Matching records will be restored.")) return;
    setImportStatus({ text: t("importing"), isError:false, loading:true });
    try {
      if (gedcomFile.size > 5 * 1024 * 1024) throw new Error();
      const content = await gedcomFile.text();
      const data = json ? JSON.parse(content) : {data: content};
      if (json && !Array.isArray(data.persons)) throw new Error();
      const response = await apiFetch("/projects/" + id + (json ? "/export/import-json" : "/gedcom/import"), {
        method:"POST", body: JSON.stringify(data)
      });
      if (!response.ok) throw new Error();
      setGedcomFile(null);
      form.reset();
      setImportStatus({ text:t("success"), isError:false, loading:false });
      fetchProjectData();
    } catch {
      setImportStatus({ text:zh ? "导入失败，请检查文件格式、大小及记录归属。" : "Import failed. Check format, size and record ownership.",isError:true,loading:false });
    }
  };

  const download = async (path: string, ext: string) => {
    setFailure("");
    try {
      const res = await apiFetch("/projects/" + id + "/" + path);
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = project?.name + "." + ext;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch {
      setFailure(zh ? "下载失败，请稍后重试。" : "Download failed. Please retry.");
    }
  };

  const handleCreateSource = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setFailure("");
      setSaving(true);
      const res = await apiFetch("/sources", {
        method: "POST",
        body: JSON.stringify({
          projectId: unwrappedParams.id,
          sourceType: newSourceType,
          title: newSourceTitle,
          author: newSourceAuthor,
          compiler: newSourceCompiler,
          year: newSourceYear,
          dynasty: newSourceDynasty,
          volume: newSourceVolume,
          page: newSourcePage,
          url: newSourceUrl,
          notes: newSourceNotes,
        }),
      });
      if (!res.ok) throw new Error();
      if (res.ok) {
        setIsCreatingSource(false);
        setNewSourceTitle("");
        setNewSourceAuthor("");
        setNewSourceCompiler("");
        setNewSourceYear("");
        setNewSourceDynasty("");
        setNewSourceVolume("");
        setNewSourcePage("");
        setNewSourceUrl("");
        setNewSourceNotes("");
        fetchProjectData();
      }
    } catch {
      setFailure(zh ? "文献未保存，请检查内容并重试。" : "Could not save source. Please retry.");
    } finally { setSaving(false); }
  };

  if (loadFailed) return <div role="alert" className="notice">
    <Link href="/">{zh ? "返回谱书馆" : "Library"}</Link>
    {zh ? "无法载入完整谱书，请检查网络及访问权限。" : "Could not load all records. Check access and connectivity."}
    <button className="secondary" onClick={fetchProjectData}>{zh ? "重试" : "Retry"}</button>
  </div>;
  if (!project || project.id !== id) return <div role="status" className="notice">{t("loading")}</div>;

  const currentUserRoleInProject = members.find(m => m.userId === currentUser?.id)?.role;
  const isOwner = project.ownerId === currentUser?.id || currentUser?.role === "ADMIN" || currentUserRoleInProject === "OWNER";
  const canEdit = isOwner || ["EDITOR","ADMIN"].includes(currentUserRoleInProject ?? "");

  // --- Kinship Computations ---
  const byId = new Map(persons.map(p => [p.id,p]));
  const parents = new Map<string,Map<string,string>>();
  const childrenById = new Map<string,Set<string>>();
  const spousesById = new Map<string,Set<string>>();
  const add = (items: Map<string,Set<string>>, from:string, to:string) => {
    if (!items.has(from)) items.set(from,new Set());
    items.get(from)!.add(to);
  };
  for (const {fromPersonId: from, toPersonId: to, relationType: type} of relations) {
    if (!byId.has(from) || !byId.has(to)) continue;
    if (type === "SPOUSE_OF") {
      add(spousesById,from,to);
      add(spousesById,to,from);
    } else if (["BIOLOGICAL_FATHER_OF","BIOLOGICAL_MOTHER_OF","BIOLOGICAL_PARENT_OF","ADOPTIVE_FATHER_OF","ADOPTIVE_MOTHER_OF"].includes(type)) {
      add(childrenById,from,to);
      if (!parents.has(to)) parents.set(to,new Map());
      parents.get(to)!.set(type,from);
    }
  }
  const getParents = (personId:string) => {
    const family = parents.get(personId);
    const parent = (type:string) => byId.get(family?.get("BIOLOGICAL_"+type+"_OF") ?? family?.get("ADOPTIVE_"+type+"_OF") ?? "");
    return {father:parent("FATHER"),mother:parent("MOTHER")};
  };
  const getSpouses = (key:string) => Array.from(spousesById.get(key) ?? [], x=>byId.get(x)!);
  const getChildren = (key:string) => Array.from(childrenById.get(key) ?? [], x=>byId.get(x)!);

  // --- Ancestry Visual Card Tree ---
  const renderAncestry = (rootId: string) => {
    const self = persons.find((p) => p.id === rootId);
    if (!self) return <div className="text-slate-500">Select a valid root person.</div>;

    const { father, mother } = getParents(rootId);
    const fParents = father ? getParents(father.id) : { father: null, mother: null };
    const mParents = mother ? getParents(mother.id) : { father: null, mother: null };

    const NodeBox = ({ person, title }: { person?: Person | null; title: string }) => (
      <div className={`p-4 rounded-lg border transition-all flex flex-col items-center justify-center text-center ${
        person
          ? "bg-white border-slate-200 shadow-sm hover:border-blue-400"
          : "bg-slate-50 border-slate-200 border-dashed"
      }`}>
        <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 mb-2">{title}</span>
        {person && (
          <div className={`w-10 h-10 rounded-full overflow-hidden flex items-center justify-center bg-slate-50 border-2 mb-1.5 ${
            person.sex === "MALE" || person.sex === "Male"
              ? "border-blue-200 text-blue-700"
              : person.sex === "FEMALE" || person.sex === "Female"
              ? "border-rose-200 text-rose-700"
              : "border-slate-200 text-slate-600"
          }`}>
            {person.avatarUrl ? (
              <Image unoptimized width={40} height={40} referrerPolicy="no-referrer" src={person.avatarUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="text-sm font-bold">
                {person.surname ? person.surname[0] : (person.givenName ? person.givenName[0] : "")}
              </span>
            )}
          </div>
        )}
        {person ? (
          <Link href={`/projects/${project.id}/persons/${person.id}`} className="font-semibold text-slate-800 hover:text-blue-600 block text-sm">
            {person.surname ? `${person.surname} ` : ""}{person.givenName || "Unnamed"}
          </Link>
        ) : (
          <span className="text-slate-400 text-xs italic">Unknown</span>
        )}
        {person && (
          <span className="text-[10px] text-slate-500 mt-0.5">
            {person.birthDate ? person.birthDate.split("-")[0] : "?"} - {person.deathDate ? person.deathDate.split("-")[0] : person.isLiving ? t("living") : "?"}
          </span>
        )}
      </div>
    );

    return (
      <div className="flex flex-col items-center space-y-8 min-w-[650px] p-4">
        {/* Grandparents (Gen 2) */}
        <div className="grid grid-cols-4 gap-4 w-full max-w-4xl">
          <NodeBox person={fParents.father} title={`${t("paternalGrandfather")} (Father's Father)`} />
          <NodeBox person={fParents.mother} title={`${t("paternalGrandmother")} (Father's Mother)`} />
          <NodeBox person={mParents.father} title={`${t("maternalGrandfather")} (Mother's Father)`} />
          <NodeBox person={mParents.mother} title={`${t("maternalGrandmother")} (Mother's Mother)`} />
        </div>

        {/* Connecting Lines Gen 2 -> Gen 1 */}
        <div className="grid grid-cols-2 gap-4 w-full max-w-4xl h-4">
          <div className="border-x border-t border-slate-300 rounded-t h-full w-1/2 mx-auto"></div>
          <div className="border-x border-t border-slate-300 rounded-t h-full w-1/2 mx-auto"></div>
        </div>

        {/* Parents (Gen 1) */}
        <div className="grid grid-cols-2 gap-16 w-full max-w-2xl">
          <NodeBox person={father} title={t("father")} />
          <NodeBox person={mother} title={t("mother")} />
        </div>

        {/* Connecting Lines Gen 1 -> Self */}
        <div className="w-full max-w-2xl h-4">
          <div className="border-x border-t border-slate-300 rounded-t h-full w-1/2 mx-auto"></div>
        </div>

        {/* Root (Gen 0) */}
        <div className="w-full max-w-xs">
          <div className="p-5 rounded-lg border-2 border-blue-500 bg-blue-50/50 shadow-sm flex flex-col items-center justify-center text-center">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-blue-500 mb-2">{t("rootPersonLabel")}</span>
            <div className={`w-12 h-12 rounded-full overflow-hidden flex items-center justify-center bg-slate-50 border-2 mb-2 border-blue-300`}>
              {self.avatarUrl ? (
                <Image unoptimized width={40} height={40} referrerPolicy="no-referrer" src={self.avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-base font-bold text-blue-700">
                  {self.surname ? self.surname[0] : (self.givenName ? self.givenName[0] : "")}
                </span>
              )}
            </div>
            <Link href={`/projects/${project.id}/persons/${self.id}`} className="font-bold text-blue-900 hover:text-blue-700 block text-lg">
              {self.surname ? `${self.surname} ` : ""}{self.givenName || "Unnamed"}
            </Link>
            <span className="text-xs text-blue-700 mt-1">
              {self.birthDate ? self.birthDate : "?"} - {self.deathDate ? self.deathDate : self.isLiving ? t("living") : "?"}
            </span>
          </div>
        </div>
      </div>
    );
  };

  const toggleNode = (nodeId: string) => {
    setExpandedNodes((prev) => ({ ...prev, [nodeId]: prev[nodeId] === false }));
  };

  const renderDescendantNode = (person: Person, currentDepth = 0, ancestors = new Set<string>()): React.ReactNode => {
    if (ancestors.has(person.id) || currentDepth > 100) return null;
    const spouses = getSpouses(person.id);
    const children = getChildren(person.id);
    const isExpanded = expandedNodes[person.id] !== false;

    return (
      <div key={person.id} className="pl-4 border-l-2 border-slate-200/60 my-2 relative">
        <div className="flex items-center space-x-3 bg-white border border-slate-200/80 rounded-lg p-2.5 shadow-sm hover:border-slate-300 w-fit">
          {children.length > 0 && (
            <button
              aria-label={isExpanded ? (zh?"折叠后代":"Collapse") : (zh?"展开后代":"Expand")} aria-expanded={isExpanded} onClick={() => toggleNode(person.id)}
              className="text-slate-400 hover:text-slate-600 focus:outline-none text-xs font-bold w-4 h-4 flex items-center justify-center border border-slate-200 rounded mr-0.5"
            >
              {isExpanded ? "−" : "+"}
            </button>
          )}
          
          <div className={`w-8 h-8 rounded-full overflow-hidden flex items-center justify-center bg-slate-50 border-2 ${
            person.sex === "MALE" || person.sex === "Male"
              ? "border-blue-200 text-blue-700"
              : person.sex === "FEMALE" || person.sex === "Female"
              ? "border-rose-200 text-rose-700"
              : "border-slate-200 text-slate-600"
          }`}>
            {person.avatarUrl ? (
              <Image unoptimized width={40} height={40} referrerPolicy="no-referrer" src={person.avatarUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="text-[10px] font-bold">
                {person.surname ? person.surname[0] : (person.givenName ? person.givenName[0] : "")}
              </span>
            )}
          </div>

          <div>
            <Link href={`/projects/${project.id}/persons/${person.id}`} className="font-semibold text-slate-800 hover:text-blue-600 block text-sm">
              {person.surname ? `${person.surname} ` : ""}{person.givenName || "Unnamed"}
            </Link>
            {person.birthDate && (
              <span className="text-[10px] text-slate-400 block -mt-0.5">
                生卒: {person.birthDate.split("-")[0]} - {person.deathDate ? person.deathDate.split("-")[0] : (person.isLiving ? t("living") : "?")}
              </span>
            )}
          </div>

          {spouses.length > 0 && (
            <div className="flex items-center space-x-1 border-l border-slate-100 pl-2 ml-1 text-slate-400 text-xs">
              <span>⚭</span>
              {spouses.map((s) => (
                <Link key={s.id} href={`/projects/${project.id}/persons/${s.id}`} className="hover:text-blue-600 font-medium">
                  {s.surname || ""}{s.givenName || "Unnamed"}
                </Link>
              ))}
            </div>
          )}
        </div>

        {children.length > 0 && isExpanded && (
          <div className="mt-2 space-y-1">
            {children.map((child) => renderDescendantNode(child, currentDepth + 1, new Set(ancestors).add(person.id)))}
          </div>
        )}
      </div>
    );
  };

  const generateLineageRows = () => {
    const root = persons.find((p) => p.id === rootPersonId);
    if (!root) return [];

    const computedRows: Line[] = [];
    const queue = [{ id: root.id, gen: 1, relation: zh ? "起始人物" : "Root" }];
    const visited = new Set<string>();

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current.id)) continue;
      visited.add(current.id);

      const person = persons.find((p) => p.id === current.id);
      if (!person) continue;

      computedRows.push({
        person,
        generation: current.gen,
        relationPath: current.relation,
      });

      const spouses = getSpouses(current.id);
      for (const spouse of spouses) {
        if (!visited.has(spouse.id)) {
          computedRows.push({
            person: spouse,
            generation: current.gen,
            relationPath: `Spouse of ${person.surname || ""}${person.givenName || "Unnamed"}`,
          });
          visited.add(spouse.id);
        }
      }

      const children = getChildren(current.id);
      for (const child of children) {
        queue.push({
          id: child.id,
          gen: current.gen + 1,
          relation: `Child of ${person.surname || ""}${person.givenName || "Unnamed"}`,
        });
      }
    }

    return computedRows;
  };

  // V1.5 Traditional Chinese Pedigree Rendering Helpers
  const visible = (person?: Person): person is Person => !!person && (!excludeLiving || !person.isLiving);
  const renderVerticalTreeNode = (person: Person, currentGenNum = 1, path = new Set<string>()): React.ReactNode => {
    if (currentGenNum > Math.min(maxGen,50) || path.has(person.id)) return null;
    const nextPath = new Set(path).add(person.id);
    const children = getChildren(person.id);
    if (currentGenNum < minGen || !visible(person)) {
      return <div key={person.id}>{children.map(child => renderVerticalTreeNode(child, currentGenNum+1,nextPath))}</div>;
    }
    const spouses = getSpouses(person.id).filter(visible);
    return (
      <div key={person.id} className="flex flex-row-reverse items-center relative my-4">
        {/* Vertical Person card on the right */}
        <div className="relative z-10 bg-[#fdfbf7] border-double border-4 border-red-700/80 p-3 flex flex-col items-center justify-center min-h-[140px] w-14 rounded shadow-sm select-none hover:border-red-950 transition-colors" style={{ writingMode: "vertical-rl" }}>
          {person.avatarUrl && (
            <Image unoptimized width={40} height={40} referrerPolicy="no-referrer" src={person.avatarUrl} alt="" className="w-8 h-8 rounded-full object-cover mb-2 border border-red-200" style={{ writingMode: "horizontal-tb" }} />
          )}
          <span className="text-[9px] font-bold text-red-600 uppercase mb-1">{person.rankInSiblings || "子"}</span>
          <span className="text-sm font-bold text-slate-900 tracking-wider">
            <Link href={`/projects/${project.id}/persons/${person.id}`} className="hover:underline">
              {person.surname}{person.givenName}
            </Link>
          </span>
          <span className="text-[8px] text-slate-400 font-mono mt-1">
            {person.birthDate ? person.birthDate.split("-")[0] : ""}生
          </span>
        </div>

        {/* Spouse details stacked next to husband in traditional format */}
        {spouses.length > 0 && (
          <div className="flex flex-col gap-1 mr-1 justify-center">
            {spouses.map((s) => (
              <div key={s.id} className="bg-[#fefefc] border border-dashed border-red-400 p-2 flex flex-col items-center justify-center text-[11px] w-9 rounded" style={{ writingMode: "vertical-rl" }}>
                <span className="text-red-500 font-medium">配</span>
                <Link href={`/projects/${project.id}/persons/${s.id}`} className="font-semibold text-slate-800 hover:underline">
                  {s.surname || ""}{s.givenName || "氏"}
                </Link>
              </div>
            ))}
          </div>
        )}

        {/* Connecting horizontal line to the children group to the left */}
        {children.length > 0 && currentGenNum < maxGen && (
          <div className="w-8 h-0.5 bg-red-600/80"></div>
        )}

        {/* Children column stacked vertically on the left */}
        {children.length > 0 && currentGenNum < maxGen && (
          <div className="flex flex-col border-r-2 border-red-500/80 pr-6 relative space-y-2">
            {children.map((child) => {
              const childNode = renderVerticalTreeNode(child, currentGenNum + 1, nextPath);
              if (!childNode) return null;
              return (
                <div key={child.id} className="relative">
                  {/* Horizontal sibling branch line linking child to vertical sibling column line */}
                  <div className="absolute top-1/2 -right-6 w-6 h-0.5 bg-red-500/80 -translate-y-1/2"></div>
                  {childNode}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const getFilteredBranchPersons = () => {
    const branchRootId = selectedBranchId || rootPersonId;
    if (!branchRootId) return [];

    const branchRoot = persons.find(p => p.id === branchRootId);
    if (!branchRoot) return [];

    const result: Omit<Line, "relationPath">[] = [];
    const visited = new Set<string>();

    const traverse = (pId: string, currentGen = 1) => {
      if (currentGen > Math.min(50,maxGen) || visited.has(pId)) return;
      visited.add(pId);

      const p = persons.find(x => x.id === pId);
      if (!p) return;

      if (currentGen >= minGen && currentGen <= maxGen) {
        if (!(excludeLiving && p.isLiving)) {
          result.push({ person: p, generation: currentGen });
        }
      }

      const children = getChildren(pId);
      for (const child of children) {
        traverse(child.id, currentGen + 1);
      }
    };

    traverse(branchRootId, 1);
    return result;
  };

  const renderVerticalRegistry = () => {
    const branchPersons = getFilteredBranchPersons();
    if (branchPersons.length === 0) {
      return <div className="text-slate-400 p-12 text-center">暂无符合筛选条件的宗亲记录。</div>;
    }

    return (
      <div className="flex flex-row-reverse overflow-x-auto gap-6 p-8 bg-[#fdfaf2] border border-amber-200/40 rounded-lg min-h-[550px] font-serif shadow-inner select-none print:bg-white print:border-none print:shadow-none print:p-0">
        {branchPersons.map(({ person, generation }) => {
          const { father, mother } = getParents(person.id);
          const spouses = getSpouses(person.id).filter(visible);
          const children = getChildren(person.id).filter(visible);

          return (
            <div 
              key={person.id} 
              className="flex-none min-w-[160px] max-w-[400px] border-x-2 border-red-700/30 px-4 flex flex-col justify-between min-h-[480px] relative bg-[#fdfbf6] py-5 shadow-sm hover:shadow-md transition-shadow print:border-red-600/50 print:shadow-none print:bg-white" 
              style={{ writingMode: "vertical-rl" }}
            >
              {/* Top: Gen and Name */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 border-b border-red-100 pb-3 mb-3 w-full">
                  <span className="text-[10px] bg-red-100 text-red-800 px-2 py-0.5 rounded font-sans font-bold tracking-widest" style={{ writingMode: "horizontal-tb" }}>
                    第 {generation} 世
                  </span>
                  {person.avatarUrl && (
                    <Image unoptimized width={40} height={40} referrerPolicy="no-referrer" src={person.avatarUrl} alt="" className="w-9 h-9 rounded-full border border-red-300 object-cover mt-2" style={{ writingMode: "horizontal-tb" }} />
                  )}
                </div>
                
                <div className="text-xl font-bold text-red-900 tracking-widest mb-2">
                  {person.surname}{person.givenName}
                </div>

                {/* Courtesy / posthumous name details */}
                <div className="text-[11px] text-slate-600 space-y-1.5 mt-2 leading-relaxed">
                  {person.courtesyName && <div>字：{person.courtesyName}</div>}
                  {person.artName && <div>号：{person.artName}</div>}
                  {person.posthumousName && <div>谥：{person.posthumousName}</div>}
                  {person.rankInSiblings && <div>排行：{person.rankInSiblings}</div>}
                </div>

                {/* Relational parents */}
                <div className="text-xs text-slate-700 font-medium space-y-1.5 mt-4 leading-relaxed border-t border-red-100/50 pt-2">
                  {visible(father) && <div>父系：{father.surname}{father.givenName}</div>}
                  {visible(mother) && <div>母系：{mother.surname}{mother.givenName}</div>}
                  {spouses.length > 0 && (
                    <div>
                      配偶：
                      {spouses.map((s) => `${s.surname || ""}${s.givenName || "氏"}`).join("、")}
                    </div>
                  )}
                </div>

                {/* Life history details */}
                <div className="text-[11px] text-slate-800 leading-loose mt-4 border-t border-red-100/50 pt-3">
                  {person.biography || "生卒考证不详。"}
                  {children.length > 0 && (
                    <div className="mt-3 text-red-800/80">
                      子女：
                      {children.map((c) => `${c.surname}${c.givenName}`).join("、")}
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom footer index */}
              <div className="text-[9px] text-slate-400 font-mono self-start border-t border-slate-100 w-full pt-2 mt-4">
                ID: {person.id.substring(0, 8)}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderFanChart = (): React.ReactNode => {
    const rootPerson = persons.find(p => p.id === rootPersonId);
    if (!rootPerson) return null;

    const children = getChildren(rootPerson.id);
    
    const wedgesLevel1: {person:Person;grandchildren:Person[]}[] = [];
    let totalGrandchildren = 0;
    
    children.forEach(c => {
      const gChildren = getChildren(c.id);
      totalGrandchildren += gChildren.length > 0 ? gChildren.length : 1;
      wedgesLevel1.push({
        person: c,
        grandchildren: gChildren
      });
    });

    const totalWedges = totalGrandchildren > 0 ? totalGrandchildren : 1;
    const startAngle = -Math.PI / 2;
    const totalAngle = Math.PI * 2;

    const cx = 300;
    const cy = 300;

    let currentWedgeIndex = 0;
    const paths: React.ReactNode[] = [];

    const getWedgePath = (
      x: number, y: number,
      innerR: number, outerR: number,
      startA: number, endA: number,
      fillColor: string,
      strokeColor: string,
      label: string,
      personId: string
    ) => {
      if (endA - startA >= Math.PI * 2) endA -= 0.00001;
      const x1_in = x + innerR * Math.cos(startA);
      const y1_in = y + innerR * Math.sin(startA);
      const x2_in = x + innerR * Math.cos(endA);
      const y2_in = y + innerR * Math.sin(endA);
      
      const x1_out = x + outerR * Math.cos(startA);
      const y1_out = y + outerR * Math.sin(startA);
      const x2_out = x + outerR * Math.cos(endA);
      const y2_out = y + outerR * Math.sin(endA);

      const largeArc = endA - startA > Math.PI ? 1 : 0;

      const d = `
        M ${x1_in} ${y1_in}
        L ${x1_out} ${y1_out}
        A ${outerR} ${outerR} 0 ${largeArc} 1 ${x2_out} ${y2_out}
        L ${x2_in} ${y2_in}
        A ${innerR} ${innerR} 0 ${largeArc} 0 ${x1_in} ${y1_in}
        Z
      `;

      const midA = (startA + endA) / 2;
      const midR = (innerR + outerR) / 2;
      const tx = x + midR * Math.cos(midA);
      const ty = y + midR * Math.sin(midA);

      let rotation = (midA * 180) / Math.PI;
      if (rotation > 90 && rotation < 270) {
        rotation += 180;
      }

      return (
        <Link key={personId + "-" + startA + "-" + innerR} href={`/projects/${project.id}/persons/${personId}`} className="group cursor-pointer select-none">
          <path
            d={d}
            fill={fillColor}
            stroke={strokeColor}
            strokeWidth={1.5}
            className="transition-all duration-300 hover:opacity-90 hover:stroke-amber-600"
          />

            <text
              x={tx}
              y={ty}
              textAnchor="middle"
              dominantBaseline="middle"
              transform={`rotate(${rotation}, ${tx}, ${ty})`}
              className="text-[9px] font-bold font-serif fill-slate-900 pointer-events-none group-hover:fill-amber-900"
            >
              {label}
            </text>
        </Link>
      );
    };

    paths.push(
      <g key={rootPerson.id} className="cursor-pointer select-none">
        <circle
          cx={cx}
          cy={cy}
          r={55}
          fill="#fdfbf7"
          stroke="#b45309"
          strokeWidth={3}
          className="transition-all duration-300 hover:stroke-amber-900"
        />
        <Link href={`/projects/${project.id}/persons/${rootPerson.id}`}>
          <text
            x={cx}
            y={cy}
            textAnchor="middle"
            dominantBaseline="middle"
            className="text-xs font-serif font-extrabold fill-amber-900"
          >
            {rootPerson.surname}{rootPerson.givenName}
          </text>
        </Link>
      </g>
    );

    wedgesLevel1.forEach((w) => {
      const childGrandkidsCount = w.grandchildren.length > 0 ? w.grandchildren.length : 1;
      const childWedgeAngle = (childGrandkidsCount / totalWedges) * totalAngle;
      
      const childStartAngle = startAngle + (currentWedgeIndex / totalWedges) * totalAngle;
      const childEndAngle = childStartAngle + childWedgeAngle;

      paths.push(
        getWedgePath(
          cx, cy, 55, 130,
          childStartAngle, childEndAngle,
          "#faf6ec", "#d97706",
          `${w.person.surname}${w.person.givenName}`,
          w.person.id
        )
      );

      if (w.grandchildren.length > 0) {
        w.grandchildren.forEach((g, gIndex: number) => {
          const gStartA = childStartAngle + (gIndex / childGrandkidsCount) * childWedgeAngle;
          const gEndA = gStartA + (1 / childGrandkidsCount) * childWedgeAngle;

          paths.push(
            getWedgePath(
              cx, cy, 130, 205,
              gStartA, gEndA,
              "#fffbf2", "#f59e0b",
              `${g.surname || ""}${g.givenName || ""}`,
              g.id
            )
          );

          const gChildren = getChildren(g.id);
          if (gChildren.length > 0) {
            gChildren.forEach((gc, gcIndex: number) => {
              const gcCount = gChildren.length;
              const gcStartA = gStartA + (gcIndex / gcCount) * (gEndA - gStartA);
              const gcEndA = gcStartA + (1 / gcCount) * (gEndA - gStartA);
              
              paths.push(
                getWedgePath(
                  cx, cy, 205, 270,
                  gcStartA, gcEndA,
                  "#fdfcf7", "#fbbf24",
                  `${gc.surname || ""}${gc.givenName || ""}`,
                  gc.id
                )
              );
            });
          }
        });
      }

      currentWedgeIndex += childGrandkidsCount;
    });

    return (
      <div className="flex flex-col items-center justify-center p-6 bg-[#fdfaf2]/60 rounded-2xl border border-amber-900/10 shadow-inner">
        <div className="border border-double border-4 border-amber-800/60 p-4 bg-white rounded-2xl shadow">
          <svg viewBox="0 0 600 600" width={600} className="h-auto max-w-full">
            {paths}
          </svg>
        </div>
        <p className="text-xs font-serif text-amber-900 mt-4 text-center max-w-md">
          {zh ? "由内向外显示本人、子女、孙辈和曾孙辈。点击扇区查看人物。" : "Select a segment to view a child, grandchild or great-grandchild."}
        </p>
      </div>
    );
  };

  const renderSourcesTab = () => {
    return (
      <div className="space-y-6 animate-fadeIn">
        <div className="bg-white border border-slate-200 rounded-lg shadow-sm p-6">
          <div className="flex justify-between items-center border-b border-slate-100 pb-3 mb-6">
            <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              {t("sourcesTitle")}
            </h3>
            {canEdit && (
              <button
                onClick={() => {setFailure("");setIsCreatingSource(true);}}
                className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg font-bold text-xs shadow-md hover:shadow-lg transition-all"
              >
                {t("addSource")}
              </button>
            )}
          </div>

          {isCreatingSource && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
              <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg overflow-y-auto max-h-[90dvh]">
                <div className="bg-slate-900 text-white p-5 flex justify-between items-center">
                  <h4 className="font-bold text-sm">{t("addSource")}</h4>
                  <button onClick={() => setIsCreatingSource(false)} className="text-slate-400 hover:text-white transition-colors">✕</button>
                </div>
                <form onSubmit={handleCreateSource} className="p-6 space-y-4">
                  {failure && <p role="alert" className="failure">{failure}</p>}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">{t("sourceTitleLabel")} *</label>
                      <input
                        type="text"
                        required
                        aria-label={t("sourceTitleLabel")} value={newSourceTitle}
                        onChange={(e) => setNewSourceTitle(e.target.value)}
                        className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">{t("sourceTypeLabel")}</label>
                      <select
                        value={newSourceType}
                        onChange={(e) => setNewSourceType(e.target.value)}
                        className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none bg-white"
                      >
                        <option value="BOOK">BOOK (书本/谱籍)</option>
                        <option value="GRAVESTONE">GRAVESTONE (碑刻/墓志铭)</option>
                        <option value="ARCHIVE">ARCHIVE (历史档案)</option>
                        <option value="MANUSCRIPT">MANUSCRIPT (手稿)</option>
                        <option value="OTHER">OTHER (其他)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">{t("authorLabel")}</label>
                      <input
                        type="text"
                        value={newSourceAuthor}
                        onChange={(e) => setNewSourceAuthor(e.target.value)}
                        className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">{t("dynastyLabel")}</label>
                      <input
                        type="text"
                        value={newSourceDynasty}
                        onChange={(e) => setNewSourceDynasty(e.target.value)}
                        placeholder="例: 清代 / 明代"
                        className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">{t("volumeLabel")}</label>
                      <input
                        type="text"
                        value={newSourceVolume}
                        onChange={(e) => setNewSourceVolume(e.target.value)}
                        placeholder="例: 卷三"
                        className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">{t("pageLabel")}</label>
                      <input
                        type="text"
                        value={newSourcePage}
                        onChange={(e) => setNewSourcePage(e.target.value)}
                        placeholder="例: 45页"
                        className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">年份 (Year)</label>
                      <input
                        type="text"
                        value={newSourceYear}
                        onChange={(e) => setNewSourceYear(e.target.value)}
                        placeholder="例: 1872"
                        className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">链接 / URL</label>
                    <input
                      type="text"
                      pattern="https?://.+" value={newSourceUrl}
                      onChange={(e) => setNewSourceUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">描述与备注 (Notes)</label>
                    <textarea
                      value={newSourceNotes}
                      onChange={(e) => setNewSourceNotes(e.target.value)}
                      rows={3}
                      className="w-full border border-slate-200 rounded-lg p-2 text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 mt-2">
                    <button
                      type="button"
                      onClick={() => setIsCreatingSource(false)}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-lg font-bold text-xs transition-colors"
                    >
                      {t("cancel")}
                    </button>
                    <button
                      type="submit" disabled={saving}
                      className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg font-bold text-xs shadow-md transition-colors"
                    >
                      {t("save")}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {sources.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <span className="text-4xl block mb-2"></span>
              <p className="font-bold">{language === "zh" ? "暂无文献记录" : "No Sources Registered"}</p>
              <p className="text-xs mt-1">{language === "zh" ? "点击右上角登记宗谱、碑铭等参考文献。" : "Click Register New Source to record historical documents."}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {sources.map((src) => (
                <div key={src.id} className="border border-slate-150 rounded-2xl p-5 bg-[#faf8f5]/50 shadow-xs flex flex-col justify-between">
                  <div>
                    <div className="flex justify-between items-start gap-2">
                      <span className="bg-amber-100 text-amber-800 font-bold font-mono text-[9px] px-2 py-0.5 rounded border border-amber-250 uppercase">
                        {src.sourceType}
                      </span>
                      {src.dynasty && (
                        <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                          {src.dynasty}
                        </span>
                      )}
                    </div>
                    <h4 className="font-serif font-extrabold text-slate-900 text-base mt-2">{src.title}</h4>
                    
                    <div className="grid grid-cols-2 gap-2 mt-3 text-xs text-slate-650 font-serif">
                      {src.author && (
                        <div>
                          <span className="font-semibold text-slate-400">{t("authorLabel")}: </span>
                          <span className="font-bold text-slate-800">{src.author}</span>
                        </div>
                      )}
                      {src.volume && (
                        <div>
                          <span className="font-semibold text-slate-400">{t("volumeLabel")}: </span>
                          <span className="font-bold text-slate-800">{src.volume}</span>
                        </div>
                      )}
                      {src.page && (
                        <div>
                          <span className="font-semibold text-slate-400">{t("pageLabel")}: </span>
                          <span className="font-bold text-slate-800">{src.page}</span>
                        </div>
                      )}
                      {src.year && (
                        <div>
                          <span className="font-semibold text-slate-400">年份: </span>
                          <span className="font-bold text-slate-800">{src.year}</span>
                        </div>
                      )}
                    </div>

                    {src.notes && (
                      <p className="text-xs text-slate-500 italic mt-3 bg-white p-2.5 rounded border border-slate-100 font-serif">
                        {src.notes}
                      </p>
                    )}
                  </div>

                  {src.url && /^https?:\/\//i.test(src.url) && (
                    <div className="mt-4 pt-3 border-t border-slate-150/50 flex justify-end">
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-bold text-blue-600 hover:underline flex items-center gap-1"
                      >
                        查看引文链接
                      </a>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="project">
      <div className="project-bar">
        <div>
          <Link className="overline" href="/"><ArrowLeft size={15}/>{zh ? "谱书馆" : "Library"}</Link>
          <h1>{project.name}</h1>
          <details><summary>{zh ? "谱书简介" : "About this book"}　·　{persons.length} {zh ? "位族人" : "people"}　·　{sources.length} {zh ? "份文献" : "sources"}</summary>
            <p>{project.description || t("noDescription")}</p>
          </details>
        </div>
      </div>
      <nav className="tabs" ref={nav} aria-label={zh ? "谱书导航" : "Book navigation"}>
        {tabs.map(([key,cn,en,Icon]) => <Link key={key} href={pathname+"?tab="+key} scroll={false}
          onClick={() => setFailure("")} aria-current={key === activeTab ? "page" : undefined}>
          <Icon size={17}/>{zh ? cn : en}
        </Link>)}
      </nav>
      {failure && <p role="alert" className="failure mb-3">{failure}</p>}
      {activeTab === "list" && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="catalog-head">
            <h2>{zh ? "族人名册" : "People"}</h2>
            {canEdit && <button onClick={() => {setIsCreatingPerson(!isCreatingPerson);setFailure("");}} className="primary">
              {!isCreatingPerson && <Plus size={16}/>}{isCreatingPerson ? t("cancel") : (zh ? "添加族人" : "Add person")}
            </button>}
          </div>
          {isCreatingPerson && (
            <div className="p-6 border-b border-slate-200 bg-slate-50">
              <form onSubmit={handleCreatePerson} className="space-y-4 max-w-lg">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">{t("surname")}</label>
                    <input aria-label={t("surname")}
                      type="text"
                      value={newSurname}
                      onChange={(e) => setNewSurname(e.target.value)}
                      className="w-full border border-slate-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">{t("givenName")}</label>
                    <input
                      type="text"
                      required
                      aria-label={t("givenName")} value={newGivenName}
                      onChange={(e) => setNewGivenName(e.target.value)}
                      className="w-full border border-slate-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-slate-800"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">{t("gender")}</label>
                    <select
                      aria-label={t("gender")} value={newGender}
                      onChange={(e) => setNewGender(e.target.value)}
                      className="w-full border border-slate-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-slate-800"
                    >
                      <option value="UNKNOWN">{t("unknown")}</option>
                      <option value="MALE">{t("male")}</option>
                      <option value="FEMALE">{t("female")}</option>
                      <option value="OTHER">{t("other")}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">{t("status")}</label>
                    <div className="flex items-center mt-2 space-x-4">
                      <label className="flex items-center text-sm font-medium text-slate-700">
                        <input
                          type="radio"
                          checked={newIsLiving === true}
                          onChange={() => setNewIsLiving(true)}
                          className="mr-2 focus:ring-blue-500 text-blue-600"
                        />
                        {t("living")}
                      </label>
                      <label className="flex items-center text-sm font-medium text-slate-700">
                        <input
                          type="radio"
                          checked={newIsLiving === false}
                          onChange={() => setNewIsLiving(false)}
                          className="mr-2 focus:ring-blue-500 text-blue-600"
                        />
                        {t("deceased")}
                      </label>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">{t("birthDate")}</label>
                    <input
                      type="text"
                      placeholder="e.g. 1920-05-12"
                      aria-label={t("birthDate")} value={newBirthDate}
                      onChange={(e) => setNewBirthDate(e.target.value)}
                      className="w-full border border-slate-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-slate-800"
                    />
                  </div>
                  {!newIsLiving && (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">{t("deathDate")}</label>
                      <input
                        type="text"
                        placeholder="e.g. 2005-11-20"
                        aria-label={t("deathDate")} value={newDeathDate}
                        onChange={(e) => setNewDeathDate(e.target.value)}
                        className="w-full border border-slate-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-slate-800"
                      />
                    </div>
                  )}
                </div>
                <button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md font-medium text-sm">
                  {t("savePerson")}
                </button>
              </form>
            </div>
          )}

          <Roster persons={persons} projectId={id} onRoot={showTree}/>
        </div>
      )}

      {activeTab === "tree" && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg shadow-sm p-6 space-y-6 print:hidden">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">{t("rootPerson")}</label>
                <select
                  aria-label={t("rootPerson")} value={rootPersonId}
                  onChange={(e) => showTree(e.target.value)}
                  className="border border-slate-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-slate-800 text-sm font-medium"
                >
                  {persons.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.surname ? `${p.surname} ` : ""}{p.givenName || "Unnamed"}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap rounded-md shadow-sm border border-slate-200 p-1 bg-slate-50 gap-1 md:gap-0">
                <button
                  onClick={() => setTreeSubTab("descendant")}
                  className={`py-1.5 px-3 rounded text-xs font-medium transition-all ${
                    treeSubTab === "descendant" ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {t("descendantTree")}
                </button>
                <button
                  onClick={() => setTreeSubTab("ancestry")}
                  className={`py-1.5 px-3 rounded text-xs font-medium transition-all ${
                    treeSubTab === "ancestry" ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {t("ancestryTree")}
                </button>
                <button
                  onClick={() => setTreeSubTab("table")}
                  className={`py-1.5 px-3 rounded text-xs font-medium transition-all ${
                    treeSubTab === "table" ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {t("lineageTable")}
                </button>
                <button
                  onClick={() => setTreeSubTab("verticalTree")}
                  className={`py-1.5 px-3 rounded text-xs font-medium transition-all ${
                    treeSubTab === "verticalTree" ? "bg-white text-red-600 shadow-sm font-bold" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {t("verticalTree")}
                </button>
                <button
                  onClick={() => setTreeSubTab("verticalRegistry")}
                  className={`py-1.5 px-3 rounded text-xs font-medium transition-all ${
                    treeSubTab === "verticalRegistry" ? "bg-white text-red-600 shadow-sm font-bold" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {t("verticalRegistry")}
                </button>
                <button
                  onClick={() => setTreeSubTab("fanChart")}
                  className={`py-1.5 px-3 rounded text-xs font-medium transition-all ${
                    treeSubTab === "fanChart" ? "bg-white text-amber-700 shadow-sm font-bold" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  🪭 {language === "zh" ? "世系扇形图" : "Fan Chart"}
                </button>
              </div>
            </div>

            {/* Customization Settings panel for V1.5 Vertical Layouts */}
            {(treeSubTab === "verticalTree" || treeSubTab === "verticalRegistry") && (
              <div className="border-t border-slate-100 pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-slate-50/50 p-4 rounded-lg border border-slate-200/60 animate-fadeIn">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">{t("filterBranchFounder")} (Branch Root)</label>
                  <select
                    value={selectedBranchId || rootPersonId}
                    onChange={(e) => setSelectedBranchId(e.target.value)}
                    className="w-full border border-slate-300 rounded p-1.5 text-xs bg-white text-slate-800 font-medium"
                  >
                    {persons.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.surname ? `${p.surname} ` : ""}{p.givenName || "Unnamed"} (Gen {p.generationNumber || "1"})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">{t("generationStart")}</label>
                  <input
                    type="number"
                    min={1}
                    max={maxGen}
                    value={minGen}
                    onChange={(e) => setMinGen(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1.5 text-xs bg-white text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">{t("generationEnd")}</label>
                  <input
                    type="number"
                    min={minGen}
                    max={50}
                    value={maxGen}
                    onChange={(e) => setMaxGen(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1.5 text-xs bg-white text-slate-800"
                  />
                </div>

                <div className="flex flex-col justify-end space-y-2">
                  <label className="flex items-center space-x-2 text-xs font-semibold text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={excludeLiving}
                      onChange={(e) => setExcludeLiving(e.target.checked)}
                      className="rounded border-slate-300 text-red-600 focus:ring-red-500"
                    />
                    <span><ShieldCheck size={15}/> {t("excludeLiving")}</span>
                  </label>
                  
                  <button
                    onClick={() => window.print()}
                    className="w-full bg-red-700 hover:bg-red-800 text-white font-semibold text-xs py-1.5 px-3 rounded shadow transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Printer size={15}/> {t("printLayout")}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="tree-panel bg-white border border-slate-200 rounded-lg shadow-sm p-6 min-h-[400px]">
            {persons.length === 0 ? (
              <div className="p-12 text-center text-slate-400">{zh?"谱书尚未收录人物。":"Add people to start a tree."}</div>
            ) : (
              <>
                {treeSubTab === "descendant" && (
                  <div className="space-y-4">
                    <h4 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-2">{zh?"后代世系":"Descendants"}</h4>
                    <div className="border border-slate-100 rounded-lg p-4 bg-slate-50/50">
                      {persons.find((p) => p.id === rootPersonId) ? (
                        renderDescendantNode(byId.get(rootPersonId)!)
                      ) : (
                        <div className="text-slate-400 italic">Select a Root Person above.</div>
                      )}
                    </div>
                  </div>
                )}

                {treeSubTab === "ancestry" && (
                  <div className="space-y-4">
                    <h4 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-2">Paternal/Maternal Ancestors</h4>
                    <div className="border border-slate-100 rounded-lg p-6 bg-slate-50/50 flex justify-center">
                      {renderAncestry(rootPersonId)}
                    </div>
                  </div>
                )}

                {treeSubTab === "table" && (
                  <div className="space-y-4">
                    <h4 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-2">Structured Lineage</h4>
                    <div className="p-0 border border-slate-200 rounded-lg overflow-hidden">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200">
                          <tr>
                            <th className="px-6 py-3 font-medium text-slate-500">{t("generationNumber")}</th>
                            <th className="px-6 py-3 font-medium text-slate-500">{t("name")}</th>
                            <th className="px-6 py-3 font-medium text-slate-500">{t("gender")}</th>
                            <th className="px-6 py-3 font-medium text-slate-500">{t("lifetime")}</th>
                            <th className="px-6 py-3 font-medium text-slate-500">{t("relationPath")}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 bg-white">
                          {generateLineageRows().length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-6 py-12 text-center text-slate-400">
                                {t("noLineageComputed")}
                              </td>
                            </tr>
                          ) : (
                            generateLineageRows().map(({ person, generation, relationPath }) => (
                              <tr key={person.id} className="hover:bg-slate-50/80">
                                <td className="px-6 py-4 font-bold text-blue-600">Gen {generation}</td>
                                <td className="px-6 py-4 font-semibold text-slate-900">
                                  <Link href={`/projects/${project.id}/persons/${person.id}`} className="hover:text-blue-600">
                                    {person.surname ? `${person.surname} ` : ""}{person.givenName || "Unnamed"}
                                  </Link>
                                </td>
                                <td className="px-6 py-4 text-slate-600">
                                  {person.sex === "MALE" || person.sex === "Male" ? t("male") : person.sex === "FEMALE" || person.sex === "Female" ? t("female") : t("unknown")}
                                </td>
                                <td className="px-6 py-4 text-slate-600">
                                  {person.birthDate || "?"} to {person.deathDate || (person.isLiving ? t("living") : t("deceased"))}
                                </td>
                                <td className="px-6 py-4 text-xs text-slate-500 font-mono">{relationPath}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {treeSubTab === "verticalTree" && (
                  <div className="space-y-4 animate-fadeIn">
                    <style dangerouslySetInnerHTML={{__html: `
                      @media print {
                        body * {
                          visibility: hidden;
                        }
                        #print-pedigree-container, #print-pedigree-container * {
                          visibility: visible;
                        }
                        #print-pedigree-container {
                          position: absolute;
                          left: 0;
                          top: 0;
                          width: 100% !important;
                          background: white !important;
                          color: black !important;
                          border: none !important;
                          padding: 0 !important;
                          margin: 0 !important;
                        }
                        @page {
                          size: landscape;
                          margin: 1cm;
                        }
                      }
                    `}} />
                    <h4 className="text-sm font-semibold text-red-800 uppercase tracking-wider mb-2 print:hidden">苏式行序世系图 (Su-Style Vertical Pedigree Chart)</h4>
                    <div id="print-pedigree-container" className="p-6 border border-red-200/50 rounded-lg bg-[#faf6ee] overflow-x-auto flex flex-row-reverse justify-center min-h-[450px]">
                      {persons.find((p) => p.id === (selectedBranchId || rootPersonId)) ? (
                        renderVerticalTreeNode(byId.get(selectedBranchId || rootPersonId)!)
                      ) : (
                        <div className="text-slate-400 italic">Select a Branch Founder or Root Person.</div>
                      )}
                    </div>
                  </div>
                )}

                {treeSubTab === "verticalRegistry" && (
                  <div className="space-y-4 animate-fadeIn">
                    <style dangerouslySetInnerHTML={{__html: `
                      @media print {
                        body * {
                          visibility: hidden;
                        }
                        #print-pedigree-container, #print-pedigree-container * {
                          visibility: visible;
                        }
                        #print-pedigree-container {
                          position: absolute;
                          left: 0;
                          top: 0;
                          width: 100% !important;
                          background: white !important;
                          color: black !important;
                          border: none !important;
                          padding: 0 !important;
                          margin: 0 !important;
                        }
                        @page {
                          size: landscape;
                          margin: 1cm;
                        }
                      }
                    `}} />
                    <h4 className="text-sm font-semibold text-red-800 uppercase tracking-wider mb-2 print:hidden">欧式房志世系记 (Ou-Style Vertical Pedigree Text Registry)</h4>
                    <div id="print-pedigree-container" className="p-0 border border-red-200/50 rounded-lg overflow-hidden">
                      {renderVerticalRegistry()}
                    </div>
                  </div>
                )}

                {treeSubTab === "fanChart" && (
                  <div className="space-y-4 animate-fadeIn">
                    <h4 className="text-sm font-semibold text-amber-800 uppercase tracking-wider mb-2">🪭 世系扇形图 (Radial Fan Chart)</h4>
                    {renderFanChart()}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* 3. PROJECT MEMBERS TAB */}
      {activeTab === "members" && (
        <div className="bg-white border border-slate-200 rounded-lg shadow-sm">
          <div className="p-6 border-b border-slate-200 flex justify-between items-center">
            <h3 className="text-lg font-semibold">{t("membersTab")}</h3>
            {isOwner && (
              <button
                onClick={() => setIsAddingMember(!isAddingMember)}
                className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-md font-medium text-sm transition-colors shadow"
              >
                {isAddingMember ? t("cancel") : t("addMember")}
              </button>
            )}
          </div>

          {isAddingMember && (
            <div className="p-6 border-b border-slate-200 bg-slate-50">
              <form onSubmit={handleAddMember} className="space-y-4 max-w-md">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">{t("memberUsername")}</label>
                  <input
                    type="text"
                    required
                    placeholder="Enter user's exact username"
                    value={newMemberUsername}
                    onChange={(e) => setNewMemberUsername(e.target.value)}
                    className="w-full border border-slate-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">{t("projectRole")}</label>
                  <select
                    value={newMemberRole}
                    onChange={(e) => setNewMemberRole(e.target.value)}
                    className="w-full border border-slate-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-slate-800"
                  >
                    <option value="VIEWER">{t("roleViewer")}</option>
                    <option value="EDITOR">{t("roleEditor")}</option>
                    <option value="ADMIN">{t("roleAdmin")}</option>
                  </select>
                </div>
                <button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md font-medium text-sm">
                  {t("addMember")}
                </button>
              </form>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium text-slate-500">{t("memberUsername")}</th>
                  {isOwner && <th className="px-6 py-3 font-medium text-slate-500">{t("emailLabel")}</th>}
                  <th className="px-6 py-3 font-medium text-slate-500">{t("projectRole")}</th>
                  {isOwner && <th className="px-6 py-3 font-medium text-slate-500 text-right">{t("actions")}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {members.length === 0 ? (
                  <tr>
                    <td colSpan={isOwner ? 4 : 2} className="px-6 py-12 text-center text-slate-500">
                      {t("noMembers")}
                    </td>
                  </tr>
                ) : (
                  members.map((member) => (
                    <tr key={member.id} className="hover:bg-slate-50">
                      <td className="px-6 py-4 font-semibold text-slate-900">{member.user?.username || "Unknown User"}</td>
                      {isOwner && <td className="px-6 py-4 text-slate-600">{member.user?.email || "N/A"}</td>}
                      <td className="px-6 py-4">
                        {isOwner && member.userId !== project.ownerId ? (
                          <select
                            value={member.role}
                            onChange={(e) => handleRoleChange(member.id, e.target.value)}
                            className="border border-slate-300 rounded p-1 bg-white text-slate-800 text-xs font-semibold"
                          >
                            <option value="OWNER">Owner</option>
                            <option value="ADMIN">Admin</option>
                            <option value="EDITOR">Editor</option>
                            <option value="VIEWER">Viewer</option>
                          </select>
                        ) : (
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${
                            member.role === "OWNER"
                              ? "bg-purple-100 text-purple-800"
                              : member.role === "ADMIN"
                              ? "bg-red-100 text-red-800"
                              : member.role === "EDITOR"
                              ? "bg-blue-100 text-blue-800"
                              : "bg-slate-100 text-slate-800"
                          }`}>
                            {member.role}
                          </span>
                        )}
                      </td>
                      {isOwner && (
                        <td className="px-6 py-4 text-right">
                          {member.role !== "OWNER" && (
                            <button
                              onClick={() => handleRemoveMember(member.id)}
                              className="text-red-500 hover:text-red-700 font-semibold text-xs border border-red-200 hover:border-red-300 rounded px-2 py-1 bg-red-50"
                            >
                              {t("delete")}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "tools" && <div className="grid md:grid-cols-2 gap-5">
        <section className="p-6 border border-slate-200 rounded-xl bg-white space-y-4">
          <h2 className="flex items-center gap-2 text-xl font-serif font-bold"><Download size={19}/>{zh?"导出谱书":"Export"}</h2>
          <p className="text-sm text-slate-600">{zh?"仅导出当前谱书。跨谱关系不随单谱导出。请妥善保管含个人信息的文件。":"Exports exclude links to other books. Keep downloaded files private."}</p>
          {[["gedcom/export","ged","GEDCOM"],["export/graphml","graphml","GraphML"],["export/json","json",zh?"谱书资料 JSON":"Records JSON"],["export/csv/persons","csv",zh?"族人 CSV":"People CSV"],["export/csv/relations","relations.csv",zh?"亲缘关系 CSV":"Relationships CSV"]].map(([path,ext,label]) =>
            <button className="secondary w-full" key={path} onClick={()=>download(path,ext)}><FileText size={16}/>{label}</button>)}
        </section>
        <section className="p-6 border border-slate-200 rounded-xl bg-white space-y-4">
          <h2 className="flex items-center gap-2 text-xl font-serif font-bold"><Upload size={19}/>{zh?"导入资料":"Import"}</h2>
          {!canEdit ? <p>{zh?"编辑者可以导入资料。":"Editor access required."}</p> :
          <form onSubmit={handleGedcomImport} className="space-y-4">
            <p className="text-sm text-slate-600">{zh?"使用 GEDCOM 文件或本站导出的 JSON，最大 5 MB。导入前建议先导出一份现有资料。":"Use a GEDCOM or openZupu JSON file up to 5 MB. Export your records first."}</p>
            <input className="block max-w-full text-sm file:mr-4 file:bg-[#eef2eb] file:p-3 file:rounded-lg" type="file" accept=".ged,.gedcom,.json" aria-label={zh?"选择导入文件":"Import file"} required onChange={e=>setGedcomFile(e.target.files?.[0]??null)}/>
            <button className="primary" disabled={importStatus.loading || !gedcomFile}>{zh?"开始导入":"Import"}</button>
            <p role="status" className={importStatus.isError?"failure":""}>{importStatus.text}</p>
          </form>}
        </section>
      </div>}
      {activeTab === "stats" && <Statistics persons={persons} projectId={id}/>}
      {activeTab === "migration" && <Timeline persons={persons} projectId={id}/>}
      {activeTab === "sources" && renderSourcesTab()}
      {activeTab === "generations" && <GenerationPanel projectId={id} persons={persons} relations={relations} generations={generations} canEdit={canEdit} onSaved={setGenerations}/>}
      {activeTab === "map" && <MigrationMap persons={persons} places={[]} branches={branches}/>}
    </div>
  );
}

export default function ProjectDetails(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500 font-serif">加载中... / Loading...</div>}>
      <ProjectDetailsContent {...props} />
    </Suspense>
  );
}
