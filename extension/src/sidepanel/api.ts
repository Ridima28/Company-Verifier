import type { Config, ExtractedEmail, Report } from "./types";

const DEFAULT: Config = { backendUrl: "http://localhost:8000", token: "" };
export const getConfig = async (): Promise<Config> => ({ ...DEFAULT, ...((await chrome.storage.local.get("config")).config ?? {}) });
export const saveConfig = (config: Config) => chrome.storage.local.set({ config });

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const cfg = await getConfig();
  if (!cfg.token) throw new Error("Set your backend URL and API token in Settings first.");
  let res: Response;
  try {
    res = await fetch(cfg.backendUrl.replace(/\/$/, "") + path, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.token}`, ...(init.headers ?? {}) } });
  } catch {
    throw new Error(`Cannot reach backend at ${cfg.backendUrl}. Is it running, and is this extension's origin in ALLOWED_ORIGINS?`);
  }
  if (res.status === 401) throw new Error("Backend rejected the API token.");
  if (!res.ok) throw new Error(`Backend error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

export const readEmail = (): Promise<{ ok: boolean; error?: string; email?: ExtractedEmail; messageId?: string | null }> => chrome.runtime.sendMessage({ type: "READ_EMAIL" });
export const authHeaders = (messageId: string): Promise<{ ok: boolean; error?: string; headers?: Record<string, string> }> => chrome.runtime.sendMessage({ type: "AUTH_HEADERS", messageId });

export async function startInvestigation(email: ExtractedEmail): Promise<string> {
  const { recipient_email: _drop, ...minimal } = email; // data minimisation: the recipient's address is not needed
  return (await (await call("/v1/investigations", { method: "POST", body: JSON.stringify(minimal) })).json()).id;
}
export const getReport = async (id: string): Promise<Report> => (await call(`/v1/investigations/${id}`)).json();
export const deleteRemote = (id: string) => call(`/v1/investigations/${id}`, { method: "DELETE" }).catch(() => undefined);
export const getProviders = async (): Promise<{ name: string; configured: boolean; receives: string }[]> => (await call("/v1/providers")).json();

export async function downloadPdf(report: Report) {
  const blob = await (await call("/v1/report", { method: "POST", body: JSON.stringify(report) })).blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `investigation-${report.id.slice(0, 8)}.pdf`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// Local history (reports only — raw email bodies are never persisted).
export const getHistory = async (): Promise<Report[]> => (await chrome.storage.local.get("history")).history ?? [];
export async function saveHistory(r: Report) {
  const h = (await getHistory()).filter((x) => x.id !== r.id);
  await chrome.storage.local.set({ history: [r, ...h].slice(0, 20) });
}
export async function clearHistory() {
  for (const r of await getHistory()) await deleteRemote(r.id);
  await chrome.storage.local.remove("history");
}
