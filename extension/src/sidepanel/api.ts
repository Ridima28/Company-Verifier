import type { Config, ExtractGmailResult, ExtractedEmail, Report } from "./types";

const DEFAULT: Config = { backendUrl: "http://localhost:8000", token: "" };
export const getConfig = async (): Promise<Config> => ({ ...DEFAULT, ...((await chrome.storage.local.get("config")).config ?? {}) });
export const saveConfig = (config: Config) => chrome.storage.local.set({ config });
export const getExtensionOrigin = (): string =>
  typeof chrome !== "undefined" && chrome.runtime?.id ? `chrome-extension://${chrome.runtime.id}` : "";

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const cfg = await getConfig();
  if (!cfg.token) throw new Error("Set your backend URL and API token in Settings first.");
  let res: Response;
  try {
    res = await fetch(cfg.backendUrl.replace(/\/$/, "") + path, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.token}`, ...(init.headers ?? {}) } });
  } catch {
    const origin = getExtensionOrigin();
    throw new Error(
      `Cannot reach backend at ${cfg.backendUrl}. Make sure uvicorn is running and ${origin || "this extension's origin"} is in backend/.env ALLOWED_ORIGINS.`,
    );
  }
  if (res.status === 401) throw new Error("Backend rejected the API token.");
  if (!res.ok) throw new Error(`Backend error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

export async function testConnection(cfg: Config): Promise<{ ok: boolean; message: string }> {
  const base = (cfg.backendUrl || DEFAULT.backendUrl).replace(/\/$/, "");
  const origin = getExtensionOrigin();
  let healthRes: Response;
  try {
    healthRes = await fetch(`${base}/health`);
  } catch {
    return {
      ok: false,
      message: `Cannot reach ${base}/health. Start uvicorn on port 8000 and add ${origin || "your extension origin"} to ALLOWED_ORIGINS.`,
    };
  }
  if (!healthRes.ok) {
    return { ok: false, message: `Health check returned HTTP ${healthRes.status}.` };
  }
  if (!cfg.token) {
    return { ok: false, message: "Backend is reachable, but API token is empty." };
  }
  try {
    const provRes = await fetch(`${base}/v1/providers`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
    });
    if (provRes.status === 401) {
      return { ok: false, message: "Backend is reachable, but API token was rejected (401)." };
    }
    if (!provRes.ok) {
      return { ok: false, message: `Backend reachable, but /v1/providers returned HTTP ${provRes.status}.` };
    }
    return { ok: true, message: "Connected and authenticated." };
  } catch {
    return {
      ok: false,
      message: `Health succeeded, but authenticated request was blocked (check CORS ALLOWED_ORIGINS for ${origin}).`,
    };
  }
}

async function sendBgMessage<T>(msg: unknown): Promise<T> {
  try {
    const res = await chrome.runtime.sendMessage(msg);
    if (res !== undefined) return res as T;
  } catch {
    // MV3 service worker may have been asleep; retry once after wakeup delay.
  }
  await new Promise((r) => setTimeout(r, 150));
  return (await chrome.runtime.sendMessage(msg)) as T;
}

export const readEmail = (): Promise<ExtractGmailResult> => sendBgMessage<ExtractGmailResult>({ type: "READ_EMAIL" });
export const authHeaders = (messageId: string): Promise<{ ok: boolean; error?: string; headers?: Record<string, string> }> =>
  sendBgMessage({ type: "AUTH_HEADERS", messageId });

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
