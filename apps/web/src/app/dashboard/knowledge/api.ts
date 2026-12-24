import type { DocumentDto } from "@/server/documents";

export type { DocumentDto };
export type Audience = "public" | "student" | "admin";

export const AUDIENCE_LABELS: Record<Audience, string> = {
  public: "Everyone",
  student: "Students & admins",
  admin: "Admins only",
};

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? `Request failed (${res.status})`);
  return body as T;
}

export const api = {
  list: () => call<{ documents: DocumentDto[] }>("/api/dashboard/documents"),
  createFile: (storageKey: string, title: string, audience: Audience) =>
    call<{ document: DocumentDto }>("/api/dashboard/documents", {
      method: "POST",
      body: JSON.stringify({ type: "file", storageKey, title, audience }),
    }),
  createFaq: (title: string, items: { q: string; a: string }[], audience: Audience) =>
    call<{ document: DocumentDto }>("/api/dashboard/documents", {
      method: "POST",
      body: JSON.stringify({ type: "faq", title, items, audience }),
    }),
  crawl: (url: string, audience: Audience) =>
    call<{ document: DocumentDto }>("/api/dashboard/crawl", { method: "POST", body: JSON.stringify({ url, audience }) }),
  setAudience: (id: string, audience: Audience) =>
    call<{ document: DocumentDto }>(`/api/dashboard/documents/${id}`, { method: "PATCH", body: JSON.stringify({ audience }) }),
  resync: (id: string) =>
    call<{ document: DocumentDto }>(`/api/dashboard/documents/${id}`, { method: "PATCH", body: JSON.stringify({ action: "resync" }) }),
  remove: (id: string) => call<void>(`/api/dashboard/documents/${id}`, { method: "DELETE" }),
  uploadUrl: (fileName: string, size: number) =>
    call<{ storageKey: string; upload: { url: string; headers: Record<string, string> } }>("/api/dashboard/uploads", {
      method: "POST",
      body: JSON.stringify({ fileName, size }),
    }),
};

/** PUT the file straight to storage with progress (fetch has no upload progress). */
export function putFile(url: string, headers: Record<string, string>, file: File, onProgress: (pct: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection."));
    xhr.send(file);
  });
}

/** Upload one file end to end: get URL → PUT → register document. */
export async function uploadDocument(file: File, audience: Audience, onProgress: (pct: number) => void) {
  const { storageKey, upload } = await api.uploadUrl(file.name, file.size);
  await putFile(upload.url, upload.headers, file, onProgress);
  return (await api.createFile(storageKey, file.name.replace(/\.[^.]+$/, ""), audience)).document;
}
