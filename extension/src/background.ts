// MV3 service worker. No persistent content script: Gmail is read ONLY when the user clicks "Read this email",
// via activeTab + on-demand injection into the current Gmail tab.

chrome.runtime.onInstalled.addListener(() => chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }));
chrome.runtime.onStartup.addListener(() => chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }));

// Serialized into the page by chrome.scripting.executeScript -> must be fully self-contained.
function extractGmail() {
  const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const msgs = Array.from(document.querySelectorAll("div.adn")).filter((m) => m.querySelector(".a3s"));
  const m = msgs[msgs.length - 1] as HTMLElement | undefined;
  if (!m) return { ok: false, error: "No opened email found. Open one email (not the inbox list) and try again." };
  const from = m.querySelector("span.gD[email]") as HTMLElement | null;
  const body = m.querySelector(".a3s.aiL, .a3s") as HTMLElement | null;
  const links = Array.from(body?.querySelectorAll("a[href]") ?? [])
    .map((a) => {
      const href = (a as HTMLAnchorElement).href;
      try {
        const u = new URL(href);
        if (u.hostname.endsWith("google.com") && u.pathname === "/url") return u.searchParams.get("q") || href;
      } catch { /* ignore */ }
      return href;
    })
    .filter((h) => /^https?:/i.test(h));
  const attachments = Array.from(m.querySelectorAll(".aQH .aZo, .aQH .aV3")).map((a) => ({
    name: txt(a.querySelector(".aV3") ?? a), mime: "", size: undefined as number | undefined,
  })).filter((a) => a.name);
  const idEl = (m.closest("[data-legacy-message-id]") ?? m.querySelector("[data-legacy-message-id]")) as HTMLElement | null;
  return {
    ok: true,
    email: {
      sender_name: from?.getAttribute("name") ?? txt(from),
      sender_email: from?.getAttribute("email") ?? "",
      recipient_email: m.querySelector("span.g2[email]")?.getAttribute("email") ?? "",
      subject: txt(document.querySelector("h2.hP")),
      date: m.querySelector("span.g3")?.getAttribute("title") ?? txt(m.querySelector("span.g3")),
      body: (body?.innerText ?? "").slice(0, 20000),
      links: Array.from(new Set(links)).slice(0, 60),
      attachments,
      auth_headers: {} as Record<string, string>,
    },
    messageId: idEl?.getAttribute("data-legacy-message-id") ?? null,
  };
}

async function readEmail() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.id || !tab.url?.startsWith("https://mail.google.com/")) return { ok: false, error: "Open an email in Gmail first (https://mail.google.com)." };
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractGmail });
    return res?.result ?? { ok: false, error: "Could not read the page." };
  } catch {
    return { ok: false, error: "Chrome has not granted access to this tab. Click the extension icon on the Gmail tab, then try again." };
  }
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
    const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=metadata&${qs}`, { headers: { Authorization: `Bearer ${token}` } });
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
