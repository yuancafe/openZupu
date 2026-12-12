export type User = { id: string; username: string; role: string };
type ApiFetchOptions = RequestInit & { skipAuthRedirect?: boolean };

export function readUser(): User | null {
  if (typeof window === "undefined") return null;
  try {
    const u = JSON.parse(localStorage.getItem("user") ?? "null");
    return u && typeof u.id === "string" && typeof u.username === "string" && typeof u.role === "string"
      ? { id: u.id, username: u.username, role: u.role } : null;
  } catch {
    return null;
  }
}

let sessionVersion = 0;
export function setAuthSession(data: { user: User | null }) {
  sessionVersion++;
  // Remove tokens saved by older builds. Only the display identity is persisted.
  localStorage.removeItem("access_token");
  localStorage.removeItem("refresh_token");
  localStorage.removeItem("active_project_name");
  if (data.user) {
    const { id, username, role } = data.user;
    localStorage.setItem("user", JSON.stringify({ id, username, role }));
  } else {
    localStorage.removeItem("user");
  }
  window.dispatchEvent(new Event("openzupu-auth-change"));
}

export const clearAuthSession = () => setAuthSession({ user: null });

function request(path: string, options: RequestInit) {
  const headers = new Headers(options.headers);
  headers.set("X-OpenZupu-Session", "cookie");
  if (typeof options.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch("/backend" + path, { ...options, credentials: "same-origin", cache: "no-store", headers });
}

let refreshing: Promise<boolean> | undefined;
async function refresh() {
  const response = await request("/auth/refresh", { method: "POST" });
  if (response.status === 401) return false;
  if (!response.ok) throw new Error("Refresh unavailable");
  setAuthSession(await response.json());
  return true;
}

export async function apiFetch(path: string, options: ApiFetchOptions = {}) {
  const { skipAuthRedirect, ...init } = options;
  const version = sessionVersion;
  let response = await request(path, init);
  if (response.status !== 401 || path.startsWith("/auth/")) return response;

  if (version === sessionVersion) {
    refreshing ??= refresh().finally(() => { refreshing = undefined; });
    if (!await refreshing) {
      clearAuthSession();
      if (!skipAuthRedirect) location.replace("/login");
      return response;
    }
  }
  if (readUser()) response = await request(path, init);
  if (response.status === 401 && !skipAuthRedirect) location.replace("/login");
  return response;
}

export async function signOut() {
  await refreshing?.catch(() => {});
  const res = await request("/auth/logout", { method: "POST" });
  if (!res.ok) throw new Error("Sign out failed");
  clearAuthSession();
  location.replace("/login");
}
