export type ReadEmailErrorCode =
  | "NO_GMAIL_TAB"
  | "SCRIPT_INJECTION_FAILED"
  | "NO_OPEN_EMAIL"
  | "SELECTORS_FAILED";

export interface FieldDiagnostic {
  found: boolean;
  selector: string | null;
  count?: number;
}

export interface ExtractDiagnostics {
  url: string;
  view: "email" | "list" | "unknown";
  counts: {
    divAdn: number;
    dataMessageId: number;
    roleListitem: number;
    a3s: number;
    listRows: number;
    visibleMessages: number;
  };
  fields: {
    messageContainer: FieldDiagnostic;
    subject: FieldDiagnostic;
    senderEmail: FieldDiagnostic;
    senderName: FieldDiagnostic;
    date: FieldDiagnostic;
    body: FieldDiagnostic;
    attachments: FieldDiagnostic;
  };
  missingFields: string[];
}

export interface ExtractedEmailPayload {
  sender_name: string;
  sender_email: string;
  recipient_email: string;
  subject: string;
  date: string;
  body: string;
  links: string[];
  attachments: { name: string; mime: string; size?: number }[];
  auth_headers: Record<string, string>;
}

export interface ExtractGmailResult {
  ok: boolean;
  errorCode?: ReadEmailErrorCode;
  error?: string;
  email?: ExtractedEmailPayload;
  messageId?: string | null;
  diagnostics?: ExtractDiagnostics;
}

/**
 * Self-contained Gmail DOM extractor injected via chrome.scripting.executeScript.
 * Must NOT reference any module-level variables, imports, or helpers at runtime.
 */
