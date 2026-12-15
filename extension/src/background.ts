import { extractGmail, type ExtractGmailResult } from "./gmailExtractor";

// MV3 service worker. No persistent content script: Gmail is read ONLY when the user clicks "Read this email",
// via host permission / activeTab + on-demand injection into the active Gmail tab.

const setSidePanelBehavior = () => {
  chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => undefined);
};

chrome.runtime.onInstalled.addListener(setSidePanelBehavior);
chrome.runtime.onStartup.addListener(setSidePanelBehavior);

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function findGmailTab(): Promise<chrome.tabs.Tab | null> {
  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (activeTab?.id && activeTab.url?.startsWith("https://mail.google.com/")) {
    return activeTab;
  }

  const gmailTabs = await chrome.tabs.query({ url: "https://mail.google.com/*" });
  if (gmailTabs.length === 0) {
    return null;
  }

  const activeGmail = gmailTabs.find((t) => t.active && t.windowId === activeTab?.windowId) ?? gmailTabs.find((t) => t.active);
  if (activeGmail) return activeGmail;

  const sorted = [...gmailTabs].sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
  return sorted[0] ?? null;
}

async function readEmail(): Promise<ExtractGmailResult> {
  const tab = await findGmailTab();
  if (!tab?.id) {
    return {
      ok: false,
      errorCode: "NO_GMAIL_TAB",
      error: "No Gmail tab found. Open an email in Gmail (https://mail.google.com) and try again.",
    };
  }

  if (tab.status === "loading") {
    await delay(250);
  }

  const runScript = async () => {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id! },
      func: extractGmail,
    });
    return res?.result as ExtractGmailResult | undefined;
  };

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await runScript();
      if (result) return result;
    } catch (e) {
      lastErr = e;
    }
    if (attempt === 0) await delay(200);
  }

  const detail = lastErr instanceof Error ? lastErr.message : lastErr ? String(lastErr) : "";
  const isPerm = /cannot access|permission|host|not allowed|missing/i.test(detail);
  return {
    ok: false,
    errorCode: "SCRIPT_INJECTION_FAILED",
    error: isPerm
      ? "Gmail tab found, but extension permission to read this tab was denied. Click the extension icon on the Gmail tab (or allow site access for mail.google.com) and try again."
      : "Gmail tab found, but the reader script could not be injected. Reload the Gmail tab and try again.",
  };
}

// Optional: authentication headers via Gmail API (gmail.metadata scope = headers only, no body). Needs OAuth client + 'identity' permission.
async function fetchAuthHeaders(messageId: string) {
  const manifest = chrome.runtime.getManifest() as { oauth2?: { client_id?: string } };
  if (!manifest.oauth2?.client_id || manifest.oauth2.client_id.startsWith("YOUR_CLIENT_ID")) {
    return { ok: false, error: "OAuth client ID not configured in manifest.json (see README)." };
  }
  try {
    const tok = await chrome.identity.getAuthToken({ interactive: true });
    const token = typeof tok === "string" ? tok : tok.token;
    const names = ["Authentication-Results", "Received-SPF", "ARC-Authentication-Results", "Return-Path", "Reply-To", "From"];
    const qs = names.map((n) => `metadataHeaders=${encodeURIComponent(n)}`).join("&");
    const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=metadata&${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!r.ok) return { ok: false, error: `Gmail API ${r.status}` };
    const j = await r.json();
    const headers: Record<string, string> = {};
    for (const h of j.payload?.headers ?? []) headers[h.name] = h.value;
    return { ok: true, headers };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "READ_EMAIL") readEmail().then(sendResponse);
  else if (msg?.type === "AUTH_HEADERS") fetchAuthHeaders(msg.messageId).then(sendResponse);
  else return false;
  return true; // async response
});
