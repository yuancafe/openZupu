"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useLanguage } from "@/components/LanguageContext";
import s from "./RecordForms.module.css";

class RequestError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await apiFetch(path, options);
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const message = payload?.message;
    throw new RequestError(response.status, Array.isArray(message) ? message.join(" · ") : message || "");
  }
  return response.status === 204 ? undefined as T : response.json();
}

// Keep the last successful result visible when refreshing after a write.
// Never show data from the previous route, even during a quick person switch.
export function useRecord<T>(path: string | null) {
  const [record, setRecord] = useState<{path: string; data?: T; failed?: boolean}>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    request<T>(path, { signal: controller.signal })
      .then(data => {
        if (!controller.signal.aborted) setRecord({ path, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRecord({ path, failed: true });
      });
    return () => controller.abort();
  }, [path, revision]);
  return {
    data: record?.path === path ? record?.data : undefined,
    failed: record?.path === path && record?.failed,
    reload: () => setRevision(n => n + 1),
  };
}

export function LoadError({retry}: {retry: () => void}) {
  const { language } = useLanguage();
  return (
    <p role="alert" className="text-[#a6442e]">
      {language === "zh" ? "未能加载，请检查权限或网络。" : "Unable to load. Check your access or connection."}{" "}
      <button className="underline" onClick={retry} type="button">{language === "zh" ? "重试" : "Retry"}</button>
    </p>
  );
}

export function useAction() {
  const {language, t} = useLanguage();
  const zh = language === "zh";
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{error: boolean; text: string}>();
  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = window.setTimeout(() => setNotice(undefined), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function run(action: () => Promise<void>, success = t("success")) {
    if (busy) return;
    setBusy(true);
    setNotice(undefined);
    try {
      await action();
      if (success) setNotice({error: false, text: success});
    } catch (error) {
      let text = zh ? "操作失败，请检查网络后重试。" : "Request failed. Check your connection and try again.";
      if (error instanceof RequestError) {
        if (error.status === 403) text = zh ? "当前账号没有操作权限。" : "You do not have permission to make this change.";
        else if (error.status === 413) text = zh ? "文件过大，请选择更小的照片。" : "The image is too large.";
        else if (error.status >= 500) text = zh ? "服务器无法处理此次操作，请稍后再试。" : "Server error. Try again later.";
        else if (error.message) text = error.message;
      }
      setNotice({error: true, text});
    } finally {
      setBusy(false);
    }
  }

  const feedback = notice && (
    <div role={notice.error ? "alert" : "status"} className={s.notice}>
      <div className={s.row}>
        <span className="min-w-0 flex-1">{notice.text}</span>
        <button aria-label={zh ? "关闭" : "Close"} onClick={() => setNotice(undefined)}><X size={17}/></button>
      </div>
    </div>
  );
  return {busy, run, feedback, fail: (text: string) => setNotice({error: true, text})};
}