export function extractGmail(): ExtractGmailResult {
  const txt = (el: Element | null | undefined): string =>
    (el?.textContent ?? "").replace(/\s+/g, " ").trim();

  const isVisible = (el: Element | null | undefined): boolean => {
    let cur: Element | null = el ?? null;
    while (cur && cur.nodeType === 1) {
      if (cur.hasAttribute("hidden") || cur.getAttribute("aria-hidden") === "true") {
        return false;
      }
      const styleAttr = (cur as HTMLElement).style;
      if (styleAttr && (styleAttr.display === "none" || styleAttr.visibility === "hidden")) {
        return false;
      }
      try {
        const cs = window.getComputedStyle(cur);
        if (cs.display === "none" || cs.visibility === "hidden") {
          return false;
        }
      } catch {
        // Ignore computed style errors in detached/non-standard nodes
      }
      cur = cur.parentElement;
    }
    return true;
  };

  const queryFirst = (
    root: Document | Element,
    selectors: string[],
    predicate?: (el: Element) => boolean,
  ): { el: Element | null; selector: string | null } => {
    for (const sel of selectors) {
      let nodes: Element[] = [];
      try {
        nodes = Array.from(root.querySelectorAll(sel));
      } catch {
        continue;
      }
      for (const node of nodes) {
        if (!isVisible(node)) continue;
        if (predicate && !predicate(node)) continue;
        return { el: node, selector: sel };
      }
    }
    return { el: null, selector: null };
  };

  const safeUrl = (() => {
    try {
      const hashHead = window.location.hash ? window.location.hash.split("/")[0] : "";
      return `${window.location.origin}${window.location.pathname}${hashHead}`;
    } catch {
      return "";
    }
  })();

  const divAdnAll = Array.from(document.querySelectorAll("div.adn"));
  const dataMsgAll = Array.from(document.querySelectorAll("[data-message-id], [data-legacy-message-id]"));
  const roleListitemAll = Array.from(document.querySelectorAll('[role="main"] [role="listitem"]'));
  const a3sAll = Array.from(document.querySelectorAll(".a3s"));
  const visibleListRows = Array.from(document.querySelectorAll('[role="main"] tr.zA, table.F.cf.zt tr.zA')).filter(
    (el) => isVisible(el),
  );

  const bodySelectors = [
    ".a3s.aiL",
    ".a3s",
    "div.ii.gt > div",
    "div.ii.gt",
    '[aria-label*="Message body" i]',
    '[role="region"] div[dir="ltr"]',
    "div[dir=\"ltr\"]",
  ];

  // Collect candidate message containers in priority order, keeping non-overlapping visible containers.
  const containerSelectors = [
    "div.adn",
    "[data-message-id]",
    "[data-legacy-message-id]",
    '[role="main"] [role="listitem"]',
  ];

  const candidates: HTMLElement[] = [];
  let matchedContainerSelector: string | null = null;

  for (const sel of containerSelectors) {
    let found: Element[] = [];
    try {
      found = Array.from(document.querySelectorAll(sel));
    } catch {
      continue;
    }
    for (const node of found) {
      const el = node as HTMLElement;
      if (!isVisible(el)) continue;
      // Skip thread/wrapper containers that have multiple nested div.adn or data-message-id children
      const nestedMsgs = el.querySelectorAll("div.adn, [data-message-id]").length;
      if (sel === '[role="main"] [role="listitem"]' && nestedMsgs > 1) continue;
      const overlaps = candidates.some((existing) => existing.contains(el) || el.contains(existing));
      if (!overlaps) {
        candidates.push(el);
        if (!matchedContainerSelector) matchedContainerSelector = sel;
      }
    }
  }

  // Last-resort container fallback: find visible body elements and walk up to a region/article/listitem
  if (candidates.length === 0) {
    for (const sel of [".a3s.aiL", ".a3s", '[aria-label*="Message body" i]', '[role="main"] div.ii.gt']) {
      let bodies: Element[] = [];
      try {
        bodies = Array.from(document.querySelectorAll(sel));
      } catch {
        continue;
      }
      for (const b of bodies) {
        if (!isVisible(b)) continue;
        const container = (b.closest('div.adn, [data-message-id], [data-legacy-message-id], [role="listitem"], [role="region"], article') ??
          b.parentElement) as HTMLElement | null;
        if (container && isVisible(container) && !candidates.some((c) => c.contains(container) || container.contains(c))) {
          candidates.push(container);
          if (!matchedContainerSelector) matchedContainerSelector = `ancestor(${sel})`;
        }
      }
      if (candidates.length > 0) break;
    }
  }

  const hasBodyIn = (container: Element): boolean => {
    for (const sel of bodySelectors) {
      let els: Element[] = [];
      try {
        els = Array.from(container.querySelectorAll(sel));
      } catch {
        continue;
      }
      for (const el of els) {
        if (!isVisible(el)) continue;
        if (el.closest(".gE, .gH, .hb, .aQH")) continue;
        return true;
      }
    }
    return false;
  };

  const isExpandedMessage = (container: HTMLElement): boolean => {
    if (container.getAttribute("aria-expanded") === "false") return false;
    if (hasBodyIn(container)) return true;
    return container.getAttribute("aria-expanded") === "true";
  };

  const expanded = candidates.filter((c) => isExpandedMessage(c));
  const pool = expanded.length > 0 ? expanded : candidates;

  // Pick the active message in a multi-message thread:
  // 1. Contains document.activeElement or :focus-within
  // 2. Highest visible overlap with current viewport (if layout metrics exist)
  // 3. Last expanded message
  const pickTargetMessage = (msgs: HTMLElement[]): HTMLElement | undefined => {
    if (msgs.length === 0) return undefined;
    if (msgs.length === 1) return msgs[0];

    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement) {
      const focused = msgs.find((m) => m === active || m.contains(active));
      if (focused) return focused;
    }

    for (const m of msgs) {
      try {
        if (m.matches(":focus-within")) return m;
      } catch {
        // Ignore unsupported pseudo-class
      }
    }

    const vh = typeof window !== "undefined" ? window.innerHeight || 0 : 0;
    if (vh > 0) {
      let best: HTMLElement | null = null;
      let bestScore = -1;
      for (const m of msgs) {
        const rect = m.getBoundingClientRect();
        if (rect.height <= 0 || rect.width <= 0) continue;
        const visibleTop = Math.max(rect.top, 0);
        const visibleBottom = Math.min(rect.bottom, vh);
        const overlap = Math.max(0, visibleBottom - visibleTop);
        if (overlap <= 0) continue;
        const ratio = overlap / Math.min(rect.height, vh);
        // Combine ratio and overlap pixels so small headers don't beat full visible bodies
        const score = ratio * 1000 + overlap;
        if (score >= bestScore) {
          bestScore = score;
          best = m;
        }
      }
      if (best) return best;
    }

    return msgs[msgs.length - 1];
  };

  const m = pickTargetMessage(pool);

  const subjectSelectors = [
    "h2.hP",
    "h2[data-thread-perm-id]",
    "h2[data-legacy-thread-id]",
    '[role="main"] h2',
    '[role="main"] [role="heading"][aria-level="2"]',
    "div.ha h2",
    'div.ha [role="heading"]',
  ];
  const subjectMatch = queryFirst(document, subjectSelectors, (el) => txt(el).length > 0);

  const baseCounts = {
    divAdn: divAdnAll.length,
    dataMessageId: dataMsgAll.length,
    roleListitem: roleListitemAll.length,
    a3s: a3sAll.length,
    listRows: visibleListRows.length,
    visibleMessages: pool.length,
  };

  if (!m) {
    const looksLikeList = visibleListRows.length > 0 && !subjectMatch.el;
    const diagnostics: ExtractDiagnostics = {
      url: safeUrl,
      view: looksLikeList ? "list" : "unknown",
      counts: baseCounts,
      fields: {
        messageContainer: { found: false, selector: null },
        subject: { found: Boolean(subjectMatch.el), selector: subjectMatch.selector },
        senderEmail: { found: false, selector: null },
        senderName: { found: false, selector: null },
        date: { found: false, selector: null },
        body: { found: false, selector: null },
        attachments: { found: false, count: 0, selector: null },
      },
      missingFields: ["messageContainer", "senderEmail", "body", ...(subjectMatch.el ? [] : ["subject"]), "date"],
    };
    return {
      ok: false,
      errorCode: "NO_OPEN_EMAIL",
      error: looksLikeList
        ? "Gmail is showing the conversation list. Open an email thread first, then try again."
        : "No opened email was found in Gmail's DOM. Open an email message and try again.",
      diagnostics,
    };
  }

  // Extract sender email & name from message `m`
  const isRecipientNode = (el: Element): boolean => {
    if (el.classList.contains("g2")) return true;
    if (el.closest(".hb, [aria-label^='To:' i], [aria-label^='Cc:' i], [aria-label^='Bcc:' i]")) return true;
    return false;
  };

  const isInsideBody = (el: Element): boolean => Boolean(el.closest(".a3s, div.ii.gt, [aria-label*='Message body' i]"));

  const emailRegex = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
  let senderEmail = "";
  let senderEmailSelector: string | null = null;
  let senderName = "";
  let senderNameSelector: string | null = null;

  const senderEmailCandidates: { sel: string; extract: (el: Element) => { email: string; name: string } | null }[] = [
    {
      sel: "span.gD[email]",
      extract: (el) => ({
        email: (el.getAttribute("email") ?? "").trim(),
        name: (el.getAttribute("name") ?? txt(el)).trim(),
      }),
    },
    {
      sel: 'h3 span[email], .gE span[email], .iw span[email], [role="heading"] span[email]',
      extract: (el) => ({
        email: (el.getAttribute("email") ?? "").trim(),
        name: (el.getAttribute("name") ?? txt(el)).trim(),
      }),
    },
    {
      sel: "span[email]:not(.g2)",
      extract: (el) => ({
        email: (el.getAttribute("email") ?? "").trim(),
        name: (el.getAttribute("name") ?? txt(el)).trim(),
      }),
    },
    {
      sel: "[email]:not(.g2)",
      extract: (el) => ({
        email: (el.getAttribute("email") ?? "").trim(),
        name: (el.getAttribute("name") ?? txt(el)).trim(),
      }),
    },
    {
      sel: '[data-hovercard-id*="@"]',
      extract: (el) => {
        const hover = (el.getAttribute("data-hovercard-id") ?? "").trim();
        const mEmail = hover.match(emailRegex);
        return mEmail ? { email: mEmail[0], name: (el.getAttribute("name") ?? txt(el)).trim() } : null;
      },
    },
    {
      sel: 'a[href^="mailto:"]',
      extract: (el) => {
        if (isInsideBody(el)) return null;
        const href = (el.getAttribute("href") ?? "").replace(/^mailto:/i, "").split("?")[0].trim();
        return emailRegex.test(href) ? { email: href, name: txt(el) } : null;
      },
    },
    {
      sel: '[aria-label*="From" i]',
      extract: (el) => {
        if (isInsideBody(el)) return null;
        const label = el.getAttribute("aria-label") ?? "";
        const mEmail = label.match(emailRegex);
        return mEmail ? { email: mEmail[0], name: txt(el) } : null;
      },
    },
  ];

  for (const cand of senderEmailCandidates) {
    let nodes: Element[] = [];
    try {
      nodes = Array.from(m.querySelectorAll(cand.sel));
    } catch {
      continue;
    }
    for (const node of nodes) {
      if (!isVisible(node) || isRecipientNode(node)) continue;
      const res = cand.extract(node);
      if (res && emailRegex.test(res.email)) {
        senderEmail = res.email;
        senderEmailSelector = cand.sel;
        if (res.name && res.name !== res.email) {
          senderName = res.name;
          senderNameSelector = cand.sel;
        }
        break;
      }
    }
    if (senderEmail) break;
  }

  if (!senderName) {
    const nameMatch = queryFirst(
      m,
      ["span.gD", "span[name]", ".gE strong", ".iw strong", 'h3 [role="gridcell"] span', "h3 span"],
      (el) => !isRecipientNode(el) && !isInsideBody(el) && Boolean((el.getAttribute("name") ?? txt(el)).trim()),
    );
    if (nameMatch.el) {
      senderName = (nameMatch.el.getAttribute("name") ?? txt(nameMatch.el)).trim();
      senderNameSelector = nameMatch.selector;
    }
  }

  // Recipient email (dropped before sending to backend, shown on review screen)
  const recipMatch = queryFirst(
    m,
    ["span.g2[email]", ".hb span[email]", '[aria-label^="To" i] [email]'],
    (el) => Boolean(el.getAttribute("email")),
  );
  const recipientEmail = recipMatch.el?.getAttribute("email")?.trim() ?? "";

  // Date
  const dateSelectors = [
    "span.g3",
    "time[datetime]",
    "time",
    ".gH span[title]",
    ".gK span[title]",
    ".gH [aria-label]",
    '[data-tooltip][aria-label*=":" ]',
  ];
  const dateMatch = queryFirst(m, dateSelectors, (el) => {
    if (isInsideBody(el)) return false;
    const val = (el.getAttribute("title") ?? el.getAttribute("datetime") ?? el.getAttribute("aria-label") ?? txt(el)).trim();
    return val.length > 0;
  });
  const dateStr = dateMatch.el
    ? (dateMatch.el.getAttribute("title") ??
        dateMatch.el.getAttribute("datetime") ??
        dateMatch.el.getAttribute("aria-label") ??
        txt(dateMatch.el)).trim()
    : "";

  // Body
  const bodyMatch = queryFirst(m, bodySelectors, (el) => !el.closest(".gE, .gH, .hb, .aQH"));
  const bodyEl = bodyMatch.el as HTMLElement | null;
  const rawBody = bodyEl
    ? typeof bodyEl.innerText === "string"
      ? bodyEl.innerText
      : (bodyEl.textContent ?? "")
    : "";
  const bodyText = rawBody.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 20000);

  // Links (from selected message body only)
  const links = Array.from(bodyEl?.querySelectorAll("a[href]") ?? [])
    .map((a) => {
      const href = (a as HTMLAnchorElement).href || a.getAttribute("href") || "";
      try {
        const u = new URL(href);
        if (u.hostname.endsWith("google.com") && u.pathname === "/url") {
          return u.searchParams.get("q") || href;
        }
      } catch {
        /* ignore invalid URL */
      }
      return href;
    })
    .filter((h) => /^https?:/i.test(h));

  // Attachments
  const attSelectorGroups = [".aQH .aZo", ".aQH .aV3", '[data-tooltip*="Download" i]', '[aria-label*="Attachment" i]', ".aZo"];
  let attSelector: string | null = null;
  const attachments: { name: string; mime: string; size?: number }[] = [];
  const seenAtt = new Set<string>();
  for (const sel of attSelectorGroups) {
    let nodes: Element[] = [];
    try {
      nodes = Array.from(m.querySelectorAll(sel));
    } catch {
      continue;
    }
    const visibleNodes = nodes.filter((n) => isVisible(n));
    if (visibleNodes.length === 0) continue;
    for (const a of visibleNodes) {
      const name = (
        txt(a.querySelector(".aV3")) ||
        txt(a) ||
        a.getAttribute("aria-label") ||
        a.getAttribute("download") ||
        ""
      )
        .replace(/^Attachment:\s*/i, "")
        .trim();
      if (name && !seenAtt.has(name)) {
        seenAtt.add(name);
        attachments.push({ name, mime: "", size: undefined });
      }
    }
    if (attachments.length > 0) {
      attSelector = sel;
      break;
    }
  }

  // Message ID (for optional Gmail API metadata headers)
  const legacyIdEl = (m.closest("[data-legacy-message-id]") ?? m.querySelector("[data-legacy-message-id]")) as HTMLElement | null;
  const msgIdAttrEl = (m.closest("[data-message-id]") ?? m.querySelector("[data-message-id]")) as HTMLElement | null;
  const rawLegacyId = legacyIdEl?.getAttribute("data-legacy-message-id") ?? null;
  const rawDataId = msgIdAttrEl?.getAttribute("data-message-id")?.replace(/^#/, "") ?? null;
  const messageId = rawLegacyId || (rawDataId && /^[a-f0-9]+$/i.test(rawDataId) ? rawDataId : null);

  const fields: ExtractDiagnostics["fields"] = {
    messageContainer: { found: true, selector: matchedContainerSelector },
    subject: { found: Boolean(subjectMatch.el), selector: subjectMatch.selector },
    senderEmail: { found: Boolean(senderEmail), selector: senderEmailSelector },
    senderName: { found: Boolean(senderName), selector: senderNameSelector },
    date: { found: Boolean(dateStr), selector: dateMatch.selector },
    body: { found: Boolean(bodyEl), selector: bodyMatch.selector },
    attachments: { found: attachments.length > 0, count: attachments.length, selector: attSelector },
  };

  const missingFields = (["subject", "senderEmail", "senderName", "date", "body"] as const).filter(
    (k) => !fields[k].found,
  );

  const diagnostics: ExtractDiagnostics = {
    url: safeUrl,
    view: "email",
    counts: baseCounts,
    fields,
    missingFields,
  };

  if (!fields.senderEmail.found || !fields.body.found) {
    return {
      ok: false,
      errorCode: "SELECTORS_FAILED",
      error: "Opened email found, but essential Gmail fields could not be matched in the DOM.",
      diagnostics,
    };
  }

  return {
    ok: true,
    email: {
      sender_name: senderName || senderEmail,
      sender_email: senderEmail,
      recipient_email: recipientEmail,
      subject: txt(subjectMatch.el),
      date: dateStr,
      body: bodyText,
      links: Array.from(new Set(links)).slice(0, 60),
      attachments,
      auth_headers: {},
    },
    messageId,
    diagnostics,
  };
}
